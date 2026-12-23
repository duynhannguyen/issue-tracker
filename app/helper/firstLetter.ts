/** For an icon. `Array.from` keeps a simple emoji in one piece. */
export const firstLetter = (name?: string | null): string =>
  Array.from(name ?? "")[0]?.toUpperCase() ?? "?";
