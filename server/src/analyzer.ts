import { CORE_EMOTIONS, SECONDARY_BY_CORE, type FeelingAnalysis } from "@lc/shared";

export interface FeelingAnalyzer {
  analyze(text: string): Promise<FeelingAnalysis>;
}

/** Neutral event used when analysis fails or nothing matches. */
export const NEUTRAL: FeelingAnalysis = {
  core: "love",
  secondary: "peaceful",
  valence: 0.2,
  arousal: 0.15,
  motion: "drift",
  intensity: 0.3,
};

/**
 * Day 1 placeholder: hashes the text to a core so different answers get different colors.
 * Replaced by the lexicon analyzer on Day 2.
 */
export class HashAnalyzer implements FeelingAnalyzer {
  async analyze(text: string): Promise<FeelingAnalysis> {
    let h = 0;
    for (const ch of text.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const core = CORE_EMOTIONS[h % CORE_EMOTIONS.length];
    const secondaries = SECONDARY_BY_CORE[core];
    return {
      ...NEUTRAL,
      core,
      secondary: secondaries[(h >>> 8) % secondaries.length],
      motion: "bloom",
      intensity: 0.6,
    };
  }
}
