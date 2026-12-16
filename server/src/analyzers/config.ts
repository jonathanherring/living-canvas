import { z } from "zod";
import type { FeelingAnalyzer } from "../analyzer.js";
import { LexiconAnalyzer } from "../lexicon.js";
import { FallbackAnalyzer, type AnalyzerLog } from "./fallback.js";
import { AnthropicLlmClient, type LlmClient } from "./llm/client.js";
import { LlmAnalyzer } from "./llm/analyzer.js";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const AnalyzerEnvSchema = z.object({
  ANALYZER: z.preprocess(blankToUndefined, z.enum(["lexicon", "llm"]).default("lexicon")),
  LLM_PROVIDER: z.preprocess(blankToUndefined, z.enum(["anthropic"]).default("anthropic")),
  LLM_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  LLM_MODEL: z.preprocess(blankToUndefined, z.string().optional()),
  LLM_TIMEOUT_MS: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(10_000).default(1500)),
  LLM_EFFORT: z.preprocess(blankToUndefined, z.enum(["low", "medium", "high", "none"]).default("low")),
});
export type AnalyzerEnv = z.infer<typeof AnalyzerEnvSchema>;

export interface AnalyzerSetup {
  analyzer: FeelingAnalyzer;
  mode: "lexicon" | "llm";
}

/**
 * lexicon → LexiconAnalyzer
 * llm     → FallbackAnalyzer(LlmAnalyzer, LexiconAnalyzer)
 * Bad or incomplete LLM config never crashes: one warning, then lexicon mode.
 */
export function createAnalyzer(
  env: Record<string, string | undefined> = process.env,
  opts: { warn?: (msg: string) => void; log?: AnalyzerLog; makeClient?: (cfg: AnalyzerEnv) => LlmClient } = {},
): AnalyzerSetup {
  const warn = opts.warn ?? ((m) => console.warn(`[analyzer] ${m}`));
  const lexicon = new LexiconAnalyzer();
  const parsed = AnalyzerEnvSchema.safeParse(env);
  if (!parsed.success) {
    warn(`invalid analyzer config (${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}); using lexicon`);
    return { analyzer: lexicon, mode: "lexicon" };
  }
  const cfg = parsed.data;
  if (cfg.ANALYZER === "lexicon") return { analyzer: lexicon, mode: "lexicon" };

  const missing = [!cfg.LLM_API_KEY && "LLM_API_KEY", !cfg.LLM_MODEL && "LLM_MODEL"].filter(Boolean);
  if (missing.length) {
    warn(`ANALYZER=llm but ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} missing; using lexicon`);
    return { analyzer: lexicon, mode: "lexicon" };
  }

  const client =
    opts.makeClient?.(cfg) ??
    new AnthropicLlmClient(cfg.LLM_API_KEY!, cfg.LLM_MODEL!, cfg.LLM_EFFORT === "none" ? undefined : cfg.LLM_EFFORT);
  return { analyzer: new FallbackAnalyzer(new LlmAnalyzer(client), lexicon, cfg.LLM_TIMEOUT_MS, opts.log), mode: "llm" };
}
