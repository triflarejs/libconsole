import type { SemanticRole } from '../core/types.ts';
import { truncate } from '../render/truncate.ts';
import { visibleWidth } from '../render/width.ts';
import { createStyle } from '../theme/style.ts';
import type { StyleApi } from '../theme/style.ts';
import { SPACING } from '../theme/theme.ts';
import type { SpacingScale } from '../theme/theme.ts';

import type { ArgSpecMap, Command, FlagSpec } from './command.ts';

export interface HelpRender {
  // The reporter's depth-aware painter.
  readonly style: StyleApi;
  readonly spacing: SpacingScale;
}

export interface HelpContext {
  readonly name: string;
  // The package header on root help (`@scope/name 1.0.0`), distinct from the binary name.
  readonly packageName: string;
  readonly version: string;
  readonly description: string | undefined;
  readonly footer: string | undefined;
  readonly columns: number;
  // Omit to build plain text with the default spacing (library callers).
  readonly render?: HelpRender;
}

interface Segment {
  readonly text: string;
  readonly role?: SemanticRole;
}

interface HelpRow {
  readonly left: readonly Segment[];
  readonly description: readonly Segment[];
}

interface Word {
  readonly text: string;
  readonly role?: SemanticRole;
  // Whether a space separated this word from the previous one in the source.
  readonly spaced: boolean;
}

const COLUMN_GAP = 2;
const MAX_LEFT_WIDTH = 32;
const MIN_DESCRIPTION_WIDTH = 20;

// Help is plain unless a reporter supplies a painter, so the exported builders stay usable
// without a TTY, a theme or a color depth.
const PLAIN_RENDER: HelpRender = Object.freeze({
  style: createStyle({ depth: 'none' }),
  spacing: SPACING,
});

const GLOBALS: readonly (readonly [string, string | undefined, string])[] = Object.freeze([
  ['help', 'h', 'Show help'],
  ['version', 'v', 'Show version'],
  ['json', undefined, 'Emit NDJSON events'],
  ['quiet', undefined, 'Suppress non-essential output'],
  ['no-color', undefined, 'Disable color'],
  ['verbose', undefined, 'Include debug output'],
]);

function painterFor(context: HelpContext): HelpRender {
  return context.render ?? PLAIN_RENDER;
}

function paint(render: HelpRender, segments: readonly Segment[]): string {
  let text = '';
  for (const segment of segments) {
    text += segment.role === undefined ? segment.text : render.style(segment.text, segment.role);
  }
  return text;
}

function plainWidth(segments: readonly Segment[]): number {
  let width = 0;
  for (const segment of segments) width += visibleWidth(segment.text);
  return width;
}

function plainText(segments: readonly Segment[]): string {
  return segments.map((segment) => segment.text).join('');
}

// Words keep their role and whether a space preceded them, so a wrapped description stays
// styled and keeps boundaries like `target:` or `(default:` glued together.
function wordsOf(segments: readonly Segment[]): Word[] {
  const words: Word[] = [];
  let spaced = false;
  for (const segment of segments) {
    for (const [index, chunk] of segment.text.split(' ').entries()) {
      if (index > 0) spaced = true;
      if (chunk === '') continue;
      words.push({ text: chunk, spaced, ...(segment.role === undefined ? {} : { role: segment.role }) });
      spaced = false;
    }
  }
  return words;
}

function mergeWords(words: readonly Word[]): Segment[] {
  const segments: Segment[] = [];
  for (const [index, word] of words.entries()) {
    const last = segments[segments.length - 1];
    const separator = index === 0 ? '' : word.spaced ? ' ' : '';
    if (last !== undefined && last.role === word.role) {
      segments[segments.length - 1] = {
        text: `${last.text}${separator}${word.text}`,
        ...(last.role === undefined ? {} : { role: last.role }),
      };
    } else {
      segments.push({
        text: `${separator}${word.text}`,
        ...(word.role === undefined ? {} : { role: word.role }),
      });
    }
  }
  return segments;
}

// Chunks glue words that must not be split: `target:` keeps its colon, and a parenthetical
// like `(default: 3)` moves to the next line as a whole instead of losing its closing bracket.
function chunksOf(words: readonly Word[]): Word[][] {
  const chunks: Word[][] = [];
  let insideParenthetical = false;

  for (const word of words) {
    const current = chunks[chunks.length - 1];
    if (current !== undefined && (!word.spaced || insideParenthetical)) current.push(word);
    else chunks.push([word]);

    if (word.text.startsWith('(') && !word.text.endsWith(')')) insideParenthetical = true;
    else if (word.text.endsWith(')')) insideParenthetical = false;
  }

  return chunks;
}

function chunkWidth(chunk: readonly Word[]): number {
  let width = 0;
  for (const [index, word] of chunk.entries()) {
    width += visibleWidth(word.text);
    if (index > 0 && word.spaced) width += 1;
  }
  return width;
}

// A chunk wider than the line cannot stay whole; fall back to its glued groups so it can break
// at spaces without ever splitting `src/index.ts)`.
function splitChunk(chunk: readonly Word[]): Word[][] {
  const groups: Word[][] = [];
  for (const word of chunk) {
    const current = groups[groups.length - 1];
    if (current !== undefined && !word.spaced) current.push(word);
    else groups.push([word]);
  }
  return groups;
}

function wrapSegments(segments: readonly Segment[], width: number): Segment[][] {
  const limit = Math.max(1, Math.trunc(width));
  const chunks = chunksOf(wordsOf(segments));
  if (chunks.length === 0) return [[]];

  const lines: Word[][] = [];
  let line: Word[] = [];
  let used = 0;
  for (const chunk of chunks) {
    const parts = chunkWidth(chunk) > limit ? splitChunk(chunk) : [chunk];
    for (const part of parts) {
      const width_ = chunkWidth(part);
      if (line.length > 0 && used + 1 + width_ > limit) {
        lines.push(line);
        line = [];
        used = 0;
      }
      used += (line.length === 0 ? 0 : 1) + width_;
      line.push(...part);
    }
  }
  lines.push(line);
  return lines.map((wrapped) => mergeWords(wrapped));
}

function wrapProse(segments: readonly Segment[], width: number, render: HelpRender): string[] {
  return wrapSegments(segments, width).map((line) => paint(render, line));
}

function availableWidth(context: HelpContext, spacing: SpacingScale): number {
  const terminal = Math.max(1, Math.trunc(context.columns) - spacing.rightMargin);
  return Math.max(1, Math.min(terminal, Math.max(1, Math.trunc(spacing.maxLineWidth))));
}

function hasOptions(command: Command): boolean {
  return Object.keys(command.args).length > 0 || Object.values(command.flags).some((spec) => spec.hidden !== true);
}

function commandSummary(command: Command): Segment[] {
  const segments: Segment[] = [{ text: command.name, role: 'code' }];
  for (const [name, spec] of Object.entries(command.args)) {
    const required = spec.required ?? spec.default === undefined;
    // The root command list shows required positionals only; the usage line shows all of them.
    if (!required) continue;
    const inner = `<${name}>`;
    segments.push({ text: ` ${spec.variadic === true ? `${inner}...` : inner}`, role: 'muted' });
  }
  if (hasOptions(command)) segments.push({ text: ' [options]', role: 'muted' });
  return segments;
}

function commandRow(command: Command): HelpRow {
  return {
    left: commandSummary(command),
    description: [{ text: command.description ?? '', role: 'text' }],
  };
}

function commandLeft(command: Command): string {
  const parts: string[] = [command.name];
  for (const [name, spec] of Object.entries(command.args)) {
    const required = spec.required ?? spec.default === undefined;
    const inner = required ? `<${name}>` : `[${name}]`;
    parts.push(spec.variadic === true ? `${inner}...` : inner);
  }
  if (hasOptions(command)) parts.push('[options]');
  return parts.join(' ');
}

function usagePlain(context: HelpContext, command: Command | undefined): string {
  if (command === undefined) return `${context.name} <command> [options]`;
  return command.usage ?? `${context.name} ${commandLeft(command)}`;
}

function usageSegments(context: HelpContext, usage: string): Segment[] {
  const segments: Segment[] = [];
  let rest = usage;
  if (usage === context.name || usage.startsWith(`${context.name} `)) {
    segments.push({ text: context.name, role: 'accent' });
    rest = usage.slice(context.name.length);
  }

  const tokens = rest
    .trim()
    .split(/\s+/u)
    .filter((token) => token !== '');
  for (const token of tokens) {
    // Optional groups read as meta; required placeholders and literals are code.
    const lead = segments.length === 0 ? '' : ' ';
    segments.push({ text: `${lead}${token}`, role: token.startsWith('[') ? 'muted' : 'code' });
  }
  if (segments.length === 0) segments.push({ text: usage, role: 'code' });
  return segments;
}

function flagLeft(name: string, spec: FlagSpec): Segment[] {
  const short = spec.alias === undefined ? '    ' : `-${spec.alias}, `;
  const segments: Segment[] = [
    { text: short, role: 'muted' },
    { text: `--${name}`, role: 'code' },
  ];
  if (spec.type === 'string' || spec.type === 'number') segments.push({ text: ` ${spec.type}`, role: 'muted' });
  if (spec.required === true) segments.push({ text: ' (required)', role: 'muted' });
  return segments;
}

function appendDefault(segments: Segment[], value: string): void {
  const lead = segments.length === 0 ? '' : ' ';
  segments.push(
    { text: `${lead}(default: `, role: 'muted' },
    { text: value, role: 'code' },
    { text: ')', role: 'muted' },
  );
}

function appendParenthetical(segments: Segment[], text: string): void {
  segments.push({ text: segments.length === 0 ? `(${text})` : ` (${text})`, role: 'muted' });
}

function flagDescription(spec: FlagSpec): Segment[] {
  const segments: Segment[] = [];
  if (spec.description !== undefined && spec.description !== '') {
    segments.push({ text: spec.description, role: 'text' });
  }

  if (spec.type === 'string' && spec.choices !== undefined) {
    const choices = spec.choices.join(' | ');
    if (segments.length > 0) segments.push({ text: ': ', role: 'muted' });
    segments.push({ text: choices, role: 'code' });
  }

  if (spec.type === 'boolean' && spec.negatable === true) {
    if (segments.length === 0) segments.push({ text: 'Negatable', role: 'muted' });
    else appendParenthetical(segments, 'negatable');
  }

  if (spec.default !== undefined) appendDefault(segments, String(spec.default));

  if (spec.multiple === true && !plainText(segments).includes('repeatable')) {
    appendParenthetical(segments, 'repeatable');
  }

  return segments;
}

function argumentDescription(spec: ArgSpecMap[string]): Segment[] {
  const segments: Segment[] = [];
  if (spec.description !== undefined && spec.description !== '') {
    segments.push({ text: spec.description, role: 'text' });
  }
  if (spec.default !== undefined) appendDefault(segments, String(spec.default));
  return segments;
}

function optionRows(flags: readonly (readonly [string, FlagSpec])[], includeHelp: boolean): HelpRow[] {
  const withShort = flags.filter(([, spec]) => spec.alias !== undefined);
  const withoutShort = flags.filter(([, spec]) => spec.alias === undefined);
  const rows = [...withShort, ...withoutShort]
    .filter(([, spec]) => spec.hidden !== true)
    .map(([name, spec]) => ({ left: flagLeft(name, spec), description: flagDescription(spec) }));

  if (includeHelp) {
    rows.push({
      left: [
        { text: '-h, ', role: 'muted' },
        { text: '--help', role: 'code' },
      ],
      description: [{ text: 'Show help', role: 'text' }],
    });
  }
  return rows;
}

function globalRows(): HelpRow[] {
  return GLOBALS.map(([name, alias, description]) => {
    const spec: FlagSpec = { type: 'boolean', ...(alias === undefined ? {} : { alias }) };
    return { left: flagLeft(name, spec), description: [{ text: description, role: 'text' }] };
  });
}

function twoColumn(rows: readonly HelpRow[], render: HelpRender, available: number): string[] {
  if (rows.length === 0) return [];

  const { spacing } = render;
  const indent = ' '.repeat(spacing.unit);
  const leftWidth = Math.min(MAX_LEFT_WIDTH, Math.max(...rows.map((row) => plainWidth(row.left))));
  const column = spacing.unit + leftWidth + COLUMN_GAP;
  const descriptionWidth = available - column;

  if (descriptionWidth < MIN_DESCRIPTION_WIDTH) {
    const stackedColumn = spacing.unit * 2;
    const stackedWidth = Math.max(1, available - stackedColumn);
    const lines: string[] = [];
    for (const row of rows) {
      // A command's left column can be wider than the terminal on a very narrow screen;
      // wrap it instead of letting the line overflow.
      for (const left of wrapSegments(row.left, stackedWidth)) {
        lines.push(truncate(`${indent}${paint(render, left)}`, available));
      }
      for (const line of wrapSegments(row.description, stackedWidth)) {
        if (line.length === 0) continue;
        lines.push(`${' '.repeat(stackedColumn)}${paint(render, line)}`);
      }
    }
    return lines;
  }

  const lines: string[] = [];
  for (const row of rows) {
    const left = `${indent}${paint(render, row.left)}`;
    const wrapped = wrapSegments(row.description, descriptionWidth);
    const first = wrapped[0] ?? [];
    if (first.length === 0) {
      lines.push(left);
      continue;
    }
    const pad = Math.max(COLUMN_GAP, leftWidth - plainWidth(row.left) + COLUMN_GAP);
    lines.push(`${left}${' '.repeat(pad)}${paint(render, first)}`.trimEnd());
    for (const continuation of wrapped.slice(1)) {
      if (continuation.length === 0) continue;
      lines.push(`${' '.repeat(column)}${paint(render, continuation)}`.trimEnd());
    }
  }
  return lines;
}

function section(render: HelpRender, label: string): string {
  return render.style(label, 'accent');
}

function usageLines(
  context: HelpContext,
  command: Command | undefined,
  render: HelpRender,
  available: number,
): string[] {
  const indent = ' '.repeat(render.spacing.unit);
  const width = Math.max(1, available - render.spacing.unit);
  return wrapSegments(usageSegments(context, usagePlain(context, command)), width).map(
    (line) => `${indent}${paint(render, line)}`,
  );
}

export function rootHelp(context: HelpContext, commands: readonly Command[]): string[] {
  const render = painterFor(context);
  const available = availableWidth(context, render.spacing);
  const visible = commands.filter((command) => !command.hidden);

  const header = `${render.style(context.packageName, 'accent')} ${render.style(context.version, 'muted')}`;
  const headerLines =
    visibleWidth(header) <= available
      ? [header]
      : [render.style(context.packageName, 'accent'), render.style(context.version, 'muted')];
  const lines: string[] = headerLines.map((line) => truncate(line, available));
  if (context.description !== undefined && context.description !== '') {
    lines.push(...wrapProse([{ text: context.description, role: 'text' }], available, render));
  }

  lines.push('', section(render, 'Usage'), ...usageLines(context, undefined, render, available));

  if (visible.length > 0) {
    lines.push('', section(render, 'Commands'), ...twoColumn(visible.map(commandRow), render, available));
  }

  lines.push('', section(render, 'Options'), ...twoColumn(globalRows(), render, available));

  const footer = context.footer ?? `Run "${context.name} <command> --help" for command details.`;
  lines.push('', ...wrapProse([{ text: footer, role: 'faint' }], available, render));
  return lines;
}

export function commandHelp(context: HelpContext, command: Command): string[] {
  const render = painterFor(context);
  const available = availableWidth(context, render.spacing);
  const indent = ' '.repeat(render.spacing.unit);

  const lines: string[] = [section(render, 'Usage'), ...usageLines(context, command, render, available)];

  if (command.description !== undefined && command.description !== '') {
    const description = command.description.endsWith('.') ? command.description : `${command.description}.`;
    lines.push('', ...wrapProse([{ text: description, role: 'text' }], available, render));
  }

  const args = Object.entries(command.args).filter(([, spec]) => spec.description !== undefined);
  if (args.length > 0) {
    const rows: HelpRow[] = args.map(([name, spec]) => ({
      left: [{ text: name, role: 'code' }],
      description: argumentDescription(spec),
    }));
    lines.push('', section(render, 'Arguments'), ...twoColumn(rows, render, available));
  }

  const rows = optionRows(Object.entries(command.flags), true);
  if (rows.length > 0) lines.push('', section(render, 'Options'), ...twoColumn(rows, render, available));

  if (command.examples.length > 0) {
    const width = Math.max(1, available - render.spacing.unit);
    lines.push('', section(render, 'Examples'));
    for (const example of command.examples) {
      for (const line of wrapSegments([{ text: example, role: 'code' }], width)) {
        lines.push(truncate(`${indent}${paint(render, line)}`, available));
      }
    }
  }

  return lines;
}

export function formatHelp(lines: readonly string[]): string {
  return `${lines.join('\n')}\n`;
}
