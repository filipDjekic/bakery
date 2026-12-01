/** Strictly increasing millisecond timestamps for optimistic version writes. */
export function nextVersionTimestamp(previous: string): string {
  return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();
}
