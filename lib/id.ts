export const MAX_ID = 2147483647; // Postgres INTEGER

/** Turns a URL value into a positive integer, or null when it isn't one. */
export function parseId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const id = Number(value);
  return id >= 1 && id <= MAX_ID ? id : null;
}
