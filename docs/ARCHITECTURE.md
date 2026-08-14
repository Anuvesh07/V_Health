# Architecture

V uses 2 independently deployable processes connected through LiveKit.

```mermaid
flowchart LR
  Guest[Guest] -->|microphone| Web[Next.js Care Room]
  Web <-->|WebRTC + data| LK[LiveKit Cloud]
  LK <-->|audio + transcript| Agent[LiveKit Agent]
  Agent --> STT[LiveKit Inference / Deepgram Nova-3]
  Agent --> LLM[LiveKit Inference / Gemma]
  Agent --> TTS[Murf Falcon 2]
  TTS -->|streamed audio| Agent
  Web -->|HTTP-only device UUID| Dispatch[Signed Dispatch Metadata]
  Dispatch --> Agent
  Agent -->|3 bounded tools| Memory[MemoryStore]
  Memory --> Mongo[Encrypted MongoDB]
  Memory -. local fallback .-> SQLite[Encrypted SQLite]
  Agent -->|announced Agent handoff| Specialist[Clinic Appointment Agent]
  Specialist -->|1 live lookup tool| Finder[HealthFacilityFinder]
  Finder --> Nominatim[OpenStreetMap Nominatim]
  Finder --> Overpass[OpenStreetMap Overpass]
  Agent -->|timestamped result attributes| Web
```

## Deep Modules

- `VoiceSession` is the frontend interface around the live LiveKit connection and diagnostics.
- `VHealthAgent` is the conversational interface. STT, reasoning, and Murf TTS remain internal to its implementation.
- `ClinicAppointmentAgent` is a separate, narrow LiveKit Agent adapter. Its interface contains only the
  facility lookup and return-to-V tools; V's memory and human-help tools do not cross this seam.
- `transfer_chat_context` keeps at most ten recent conversation items and excludes prior instructions,
  function calls, handoff records, configuration updates, and empty messages.
- `Care Summary` is a domain shape rather than provider output. A later parser or clinical workflow can change behind this seam without reshaping the interface.
- `/api/connection-details` keeps room creation, dispatch, credentials, and short-lived token generation on the server.
- `MemoryStore` is the asynchronous interface around caller recall. `MongoMemoryStore` is the shared
  production implementation, `SQLiteMemoryStore` is the local durable adapter, and
  `InMemoryMemoryStore` is the deterministic test adapter.
- `CallerMemorySession` owns proposal staging and immediate-next-turn consent. This depth keeps consent,
  validation, and commit rules out of the conversational surface.
- `HealthFacilityFinder` owns geocoding, Overpass query syntax, rate limiting, caching, timestamps,
  distance sorting, and normalized failures behind one lookup interface.

## Safety & Privacy

- Provider credentials never enter the client bundle.
- Live participant tokens expire after 15 minutes and are scoped to one generated room.
- A one-year HTTP-only, SameSite device UUID is HMAC-signed into dispatch metadata. Participant identities
  remain room-specific, and the raw device UUID is never stored in SQLite.
- Caller profiles use an HMAC-derived lookup key and Fernet-encrypted JSON payload. Only schema and expiry
  metadata remain plaintext. Records expire after 90 inactive days.
- Raw audio, transcripts, symptom narratives, diagnoses, medicine advice, prescriptions, and free-form
  medical notes are outside the memory schema and validation boundary.
- Ongoing conditions cross the storage boundary only as application-defined canonical tags. Unknown or
  free-form condition text is omitted instead of being persisted.
- End Conversation snapshots the transcript before disconnecting. The read-only snapshot remains until
  the caller explicitly chooses Start Again.
- The prompt escalates a fixed set of red-flag symptoms to the guest's local emergency services and explicitly forbids diagnosis or unsupported medication advice.

## State Model

`ready → connecting → active (listening ↔ thinking ↔ speaking) → ended | error`

Every external LiveKit state is normalized into this small vocabulary. Generation-tagged callbacks cannot
move an ended session into reconnecting, so the UI can evolve independently of the realtime provider.

## Storage Operations

SQLite uses WAL mode, a 5-second busy timeout, atomic UPSERTs, a schema version, and one connection per
operation. Database work runs through `asyncio.to_thread`, so it cannot block the realtime voice loop.
Storage errors fail open: V continues with the health behavior while the UI reports Memory Unavailable.

MongoDB stores the same HMAC subject key and Fernet payload as SQLite. A TTL index removes expired
documents, while reads still enforce expiry immediately. A profile and its deletion tombstone share one
document identity; conditional replacement keeps a newer Forget action from being overwritten by a stale save.
If `MONGODB_URI` is configured but unreachable, the adapter fails unavailable and does not write to SQLite.

The application speaks the canonical fact-and-retention disclosure itself. A proposal accepts consent only
after that speech completes; an interruption leaves it unarmed. Forget clears session proposals first and
writes an encrypted 90-day deletion tombstone, preventing a proposal from an older concurrent room from
recreating the profile. Expired profiles and tombstones are purged at store initialization and every operation.

For local SQLite development, mount a durable volume at `/data` and set `MEMORY_ENCRYPTION_KEY` through
the deployment's secret manager. Production and horizontal deployments should set `MONGODB_URI` and keep
the same encryption key across workers. They must also use a shared rate-limited or self-hosted Nominatim
endpoint and set `VOICE_AGENT_REPLICA_COUNT`; startup rejects the public endpoint when that count exceeds
one because its application-wide throttle is suitable only for the single-worker demo.

## Future Seams

- Add a second Care Summary adapter before extracting a generalized parser interface.
- Add a government-verified facility source as a second `HealthFacilityFinder` adapter.
- Add language packs as prompt/voice/STT configuration rather than conditionals in UI components.
