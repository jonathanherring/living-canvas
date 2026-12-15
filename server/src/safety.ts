/**
 * Two small, explicit lists. The display never shows text, so the job here is
 * (1) notice distress and offer help, and (2) keep slurs/abuse off the canvas.
 */

// Matched against normalized text (lowercase, apostrophes removed, single spaces).
const CRISIS_PHRASES = [
  "kill myself", "killing myself", "suicide", "suicidal", "end my life", "end it all", "ending it all",
  "want to die", "wanna die", "wish i was dead", "wish i were dead", "better off dead",
  "dont want to live", "dont want to be alive", "dont want to be here anymore", "no reason to live",
  "not worth living", "cant go on", "cant do this anymore", "self harm", "self-harm", "selfharm",
  "hurt myself", "hurting myself", "cutting myself", "cut myself", "take my own life", "overdose",
];

// Kept short on purpose. Mild swearing ("damn", "hell") is a feeling, not abuse.
const BLOCKED_WORDS = [
  "fuck", "fucking", "fucker", "motherfucker", "shit", "cunt", "bitch", "asshole", "dick", "cock", "pussy",
  "whore", "slut", "nigger", "nigga", "faggot", "fag", "retard", "retarded", "spic", "chink", "kike", "tranny", "dyke",
  "rape", "nazi",
];

export type SafetyResult = "ok" | "crisis" | "blocked";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[0@4]/g, (c) => ({ "0": "o", "@": "a", "4": "a" })[c]!)
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/\$/g, "s")
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const blockedRe = new RegExp(`\\b(${BLOCKED_WORDS.join("|")})(s|es|ed|ing|y)?\\b`);

export function checkSafety(text: string): SafetyResult {
  const n = normalize(text);
  // Crisis wins over profanity: someone in distress must never be told to rephrase.
  if (CRISIS_PHRASES.some((p) => n.includes(p))) return "crisis";
  // Also catch letter-stretching ("fuuuuck") by collapsing repeats.
  if (blockedRe.test(n) || blockedRe.test(n.replace(/(.)\1+/g, "$1"))) return "blocked";
  return "ok";
}
