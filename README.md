# Day 9 — Clinic Specialist Agent Handoff

This project contains the Day 9 voice-care experience for Murf AI's Voice for Bharat Challenge 2026. V remains the main health-information agent and hands clinic finding and appointment logistics to a separate clinic and appointment specialist without ending the browser conversation.

## Specialist Agent Handoff

V calls `handoff_to_clinic_specialist` only for clinic, hospital, health-centre, PHC, and appointment-logistics requests. It first says that it is connecting the caller to the specialist. LiveKit then switches to `ClinicAppointmentAgent`, which has its own prompt, identity, limits, introduction, and narrow tool set. The specialist receives only the latest bounded conversation context without V's instructions or tool calls, so the caller does not repeat the request.

The specialist owns the live OpenStreetMap facility lookup. It can explain general appointment preparation and contact next steps, but cannot book, cancel, reschedule, confirm availability, diagnose, prescribe, or claim a facility is suitable. A symptom, diagnosis, medicine, emergency, memory, or human-help request returns to V. Red-flag and diagnosis turns that return to V still run the existing safety and consented human-help flow.

The Care Room publishes and validates `main` or `clinic-specialist` as the active role, changes the role label and heading, and keeps the Vital Halo as the single expressive visual. If the specialist cannot be constructed, V speaks a useful fallback and remains active. No Day 9 credentials or environment variables are required. See [`docs/DAY9_AGENT_HANDOFF.md`](docs/DAY9_AGENT_HANDOFF.md) for the test and recording flow.

## Call Analytics

V defines a successful Health Access call as one where the caller receives a completed safety-bounded response, a live nearby-care lookup, or a consented human-help handoff. Every completed agent job writes one idempotent MongoDB outcome; a call that ends first is recorded as failed even when the software worked correctly.

The dashboard at `/analytics` opens directly and shows real Total calls, Successful calls, Failed calls, and success rate. Its public API returns only privacy-safe aggregates and bounded operational outcomes. It also provides date, channel, and language filters, recent outcomes, and a ten-second live refresh. It never stores or displays caller names, phone or SIP destinations, symptoms, medical details, credentials, or transcripts. See [`docs/DAY8_ANALYTICS.md`](docs/DAY8_ANALYTICS.md) for the exact success rule, configuration, and demo scripts.

## Human Help

V offers human help for exactly two Health Access situations: a red-flag symptom and a request for diagnosis. Emergency action always comes first. Application code then says exactly which fields it wants to share and asks for a clear yes or no. A denial, ambiguous reply, interrupted disclosure, unavailable database, or ordinary conversation creates no request.

After explicit permission, `create_escalation` saves one bounded MongoDB record containing who needs help, a fixed problem category, what V already checked, urgency, language, and an in-app follow-up preference. It never stores the transcript, symptom narrative, phone number, password, OTP, PIN, account number, diagnosis, or model-written summary. Matching open requests reuse the same reference rather than creating duplicates.

The protected operator dashboard at `/human-help` lists the latest 50 valid requests and supports Open, In progress, and Resolved status changes. It requires a server-validated operator code, sends `Cache-Control: no-store`, hides the internal deduplication key, and uses revisions to reject conflicting updates. V gives the caller a `VH-XXXXXXXX` reference and says honestly that a human can review the request but an immediate reply is not promised.

**Request destination: real MongoDB, not simulated.** The voice worker and dashboard use the same `MONGODB_URI`, database, and `human_help_requests` collection. If MongoDB is missing or unavailable, the agent fails closed and never invents a reference. See [`docs/DAY7_HUMAN_HELP.md`](docs/DAY7_HUMAN_HELP.md) for configuration and demo scripts.

## Outbound Calling

The protected operator console at `/outbound` accepts one controlled E.164 phone number or allowlisted
`sip.linphone.org` address, a requested purpose, an opening language, explicit authorization confirmation,
and a server-only operator access code.
It creates a short-lived LiveKit room and signed agent dispatch. The Python worker verifies that signature,
checks permanent suppression in MongoDB, creates a SIP participant through a stored LiveKit outbound trunk,
and then connects the phone call to the Murf Falcon voice agent.

The first two spoken sentences always identify V and V Health, explain the requested reason, and say how to
stop future calls. Hindi is written in Devanagari; Hinglish keeps Hindi in Devanagari and English in Latin
script. Voicemail receives a privacy-safe message without the specific health purpose. IVR systems are not
navigated. A spoken opt-out or wrong-number report ends the call and permanently suppresses a keyed hash of
the destination; raw phone numbers and SIP addresses are not stored in the suppression collection.

No-answer and busy outcomes have bounded retry policies (one retry at most), while voicemail and an immediate
hang-up are not retried. Day 6 implements and logs those outcome decisions but intentionally does not run a
background retry scheduler. A human operator must submit any later authorized attempt.

**Telephony status: live when configured, not simulated.** Phone calls use a stored LiveKit outbound SIP trunk
backed by a provider such as Twilio. PC-only demos can use authenticated direct SIP to a Linphone account. No
call is placed if the operator token, signed authorization, required credentials, or MongoDB suppression check
is unavailable.

## Live Nearby-Care Tool

When a caller asks for a nearby hospital or clinic and supplies an Indian city, district, or locality,
V hands the conversation to the clinic specialist, which calls `find_nearby_health_facilities`. The tool geocodes the place with OpenStreetMap Nominatim,
queries nearby hospital and clinic listings through Overpass, calculates distance, and returns the 3
nearest listings. V speaks those results naturally and the Care Room shows them on screen.

**Data status: live, not local.** Every lookup includes the UTC time it was checked, each available
listing-record edit timestamp, and identifies OpenStreetMap as its source. A fresh lookup can still return
an old listing record. It does not verify current opening hours, capacity, services, or suitability, so V
always asks the caller to confirm before travelling.

The network adapter sends Overpass queries as form-encoded POST requests, uses bounded per-endpoint and
whole-lookup timeouts, rotates through current public fallbacks, identifies the app, respects Nominatim
rate limits, and keeps a 5-minute in-process cache. If geocoding fails, no listings are found, or either data source times out,
V speaks a useful fallback and the interface shows the failure. It never invents a facility.

The default public Nominatim endpoint is for this low-volume, single-worker demo. Its 1-request/second
policy applies to the whole application, not each replica. Before horizontally scaling the voice worker,
set `NOMINATIM_URL` to a shared rate-limited proxy, managed provider, or self-hosted Nominatim instance.

## Consent-First Caller Memory

A one-year HTTP-only, SameSite cookie carries an opaque device UUID. The web server signs that UUID into
LiveKit dispatch metadata while the participant identity remains unique to each room. The agent hashes the
UUID with HMAC before lookup and encrypts the bounded profile payload with Fernet before persistence.
MongoDB is the production store when `MONGODB_URI` is configured. Encrypted SQLite remains the local
development fallback until MongoDB credentials are added.

V may remember only a name, English/Hindi/Hinglish preference, age band, up to 4 confirmed ongoing-condition
labels, and the previous care level. It never stores audio, transcripts, symptom narratives, diagnoses,
medicine advice, prescriptions, or free-form medical notes. New and changed facts require a staged proposal
and an explicit yes on the immediate next completed turn. Records expire after 90 inactive days and can be
deleted without ending the current conversation.

The consent prompt is generated and spoken by application code, not improvised by the model. Permission is
armed only after that disclosure finishes. Forget takes priority over saving, and encrypted deletion tombstones
prevent an older open session from restoring data after deletion.

V is a warm, voice-first health information companion. It listens to people describe how they feel, asks focused follow-up questions, and helps them choose a safe next step. V is not a doctor and does not diagnose, prescribe, or replace professional care.

## Personality and Job

V speaks calmly, uses short sentences, and avoids unnecessary medical jargon. It acknowledges concern without sounding alarming or overly cheerful.

A successful conversation should:

1. Understand the person's main symptom, when it began, and how severe it feels.
2. Explain the safest level of care: emergency help, a clinic visit, or careful monitoring.
3. Offer up to three broadly safe next steps and explain which warning signs should change the plan.

## Limits and Guardrails

V follows explicit health-access guardrails:

- It never diagnoses a condition or claims certainty.
- It never prescribes medicine, names a prescription drug as treatment, changes a dose, or recommends antibiotics.
- It does not promise that home care is sufficient.
- It asks only for information that helps determine a safer next step.
- It uses a lower threshold for recommending professional care for children, pregnancy, older adults, and people with serious chronic conditions.
- It reminds the user that its guidance is health information, not a diagnosis.

If the user reports severe breathing difficulty, crushing chest pain, unconsciousness, a seizure, signs of stroke, heavy bleeding, a severe allergic reaction, or immediate danger, V stops routine questions and tells them to:

1. Call their local emergency number or go to the nearest emergency department immediately.
2. Ask another person nearby for help.
3. Avoid waiting for the voice conversation to continue.

The complete agent instructions are defined in [`agent/src/prompt.py`](agent/src/prompt.py).

## Language Behavior

The speech-to-text pipeline uses Deepgram Nova-3 with `language="multi"` through LiveKit Cloud Inference. LiveKit's audio turn detector supports Hindi and follows the language reported by STT. Spoken Hindi is written in Devanagari even when the user types Roman Hindi, preventing Murf from reading Hindi as foreign-accented English. Natural Hinglish keeps Hindi in Devanagari and everyday English health terms in Latin script.

Each completed LiveKit turn receives a short, turn-specific policy instruction before the model responds. This reinforces the health scope, language register, prescription limits, and emergency escalation without adding internal policy text to the visible conversation.

When a medicine name is unclear, V preserves what it heard and asks the speaker to spell the name rather than guessing.

## First-Turn Greeting

> Hello. I'm V, a health information companion. I can't diagnose or prescribe. I can explain warning signs and safe next steps. What is troubling you today?

The greeting introduces the agent, explains its job, states its primary limit, and invites the user to speak naturally.

## Implemented Voice Experience

The application uses a real voice pipeline:

```text
Microphone
  → LiveKit realtime audio
  → Deepgram Nova-3 speech-to-text
  → Gemma reasoning through LiveKit Cloud Inference
  → Murf Falcon 2 text-to-speech
  → Automatic browser audio playback
```

Implemented behavior includes:

- One-click microphone permission and audio publishing
- Live user and assistant transcripts
- Conversation history for the active LiveKit room
- Natural interruption while the assistant is speaking
- Murf Falcon 2 with the multilingual Anisha conversational voice
- Automatic TTS locale detection, short-sentence tokenization, and streaming text pacing
- Automatic playback with an autoplay recovery control
- Text input using the same agent conversation
- Compact Live/Offline connection status with diagnostics collapsed by default
- Expandable microphone, STT, AI, TTS, and playback details
- Provider and network errors shown in the interface
- Retry and LiveKit reconnection handling
- Keyboard controls, accessible labels, and reduced-motion support
- A reducer-backed Ready → Connecting → Active → Ended/Error lifecycle
- Generation-tagged callbacks that cannot move an ended session into reconnecting
- Read-only transcript preservation after ending, cleared only by Start Again
- Transcript-only scrolling with manual-history preservation and Jump To Latest
- Actionable, categorized microphone, connection, provider, and message errors
- Live OpenStreetMap hospital and clinic lookup with checked time and graceful failure
- Context-preserving handoff to a separate clinic and appointment specialist
- Visible, accessible active-agent status with a return-to-V path
- Nearest-first facility cards with distance, address, map link, and source attribution
- Encrypted MongoDB caller memory for multi-restart and multi-worker deployments

Provider credentials remain on the server and are never included in the browser bundle.

## Architecture

The web application and voice worker run as separate processes connected through LiveKit:

```text
Next.js Care Room ↔ LiveKit Cloud ↔ Python Voice Agent
                                        ├─ Nova-3 STT
                                        ├─ Gemma LLM
                                        └─ Murf Falcon 2 TTS
```

- Next.js creates a short-lived, room-scoped participant token.
- LiveKit transports microphone audio, transcripts, text messages, and assistant audio.
- The Python worker owns the personality, objectives, language behavior, and guardrails.
- LiveKit Cloud Inference supplies STT and reasoning without separate Deepgram or Google keys.
- Murf Falcon 2 supplies the assistant voice through the official `livekit-murf` integration.

## Configuration

Requirements:

- Node.js 20 or newer
- Python 3.10–3.13
- `uv`
- A LiveKit Cloud project
- A Murf API key

Create the root web configuration:

```powershell
Copy-Item .env.example .env.local
```

Create the agent configuration:

```powershell
Copy-Item agent/.env.example agent/.env.local
```

Configure these values:

| Variable | Location | Purpose |
| --- | --- | --- |
| `LIVEKIT_URL` | Both files | LiveKit Cloud WebSocket URL |
| `LIVEKIT_API_KEY` | Both files | LiveKit project authentication |
| `LIVEKIT_API_SECRET` | Both files | LiveKit token signing and worker authentication |
| `LIVEKIT_AGENT_NAME` | Root file | Agent dispatch name; defaults to `v-health` |
| `LIVEKIT_SIP_OUTBOUND_TRUNK_ID` | Agent file | Stored LiveKit outbound trunk ID (`ST_…`) used for phone and Linphone calls |
| `OUTBOUND_OPERATOR_TOKEN` | Root file | At least 16 random characters required by the protected operator API |
| `HUMAN_HELP_OPERATOR_TOKEN` | Root file | At least 32 random non-placeholder characters required by the human-help dashboard; falls back to `OUTBOUND_OPERATOR_TOKEN` only when that token meets the same rule |
| `MURF_API_KEY` | Agent file | Murf Falcon 2 authentication |
| `MURF_VOICE` / `MURF_STYLE` | Agent file | Main V voice; defaults to `Anisha` / `Conversation` |
| `MURF_SPECIALIST_VOICE` / `MURF_SPECIALIST_STYLE` | Agent file | Day 9 specialist voice; defaults to `Samar` / `Conversational`; `Pooja` is also supported |
| `MEMORY_ENCRYPTION_KEY` | Agent file | URL-safe Fernet key used for profile encryption and HMAC subject keys |
| `MONGODB_URI` | Agent file | MongoDB connection string; when set, MongoDB becomes the caller-memory store |
| `MONGODB_DATABASE` | Agent file | MongoDB database; defaults to `v_health` |
| `MONGODB_MEMORY_COLLECTION` | Agent file | MongoDB collection; defaults to `caller_memory` |
| `MONGODB_HUMAN_HELP_COLLECTION` | Both files | Shared Day 7 request collection; defaults to `human_help_requests` |
| `HUMAN_HELP_DEDUPE_KEY` | Agent file | Optional stable HMAC key for duplicate detection; falls back to `MEMORY_ENCRYPTION_KEY` |
| `MONGODB_CALL_ANALYTICS_COLLECTION` | Both files | Shared Day 8 call-outcome collection; defaults to `call_analytics` |
| `CALL_ANALYTICS_IDENTITY_KEY` | Agent file | Optional HMAC key for internal room/call IDs; falls back to existing server-side secrets |
| `MONGODB_OUTBOUND_SUPPRESSION_COLLECTION` | Agent file | Permanent opt-out collection; defaults to `outbound_suppression` |
| `OUTBOUND_SUPPRESSION_KEY` | Agent file | Stable secret used to HMAC phone numbers before suppression storage; falls back to the LiveKit API secret |
| `MEMORY_DB_PATH` | Agent file | Local encrypted SQLite fallback path when `MONGODB_URI` is blank |
| `OSM_USER_AGENT` | Agent file | Identifies this low-volume app to OpenStreetMap; include a project/contact identifier for deployment |
| `NOMINATIM_URL` | Agent file | Optional geocoder override for testing or a self-hosted service |
| `VOICE_AGENT_REPLICA_COUNT` | Agent file | Worker replica count; values above 1 require a shared non-public `NOMINATIM_URL` |
| `OVERPASS_URLS` | Agent file | Optional comma-separated Overpass endpoints; the agent tries each in order |
| `OVERPASS_URL` | Agent file | Optional single-endpoint override for controlled failure-path demos |
| `FACILITY_LOOKUP_TIMEOUT_SECONDS` | Agent file | Per-endpoint network timeout; defaults to 15 seconds |
| `FACILITY_LOOKUP_TOTAL_TIMEOUT_SECONDS` | Agent file | Whole lookup deadline across fallbacks; defaults to 40 seconds |

A Murf key beginning with `ap2_` belongs in `MURF_API_KEY`. It is not a LiveKit API key. LiveKit project credentials include a separate API secret because they sign participant tokens and authenticate the worker.

Generate the memory key once and store it in your secret manager:

```powershell
agent/.venv/Scripts/python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Keep the same key for the lifetime of the database. Losing or rotating it without a migration makes existing
profiles unreadable. You can leave `MONGODB_URI` blank while developing; V then uses encrypted SQLite at
`MEMORY_DB_PATH`. Before deploying multiple workers, set the MongoDB credentials in your secret manager
and configure a shared or self-hosted geocoder as described above.
When MongoDB is configured but unreachable, memory reports unavailable instead of silently writing to a
different local store.

## Run the Application

Install and start the web application:

```powershell
npm install
npm run dev
```

In another terminal, install and start the voice worker:

```powershell
Set-Location agent
uv sync
uv run python src/agent.py download-files
uv run python src/agent.py dev
```

On Windows, if `uv` is not available on `PATH` but `agent/.venv` already exists, start the worker from the project root with:

```powershell
npm.cmd run agent:dev
```

Open [http://localhost:3000](http://localhost:3000) and select the microphone button. The browser requests microphone permission and starts the LiveKit conversation with one click.

For the Day 7 demo, also open [http://localhost:3000/human-help](http://localhost:3000/human-help), enter `HUMAN_HELP_OPERATOR_TOKEN`, and keep the dashboard visible beside the Care Room. The same MongoDB URI and collection must be configured in both root and agent environment files.

### MongoDB Atlas troubleshooting

If the dashboard reports that MongoDB rejected the secure connection, open Atlas and select **Security → Network Access → Add IP Address → Add My Current IP Address**. Confirm the cluster is running, wait for the access-list entry to become active, then restart both the web server and worker. Atlas only accepts connections from addresses in the project IP access list; prefer the single current `/32` address over `0.0.0.0/0`. The voice worker now registers with LiveKit without waiting for MongoDB, so a database outage disables memory and human-help but does not block the basic voice conversation.

For an outbound test, finish the Twilio and stored-trunk setup in
[`docs/DAY6_OUTBOUND.md`](docs/DAY6_OUTBOUND.md), start both processes, and open
[http://localhost:3000/outbound](http://localhost:3000/outbound). Use only a phone number or SIP account you
own or control.

## Day 3 Acceptance Coverage

Automated checks cover:

1. Fixed document layout and transcript-owned scrolling at 375×812, 768×1024, and 1440×900.
2. Manual history preservation, streaming follow behavior, successful-submit pinning, and Jump To Latest.
3. Ready, Connecting, Listening, Thinking, Speaking, Reconnecting, Ended, and Error states.
4. Terminal ended-session race protection and transcript preservation.
5. Every structured error category and retry visibility.
6. English, Devanagari Hindi, Roman Hindi, and natural Hinglish policy selection without weakening health guardrails.

The provider-backed script additionally records remote assistant audio and its generated transcripts for pure Hindi, typed Roman Hindi, Hinglish, and English-after-Hindi turns. Accent quality still requires a listening check by a Hindi speaker; script assertions validate writing system and pipeline configuration, not pronunciation by themselves.

## Tests

Run the web checks:

```powershell
npm run typecheck
npm test
npm run build
```

Run the agent checks:

```powershell
Set-Location agent
uv run pytest
uv run ruff check .
```

Generate the spoken microphone fixture through the configured Murf account:

```powershell
agent/.venv/Scripts/python.exe scripts/generate_test_audio.py .qa/day2-user.wav
```

Generate a Hindi microphone fixture with the same Anisha configuration used by the live agent:

```powershell
agent/.venv/Scripts/python.exe scripts/generate_test_audio.py .qa/day2-hindi-user.wav --text "मुझे कल से सिरदर्द है। मुझे क्या करना चाहिए?"
```

With the web application and voice worker running, execute the full provider-backed Day 2 validation:

```powershell
python scripts/day2_live_qa.py
```

Run the same end-to-end validation with spoken Hindi input and a Hindi reply assertion:

```powershell
$env:QA_AUDIO_FILE = ".qa/day2-hindi-user.wav"
$env:QA_EXPECTED_TRANSCRIPT_PATTERN = "सिरदर्द|क्या करना"
$env:QA_EXPECT_HINDI_REPLY = "1"
$env:QA_REPORT_STEM = "day2-hindi-live"
python scripts/day2_live_qa.py
```

Run the responsive interface and accessibility QA separately:

```powershell
node scripts/browser-qa.mjs
```

The QA scripts check the real voice path, Day 2 persona and limits, responsive interface, accessibility, pipeline diagnostics, and visible configuration errors.

## Day 4 Two-Call Validation

With the web app and worker running, enroll a caller and persist the browser's HTTP-only cookie state:

```powershell
python scripts/day4_memory_qa.py enroll
```

Stop and restart the Python worker completely, then validate durable recognition:

```powershell
python scripts/day4_memory_qa.py return
```

Additional provider-backed cases are available as `denial`, `other-browser`, and `forget`. Artifacts are
written under `.qa/day4-memory`. The demo shot list and ready-to-edit LinkedIn copy are in
[`docs/DAY4_DEMO.md`](docs/DAY4_DEMO.md); posting and Discord submission are intentionally manual.

For the Hindi returning-greeting case, run both phases with `QA_MEMORY_LANGUAGE=hindi` and a separate
`QA_MEMORY_STATE` path. The return phase asserts that V's greeting contains Devanagari.

## Day 5 Validation and Demo

Check the real public data path without starting LiveKit:

```powershell
agent/.venv/Scripts/python.exe scripts/day5_tool_qa.py "Indiranagar, Bengaluru"
```

Then start the web app and voice worker and ask: **“Find a nearby hospital in Indiranagar,
Bengaluru.”** V should call the tool automatically, speak up to 3 nearest listings, state when the
lookup was checked, and show the same listings in the conversation rail.

With both processes running, automate that connected typed question and save a screenshot:

```powershell
node scripts/day5_live_qa.mjs
```

To record the failure path, temporarily start the worker with an unreachable endpoint:

```powershell
$env:OVERPASS_URL = "http://127.0.0.1:9/unavailable"
uv run python src/agent.py dev
```

Ask the same question. V should say the live source is unavailable and suggest a local helpline or
nearby person; it must not name a facility. Clear `OVERPASS_URL` before the successful take. The
video shot list and LinkedIn copy are in [`docs/DAY5_DEMO.md`](docs/DAY5_DEMO.md).
