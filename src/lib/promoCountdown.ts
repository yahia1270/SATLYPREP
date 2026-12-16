export interface TimeRemaining {
  hours: number;
  minutes: number;
  seconds: number;
}

/**
 * Time left until a promo's real end date. Returns null when the promo has no end date, the date
 * can't be read, or it has passed, so the promo banner shows no countdown at all. A countdown that
 * restarts every midnight (what the banner used to fall back to) is a false deadline, which
 * consumer law in Egypt, the EU and the UK treats as misleading.
 */
export function calculateTimeRemaining(
  expiresAtStr: string | null | undefined,
  now: number = Date.now()
): TimeRemaining | null {
  if (!expiresAtStr) return null;
  const target = new Date(expiresAtStr).getTime();
  if (!Number.isFinite(target)) return null;
  const diff = target - now;
  if (diff <= 0) return null;
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);
  return { hours, minutes, seconds };
}
