import { Application, Container, Sprite, Text } from "pixi.js";
import type { VisualEvent } from "@lc/shared";
import { Ambient } from "./ambient";
import { Bloom, Effect, Flow, ParticlePool, type Stage } from "./effects";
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

    const { width: w, height: h } = this.app.screen;
    this.stageInfo = { w, h, t: 0, noise: createNoise3D(mulberry32(1234)), reduced: opts.reduced };

    this.bg = new Sprite(makeBackground());
    this.ambient = new Ambient(makeSpark(), this.glow, this.stageInfo.noise, w, h, opts.reduced);
    this.pool = new ParticlePool(makeSpark(), opts.reduced ? MAX_EVENT_PARTICLES / 2 : MAX_EVENT_PARTICLES);
    this.app.stage.addChild(this.bg, this.ambient.view, this.memoryLayer, this.halos, this.pool.view);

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
    if (age > 20) return; // already faded; Day 4 applies its tint to the ambient memory instead
    if (this.pool.available < 60) return; // over budget: let the room breathe

    const s = this.stageInfo;
    // Day 3 ships bloom and flow; the other motions borrow the closest one until Day 4.
    const effect =
      ev.motion === "flow" || ev.motion === "drift"
        ? new Flow(ev, this.pool, this.halos, this.glow, s)
        : new Bloom(ev, this.pool, this.halos, this.glow, s);
    if (age > 0.5) effect.age = Math.min(age, effect.life - 0.1);
    this.effects.push(effect);
  }

  private update(dt: number) {
    const s = this.stageInfo;
    s.t += dt;
    this.ambient.update(dt);
    for (const e of this.effects) e.update(dt, s);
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
