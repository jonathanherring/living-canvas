import { FeelingAnalysisSchema, type FeelingAnalysis } from "@lc/shared";
import type { FeelingAnalyzer } from "../../analyzer.js";
import { LlmFailure, type LlmClient } from "./client.js";
import { OUTPUT_SCHEMA, SYSTEM_PROMPT, userMessage } from "./prompt.js";

/** One request, one structured response, validated by the same Zod contract as the lexicon. */
export class LlmAnalyzer implements FeelingAnalyzer {
  constructor(private readonly client: LlmClient) {}

  async analyze(text: string, signal: AbortSignal = new AbortController().signal): Promise<FeelingAnalysis> {
    const raw = await this.client.complete(SYSTEM_PROMPT, userMessage(text), OUTPUT_SCHEMA, signal);
    const parsed = FeelingAnalysisSchema.safeParse({ ...(raw as object), source: "llm" });
    if (!parsed.success) throw new LlmFailure("schema", parsed.error.issues[0]?.path.join("."));
    return parsed.data;
  }
}
