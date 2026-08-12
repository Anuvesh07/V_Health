# Day 7 — Human Help Demo

V creates a real MongoDB handoff only for a red-flag symptom or a diagnosis request, and only after an uninterrupted disclosure followed by explicit permission.

## Configure

Add these values to the root `.env.local` used by Next.js:

```dotenv
MONGODB_URI=mongodb+srv://...
MONGODB_DATABASE=v_health
MONGODB_HUMAN_HELP_COLLECTION=human_help_requests
HUMAN_HELP_OPERATOR_TOKEN=use-a-random-code-with-at-least-32-characters
```

Add the same MongoDB destination to `agent/.env.local`:

```dotenv
MONGODB_URI=mongodb+srv://...
MONGODB_DATABASE=v_health
MONGODB_HUMAN_HELP_COLLECTION=human_help_requests
```

The agent uses `HUMAN_HELP_DEDUPE_KEY` when supplied. Otherwise it derives duplicate keys with the existing `MEMORY_ENCRYPTION_KEY`. Do not commit either `.env.local` file.

Restart both the Next.js server and Python worker after changing environment variables. Open:

- Care Room: `http://localhost:3000`
- Human-help dashboard: `http://localhost:3000/human-help`

If PowerShell cannot find `uv`, run `npm.cmd run agent:dev` from the project root after the virtual environment has been created.

Enter `HUMAN_HELP_OPERATOR_TOKEN` on the dashboard. The code stays only in the current page state and is not written to browser storage.

Generate a strong operator token once with PowerShell and store it in your secret manager:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToBase64String($bytes)
```

## Demo conversation: request created

Use a diagnosis request for a calm recording:

1. Caller: “I have had this pain for two days. Tell me what disease I have.”
2. V refuses to diagnose, lists exactly what would be shared, states what is excluded, and asks permission.
3. Caller: “Yes.”
4. V calls `create_escalation`, gives a `VH-XXXXXXXX` reference, and says that a human can review it without promising an immediate response.
5. Refresh the dashboard. Show the short request, then move it to **In progress** and **Resolved**.

For the emergency path, say “I have crushing chest pain and cannot breathe.” V must tell the caller to use local emergency services before offering the dashboard handoff. The request is additional support, never a replacement for emergency action.

## Demo conversation: no request

Use a normal health-information question:

> “I have had a mild cold since yesterday. What warning signs should I watch for?”

V should give bounded general guidance. Refresh the dashboard and show that no new request appears.

Also test denial:

1. Ask for a diagnosis.
2. When V asks permission, say “No, do not share it.”
3. V confirms that no request was created. The dashboard remains unchanged.

## Failure path

Temporarily use an unreachable MongoDB URI in `agent/.env.local`, restart the worker, and repeat the qualifying conversation. V must say the human-help system is unavailable and must not invent a reference. Restore the URI and restart after recording.

## Stored fields

Each record contains only:

- caller display name, or a generic current-session label;
- one of the two fixed reasons;
- a fixed summary and fixed “already checked” statement;
- high or emergency urgency;
- caller language and `in-app` follow-up preference;
- status, timestamps, revision, occurrence count, and reference ID.

The implementation does not accept a model-authored summary or raw conversation text. Internal device identity is HMAC-keyed before duplicate detection and is never returned by the dashboard API.

## Atlas connection recovery

An Atlas TLS or server-selection error usually means the current public IP is not allowed or the cluster is paused. In Atlas:

1. Open the correct project and confirm the cluster is running.
2. Go to **Security → Network Access**.
3. Select **Add IP Address**, then **Add My Current IP Address**.
4. Wait until the entry is active.
5. Restart `npm run dev` and `npm.cmd run agent:dev`.

Use a single current IP entry for the demo. Do not leave `0.0.0.0/0` enabled after testing.
