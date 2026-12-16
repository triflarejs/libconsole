import type { LogLevel } from './types.ts';

const NUMBER = new Intl.NumberFormat('en-US');

// Width of the level column in `server` mode (spec §4.7).
export const LEVEL_COLUMN_WIDTH = 5;

// Integers are always grouped, never localized per host: `1,204`.
export function formatCount(value: number): string {
  return NUMBER.format(value);
}

/**
 * Durations, exactly per spec §2.4:
 *
 * | input    | output  |
 * |----------|---------|
 * | `0.4`    | `0ms`   |
 * | `89`     | `89ms`  |
 * | `842.2`  | `842ms` |
 * | `1420`   | `1.42s` |
 * | `65400`  | `1m 05s`|
 *
 * Negative and non-finite inputs clamp to `0ms`, so a broken clock cannot print `NaNms`.
 */
export function formatDuration(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const whole = Math.round(total);
  if (whole < 1000) return `${whole}ms`;
  if (whole < 60_000) return `${(total / 1000).toFixed(2)}s`;
  const minutes = Math.floor(whole / 60_000);
  const seconds = Math.floor((whole % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

/**
 * `1 error`, `2 errors`, `0 warnings`.
 *
 * The count is grouped with `formatCount`, so `1204 errors` reads correctly.
 */
export function plural(count: number, singular: string, many?: string): string {
  const word = count === 1 ? singular : (many ?? `${singular}s`);
  return `${formatCount(count)} ${word}`;
}

// ISO-8601 UTC with millisecond precision — the only timestamp format we emit.
export function isoNow(clock: Date = new Date()): string {
  return clock.toISOString();
}

// `debug`, `info `, `ok   `, `warn `, `error`, `step ` — the server level column.
export function padLevel(level: LogLevel): string {
  return level.padEnd(LEVEL_COLUMN_WIDTH, ' ');
}
