import { isoNow } from '../core/format.ts';
import type { LogLevel, Severity } from '../core/types.ts';
import { stripAnsi } from '../render/ansi.ts';

// NDJSON events for `json` mode (spec §3.8). One object per line, no padding, no color.
export interface JsonEventBase {
  readonly type: string;
  // ISO 8601 with milliseconds.
  readonly ts: string;
  readonly mode: 'json';
}

interface LogFields {
  readonly type: 'log';
  readonly level: LogLevel;
  readonly message: string;
  readonly details?: readonly string[];
  readonly meta?: Record<string, unknown>;
}

interface StepFields {
  readonly type: 'step';
  readonly message: string;
  readonly index?: number;
  readonly total?: number;
}

interface DiagnosticLocation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly endLine?: number;
  readonly endColumn?: number;
  readonly length?: number;
}

interface DiagnosticFields {
  readonly type: 'diagnostic';
  readonly severity: Severity;
  readonly code?: string;
  readonly message: string;
  readonly location?: DiagnosticLocation;
  readonly hint?: string;
  readonly notes?: readonly string[];
  readonly related?: readonly RelatedFields[];
  // Plain source-frame lines when both `source` and `location` were supplied.
  readonly frame?: readonly string[];
  readonly meta?: Record<string, unknown>;
}

interface SummaryFields {
  readonly type: 'summary';
  readonly ok: boolean;
  readonly durationMs: number;
  readonly files?: number;
  readonly errors?: number;
  readonly warnings?: number;
  readonly message?: string;
  readonly details?: readonly string[];
  readonly meta?: Record<string, unknown>;
}

interface RelatedFields {
  readonly message: string;
  readonly location?: DiagnosticLocation;
}

interface GroupFields {
  readonly type: 'group';
  readonly title: string;
  readonly phase: 'start' | 'end';
}

export type SpinnerState = 'start' | 'update' | 'stop' | 'success' | 'failure' | 'warning';

interface SpinnerFields {
  readonly type: 'spinner';
  readonly message: string;
  readonly state: SpinnerState;
}

interface ProgressFields {
  readonly type: 'progress';
  readonly title: string;
  readonly message: string;
  readonly level: LogLevel | 'log';
  readonly elapsedMs: number;
}

export type JsonLogEvent = JsonEventBase & LogFields;
export type JsonStepEvent = JsonEventBase & StepFields;
export type JsonDiagnosticEvent = JsonEventBase & DiagnosticFields;
export type JsonSummaryEvent = JsonEventBase & SummaryFields;
export type JsonProgressEvent = JsonEventBase & ProgressFields;
export type JsonGroupEvent = JsonEventBase & GroupFields;
export type JsonSpinnerEvent = JsonEventBase & SpinnerFields;

export type JsonEvent =
  | JsonLogEvent
  | JsonStepEvent
  | JsonDiagnosticEvent
  | JsonSummaryEvent
  | JsonProgressEvent
  | JsonGroupEvent
  | JsonSpinnerEvent;

// What a caller supplies: the renderer owns `ts` and `mode`.
export type JsonEventInput =
  LogFields | StepFields | DiagnosticFields | SummaryFields | ProgressFields | GroupFields | SpinnerFields;

// Key order is part of the output: `type`, `ts`, `mode` lead every line (spec §3.8 examples).
export function stampEvent(input: JsonEventInput, clock: Date = new Date()): JsonEvent {
  const { type, ...fields } = input;
  return { type, ts: isoNow(clock), mode: 'json', ...fields } as JsonEvent;
}

function sanitize(value: unknown): unknown {
  if (typeof value === 'string') return stripAnsi(value);
  if (Array.isArray(value)) return value.map(sanitize);
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) clean[key] = sanitize(entry);
    return clean;
  }
  return value;
}

// One line, no trailing newline: the writer adds it. Every string field is stripped of SGR.
export function serializeEvent(event: JsonEvent): string {
  return JSON.stringify(sanitize(event));
}

// Error-level events go to stderr so a pipeline can separate them without parsing.
export function eventStream(event: JsonEvent): 'out' | 'err' {
  if (event.type === 'log' && event.level === 'error') return 'err';
  if (event.type === 'diagnostic' && event.severity === 'error') return 'err';
  if (event.type === 'spinner' && event.state === 'failure') return 'err';
  return 'out';
}
