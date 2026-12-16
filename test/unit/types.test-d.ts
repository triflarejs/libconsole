import { defineCommand } from '../../src/cli/index.ts';

export const build = defineCommand({
  name: 'build',
  args: {
    entry: { description: 'Entry file', default: 'src/index.ts' },
  },
  flags: {
    out: { type: 'string', alias: 'o', description: 'Output directory', default: 'dist' },
    target: { type: 'string', description: 'Build target', choices: ['es2020', 'es2022'], default: 'es2022' },
    minify: { type: 'boolean', alias: 'm', description: 'Minify output', default: false },
    jobs: { type: 'number', alias: 'j', description: 'Parallel workers', default: 4 },
    define: { type: 'string', multiple: true, description: 'Define a compile-time constant' },
  },
  run() {
    return 0;
  },
});

type Ctx = Parameters<typeof build.run>[0];

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

// Flags with a default are present on the context type; `multiple` widens to an array.
export type JobsIsNumber = Expect<Equal<Ctx['flags']['jobs'], number>>;
export type TargetIsUnion = Expect<Equal<Ctx['flags']['target'], 'es2020' | 'es2022'>>;
export type DefineIsOptionalArray = Expect<Equal<Ctx['flags']['define'], string[] | undefined>>;
export type OutIsString = Expect<Equal<Ctx['flags']['out'], string>>;
export type EntryIsString = Expect<Equal<Ctx['args']['entry'], string>>;

// `defineCommand` keeps the runtime name.
export type NameIsLiteral = Expect<Equal<typeof build.name, string>>;
