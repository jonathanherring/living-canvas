# Living Canvas

An interactive art installation. Visitors answer one prompt on their phone:

> **What are you feeling right in this moment?**

Each answer becomes a wordless visual event on a shared full-screen canvas: a bloom, a current, a pulse of light in a dark tide pool. The words never appear on the display. The canvas has a slow ambient life of its own, and as more people take part it fills with color and motion, and its water slowly takes on the mood of the room.

- **`/`**: the visitor page. Phone-first, no login, no personal data.
- **`/display`**: the canvas, for a big screen or projector. Scan the QR code in the corner to join.

## How it works

```mermaid
flowchart LR
  P["Phone /"] -- "POST /api/feelings {text}" --> V
  subgraph Server["Node server (one process)"]
    V[Validate<br/>Zod, 1–140 chars] --> R[Rate limit<br/>per device + per IP]
    R --> S{Safety}
    S -- slur/abuse --> X["'Try putting it another way'<br/>nothing broadcast"]
    S -- crisis phrase --> C[Care event<br/>love/tenderness bloom<br/>+ 988 message to visitor]
    S -- ok --> A[FeelingAnalyzer<br/>lexicon mock]
    A --> Z[Zod-validate output<br/>fallback: peaceful/drift]
    C --> E[VisualEvent<br/>id, seed, params]
    Z --> E
    E --> B[(Ring buffer<br/>last 50, memory only)]
    E --> K[EventSink: WebSocketSink]
  end
  K -- "ws: snapshot, then event" --> D["Display /display<br/>PixiJS v8"]
  B -. on connect .-> K
```

- **One repo, npm workspaces:** `shared/` (types + Zod schemas), `server/` (Express + `ws` on one port), `client/` (Vue 3 + Vite; Pixi loads only on `/display`).
- **No database.** The server keeps the last 50 visual events in memory so a reconnecting display can rebuild the scene. Raw text is never stored or logged; logs record only outcome and emotion.
- **Seams for later:** `FeelingAnalyzer` (swap the lexicon for an LLM) and `EventSink` (add serial/DMX/OSC output for physical pieces). The display has an empty `memoryLayer` reserved for future video loops.

## How a feeling becomes an image

The vocabulary, the color system and the mock analyzer all come from a three-ring **emotion & feeling wheel**: 6 core emotions, 34 secondary emotions and the specific feelings around them. Its structure derives from W. Gerrod Parrott's classification (*Emotions in Social Psychology*, 2001). This project uses the wheel's taxonomy and sampled hues as a starting point; the wheel image itself is not included.

1. **Analyzer** (`server/src/lexicon.ts`, `server/src/wheel.ts`). Matches words against the wheel (with light stemming: "loneliness" → "lonely"), plus aliases for common answers the wheel lacks (tired, numb, bored, stressed, grateful…). Handles negation ("not happy" reads as disappointment) and intensifiers ("very", "a little"). The last match wins: "tired but happy" is happy. Output is only enums and numbers, never colors or code:
   `{ core, secondary, valence (-1..1), arousal (0..1), motion, intensity (0..1) }`
2. **The wheel decides color.** Core emotion → hue family, from the wheel's own colors. Secondary emotion → a shade nudged toward its neighbors on the wheel (despair leans toward blue-teal, suffering toward mauve). On the dark display each hue becomes a 5-stop palette from shadow to luminous highlight (`client/src/display/palette.ts`). The visitor page uses the soft pastels as they are.
3. **Valence and arousal decide motion.** Arousal drives speed, turbulence and tempo; valence drives brightness and whether shapes open outward or settle inward.
   | Motion | When | What you see |
   |---|---|---|
   | bloom | pleasant, energetic | rose-curve petals open, breathe, loosen into the current |
   | flow | mid energy | a luminous current crosses the water, leaving a wake |
   | pulse | alert, uncertain | rings ripple out from a softly beating center |
   | scatter | unpleasant, high energy | a restless burst tumbling in turbulence |
   | drift | low energy | a soft cloud settling like ink; heavy feelings sink |
4. **Tint memory.** Every feeling stains the ambient water with its color, fading over about four minutes, so the canvas slowly reflects the room.

Particle counts and durations are renderer decisions, derived from intensity and a performance budget (pooled particles in Pixi `ParticleContainer`s; steady 60 fps on a laptop at 1080p). `prefers-reduced-motion` halves particle counts and slows everything down.

## Safety

The display never shows text, so the public-display risk is low by design. The real risk with this prompt is someone signalling distress.

- **Crisis phrases** (a short explicit list in `server/src/safety.ts`): the submission is *not* rejected. The visitor sees a short, warm message with the 988 Suicide & Crisis Lifeline (call or text 988, US), and their feeling still appears on the canvas as a soft tenderness bloom, so they aren't singled out.
- **Slurs and abuse:** quietly rejected with "Try putting it another way". Nothing is broadcast.
- **Never log raw text.** Only outcome, emotion and timestamp.
- **Fail closed:** if anything in the pipeline throws, nothing is broadcast and the visitor sees "The canvas is resting".
- **Rate limits:** 3 submissions at once, then 1 per 10 s per device, with a looser per-IP cap so a whole room on one Wi-Fi still works, and a whole-room cap of about 2 feelings a second so a flood can't swamp the canvas.
- **Origin checks:** the API and the display socket only accept requests from the canvas's own origin (plus `PUBLIC_URL` / `ALLOWED_ORIGINS`), so other sites can't drive it through visitors' browsers.
- **Connection caps:** visitors never hold a socket, only displays do: at most 20 in total and 4 per IP (`MAX_DISPLAYS`, `MAX_DISPLAYS_PER_IP`). Display sockets are receive-only; one that sends anything is closed.

## Run it

Requires Node 22+.

```bash
npm install
npm run dev        # server :3000, Vite :5173 (also on your LAN)
npm test           # analyzer, safety, rate limit and schema tests
```

Open `http://localhost:5173/display` on the laptop and scan the QR code with a phone on the same Wi-Fi. Add `?debug` to the display URL for an fps counter, `?reduced` to preview reduced motion. Press `F` for full screen. 8-bit mode is on by default; press `E` or add `?emoji=0` to turn it off (`?emoji` turns it back on): each feeling also pops out 4–5 original pixel-art icons that float up and fade; the choice is remembered per screen.

Production: `npm run build && npm start` serves the built client and the API on `$PORT`. Set `PUBLIC_URL` if the visitor URL differs from the display's origin.

## Deploy

Deployed on [Railway](https://railway.com) as a single always-on Node service (WebSockets need a long-lived process; serverless platforms handle them poorly). Railway's builder detects the npm workspace, runs `npm run build` and `npm start`. Keep app sleeping off.

## Credits

Emotion taxonomy after W. G. Parrott (2001), via the three-ring emotion & feeling wheel. Simplex noise after Stefan Gustavson's public-domain reference implementation.
