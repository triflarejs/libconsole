import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'rstack/test';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(ROOT, 'src');

function sources(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...sources(path));
    else if (entry.name.endsWith('.ts')) files.push(path);
  }
  return files;
}

function specifiersOf(source: string): string[] {
  const specifiers: string[] = [];
  for (const pattern of [/\bfrom\s+['"]([^'"]+)['"]/g, /\bimport\s+['"]([^'"]+)['"]/g]) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier !== undefined) specifiers.push(specifier);
    }
  }
  return specifiers;
}

test('src/ imports only relative modules and node: builtins', () => {
  const offenders: string[] = [];

  for (const file of sources(SRC)) {
    for (const specifier of specifiersOf(readFileSync(file, 'utf8'))) {
      const allowed = specifier.startsWith('node:') || specifier.startsWith('./') || specifier.startsWith('../');
      if (!allowed) offenders.push(`${relative(ROOT, file)} → ${specifier}`);
    }
  }

  expect(offenders).toEqual([]);
});

test('src/ never imports the same module through a .js specifier', () => {
  const offenders: string[] = [];

  for (const file of sources(SRC)) {
    for (const specifier of specifiersOf(readFileSync(file, 'utf8'))) {
      if (specifier.endsWith('.js')) offenders.push(`${relative(ROOT, file)} → ${specifier}`);
    }
  }

  expect(offenders).toEqual([]);
});

test('package.json declares no runtime dependencies', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Record<string, unknown>;
  expect('dependencies' in manifest).toBe(false);
  expect('peerDependencies' in manifest).toBe(false);
});
