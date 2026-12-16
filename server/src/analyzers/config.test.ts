import { describe, expect, it } from "vitest";
import { createAnalyzer } from "./config.js";
import { FallbackAnalyzer } from "./fallback.js";
import { LexiconAnalyzer } from "../lexicon.js";
import type { LlmClient } from "./llm/client.js";

const fake: LlmClient = { complete: async () => ({}) };

function run(env: Record<string, string | undefined>) {
  const warnings: string[] = [];
  let made = 0;
  const setup = createAnalyzer(env, {
    warn: (m) => warnings.push(m),
    log: () => {},
    makeClient: () => { made++; return fake; },
  });
  return { ...setup, warnings, made };
}

describe("createAnalyzer", () => {
  it("defaults to lexicon with no warning", () => {
    const r = run({});
    expect(r.mode).toBe("lexicon");
    expect(r.analyzer).toBeInstanceOf(LexiconAnalyzer);
    expect(r.warnings).toEqual([]);
  });

  it("missing key → lexicon with one warning", () => {
    const r = run({ ANALYZER: "llm", LLM_MODEL: "some-model" });
    expect(r.mode).toBe("lexicon");
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain("LLM_API_KEY");
    expect(r.made).toBe(0);
  });

  it("missing model → lexicon with one warning", () => {
    const r = run({ ANALYZER: "llm", LLM_API_KEY: "k", LLM_MODEL: "  " });
    expect(r.mode).toBe("lexicon");
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain("LLM_MODEL");
  });

  it("invalid values → lexicon with one warning, no crash", () => {
    const r = run({ ANALYZER: "gpt", LLM_TIMEOUT_MS: "-5" });
    expect(r.mode).toBe("lexicon");
    expect(r.warnings).toHaveLength(1);
  });

  it("full config → llm mode behind the fallback", () => {
    const r = run({ ANALYZER: "llm", LLM_API_KEY: "k", LLM_MODEL: "some-model", LLM_TIMEOUT_MS: "800" });
    expect(r.mode).toBe("llm");
    expect(r.analyzer).toBeInstanceOf(FallbackAnalyzer);
    expect(r.made).toBe(1);
    expect(r.warnings).toEqual([]);
  });

  it("builds the real Anthropic client without network at construction", () => {
    const r = createAnalyzer({ ANALYZER: "llm", LLM_API_KEY: "k", LLM_MODEL: "m" }, { warn: () => {} });
    expect(r.mode).toBe("llm");
  });
});
