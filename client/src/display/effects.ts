import { Container, Particle, ParticleContainer, Sprite, type Texture } from "pixi.js";
import type { VisualEvent } from "@lc/shared";
import { mulberry32 } from "./noise";
import { paletteFor, samplePalette, type Palette } from "./palette";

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
    this.palette = paletteFor(ev.core, ev.secondary);
    this.bright = lerp(0.6, 1, (ev.valence + 1) / 2);
  }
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
  private slots: number[];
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
  private slots: number[];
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
