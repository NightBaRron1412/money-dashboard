export const QUOTE_SOURCE = "Yahoo Finance";

/** Four days covers weekends and the EGX Friday–Saturday close without flagging normal gaps. */
const STALE_AFTER_MS = 4 * 24 * 60 * 60 * 1000;

export function isQuoteStale(asOf: string | null | undefined, now = Date.now()): boolean {
  if (!asOf) return false;
  const t = Date.parse(asOf);
  return Number.isFinite(t) && now - t > STALE_AFTER_MS;
}
