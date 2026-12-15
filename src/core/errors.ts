/**
 * Thrown when a prompt or wizard needs an interactive terminal and does not have one.
 *
 * A CLI catches this once and either fails with exit code 2 or falls back to flags
 * (spec §3.6). The `prompt` field names what could not run, e.g. `'Project name'`.
 */
export class NonInteractiveError extends Error {
  readonly code = 'ERR_NON_INTERACTIVE' as const;
  readonly prompt: string;

  constructor(prompt: string) {
    super(`"${prompt}" requires an interactive terminal.`);
    this.name = 'NonInteractiveError';
    this.prompt = prompt;
    Error.captureStackTrace?.(this, NonInteractiveError);
  }
}
