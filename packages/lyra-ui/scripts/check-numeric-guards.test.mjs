#!/usr/bin/env node

import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(
  new URL('./check-numeric-guards.mjs', import.meta.url)
);
const fixtureRoot = mkdtempSync(path.join(tmpdir(), 'lyra-numeric-guards-'));

try {
  const componentsDir = path.join(fixtureRoot, 'src', 'components');
  const internalDir = path.join(fixtureRoot, 'src', 'internal');
  mkdirSync(componentsDir, { recursive: true });
  mkdirSync(internalDir, { recursive: true });
  writeFileSync(
    path.join(internalDir, 'unguarded.ts'),
    [
      "import { property } from 'lit/decorators.js';",
      'export class InternalFixture {',
      '  @property({ type: Number }) count = 0;',
      '}',
      '',
    ].join('\n')
  );

  writeFileSync(
    path.join(componentsDir, 'paged.ts'),
    [
      "import { property } from 'lit/decorators.js';",
      "import { normalizeSourcePageNumber, normalizeSourcePageSize } from '../internal/source-paging.js';",
      'export class PagedFixture {',
      '  @property({ type: Number }) sourcePageNumber = 1;',
      '  @property({ type: Number }) sourcePageSize = 100;',
      '  page(): number { return normalizeSourcePageNumber(this.sourcePageNumber, normalizeSourcePageSize(this.sourcePageSize)); }',
      '}',
      '',
    ].join('\n')
  );

  // Each domain normalizer guards the property it is called on, and only that one.
  const normalizers = {
    'length-constraints': 'normalizeLengthLimit',
    'calendar-core': 'normalizeCalendarMonths',
    'histogram-bin': 'normalizeHistogramBinCount',
    'heatmap-limits': 'normalizeBucketCount',
  };
  for (const [module, helper] of Object.entries(normalizers)) {
    writeFileSync(
      path.join(componentsDir, `${module}-use.ts`),
      [
        `import { ${helper} } from './${module}.js';`,
        'export class NormalizedFixture {',
        '  @property({ type: Number }) unguarded = 0;',
        '  @property({ type: Number }) guarded = 0;',
        ...Array(10).fill(''),
        `  read() { return ${helper}(this.guarded); }`,
        '}',
        '',
      ].join('\n'),
    );
  }
  writeFileSync(
    path.join(componentsDir, 'unrelated-helper.ts'),
    [
      "import { finiteInteger } from '../internal/numbers.js';",
      "import { normalizeBucketCount } from './unrelated.js';",
      'export class UnrelatedFixture {',
      '  @property({ type: Number }) buckets = 0;',
      '  read() { return normalizeBucketCount(this.buckets); }',
      '}',
    ].join('\n'),
  );
  // A pass-through converter and a validity test leave the raw limit free to reach other uses.
  writeFileSync(
    path.join(componentsDir, 'length-validity.ts'),
    [
      "import { lengthLimitConverter, lengthViolations } from '../internal/length-constraints.js';",
      'export class LengthValidityFixture {',
      '  @property({ converter: lengthLimitConverter }) maxlength?: number;',
      '  check() { return lengthViolations(this.value, undefined, this.maxlength); }',
      '}',
      '',
    ].join('\n'),
  );

  // Every spelling of a numeric reactive property is found; a converter on another type is not one.
  writeFileSync(
    path.join(componentsDir, 'spellings.ts'),
    [
      'export class Spellings {',
      '  @property({ converter: sizeConverter }) public viaType: number | undefined;',
      '  @property({ converter: COUNT }) override viaValue = -1;',
      '  @query("a") @property({ type: Number }) protected accessor viaAccessor = 0;',
      '  @property({ converter: sizeConverter }) get viaGetter(): number | null { return null; }',
      '  @property({ converter: sizeConverter }) text = "";',
      '  @property({ converter: sizeConverter }) mixed: number | string = 0;',
      '  @property({ converter: sizeConverter }) viaConstant = DEFAULT_ROWS;',
      '  @property({ converter: sizeConverter }) viaTypedConstant = TYPED_ROWS;',
      '  @property({ converter: sizeConverter }) viaLiteralUnion: -1 | 0 | 1;',
      '  @property({ converter: rowsConverter }) viaConverterAlias;',
      '  @property({ converter: sizeConverter }) textConstant = LABEL;',
      '  @property({ converter: sizeConverter }) negated = !0;',
      '  @property({ converter: sizeConverter }) cyclic = LOOP_A;',
      '}',
      'const BASE_ROWS = -8;',
      'export const DEFAULT_ROWS = BASE_ROWS as number;',
      'const TYPED_ROWS: number = readRows();',
      "const LABEL = 'rows';",
      'const LOOP_A = LOOP_B, LOOP_B = LOOP_A;',
      'const rowsConverter = blankNumberConverter(DEFAULT_ROWS);',
      'export class StaticSpellings {',
      '  static readonly properties: PropertyDeclarations = {',
      '    viaStatic: { type: Number },',
      '    viaStaticConverter: { converter: sizeConverter },',
      '  };',
      '  declare viaStaticConverter: number;',
      '}',
      'export class SatisfiesSpelling {',
      '  static override properties = { viaSatisfies: { type: Number } } satisfies PropertyDeclarations;',
      '}',
      '',
    ].join('\n'),
  );

  const result = spawnSync(
    process.execPath,
    [scriptPath, fixtureRoot],
    { cwd: fixtureRoot, encoding: 'utf8' }
  );
  assert.notEqual(
    result.status,
    0,
    'an unguarded internal numeric property must fail the checker'
  );
  assert.match(
    result.stderr,
    /src[/\\]internal[/\\]unguarded\.ts/u,
    'the finding identifies the internal helper that owns the property'
  );
  assert.deepEqual(
    [...result.stderr.matchAll(/spellings\.ts:\d+: `(\w+)`/gu)].map((match) => match[1]).sort(),
    [
      'viaAccessor', 'viaConstant', 'viaConverterAlias', 'viaGetter', 'viaLiteralUnion', 'viaSatisfies',
      'viaStatic', 'viaStaticConverter', 'viaType', 'viaTypedConstant', 'viaValue',
    ],
  );
  assert.deepEqual(
    [...result.stderr.matchAll(/([\w-]+)-use\.ts:\d+: `(\w+)`/gu)].map((match) => `${match[1]} ${match[2]}`).sort(),
    Object.keys(normalizers).map((module) => `${module} unguarded`).sort(),
    'a domain normalizer guards only the property it is called on',
  );
  assert.match(result.stderr, /unrelated-helper\.ts:\d+: `buckets`/u,
    'an unrelated import with the same name cannot stand in for the guard');
  assert.match(
    result.stderr,
    /length-validity\.ts:\d+: `maxlength`/u,
    'the length converter and validity helper are not finite guards',
  );
  assert.doesNotMatch(
    result.stderr,
    /paged\.ts/u,
    'the shared provider-paging normalizers count as finite guards'
  );
  assert.match(
    result.stdout,
    /component and internal source files/u,
    'the accounting explicitly includes both production source roots'
  );
} finally {
  rmSync(fixtureRoot, { recursive: true, force: true });
}

console.log('Numeric-guard checker self-test passed.');
