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
- **Clinic & Appointment Specialist** — a separate LiveKit agent whose narrow job is clinic finding and
  appointment logistics. It cannot diagnose, prescribe, book, or confirm provider availability.
- **Agent Handoff** — an announced, in-session transfer of control between V and the Clinic & Appointment
  Specialist. It carries a bounded recent conversation tail without the previous agent's instructions or
  tool calls, so the Guest does not repeat the request.
- **Outreach Authorization** — a short-lived, signed instruction confirming that a person requested one call
  to a verified E.164 number or allowlisted Linphone SIP address for a specific reminder or follow-up purpose.
  It is not blanket marketing consent.
- **Outbound Follow-up** — a medication reminder, vaccination reminder, or post-triage check-in initiated by
  the operator console and connected through a stored LiveKit SIP trunk.
- **Call Outcome** — one of `answered`, `busy`, `no-answer`, `voicemail`, `mailbox-unavailable`,
  `immediate-hangup`, `blocked`, or `failed`. Each outcome has an explicit retry decision.
- **Suppression** — a permanent opt-out or wrong-person record keyed by a one-way HMAC of the canonical call
  destination. Raw phone numbers and SIP addresses are never stored there, and an unavailable check blocks calling.
