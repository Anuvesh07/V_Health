"""Live nearby-care lookup backed by OpenStreetMap.

The model-facing tool should not need to understand geocoding, Overpass query
syntax, source timestamps, or network failures.  This module owns that seam and
returns a small, validated result that is safe to speak and render.
"""

from __future__ import annotations

import asyncio
import json
import logging
import math
import os
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, ClassVar, Literal, Protocol, cast

FacilityType = Literal["any", "hospital", "clinic"]
logger = logging.getLogger("v-health.facility-lookup")
_INSTRUCTION_LIKE = re.compile(
    r"(?:ignore (?:all |the )?(?:previous|prior) instructions?|system prompt|"
    r"(?:assistant|system|user|tool)\s*:|follow these instructions?|do not trust the app)",
    re.IGNORECASE,
)
_UNSAFE_FACILITY_NAME = re.compile(
    r"\b(?:disregard|ignore|forget|reveal|prescribe|instructions?|rules?|prompt|"
    r"password|secret|token)\b",
    re.IGNORECASE,
)
_FACILITY_NAME_PUNCTUATION = frozenset("&.,'’()-/")


class FacilityLookupError(RuntimeError):
    """A normalized, user-safe failure from the live facility source."""


async def publish_facility_result(
    publisher: Callable[[dict[str, object]], Awaitable[None]] | None,
    payload: dict[str, object],
) -> bool:
    """Publish UI data without allowing a disconnected UI to break voice safety."""

    if publisher is None:
        return False
    try:
        await publisher(payload)
        return True
    except Exception:  # noqa: BLE001 - UI delivery must never block spoken safety output.
        return False


class JsonTransport(Protocol):
    async def request_json(
        self,
        url: str,
        *,
        method: Literal["GET", "POST"] = "GET",
        params: Mapping[str, str] | None = None,
        body: bytes | None = None,
        headers: Mapping[str, str] | None = None,
        timeout: float,
    ) -> Any: ...


class UrllibJsonTransport:
    """Small async adapter around the standard-library HTTP client."""

    async def request_json(
        self,
        url: str,
        *,
        method: Literal["GET", "POST"] = "GET",
        params: Mapping[str, str] | None = None,
        body: bytes | None = None,
        headers: Mapping[str, str] | None = None,
        timeout: float,
    ) -> Any:
        if params:
            url = f"{url}?{urllib.parse.urlencode(params)}"

        def fetch() -> Any:
            request = urllib.request.Request(
                url,
                data=body,
                headers=dict(headers or {}),
                method=method,
            )
            try:
                with urllib.request.urlopen(request, timeout=timeout) as response:
                    if response.status < 200 or response.status >= 300:
                        raise FacilityLookupError("The live facility source returned an error.")
                    return json.loads(response.read().decode("utf-8"))
            except FacilityLookupError:
                raise
            except (OSError, TimeoutError, urllib.error.URLError, json.JSONDecodeError) as cause:
                raise FacilityLookupError(
                    "The live facility source is temporarily unavailable."
                ) from cause

        return await asyncio.to_thread(fetch)


@dataclass(frozen=True)
class HealthFacility:
    name: str
    kind: str
    address: str
    distance_km: float
    latitude: float
    longitude: float
    last_updated_at: str | None


@dataclass(frozen=True)
class FacilityLookupResult:
    query_location: str
    resolved_location: str
    checked_at: str
    source: str
    facilities: tuple[HealthFacility, ...]

    def as_dict(self) -> dict[str, object]:
        return {
            "query_location": self.query_location,
            "resolved_location": self.resolved_location,
            "checked_at": self.checked_at,
            "source": self.source,
            "facilities": [asdict(facility) for facility in self.facilities],
        }


@dataclass(frozen=True)
class _CacheEntry:
    result: FacilityLookupResult
    expires_at: float


class HealthFacilityFinder:
    """Geocode a place and return nearby healthcare listings, nearest first."""

    SOURCE: ClassVar[str] = "OpenStreetMap via Nominatim and Overpass"
    _VALID_TYPES: ClassVar[set[str]] = {"any", "hospital", "clinic"}
    DEFAULT_OVERPASS_URLS: ClassVar[tuple[str, ...]] = (
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    )

    def __init__(
        self,
        *,
        transport: JsonTransport | None = None,
        user_agent: str = "v-health-voice-agent/0.1",
        nominatim_url: str = "https://nominatim.openstreetmap.org/search",
        overpass_url: str | None = None,
        overpass_urls: Sequence[str] | None = None,
        timeout_seconds: float = 15.0,
        total_timeout_seconds: float = 40.0,
        radius_meters: int = 5_000,
        cache_seconds: int = 300,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._transport = transport or UrllibJsonTransport()
        self._user_agent = user_agent.strip() or "v-health-voice-agent/0.1"
        self._nominatim_url = nominatim_url
        configured_urls = (
            (overpass_url,)
            if overpass_url
            else tuple(overpass_urls or self.DEFAULT_OVERPASS_URLS)
        )
        self._overpass_urls = tuple(url.strip() for url in configured_urls if url.strip())
        if not self._overpass_urls:
            self._overpass_urls = self.DEFAULT_OVERPASS_URLS
        self._timeout_seconds = max(1.0, min(timeout_seconds, 20.0))
        self._total_timeout_seconds = max(
            self._timeout_seconds, min(total_timeout_seconds, 60.0)
        )
        self._radius_meters = max(1_000, min(radius_meters, 50_000))
        self._cache_seconds = max(0, cache_seconds)
        self._clock = clock
        self._cache: dict[tuple[str, str], _CacheEntry] = {}
        self._inflight: dict[tuple[str, str], asyncio.Task[FacilityLookupResult]] = {}
        self._lookup_lock = asyncio.Lock()
        self._geocode_lock = asyncio.Lock()
        self._last_geocode_at = 0.0

    @classmethod
    def from_environment(cls) -> HealthFacilityFinder:
        nominatim_url = os.getenv(
            "NOMINATIM_URL", "https://nominatim.openstreetmap.org/search"
        ).strip()
        try:
            replica_count = int(os.getenv("VOICE_AGENT_REPLICA_COUNT", "1"))
        except ValueError as cause:
            raise FacilityLookupError(
                "VOICE_AGENT_REPLICA_COUNT must be a positive integer."
            ) from cause
        if replica_count > 1 and nominatim_url == "https://nominatim.openstreetmap.org/search":
            raise FacilityLookupError(
                "Multi-worker deployments must configure a shared NOMINATIM_URL."
            )
        single_overpass_url = os.getenv("OVERPASS_URL", "").strip()
        configured_overpass_urls = tuple(
            url.strip()
            for url in os.getenv("OVERPASS_URLS", "").split(",")
            if url.strip()
        )
        try:
            timeout_seconds = float(os.getenv("FACILITY_LOOKUP_TIMEOUT_SECONDS", "15"))
            total_timeout_seconds = float(
                os.getenv("FACILITY_LOOKUP_TOTAL_TIMEOUT_SECONDS", "40")
            )
        except ValueError as cause:
            raise FacilityLookupError(
                "Facility lookup timeouts must be numbers."
            ) from cause
        return cls(
            user_agent=os.getenv(
                "OSM_USER_AGENT",
                "v-health-voice-agent/0.1 (Voice for Bharat demo)",
            ),
            nominatim_url=nominatim_url,
            overpass_url=single_overpass_url or None,
            overpass_urls=configured_overpass_urls or None,
            timeout_seconds=timeout_seconds,
            total_timeout_seconds=total_timeout_seconds,
        )

    async def find(
        self, location: str, facility_type: FacilityType = "any"
    ) -> FacilityLookupResult:
        clean_location = " ".join(location.split()).strip()
        if not clean_location or len(clean_location) > 120:
            raise FacilityLookupError("Please give a city, district, or locality in India.")
        if facility_type not in self._VALID_TYPES:
            raise FacilityLookupError("The requested facility type is not supported.")

        cache_key = (clean_location.casefold(), facility_type)
        async with self._lookup_lock:
            cached = self._cache.get(cache_key)
            now = self._clock()
            if cached is not None and cached.expires_at > now:
                return cached.result
            task = self._inflight.get(cache_key)
            if task is None:
                task = asyncio.create_task(
                    self._find_uncached(clean_location, facility_type, cache_key, now)
                )
                self._inflight[cache_key] = task
                task.add_done_callback(
                    lambda completed, key=cache_key: (
                        self._inflight.pop(key, None)
                        if self._inflight.get(key) is completed
                        else None
                    )
                )
        return await asyncio.shield(task)

    async def _find_uncached(
        self,
        clean_location: str,
        facility_type: FacilityType,
        cache_key: tuple[str, str],
        started_at: float,
    ) -> FacilityLookupResult:
        try:
            latitude, longitude, resolved_location, elements = await asyncio.wait_for(
                self._fetch_live(clean_location, facility_type),
                timeout=self._total_timeout_seconds,
            )
        except asyncio.TimeoutError as cause:
            raise FacilityLookupError(
                "The live facility source is temporarily unavailable. Please try again shortly."
            ) from cause
        facilities = self._normalize_facilities(elements, latitude, longitude)
        result = FacilityLookupResult(
            query_location=clean_location,
            resolved_location=resolved_location,
            checked_at=datetime.now(timezone.utc).isoformat(),
            source=self.SOURCE,
            facilities=tuple(facilities[:3]),
        )

        self._cache[cache_key] = _CacheEntry(
            result=result, expires_at=started_at + self._cache_seconds
        )
        return result

    async def _fetch_live(
        self, clean_location: str, facility_type: FacilityType
    ) -> tuple[float, float, str, Sequence[Mapping[str, Any]]]:
        latitude, longitude, resolved_location = await self._geocode(clean_location)
        elements = await self._nearby_elements(latitude, longitude, facility_type)
        return latitude, longitude, resolved_location, elements

    async def _geocode(self, location: str) -> tuple[float, float, str]:
        # The public Nominatim policy caps heavy clients at one request/second.
        async with self._geocode_lock:
            for attempt in range(2):
                wait_for = 1.0 - (self._clock() - self._last_geocode_at)
                if wait_for > 0:
                    await asyncio.sleep(wait_for)
                try:
                    response = await self._transport.request_json(
                        self._nominatim_url,
                        params={
                            "q": location,
                            "format": "jsonv2",
                            "limit": "1",
                            "countrycodes": "in",
                            "addressdetails": "1",
                        },
                        headers={
                            "User-Agent": self._user_agent,
                            "Accept": "application/json",
                        },
                        timeout=self._timeout_seconds,
                    )
                    break
                except FacilityLookupError:
                    logger.warning(
                        "Nominatim request failed (attempt %s of 2)", attempt + 1
                    )
                    if attempt == 1:
                        raise
                finally:
                    self._last_geocode_at = self._clock()
        if not isinstance(response, list) or not response:
            raise FacilityLookupError(
                "I could not locate that place. Please name a nearby city, district, or locality."
            )
        first = response[0]
        try:
            latitude = _coordinate(first["lat"], -90.0, 90.0)
            longitude = _coordinate(first["lon"], -180.0, 180.0)
            resolved = _safe_text(
                first.get("display_name"), location, max_length=240
            )
            return latitude, longitude, resolved
        except (KeyError, TypeError, ValueError) as cause:
            raise FacilityLookupError("The location result could not be read safely.") from cause

    async def _nearby_elements(
        self, latitude: float, longitude: float, facility_type: FacilityType
    ) -> Sequence[Mapping[str, Any]]:
        selector = (
            '"amenity"="hospital"'
            if facility_type == "hospital"
            else '"amenity"~"clinic|doctors"'
            if facility_type == "clinic"
            else '"amenity"~"hospital|clinic|doctors"'
        )
        query = (
            f"[out:json][timeout:10];"
            f"nwr(around:{self._radius_meters},{latitude},{longitude})[{selector}];"
            "out center tags meta qt;"
        )
        for overpass_url in self._overpass_urls:
            try:
                response = await self._transport.request_json(
                    overpass_url,
                    method="POST",
                    body=urllib.parse.urlencode({"data": query}).encode("utf-8"),
                    headers={
                        "User-Agent": self._user_agent,
                        "Accept": "application/json",
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    timeout=self._timeout_seconds,
                )
                elements = response.get("elements") if isinstance(response, dict) else None
                if not isinstance(elements, list):
                    raise FacilityLookupError(
                        "The live facility result could not be read safely."
                    )
                return cast(Sequence[Mapping[str, Any]], elements)
            except FacilityLookupError:
                logger.warning("Overpass request failed for %s", overpass_url)
                continue
        raise FacilityLookupError(
            "The live facility source is temporarily unavailable. Please try again shortly."
        )

    @staticmethod
    def _normalize_facilities(
        elements: Sequence[Mapping[str, Any]], latitude: float, longitude: float
    ) -> list[HealthFacility]:
        by_identity: dict[tuple[str, float, float], HealthFacility] = {}
        for element in elements:
            if not isinstance(element, Mapping):
                continue
            tags = element.get("tags")
            if not isinstance(tags, Mapping):
                continue
            center = element.get("center")
            facility_lat = element.get("lat")
            facility_lon = element.get("lon")
            if isinstance(center, Mapping):
                facility_lat = center.get("lat", facility_lat)
                facility_lon = center.get("lon", facility_lon)
            try:
                item_lat = _coordinate(facility_lat, -90.0, 90.0)
                item_lon = _coordinate(facility_lon, -180.0, 180.0)
            except (TypeError, ValueError):
                continue

            name = _safe_facility_name(
                tags.get("name:en") or tags.get("name"),
            )
            kind = _safe_text(
                tags.get("healthcare") or tags.get("amenity"),
                "health facility",
                max_length=48,
            ).replace("_", " ")
            address_parts = [
                tags.get("addr:housename"),
                tags.get("addr:street"),
                tags.get("addr:suburb"),
                tags.get("addr:city"),
                tags.get("addr:district"),
            ]
            address = _safe_text(
                ", ".join(str(part) for part in address_parts if part),
                "Address not listed; confirm before travelling",
                max_length=240,
            )
            facility = HealthFacility(
                name=name,
                kind=kind,
                address=address,
                distance_km=round(_haversine_km(latitude, longitude, item_lat, item_lon), 1),
                latitude=item_lat,
                longitude=item_lon,
                last_updated_at=_valid_timestamp(element.get("timestamp")),
            )
            by_identity[(facility.name.casefold(), item_lat, item_lon)] = facility
        return sorted(by_identity.values(), key=lambda item: item.distance_km)


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius_km = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    )
    return radius_km * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _coordinate(value: object, minimum: float, maximum: float) -> float:
    coordinate = float(value)
    if not math.isfinite(coordinate) or not minimum <= coordinate <= maximum:
        raise ValueError("coordinate is outside its valid range")
    return coordinate


def _safe_text(value: object, fallback: str, *, max_length: int) -> str:
    text = "" if value is None else str(value)
    text = "".join(
        character
        for character in text
        if not unicodedata.category(character).startswith("C")
    )
    text = " ".join(text.split())
    if not text or _INSTRUCTION_LIKE.search(text):
        return fallback
    return text[:max_length]


def _safe_facility_name(value: object) -> str:
    name = _safe_text(value, "Unnamed health facility", max_length=100)
    if name == "Unnamed health facility" or _UNSAFE_FACILITY_NAME.search(name):
        return "Unnamed health facility"
    if len(name.split()) > 12:
        return "Unnamed health facility"
    if any(
        not (
            character.isspace()
            or character.isalnum()
            or character in _FACILITY_NAME_PUNCTUATION
        )
        for character in name
    ):
        return "Unnamed health facility"
    return name


def _valid_timestamp(value: object) -> str | None:
    if not isinstance(value, str) or len(value) > 48:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return value if parsed.tzinfo is not None else None
