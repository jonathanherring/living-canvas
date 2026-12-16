import { Container, Particle, ParticleContainer, Sprite, type Texture } from "pixi.js";
import type { VisualEvent } from "@lc/shared";
import { mulberry32 } from "./noise";
import { paletteFor, paletteForEvent, samplePalette, type Palette } from "./palette";

type Noise = (x: number, y: number, z: number) => number;
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOutCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const smooth = (x: number) => { x = clamp01(x); return x * x * (3 - 2 * x); };

export interface Stage {
  w: number;
  h: number;
  t: number;
  noise: Noise;
  reduced: boolean;
}

/**
 * A fixed pool of particles living in one ParticleContainer. Effects borrow
 * slots and give them back, so nothing is allocated or garbage collected while
 * the show runs. Idle slots just sit at alpha 0.
 */
export class ParticlePool {
  readonly view: ParticleContainer<Particle>;
  private free: number[] = [];
  readonly ps: Particle[] = [];

  constructor(texture: Texture, readonly capacity: number) {
    this.view = new ParticleContainer<Particle>({ dynamicProperties: { position: true, vertex: true, color: true } });
    this.view.blendMode = "add";
    for (let i = 0; i < capacity; i++) {
      const p = new Particle({ texture, anchorX: 0.5, anchorY: 0.5, alpha: 0 });
      this.ps.push(p);
      this.view.addParticle(p);
      this.free.push(capacity - 1 - i);
    }
  }
  get available() { return this.free.length; }
  take(n: number): number[] {
    return this.free.splice(Math.max(0, this.free.length - n), n);
  }
  release(slots: number[]) {
    for (const s of slots) this.ps[s].alpha = 0;
    this.free.push(...slots);
  }
}

export abstract class Effect {
  age = 0;
  abstract readonly life: number;
  protected readonly rand: () => number;
  protected readonly palette: Palette;
  /** Valence lifts brightness: pleasant feelings glow, unpleasant ones are dimmer and denser. */
  protected readonly bright: number;

  constructor(protected readonly ev: VisualEvent, protected readonly pool: ParticlePool, protected readonly halos: Container) {
    this.rand = mulberry32(ev.seed);
    this.palette = paletteForEvent(ev); // blended in OKLCH when the event has a blend
    this.bright = lerp(0.6, 1, (ev.valence + 1) / 2);
  }

  /** Pool slots this effect borrowed. */
  protected slots: number[] = [];
  /** Effects that recompute positions from scratch each frame (vs. integrating velocity). */
  protected absolute = true;

  // --- Blend: a share of the motes (= blend weight) wear the pure blend color and drift away.
  private blendIdx: number[] = [];
  private blendTint = new Uint32Array(0);
  private blendDir = new Float32Array(0);
  private blendSpeed = new Float32Array(0);
  private blendDist = new Float32Array(0);

  /** Call once after construction. Without a blend, nothing changes. */
  initBlend(minDim: number) {
    const b = this.ev.blend;
    if (!b || this.slots.length === 0) return;
    const bp = paletteFor(b.core, b.secondary);
    const n = Math.max(1, Math.round(this.slots.length * b.weight));
    const r = mulberry32(this.ev.seed ^ 0xb1e4d);
    this.blendIdx = Array.from({ length: n }, (_, j) => Math.floor((j * this.slots.length) / n));
    this.blendTint = new Uint32Array(n);
    this.blendDir = new Float32Array(n);
    this.blendSpeed = new Float32Array(n);
    this.blendDist = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      this.blendTint[j] = samplePalette(bp, lerp(0.55, 0.95, r()));
      this.blendDir[j] = r() * TAU;
      this.blendSpeed[j] = minDim * lerp(0.025, 0.07, r());
      const p = this.pool.ps[this.slots[this.blendIdx[j]]];
      p.tint = this.blendTint[j];
      p.scaleX *= 1.2; // a touch larger so the second color reads from across the room
      p.scaleY *= 1.2;
    }
  }

  /** One frame: the effect's own motion, then the blend motes peel away from it. */
  step(dt: number, s: Stage) {
    this.update(dt, s);
    if (this.blendIdx.length === 0) return;
    const loosen = smooth((this.age - this.life * 0.2) / (this.life * 0.45));
    for (let j = 0; j < this.blendIdx.length; j++) {
      const p = this.pool.ps[this.slots[this.blendIdx[j]]];
      const v = this.blendSpeed[j] * loosen * dt;
      this.blendDist[j] += v;
      const d = this.absolute ? this.blendDist[j] : v; // absolute effects reset positions every frame
      p.x += Math.cos(this.blendDir[j]) * d;
      p.y += Math.sin(this.blendDir[j]) * d;
      p.tint = this.blendTint[j]; // effects that re-tint per frame (flow) would otherwise overwrite it
    }
  }
  /** Where the effect is born; extras like emoji bursts start here. */
  origin = { x: 0, y: 0 };
  get done() { return this.age >= this.life; }
  /** Fade in fast, breathe, fade out over the last third. */
  protected envelope(fadeIn = 1.2) {
    return smooth(this.age / fadeIn) * (1 - smooth((this.age - this.life * 0.62) / (this.life * 0.38)));
  }
  abstract update(dt: number, s: Stage): void;
  abstract dispose(): void;
}

/**
 * Bloom: petals of light open outward from a point, breathe, then loosen into
 * the current and fade. Arousal sets how fast it opens and how much it shivers.
 */
export class Bloom extends Effect {
  readonly life: number;
  private cx: number;
  private cy: number;
  private R: number;
  private rot: number;
  private spin: number;
  private core: Sprite;
  private openTime: number;
  // per-particle: angle, radius fraction, petal radius, phase, drift x/y
  private a: Float32Array; private f: Float32Array; private rr: Float32Array; private ph: Float32Array;
  private dx: Float32Array; private dy: Float32Array;

  constructor(ev: VisualEvent, pool: ParticlePool, halos: Container, glow: Texture, s: Stage) {
    super(ev, pool, halos);
    const r = this.rand;
    const { arousal, intensity } = ev;
    this.life = lerp(18, 10, arousal);
    this.openTime = lerp(4.5, 1.6, arousal);
    const m = Math.min(s.w, s.h);
    this.cx = lerp(0.18, 0.82, r()) * s.w;
    this.cy = lerp(0.2, 0.8, r()) * s.h;
    this.origin = { x: this.cx, y: this.cy };
    this.R = m * lerp(0.1, 0.22, intensity) * lerp(0.9, 1.15, r());
    this.rot = r() * TAU;
    this.spin = (r() < 0.5 ? -1 : 1) * lerp(0.02, 0.09, arousal);
    const petals = 4 + Math.floor(r() * 5);

    const want = Math.round(lerp(160, 360, intensity) * (s.reduced ? 0.5 : 1));
    this.slots = pool.take(want);
    const n = this.slots.length;
    this.a = new Float32Array(n); this.f = new Float32Array(n); this.rr = new Float32Array(n); this.ph = new Float32Array(n);
    this.dx = new Float32Array(n); this.dy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Rose curve: within each petal's sector, reach = cos(θ·petals/2), so lobes
      // form naturally. Most motes trace the petal's edge, the rest fill it softly.
      const petal = Math.floor(r() * petals);
      const theta = (r() - 0.5) * (TAU / petals);
      const a = (petal / petals) * TAU + theta;
      const reach = Math.cos((theta * petals) / 2) ** 0.8;
      const edge = r() < 0.6;
      const f = edge ? lerp(0.9, 1.02, r()) : Math.pow(r(), 0.6);
      this.a[i] = a; this.f[i] = f; this.rr[i] = f * reach; this.ph[i] = r() * TAU;
      const p = pool.ps[this.slots[i]];
      p.tint = samplePalette(this.palette, lerp(0.8, 0.3, f)); // luminous inside, deep at the rim
      const sc = (edge ? lerp(0.22, 0.34, r()) : lerp(0.3, 0.16, f)) * lerp(0.85, 1.15, r());
      p.scaleX = p.scaleY = sc;
    }

    this.core = new Sprite(glow);
    this.core.anchor.set(0.5);
    this.core.position.set(this.cx, this.cy);
    this.core.tint = this.palette[2];
    this.core.blendMode = "add";
    this.core.scale.set((this.R * 2.6) / glow.width);
    this.core.alpha = 0;
    halos.addChild(this.core);
  }

  update(dt: number, s: Stage) {
    this.age += dt;
    const { age, R, cx, cy } = this;
    const env = this.envelope() * this.bright;
    const open = easeOutCubic(age / this.openTime);
    const breathe = 1 + 0.06 * Math.sin(age * lerp(0.9, 2.4, this.ev.arousal));
    const release = smooth((age - this.life * 0.5) / (this.life * 0.5)); // 0 → 1 as it loosens
    this.rot += this.spin * dt;
    const jitter = this.ev.arousal * 3;

    for (let i = 0; i < this.slots.length; i++) {
      const p = this.pool.ps[this.slots[i]];
      const r = R * this.rr[i] * open * breathe;
      const a = this.a[i] + this.rot;
      // Once released, each mote is carried off by the flow field.
      if (release > 0) {
        const fa = s.noise(p.x * 0.002, p.y * 0.002, s.t * 0.05) * TAU;
        this.dx[i] += Math.cos(fa) * 18 * release * dt + Math.cos(a) * 10 * release * dt;
        this.dy[i] += Math.sin(fa) * 18 * release * dt + Math.sin(a) * 10 * release * dt;
      }
      p.x = cx + Math.cos(a) * r + this.dx[i] + Math.sin(age * 3 + this.ph[i]) * jitter;
      p.y = cy + Math.sin(a) * r + this.dy[i] + Math.cos(age * 2.6 + this.ph[i]) * jitter;
      const tw = 0.75 + 0.25 * Math.sin(age * 1.7 + this.ph[i]);
      p.alpha = env * tw * lerp(0.3, 0.85, this.f[i]); // dim center so additive overlap doesn't blow out
    }
    this.core.alpha = env * 0.4 * (0.85 + 0.15 * Math.sin(age * 1.3)) * (1 - release * 0.6);
    this.core.scale.set(((R * 2.6) / this.core.texture.width) * lerp(0.4, 1, open) * breathe);
  }

  dispose() {
    this.pool.release(this.slots);
    this.core.destroy();
  }
}

/**
 * Flow: a luminous current. A head travels through the flow field and sheds
 * motes that linger behind it like a wake. Arousal sets speed and turbulence.
 */
export class Flow extends Effect {
  readonly life: number;
  protected override absolute = false;
  private born: Float32Array; // time each mote was shed (-1 = not yet)
  private vx: Float32Array; private vy: Float32Array; private ph: Float32Array;
  private hx: number; private hy: number; private heading: number;
  private emitDur: number; private moteLife: number; private speed: number; private turb: number;
  private next = 0;
  private head: Sprite;
  private zoff: number;

  constructor(ev: VisualEvent, pool: ParticlePool, halos: Container, glow: Texture, s: Stage) {
    super(ev, pool, halos);
    const r = this.rand;
    const { arousal, intensity } = ev;
    this.emitDur = lerp(9, 5, arousal);
    this.moteLife = lerp(8, 5, arousal);
    this.life = this.emitDur + this.moteLife;
    this.speed = Math.min(s.w, s.h) * lerp(0.06, 0.2, arousal);
    this.turb = lerp(0.6, 1.8, arousal);
    this.zoff = r() * 100;
    this.hx = lerp(0.15, 0.85, r()) * s.w;
    this.hy = lerp(0.15, 0.85, r()) * s.h;
    this.origin = { x: this.hx, y: this.hy };
    // Head toward the middle so the current crosses the canvas.
    this.heading = Math.atan2(s.h / 2 - this.hy, s.w / 2 - this.hx) + (r() - 0.5) * 1.2;

    const want = Math.round(lerp(140, 340, intensity) * (s.reduced ? 0.5 : 1));
    this.slots = pool.take(want);
    const n = this.slots.length;
    this.born = new Float32Array(n).fill(-1);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.ph[i] = r() * TAU;
      const p = pool.ps[this.slots[i]];
      p.scaleX = p.scaleY = lerp(0.18, 0.42, r());
      p.alpha = 0;
    }

    this.head = new Sprite(glow);
    this.head.anchor.set(0.5);
    this.head.tint = this.palette[3];
    this.head.blendMode = "add";
    this.head.scale.set((Math.min(s.w, s.h) * 0.16) / glow.width);
    this.head.alpha = 0;
    halos.addChild(this.head);
  }

  update(dt: number, s: Stage) {
    this.age += dt;
    const { age } = this;
    const n = this.slots.length;

    // Steer the head through its own slice of the noise field.
    if (age < this.emitDur) {
      const turn = s.noise(this.hx * 0.0015, this.hy * 0.0015, this.zoff + age * 0.15) * this.turb;
      this.heading += turn * dt;
      this.hx += Math.cos(this.heading) * this.speed * dt;
      this.hy += Math.sin(this.heading) * this.speed * dt;
      // Shed motes evenly over the emission window.
      const due = Math.min(n, Math.floor((age / this.emitDur) * n));
      for (; this.next < due; this.next++) {
        const i = this.next;
        this.born[i] = age;
        const p = this.pool.ps[this.slots[i]];
        const side = (this.rand() - 0.5) * 18;
        p.x = this.hx + Math.cos(this.heading + Math.PI / 2) * side;
        p.y = this.hy + Math.sin(this.heading + Math.PI / 2) * side;
        this.vx[i] = Math.cos(this.heading) * this.speed * 0.15;
        this.vy[i] = Math.sin(this.heading) * this.speed * 0.15;
      }
    }
    const headFade = smooth(age / 1.2) * (1 - smooth((age - this.emitDur + 1.5) / 1.5));
    this.head.position.set(this.hx, this.hy);
    this.head.alpha = headFade * 0.5 * this.bright;

    for (let i = 0; i < this.next; i++) {
      const p = this.pool.ps[this.slots[i]];
      const k = (age - this.born[i]) / this.moteLife; // 0 → 1 over the mote's life
      if (k >= 1) { p.alpha = 0; continue; }
      const fa = s.noise(p.x * 0.0018, p.y * 0.0018, this.zoff + s.t * 0.05) * TAU;
      this.vx[i] = this.vx[i] * (1 - dt * 0.8) + Math.cos(fa) * 10 * this.turb * dt;
      this.vy[i] = this.vy[i] * (1 - dt * 0.8) + Math.sin(fa) * 10 * this.turb * dt;
      p.x += this.vx[i] * dt;
      p.y += this.vy[i] * dt;
      p.tint = samplePalette(this.palette, lerp(0.95, 0.25, k)); // cools from bright to deep as it ages
      const tw = 0.8 + 0.2 * Math.sin(age * 2 + this.ph[i]);
      p.alpha = smooth(k / 0.06) * (1 - smooth(k)) * tw * this.bright * 0.9;
    }
  }

  dispose() {
    this.pool.release(this.slots);
    this.head.destroy();
  }
}

function halo(glow: Texture, halos: Container, tint: number, diameter: number, x: number, y: number): Sprite {
  const s = new Sprite(glow);
  s.anchor.set(0.5);
  s.tint = tint;
  s.blendMode = "add";
  s.scale.set(diameter / glow.width);
  s.position.set(x, y);
  s.alpha = 0;
  halos.addChild(s);
  return s;
}

/**
 * Drift: a slow, soft cloud, like ink settling in still water. Pleasant feelings
 * spread and rise a little; unpleasant ones gather inward and sink.
 */
export class Drift extends Effect {
  readonly life: number;
  private cx: number; private cy: number; private R: number;
  private ox: Float32Array; private oy: Float32Array; private ph: Float32Array;
  private core: Sprite;
  private zoff: number;

  constructor(ev: VisualEvent, pool: ParticlePool, halos: Container, glow: Texture, s: Stage) {
    super(ev, pool, halos);
    const r = this.rand;
    this.life = lerp(20, 15, ev.arousal);
    this.zoff = r() * 100;
    const m = Math.min(s.w, s.h);
    this.cx = lerp(0.2, 0.8, r()) * s.w;
    this.cy = lerp(0.2, 0.75, r()) * s.h;
    this.origin = { x: this.cx, y: this.cy };
    this.R = m * lerp(0.1, 0.18, ev.intensity);
    this.slots = pool.take(Math.round(lerp(120, 260, ev.intensity) * (s.reduced ? 0.5 : 1)));
    const n = this.slots.length;
    this.ox = new Float32Array(n); this.oy = new Float32Array(n); this.ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const d = this.R * Math.sqrt(r());
      this.ox[i] = Math.cos(a) * d;
      this.oy[i] = Math.sin(a) * d * 0.7;
      this.ph[i] = r() * TAU;
      const p = pool.ps[this.slots[i]];
      p.tint = samplePalette(this.palette, lerp(0.35, 0.8, r()));
      p.scaleX = p.scaleY = lerp(0.3, 0.6, r());
    }
    this.core = halo(glow, halos, this.palette[1], this.R * 3.2, this.cx, this.cy);
  }

  update(dt: number, s: Stage) {
    this.age += dt;
    const env = this.envelope(3) * this.bright;
    const settle = this.ev.valence < 0 ? -1 : 1; // -1 gathers in and sinks, +1 opens and rises
    const spread = 1 + settle * 0.35 * smooth(this.age / this.life);
    const lift = -settle * 6 * this.age;
    for (let i = 0; i < this.slots.length; i++) {
      const p = this.pool.ps[this.slots[i]];
      const fa = s.noise((this.cx + this.ox[i]) * 0.003, (this.cy + this.oy[i]) * 0.003, this.zoff + this.age * 0.03) * TAU;
      this.ox[i] += Math.cos(fa) * 3 * dt;
      this.oy[i] += Math.sin(fa) * 3 * dt;
      p.x = this.cx + this.ox[i] * spread;
      p.y = this.cy + this.oy[i] * spread + lift;
      p.alpha = env * 0.4 * (0.7 + 0.3 * Math.sin(this.age * 0.6 + this.ph[i]));
    }
    this.core.y = this.cy + lift;
    this.core.alpha = env * 0.35;
  }

  dispose() {
    this.pool.release(this.slots);
    this.core.destroy();
  }
}

/**
 * Pulse: rings of light ripple outward from a point, like a heartbeat in water.
 * Arousal sets the tempo. Rings swell and fade smoothly: no strobing.
 */
export class Pulse extends Effect {
  readonly life: number;
  private rings: number; private interval: number; private ringLife: number;
  private cx: number; private cy: number; private R: number;
  private ang: Float32Array; private ring: Uint8Array; private ph: Float32Array;
  private core: Sprite;

  constructor(ev: VisualEvent, pool: ParticlePool, halos: Container, glow: Texture, s: Stage) {
    super(ev, pool, halos);
    const r = this.rand;
    this.rings = 3 + Math.round(ev.intensity * 3);
    this.interval = lerp(2.4, 1.1, ev.arousal);
    this.ringLife = lerp(6, 3.5, ev.arousal);
    this.life = (this.rings - 1) * this.interval + this.ringLife + 0.5;
    const m = Math.min(s.w, s.h);
    this.cx = lerp(0.2, 0.8, r()) * s.w;
    this.cy = lerp(0.2, 0.8, r()) * s.h;
    this.origin = { x: this.cx, y: this.cy };
    this.R = m * lerp(0.14, 0.26, ev.intensity);
    this.slots = pool.take(Math.round(lerp(150, 300, ev.intensity) * (s.reduced ? 0.5 : 1)));
    const n = this.slots.length;
    this.ang = new Float32Array(n); this.ring = new Uint8Array(n); this.ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.ring[i] = i % this.rings;
      this.ang[i] = r() * TAU;
      this.ph[i] = r() * TAU;
      const p = pool.ps[this.slots[i]];
      p.tint = samplePalette(this.palette, lerp(0.55, 0.95, r()));
      p.scaleX = p.scaleY = lerp(0.18, 0.32, r());
      p.alpha = 0;
    }
    this.core = halo(glow, halos, this.palette[2], this.R * 1.2, this.cx, this.cy);
  }

  update(dt: number, s: Stage) {
    this.age += dt;
    for (let i = 0; i < this.slots.length; i++) {
      const p = this.pool.ps[this.slots[i]];
      const k = (this.age - this.ring[i] * this.interval) / this.ringLife;
      if (k <= 0 || k >= 1) { p.alpha = 0; continue; }
      const a = this.ang[i];
      const wobble = 1 + 0.08 * s.noise(Math.cos(a) * 1.5, Math.sin(a) * 1.5, this.age * 0.4 + this.ring[i]);
      const rad = this.R * easeOutCubic(k) * wobble;
      p.x = this.cx + Math.cos(a) * rad;
      p.y = this.cy + Math.sin(a) * rad;
      p.alpha = Math.sin(Math.PI * k) ** 1.5 * this.bright * (0.75 + 0.25 * Math.sin(this.age * 2 + this.ph[i]));
    }
    // The heart glows softly with each beat.
    const beat = (this.age % this.interval) / this.interval;
    const beating = this.age < (this.rings - 1) * this.interval + this.interval;
    this.core.alpha = this.envelope(0.8) * this.bright * (0.25 + (beating ? 0.2 * Math.exp(-beat * 4) : 0));
  }

  dispose() {
    this.pool.release(this.slots);
    this.core.destroy();
  }
}

/**
 * Scatter: a restless burst. Motes fly apart, tumble in strong turbulence,
 * then lose their energy and are carried off. For high-energy unpleasant feelings.
 */
export class Scatter extends Effect {
  readonly life: number;
  protected override absolute = false;
  private vx: Float32Array; private vy: Float32Array; private ph: Float32Array;
  private core: Sprite;
  private zoff: number;

  constructor(ev: VisualEvent, pool: ParticlePool, halos: Container, glow: Texture, s: Stage) {
    super(ev, pool, halos);
    const r = this.rand;
    this.life = lerp(13, 8, ev.arousal);
    this.zoff = r() * 100;
    const m = Math.min(s.w, s.h);
    const cx = lerp(0.2, 0.8, r()) * s.w;
    const cy = lerp(0.2, 0.8, r()) * s.h;
    this.origin = { x: cx, y: cy };
    this.slots = pool.take(Math.round(lerp(140, 320, ev.intensity) * (s.reduced ? 0.5 : 1)));
    const n = this.slots.length;
    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.ph = new Float32Array(n);
    const burst = m * lerp(0.15, 0.4, ev.arousal) * lerp(0.7, 1.1, ev.intensity);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const v = burst * Math.sqrt(r());
      this.vx[i] = Math.cos(a) * v;
      this.vy[i] = Math.sin(a) * v;
      this.ph[i] = r() * TAU;
      const p = pool.ps[this.slots[i]];
      p.x = cx + Math.cos(a) * 6;
      p.y = cy + Math.sin(a) * 6;
      p.tint = samplePalette(this.palette, lerp(0.25, 0.9, r()));
      p.scaleX = p.scaleY = lerp(0.14, 0.3, r());
    }
    this.core = halo(glow, halos, this.palette[2], m * 0.25, cx, cy);
  }

  update(dt: number, s: Stage) {
    this.age += dt;
    const env = this.envelope(0.5) * this.bright;
    const drag = Math.exp(-1.6 * dt);
    const turb = 60 * this.ev.arousal;
    for (let i = 0; i < this.slots.length; i++) {
      const p = this.pool.ps[this.slots[i]];
      const fa = s.noise(p.x * 0.004, p.y * 0.004, this.zoff + this.age * 0.5) * TAU * 2;
      this.vx[i] = this.vx[i] * drag + Math.cos(fa) * turb * dt;
      this.vy[i] = this.vy[i] * drag + Math.sin(fa) * turb * dt;
      p.x += this.vx[i] * dt;
      p.y += this.vy[i] * dt;
      p.alpha = env * 0.85 * (0.7 + 0.3 * Math.sin(this.age * 5 + this.ph[i]));
    }
    this.core.alpha = env * 0.4 * (1 - smooth(this.age / 3));
  }

  dispose() {
    this.pool.release(this.slots);
    this.core.destroy();
  }
}
