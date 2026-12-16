// "Did you mean …?" for unknown commands and flags (spec §5.5 rules 2 and 13).

function distance(a: string, b: string): number {
  const previous: number[] = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      const insertion = (current[j - 1] ?? 0) + 1;
      const deletion = (previous[j] ?? 0) + 1;
      current[j] = Math.min(substitution, insertion, deletion);
    }
    for (let j = 0; j <= b.length; j += 1) previous[j] = current[j] ?? 0;
  }

  return previous[b.length] ?? 0;
}

/**
 * Nearest candidate within `distance ≤ 2` or `≤ 40%` of the length.
 *
 * Ties go to the earlier candidate, so declaration order decides.
 */
export function nearest(input: string, candidates: readonly string[]): string | undefined {
  const limit = Math.max(2, Math.floor(input.length * 0.4));
  let best: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const current = distance(input, candidate);
    if (current <= limit && current < bestDistance) {
      best = candidate;
      bestDistance = current;
    }
  }

  return best;
}
