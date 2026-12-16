import { FeelingAnalysisSchema, type FeelingAnalysis } from "@lc/shared";
import type { FeelingAnalyzer } from "../analyzer.js";
import { LlmFailure } from "./llm/client.js";

export type AnalyzerLog = (entry: Record<string, unknown>) => void;

/**
 * Tries the primary under a hard time budget; on timeout, network error, refusal,
 * bad JSON or a schema failure it logs the reason and returns the fallback's answer,
 * marked `llm-fallback`. Logs carry reason, latency and core, never the text.
 */
export class FallbackAnalyzer implements FeelingAnalyzer {
  constructor(
    private readonly primary: FeelingAnalyzer,
    private readonly fallback: FeelingAnalyzer,
    private readonly timeoutMs: number,
    private readonly log: AnalyzerLog = (e) => console.log(JSON.stringify(e)),
  ) {}

  async analyze(text: string): Promise<FeelingAnalysis> {
    const started = Date.now();
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Race as well as abort, so a client that ignores the signal still can't hold us up.
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ctrl.abort();
        reject(new LlmFailure("timeout"));
      }, this.timeoutMs);
    });
    try {
      const result = await Promise.race([this.primary.analyze(text, ctrl.signal), deadline]);
      const checked = FeelingAnalysisSchema.safeParse(result);
      if (!checked.success) throw new LlmFailure("schema");
      this.log({ at: Date.now(), analyzer: "llm", ok: true, ms: Date.now() - started, core: checked.data.core });
      return checked.data;
    } catch (err) {
      const reason = err instanceof LlmFailure ? err.reason : "error";
      const fb = await this.fallback.analyze(text);
      this.log({ at: Date.now(), analyzer: "llm", ok: false, reason, ms: Date.now() - started, core: fb.core });
      return { ...fb, source: "llm-fallback" };
    } finally {
      clearTimeout(timer);
    }
  }
}
