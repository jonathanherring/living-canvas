import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CORE_EMOTIONS, type FeelingAnalysis } from "@lc/shared";
import { LexiconAnalyzer } from "../../lexicon.js";
import { blendHit, coreHit, summarize, type EvalCase } from "./score.js";

const { cases } = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as { cases: EvalCase[] };

const a = (core: string, blend?: string) =>
  ({ core, secondary: "x", valence: 0, arousal: 0, motion: "drift", intensity: 0, source: "lexicon", ...(blend ? { blend: { core: blend, secondary: "y", weight: 0.3 } } : {}) }) as unknown as FeelingAnalysis;

describe("eval scoring", () => {
  it("cases.json is well-formed", () => {
    expect(cases.length).toBeGreaterThanOrEqual(40);
    for (const c of cases) {
      expect(CORE_EMOTIONS).toContain(c.core);
      if (c.blend) expect(CORE_EMOTIONS).toContain(c.blend);
      expect(c.blend).not.toBe(c.core);
      expect(c.text.length).toBeLessThanOrEqual(140);
    }
  });

  it("scores blends in either order, and null means no blend", () => {
    const c: EvalCase = { kind: "blend", text: "", core: "joy", blend: "fear" };
    expect(blendHit(c, a("joy", "fear"))).toBe(true);
    expect(blendHit(c, a("fear", "joy"))).toBe(true);
    expect(blendHit(c, a("joy"))).toBe(false);
    expect(blendHit({ ...c, blend: null }, a("joy"))).toBe(true);
    expect(blendHit({ ...c, blend: undefined }, a("joy"))).toBeUndefined();
    expect(coreHit(c, a("fear"))).toBe(true);
    expect(coreHit({ ...c, blend: null }, a("fear"))).toBe(false);
  });

  it("summarizes the lexicon without a network", async () => {
    const lex = new LexiconAnalyzer();
    const out = await Promise.all(cases.map(async (c) => ({ ok: true as const, analysis: await lex.analyze(c.text), ms: 0 })));
    const s = summarize(cases, out);
    expect(s.n).toBe(cases.length);
    expect(s.failures).toBe(0);
  });
});
