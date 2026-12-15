import type { ExitCode } from '../core/types.ts';

export type CliErrorKind = 'usage' | 'runtime' | 'cancelled' | 'internal';

export interface CliErrorOptions {
  kind?: CliErrorKind;
  code?: string;
  hint?: string;
  details?: string;
  cause?: unknown;
}

const EXIT_CODES: Readonly<Record<CliErrorKind, ExitCode>> = {
  usage: 2,
  runtime: 1,
  cancelled: 130,
  internal: 1,
};

const DEFAULT_CODES: Readonly<Record<CliErrorKind, string>> = {
  usage: 'E_USAGE',
  runtime: 'E_RUNTIME',
  cancelled: 'E_CANCELLED',
  internal: 'E_INTERNAL',
};

/**
 * A CLI failure with a stable code and a mapping to an exit code (spec §5.8).
 *
 * Parse errors are `usage` (2), uncaught command failures are `runtime` (1),
 * prompt cancellations are `cancelled` (130).
 */
export class CliError extends Error {
  readonly kind: CliErrorKind;
  readonly code: string;
  readonly exitCode: ExitCode;
  readonly hint: string | undefined;
  readonly details: string | undefined;

  constructor(message: string, options: CliErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'CliError';
    this.kind = options.kind ?? 'runtime';
    this.code = options.code ?? DEFAULT_CODES[this.kind];
    this.exitCode = EXIT_CODES[this.kind];
    this.hint = options.hint;
    this.details = options.details;
    Error.captureStackTrace?.(this, CliError);
  }

  static usage(message: string, options: Omit<CliErrorOptions, 'kind'> = {}): CliError {
    return new CliError(message, { ...options, kind: 'usage' });
  }

  static runtime(message: string, options: Omit<CliErrorOptions, 'kind'> = {}): CliError {
    return new CliError(message, { ...options, kind: 'runtime' });
  }

  static cancelled(message = 'Cancelled'): CliError {
    return new CliError(message, { kind: 'cancelled' });
  }

  static internal(message: string, options: Omit<CliErrorOptions, 'kind'> = {}): CliError {
    return new CliError(message, { ...options, kind: 'internal' });
  }
}
