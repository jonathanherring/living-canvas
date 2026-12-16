import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { WebSocketServer } from "ws";
import { WS_PATH, type VisualEvent } from "@lc/shared";
import { createAnalyzer } from "./analyzers/config.js";
import { RateLimiter, createSubmissionLimiter } from "./rateLimit.js";
import { DisplayGate, clientIp, createOriginCheck } from "./guard.js";
import { RingBuffer, WebSocketSink } from "./events.js";
import { handleFeeling } from "./pipeline.js";

// Optional .env at the repo root (e.g. LLM settings). Real env vars win; Railway sets its own.
const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT ?? 3000);
const app = express();
app.set("trust proxy", 1); // real client IP behind Render/Fly/Railway proxies
app.use(express.json({ limit: "2kb" }));

const server = createServer(app);
const originOk = createOriginCheck();
const gate = new DisplayGate(Number(process.env.MAX_DISPLAYS ?? 20), Number(process.env.MAX_DISPLAYS_PER_IP ?? 4));
const wss = new WebSocketServer({
  server,
  path: WS_PATH,
  maxPayload: 256, // displays never send; anything bigger than a ping is abuse
  verifyClient: ({ req }, done) => {
    if (!originOk(req.headers.origin, req.headers.host)) return done(false, 403, "Forbidden");
    const ip = clientIp(req);
    if (!gate.admit(ip)) return done(false, 429, "Too many displays");
    (req as { lcIp?: string }).lcIp = ip;
    done(true);
  },
});
wss.on("connection", (socket, req) => {
  const ip = (req as { lcIp?: string }).lcIp ?? clientIp(req);
  socket.once("close", () => gate.release(ip));
});

// Whole-room cap on top of the per-device and per-IP limits: even a flood from many
// devices can't push more than ~2 feelings a second (burst 20) onto the canvas.
const roomLimit = new RateLimiter(20, 500);
const deviceLimit = createSubmissionLimiter();
const history = new RingBuffer<VisualEvent>(50);
const { analyzer, mode } = createAnalyzer();
console.log(JSON.stringify({ at: Date.now(), analyzer: mode }));
const deps = {
  analyzer,
  history,
  limit: (ip: string, clientId: string | undefined) => deviceLimit(ip, clientId) && roomLimit.take("room"),
  sinks: [new WebSocketSink(wss, history)],
};

app.get("/health", (_req, res) => {
  res.json({ ok: true, displays: wss.clients.size, events: history.toArray().length });
});

// Where phones should go. PUBLIC_URL in production; in dev the display falls back to the LAN IP,
// because a QR code pointing at "localhost" is useless to a phone.
app.get("/api/config", (_req, res) => {
  const lanIp = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === "IPv4" && !i.internal)?.address;
  res.json({ publicUrl: process.env.PUBLIC_URL ?? null, lanIp: lanIp ?? null });
});

app.post("/api/feelings", async (req, res) => {
  if (!originOk(req.headers.origin, req.headers.host)) {
    res.status(403).json({ status: "rejected", reason: "invalid", message: "Open the canvas page to share a feeling." });
    return;
  }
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
