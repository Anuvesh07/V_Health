# Day 8 — Call Analytics

V Health records one privacy-bounded outcome when each browser or SIP agent job ends. The dashboard reads those real MongoDB records; it has no sample or hardcoded metric values.

## Success definition

A call is successful when the caller reaches at least one of these Health Access outcomes:

- V completes a safety-bounded response after a caller turn.
- A live nearby-care lookup completes.
- A consented human-help request is created.

A call is failed when it ends first. Failure categories include no response, incomplete interaction, provider or setup failure, busy, no answer, voicemail, immediate hang-up, opt-out, and wrong person. “Failed” describes the objective, not necessarily a software defect.

## Data boundary

Each record contains only:

- a random dashboard reference;
- browser or SIP channel;
- successful or failed outcome and one bounded reason;
- English, Hindi, Hinglish, or not detected;
- start/end time, duration, and caller-turn count.

The internal room or call ID is HMAC-hashed before storage and never returned by the API. Records contain no caller name, subject ID, phone number, SIP address, destination, transcript, symptom text, medical detail, password, OTP, PIN, account number, or free-form model summary.

## Configuration

Use the same MongoDB database in the root web configuration and `agent/.env.local`:

| Variable | Location | Purpose |
|---|---|---|
| `MONGODB_URI` | Both | Shared MongoDB connection string |
| `MONGODB_DATABASE` | Both | Database name; defaults to `v_health` |
| `MONGODB_CALL_ANALYTICS_COLLECTION` | Both | Analytics collection; defaults to `call_analytics` |
| `CALL_ANALYTICS_IDENTITY_KEY` | Agent | Optional HMAC key for internal call IDs |

The analytics dashboard opens directly without an access-code screen. Its API exposes only aggregate metrics and the bounded, non-identifying fields listed above. The analytics identity key falls back to the human-help dedupe key, memory encryption key, then LiveKit API secret.

Restart both processes after changing configuration:

```powershell
npm.cmd run dev
npm.cmd run agent:dev
```

Open [http://localhost:3000/analytics](http://localhost:3000/analytics). The real dashboard loads immediately.

## Demo: successful path

1. Open the Care Room and analytics dashboard side by side.
2. Select **Last 30 days**, **All channels**, and **All languages**.
3. Note the Total calls and Successful calls values.
4. Start a browser conversation and say: “I have a mild headache after working all day. What safe next step should I take?”
5. Let V complete its response, then end the conversation.
6. Wait up to 10 seconds for live refresh, or select **Refresh**.
7. Show Total calls and Successful calls each increasing by one and open the new recent outcome.

## Demo: failure path

1. Note Total calls and Failed calls.
2. Start a new conversation and end it before giving V a caller turn.
3. Refresh analytics.
4. Show Total calls and Failed calls increasing with **No caller response**.

The dashboard refreshes every 10 seconds while visible. Filters re-run the MongoDB aggregation for the selected time period, channel, and language rather than filtering hardcoded client data.
