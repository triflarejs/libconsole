import { expect, test } from 'rstack/test';

import { createLiveBlock } from '../../src/render/live-block.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { createFakeTty } from '../helpers/index.ts';

test('every row is clamped to columns - 1 before painting', () => {
  const tty = createFakeTty({ columns: 10 });
  const block = createLiveBlock({ stream: tty, columns: 10 });

  block.setRows(['a'.repeat(40)]);
  block.paint();

  const line = tty.text();
  expect(visibleWidth(line)).toBe(9);
  expect(line.endsWith('…')).toBe(true);
});

test('append mode prints each new row once, never cursor arithmetic', () => {
  const tty = createFakeTty({ isTTY: false });
  const block = createLiveBlock({ stream: tty, animate: false });

  block.setRows(['one', 'two']);
  block.paint();
  expect(tty.text()).toBe('one\ntwo\n');

  block.setRows(['one', 'two', 'three']);
  block.paint();
  expect(tty.text()).toBe('one\ntwo\nthree\n');

  block.setRows(['one']);
  block.paint();
  expect(tty.text()).toBe('one\ntwo\nthree\n');
});

test('clear erases a multi-row block and leaves nothing to erase', () => {
  const tty = createFakeTty({ columns: 80 });
  const block = createLiveBlock({ stream: tty, columns: 80 });

  block.setRows(['a', 'b', 'c']);
  block.paint();
  expect(block.painted).toBe(3);

  tty.clear();
  block.clear();
  expect(tty.writes).toEqual(['\x1b[2A', '\r\x1b[0J']);
  expect(block.painted).toBe(0);

  tty.clear();
  block.clear();
  expect(tty.writes).toEqual([]);
});

test('a single row needs no cursor move when cleared', () => {
  const tty = createFakeTty({ columns: 80 });
  const block = createLiveBlock({ stream: tty, columns: 80 });

  block.setRows(['only']);
  block.paint();
  tty.clear();
  block.clear();

  expect(tty.writes).toEqual(['\r\x1b[0J']);
});
