import { z } from "zod";

// Taxonomy from a three-ring emotion & feeling wheel (structure after Parrott, 2001).
export const CORE_EMOTIONS = ["joy", "love", "fear", "anger", "sadness", "surprise"] as const;

export const SECONDARY_BY_CORE = {
  joy: ["content", "happy", "cheerful", "proud", "optimistic", "enthusiastic", "elation", "enthralled"],
  love: ["peaceful", "tenderness", "desire", "longing", "affectionate"],
  fear: ["scared", "terror", "insecure", "nervous", "horror"],
  anger: ["rage", "exasperated", "irritable", "envy", "disgust"],
  sadness: ["suffering", "sadness", "disappointed", "shameful", "neglected", "despair"],
  surprise: ["stunned", "confused", "amazed", "overcome", "moved"],
} as const;

export const SECONDARY_EMOTIONS = Object.values(SECONDARY_BY_CORE).flat() as [
  SecondaryEmotion,
  ...SecondaryEmotion[],
];
export const MOTIONS = ["drift", "flow", "pulse", "scatter", "bloom"] as const;

export type CoreEmotion = (typeof CORE_EMOTIONS)[number];
export type SecondaryEmotion = (typeof SECONDARY_BY_CORE)[CoreEmotion][number];
export type Motion = (typeof MOTIONS)[number];

export function coreOf(secondary: SecondaryEmotion): CoreEmotion {
  for (const core of CORE_EMOTIONS) {
    if ((SECONDARY_BY_CORE[core] as readonly string[]).includes(secondary)) return core;
  }
  throw new Error(`unknown secondary: ${secondary}`);
}

export const FeelingInputSchema = z.object({
  text: z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(140)),
  clientId: z.string().max(64).optional(),
});
export type FeelingInput = z.infer<typeof FeelingInputSchema>;

/** Numbers out of range are clamped rather than rejected: a slightly-off model is still usable. */
const clamped = (lo: number, hi: number) => z.number().transform((n) => Math.min(hi, Math.max(lo, n)));

export const ANALYSIS_SOURCES = ["lexicon", "llm", "llm-fallback"] as const;
export type AnalysisSource = (typeof ANALYSIS_SOURCES)[number];

/** A second core emotion mixed in. The dominant core always weighs at least 0.5. */
export const BlendSchema = z.object({
  core: z.enum(CORE_EMOTIONS),
  secondary: z.enum(SECONDARY_EMOTIONS),
  weight: clamped(0.15, 0.5),
});

/** Field shapes only (no cross-field rules). Also the basis for the LLM's output schema. */
export const FeelingAnalysisShape = z.object({
  core: z.enum(CORE_EMOTIONS),
  secondary: z.enum(SECONDARY_EMOTIONS),
  blend: BlendSchema.optional(),
  feeling: z.string().max(40).optional(),
  valence: clamped(-1, 1),
  arousal: clamped(0, 1),
  motion: z.enum(MOTIONS),
  intensity: clamped(0, 1),
  source: z.enum(ANALYSIS_SOURCES),
});

/**
 * The analyzer contract. Enums must be exact and pairings must hold, using the
 * wheel taxonomy above as the single source of truth; a failure here sends the
 * pipeline to its fallback.
 */
export const FeelingAnalysisSchema = FeelingAnalysisShape.superRefine((a, ctx) => {
  if (coreOf(a.secondary) !== a.core) ctx.addIssue({ code: "custom", path: ["secondary"], message: "secondary does not belong to core" });
  if (a.blend) {
    if (a.blend.core === a.core) ctx.addIssue({ code: "custom", path: ["blend", "core"], message: "blend core must differ from the dominant core" });
    if (coreOf(a.blend.secondary) !== a.blend.core)
      ctx.addIssue({ code: "custom", path: ["blend", "secondary"], message: "blend secondary does not belong to blend core" });
  }
});
export type FeelingAnalysis = z.infer<typeof FeelingAnalysisSchema>;
export type Blend = z.infer<typeof BlendSchema>;

export interface VisualEvent extends FeelingAnalysis {
  id: string;
  seed: number;
  createdAt: number;
}

/** Palette key used by both client surfaces. The analyzer never outputs colors. */
export const paletteId = (a: Pick<FeelingAnalysis, "core" | "secondary">) => `${a.core}.${a.secondary}`;

export type FeelingResponse =
  | { status: "accepted"; eventId: string; emotion: { core: CoreEmotion; secondary: SecondaryEmotion }; paletteId: string; support?: "crisis" }
  | { status: "rejected"; reason: "invalid" | "rate_limited" | "rephrase" | "resting"; message: string };

export type DisplayMessage =
  | { type: "snapshot"; events: VisualEvent[] }
  | { type: "event"; event: VisualEvent };

export const WS_PATH = "/ws";
