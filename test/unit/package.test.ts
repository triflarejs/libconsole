import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'rstack/test';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function npm(args: readonly string[], cwd = ROOT): string {
  // A parent `npm publish --dry-run` exports npm_config_dry_run, which would turn the
  // nested pack and install into no-ops.
  const env = { ...process.env };
  delete env['npm_config_dry_run'];
  return execFileSync('npm', [...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env });
}

function ensureBuild(): void {
  if (existsSync(join(ROOT, 'dist/index.js'))) return;
  execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'ignore' });
}

interface PackReport {
  readonly filename: string;
  readonly files: readonly { readonly path: string }[];
}

// npm 12 reports an object keyed by package name; older versions reported an array.
function packReport(raw: string): PackReport {
  const parsed: unknown = JSON.parse(raw);
  const reports: readonly PackReport[] = Array.isArray(parsed)
    ? (parsed as PackReport[])
    : Object.values(parsed as Record<string, PackReport>);
  const report = reports[0];
  if (report === undefined) throw new Error('npm pack reported no package');
  return report;
}

function packedFiles(): string[] {
  return packReport(npm(['pack', '--dry-run', '--json', '--ignore-scripts'])).files.map((file) => file.path);
}

test('npm pack contains only dist, README.md and LICENSE', () => {
  ensureBuild();

  const paths = packedFiles();
  const unexpected = paths.filter(
    (path) => path !== 'package.json' && path !== 'README.md' && path !== 'LICENSE' && !path.startsWith('dist/'),
  );

  expect(paths).toContain('package.json');
  expect(paths).toContain('README.md');
  expect(paths).toContain('LICENSE');
  expect(paths).toContain('dist/index.js');
  expect(paths).toContain('dist/index.d.ts');
  expect(unexpected).toEqual([]);
});

test('emitted declarations never require @types/node', () => {
  ensureBuild();

  // A public type that names NodeJS.* or references "node" breaks consumers without @types/node.
  const declarations = readdirSync(join(ROOT, 'dist'), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.d.ts'))
    .map((path) => ({ path, source: readFileSync(join(ROOT, 'dist', path), 'utf8') }));

  expect(declarations.length).toBeGreaterThan(0);
  const leaked = declarations
    .filter(({ source }) => source.includes('NodeJS.') || source.includes('reference types="node"'))
    .map(({ path }) => path);
  expect(leaked).toEqual([]);
});

test('every subpath imports in isolation after a local install', () => {
  ensureBuild();

  const directory = mkdtempSync(join(tmpdir(), 'libconsole-pack-'));
  try {
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));

    const report = packReport(npm(['pack', '--json', '--ignore-scripts', '--pack-destination', directory]));
    const filename = report.filename;

    npm(['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', join(directory, filename)], directory);

    const script = [
      "await import('@triflarejs/libconsole');",
      "await import('@triflarejs/libconsole/theme');",
      "await import('@triflarejs/libconsole/cli');",
      "console.log('ok');",
    ].join(' ');
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: directory,
      encoding: 'utf8',
    });

    expect(output.trim()).toBe('ok');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
