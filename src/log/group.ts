import type { Logger } from './logger.ts';

export interface GroupScope {
  // Renders the `▾ title` header at the group's own depth.
  readonly header: () => void;
  // Builds the logger children receive: same context, one depth deeper.
  readonly child: () => Logger;
  // Runs once the group settles, including after a throw or a rejection.
  readonly close?: () => void;
}

function isThenable<T>(value: T): value is T & PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

// Depth is structural (each scoped logger owns its level), so a throwing group can never leak indentation.
export function runGroup<T>(scope: GroupScope, fn: (log: Logger) => T): T {
  scope.header();

  let result: T;
  try {
    result = fn(scope.child());
  } catch (error) {
    scope.close?.();
    throw error;
  }

  if (!isThenable(result)) {
    scope.close?.();
    return result;
  }

  return (result as unknown as Promise<unknown>).finally(() => {
    scope.close?.();
  }) as T;
}
