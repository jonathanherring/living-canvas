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

export const FeelingAnalysisSchema = z
  .object({
    core: z.enum(CORE_EMOTIONS),
    secondary: z.enum(SECONDARY_EMOTIONS),
    feeling: z.string().max(40).optional(),
    valence: z.number().min(-1).max(1),
    arousal: z.number().min(0).max(1),
    motion: z.enum(MOTIONS),
    intensity: z.number().min(0).max(1),
  })
  .refine((a) => coreOf(a.secondary) === a.core, { message: "secondary does not belong to core" });
export type FeelingAnalysis = z.infer<typeof FeelingAnalysisSchema>;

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
