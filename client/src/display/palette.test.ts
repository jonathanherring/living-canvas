import { describe, expect, it } from "vitest";
import { hexToOklch, lerpColor, mixOklch, oklchToHex, paletteFor, paletteForEvent } from "./palette";

const valid = (c: number) => Number.isInteger(c) && c >= 0 && c <= 0xffffff;

describe("palette blending", () => {
  const joy = paletteFor("joy", "happy");
  const fear = paletteFor("fear", "scared");

  it("no blend leaves the palette exactly as before", () => {
    expect(paletteForEvent({ core: "joy", secondary: "happy" })).toEqual(joy);
  });

  it("weight 0 gives the dominant palette", () => {
    expect(paletteForEvent({ core: "joy", secondary: "happy", blend: { core: "fear", secondary: "scared", weight: 0 } })).toEqual(joy);
  });

  it("weight 0.5 lands at the OKLCH midpoint", () => {
    const mid = paletteForEvent({ core: "joy", secondary: "happy", blend: { core: "fear", secondary: "scared", weight: 0.5 } });
    for (let i = 0; i < mid.length; i++) {
      const [La] = hexToOklch(joy[i]);
      const [Lb] = hexToOklch(fear[i]);
      expect(hexToOklch(mid[i])[0]).toBeCloseTo((La + Lb) / 2, 1);
    }
  });

  it("outputs valid colors for every core pair", () => {
    const cores = [["joy", "happy"], ["love", "peaceful"], ["fear", "nervous"], ["anger", "rage"], ["sadness", "despair"], ["surprise", "amazed"]] as const;
    for (const [c1, s1] of cores)
      for (const [c2, s2] of cores)
        for (const w of [0.15, 0.3, 0.5])
          paletteForEvent({ core: c1, secondary: s1, blend: { core: c2, secondary: s2, weight: w } }).forEach((c) => expect(valid(c)).toBe(true));
  });

  it("round-trips sRGB through OKLCH", () => {
    for (const c of [0x000000, 0xffffff, 0xb4de96, 0xf08ab4, 0x2040c0]) {
      const back = oklchToHex(hexToOklch(c));
      for (const shift of [16, 8, 0]) expect(Math.abs(((back >> shift) & 255) - ((c >> shift) & 255))).toBeLessThanOrEqual(1);
    }
  });

  it("mixes along the hue circle, not through grey", () => {
    const rage = paletteFor("anger", "rage");
    const [, Cmid] = hexToOklch(mixOklch(joy[2], rage[2], 0.5));
    const [, Crgb] = hexToOklch(lerpColor(joy[2], rage[2], 0.5));
    expect(Cmid).toBeGreaterThan(Crgb * 1.2); // more saturated than the raw RGB average
  });
});
