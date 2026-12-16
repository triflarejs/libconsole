import type { OutputMode } from './core/types.ts';
import { createReporter } from './create-reporter.ts';
import type { Reporter, ReporterOptions } from './create-reporter.ts';

let options: ReporterOptions = {};
let current: Reporter | null = null;

/** The process-wide reporter behind `log`, `prompt`, `wizard`, and the other singletons. */
export function getReporter(): Reporter {
  current ??= createReporter(options);
  return current;
}

/**
 * Replaces the default reporter (spec §3.1). Process-global: libraries should create
 * their own reporter instead.
 */
export function configure(next: Partial<ReporterOptions> = {}): void {
  options = { ...options, ...next };
  current = null;
}

export function setMode(mode: OutputMode): void {
  configure({ mode });
}

export function getMode(): OutputMode {
  return getReporter().mode;
}

export function isInteractive(): boolean {
  return getReporter().interactive;
}

// Test-only: drop every override and the cached reporter.
export function resetConfiguration(): void {
  options = {};
  current = null;
}
