import { coreOf, type FeelingAnalysis, type SecondaryEmotion } from "@lc/shared";
import { NEUTRAL, type FeelingAnalyzer } from "./analyzer.js";
import { ALIASES, WHEEL, motionFor } from "./wheel.js";

interface Entry {
  word: string; // headword, reported as `feeling`
  secondary: SecondaryEmotion;
  valence: number;
  arousal: number;
}

const NEGATORS = new Set(["not", "no", "never", "hardly", "barely", "without", "nor", "isnt", "dont", "doesnt", "arent", "wasnt", "cant", "cannot", "aint", "didnt", "couldnt", "wouldnt", "havent", "hasnt", "wont", "neither"]);
const INTENSIFIERS = new Set(["very", "so", "really", "extremely", "super", "incredibly", "deeply", "totally", "completely", "utterly", "absolutely", "truly", "too"]);
const SOFTENERS = new Set(["bit", "little", "slightly", "somewhat", "kinda", "kind", "sorta", "mildly"]);

/** Light suffix stripping, applied to both lexicon and input, so "loneliness" meets "lonely". */
export function stem(word: string): string {
  let w = word;
  for (let pass = 0; pass < 2; pass++) {
    const before = w;
    if (w.endsWith("iness")) w = w.slice(0, -5) + "y";
    else if ((w.endsWith("ied") || w.endsWith("ies")) && w.length > 4) w = w.slice(0, -3) + "y";
    else if (w.endsWith("ily") && w.length > 5) w = w.slice(0, -3) + "y";
    else if (w.endsWith("ness")) w = w.slice(0, -4);
    else if (w.endsWith("ment")) w = w.slice(0, -4);
    else if (w.endsWith("fully")) w = w.slice(0, -5);
    else if (w.endsWith("ful")) w = w.slice(0, -3);
    else if (w.endsWith("ing") && w.length > 5) w = w.slice(0, -3);
    else if (w.endsWith("ed") && w.length > 4) w = w.slice(0, -2);
    else if (w.endsWith("ly") && w.length > 4) w = w.slice(0, -2);
    else if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) w = w.slice(0, -1);
    if (w === before) break;
  }
  if (w.endsWith("e") && w.length > 3) w = w.slice(0, -1);
  return w;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "") // don't -> dont
    .split(/[^a-z-]+/)
    .filter(Boolean);
}

function buildIndex() {
  const single = new Map<string, Entry>();
  const phrases: { tokens: string[]; entry: Entry }[] = [];
  const add = (word: string, entry: Entry) => {
    const tokens = tokenize(word).map(stem);
    if (tokens.length === 1) single.set(tokens[0], entry);
    else phrases.push({ tokens, entry });
  };
  for (const [secondary, p] of Object.entries(WHEEL) as [SecondaryEmotion, (typeof WHEEL)[SecondaryEmotion]][]) {
    for (const word of p.words) add(word, { word, secondary, valence: p.valence, arousal: p.arousal });
  }
  for (const [word, a] of Object.entries(ALIASES)) {
    const base = WHEEL[a.secondary];
    add(word, { word, secondary: a.secondary, valence: a.valence ?? base.valence, arousal: a.arousal ?? base.arousal });
  }
  return { single, phrases };
}

const INDEX = buildIndex();

interface Match {
  entry: Entry;
  at: number;
  negated: boolean;
  boost: number;
}

function findMatches(tokens: string[]): Match[] {
  const stems = tokens.map(stem);
  const matches: Match[] = [];
  const context = (at: number) => {
    const window = tokens.slice(Math.max(0, at - 3), at);
    const negated = window.some((t) => NEGATORS.has(t));
    let boost = 0;
    for (const t of window) {
      if (INTENSIFIERS.has(t)) boost += 0.15;
      if (SOFTENERS.has(t)) boost -= 0.15;
    }
    return { negated, boost };
  };
  for (let i = 0; i < stems.length; i++) {
    const phrase = INDEX.phrases.find((p) => p.tokens.every((t, k) => stems[i + k] === t));
    const entry = phrase?.entry ?? INDEX.single.get(stems[i]);
    if (entry) matches.push({ entry, at: i, ...context(i) });
  }
  return matches;
}

/**
 * Deterministic keyword analyzer. The last non-negated match wins, because
 * people tend to land on the feeling that matters ("tired but happy").
 * A negated pleasant word ("not happy") reads as mild disappointment.
 */
export class LexiconAnalyzer implements FeelingAnalyzer {
  async analyze(text: string): Promise<FeelingAnalysis> {
    return analyzeSync(text);
  }
}

export function analyzeSync(text: string): FeelingAnalysis {
  const tokens = tokenize(text);
  const matches = findMatches(tokens);
  const exclaim = Math.min(0.2, (text.match(/!/g)?.length ?? 0) * 0.1);

  // Resolve negation first: skip negated unpleasant words, turn negated pleasant ones into disappointment.
  const picks: { entry: Entry; boost: number }[] = [];
  for (const m of matches) {
    if (!m.negated) picks.push(m);
    else if (m.entry.valence > 0.3) {
      picks.push({ entry: { word: m.entry.word, secondary: "disappointed", ...WHEEL.disappointed }, boost: -0.1 });
    }
  }
  const pick = picks.at(-1);
  if (!pick) return { ...NEUTRAL };

  const { entry, boost } = pick;
  const core = coreOf(entry.secondary);

  /*
   * Blend rule: the last match is dominant (word order: "excited but scared" lands on scared).
   * The most recent match from a *different* core becomes the blend, weighted by how many
   * matches each core got: weight = n_blend / (n_dominant + n_blend + 0.5), clamped to 0.15..0.5.
   * One word each gives 0.4; the extra 0.5 keeps the dominant core ahead on a tie.
   * Valence and arousal mix toward the blend by the same weight.
   */
  const other = [...picks].reverse().find((p) => coreOf(p.entry.secondary) !== core);
  let valence = entry.valence;
  let baseArousal = entry.arousal;
  let blend: FeelingAnalysis["blend"];
  if (other) {
    const blendCore = coreOf(other.entry.secondary);
    const nDominant = picks.filter((p) => coreOf(p.entry.secondary) === core).length;
    const nBlend = picks.filter((p) => coreOf(p.entry.secondary) === blendCore).length;
    const weight = clamp(nBlend / (nDominant + nBlend + 0.5), 0.15, 0.5);
    blend = { core: blendCore, secondary: other.entry.secondary, weight };
    valence = valence * (1 - weight) + other.entry.valence * weight;
    baseArousal = baseArousal * (1 - weight) + other.entry.arousal * weight;
  }

  const intensity = clamp(0.55 + boost + exclaim + (matches.length > 1 ? 0.05 : 0), 0.15, 1);
  const arousal = clamp(baseArousal + boost * 0.5 + exclaim, 0, 1);
  return {
    core,
    secondary: entry.secondary,
    ...(blend ? { blend } : {}),
    feeling: entry.word,
    valence,
    arousal,
    motion: motionFor(valence, arousal),
    intensity,
    source: "lexicon",
  };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
