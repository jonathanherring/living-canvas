/**
 * Analyzer eval: lexicon vs LLM on hand-labelled cases. Not part of CI; needs a key.
 *   LLM_API_KEY=... LLM_MODEL=... npm run eval:analyzer
 * Reads .env at the repo root if present. Prints fixture text only (never visitor text).
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LexiconAnalyzer } from "../../lexicon.js";
import { AnalyzerEnvSchema } from "../config.js";
import { AnthropicLlmClient, LlmFailure } from "../llm/client.js";
import { LlmAnalyzer } from "../llm/analyzer.js";
import { blendHit, coreHit, label, pct, summarize, type EvalCase, type Outcome } from "./score.js";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const cfg = AnalyzerEnvSchema.parse(process.env);
if (!cfg.LLM_API_KEY || !cfg.LLM_MODEL) {
  console.log("eval:analyzer needs LLM_API_KEY and LLM_MODEL (env or .env at the repo root). Nothing to do.");
  process.exit(0);
}

// Generous by default so accuracy measures the model; the "slow" count shows what production would drop.
const evalTimeout = Number(process.env.EVAL_TIMEOUT_MS ?? 15_000);
const concurrency = Number(process.env.EVAL_CONCURRENCY ?? 4);

const { cases } = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as { cases: EvalCase[] };
const lexicon = new LexiconAnalyzer();
const llm = new LlmAnalyzer(
  new AnthropicLlmClient(cfg.LLM_API_KEY, cfg.LLM_MODEL, cfg.LLM_EFFORT === "none" ? undefined : cfg.LLM_EFFORT),
);

async function runLlm(text: string): Promise<Outcome> {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), evalTimeout);
  try {
    const analysis = await llm.analyze(text, ctrl.signal);
    return { ok: true, analysis, ms: Date.now() - started };
  } catch (err) {
    return { ok: false, reason: err instanceof LlmFailure ? err.reason : "error", ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

const lexOut: Outcome[] = [];
for (const c of cases) {
  const t = Date.now();
  lexOut.push({ ok: true, analysis: await lexicon.analyze(c.text), ms: Date.now() - t });
}
// Warm the prompt cache with one call, then run the rest in parallel.
const first = await runLlm(cases[0]!.text);
const llmOut = [first, ...(await pool(cases.slice(1), concurrency, (c) => runLlm(c.text)))];

const mark = (c: EvalCase, o: Outcome) => {
  if (!o.ok) return `× ${o.reason}`;
  const core = coreHit(c, o.analysis);
  const blend = blendHit(c, o.analysis);
  return `${core && blend !== false ? "✓" : "✗"} ${label(o.analysis)}`;
};

const rows = cases.map((c, i) => {
  const l = lexOut[i]!;
  const m = llmOut[i]!;
  const agree = l.ok && m.ok && label(l.analysis) === label(m.analysis);
  return {
    kind: c.kind,
    text: c.text.length > 42 ? c.text.slice(0, 41) + "…" : c.text,
    expected: c.blend ? `${c.core}+${c.blend}` : c.core,
    lexicon: mark(c, l),
    llm: mark(c, m),
    agree: agree ? "=" : "",
    "llm ms": m.ms,
  };
});

const cols = Object.keys(rows[0]!) as (keyof (typeof rows)[number])[];
const width = (k: (typeof cols)[number]) => Math.max(k.length, ...rows.map((r) => String(r[k]).length));
const line = (r: Record<string, unknown>) => cols.map((k) => String(r[k]).padEnd(width(k))).join("  ");
console.log(line(Object.fromEntries(cols.map((k) => [k, k]))));
console.log(cols.map((k) => "-".repeat(width(k))).join("  "));
rows.forEach((r) => console.log(line(r)));

const ls = summarize(cases, lexOut);
const ms = summarize(cases, llmOut);
const times = llmOut.map((o) => o.ms).sort((a, b) => a - b);
const p = (q: number) => times[Math.min(times.length - 1, Math.floor(q * times.length))];
const slow = llmOut.filter((o) => o.ms > cfg.LLM_TIMEOUT_MS).length;

console.log(`\nmodel ${cfg.LLM_MODEL}, effort ${cfg.LLM_EFFORT}, ${cases.length} cases`);
console.log(`lexicon  core ${pct(ls.core, ls.n)} (${ls.core}/${ls.n})  blend ${pct(ls.blend, ls.blendN)} (${ls.blend}/${ls.blendN})`);
console.log(
  `llm      core ${pct(ms.core, ms.n)} (${ms.core}/${ms.n})  blend ${pct(ms.blend, ms.blendN)} (${ms.blend}/${ms.blendN})  failures ${ms.failures}`,
);
console.log(`llm latency p50 ${p(0.5)} ms, p90 ${p(0.9)} ms; ${slow} over LLM_TIMEOUT_MS=${cfg.LLM_TIMEOUT_MS} (would fall back in production)`);
