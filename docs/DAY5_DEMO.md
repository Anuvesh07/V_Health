# Day 5 Demo and Post

## 60–90 Second Recording

1. Start on the Care Room with the conversation rail visible.
2. Ask: “Find a nearby hospital in Indiranagar, Bengaluru.”
3. Keep the tool result card on screen while V names the nearest options, OpenStreetMap source, and checked time.
4. Show one map link briefly, then return to the Care Room.
5. For the failure take, restart the worker with `OVERPASS_URL=http://127.0.0.1:9/unavailable` and ask again.
6. Capture V saying the directory is unavailable and giving the local-help fallback without naming a facility.
7. End on the Murf Falcon 2 pipeline status.

Do not show `.env.local`, MongoDB credentials, LiveKit credentials, private caller memory, or terminal logs
that contain secrets.

## LinkedIn Draft

Day 5 of **10 Days of Voice Agents**: I gave my Health Access voice agent a real nearby-care tool.

When someone asks for a hospital or clinic and shares their city, district, or locality, V now calls a
live OpenStreetMap lookup, calculates the nearest options, says when the data was checked, and shows the
addresses on screen. I also built the failure path: if the live source times out, V explains what happened
and suggests a safer local next step instead of going silent or inventing an answer.

Caller preferences are consent-first and encrypted, with MongoDB ready for durable production memory.
The voice agent speaks through the fastest TTS API — **Murf Falcon**.

Built as part of **10 Days of Voice Agents** by @Murf AI.

#VoiceForBharat #VoiceAI #BuildInPublic

Replace `@Murf AI` with the official LinkedIn page mention selected from LinkedIn’s mention picker before posting.
After publishing, submit the post URL through the form shared on Discord.
