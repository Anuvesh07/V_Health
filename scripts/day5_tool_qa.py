"""Smoke-test the real Day 5 OpenStreetMap lookup without starting LiveKit."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

AGENT_SRC = Path(__file__).resolve().parents[1] / "agent" / "src"
sys.path.insert(0, str(AGENT_SRC))

from facility_lookup import FacilityLookupError, HealthFacilityFinder


async def run(location: str, facility_type: str) -> int:
    finder = HealthFacilityFinder.from_environment()
    try:
        result = await finder.find(location, facility_type)
    except FacilityLookupError as cause:
        print(json.dumps({"status": "unavailable", "message": str(cause)}, indent=2))
        return 1

    payload = {
        "status": "available" if result.facilities else "none-found",
        **result.as_dict(),
    }
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if result.facilities else 2


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("location", help="Indian city, district, or locality")
    parser.add_argument(
        "--type",
        choices=["any", "hospital", "clinic"],
        default="hospital",
        dest="facility_type",
    )
    args = parser.parse_args()
    return asyncio.run(run(args.location, args.facility_type))


if __name__ == "__main__":
    raise SystemExit(main())
