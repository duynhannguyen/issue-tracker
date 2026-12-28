/** How one week compares with the week before it. */
export function weekChange(done: number, previousDone: number): string {
  const difference = done - previousDone;
  if (difference === 0) return "Same as the week before";
  return difference > 0
    ? `${difference} more than the week before`
    : `${-difference} fewer than the week before`;
}
