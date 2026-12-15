import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { WebSocketServer } from "ws";
import { WS_PATH, type VisualEvent } from "@lc/shared";
import { LexiconAnalyzer } from "./lexicon.js";
import { createSubmissionLimiter } from "./rateLimit.js";
import { RingBuffer, WebSocketSink } from "./events.js";
import { handleFeeling } from "./pipeline.js";

const PORT = Number(process.env.PORT ?? 3000);
const app = express();
app.set("trust proxy", 1); // real client IP behind Render/Fly/Railway proxies
app.use(express.json({ limit: "2kb" }));

const server = createServer(app);
const wss = new WebSocketServer({ server, path: WS_PATH });
const history = new RingBuffer<VisualEvent>(50);
const deps = { analyzer: new LexiconAnalyzer(), history, limit: createSubmissionLimiter(), sinks: [new WebSocketSink(wss, history)] };

app.get("/health", (_req, res) => {
  res.json({ ok: true, displays: wss.clients.size, events: history.toArray().length });
});

app.post("/api/feelings", async (req, res) => {
  const { status, body } = await handleFeeling(req.body, req.ip ?? "unknown", deps);
  res.status(status).json(body);
});

// In production the server also serves the built client (SPA fallback for /display).
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api|ws|health).*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

server.listen(PORT, () => console.log(`living-canvas server on :${PORT}`));
