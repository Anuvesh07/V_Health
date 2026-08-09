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
  Memory --> SQLite[Encrypted SQLite]
```

## Deep Modules

- `VoiceSession` is the frontend interface around the live LiveKit connection and diagnostics.
- `VHealthAgent` is the conversational interface. STT, reasoning, and Murf TTS remain internal to its implementation.
- `Care Summary` is a domain shape rather than provider output. A later parser or clinical workflow can change behind this seam without reshaping the interface.
- `/api/connection-details` keeps room creation, dispatch, credentials, and short-lived token generation on the server.
- `MemoryStore` is the asynchronous interface around caller recall. `SQLiteMemoryStore` is the durable
  implementation and `InMemoryMemoryStore` is a second real adapter used by tests.
- `CallerMemorySession` owns proposal staging and immediate-next-turn consent. This depth keeps consent,
  validation, and commit rules out of the conversational surface.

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
Storage errors fail open: V continues with the Day 3 health behavior while the UI reports Memory Unavailable.

The application speaks the canonical fact-and-retention disclosure itself. A proposal accepts consent only
after that speech completes; an interruption leaves it unarmed. Forget clears session proposals first and
writes an encrypted 90-day deletion tombstone, preventing a proposal from an older concurrent room from
recreating the profile. Expired profiles and tombstones are purged at store initialization and every operation.

In containers, mount a durable volume at `/data` and set `MEMORY_ENCRYPTION_KEY` through the deployment's
secret manager. Replacing SQLite with Postgres later requires another `MemoryStore` implementation, not
changes to the agent tools or frontend.

The SQLite Day 4 deployment must run exactly 1 worker replica against 1 persistent volume. Horizontal
replicas and ephemeral/rescheduled volumes are unsupported; move to a shared Postgres adapter before scaling.

## Future Seams

- Add a second Care Summary adapter before extracting a generalized parser interface.
- Add verified nearby-care search behind a location consent step.
- Add a hosted Postgres `MemoryStore` adapter for multi-worker deployments.
- Add language packs as prompt/voice/STT configuration rather than conditionals in UI components.
