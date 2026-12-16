import { getReporter } from '../configure.ts';
import type { LogLevel, SemanticRole, Severity } from '../core/types.ts';

export type { Severity };
import { getRail } from '../render/rail.ts';
import type { Renderer } from '../render/renderer.ts';
import { truncate, wrap } from '../render/truncate.ts';
import { visibleWidth } from '../render/width.ts';
import type { GlyphName, GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { Theme } from '../theme/theme.ts';

import { layoutCodeFrame, renderCodeFrame } from './code-frame.ts';

export interface DiagnosticLocation {
  readonly file: string;
  // 1-based line.
  readonly line: number;
  // 1-based, counts code points.
  readonly column: number;
  // Default: `line`.
  readonly endLine?: number;
  // Default: `column + (length ?? 1)`.
  readonly endColumn?: number;
  // Caret length when `endColumn` is absent.
  readonly length?: number;
}

export interface DiagnosticRelated {
  readonly message: string;
  readonly location?: DiagnosticLocation;
}

export interface DiagnosticInput {
  readonly severity: Severity;
  readonly message: string;
  // e.g. 'TS2307', 'E_USAGE'.
  readonly code?: string;
  readonly location?: DiagnosticLocation;
  // Source text for `location.line`; without it no frame is rendered.
  readonly source?: string;
  // Context lines before/after, default 2.
  readonly contextLines?: number;
  readonly hint?: string;
  readonly notes?: readonly string[];
  readonly related?: readonly DiagnosticRelated[];
  // Emitted by `json` mode only.
  readonly meta?: Record<string, unknown>;
}

export interface DiagnosticContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly theme: Theme;
  // Source of `LIBCONSOLE_FRAMES`; defaults to `process.env`.
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export type Diagnostic = (input: DiagnosticInput) => void;

interface SeveritySpec {
  readonly glyph: GlyphName;
  readonly role: SemanticRole;
  // The server-mode level column.
  readonly level: LogLevel;
  readonly label: string;
}

const SEVERITIES: Readonly<Record<Severity, SeveritySpec>> = Object.freeze({
  error: { glyph: 'error', role: 'error', level: 'error', label: 'error' },
  warning: { glyph: 'warn', role: 'warn', level: 'warn', label: 'warning' },
  info: { glyph: 'info', role: 'info', level: 'info', label: 'info' },
});

export function formatLocation(location: DiagnosticLocation | undefined): string | undefined {
  if (location === undefined) return undefined;
  return `${location.file}:${String(location.line)}:${String(location.column)}`;
}

// The frame sees an inclusive `endLine` and an exclusive `endColumn`, both resolved.
function resolvedSpan(location: DiagnosticLocation): {
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
} {
  return {
    line: location.line,
    column: location.column,
    endLine: location.endLine ?? location.line,
    endColumn: location.endColumn ?? location.column + (location.length ?? 1),
  };
}

function indentOf(theme: Theme): number {
  // Diagnostic text shares the log text column: one indent unit, one glyph gap.
  // The frame gutter hangs to the left of it, like a code frame normally does.
  return theme.spacing.unit;
}

/** The module-level diagnostic, bound to the default reporter. */
export const diagnostic: Diagnostic = (input) => {
  getReporter().diagnostic(input);
};

export function createDiagnostic(context: DiagnosticContext): Diagnostic {
  const { renderer, style, glyphs, theme } = context;
  const env = context.env ?? process.env;
  const json = renderer.policy.json;
  const server = renderer.mode === 'server';
  const framesInServer = env['LIBCONSOLE_FRAMES'] === '1';
  const indent = indentOf(theme);

  function headerLines(input: DiagnosticInput, spec: SeveritySpec): string[] {
    const glyph = glyphs.glyphs[spec.glyph];
    const gap = ' '.repeat(Math.max(1, indent - visibleWidth(glyph)));
    const code = input.code === undefined ? '' : ` ${style.code(input.code)}`;
    const label = `${style(glyph, spec.role)}${gap}${style(spec.label, spec.role)}`;
    const prefix = `${label}${code}: `;
    const prefixWidth = visibleWidth(prefix);
    const width = frameWidth();
    const [first = '', ...rest] = input.message.split('\n');
    const lines: string[] = [];

    // A long code leaves no room for the message beside it. Put the message on its own
    // indented line instead of orphaning a continuation at column 0. If the code does
    // not fit beside the label, move it to its own line rather than truncating it.
    if (prefixWidth >= width) {
      lines.push(truncate(label.trimEnd(), width, glyphs.glyphs.ellipsis));
      if (input.code !== undefined) {
        const codeText = `${style.code(input.code)}:`;
        const codeIndent = visibleWidth(codeText) + indent <= width ? indent : 0;
        lines.push(truncate(`${' '.repeat(codeIndent)}${codeText}`, width, glyphs.glyphs.ellipsis));
      }
      lines.push(
        ...wrap(first, Math.max(1, width - indent), { hard: true }).map((line) => `${' '.repeat(indent)}${line}`),
      );
    } else if (width - prefixWidth < 12) {
      lines.push(truncate(prefix.trimEnd(), width, glyphs.glyphs.ellipsis));
      lines.push(
        ...wrap(first, Math.max(1, width - indent), { hard: true }).map((line) => `${' '.repeat(indent)}${line}`),
      );
    } else {
      const chunks = wrap(first, Math.max(1, width - prefixWidth), { hard: true });
      lines.push(`${prefix}${chunks[0] ?? ''}`);
      for (const chunk of chunks.slice(1)) lines.push(`${' '.repeat(prefixWidth)}${chunk}`);
    }

    const continuation = ' '.repeat(prefixWidth >= width ? indent : prefixWidth);
    for (const paragraph of rest) {
      lines.push(
        ...wrap(paragraph, Math.max(1, width - continuation.length), { hard: true }).map(
          (line) => `${continuation}${line}`,
        ),
      );
    }
    return lines;
  }

  // A code frame is one visual line per source row. Clip it instead of letting the
  // renderer wrap it, which would separate a caret row from the source it marks.
  function frameWidth(): number {
    const railWidth = renderer.policy.chrome && getRail() !== null ? visibleWidth(glyphs.glyphs.rail) + 1 : 0;
    return Math.max(1, renderer.columns - theme.spacing.rightMargin - railWidth);
  }

  // Gutter is faint, carets take the severity role, source text stays default.
  function frameLines(input: DiagnosticInput, spec: SeveritySpec): string[] {
    if (input.location === undefined || input.source === undefined) return [];
    const span = resolvedSpan(input.location);
    const { rows } = layoutCodeFrame({
      source: input.source,
      line: span.line,
      column: span.column,
      endLine: span.endLine,
      endColumn: span.endColumn,
      ...(input.contextLines === undefined ? {} : { contextLines: input.contextLines }),
      separator: glyphs.name === 'ascii' ? '|' : '│',
    });

    // The frame is nested under the diagnostic text: line numbers start on the text column,
    // so the gutter never hangs to the left of the message.
    const lead = ' '.repeat(indent);
    const width = frameWidth();
    return rows.map((row) => {
      if (row.kind === 'caret' && row.caret !== undefined) {
        const leading = row.content.slice(0, row.caret.offset);
        const carets = row.content.slice(row.caret.offset);
        return truncate(
          `${lead}${style.faint(row.gutter)}${leading}${style(carets, spec.role)}`,
          width,
          glyphs.glyphs.ellipsis,
        );
      }
      return truncate(`${lead}${style.faint(row.gutter)}${row.content}`, width, glyphs.glyphs.ellipsis);
    });
  }

  function trailerLines(input: DiagnosticInput): string[] {
    const lead = ' '.repeat(indent);
    const ledger = `${lead}${style.faint('=')} `;
    const lines: string[] = [];
    if (input.hint !== undefined) lines.push(`${ledger}${style.muted(`hint: ${input.hint}`)}`);
    for (const note of input.notes ?? []) lines.push(`${ledger}${style.muted(`note: ${note}`)}`);
    for (const related of input.related ?? []) {
      const location = formatLocation(related.location);
      const suffix = location === undefined ? '' : ` (${location})`;
      lines.push(`${ledger}${style.muted(`related: ${related.message}${suffix}`)}`);
    }
    return lines;
  }

  function emitJson(input: DiagnosticInput): void {
    const location = input.location;
    const frame =
      location === undefined || input.source === undefined
        ? undefined
        : renderCodeFrame({
            source: input.source,
            line: location.line,
            column: location.column,
            ...(location.endLine === undefined ? {} : { endLine: location.endLine }),
            ...(location.endColumn === undefined ? {} : { endColumn: location.endColumn }),
            ...(location.length === undefined ? {} : { length: location.length }),
            ...(input.contextLines === undefined ? {} : { contextLines: input.contextLines }),
          });
    renderer.emitEvent({
      type: 'diagnostic',
      severity: input.severity,
      ...(input.code === undefined ? {} : { code: input.code }),
      message: input.message,
      ...(location === undefined
        ? {}
        : {
            location: {
              file: location.file,
              line: location.line,
              column: location.column,
              ...(location.endLine === undefined ? {} : { endLine: location.endLine }),
              ...(location.endColumn === undefined ? {} : { endColumn: location.endColumn }),
              ...(location.length === undefined ? {} : { length: location.length }),
            },
          }),
      ...(input.hint === undefined ? {} : { hint: input.hint }),
      ...(input.notes === undefined ? {} : { notes: input.notes }),
      ...(input.related === undefined ? {} : { related: input.related }),
      ...(frame === undefined ? {} : { frame }),
      ...(input.meta === undefined ? {} : { meta: input.meta }),
    });
  }

  return (input: DiagnosticInput): void => {
    const spec = SEVERITIES[input.severity];
    if (json) {
      emitJson(input);
      return;
    }

    const frame = frameLines(input, spec);
    const trailers = trailerLines(input);
    const locationText = formatLocation(input.location);

    // One line, no frame by default: `iso  level  file:line:column  CODE: message`.
    // Trailers always follow; frames stay opt-in through LIBCONSOLE_FRAMES.
    if (server) {
      const code = input.code === undefined ? '' : `${input.code}: `;
      const body = locationText === undefined ? `${code}${input.message}` : `${locationText}  ${code}${input.message}`;
      for (const line of body.split('\n')) renderer.commit(spec.level, line, { stream: 'err' });
      const visibleFrame = framesInServer ? frame : [];
      if (visibleFrame.length > 0 || trailers.length > 0) {
        renderer.block([...visibleFrame, ...trailers], { stream: 'err' });
      }
      return;
    }

    const lines = [...headerLines(input, spec)];
    if (locationText !== undefined) lines.push(`${' '.repeat(indent)}${style.muted(locationText)}`);
    lines.push(...frame, ...trailers);
    renderer.block(lines, { stream: 'err' });
  };
}
