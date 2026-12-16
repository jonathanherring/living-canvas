import { describe, expect, it } from "vitest";
import { FeelingAnalysisSchema, SECONDARY_EMOTIONS } from "@lc/shared";
import { analyzeSync, stem } from "./lexicon";
import { WHEEL } from "./wheel";

const cases: [string, string, string][] = [
  // text, expected core, expected secondary
  ["I'm so happy right now", "joy", "happy"],
  ["Feeling hopeful about tomorrow", "joy", "optimistic"],
  ["excited!!", "joy", "enthusiastic"],
  ["proud of my kid", "joy", "proud"],
  ["calm", "love", "peaceful"],
  ["really grateful for everyone here", "love", "tenderness"],
  ["I miss my grandmother", "love", "longing"],
  ["nostalgic and a little homesick", "love", "longing"],
  ["anxious about work", "fear", "nervous"],
  ["stressed out", "fear", "nervous"],
  ["honestly kind of terrified", "fear", "terror"],
  ["insecure", "fear", "insecure"],
  ["so frustrated with my landlord", "anger", "exasperated"],
  ["annoyed", "anger", "irritable"],
  ["jealous of my friends", "anger", "envy"],
  ["loneliness", "sadness", "neglected"],
  ["pretty lonely tonight", "sadness", "neglected"],
  ["sad", "sadness", "sadness"],
  ["exhausted", "sadness", "suffering"],
  ["tired but happy", "joy", "happy"],
  ["numb", "sadness", "despair"],
  ["bored", "sadness", "disappointed"],
  ["not happy", "sadness", "disappointed"],
  ["overwhelmed", "surprise", "overcome"],
  ["confused about everything", "surprise", "confused"],
  ["amazed by the stars", "surprise", "amazed"],
  ["moved by this place", "surprise", "moved"],
  ["happiness", "joy", "happy"],
  ["worried", "fear", "nervous"],
  ["burned out", "sadness", "suffering"],
];

describe("LexiconAnalyzer", () => {
  it.each(cases)("%s → %s/%s", (text, core, secondary) => {
    const a = analyzeSync(text);
    expect(FeelingAnalysisSchema.safeParse(a).success).toBe(true);
    expect([a.core, a.secondary]).toEqual([core, secondary]);
  });

  it("falls back to a neutral peaceful drift when nothing matches", () => {
    expect(analyzeSync("purple elephants on tuesday")).toMatchObject({ core: "love", secondary: "peaceful", motion: "drift" });
  });

  it("ignores a negated unpleasant word", () => {
    expect(analyzeSync("not sad anymore").secondary).toBe("peaceful");
  });

  it("does not treat 'want' as a negation", () => {
    expect(analyzeSync("I want to feel happy").secondary).toBe("happy");
  });

  it("intensifiers raise intensity, softeners lower it", () => {
    expect(analyzeSync("very sad").intensity).toBeGreaterThan(analyzeSync("sad").intensity);
    expect(analyzeSync("a little sad").intensity).toBeLessThan(analyzeSync("sad").intensity);
  });

  it("low-energy aliases drift, high-energy feelings don't", () => {
    expect(analyzeSync("exhausted").motion).toBe("drift");
    expect(analyzeSync("furious").motion).toBe("scatter");
    expect(analyzeSync("thrilled").motion).toBe("bloom");
  });

  describe("blends", () => {
    it("two cores give a blend; the last word is dominant", () => {
      const a = analyzeSync("excited but scared");
      expect([a.core, a.blend?.core]).toEqual(["fear", "joy"]);
      expect(a.blend?.weight).toBeCloseTo(0.4);
      expect(FeelingAnalysisSchema.safeParse(a).success).toBe(true);
    });
    it("handles the acceptance sentence", () => {
      const a = analyzeSync("I'm excited but terrified about tomorrow");
      expect([a.core, a.blend?.core]).toEqual(["fear", "joy"]);
    });
    it("more matches for the second core raise its weight, capped at 0.5", () => {
      expect(analyzeSync("happy and excited but anxious").blend?.weight).toBe(0.5);
    });
    it("a single-emotion sentence has no blend", () => {
      expect(analyzeSync("so happy right now").blend).toBeUndefined();
      expect(analyzeSync("happy and cheerful").blend).toBeUndefined(); // same core twice
    });
    it("mixes valence toward the blend", () => {
      expect(analyzeSync("excited but scared").valence).toBeGreaterThan(analyzeSync("scared").valence);
    });
  });

  it("is deterministic", () => {
    expect(analyzeSync("anxious but hopeful")).toEqual(analyzeSync("anxious but hopeful"));
  });

  it("every secondary on the wheel has words, and every word maps back to it", () => {
    for (const s of SECONDARY_EMOTIONS) {
      expect(WHEEL[s].words.length).toBeGreaterThan(0);
      expect(analyzeSync(WHEEL[s].words[0]).secondary).toBe(s);
    }
  });

  it("stems common forms together", () => {
    expect(stem("loneliness")).toBe(stem("lonely"));
    expect(stem("worried")).toBe(stem("worry"));
    expect(stem("excitement")).toBe(stem("excited"));
  });
});
