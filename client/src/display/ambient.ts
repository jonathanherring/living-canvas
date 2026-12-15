import { Container, Particle, ParticleContainer, Sprite, type Texture } from "pixi.js";
import { hsl, lerpColor } from "./palette";
import { mulberry32 } from "./noise";

type Noise = (x: number, y: number, z: number) => number;
const TAU = Math.PI * 2;

// Cool, watery base colors for the motes before the room adds its mood.
const BASE = [hsl(178, 0.6, 0.62), hsl(196, 0.55, 0.6), hsl(226, 0.45, 0.68), hsl(160, 0.4, 0.7)];

/**
 * The always-on layer: faint motes carried by a slowly evolving flow field,
 * in two depths for parallax, plus a few huge soft lights drifting far behind.
 *
 * Pixi note: a ParticleContainer is a fast path. Every child shares one texture
 * and only the properties marked dynamic are re-uploaded each frame, so a few
 * thousand particles cost about one draw call.
 */
export class Ambient {
  readonly view = new Container();
  private layers: { pc: ParticleContainer<Particle>; depth: number; speed: Float32Array; phase: Float32Array; base: Uint32Array }[] = [];
  private lights: { s: Sprite; ox: number; oy: number; k: number; base: number }[] = [];
  private t = 0;

  constructor(
    spark: Texture,
    glow: Texture,
    private readonly noise: Noise,
    private w: number,
    private h: number,
    private readonly reduced: boolean,
  ) {
    const rand = mulberry32(7);
    for (let i = 0; i < 4; i++) {
      const s = new Sprite(glow);
      s.anchor.set(0.5);
      s.tint = [hsl(190, 0.7, 0.35), hsl(230, 0.6, 0.35), hsl(170, 0.6, 0.3), hsl(205, 0.6, 0.32)][i];
      s.alpha = 0.22;
      s.blendMode = "add";
      this.lights.push({ s, ox: rand(), oy: rand(), k: 0.5 + rand(), base: s.tint });
      this.view.addChild(s);
    }

    const total = this.budget();
    for (const [depth, share] of [[0.25, 0.6], [1, 0.4]] as const) {
      const n = Math.round(total * share);
      const pc = new ParticleContainer<Particle>({ dynamicProperties: { position: true, color: true, vertex: false } });
      pc.blendMode = "add";
      const speed = new Float32Array(n);
      const phase = new Float32Array(n);
      const base = new Uint32Array(n);
      for (let i = 0; i < n; i++) {
        const scale = (depth < 1 ? 0.12 : 0.22) + rand() * (depth < 1 ? 0.1 : 0.22);
        pc.addParticle(
          new Particle({
            texture: spark,
            x: rand() * w,
            y: rand() * h,
            anchorX: 0.5,
            anchorY: 0.5,
            scaleX: scale,
            scaleY: scale,
            tint: (base[i] = BASE[Math.floor(rand() * BASE.length)]),
            alpha: 0,
          }),
        );
        speed[i] = (8 + rand() * 14) * (0.4 + depth * 0.9);
        phase[i] = rand() * TAU;
      }
      this.layers.push({ pc, depth, speed, phase, base });
      this.view.addChild(pc);
    }
    this.resize(w, h);
  }

  /** Mote count scales with screen area, capped for the performance budget. */
  private budget() {
    const n = Math.min(1800, Math.max(500, (this.w * this.h) / 1300));
    return Math.round(this.reduced ? n * 0.4 : n);
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    for (const l of this.lights) l.s.scale.set((Math.max(w, h) * 0.9) / l.s.texture.width);
  }

  // The room's mood: where the tint memory is heading, and where it is now.
  private moodTarget = { color: 0x000000, strength: 0 };
  private mood = { color: 0x000000, strength: 0 };
  private frame = 0;

  /** Called by the scene as feelings accumulate. strength 0 = untouched water. */
  setMood(color: number, strength: number) {
    this.moodTarget = { color, strength };
  }

  update(dt: number) {
    const { w, h, noise } = this;
    const slow = this.reduced ? 0.4 : 1;
    this.t += dt * slow;
    const t = this.t;

    // Ease toward the target mood over ~10 s: no hard cuts.
    const ease = 1 - Math.exp(-dt / 10);
    this.mood.color = lerpColor(this.mood.color, this.moodTarget.color, ease);
    this.mood.strength += (this.moodTarget.strength - this.mood.strength) * ease;
    const deepMood = lerpColor(this.mood.color, 0x000000, 0.45);

    for (const l of this.lights) {
      l.s.tint = lerpColor(l.base, deepMood, this.mood.strength * 0.6);
      l.s.x = w * (l.ox + 0.18 * noise(l.ox * 10, t * 0.015 * l.k, 1));
      l.s.y = h * (l.oy + 0.18 * noise(l.oy * 10, t * 0.015 * l.k, 2));
    }

    const freq = 0.0014;
    this.frame++;
    for (const { pc, depth, speed, phase, base } of this.layers) {
      const ps = pc.particleChildren;
      const z = t * 0.035 + depth * 3;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        const a = noise(p.x * freq, p.y * freq, z) * TAU * 1.2;
        const v = speed[i] * slow;
        p.x += Math.cos(a) * v * dt;
        p.y += (Math.sin(a) * v - 2 * depth) * dt; // a gentle rise, like plankton
        if (p.x < -20) p.x += w + 40; else if (p.x > w + 20) p.x -= w + 40;
        if (p.y < -20) p.y += h + 40; else if (p.y > h + 20) p.y -= h + 40;
        // Bioluminescent twinkle; no fast flashing.
        const tw = 0.5 + 0.5 * Math.sin(t * (0.4 + 0.3 * depth) + phase[i]);
        p.alpha = (depth < 1 ? 0.22 : 0.4) * (0.35 + 0.65 * tw * tw);
        // Re-tint a rotating 1/60th of the motes each frame (cheap, and the change spreads like a slow stain).
        if ((i + this.frame) % 60 === 0) p.tint = lerpColor(base[i], this.mood.color, this.mood.strength * 0.55);
      }
    }
  }
}
