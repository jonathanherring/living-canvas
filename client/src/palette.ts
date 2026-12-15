import type { CoreEmotion, SecondaryEmotion } from "@lc/shared";

/** Soft pastels sampled from the emotion wheel. Used as-is on the visitor page. */
export const WHEEL_PASTEL: Record<CoreEmotion, string> = {
  joy: "#B4DE96",
  love: "#F0EA8A",
  fear: "#FCAE90",
  anger: "#F08AB4",
  sadness: "#AEBADE",
  surprise: "#AEE4DE",
};

/** How the visitor page names each secondary: "Your ___ is on the canvas now." */
export const SECONDARY_WORD: Record<SecondaryEmotion, string> = {
  content: "contentment", happy: "happiness", cheerful: "cheer", proud: "pride", optimistic: "hope",
  enthusiastic: "enthusiasm", elation: "elation", enthralled: "wonder",
  peaceful: "calm", tenderness: "tenderness", desire: "desire", longing: "longing", affectionate: "affection",
  scared: "fear", terror: "terror", insecure: "uncertainty", nervous: "nerves", horror: "dread",
  rage: "rage", exasperated: "frustration", irritable: "irritation", envy: "envy", disgust: "disgust",
  suffering: "ache", sadness: "sadness", disappointed: "disappointment", shameful: "regret", neglected: "loneliness", despair: "heaviness",
  stunned: "shock", confused: "confusion", amazed: "amazement", overcome: "overwhelm", moved: "feeling",
};
