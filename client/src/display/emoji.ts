import { Container, Sprite, Texture } from "pixi.js";
import type { CoreEmotion, SecondaryEmotion, VisualEvent } from "@lc/shared";
import { mulberry32 } from "./noise";
import { paletteFor, type Palette } from "./palette";

/**
 * Optional "8-bit" mode: when a feeling lights up, a few pixel-art icons pop out
 * of it, float up and fade. The icons are an original set drawn here as tiny
 * bitmaps and colored from the event's own palette, so they stay on-palette.
 *
 *   # body (glow)   + highlight   o shadow (eyes, mouths)   . transparent
 */
const ICONS = {
  heart: [".##.##.", "#+#####", "#######", "#######", ".#####.", "..###..", "...#..."],
  smile: ["..####..", ".######.", "#o####o#", "########", "#o####o#", "##oooo##", ".######.", "..####.."],
  sad: ["..####..", ".######.", "#o####o#", "########", "##oooo##", "#o####o#", ".######.", "..####.."],
  angry: ["..####..", ".o####o.", "##o##o##", "#o####o#", "########", "##oooo##", ".######.", "..####.."],
  gasp: ["..####..", ".######.", "#++##++#", "#oo##oo#", "########", "###oo###", ".##oo##.", "..####.."],
  sun: ["....+....", ".+..#..+.", "...###...", "..##+##..", "+##+++##+", "..#####..", "...###...", ".+..#..+.", "....+...."],
  star: ["...#...", "...#...", "###+###", ".#####.", "..###..", ".##.##.", "#.....#"],
  flower: [".#...#.", "###.###", ".#+++#.", "..+o+..", ".#+++#.", "###.###", ".#...#."],
  drop: ["..#..", "..#..", ".###.", ".#+#.", "##+##", "#####", ".###."],
  rain: [".###.....", "#####.##.", "#########", ".#######.", ".........", ".+..+..+.", "+..+..+.."],
  flame: ["...#...", "..##...", "..###.#", ".####.#", ".##+###", "##+++##", "##+o+##", ".#####."],
  bolt: ["...###", "..###.", ".###..", "#####.", "..###.", ".###..", ".##...", "#....."],
  ghost: ["..###..", ".#####.", "#o###o#", "#######", "#######", "#######", "#.#.#.#"],
  bang: ["###", "###", "###", ".#.", ".#.", "...", "###", "###"],
  what: [".###.", "#...#", "....#", "...#.", "..#..", "..#..", ".....", "..#.."],
} as const;
type Icon = keyof typeof ICONS;

const BY_CORE: Record<CoreEmotion, Icon[]> = {
  joy: ["smile", "sun", "star", "flower"],
  love: ["heart", "heart", "flower", "smile"],
  fear: ["gasp", "ghost", "bolt", "drop"],
  anger: ["angry", "flame", "bolt", "flame"],
  sadness: ["sad", "drop", "rain", "drop"],
  surprise: ["gasp", "bang", "star", "what"],
};
const BY_SECONDARY: Partial<Record<SecondaryEmotion, Icon[]>> = {
  confused: ["what", "what", "gasp", "star"],
  peaceful: ["flower", "smile", "heart", "sun"],
  tenderness: ["heart", "heart", "flower", "heart"],
  despair: ["rain", "drop", "sad", "rain"],
  terror: ["ghost", "gasp", "bolt", "ghost"],
  elation: ["star", "sun", "smile", "bang"],
};

const cache = new Map<string, Texture>();
function iconTexture(icon: Icon, key: string, p: Palette): Texture {
  const id = `${icon}|${key}`;
  let t = cache.get(id);
  if (t) return t;
  const rows = ICONS[icon];
  const c = document.createElement("canvas");
  c.width = Math.max(...rows.map((r) => r.length));
  c.height = rows.length;
  const g = c.getContext("2d")!;
  const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
  const colors: Record<string, string> = { "#": css(p[3]), "+": css(p[4]), o: css(p[0]) };
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (colors[ch]) {
        g.fillStyle = colors[ch];
        g.fillRect(x, y, 1, 1);
      }
    }),
  );
  t = Texture.from(c);
  t.source.scaleMode = "nearest"; // keep the pixels crisp when scaled up
  cache.set(id, t);
  return t;
}

interface Bit {
  s: Sprite;
  delay: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  life: number;
}

export class EmojiBurst {
  private bits: Bit[] = [];
  private age = 0;

  constructor(ev: VisualEvent, origin: { x: number; y: number }, layer: Container, minDim: number, private reduced: boolean) {
    const r = mulberry32(ev.seed ^ 0x5eed);
    const palette = paletteFor(ev.core, ev.secondary);
    const set = BY_SECONDARY[ev.secondary] ?? BY_CORE[ev.core];
    const n = 4 + Math.round(r());
    const px = Math.max(3, Math.round(minDim * 0.006)); // screen pixels per art pixel
    const speed = minDim * (0.14 + 0.12 * ev.arousal) * (reduced ? 0.5 : 1);
    for (let i = 0; i < n; i++) {
      // With a blend, the last icon comes from the blend's family, in the blend's colors.
      const fromBlend = ev.blend && i === n - 1;
      const s = fromBlend
        ? new Sprite(iconTexture((BY_SECONDARY[ev.blend!.secondary] ?? BY_CORE[ev.blend!.core])[0], `${ev.blend!.core}.${ev.blend!.secondary}`, paletteFor(ev.blend!.core, ev.blend!.secondary)))
        : new Sprite(iconTexture(set[i % set.length], `${ev.core}.${ev.secondary}`, palette));
      s.anchor.set(0.5);
      s.position.set(origin.x, origin.y);
      s.alpha = 0;
      s.roundPixels = true;
      layer.addChild(s);
      // Fan out mostly upward, like bubbles leaving the bloom.
      const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.2 + (r() - 0.5) * 0.4;
      const v = speed * (0.7 + 0.5 * r());
      this.bits.push({
        s,
        delay: 0.35 + i * 0.09,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        phase: r() * Math.PI * 2,
        size: px * (0.85 + 0.4 * r()),
        life: 4.5 + 1.5 * r(),
      });
    }
  }

  get done() {
    return this.bits.every((b) => this.age > b.delay + b.life);
  }

  update(dt: number) {
    this.age += dt;
    const drag = Math.exp(-2.2 * dt);
    for (const b of this.bits) {
      const t = this.age - b.delay;
      if (t < 0) continue;
      b.vx *= drag;
      b.vy = b.vy * drag - 14 * dt; // keep floating gently upward after the pop
      b.s.x += b.vx * dt + Math.sin(t * 1.6 + b.phase) * 0.4;
      b.s.y += b.vy * dt;
      // Pop in with a small overshoot (no overshoot in reduced motion), fade over the last second.
      const pop = this.reduced ? Math.min(1, t / 0.4) : t < 0.25 ? (t / 0.25) * 1.25 : 1.25 - 0.25 * Math.min(1, (t - 0.25) / 0.2);
      b.s.scale.set(b.size * pop);
      b.s.alpha = Math.min(1, t / 0.15) * (1 - Math.max(0, Math.min(1, (t - (b.life - 1.2)) / 1.2)));
    }
  }

  dispose() {
    for (const b of this.bits) b.s.destroy();
  }
}
