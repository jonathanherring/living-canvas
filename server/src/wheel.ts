import type { Motion, SecondaryEmotion } from "@lc/shared";

/**
 * The emotion wheel as data: one entry per middle-ring emotion with hand-set
 * valence/arousal, plus the outer-ring words that point to it.
 * Taxonomy after Parrott (2001). Aliases cover common answers the wheel lacks.
 */
export interface SecondaryProfile {
  valence: number;
  arousal: number;
  words: string[];
}

export const WHEEL: Record<SecondaryEmotion, SecondaryProfile> = {
  // joy
  content: { valence: 0.6, arousal: 0.25, words: ["content", "pleased", "satisfied", "fulfilled", "fine", "good", "okay", "ok", "alright"] },
  happy: { valence: 0.8, arousal: 0.55, words: ["happy", "glad", "amused", "delighted", "joyful", "joy", "blissful"] },
  cheerful: { valence: 0.8, arousal: 0.65, words: ["cheerful", "jolly", "merry", "bubbly", "playful", "silly", "sunny"] },
  proud: { valence: 0.7, arousal: 0.55, words: ["proud", "triumphant", "confident", "accomplished", "strong"] },
  optimistic: { valence: 0.7, arousal: 0.5, words: ["optimistic", "hopeful", "hope", "eager", "encouraged", "motivated"] },
  enthusiastic: { valence: 0.85, arousal: 0.8, words: ["enthusiastic", "zealous", "excited", "energized", "energetic", "pumped", "alive"] },
  elation: { valence: 0.95, arousal: 0.9, words: ["elated", "elation", "euphoric", "ecstatic", "jubilant", "thrilled", "overjoyed"] },
  enthralled: { valence: 0.85, arousal: 0.7, words: ["enthralled", "enchanted", "rapturous", "captivated", "fascinated", "curious"] },
  // love
  peaceful: { valence: 0.6, arousal: 0.1, words: ["peaceful", "peace", "serene", "relieved", "calm", "relaxed", "at ease", "chill", "still", "present", "centered"] },
  tenderness: { valence: 0.75, arousal: 0.3, words: ["tender", "tenderness", "caring", "compassionate", "warm", "sentimental", "grateful", "thankful", "blessed", "appreciative"] },
  desire: { valence: 0.6, arousal: 0.75, words: ["desire", "passionate", "infatuated", "lustful", "smitten"] },
  longing: { valence: 0.1, arousal: 0.35, words: ["longing", "yearning", "nostalgic", "homesick", "wistful", "missing", "miss"] },
  affectionate: { valence: 0.8, arousal: 0.4, words: ["affectionate", "loving", "love", "loved", "fond", "adoring", "romantic", "connected"] },
  // fear
  scared: { valence: -0.7, arousal: 0.75, words: ["scared", "scary", "frightened", "afraid", "fear", "fearful", "helpless"] },
  terror: { valence: -0.9, arousal: 0.95, words: ["terrified", "terror", "panic", "panicked", "panicky", "hysterical"] },
  insecure: { valence: -0.5, arousal: 0.45, words: ["insecure", "inadequate", "inferior", "unsure", "self-conscious", "vulnerable", "small"] },
  nervous: { valence: -0.5, arousal: 0.65, words: ["nervous", "anxious", "anxiety", "worried", "worry", "uneasy", "tense", "jittery", "stressed", "stress", "restless", "on edge"] },
  horror: { valence: -0.85, arousal: 0.85, words: ["horrified", "horror", "dread", "mortified"] },
  // anger
  rage: { valence: -0.8, arousal: 0.95, words: ["rage", "furious", "fury", "hostile", "hateful", "livid", "enraged", "angry", "anger", "mad"] },
  exasperated: { valence: -0.6, arousal: 0.7, words: ["exasperated", "frustrated", "frustration", "fed up"] },
  irritable: { valence: -0.5, arousal: 0.6, words: ["irritable", "irritated", "annoyed", "aggravated", "grumpy", "cranky", "agitated"] },
  envy: { valence: -0.5, arousal: 0.5, words: ["envy", "envious", "jealous", "resentful", "bitter"] },
  disgust: { valence: -0.7, arousal: 0.6, words: ["disgust", "disgusted", "revolted", "contempt", "repulsed", "sick of"] },
  // sadness
  suffering: { valence: -0.8, arousal: 0.4, words: ["suffering", "hurt", "hurting", "pain", "agony", "aching", "broken"] },
  sadness: { valence: -0.7, arousal: 0.2, words: ["sad", "sadness", "unhappy", "melancholy", "gloomy", "blue", "feeling down", "feel down", "sorrow", "grief", "grieving", "heartbroken", "depressed", "crying"] },
  disappointed: { valence: -0.5, arousal: 0.3, words: ["disappointed", "dismayed", "let down", "displeased", "meh"] },
  shameful: { valence: -0.6, arousal: 0.35, words: ["ashamed", "shame", "guilty", "guilt", "regretful", "regret", "embarrassed", "humiliated"] },
  neglected: { valence: -0.6, arousal: 0.2, words: ["lonely", "alone", "isolated", "neglected", "rejected", "abandoned", "left out", "invisible", "forgotten"] },
  despair: { valence: -0.9, arousal: 0.25, words: ["despair", "hopeless", "desperate", "empty"] },
  // surprise
  stunned: { valence: 0, arousal: 0.8, words: ["stunned", "shocked", "speechless", "startled", "surprised"] },
  confused: { valence: -0.2, arousal: 0.55, words: ["confused", "disillusioned", "perplexed", "lost", "uncertain", "puzzled", "torn"] },
  amazed: { valence: 0.6, arousal: 0.8, words: ["amazed", "astonished", "awestruck", "awe", "wonder", "amazing"] },
  overcome: { valence: 0.1, arousal: 0.75, words: ["overcome", "overwhelmed", "overwhelming", "flooded"] },
  moved: { valence: 0.5, arousal: 0.5, words: ["moved", "touched", "stimulated", "inspired"] },
};

/**
 * Common answers the wheel lacks. They point at a secondary but override its
 * energy, e.g. "tired" sits with suffering but is much lower arousal.
 */
export const ALIASES: Record<string, { secondary: SecondaryEmotion; valence?: number; arousal?: number }> = {
  tired: { secondary: "suffering", valence: -0.3, arousal: 0.05 },
  exhausted: { secondary: "suffering", valence: -0.5, arousal: 0.05 },
  drained: { secondary: "suffering", valence: -0.5, arousal: 0.05 },
  sleepy: { secondary: "peaceful", valence: 0.1, arousal: 0.05 },
  burnt: { secondary: "suffering", valence: -0.6, arousal: 0.1 },
  burnout: { secondary: "suffering", valence: -0.6, arousal: 0.1 },
  "burned out": { secondary: "suffering", valence: -0.6, arousal: 0.1 },
  numb: { secondary: "despair", valence: -0.4, arousal: 0.05 },
  bored: { secondary: "disappointed", valence: -0.3, arousal: 0.1 },
};

export function motionFor(valence: number, arousal: number): Motion {
  if (arousal < 0.3) return "drift";
  if (valence >= 0.2 && arousal >= 0.5) return "bloom";
  if (valence < -0.2 && arousal >= 0.6) return "scatter";
  if (arousal >= 0.45) return "pulse";
  return "flow";
}
