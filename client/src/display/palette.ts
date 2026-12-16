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

// ---------------------------------------------------------------------------
// Blends. Two palettes are mixed stop by stop in OKLCH (perceptual lightness,
// chroma, hue), so e.g. joy-green + fear-coral passes through warm gold
// instead of the muddy grey-brown a raw RGB mix gives.

type Oklch = [L: number, C: number, h: number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklch(hex: number): Oklch {
  const r = toLinear(((hex >> 16) & 255) / 255);
  const g = toLinear(((hex >> 8) & 255) / 255);
  const b = toLinear((hex & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}

function oklchToRgb([L, C, h]: Oklch): [number, number, number] {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** OKLCH → 0xRRGGBB, reducing chroma until the color fits in sRGB (keeps hue and lightness). */
export function oklchToHex(c: Oklch): number {
  let [L, C, h] = c;
  const inGamut = (rgb: number[]) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  let rgb = oklchToRgb([L, C, h]);
  if (!inGamut(rgb)) {
    let lo = 0, hi = C;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToRgb([L, mid, h]))) lo = mid; else hi = mid;
    }
    rgb = oklchToRgb([L, lo, h]);
  }
  const to8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
  return (to8(rgb[0]) << 16) | (to8(rgb[1]) << 8) | to8(rgb[2]);
}

export function mixOklch(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const [La, Ca, ha] = hexToOklch(a);
  const [Lb, Cb, hb] = hexToOklch(b);
  let dh = hb - ha;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360; // shortest way round the hue circle
  return oklchToHex([La + (Lb - La) * t, Ca + (Cb - Ca) * t, ha + dh * t]);
}

export function mixPalettes(a: Palette, b: Palette, t: number): Palette {
  return a.map((c, i) => mixOklch(c, b[i], t)) as unknown as Palette;
}

/** The event's palette: the dominant family, pulled toward the blend family by its weight. */
export function paletteForEvent(ev: {
  core: CoreEmotion;
  secondary: SecondaryEmotion;
  blend?: { core: CoreEmotion; secondary: SecondaryEmotion; weight: number };
}): Palette {
  const base = paletteFor(ev.core, ev.secondary);
  if (!ev.blend) return base;
  return mixPalettes(base, paletteFor(ev.blend.core, ev.blend.secondary), ev.blend.weight);
}
