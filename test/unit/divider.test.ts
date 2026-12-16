import { expect, test } from 'rstack/test';

import { divider } from '../../src/layout/index.ts';
import { resolveColumns } from '../../src/layout/support.ts';
import { clearRail, setRail } from '../../src/render/rail.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { theme } from '../../src/theme/theme.ts';
import { stripAnsi } from '../helpers/index.ts';

test('a labelled divider is exactly the requested width from 10 to 120 columns', () => {
  for (let width = 10; width <= 120; width += 1) {
    expect(visibleWidth(divider({ width, label: 'DEPLOY' }))).toBe(width);
  }
});

test('a plain divider is exactly the requested width from 10 to 120 columns', () => {
  for (let width = 10; width <= 120; width += 1) {
    expect(visibleWidth(divider({ width }))).toBe(width);
  }
});

test('the label is padded by two spaces and centred by the §2.8 rule', () => {
  expect(stripAnsi(divider({ width: 40, label: 'DEPLOY' }))).toBe('───────────────  DEPLOY  ───────────────');
});

test('the left half takes the extra character when the remainder is odd', () => {
  expect(stripAnsi(divider({ width: 41, label: 'DEPLOY' }))).toBe('────────────────  DEPLOY  ───────────────');
});

test('the default width spans the usable terminal width', () => {
  const expected = Math.max(1, resolveColumns() - theme.spacing.rightMargin);
  expect(visibleWidth(divider())).toBe(expected);
});

test('a default railed divider still fits the usable width', () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const expected = Math.max(1, resolveColumns() - theme.spacing.rightMargin);
    expect(visibleWidth(divider({ rail: true }))).toBe(expected);
  } finally {
    clearRail();
  }
});

test('rail: false opts out of ambient width reservation', () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const expected = Math.max(1, resolveColumns() - theme.spacing.rightMargin);
    const line = stripAnsi(divider({ rail: false }));
    expect(visibleWidth(line)).toBe(expected);
    expect(line.startsWith('│ ')).toBe(false);
  } finally {
    clearRail();
  }
});

test('char replaces the rule glyph and a plain divider is one uninterrupted rule', () => {
  expect(stripAnsi(divider({ width: 10, char: '=', label: 'X' }))).toBe('===  X  ==');
  expect(stripAnsi(divider({ width: 12 }))).toBe('────────────');
});

test('a label too wide for the rule is truncated, keeping rule on both sides', () => {
  const line = stripAnsi(divider({ width: 12, label: 'A VERY LONG LABEL' }));

  expect(visibleWidth(line)).toBe(12);
  expect(line).toContain('…');
  expect(line.startsWith('─')).toBe(true);
  expect(line.endsWith('─')).toBe(true);
});

test('a rule glyph wider than one column is rejected', () => {
  expect(() => divider({ width: 10, char: '--' })).toThrow(TypeError);
});

test('rail: true prefixes the divider and leaves its inner width untouched', () => {
  const plain = stripAnsi(divider({ width: 20, label: 'X' }));

  setRail({ label: 'Configure', status: 'running' });
  try {
    expect(stripAnsi(divider({ width: 20, label: 'X', rail: true }))).toBe(`│ ${plain}`);
    expect(stripAnsi(divider({ width: 20, label: 'X', rail: false }))).toBe(plain);
  } finally {
    clearRail();
  }
});
