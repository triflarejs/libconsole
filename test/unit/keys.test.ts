import { expect, test } from 'rstack/test';

import { KeypressDecoder } from '../../src/prompt/index.ts';
import type { KeyEvent } from '../../src/prompt/index.ts';

function decode(...chunks: string[]): KeyEvent[] {
  const decoder = new KeypressDecoder();
  const events: KeyEvent[] = [];
  for (const chunk of chunks) events.push(...decoder.push(chunk));
  return events;
}

test('single-byte keys map to their events', () => {
  expect(decode('\r')).toEqual([{ name: 'enter' }]);
  expect(decode('\n')).toEqual([{ name: 'enter' }]);
  expect(decode('\x7f')).toEqual([{ name: 'backspace' }]);
  expect(decode('\t')).toEqual([{ name: 'tab' }]);
  expect(decode('\x03')).toEqual([{ name: 'ctrl-c' }]);
  expect(decode('\x01')).toEqual([{ name: 'ctrl-a' }]);
  expect(decode('\x05')).toEqual([{ name: 'ctrl-e' }]);
  expect(decode('\x15')).toEqual([{ name: 'ctrl-u' }]);
});

test('arrow and function keys map through their escape sequences', () => {
  expect(decode('\x1b[A')).toEqual([{ name: 'up' }]);
  expect(decode('\x1b[B')).toEqual([{ name: 'down' }]);
  expect(decode('\x1b[C')).toEqual([{ name: 'right' }]);
  expect(decode('\x1b[D')).toEqual([{ name: 'left' }]);
  expect(decode('\x1b[3~')).toEqual([{ name: 'delete' }]);
  expect(decode('\x1b[H')).toEqual([{ name: 'home' }]);
  expect(decode('\x1b[F')).toEqual([{ name: 'end' }]);
});

test('UTF-8 input decodes one key event per code point', () => {
  expect(decode('é')).toEqual([{ name: 'text', text: 'é' }]);
  expect(decode('日')).toEqual([{ name: 'text', text: '日' }]);
  expect(decode('👋')).toEqual([{ name: 'text', text: '👋' }]);
});

test('a split escape sequence waits for the rest of the chunk', () => {
  const decoder = new KeypressDecoder();

  expect(decoder.push('\x1b')).toEqual([]);
  expect(decoder.pending).toBe('\x1b');
  expect(decoder.push('[A')).toEqual([{ name: 'up' }]);
  expect(decoder.pending).toBe('');
});

test('a split surrogate pair reassembles the emoji', () => {
  const decoder = new KeypressDecoder();

  expect(decoder.push('\ud83d')).toEqual([]);
  expect(decoder.push('\udc4b')).toEqual([{ name: 'text', text: '👋' }]);
});

test('a lone escape resolves on flush', () => {
  const decoder = new KeypressDecoder();

  expect(decoder.push('\x1b')).toEqual([]);
  expect(decoder.flush()).toEqual([{ name: 'escape' }]);
});

test('mixed text and keys keep their order', () => {
  expect(decode('ab\x1b[D\x7f\r')).toEqual([
    { name: 'text', text: 'a' },
    { name: 'text', text: 'b' },
    { name: 'left' },
    { name: 'backspace' },
    { name: 'enter' },
  ]);
});
