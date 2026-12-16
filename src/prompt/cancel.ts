// A unique symbol can never collide with a legitimate answer such as the string "cancel".
export const CANCEL = Symbol('libconsole.cancel');

export type Cancel = typeof CANCEL;

export function isCancel(value: unknown): value is Cancel {
  return value === CANCEL;
}

// A prompt already rendered the cancellation line. The CLI checks this before printing its
// own, so one cancellation produces one line in either execution path.
let cancellationRendered = false;

export function noteCancellationRendered(): void {
  cancellationRendered = true;
}

export function takeCancellationRendered(): boolean {
  const rendered = cancellationRendered;
  cancellationRendered = false;
  return rendered;
}

export function resetCancellationRendered(): void {
  cancellationRendered = false;
}
