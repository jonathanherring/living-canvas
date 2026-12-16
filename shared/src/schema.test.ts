import { describe, expect, it } from "vitest";
import { FeelingAnalysisSchema, FeelingInputSchema, SECONDARY_EMOTIONS, coreOf } from "./schema";

describe("FeelingInputSchema", () => {
  it("trims and collapses whitespace", () => {
    expect(FeelingInputSchema.parse({ text: "  so   tired\n today " }).text).toBe("so tired today");
  });
  it("rejects empty and over-long text", () => {
    expect(FeelingInputSchema.safeParse({ text: "   " }).success).toBe(false);
    expect(FeelingInputSchema.safeParse({ text: "a".repeat(141) }).success).toBe(false);
    expect(FeelingInputSchema.safeParse({ text: "a".repeat(140) }).success).toBe(true);
  });
});

describe("FeelingAnalysisSchema", () => {
  const ok = { core: "love", secondary: "tenderness", valence: 0.6, arousal: 0.3, motion: "bloom", intensity: 0.5, source: "lexicon" };
  it("accepts a valid analysis", () => expect(FeelingAnalysisSchema.safeParse(ok).success).toBe(true));
  it("rejects a secondary from another core", () =>
    expect(FeelingAnalysisSchema.safeParse({ ...ok, core: "fear" }).success).toBe(false));
  it("clamps out-of-range numbers", () => {
    const a = FeelingAnalysisSchema.parse({ ...ok, valence: 2, arousal: -0.4, intensity: 7 });
    expect([a.valence, a.arousal, a.intensity]).toEqual([1, 0, 1]);
  });
  it("rejects free-form enums, non-numbers and unknown sources", () => {
    expect(FeelingAnalysisSchema.safeParse({ ...ok, motion: "explode" }).success).toBe(false);
    expect(FeelingAnalysisSchema.safeParse({ ...ok, valence: "very" }).success).toBe(false);
    expect(FeelingAnalysisSchema.safeParse({ ...ok, valence: NaN }).success).toBe(false);
    expect(FeelingAnalysisSchema.safeParse({ ...ok, source: "gpt" }).success).toBe(false);
  });

  describe("blend", () => {
    const blend = { core: "fear", secondary: "nervous", weight: 0.35 };
    it("accepts a valid blend", () => expect(FeelingAnalysisSchema.safeParse({ ...ok, blend }).success).toBe(true));
    it("rejects a blend with the same core", () =>
      expect(FeelingAnalysisSchema.safeParse({ ...ok, blend: { ...blend, core: "love", secondary: "longing" } }).success).toBe(false));
    it("rejects a blend secondary from another core", () =>
      expect(FeelingAnalysisSchema.safeParse({ ...ok, blend: { ...blend, secondary: "happy" } }).success).toBe(false));
    it("clamps the blend weight to 0.15..0.5", () => {
      expect(FeelingAnalysisSchema.parse({ ...ok, blend: { ...blend, weight: 0.9 } }).blend?.weight).toBe(0.5);
      expect(FeelingAnalysisSchema.parse({ ...ok, blend: { ...blend, weight: 0 } }).blend?.weight).toBe(0.15);
    });
    it("stays optional (backward compatible)", () => expect(FeelingAnalysisSchema.parse(ok).blend).toBeUndefined());
  });
  it("maps every secondary to exactly one core", () => {
    expect(SECONDARY_EMOTIONS).toHaveLength(34);
    for (const s of SECONDARY_EMOTIONS) expect(coreOf(s)).toBeTruthy();
  });
});
