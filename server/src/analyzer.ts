import type { FeelingAnalysis } from "@lc/shared";

export interface FeelingAnalyzer {
  /** `signal` lets a caller cancel slow work (the LLM analyzer honours it; the lexicon ignores it). */
  analyze(text: string, signal?: AbortSignal): Promise<FeelingAnalysis>;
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
