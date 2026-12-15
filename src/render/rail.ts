// The active rail is ambient context: the wizard writes it, every component reads it (spec §1.4).

export type RailStatus = 'running' | 'ok' | 'error' | 'cancelled' | 'neutral';

export interface RailState {
  readonly label: string;
  readonly status: RailStatus;
}

let active: RailState | null = null;

export function getRail(): RailState | null {
  return active;
}

export function setRail(state: RailState | null): void {
  active = state;
}

export function clearRail(): void {
  active = null;
}
