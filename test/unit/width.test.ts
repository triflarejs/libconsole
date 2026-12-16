import { expect, test } from 'rstack/test';

import { stripAnsi } from '../../src/render/ansi.ts';
import { codePointWidth, splitClusters, visibleWidth } from '../../src/render/width.ts';

test('CJK ideographs occupy two columns each', () => {
  expect(visibleWidth('日本語')).toBe(6);
});

test('SGR sequences occupy no columns', () => {
  expect(visibleWidth('\x1b[31mred\x1b[0m')).toBe(3);
  expect(stripAnsi('\x1b[31mred\x1b[0m')).toBe('red');
});

test('precomposed and decomposed accents both occupy one column', () => {
  expect(visibleWidth('\u00e9')).toBe(1); // é, NFC
  expect(visibleWidth('e\u0301')).toBe(1); // e + combining acute, NFD
});

test('emoji occupy two columns', () => {
  expect(visibleWidth('👋')).toBe(2);
  expect(visibleWidth('👋👋')).toBe(4);
});

test('zero-width characters occupy no columns', () => {
  expect(visibleWidth('\u200b')).toBe(0); // ZWSP
  expect(visibleWidth('\ufeff')).toBe(0); // BOM
  expect(visibleWidth('a\u200db')).toBe(2); // a text ZWJ still separates two bases
});

test('emoji ZWJ sequences are one two-column cluster', () => {
  expect(visibleWidth('👩\u200d👩\u200d👧\u200d👦')).toBe(2);
  expect(splitClusters('👩\u200d👩').length).toBe(1);
});

test('variation selectors and keycaps promote their base to two columns', () => {
  expect(visibleWidth('☀\ufe0f')).toBe(2);
  expect(visibleWidth('1\ufe0f\u20e3')).toBe(2);
});

test('tabs advance to the next eight-column stop', () => {
  expect(visibleWidth('\t')).toBe(8);
  expect(visibleWidth('a\tb')).toBe(10);
  expect(visibleWidth('\n')).toBe(0);
});

test('mixed content sums per cluster', () => {
  expect(visibleWidth('a日👋')).toBe(5);
  expect(visibleWidth('')).toBe(0);
});

test('cursor sequences are not measured', () => {
  expect(visibleWidth('\x1b[2Aok\x1b[0J')).toBe(2);
});

test('clusters keep escapes attached to the character that follows them', () => {
  const clusters = splitClusters('\x1b[31mab\x1b[0m');
  expect(clusters.map((cluster) => cluster.visible)).toEqual(['a', 'b']);
  expect(clusters[0]?.raw).toBe('\x1b[31ma');
  expect(clusters[1]?.raw).toBe('b\x1b[0m');
});

test('code point width is exposed for glyph validation', () => {
  expect(codePointWidth(0x2713)).toBe(1); // ✓ stays narrow by design
  expect(codePointWidth(0x65e5)).toBe(2); // 日
});
