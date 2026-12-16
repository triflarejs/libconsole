// The only timer surface progress components use (spec §3.4, guarantee: no timers survive finish).
export interface ProgressTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const SYSTEM_TIMERS: ProgressTimers = Object.freeze({
  setTimeout(callback: () => void, ms: number): unknown {
    const timer = setTimeout(callback, ms);
    // A spinner must never be the reason the process stays alive.
    timer.unref();
    return timer;
  },
  clearTimeout(handle: unknown): void {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
});

export type ProgressTimerApi = ProgressTimers;
