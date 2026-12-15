import { expect, test } from 'rstack/test';

import { configure, getMode, getReporter, isInteractive, resetConfiguration } from '../../src/configure.ts';
import { NonInteractiveError } from '../../src/core/errors.ts';
import { createReporter } from '../../src/create-reporter.ts';
import { diagnostic } from '../../src/diagnostics/diagnostic.ts';
import { log } from '../../src/log/logger.ts';
import { summary } from '../../src/log/summary.ts';
import { loader, spinner } from '../../src/progress/index.ts';
import { clearRail, setRail } from '../../src/render/rail.ts';
import { prompt } from '../../src/prompt/index.ts';
import { wizard } from '../../src/wizard/index.ts';
import { createFakeTty } from '../helpers/index.ts';

function streams(isTTY = false) {
  return {
    out: createFakeTty({ columns: 60, isTTY }),
    err: createFakeTty({ columns: 60, isTTY }),
  };
}

test('a compact reporter writes log lines to stdout', () => {
  const { out, err } = streams();
  const reporter = createReporter({
    mode: 'compact',
    stdout: out,
    stderr: err,
    color: false,
    glyphs: 'unicode',
    columns: 60,
  });

  reporter.log.info('hello');
  reporter.log.warn('careful');

  expect(out.text()).toBe('• hello\n');
  expect(err.text()).toBe('▲ careful\n');
});

test('branding compiles into the reporter theme', () => {
  const { out, err } = streams(true);
  const reporter = createReporter({
    mode: 'compact',
    stdout: out,
    stderr: err,
    color: 'truecolor',
    branding: { name: 'Orbit', colors: { primary: '#FF0000' } },
    columns: 60,
  });

  expect(reporter.theme.name).toBe('Orbit');
  expect(reporter.style.accent('accent')).toContain('38;2;255;0;0');
});

test('configure applies branding to the singleton reporter', () => {
  resetConfiguration();
  configure({ branding: { name: 'Configured' }, color: false, glyphs: 'unicode' });

  expect(getReporter().theme.name).toBe('Configured');

  resetConfiguration();
});

test('the reporter exposes the style for its color depth', () => {
  const { out, err } = streams(true);
  const reporter = createReporter({
    mode: 'compact',
    stdout: out,
    stderr: err,
    color: 'truecolor',
    glyphs: 'unicode',
    columns: 60,
  });

  expect(reporter.style.accent('accent')).toContain('\u001b[');
  expect(reporter.colorDepth).toBe('truecolor');
});

test('json mode emits NDJSON events and nothing else', async () => {
  const { out, err } = streams();
  const reporter = createReporter({ mode: 'json', stdout: out, stderr: err, color: false });

  reporter.log.info('warmup complete');
  reporter.summary({ durationMs: 812, errors: 0, warnings: 0, files: 12 });
  reporter.diagnostic({ severity: 'error', code: 'E_ONE', message: 'broken' });
  await reporter.flush();
  await reporter.flush();

  const events = `${out.text()}${err.text()}`
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);

  expect(events.map((event) => event['type'])).toEqual(['log', 'summary', 'diagnostic']);
  expect(events[0]?.['message']).toBe('warmup complete');
  expect(events[1]?.['files']).toBe(12);
  expect(events[2]?.['code']).toBe('E_ONE');
});

test('the reporter composes layout, progress and the interactive surfaces', () => {
  const { out, err } = streams(true);
  const reporter = createReporter({
    mode: 'compact',
    stdout: out,
    stderr: err,
    color: false,
    glyphs: 'unicode',
    columns: 60,
  });

  expect(reporter.box({ content: 'ok', width: 12 })).toContain('╭');
  expect(reporter.table({ columns: [{ key: 'a', header: 'A' }], rows: [{ a: 'x' }] })).toContain('A');
  expect(reporter.divider({ width: 5 })).toContain('─');
  expect(reporter.interactive).toBe(true);
  expect(reporter.columns).toBe(60);

  const progress = reporter.loader({ title: 'Build' });
  progress.info('one');
  progress.finish();
  expect(progress.state).toBe('finished');

  const ticker = reporter.spinner({ text: 'Working' });
  ticker.stop();
  expect(ticker.isSpinning).toBe(false);
});

test('a railed reporter keeps the rail and nested indentation through wrapping', () => {
  const { out, err } = streams();
  const reporter = createReporter({
    mode: 'compact',
    stdout: out,
    stderr: err,
    color: false,
    glyphs: 'unicode',
    columns: 30,
  });

  setRail({ label: 'Configure', status: 'running' });
  try {
    reporter.log.group('outer', (outer) => {
      outer.group('inner', (inner) => {
        inner.info('inner alpha beta gamma delta epsilon zeta eta theta iota', {
          details: ['inner detail alpha beta gamma delta epsilon zeta'],
        });
      });
    });
  } finally {
    clearRail();
  }

  const lines = out.text().trimEnd().split('\n');
  expect(lines.every((line) => line.startsWith('│ '))).toBe(true);
  const continuation = lines.find((line) => line.startsWith('│ ') && line.includes('gamma delta')) ?? '';
  expect(continuation.startsWith('│     ')).toBe(true);
  const detail = lines.find((line) => line.includes('inner detail')) ?? '';
  expect(detail.startsWith('│       ')).toBe(true);
});

test('configure swaps the reporter behind the singletons', async () => {
  resetConfiguration();
  const { out, err } = streams();

  configure({ mode: 'json', color: false, glyphs: 'unicode', stdout: out, stderr: err, columns: 60 });
  expect(getMode()).toBe('json');
  expect(isInteractive()).toBe(false);

  log.info('hi');
  const event = JSON.parse(out.text().trim()) as Record<string, unknown>;
  expect(event['type']).toBe('log');
  expect(event['message']).toBe('hi');

  await getReporter().flush();
  resetConfiguration();
});

test('quiet mode keeps warnings and errors only', () => {
  resetConfiguration();
  const { out, err } = streams();
  configure({ mode: 'quiet', color: false, glyphs: 'unicode', stdout: out, stderr: err, columns: 60 });

  log.info('silent');
  log.warn('kept');
  diagnostic({ severity: 'warning', message: 'watch out' });
  summary({ durationMs: 5, errors: 0 });
  summary({ durationMs: 5, errors: 1 });

  expect(out.text()).not.toContain('silent');
  expect(err.text()).toContain('kept');
  expect(err.text()).toContain('watch out');
  expect(out.text()).toContain('Build failed');

  resetConfiguration();
});

test('the module wizard binds to the configured reporter', () => {
  resetConfiguration();
  const { out, err } = streams();
  configure({ mode: 'compact', color: false, glyphs: 'unicode', stdout: out, stderr: err, columns: 60 });

  expect(wizard.state).toBe('idle');
  wizard.start('Configure deployment');
  expect(wizard.state).toBe('active');
  wizard.end('Ready to deploy');
  expect(wizard.state).toBe('ended');
  expect(err.text()).toContain('◇ Configure deployment');
  expect(err.text()).toContain('◆ Ready to deploy');

  resetConfiguration();
});

test('the module prompt throws when the mode forbids prompting', async () => {
  resetConfiguration();
  const { out, err } = streams();
  configure({ mode: 'json', color: false, glyphs: 'unicode', stdout: out, stderr: err });

  let error: unknown;
  try {
    await prompt.text('Project name');
  } catch (thrown) {
    error = thrown;
  }

  expect(error instanceof NonInteractiveError).toBe(true);
  resetConfiguration();
});

test('the module loader and spinner factories are reachable', () => {
  resetConfiguration();
  const { out, err } = streams();
  configure({ mode: 'compact', color: false, glyphs: 'unicode', stdout: out, stderr: err, columns: 60 });

  const progress = loader({ title: 'Build' });
  progress.info('one');
  progress.finish();
  expect(progress.state).toBe('finished');

  const ticker = spinner({ text: 'Working' });
  ticker.stop();
  expect(ticker.isSpinning).toBe(false);

  resetConfiguration();
});
