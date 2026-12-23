/** Black or white, whichever is easier to read on `background` ("#rrggbb"). */
export function readableTextColor(background: string): "black" | "white" {
  const hex = /^#([0-9a-f]{6})$/i.exec(background)?.[1];
  if (!hex) return "black";

  // Relative luminance, as WCAG defines it.
  const [r, g, b] = [0, 2, 4].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // Above this, black has the higher contrast.
  return luminance > 0.179 ? "black" : "white";
}
