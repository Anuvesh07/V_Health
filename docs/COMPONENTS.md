# Component Index

## Primitives

- `Button` — semantic button with primary, secondary, ghost, and destructive variants plus accessible focus states.

## Product Components

- `VitalHalo` — maps every normalized voice state to one signature visualization.
- `AppHeader` — identity, privacy cue, future-ready language choice, theme, and environment mode.
- `ConversationRail` — persisted transcript, streaming feedback, text composer, and Care Summary composition.
- `HealthGuidanceCard` — structured symptoms, broadly safe care, urgency, escalation, and nearby-care placeholder.
- `FacilityResultsCard` — nearest-first live facility listings, distance rail, checked time, source,
  map links, and a directional failure state.
- `CareRoom` — responsive voice stage and conversation composition.
- `VoiceExperience` — creates the LiveKit connection and mounts the real agent session.
- `PipelineDebugPanel` — reports microphone, STT, AI, Murf TTS, and playback state.
- `MemoryStatusControl` — compact, text-first status for new, returning, consent-pending, saved,
  forgotten, and unavailable caller memory. It exposes Forget only when the active session permits it.

Reusable variants are demonstrated at `/design-guide`.

## Agent Modules

- `MemoryStore` — asynchronous lookup/save/forget interface.
- `SQLiteMemoryStore` — Fernet-encrypted durable adapter with HMAC subject keys and 90-day expiry.
- `MongoMemoryStore` — shared Fernet-encrypted production adapter with TTL expiry and atomic
  Forget-wins conflict handling.
- `InMemoryMemoryStore` — second adapter for deterministic tests.
- `CallerMemorySession` — session-local proposal and consent state machine.
- `HealthFacilityFinder` — live Nominatim/Overpass adapter with rate limiting, cache, distance sorting,
  source timestamps, and normalized failure handling.
