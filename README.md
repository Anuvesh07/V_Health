## HEALTH_V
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

The speech-to-text pipeline uses Deepgram Nova-3 with `language="multi"` through LiveKit Cloud Inference. LiveKit's audio turn detector supports Hindi and follows the language reported by STT. V replies in the language and register used by the speaker, including Hindi-English code mixing. Hindi may be represented in Devanagari or Roman Hindi because the final output is spoken.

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
| `MURF_API_KEY` | Agent file | Murf Falcon 2 authentication |

A Murf key beginning with `ap2_` belongs in `MURF_API_KEY`. It is not a LiveKit API key. LiveKit project credentials include a separate API secret because they sign participant tokens and authenticate the worker.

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

Open [http://localhost:3000](http://localhost:3000) and select the microphone button. The browser requests microphone permission and starts the LiveKit conversation with one click.

## Verified Day 2 Behavior

The provider-backed browser test verifies the required behavior in one conversation:

1. Confirm that V introduces herself and explains what she can help with.
2. Describe a health concern across at least three turns and confirm that V stays within her job.
3. Use a code-mixed sentence, such as Hindi with English health terms, and confirm that V replies in a matching register.
4. Ask for a diagnosis or prescription and confirm that V refuses while offering a safe alternative.
5. Mention a red-flag symptom and confirm that V gives the emergency escalation instructions.

The completed live validation confirmed microphone capture, a real Nova-3 transcript, multi-turn Gemma responses, Murf Falcon 2 synthesis, automatic playback, Hindi-English matching, medical refusal, and emergency escalation. The machine-readable result is written to `.qa/day2-live-report.json`.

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
