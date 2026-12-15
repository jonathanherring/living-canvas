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

export interface PipelineDeps {
  analyzer: FeelingAnalyzer;
  history: RingBuffer<VisualEvent>;
  sinks: EventSink[];
  log?: (entry: Record<string, unknown>) => void;
}

/** Returns an HTTP status and body. Never logs raw text. */
export async function handleFeeling(
  body: unknown,
  deps: PipelineDeps,
): Promise<{ status: number; body: FeelingResponse }> {
  const log = deps.log ?? ((e) => console.log(JSON.stringify(e)));
  const input = FeelingInputSchema.safeParse(body);
  if (!input.success) {
    log({ at: Date.now(), outcome: "invalid" });
    return { status: 400, body: { status: "rejected", reason: "invalid", message: "Write a few words, up to 140 characters." } };
  }

  try {
    const analysis = await analyzeSafely(deps.analyzer, input.data.text);
    const event: VisualEvent = {
      ...analysis,
      id: randomUUID(),
      seed: Math.floor(Math.random() * 2 ** 31),
      createdAt: Date.now(),
    };
    deps.history.push(event);
    for (const sink of deps.sinks) sink.publish(event);
    log({ at: event.createdAt, outcome: "accepted", core: event.core, secondary: event.secondary });
    return {
      status: 200,
      body: {
        status: "accepted",
        eventId: event.id,
        emotion: { core: event.core, secondary: event.secondary },
        paletteId: paletteId(event),
      },
    };
  } catch {
    // Fail closed: nothing broadcast.
    log({ at: Date.now(), outcome: "error" });
    return { status: 503, body: { status: "rejected", reason: "resting", message: "The canvas is resting. Try again in a moment." } };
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
