import type { FeelingAnalysis } from "@lc/shared";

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
  source: "lexicon",
};
