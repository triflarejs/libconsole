import type { ProgressTimers } from '../progress/timers.ts';

import type { Session } from './session.ts';

export type Validate<T> = (value: T) => true | string | Promise<true | string>;

// What every prompt implementation needs from the caller.
export interface PromptRun {
  readonly session: Session;
  readonly timers: ProgressTimers;
  readonly interval: number;
}
