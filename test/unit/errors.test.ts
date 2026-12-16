import { expect, test } from 'rstack/test';

import { NonInteractiveError } from '../../src/core/errors.ts';

test('NonInteractiveError carries its code, prompt and stack', () => {
  const error = new NonInteractiveError('Project name');
  expect(error).toBeInstanceOf(Error);
  expect(error).toBeInstanceOf(NonInteractiveError);
  expect(error.name).toBe('NonInteractiveError');
  expect(error.code).toBe('ERR_NON_INTERACTIVE');
  expect(error.prompt).toBe('Project name');
  expect(error.message).toMatch(/"Project name"/);
  expect(error.message).toMatch(/interactive terminal/);
  expect(error.stack).toContain('errors.test.ts');
});

test('error codes are constant per instance', () => {
  expect(new NonInteractiveError('a')).not.toBe(new NonInteractiveError('a'));
  expect(new NonInteractiveError('a').code).toBe(new NonInteractiveError('b').code);
});
