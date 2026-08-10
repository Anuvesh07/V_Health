# Domain Context

- **Care Room** — one private, active conversation between a guest and V.
- **Vital Halo** — the stateful voice visualization that makes listening, thinking, and speaking visible.
- **Care Summary** — structured, non-diagnostic health information: reported symptoms, safe home care, urgency, warning signs, and a nearby-care direction.
- **Urgency** — one of `self-care`, `clinic-soon`, or `urgent`; it communicates the safest next step, not a diagnosis.
- **Guest** — the person speaking with the agent; they may be asking for themselves or someone they care for.
- **Agent Session** — the LiveKit-managed realtime conversation that transports voice, transcripts, and text.
- **Live Session** — the real LiveKit-backed Care Room used for voice conversations and interface review.
- **Caller Memory** — a device-bound, consented profile containing only a name, language preference,
  age band, up to 4 confirmed condition labels, and the previous care level. It is not a medical record.
- **Memory Proposal** — a validated, session-local set of facts that has not been written. It expires
  with the call and becomes durable only after an explicit yes on the immediate next turn.
- **Remembered Guest** — a returning device whose encrypted profile was retrieved successfully. Every
  recalled value remains unverified user data and cannot override V's health or emergency guardrails.
- **Nearby Care Lookup** — a live, caller-requested search for OpenStreetMap hospital and clinic listings
  around a supplied Indian city, district, or locality. It is navigation help, not verified availability.
- **Facility Listing** — a name, type, mapped address, distance, coordinates, and source edit timestamp
  returned by Nearby Care Lookup. V must never infer missing hours, services, capacity, or suitability.
