import { expect, test } from 'rstack/test';

import { sgr } from '../../src/render/ansi.ts';

test('sgr joins integer codes with semicolons', () => {
  expect(sgr(1, 38, [5, 203])).toBe('\x1b[1;38;5;203m');
  expect(sgr()).toBe('');
});

test('sgr rejects codes that are not non-negative integers', () => {
  expect(() => sgr(Number.NaN)).toThrow(RangeError);
  expect(() => sgr(1.5)).toThrow(RangeError);
  expect(() => sgr(-1)).toThrow(RangeError);
  expect(() => sgr([38, Number.POSITIVE_INFINITY])).toThrow(RangeError);
});
