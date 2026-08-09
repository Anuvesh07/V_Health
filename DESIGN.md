# V Design System

## Product Thesis

V is a calm, voice-first care room for people around the world. The screen has one job: help someone begin a safe symptom conversation without needing to understand AI, forms, or medical language.

## Signature

The **Vital Halo** is the product's visual memory: a stethoscope-like central diaphragm surrounded by slow, vital-sign breathing rings. It is quiet while idle, expands while listening, gathers inward while thinking, and ripples while speaking. It is the single expressive visual; the surrounding interface stays disciplined.

## Tokens

- Background — Night Clinic (`oklch(0.16 0.025 194)`): deep teal, never pure black.
- Surface — Quiet Teal (`oklch(0.21 0.028 192)`): cards and conversation rail.
- Primary — Vital Mint (`oklch(0.80 0.105 166)`): healthy, active, connected.
- Warm accent — Amber Pulse (`oklch(0.82 0.14 78)`): human warmth, microphone focus, urgency markers.
- Text — Soft Ivory (`oklch(0.94 0.015 103)`): primary copy.
- Muted — Clinical Mist (`oklch(0.70 0.03 184)`): support copy and timestamps.
- Destructive — Coral Red (`oklch(0.66 0.20 29)`): emergency and end-call actions only.

All UI code uses semantic CSS variables (`--background`, `--foreground`, `--card`, `--primary`, `--muted`, `--destructive`, `--border`, `--ring`) rather than raw color values.

## Typography

- Display: Newsreader, used sparingly for the greeting and human, reassuring statements.
- Interface: Manrope, used for controls, body copy, and navigation.
- Utility: Manrope with tabular numerals for timestamps and status data.

The interface follows a compact scale: page title `text-xl font-bold`, section title `text-lg font-semibold`, card title `text-sm font-semibold`, body `text-sm`, metadata `text-xs text-muted-foreground`.

## Shape & Depth

- Radius: `0.625rem`, derived through small, medium, large, and extra-large variants.
- Shadows: outline and soft card shadows only. Atmosphere comes from light, not elevation stacks.
- Touch targets: at least 44px; the main microphone target is 72px.
- Focus: a high-contrast 3px `focus-visible` ring.

## Layout

Desktop uses a two-zone care room. The voice stage owns the visual center; a 23rem conversation rail keeps context visible. Mobile becomes one continuous column with a sticky action dock.

```text
Desktop                         Mobile
┌─────────────────┬─────────┐   ┌──────────────┐
│ header          │ context │   │ header       │
│                 │ rail    │   │ voice stage  │
│   Vital Halo    │         │   │ status       │
│                 │ cards   │   │ conversation │
│ status + prompt │         │   │ action dock  │
└─────────────────┴─────────┘   └──────────────┘
```

## Motion

Only the Vital Halo carries ambient motion. Other motion is functional: message arrival, panel reveal, and state transitions. Motion changes only `transform` and `opacity`, remains interruptible, and is disabled or simplified with `prefers-reduced-motion`.

## Voice & Copy

Warm, direct, and plain. Controls name outcomes: “Start Talking,” “Send Message,” “End Conversation.” Medical uncertainty is explicit. Every urgent state gives a next step. The assistant never diagnoses and never presents itself as a doctor.

## Caller Memory

Memory is communicated through one compact, static header status. It never becomes a second expressive
animation system and never exposes saved health facts. “Welcome Back” and “Remembered” may open the
confirmed Forget action during an active call. Every status uses text as well as an icon, protects long
names and scripts with truncation, and announces asynchronous changes politely.
