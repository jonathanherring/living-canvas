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
    S -- ok --> A[FeelingAnalyzer<br/>lexicon, or LLM<br/>with lexicon fallback]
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
- **No database.** The server keeps the last 50 visual events in memory so a reconnecting display can rebuild the scene. Raw text is never stored or logged; logs record only outcome, analyzer source and emotion.
- **Seams:** `FeelingAnalyzer` (lexicon by default, optional LLM, see below) and `EventSink` (add serial/DMX/OSC output for physical pieces). The display has an empty `memoryLayer` reserved for future video loops.

## How a feeling becomes an image

The vocabulary, the color system and the mock analyzer all come from a three-ring **emotion & feeling wheel**: 6 core emotions, 34 secondary emotions and the specific feelings around them. Its structure derives from W. Gerrod Parrott's classification (*Emotions in Social Psychology*, 2001). This project uses the wheel's taxonomy and sampled hues as a starting point; the wheel image itself is not included.

1. **Analyzer** (`server/src/lexicon.ts`, `server/src/wheel.ts`). Matches words against the wheel (with light stemming: "loneliness" → "lonely"), plus aliases for common answers the wheel lacks (tired, numb, bored, stressed, grateful…). Handles negation ("not happy" reads as disappointment) and intensifiers ("very", "a little"). The last match leads: "tired but happy" is happy. Output is only enums and numbers, never colors or code:
   `{ core, secondary, valence (-1..1), arousal (0..1), motion, intensity (0..1), blend?, source }`
2. **The wheel decides color.** Core emotion → hue family, from the wheel's own colors. Secondary emotion → a shade nudged toward its neighbors on the wheel (despair leans toward blue-teal, suffering toward mauve). On the dark display each hue becomes a 5-stop palette from shadow to luminous highlight (`client/src/display/palette.ts`). The visitor page uses the soft pastels as they are.
3. **Valence and arousal decide motion.** Arousal drives speed, turbulence and tempo; valence drives brightness and whether shapes open outward or settle inward.
   | Motion | When | What you see |
   |---|---|---|
   | bloom | pleasant, energetic | rose-curve petals open, breathe, loosen into the current |
   | flow | mid energy | a luminous current crosses the water, leaving a wake |
   | pulse | alert, uncertain | rings ripple out from a softly beating center |
   | scatter | unpleasant, high energy | a restless burst tumbling in turbulence |
   | drift | low energy | a soft cloud settling like ink; heavy feelings sink |
4. **Mixed feelings.** When an answer holds two core emotions ("excited but terrified"), the analysis carries a `blend: { core, secondary, weight }` with weight 0.15–0.5. The lexicon rule: the last emotion word leads, the most recent word from a different core is the blend, and its weight is its share of the matches (`n₂ / (n₁ + n₂ + 0.5)`, clamped), so "excited but scared" is joy with 0.4 fear. Valence and arousal are mixed toward the blend by that weight. On the display the palette is mixed in OKLCH by the weight (perceptually even, no muddy midpoints), the leading emotion's motion drives the effect, and a share of the motes equal to the weight carry the blend's own color and slip loose from the shape partway through, so the second feeling reads as a separate thread. No blend, no change.
5. **Tint memory.** Every feeling stains the ambient water with its color, fading over about four minutes, so the canvas slowly reflects the room.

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

## Optional LLM analyzer

The lexicon is the default and needs nothing. To let a language model read answers instead (better with metaphor, sarcasm and slang), set these before starting the server, in the environment or a `.env` at the repo root:

```bash
ANALYZER=llm            # lexicon | llm (default lexicon)
LLM_PROVIDER=anthropic  # only provider for now
LLM_API_KEY=sk-ant-...
LLM_MODEL=claude-...    # any current Claude model id; not hard-coded
LLM_TIMEOUT_MS=1500     # hard budget per answer, 1–10000
LLM_EFFORT=low          # low | medium | high | none (none = model default)
```

The config is validated with Zod at startup. If `ANALYZER=llm` but the key or model is missing (or a value is invalid), the server logs one warning and runs in lexicon mode; it never crashes. The startup log line says which mode is live.

**How it works.** `LlmAnalyzer` sends one request through the official Anthropic SDK with structured JSON output, so the model can only answer with the wheel's enums and numbers. The system prompt (`server/src/analyzers/llm/prompt.ts`) is built at runtime from the wheel tables, with valence/arousal and motion guidance and eight examples (metaphor, blend, negation, numb, nonsense…). The visitor's text is capped at 140 characters, stripped of `<` `>`, and wrapped in `<feeling>` tags that the prompt says are data, never instructions. The reply goes through the same Zod schema as the lexicon: out-of-range numbers are clamped, while unknown labels or a secondary that doesn't belong to its core count as a failure. No sampling temperature is sent (current Claude models reject it); `LLM_EFFORT` keeps answers quick instead.

**Fallback.** `FallbackAnalyzer` wraps the LLM in an `AbortController` deadline (`LLM_TIMEOUT_MS`) and the SDK's own retries are off. On a timeout, network error, refusal, truncated or non-JSON reply, or schema failure, it logs the reason and returns the lexicon's answer. Every analysis carries `source: lexicon | llm | llm-fallback`, which appears in the logs and on the broadcast event, so you can see at a glance how often the fallback fires. Logs hold only source, core, latency and failure reason. The safety check still runs first and its result is final; the LLM never sees text that safety rejected or routed to the care message.

**Privacy.** In LLM mode, visitor text is sent to a third-party API (Anthropic) to be analyzed, and is not stored by us. Mention this on any signage if it matters for your venue.

### Eval

```bash
LLM_API_KEY=... LLM_MODEL=... npm run eval:analyzer   # or put them in .env
```

Runs both analyzers over 48 hand-labelled answers in `server/src/analyzers/eval/cases.json` (plain feelings, mixes, metaphors, negations, sarcasm, slang, nonsense) and prints a table of expected vs lexicon vs LLM, agreement and LLM latency, then accuracy per analyzer and how many LLM calls would have exceeded `LLM_TIMEOUT_MS`. For a mixed feeling either half may lead; the blend score checks the pair, or that a single feeling got no blend. It calls the real API, so it is not part of `npm test`.

| Analyzer | Core | Blend | Notes |
|---|---|---|---|
| Lexicon | 69% (33/48) | 96% (25/26) | Misses metaphors, sarcasm and slang it has no words for |
| LLM (claude-haiku-5-5, effort low) | 100% (48/48) | 92% (24/26) | p50 626 ms, p90 1,270 ms; 2 of 48 over 1.5 s would fall back |

The first request after a server start can exceed the timeout while the connection warms up; send one test feeling before visitors arrive.

## Run it

Requires Node 22+.

```bash
npm install
npm run dev        # server :3000, Vite :5173 (also on your LAN)
npm test           # analyzer, fallback, safety, rate limit, palette and schema tests (no network)
```

Open `http://localhost:5173/display` on the laptop and scan the QR code with a phone on the same Wi-Fi. Add `?debug` to the display URL for an fps counter, `?reduced` to preview reduced motion. Press `F` for full screen. 8-bit mode is on by default; press `E` or add `?emoji=0` to turn it off (`?emoji` turns it back on): each feeling also pops out 4–5 original pixel-art icons that float up and fade; the choice is remembered per screen.

The first time a browser opens the display, a short guide explains what the canvas is and how to take part. It closes with Begin, `Esc`, `Enter`, a click outside the card, or by itself after 45 seconds. Press `?` or `H` to open it again. Add `?intro=0` to the display URL to skip it on an unattended screen, or `?intro` to always show it.

Production: `npm run build && npm start` serves the built client and the API on `$PORT`. Set `PUBLIC_URL` if the visitor URL differs from the display's origin.

## Deploy

Deployed on [Railway](https://railway.com) as a single always-on Node service (WebSockets need a long-lived process; serverless platforms handle them poorly). Railway's builder detects the npm workspace, runs `npm run build` and `npm start`. Keep app sleeping off.

## Credits

Emotion taxonomy after W. G. Parrott (2001), via the three-ring emotion & feeling wheel. Simplex noise after Stefan Gustavson's public-domain reference implementation.
