import { expect, test } from 'rstack/test';

import { box } from '../../src/layout/index.ts';
import { resolveColumns } from '../../src/layout/support.ts';
import { clearRail, setRail } from '../../src/render/rail.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { theme } from '../../src/theme/theme.ts';
import { expectFixture, stripAnsi } from '../helpers/index.ts';

const REPORT = {
  title: 'Build report',
  content: ['Files      14', 'Errors     0', 'Warnings   2'],
  padding: { x: 2, y: 1 },
} as const;

function lines(text: string): string[] {
  return stripAnsi(text).split('\n');
}

test('box reproduces the §2.8 illustration with identical line widths', () => {
  const text = box({ ...REPORT, width: 42 });

  expectFixture(stripAnsi(text), '../fixtures/layout/box.txt');
  expect(new Set(text.split('\n').map(visibleWidth))).toEqual(new Set([42]));
});

test('border: none keeps the padding and the content width of a bordered box', () => {
  const bordered = lines(box({ content: ['one', 'two'], width: 24, padding: { x: 3, y: 1 } }));
  const plain = lines(box({ content: ['one', 'two'], width: 24, padding: { x: 3, y: 1 }, border: 'none' }));

  expect(plain).toEqual(bordered.slice(1, -1).map((line) => line.slice(1, -1).trimEnd()));
  expect(plain).toEqual(['', '   one', '   two', '']);
});

test('the width solver uses the widest line plus padding and both borders', () => {
  expect(lines(box({ content: ['abc'], padding: { x: 2, y: 0 } }))).toEqual(['╭───────╮', '│  abc  │', '╰───────╯']);
});

test('maxWidth caps the box and wraps the content instead of overflowing', () => {
  const text = box({ content: ['alpha beta gamma'], maxWidth: 12 });

  for (const line of text.split('\n')) expect(visibleWidth(line)).toBe(12);
  expect(stripAnsi(text)).toContain('alpha');
  expect(stripAnsi(text)).toContain('gamma');
});

test('a single token wider than the box is truncated with the theme ellipsis', () => {
  const text = box({ content: ['x'.repeat(40)], width: 16 });

  for (const line of text.split('\n')) expect(visibleWidth(line)).toBe(16);
  expect(stripAnsi(text)).toContain('…');
});

test('a titled box keeps at least three rule characters after the title', () => {
  const text = lines(box({ title: 'Deploy', content: 'ok' }));

  expect(text[0]).toBe('╭─ Deploy ───╮');
  expect(text.at(-1)).toBe('╰────────────╯');
});

test('empty content renders one padded row, never a zero-height box', () => {
  const text = lines(box({ content: [], padding: { x: 2, y: 0 } }));

  expect(text).toHaveLength(3);
  expect(text[1]).toBe('│    │');
});

test('padding.y emits blank rows above and below the content', () => {
  const text = lines(box({ content: 'x', padding: { x: 1, y: 2 } }));

  expect(text).toEqual(['╭───╮', '│   │', '│   │', '│ x │', '│   │', '│   │', '╰───╯']);
});

test('align right and center keep the content inside the padding', () => {
  const right = lines(box({ content: 'ab', width: 12, align: 'right', padding: 0 }));
  const center = lines(box({ content: 'ab', width: 12, align: 'center', padding: 0 }));

  expect(right[1]).toBe('│        ab│');
  expect(center[1]).toBe('│    ab    │');
});

test('the border style swaps the whole frame, never a single glyph', () => {
  expect(lines(box({ content: 'ok', border: 'ascii' }))).toEqual(['+------+', '|  ok  |', '+------+']);
  expect(lines(box({ content: 'ok', border: 'double' }))).toEqual(['╔══════╗', '║  ok  ║', '╚══════╝']);
});

test('no box line ends in whitespace', () => {
  for (const line of lines(box({ ...REPORT, width: 42, border: 'none' }))) {
    expect(line).toBe(line.trimEnd());
  }
});

test('a railed box default reserves the rail prefix', () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const text = box({ content: 'x'.repeat(200), rail: true });
    const expected = Math.max(3, resolveColumns() - theme.spacing.rightMargin);
    for (const line of lines(text)) expect(visibleWidth(line)).toBe(expected);
  } finally {
    clearRail();
  }
});

test('rail: false opts out of ambient width reservation', () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const text = lines(box({ content: 'x', width: 20, rail: false }));
    expect(text[0]?.startsWith('╭')).toBe(true);
    expect(Math.max(...text.map(visibleWidth))).toBe(20);
  } finally {
    clearRail();
  }
});

test('rail: true prefixes every line and does not change the box alignment', () => {
  const plain = lines(box({ content: 'ok', width: 12 }));

  setRail({ label: 'Configure', status: 'running' });
  try {
    // The renderer owns the ambient rail; a builder only prefixes on an explicit `rail: true`.
    expect(lines(box({ content: 'ok', width: 12 }))).toEqual(plain);
    expect(lines(box({ content: 'ok', width: 12, rail: true }))).toEqual(plain.map((line) => `│ ${line}`));
  } finally {
    clearRail();
  }
});
