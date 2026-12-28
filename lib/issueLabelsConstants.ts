// The browser uses this file too, so it contains no Prisma runtime imports.
export const LABEL_COLORS = [
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "indigo",
  "purple",
  "pink",
  "gray",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export const DEFAULT_LABEL_COLOR: LabelColor = "blue";
export const MAX_LABEL_NAME_LENGTH = 32;
export const MAX_LABELS_PER_GROUP = 25;
export const MAX_LABELS_PER_ISSUE = 10;
export const MAX_VISIBLE_CARD_LABELS = 3;

export type LabelDto = { id: number; name: string; color: LabelColor };

export function isLabelColor(value: string): value is LabelColor {
  return (LABEL_COLORS as readonly string[]).includes(value);
}
