# Day 9 — Clinic & Appointment Specialist

## What is implemented

V is the main health-information agent. A separate `ClinicAppointmentAgent` handles one narrow job:

- find nearby Indian clinic, hospital, health-centre, or PHC listings;
- explain general appointment preparation and provider-contact next steps;
- return to V when the caller changes to symptoms, diagnosis, medicine, emergency action, memory, human help, or another topic.

The specialist cannot diagnose, prescribe, book, cancel, reschedule, confirm availability, inspect a calendar, or claim a listed facility is suitable. Its tool interface contains only `find_nearby_health_facilities` and `return_to_main_agent`.

## Handoff sequence

1. The caller asks for clinic finding or appointment logistics.
2. V calls `handoff_to_clinic_specialist` and says: “I'll connect you to our clinic and appointment specialist.”
3. LiveKit switches the active Agent inside the same room.
4. The specialist introduces itself, confirms it heard the request, and continues without repetition.
5. The Care Room label changes from `V · Care guide` to `Clinic & appointment specialist`.
6. If the caller asks a general health question, the specialist announces the return and hands control back to V.

The transfer context is capped at ten recent items and removes previous agent instructions, function calls, handoff records, configuration updates, and empty messages.

## Run it

Terminal 1:

```powershell
npm run dev
```

Terminal 2:

```powershell
Set-Location agent
uv run python src/agent.py dev
```

Open `http://localhost:3000`, start the conversation, and keep both terminals visible enough to capture the handoff tool log if desired.

## Required two-path test

Normal path — say:

> I have had a mild headache since this morning. What should I watch for?

Expected:

- the role remains `V · Care guide`;
- V gives bounded health information;
- no specialist introduction occurs.

Specialist path — say:

> Find a nearby clinic in Indiranagar, Bengaluru, and tell me how to prepare for an appointment.

Expected:

- V announces the transfer;
- the role changes to `Clinic & appointment specialist`;
- the specialist says it heard the request;
- the caller is not asked to repeat the location or request;
- the specialist runs the real OpenStreetMap lookup and gives checked-time, source, and call-ahead caveats.

Optional return path — then say:

> I also have a headache. What warning signs should I watch for?

Expected:

- the specialist announces that this needs V;
- the role returns to `V · Care guide`;
- V continues from the headache request without asking for it again.

## Video shot list

1. Begin on the Care Room with `V · Care guide` visible.
2. Ask the normal headache question and show that no handoff occurs.
3. Ask the Indiranagar clinic-and-appointment question.
4. Capture V's spoken transfer announcement.
5. Capture the visible role change and the specialist introduction.
6. Show the live facility result and source timestamp.
7. Optional: ask the headache follow-up and show the hand-back to V.

Keep the recording short. The essential evidence is the request, announcement, visible role change, specialist continuation, and one normal question that stayed with V.

## LinkedIn copy

Day 9 of 10 Days of Voice Agents: V now knows when to hand a conversation to a focused clinic and appointment specialist. The handoff is announced, carries recent context so callers do not repeat themselves, and can return to V when the topic changes. The specialist uses live OpenStreetMap listings but cannot diagnose, prescribe, book, or invent availability.

I'm building this voice agent with the fastest TTS API — Murf Falcon — as part of 10 Days of Voice Agents by Murf AI.

#VoiceForBharat

Tag the official Murf AI handle before posting. Video publishing and the Discord form remain manual steps.
