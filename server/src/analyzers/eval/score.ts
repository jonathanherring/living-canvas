import type { CoreEmotion, FeelingAnalysis } from "@lc/shared";

export interface EvalCase {
  kind: string;
  text: string;
  core: CoreEmotion;
  /** A core = a two-core mix is expected (order ignored); null = a single feeling; absent = not scored. */
  blend?: CoreEmotion | null;
}

export type Outcome = { ok: true; analysis: FeelingAnalysis; ms: number } | { ok: false; reason: string; ms: number };

/** For a mixed feeling either half may fairly lead, so either counts as the core. */
export function coreHit(c: EvalCase, a: FeelingAnalysis): boolean {
  return a.core === c.core || (!!c.blend && a.core === c.blend);
}

/** Undefined when the case doesn't score blends. A mix counts in either order. */
export function blendHit(c: EvalCase, a: FeelingAnalysis): boolean | undefined {
  if (c.blend === undefined) return undefined;
  if (c.blend === null) return !a.blend;
  if (!a.blend) return false;
  const want = [c.core, c.blend].sort().join("+");
  return [a.core, a.blend.core].sort().join("+") === want;
}

export function label(a: FeelingAnalysis): string {
  return a.blend ? `${a.core}+${a.blend.core}` : a.core;
}

export interface Summary {
  n: number;
  core: number;
  blendN: number;
  blend: number;
  failures: number;
}

export function summarize(cases: EvalCase[], outcomes: Outcome[]): Summary {
  const s: Summary = { n: cases.length, core: 0, blendN: 0, blend: 0, failures: 0 };
  cases.forEach((c, i) => {
    const o = outcomes[i]!;
    if (c.blend !== undefined) s.blendN++;
    if (!o.ok) return void s.failures++;
    if (coreHit(c, o.analysis)) s.core++;
    if (blendHit(c, o.analysis)) s.blend++;
  });
  return s;
}

export const pct = (k: number, n: number) => (n ? `${Math.round((100 * k) / n)}%` : "–");
