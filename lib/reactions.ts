export const QUICK_REACTIONS = ["👍", "❤️", "🎉", "👀", "🚀", "😄"] as const;
export const MAX_REACTIONS_PER_COMMENT = 20;
export const MAX_REACTION_EMOJI_LENGTH = 32;

export type ReactionSummary = {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  names: string[];
};

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
// Use RegExp constructor so the /u flag compiles under tsconfig target "es5".
const EMOJI_PATTERN = new RegExp(
  "\\p{Extended_Pictographic}|^\\p{Regional_Indicator}{2}$|^[#*0-9]\\uFE0F?\\u20E3$",
  "u"
);

export function isSingleEmoji(value: string): boolean {
  if (
    value.length === 0 ||
    value.length > MAX_REACTION_EMOJI_LENGTH ||
    value.includes("\u0000")
  ) {
    return false;
  }
  const segments = Array.from(segmenter.segment(value));
  return segments.length === 1 && EMOJI_PATTERN.test(value);
}
