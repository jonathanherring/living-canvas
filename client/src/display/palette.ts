import type { CoreEmotion, SecondaryEmotion } from "@lc/shared";

/**
 * Display palettes. Hues are sampled from the emotion wheel, then deepened for a
 * dark projected canvas: each family gets 5 stops from shadow to luminous highlight.
 * Keyed by `core.secondary`. The analyzer never outputs colors.
 */

// [hue°, saturation 0..1] per core, from the wheel's own colors.
// Fear is pushed toward a deeper coral-red so it doesn't read like love/peaceful (both #FCAE90 on the wheel).
const CORE_HS: Record<CoreEmotion, [number, number]> = {
  joy: [95, 0.62],      // #B4DE96 spring green
  love: [52, 0.78],     // #F0EA8A butter yellow
  fear: [8, 0.88],      // #FCAE90, deepened toward coral-red
  anger: [335, 0.78],   // #F08AB4 rose / magenta
  sadness: [226, 0.55], // #AEBADE periwinkle
  surprise: [173, 0.55],// #AEE4DE aqua / seafoam
};

// Secondary → hue nudge (degrees) toward its neighbors on the wheel, plus optional saturation scale.
const NUDGE: Record<SecondaryEmotion, [number, number?]> = {
  // joy: warmer toward love's gold, cooler toward surprise's aqua
  content: [-6, 0.8], happy: [0], cheerful: [-12], proud: [8], optimistic: [-16], enthusiastic: [-22, 1.1], elation: [-30, 1.15], enthralled: [24],
  // love: butter → apricot. Peaceful sits at apricot like the wheel, but softer than fear.
  peaceful: [-26, 0.7], tenderness: [-14, 0.85], desire: [-20, 1.1], longing: [4, 0.7], affectionate: [-6],
  // fear
  scared: [0], terror: [-10, 1.1], insecure: [10, 0.75], nervous: [6, 0.9], horror: [-16, 1.05],
  // anger: toward fear's red, or toward sadness's violet
  rage: [14, 1.15], exasperated: [8], irritable: [0, 0.9], envy: [-12], disgust: [-24, 0.8],
  // sadness: despair leans to surprise's blue-teal, suffering to anger's mauve
  suffering: [40, 0.9], sadness: [0], disappointed: [10, 0.8], shameful: [26, 0.85], neglected: [-6, 0.75], despair: [-36, 0.8],
  // surprise
  stunned: [0, 1.1], confused: [14, 0.8], amazed: [-22, 1.1], overcome: [8], moved: [-10],
};

export type Palette = readonly [shadow: number, deep: number, mid: number, glow: number, highlight: number];

const cache = new Map<string, Palette>();

export function paletteFor(core: CoreEmotion, secondary: SecondaryEmotion): Palette {
  const key = `${core}.${secondary}`;
  let p = cache.get(key);
  if (!p) {
    const [h0, s0] = CORE_HS[core];
    const [dh, ss = 1] = NUDGE[secondary] ?? [0];
    const h = (h0 + dh + 360) % 360;
    const s = Math.min(1, s0 * ss);
    p = [
      hsl(h, s * 0.7, 0.12),
      hsl(h, Math.min(1, s + 0.2), 0.36),
      hsl(h, Math.min(1, s + 0.25), 0.56),
      hsl(h - 4, s, 0.74),
      hsl(h - 8, s * 0.6, 0.92),
    ] as const;
    cache.set(key, p);
  }
  return p;
}

/** HSL → 0xRRGGBB */
export function hsl(h: number, s: number, l: number): number {
  h = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

export function lerpColor(a: number, b: number, t: number): number {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

/** Pick along the 5 stops, t in 0..1. */
export function samplePalette(p: Palette, t: number): number {
  const x = Math.max(0, Math.min(0.9999, t)) * (p.length - 1);
  const i = Math.floor(x);
  return lerpColor(p[i], p[i + 1], x - i);
}
