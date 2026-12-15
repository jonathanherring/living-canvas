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
  const ok = { core: "love", secondary: "tenderness", valence: 0.6, arousal: 0.3, motion: "bloom", intensity: 0.5 };
  it("accepts a valid analysis", () => expect(FeelingAnalysisSchema.safeParse(ok).success).toBe(true));
  it("rejects a secondary from another core", () =>
    expect(FeelingAnalysisSchema.safeParse({ ...ok, core: "fear" }).success).toBe(false));
  it("rejects out-of-range numbers and free-form motion", () => {
    expect(FeelingAnalysisSchema.safeParse({ ...ok, valence: 2 }).success).toBe(false);
    expect(FeelingAnalysisSchema.safeParse({ ...ok, motion: "explode" }).success).toBe(false);
  });
  it("maps every secondary to exactly one core", () => {
    expect(SECONDARY_EMOTIONS).toHaveLength(34);
    for (const s of SECONDARY_EMOTIONS) expect(coreOf(s)).toBeTruthy();
  });
});
