# Day 6 Outbound Calling

## Use case

V makes a medication reminder, vaccination reminder, or triage follow-up only after the recipient requested
that call. The operator submits the controlled number through `/outbound`; the browser cannot create a call
without the server-side operator access code.

## Twilio and LiveKit setup

1. Buy or select a Twilio number that is allowed to call the destination country.
2. Create a Twilio Elastic SIP trunk, configure its termination SIP URI, attach a credential list, and
   associate the Twilio number. Follow LiveKit's
   [Twilio SIP trunk guide](https://docs.livekit.io/telephony/start/providers/twilio/).
3. In LiveKit Cloud, open **Telephony → SIP trunks**, create an **Outbound** stored trunk, and use the Twilio
   termination address (`<your-trunk>.pstn.twilio.com`), caller number, username, and password. Keep those
   credentials in LiveKit or your secret manager—never in this repository. The resulting ID starts with `ST_`.
4. Put that ID in `LIVEKIT_SIP_OUTBOUND_TRUNK_ID` for the agent worker. Set a random
   `OUTBOUND_OPERATOR_TOKEN` of at least 16 characters on the web app. Configure `MONGODB_URI` and a stable
   `OUTBOUND_SUPPRESSION_KEY` on the agent worker.
5. Start the web app and agent worker, then open `http://localhost:3000/outbound`.

LiveKit's [stored outbound trunk documentation](https://docs.livekit.io/telephony/making-calls/outbound-trunk/)
also shows the equivalent CLI setup. Do not put SIP authentication flags or resulting credentials in a shell
history recording, screenshot, demo video, or committed file.

## PC-only Linphone demo

Linphone mode uses a stored LiveKit outbound trunk pointed at `sip.linphone.org` over TLS. For a reliable demo,
use a caller identity on the trunk and a different receiver account signed in to the Linphone desktop application.

1. Create two free Linphone accounts using Linphone's
   [account guide](https://www.linphone.org/en/docs/create-linphone-account/). Keep the receiver signed in and
   registered in the Linphone PC app.
2. In LiveKit Cloud, create an outbound trunk with address `sip.linphone.org`, transport TLS, and number
   `sip:caller_username`. Put its `ST_...` ID in `LIVEKIT_SIP_OUTBOUND_TRUNK_ID` in `agent/.env.local`.
3. Start the web app and agent, open `/outbound`, and enter the receiver as
   `sip:receiver_username@sip.linphone.org`.
4. Review the masked SIP account and place the call. Keep Linphone open and confirm its account shows as
   registered before recording.

Never enter a Linphone password in the operator console or commit it. The browser receives only the receiver
address and the agent receives only the stored trunk ID. Linphone describes free accounts as community service
without a service guarantee, so direct SIP can fail even with correct application configuration. In that case,
use the Twilio/E.164 route for the final recording.

## Safe live test

1. Use a phone number or Linphone receiver account you own or control.
2. Choose a purpose and language, enter the operator access code, and check the authorization statement.
3. Review the masked number before selecting **Place call now**.
4. Answer the phone. Confirm the first two sentences say who is calling, why, and how to stop calls.
5. Say “stop calling me” (or “दोबारा कॉल मत करो”). V should acknowledge the opt-out and end the call.
6. Try the same number again. The worker should block it before creating a SIP participant.

The agent uses LiveKit's documented `CreateSIPParticipant` flow with `wait_until_answered`, catches SIP
failures, and classifies answering-machine results. See the official
[outbound call guide](https://docs.livekit.io/telephony/making-calls/outbound-calls/) and
[answering-machine detection guide](https://docs.livekit.io/telephony/features/answering-machine-detection/).

## Outcome policy

| Outcome | Behavior | Retry policy |
| --- | --- | --- |
| Human / uncertain | Deliver the required opening, then converse | No automatic retry |
| Busy | End without speaking | At most one operator-initiated retry after 30 minutes |
| No answer | End without speaking | At most one operator-initiated retry after 4 hours |
| Voicemail | Leave a generic, privacy-safe message | No retry |
| Mailbox unavailable | End without leaving health details | At most one operator-initiated retry after 4 hours |
| Immediate hang-up | Respect the disconnect | No retry |
| IVR | Do not navigate it | No retry |
| Suppression/config/store failure | Do not place the call | No retry until corrected |

## Recording checklist

- Keep `.env.local`, Twilio/Linphone credentials, MongoDB credentials, full destinations, and private health details
  outside the recording.
- Record the phone ringing and the consent-first opening.
- Demonstrate the opt-out or one graceful provider failure.
- Show the Murf Falcon 2 pipeline without exposing secrets.

## LinkedIn draft

Day 6 of **10 Days of Voice Agents**: my Health Access voice agent can now make permission-gated outbound
calls for reminders and triage follow-ups.

The call opens by saying who V is, why it is calling, and how to stop future calls. I added Twilio-backed
LiveKit telephony, answering-machine detection, privacy-safe voicemail, explicit busy/no-answer/hang-up
outcomes, and permanent opt-out suppression in MongoDB. Hindi is always spoken from Devanagari text, while
natural Hinglish keeps each language in its correct script.

The agent speaks through the fastest TTS API — **Murf Falcon**. Built as part of **10 Days of Voice Agents**
by @Murf AI.

#VoiceForBharat #VoiceAI #BuildInPublic

Replace `@Murf AI` with the official LinkedIn page mention selected from LinkedIn's mention picker. After
publishing, submit the post URL, name, and email through the Day 6 submission form.
