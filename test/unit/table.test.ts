import { expect, test } from 'rstack/test';

import { table } from '../../src/layout/index.ts';
import { resolveColumns } from '../../src/layout/support.ts';
import { clearRail, setRail } from '../../src/render/rail.ts';
import { theme } from '../../src/theme/theme.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { stripAnsi } from '../helpers/index.ts';

// A type alias, not an interface: `TableOptions` needs `Record<string, unknown>` rows,
// and only aliases get an implicit index signature.
type Package = {
  readonly name: string;
  readonly size: number;
  readonly status: string;
};

const PACKAGES: readonly Package[] = [
  { name: 'transitive-dependency-one', size: 4210, status: 'ok' },
  { name: 'transitive-dependency-two', size: 18700, status: 'ok' },
  { name: 'transitive-dependency-three', size: 31200, status: 'deprecated' },
];

const COLUMNS = [
  { key: 'name', header: 'Package' },
  { key: 'size', header: 'Size' },
  { key: 'status', header: 'Status' },
] as const;

function lines(text: string): string[] {
  return stripAnsi(text).split('\n');
}

test('three columns fit exactly into 40 columns and no line exceeds them', () => {
  const text = lines(table({ columns: COLUMNS, rows: PACKAGES, width: 40 }));

  // The header rule spans the rendered width, not the terminal width.
  expect(text[1]).toHaveLength(40);
  for (const line of text) expect(visibleWidth(line)).toBeLessThanOrEqual(40);
  expect(text).toHaveLength(5);
});

test('numeric columns are right-aligned by default', () => {
  const text = lines(table({ columns: [{ key: 'n', header: 'N', width: 5 }], rows: [{ n: 1 }, { n: 200 }] }));

  expect(text).toEqual(['    N', '─────', '    1', '  200']);
});

test('an explicit align wins over numeric detection', () => {
  const text = lines(
    table({ columns: [{ key: 'n', header: 'N', width: 5, align: 'left' }], rows: [{ n: 7 }], rule: false }),
  );

  expect(text).toEqual(['N', '7']);
});

test('minWidth is honoured even when no cell is that wide', () => {
  const text = lines(
    table({
      columns: [{ key: 'a', minWidth: 8 }, { key: 'b' }],
      rows: [{ a: 'x', b: 'y' }],
      header: false,
      rule: false,
    }),
  );

  expect(text[0]).toBe('x         y');
  expect(text[0]?.indexOf('y')).toBe(10);
});

test('maxWidth truncates with the theme ellipsis', () => {
  const text = lines(
    table({ columns: [{ key: 'v', header: 'V', maxWidth: 8 }], rows: [{ v: 'a very long value' }], rule: false }),
  );

  expect(text).toEqual(['V', 'a very …']);
  for (const line of text) expect(visibleWidth(line)).toBeLessThanOrEqual(8);
});

test('the header rule spans the rendered width and only exists under a header', () => {
  const columns = [
    { key: 'a', header: 'A' },
    { key: 'b', header: 'B' },
  ] as const;
  const ruled = lines(table({ columns, rows: [{ a: 'x', b: 'y' }] }));

  expect(ruled[1]).toBe('────────');
  expect(lines(table({ columns, rows: [{ a: 'x', b: 'y' }], rule: false }))).toEqual(['A    B', 'x    y']);
  expect(lines(table({ columns, rows: [{ a: 'x', b: 'y' }], header: false }))).toEqual(['x    y']);
});

test('an empty table renders one row instead of none', () => {
  const text = lines(
    table({
      columns: [
        { key: 'a', header: 'A' },
        { key: 'b', header: 'B' },
      ],
      rows: [],
    }),
  );

  expect(text.at(-1)).toBe('—');
});

test('format replaces the cell text but not the column width math', () => {
  const text = lines(
    table({
      columns: [{ key: 'ok', header: 'Status', format: (value) => (value === true ? 'ok' : 'fail') }],
      rows: [{ ok: true }, { ok: false }],
    }),
  );

  expect(text).toEqual(['Status', '──────', 'ok', 'fail']);
});

test('a numeric formatter result is stringified instead of crashing layout', () => {
  const text = lines(
    table({
      // Simulates a JavaScript caller whose formatter returns a number.
      columns: [{ key: 'value', header: 'Value', format: () => 42 as unknown as string }],
      rows: [{ value: 1 }],
      rule: false,
    }),
  );

  expect(text).toEqual(['Value', '   42']);
});

test('tabs in headers, cells and the empty message expand before measurement', () => {
  const text = table({
    columns: [{ key: 'a', header: 'A\tB' }],
    rows: [{ a: 'x\ty' }],
  });
  const empty = table({ columns: [{ key: 'a', header: 'A' }], rows: [], empty: '\t—' });

  expect(text).not.toContain('\t');
  expect(empty).not.toContain('\t');
  for (const line of lines(text)) expect(visibleWidth(line)).toBe('A        B'.length);
});

test('wrap expands the row to the tallest cell and pads the others', () => {
  const text = lines(
    table({
      columns: [
        { key: 'a', header: 'A' },
        { key: 'b', header: 'B', wrap: true, width: 10 },
      ],
      rows: [{ a: 'one', b: 'alpha beta gamma' }],
      rule: false,
    }),
  );

  expect(text).toEqual(['A    B', 'one  alpha beta', '     gamma']);
});

test('a fixed column never shrinks; the composed line is truncated instead', () => {
  const text = lines(table({ columns: [{ key: 'a', width: 10, header: 'A' }], rows: [{ a: 'abcdefghij' }], width: 6 }));

  expect(text).toHaveLength(3);
  for (const line of text) expect(visibleWidth(line)).toBeLessThanOrEqual(6);
});

test('no table line ends in whitespace', () => {
  for (const line of lines(table({ columns: COLUMNS, rows: PACKAGES, width: 40 }))) {
    expect(line).toBe(line.trimEnd());
  }
});

test('a railed table default reserves the rail prefix', () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const text = table({
      columns: [{ key: 'value', header: 'Value' }],
      rows: [{ value: 'x'.repeat(200) }],
      rail: true,
    });
    const expected = Math.max(1, resolveColumns() - theme.spacing.rightMargin);
    const lines = text.split('\n');
    for (const line of lines) expect(visibleWidth(line) <= expected).toBe(true);
    expect(Math.max(...lines.map(visibleWidth))).toBe(expected);
  } finally {
    clearRail();
  }
});

test('rail: false opts out of ambient width reservation', () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const text = table({
      columns: [
        { key: 'a', header: 'Alpha' },
        { key: 'b', header: 'Beta' },
      ],
      rows: [{ a: 'alpha beta gamma', b: 'delta epsilon zeta' }],
      width: 20,
      rail: false,
    });
    const painted = text.split('\n');
    expect(painted.every((line) => !line.startsWith('│ '))).toBe(true);
    expect(Math.max(...painted.map(visibleWidth))).toBe(20);
  } finally {
    clearRail();
  }
});

test('rail: true prefixes every line without changing the columns', () => {
  const plain = lines(table({ columns: COLUMNS, rows: PACKAGES, width: 40 }));

  setRail({ label: 'Configure', status: 'running' });
  try {
    expect(lines(table({ columns: COLUMNS, rows: PACKAGES, width: 40, rail: true }))).toEqual(
      plain.map((line) => `│ ${line}`),
    );
    expect(lines(table({ columns: COLUMNS, rows: PACKAGES, width: 40, rail: false }))).toEqual(plain);
  } finally {
    clearRail();
  }
});
