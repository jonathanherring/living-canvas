import { randomUUID } from "node:crypto";
import {
  FeelingAnalysisSchema,
  FeelingInputSchema,
  paletteId,
  type FeelingAnalysis,
  type FeelingResponse,
  type VisualEvent,
} from "@lc/shared";
import { NEUTRAL, type FeelingAnalyzer } from "./analyzer.js";
import type { EventSink, RingBuffer } from "./events.js";
import { checkSafety } from "./safety.js";

export interface PipelineDeps {
  analyzer: FeelingAnalyzer;
  history: RingBuffer<VisualEvent>;
  sinks: EventSink[];
  limit: (ip: string, clientId: string | undefined) => boolean;
  log?: (entry: Record<string, unknown>) => void;
}

/** A soft, warm bloom for someone who may be struggling, so they aren't singled out. */
export const CARE: FeelingAnalysis = {
  core: "love",
  secondary: "tenderness",
  valence: 0.6,
  arousal: 0.3,
  motion: "bloom",
  intensity: 0.5,
  source: "lexicon", // safety overrides the analyzer; logged as accepted_care
};

type Result = { status: number; body: FeelingResponse };
const reject = (status: number, reason: Extract<FeelingResponse, { status: "rejected" }>["reason"], message: string): Result => ({
  status,
  body: { status: "rejected", reason, message },
});

/** validate → rate limit → safety → analyze → broadcast. Never logs raw text. */
export async function handleFeeling(body: unknown, ip: string, deps: PipelineDeps): Promise<Result> {
  const log = deps.log ?? ((e) => console.log(JSON.stringify(e)));
  const at = Date.now();
  try {
    const input = FeelingInputSchema.safeParse(body);
    if (!input.success) {
      log({ at, outcome: "invalid" });
      return reject(400, "invalid", "Write a few words, up to 140 characters.");
    }
    if (!deps.limit(ip, input.data.clientId)) {
      log({ at, outcome: "rate_limited" });
      return reject(429, "rate_limited", "Take a breath. You can add another feeling in a few seconds.");
    }

    const safety = checkSafety(input.data.text);
    if (safety === "blocked") {
      log({ at, outcome: "blocked" });
      return reject(422, "rephrase", "Try putting it another way.");
    }

    const analysis = safety === "crisis" ? CARE : await analyzeSafely(deps.analyzer, input.data.text);
    const event: VisualEvent = {
      ...analysis,
      feeling: undefined, // the matched word stays on the server
      id: randomUUID(),
      seed: Math.floor(Math.random() * 2 ** 31),
      createdAt: at,
    };
    deps.history.push(event);
    for (const sink of deps.sinks) sink.publish(event);
    log({ at, outcome: safety === "crisis" ? "accepted_care" : "accepted", source: event.source, core: event.core, blend: event.blend?.core });
    return {
      status: 200,
      body: {
        status: "accepted",
        eventId: event.id,
        emotion: { core: event.core, secondary: event.secondary },
        paletteId: paletteId(event),
        ...(safety === "crisis" ? { support: "crisis" as const } : {}),
      },
    };
  } catch {
    // Fail closed: nothing broadcast.
    log({ at, outcome: "error" });
    return reject(503, "resting", "The canvas is resting. Try again in a moment.");
  }
}

async function analyzeSafely(analyzer: FeelingAnalyzer, text: string): Promise<FeelingAnalysis> {
  try {
    const parsed = FeelingAnalysisSchema.safeParse(await analyzer.analyze(text));
    return parsed.success ? parsed.data : NEUTRAL;
  } catch {
    return NEUTRAL;
  }
}
