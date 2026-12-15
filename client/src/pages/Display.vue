<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Application, Graphics } from "pixi.js";
import { WS_PATH, type DisplayMessage, type VisualEvent } from "@lc/shared";
import { WHEEL_PASTEL } from "../palette";

const host = ref<HTMLDivElement>();
let app: Application | undefined;
let socket: WebSocket | undefined;
let closed = false;

const LIFETIME_MS = 15_000;

function spawn(ev: VisualEvent) {
  if (!app) return;
  const age = Date.now() - ev.createdAt;
  if (age > LIFETIME_MS) return; // too old to animate (snapshot replay)
  // Seeded position so the same event lands in the same place on every display.
  const rand = mulberry32(ev.seed);
  const g = new Graphics()
    .circle(0, 0, 40 + ev.intensity * 80)
    .fill({ color: WHEEL_PASTEL[ev.core], alpha: 0.8 });
  g.position.set(rand() * app.screen.width, rand() * app.screen.height);
  g.blendMode = "add";
  app.stage.addChild(g);

  let t = age;
  const tick = (ticker: { deltaMS: number }) => {
    t += ticker.deltaMS;
    const k = t / LIFETIME_MS;
    g.scale.set(0.3 + k * 1.2);
    g.alpha = Math.sin(Math.PI * Math.min(k, 1));
    if (k >= 1) {
      app!.ticker.remove(tick);
      g.destroy();
    }
  };
  app.ticker.add(tick);
}

function connect(attempt = 0) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  socket = new WebSocket(`${proto}://${location.host}${WS_PATH}`);
  socket.onopen = () => (attempt = 0);
  socket.onmessage = (m) => {
    const msg = JSON.parse(m.data) as DisplayMessage;
    if (msg.type === "snapshot") msg.events.forEach(spawn);
    else spawn(msg.event);
  };
  socket.onclose = () => {
    if (closed) return;
    const delay = Math.min(30_000, 500 * 2 ** attempt) * (0.5 + Math.random() / 2);
    setTimeout(() => connect(attempt + 1), delay);
  };
}

onMounted(async () => {
  app = new Application();
  await app.init({ resizeTo: window, background: "#0b1020", antialias: true });
  host.value!.appendChild(app.canvas);
  connect();
});

onBeforeUnmount(() => {
  closed = true;
  socket?.close();
  app?.destroy(true);
});

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
</script>

<template><div ref="host" class="display" /></template>

<style scoped>
.display { position: fixed; inset: 0; overflow: hidden; }
</style>
