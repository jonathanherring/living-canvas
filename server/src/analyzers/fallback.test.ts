import { describe, expect, it } from "vitest";
import type { FeelingAnalysis } from "@lc/shared";
import { LexiconAnalyzer } from "../lexicon.js";
import { FallbackAnalyzer } from "./fallback.js";
import { LlmFailure, type LlmClient } from "./llm/client.js";
import { LlmAnalyzer } from "./llm/analyzer.js";

const good = {
  core: "joy",
  secondary: "enthusiastic",
  valence: 0.6,
  arousal: 0.8,
  motion: "bloom",
  intensity: 0.7,
  blend: { core: "fear", secondary: "nervous", weight: 0.4 },
};

class FakeClient implements LlmClient {
  constructor(private readonly impl: (signal: AbortSignal) => Promise<unknown>) {}
  complete(_s: string, _u: string, _schema: Record<string, unknown>, signal: AbortSignal) {
    return this.impl(signal);
  }
}

function setup(impl: (signal: AbortSignal) => Promise<unknown>, timeoutMs = 200) {
  const logs: Record<string, unknown>[] = [];
  const a = new FallbackAnalyzer(new LlmAnalyzer(new FakeClient(impl)), new LexiconAnalyzer(), timeoutMs, (e) => logs.push(e));
  return { a, logs };
}

const TEXT = "I'm excited but terrified about tomorrow";

describe("FallbackAnalyzer", () => {
  it("returns the LLM result with source llm", async () => {
    const { a, logs } = setup(async () => good);
    const r = await a.analyze(TEXT);
    expect(r.source).toBe("llm");
    expect(r.core).toBe("joy");
    expect(r.blend?.core).toBe("fear");
    expect(logs[0]).toMatchObject({ analyzer: "llm", ok: true, core: "joy" });
  });

  const failures: [string, (signal: AbortSignal) => Promise<unknown>, string][] = [
    ["timeout (slow client)", () => new Promise((res) => setTimeout(() => res(good), 1000)), "timeout"],
    ["throw", async () => { throw new Error("boom"); }, "error"],
    ["network error", async () => { throw new LlmFailure("network"); }, "network"],
    ["invalid JSON", async () => { throw new LlmFailure("invalid_json"); }, "invalid_json"],
    ["schema failure (mismatched pair)", async () => ({ ...good, secondary: "rage" }), "schema"],
    ["schema failure (same-core blend)", async () => ({ ...good, blend: { core: "joy", secondary: "cheerful", weight: 0.3 } }), "schema"],
    ["schema failure (not an object)", async () => "joy", "schema"],
  ];

  for (const [name, impl, reason] of failures) {
    it(`falls back to lexicon on ${name}`, async () => {
      const { a, logs } = setup(impl, 30);
      const r: FeelingAnalysis = await a.analyze(TEXT);
      expect(r.source).toBe("llm-fallback");
      expect(r.core).toBe("fear"); // lexicon: last emotion word is dominant
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ analyzer: "llm", ok: false, reason });
    });
  }

  it("aborts the client's signal on timeout and answers within budget", async () => {
    let aborted = false;
    const { a } = setup(
      (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            aborted = true;
            reject(new LlmFailure("timeout"));
          });
        }),
      20,
    );
    const t0 = Date.now();
    const r = await a.analyze("so happy");
    expect(r.source).toBe("llm-fallback");
    expect(aborted).toBe(true);
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it("never logs the visitor's text", async () => {
    const { a, logs } = setup(async () => { throw new Error(TEXT); }, 30);
    await a.analyze(TEXT);
    expect(JSON.stringify(logs)).not.toContain("terrified");
  });

  it("clamps out-of-range numbers instead of failing", async () => {
    const { a } = setup(async () => ({ ...good, valence: 3, intensity: -1, blend: { ...good.blend, weight: 0.9 } }));
    const r = await a.analyze(TEXT);
    expect(r.source).toBe("llm");
    expect(r.valence).toBe(1);
    expect(r.intensity).toBe(0);
    expect(r.blend?.weight).toBe(0.5);
  });
});
