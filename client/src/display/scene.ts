import { Application, Container, Sprite, Text } from "pixi.js";
import type { VisualEvent } from "@lc/shared";
import { Ambient } from "./ambient";
import { Bloom, Drift, Effect, Flow, ParticlePool, Pulse, Scatter, type Stage } from "./effects";
import { paletteForEvent } from "./palette";
import { EmojiBurst } from "./emoji";
import { createNoise3D, mulberry32 } from "./noise";
import { makeBackground, makeGlow, makeSpark } from "./textures";

const MAX_EVENT_PARTICLES = 4000;

/**
 * Owns the Pixi application and the layer stack, back to front:
 *   background → ambient → memoryLayer (empty, for future video loops) → halos → events
 *
 * Pixi note: the stage is a scene graph of Containers. Draw order is child order,
 * and a Container's transform/alpha apply to everything inside it.
 */
export class LivingScene {
  readonly app = new Application();
  private stageInfo!: Stage;
  private bg!: Sprite;
  private ambient!: Ambient;
  readonly memoryLayer = new Container();
  private halos = new Container();
  private pool!: ParticlePool;
  private effects: Effect[] = [];
  private glow = makeGlow();
  private seen = new Set<string>();
  private fps?: Text;
  private reduced = false;
  /** Recent feelings for the tint memory: color, weight, time. */
  private memory: { color: number; weight: number; at: number }[] = [];
  private nextMoodAt = 0;
  /** Optional 8-bit emoji bursts (toggle with E or ?emoji). */
  emoji = false;
  private emojiLayer = new Container();
  private bursts: EmojiBurst[] = [];

  async mount(host: HTMLElement, opts: { reduced: boolean; debug: boolean }) {
    await this.app.init({
      resizeTo: host,
      background: "#060a1c",
      antialias: false, // everything is soft sprites; MSAA buys nothing here
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio, 1.5), // retina at 4K would blow the fill-rate budget
      powerPreference: "high-performance",
    });
    host.appendChild(this.app.canvas);

    this.reduced = opts.reduced;
    const { width: w, height: h } = this.app.screen;
    this.stageInfo = { w, h, t: 0, noise: createNoise3D(mulberry32(1234)), reduced: opts.reduced };

    this.bg = new Sprite(makeBackground());
    this.ambient = new Ambient(makeSpark(), this.glow, this.stageInfo.noise, w, h, opts.reduced);
    this.pool = new ParticlePool(makeSpark(), opts.reduced ? MAX_EVENT_PARTICLES / 2 : MAX_EVENT_PARTICLES);
    this.app.stage.addChild(this.bg, this.ambient.view, this.memoryLayer, this.halos, this.pool.view, this.emojiLayer);

    if (opts.debug) {
      this.fps = new Text({ text: "", style: { fill: 0xffffff, fontSize: 14, fontFamily: "monospace" } });
      this.fps.position.set(10, 10);
      this.app.stage.addChild(this.fps);
    }

    this.app.renderer.on("resize", () => this.layout());
    this.layout();
    // Pixi note: the ticker is the frame loop (requestAnimationFrame underneath).
    this.app.ticker.add((tk) => this.update(Math.min(tk.deltaMS / 1000, 1 / 20)));
  }

  private layout() {
    const { width: w, height: h } = this.app.screen;
    this.stageInfo.w = w;
    this.stageInfo.h = h;
    this.bg.width = w;
    this.bg.height = h;
    this.ambient.resize(w, h);
  }

  /** Add an event. `age` lets a reconnecting display skip what has already faded. */
  spawn(ev: VisualEvent) {
    if (this.seen.has(ev.id)) return; // snapshot after reconnect can repeat events
    this.seen.add(ev.id);
    if (this.seen.size > 500) this.seen = new Set([...this.seen].slice(-200));

    const age = (Date.now() - ev.createdAt) / 1000;
    this.remember(ev);
    if (age > 20) return; // already faded on other screens: it only colors the memory
    if (this.pool.available < 60) return; // over budget: let the room breathe

    const s = this.stageInfo;
    const Kind = { bloom: Bloom, flow: Flow, drift: Drift, pulse: Pulse, scatter: Scatter }[ev.motion];
    const effect = new Kind(ev, this.pool, this.halos, this.glow, s);
    effect.initBlend(Math.min(s.w, s.h));
    if (age > effect.life) return effect.dispose();
    // Snapshot after a reconnect: fast-forward so it picks up where the other screens are.
    while (effect.age < age - 0.1) effect.step(0.1, s);
    this.effects.push(effect);
    if (this.emoji && age < 2 && this.bursts.length < 12) {
      this.bursts.push(new EmojiBurst(ev, effect.origin, this.emojiLayer, Math.min(s.w, s.h), this.reduced));
    }
  }

  /**
   * Tint memory: every feeling leaves a trace in the ambient water that fades
   * with a ~4 minute time constant, so the canvas slowly reflects the room's mood.
   */
  private remember(ev: VisualEvent) {
    this.memory.push({ color: paletteForEvent(ev)[2], weight: 0.4 + ev.intensity, at: ev.createdAt });
    if (this.memory.length > 60) this.memory.shift();
    this.nextMoodAt = 0;
  }

  private updateMood(now: number) {
    let r = 0, g = 0, b = 0, total = 0;
    for (const m of this.memory) {
      const w = m.weight * Math.exp(-(now - m.at) / 240_000);
      r += ((m.color >> 16) & 255) * w;
      g += ((m.color >> 8) & 255) * w;
      b += (m.color & 255) * w;
      total += w;
    }
    if (total < 1e-3) return this.ambient.setMood(0, 0);
    const color = (Math.round(r / total) << 16) | (Math.round(g / total) << 8) | Math.round(b / total);
    this.ambient.setMood(color, Math.min(1, total / 4)); // ~4 fresh feelings tint the room fully
  }

  private update(dt: number) {
    const s = this.stageInfo;
    s.t += dt;
    const now = Date.now();
    if (now >= this.nextMoodAt) {
      this.updateMood(now);
      this.nextMoodAt = now + 2000;
    }
    this.ambient.update(dt);
    const edt = this.reduced ? dt * 0.6 : dt; // reduced motion: everything unfolds more slowly
    for (const e of this.effects) e.step(edt, s);
    for (const b of this.bursts) b.update(edt);
    if (this.bursts.some((b) => b.done)) {
      this.bursts = this.bursts.filter((b) => (b.done ? (b.dispose(), false) : true));
    }
    if (this.effects.some((e) => e.done)) {
      this.effects = this.effects.filter((e) => (e.done ? (e.dispose(), false) : true));
    }
    if (this.fps && Math.floor(s.t * 4) !== Math.floor((s.t - dt) * 4)) {
      this.fps.text = `${Math.round(this.app.ticker.FPS)} fps · ${this.effects.length} effects · ${this.pool.capacity - this.pool.available} motes`;
    }
  }

  destroy() {
    this.app.destroy(true, { children: true, texture: true });
  }
}
