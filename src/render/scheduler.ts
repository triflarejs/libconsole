// A coalescing paint scheduler: a burst of writes produces one paint (spec §4.5).

export interface TimerApi {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface SchedulerOptions {
  // Paint coalescing window; 16ms is roughly one frame.
  readonly coalesceMs?: number;
  readonly timers?: TimerApi;
}

export interface Scheduler {
  // Schedules a paint unless one is already pending.
  request(): void;
  // Paints immediately, cancelling any pending timer.
  flush(): void;
  readonly pending: boolean;
  dispose(): void;
}

const GLOBAL_TIMERS: TimerApi = {
  setTimeout(callback, ms) {
    const timer = setTimeout(callback, ms);
    // Never keep the process alive just to repaint.
    timer.unref();
    return timer;
  },
  clearTimeout(handle) {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export function createScheduler(paint: () => void, options: SchedulerOptions = {}): Scheduler {
  const delay = options.coalesceMs ?? 16;
  const timers = options.timers ?? GLOBAL_TIMERS;
  let handle: unknown = null;
  let disposed = false;

  const cancel = (): void => {
    if (handle === null) return;
    timers.clearTimeout(handle);
    handle = null;
  };

  return {
    get pending(): boolean {
      return handle !== null;
    },
    request(): void {
      if (disposed || handle !== null) return;
      handle = timers.setTimeout(() => {
        handle = null;
        paint();
      }, delay);
    },
    flush(): void {
      if (disposed) return;
      cancel();
      paint();
    },
    dispose(): void {
      cancel();
      disposed = true;
    },
  };
}
