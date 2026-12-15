import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'rstack/test';

const CHILD = fileURLToPath(new URL('../fixtures/sigint-child.ts', import.meta.url));

test('SIGINT clears the live block, restores the cursor and exits 130', async () => {
  const child = spawn(process.execPath, [CHILD], { stdio: ['ignore', 'pipe', 'pipe'] });

  let output = '';
  let ready: () => void = () => {};
  const readySeen = new Promise<void>((resolve) => {
    ready = resolve;
  });

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    output += chunk;
    if (output.includes('READY')) ready();
  });

  const timeout = setTimeout(() => ready(), 5000);
  await readySeen;
  clearTimeout(timeout);
  expect(output).toContain('READY');

  child.kill('SIGINT');
  const code = await new Promise<number | null>((resolve) => {
    child.on('close', (exitCode) => resolve(exitCode));
  });

  expect(code).toBe(130);
  expect(output).toContain('\x1b[?25h');
  expect(output).toContain('\x1b[2A');
  expect(output).toContain('\x1b[0J');
});
