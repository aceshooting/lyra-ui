import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEFAULT_STRING_SLICE_EXCLUSIONS } from './default-string-slice-exclusions.mjs';
import {
  catalogEntries,
  computeFamilyKeyIndex,
  generateDefaultStringSlices,
  generationFailures,
  reachableCatalogKeys,
  rewriteClassSource,
} from './generate-default-string-slices.mjs';

const catalog = `
export type LyraMessage = string | { other: string };
type Key = 'cancel' | 'itemCount';
const DEFAULT_STRINGS: Record<Key, LyraMessage> = {
  cancel: 'Cancel',
  itemCount: { one: '{count} item', other: '{count} items' },
};
`;
assert.deepEqual([...catalogEntries(catalog)], [
  ['cancel', "'Cancel'"],
  ['itemCount', "{ one: '{count} item', other: '{count} items' }"],
]);

const sample = `import { LyraElement } from '../../../internal/lyra-element.js';
import { SAMPLE_KEYS } from './sample-export.class.js';

// Concurrent authored prose must survive byte-for-byte.
export class LyraSample extends LyraElement {
  render() {
    return this.localize(SAMPLE_KEYS.cancel) + this.localize('itemCount', undefined, { count: 2 });
  }
}
`;
const rewritten = rewriteClassSource(
  sample,
  '/repo/src/components/forms/sample/sample.class.ts',
  '/repo/src/internal/default-strings.generated.ts',
  ['cancel', 'itemCount'],
);
assert.match(rewritten, /LYRA_DEFAULT_cancel, LYRA_DEFAULT_itemCount/);
assert.match(rewritten, /\.\.\.super\.defaultStrings/);
assert.match(rewritten, /import type \{ LyraLocaleStrings \} from .*localization\.js/);
assert.match(rewritten, /protected static override readonly defaultStrings: Readonly<LyraLocaleStrings>/);
assert.match(rewritten, /\/\*\* @internal \*\//);
assert.match(rewritten, /Concurrent authored prose must survive byte-for-byte/);
assert.equal(
  rewriteClassSource(rewritten, '/repo/src/components/forms/sample/sample.class.ts', '/repo/src/internal/default-strings.generated.ts', ['cancel', 'itemCount']),
  rewritten,
  'marker replacement must be idempotent',
);
const displaced = sample.replace('  }\n}', `  }
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static collectionSupport = true;
}`);
const repositioned = rewriteClassSource(
  displaced,
  '/repo/src/components/forms/sample/sample.class.ts',
  '/repo/src/internal/default-strings.generated.ts',
  ['cancel', 'itemCount'],
);
assert.match(repositioned, /  \}\n  protected static collectionSupport = true;/u);
assert.doesNotMatch(repositioned, /  \}  protected static collectionSupport/u);

// Authored code between the import markers would be dropped by the next rewrite, so it fails closed.
const authoredInImportBlock = rewritten.replace(
  '// GENERATED DEFAULT-STRING SLICE IMPORT: END',
  "export type { SampleDetail } from './sample-support.js';\n// GENERATED DEFAULT-STRING SLICE IMPORT: END",
);
assert.throws(
  () => rewriteClassSource(
    authoredInImportBlock,
    '/repo/src/components/forms/sample/sample.class.ts',
    '/repo/src/internal/default-strings.generated.ts',
    ['cancel', 'itemCount'],
  ),
  /authored code inside the generated default-string import block.*SampleDetail/u,
);

// Authored members between the class markers, or an unbalanced marker pair, would be dropped or
// duplicated by the next rewrite, so both fail closed and name the offending line.
const rewriteSample = (source) => rewriteClassSource(
  source,
  '/repo/src/components/forms/sample/sample.class.ts',
  '/repo/src/internal/default-strings.generated.ts',
  ['cancel', 'itemCount'],
);
assert.throws(
  () => rewriteSample(rewritten.replace(
    '  // GENERATED DEFAULT-STRING SLICE: END',
    '  static override shadowRootOptions = { ...LyraElement.shadowRootOptions };\n  // GENERATED DEFAULT-STRING SLICE: END',
  )),
  /authored code inside the generated default-string class block.*shadowRootOptions/u,
);
assert.throws(
  () => rewriteSample(rewritten.replace('    cancel: LYRA_DEFAULT_cancel,', '    cancel: LYRA_DEFAULT_itemCount,')),
  /authored code inside the generated default-string class block.*cancel: LYRA_DEFAULT_itemCount/u,
);
assert.throws(
  () => rewriteSample(rewritten.replace('  // GENERATED DEFAULT-STRING SLICE: END\n', '')),
  /has no matching .*GENERATED DEFAULT-STRING SLICE: END/u,
);
assert.throws(
  () => rewriteSample(rewritten.replace('// GENERATED DEFAULT-STRING SLICE IMPORT: START\n', '')),
  /IMPORT: END" has no preceding/u,
);

// Authored helpers and tests import fallback constants without a generated class block.
const helperImportFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-helper-import-'));
try {
  const internal = path.join(helperImportFixture, 'src/internal');
  const forms = path.join(helperImportFixture, 'src/components/forms/sample');
  const overlays = path.join(helperImportFixture, 'src/components/overlays/dialog');
  await Promise.all([internal, forms, overlays].map((dir) => mkdir(dir, { recursive: true })));
  await writeFile(path.join(internal, 'localization.ts'), `const DEFAULT_STRINGS = { label: 'Label', confirm: 'Confirm', helperOnly: 'Helper', internalOnly: 'Internal' };`);
  await writeFile(path.join(forms, 'sample.class.ts'), `export class LyraSample extends LyraElement { render() { return this.localize('label') + this.localize('confirm'); } }`);
  const helper = path.join(overlays, 'confirm.ts');
  await writeFile(helper, `import { LYRA_DEFAULT_confirm as confirmed, LYRA_DEFAULT_helperOnly } from '../../../internal/default-strings.generated.js';
export const defaults = { confirm: confirmed, helperOnly: LYRA_DEFAULT_helperOnly };
`);
  await writeFile(path.join(internal, 'helper.ts'), `import { LYRA_DEFAULT_internalOnly } from './default-strings.generated.js';
export const defaults = { internalOnly: LYRA_DEFAULT_internalOnly };
`);
  const testFile = path.join(helperImportFixture, 'src/localization.test.ts');
  await writeFile(testFile, `import { LYRA_DEFAULT_confirm, LYRA_DEFAULT_label } from './internal/default-strings.generated.js';
`);
  const result = await generateDefaultStringSlices({ packageDir: helperImportFixture, write: true, exclusions: {} });
  const helperSource = await readFile(helper, 'utf8');
  assert.doesNotMatch(helperSource, /default-strings\.generated/, 'standalone helper imports must not retain the retired aggregate');
  assert.match(helperSource, /LYRA_DEFAULT_confirm as confirmed.*default-strings\/shared\.generated/);
  assert.match(helperSource, /LYRA_DEFAULT_helperOnly.*default-strings\/overlays\.generated/);
  assert.match(await readFile(path.join(internal, 'helper.ts'), 'utf8'), /default-strings\/shared\.generated/);
  assert.doesNotMatch(await readFile(testFile, 'utf8'), /default-strings\.generated/);
  assert.deepEqual(result.unusedKeys, [], 'helper-owned defaults are real catalog consumers');
  const index = await computeFamilyKeyIndex({ packageDir: helperImportFixture, exclusions: {} });
  assert.deepEqual([...index.keyToFamilies.get('confirm')].sort(), ['forms', 'overlays']);
  assert.deepEqual([...index.keyToFamilies.get('label')], ['forms'], 'test imports do not widen runtime family ownership');
  assert.equal((await generateDefaultStringSlices({ packageDir: helperImportFixture, exclusions: {} })).generatedChanged, false);
  assert.equal((await generateDefaultStringSlices({ packageDir: helperImportFixture, exclusions: {} })).rewrittenFileCount, 0);
} finally {
  await rm(helperImportFixture, { recursive: true, force: true });
}

// Native ESM loads whole modules even when a class imports one named fallback.
const partitionFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-partition-'));
try {
  const internal = path.join(partitionFixture, 'src', 'internal');
  await mkdir(path.join(internal, 'default-strings'), { recursive: true });
  const catalogFile = path.join(internal, 'localization.ts');
  const formsFile = path.join(internal, 'default-strings/forms.messages.ts');
  const table = `export const label = { formLabel: 'Form' };
export const plural = { count: { one: '{count} item', other: '{count} items' } } satisfies Messages;`;
  const source = `import { plural, label as form } from './default-strings/forms.messages.js';
function freezeDefaultStrings() {
  const DEFAULT_STRINGS = { cancel: 'Cancel', ...form, chartLabel: 'Chart', ...plural };
  return Object.freeze(DEFAULT_STRINGS);
}`;
  await writeFile(catalogFile, source);
  await writeFile(formsFile, table);
  assert.deepEqual([...catalogEntries(source, catalogFile)], [
    ['cancel', "'Cancel'"], ['formLabel', "'Form'"], ['chartLabel', "'Chart'"],
    ['count', "{ one: '{count} item', other: '{count} items' }"],
  ], 'English order follows the spreads, keeping the exact literal spelling');
  for (const [invalid, error] of [
    [source.replace('...form', '...form, ...form'), /duplicate/],
    [source.replace('...form', '...missing'), /missing/],
    [source.replace('...form', '...form()'), /spread/],
    [source.replace('label as', 'absent as'), /absent/],
    [source.replace('import {', 'import type {'), /form/],
    [source.replace('./default-strings/', '../'), /form/],
    [source.replace("chartLabel: 'Chart'", "['chartLabel']: 'Chart'"), /computed/],
  ]) assert.throws(() => catalogEntries(invalid, catalogFile), error);
  for (const [invalid, error] of [
    [table.replace('formLabel:', 'cancel:'), /duplicate/],
    [table.replace("formLabel: 'Form'", '...plural'), /spread/],
    [table.replace("'Form'", 'label()'), /string literal/],
    [table.replace('one:', "one: 'One', one:"), /duplicate/],
  ]) {
    await writeFile(formsFile, invalid);
    assert.throws(() => catalogEntries(source, catalogFile), error);
  }
  await writeFile(formsFile, table);
  // An obsolete generated aggregate must be removed, not left in the published emit.
  await writeFile(path.join(internal, 'default-strings.generated.ts'), '// obsolete aggregate');
  for (const [family, name, calls] of [
    ['forms', 'input', "this.localize('cancel') + this.localize('formLabel') + this.localize('count')"],
    ['charts', 'chart', "this.localize('cancel') + this.localize('chartLabel')"],
  ]) {
    const dir = path.join(partitionFixture, 'src', 'components', family, name);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${name}.class.ts`), `export class LyraSample extends LyraElement { render() { return ${calls}; } }`);
  }
  await generateDefaultStringSlices({ packageDir: partitionFixture, write: true, exclusions: {} });
  const form = await readFile(path.join(partitionFixture, 'src/components/forms/input/input.class.ts'), 'utf8');
  assert.match(form, /default-strings\/forms\.generated\.js/, 'class imports must point directly to their physical family module');
  assert.match(form, /default-strings\/shared\.generated\.js/, 'cross-family keys share one physical module');
  assert.doesNotMatch(form, /charts\.generated|default-strings\.generated/);
  const family = await readFile(path.join(internal, 'default-strings/forms.generated.ts'), 'utf8');
  const shared = await readFile(path.join(internal, 'default-strings/shared.generated.ts'), 'utf8');
  assert.match(family, /LYRA_DEFAULT_count: LyraMessage = \{ one:/);
  assert.match(family, /LYRA_DEFAULT_formLabel/);
  assert.doesNotMatch(family, /LYRA_DEFAULT_(cancel|chartLabel)/);
  assert.match(shared, /LYRA_DEFAULT_cancel/);
  assert.doesNotMatch(shared, /LYRA_DEFAULT_(formLabel|chartLabel)/);
  assert.equal(existsSync(path.join(internal, 'default-strings.generated.ts')), false);
  assert.equal((await generateDefaultStringSlices({ packageDir: partitionFixture, exclusions: {} })).generatedChanged, false);
  const options = { packageDir: partitionFixture, exclusions: {} };
  await generateDefaultStringSlices(options);
  await writeFile(formsFile, table.replace("'Form'", "'Edited'"));
  assert.equal((await generateDefaultStringSlices(options)).generatedChanged, true, 'a leaf edit invalidates cached reachability');
  await assert.rejects(generateDefaultStringSlices({
    ...options, write: true, beforeWrite: () => writeFile(formsFile, table),
  }), /forms\.messages\.ts changed while default-string slices were being generated/);
  assert.equal(await readFile(path.join(internal, 'default-strings/forms.generated.ts'), 'utf8'), family);
  const stale = path.join(internal, 'default-strings/obsolete.generated.ts');
  await writeFile(stale, '// stale family');
  assert.equal((await generateDefaultStringSlices({ packageDir: partitionFixture, exclusions: {} })).generatedChanged, true);
  await generateDefaultStringSlices({ packageDir: partitionFixture, write: true, exclusions: {} });
  assert.equal(existsSync(stale), false, 'retired family payloads must not remain in the package');
  const sharedFile = path.join(internal, 'default-strings/shared.generated.ts');
  const beforeRace = await readFile(sharedFile, 'utf8');
  await writeFile(sharedFile, '// stale shared output');
  await assert.rejects(generateDefaultStringSlices({
    packageDir: partitionFixture, write: true, exclusions: {},
    beforeWrite: () => writeFile(sharedFile, '// concurrent generated edit'),
  }), /shared\.generated\.ts changed while default-string slices were being generated/);
  assert.equal(await readFile(sharedFile, 'utf8'), '// concurrent generated edit');
  await writeFile(sharedFile, beforeRace);
} finally {
  await rm(partitionFixture, { recursive: true, force: true });
}

// A subclass inherits the parent slice, including calls inside the parent's helpers.
// Any other path to a shared helper or an exported key map must still be followed.
{
  const root = path.resolve('src');
  const files = new Map([
    ['parent.class.ts', `import './parent-view.js';
      import { labels } from './labels.js';
      export { labels };
      export class LyraParent extends LyraElement { static labels = labels; }`],
    ['parent-view.ts', "import './shared.js'; localize('parent');"],
    ['labels.ts', "export const labels = { label: 'mapped' };"],
    ['shared.ts', "localize('shared');"],
    ['child.class.ts', `import { LyraParent as Parent, type Input } from './parent.class.js';
      import './child-view.js';
      export class LyraChild extends Parent { render() { return this.localize('own'); } }`],
    ['child-view.ts', "import './shared.js'; localize('child');"],
    ['leaf.class.ts', "import { LyraChild } from './child.class.js'; export class LyraLeaf extends LyraChild {}"],
    ['open.class.ts', `import { LyraLeaf } from './leaf.class.js';
      export class LyraOpen extends LyraLeaf { render() { return this.localize(String(LyraLeaf.labels.label)); } }`],
    ['mapped.class.ts', `import { LyraParent, labels } from './parent.class.js';
      export class LyraMapped extends LyraParent { render() { return this.localize(String(labels.label)); } }`],
  ].map(([file, source]) => [path.join(root, file), source]));
  const keys = new Set(['own', 'parent', 'shared', 'child', 'mapped']);
  const reach = name => reachableCatalogKeys(path.join(root, name + '.class.ts'), keys, root, files);
  assert.deepEqual(await reach('parent'), ['parent', 'shared']);
  assert.deepEqual(await reach('child'), ['child', 'own', 'shared']);
  assert.deepEqual(await reach('leaf'), []);
  assert.ok((await reach('mapped')).includes('mapped'));
  assert.ok((await reach('open')).includes('mapped'), 'an open dynamic key still reaches an inherited key map');
}

const fixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slices-'));
try {
  const internal = path.join(fixture, 'src', 'internal');
  const component = path.join(fixture, 'src', 'components', 'forms', 'sample');
  await mkdir(internal, { recursive: true });
  await mkdir(component, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), catalog);
  await writeFile(path.join(component, 'sample.class.ts'), sample);
  await writeFile(
    path.join(component, 'sample-keys.ts'),
    "export const SAMPLE_KEYS = { cancel: 'cancel' } as const;\n",
  );
  await writeFile(
    path.join(component, 'sample-export.class.ts'),
    "export { SAMPLE_KEYS } from './sample-keys.js';\nexport class LyraSampleExport extends LyraElement {}\n",
  );
  const first = await generateDefaultStringSlices({ packageDir: fixture, write: true, exclusions: {} });
  // Only `sample.class.ts` gets a slice. `sample-export.class.ts` re-exports the key map but never
  // calls localize() itself, so it needs no messages of its own -- it used to receive a slice purely
  // because helper modules were literal-walked unconditionally. `sample.class.ts` still resolves
  // `cancel` through that same re-export chain, because its own
  // `this.localize(SAMPLE_KEYS.cancel)` is a dynamic key and dynamic keys are exactly what keeps
  // the broad walk switched on for this graph.
  assert.equal(first.rewrittenFileCount, 1);
  assert.equal(first.usedKeyCount, 2);
  const reExportOnly = await readFile(path.join(component, 'sample-export.class.ts'), 'utf8');
  assert.doesNotMatch(
    reExportOnly,
    /LYRA_DEFAULT_/,
    'a class that only re-exports a key map, never localizing, carries no default-string slice',
  );
  const authored = await readFile(path.join(component, 'sample.class.ts'), 'utf8');
  assert.match(authored, /Concurrent authored prose must survive byte-for-byte/);
  const generated = await readFile(path.join(internal, 'default-strings/forms.generated.ts'), 'utf8');
  assert.match(generated, /LYRA_DEFAULT_itemCount: LyraMessage = \{ one:/);
  const second = await generateDefaultStringSlices({ packageDir: fixture, write: false, exclusions: {} });
  assert.equal(second.rewrittenFileCount, 0);
  assert.equal(second.generatedChanged, false);
} finally {
  await rm(fixture, { recursive: true, force: true });
}

const graphCatalog = `
type Key = 'direct' | 'runtimeImport' | 'runtimeExport' | 'sideEffect' | 'typeOnly';
const DEFAULT_STRINGS: Record<Key, string> = {
  direct: 'Direct',
  runtimeImport: 'Runtime import',
  runtimeExport: 'Runtime export',
  sideEffect: 'Side effect',
  typeOnly: 'Type only',
};
`;
const graphFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-graph-'));
try {
  const internal = path.join(graphFixture, 'src', 'internal');
  const component = path.join(graphFixture, 'src', 'components', 'forms', 'graph-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(component, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), graphCatalog);
  await writeFile(
    path.join(component, 'graph-sample.class.ts'),
    `import type { TypeOnly } from './type-only.js';
import { type TypeSpecifierOnly } from './type-specifier-only.js';
import { type RuntimeShape, RUNTIME_IMPORT_KEYS } from './runtime-import.js';
import './side-effect.js';
export type { ExportTypeOnly } from './export-type-only.js';
export { type ExportSpecifierOnly } from './export-specifier-only.js';
export type * from './export-star-type-only.js';
export { type RuntimeExportShape, RUNTIME_EXPORT_KEYS } from './runtime-export.js';

export class LyraGraphSample extends LyraElement {
  render() {
    // The dynamic key is what this fixture needs to probe module-graph EDGES at all: only a key
    // that cannot be read off the call expression keeps the broad literal walk of helper modules
    // switched on, and that walk is how a traversed edge makes itself observable here. With a
    // purely literal key the helpers' own literals are (correctly) ignored, and this test could no
    // longer distinguish a traversed runtime edge from a skipped type-only one. The key is a call
    // result so it stays open: a bare imported key map now resolves closed through its module.
    return this.localize('direct') + this.localize(String(RUNTIME_IMPORT_KEYS.label));
  }
}
`,
  );
  for (const file of [
    'type-only.ts',
    'type-specifier-only.ts',
    'export-type-only.ts',
    'export-specifier-only.ts',
    'export-star-type-only.ts',
  ]) {
    await writeFile(path.join(component, file), "export type TypeOnly = 'typeOnly';\n");
  }
  await writeFile(
    path.join(component, 'runtime-import.ts'),
    "import type { NestedTypeOnly } from './nested-type-only.js';\n" +
      "export interface RuntimeShape {}\n" +
      "export const RUNTIME_IMPORT_KEYS = { label: 'runtimeImport' } as const;\n",
  );
  await writeFile(
    path.join(component, 'nested-type-only.ts'),
    "export type NestedTypeOnly = 'typeOnly';\n",
  );
  await writeFile(
    path.join(component, 'runtime-export.ts'),
    "export interface RuntimeExportShape {}\nexport const RUNTIME_EXPORT_KEYS = { label: 'runtimeExport' } as const;\n",
  );
  await writeFile(
    path.join(component, 'side-effect.ts'),
    "export const SIDE_EFFECT_KEYS = { label: 'sideEffect' } as const;\n",
  );

  const result = await generateDefaultStringSlices({ packageDir: graphFixture, write: true, exclusions: {} });
  assert.equal(result.usedKeyCount, 4, 'type-only dependency edges must not enter runtime slices');
  const generated = await readFile(path.join(internal, 'default-strings/forms.generated.ts'), 'utf8');
  assert.match(generated, /LYRA_DEFAULT_direct/);
  assert.match(generated, /LYRA_DEFAULT_runtimeImport/);
  assert.match(generated, /LYRA_DEFAULT_runtimeExport/);
  assert.match(generated, /LYRA_DEFAULT_sideEffect/);
  assert.doesNotMatch(generated, /LYRA_DEFAULT_typeOnly/);
} finally {
  await rm(graphFixture, { recursive: true, force: true });
}

// A sibling helper the class loads lazily still localizes through its host, so its keys belong to
// the host's slice; a lazily loaded class or registration module keeps its own slice.
const lazyCatalog = `
type Key = 'eager' | 'lazyHelper' | 'lazyClass';
const DEFAULT_STRINGS: Record<Key, string> = { eager: 'Eager', lazyHelper: 'Lazy helper', lazyClass: 'Lazy class' };
`;
const lazyFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-lazy-'));
try {
  const internal = path.join(lazyFixture, 'src', 'internal');
  const component = path.join(lazyFixture, 'src', 'components', 'data', 'lazy-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(component, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), lazyCatalog);
  await writeFile(
    path.join(component, 'lazy-sample.class.ts'),
    `export class LyraLazySample extends LyraElement {
  private view?: typeof import('./lazy-view.js');
  async load() {
    this.view = await import('./lazy-view.js');
    await import('./lazy-other.class.js');
  }
  render() {
    return this.localize('eager') + (this.view?.label(this) ?? '');
  }
}
`,
  );
  await writeFile(
    path.join(component, 'lazy-view.ts'),
    "export const label = (h: { localize(key: string): string }) => h.localize('lazyHelper');\n",
  );
  await writeFile(
    path.join(component, 'lazy-other.class.ts'),
    "export class LyraLazyOther extends LyraElement { render() { return this.localize('lazyClass'); } }\n",
  );
  await generateDefaultStringSlices({ packageDir: lazyFixture, write: true, exclusions: {} });
  const sample = await readFile(path.join(component, 'lazy-sample.class.ts'), 'utf8');
  assert.match(sample, /lazyHelper: LYRA_DEFAULT_lazyHelper/, 'a lazily loaded sibling helper keeps its keys in the host slice');
  assert.doesNotMatch(sample, /lazyClass: LYRA_DEFAULT_lazyClass/, 'a lazily loaded class owns its own slice');
} finally {
  await rm(lazyFixture, { recursive: true, force: true });
}

// reachableCatalogKeys() must only treat a literal as a localize() key when it is the actual
// argument of a this.localize(...)/resolveLyraString(...) call -- never merely a string literal
// that textually collides with a catalog key name (a type-union member, an object-literal tag, a
// Lit `changed.has('propName')` check, ...). The ternary-operand pattern this repo actually uses
// (`this.localize(expanded ? 'a' : 'b')`) and a direct resolveLyraString(...) call must still be
// detected.
const falsePositiveCatalog = `
type Key = 'copy' | 'loading' | 'open' | 'search' | 'remove' | 'date' | 'jsonCollapseLabel' | 'jsonExpandLabel' | 'directResolve' | 'nestedLabel';
const DEFAULT_STRINGS: Record<Key, string> = {
  copy: 'Copy',
  loading: 'Loading',
  open: 'Open',
  search: 'Search',
  remove: 'Remove',
  date: 'Date',
  jsonCollapseLabel: 'Collapse',
  jsonExpandLabel: 'Expand',
  directResolve: 'Direct resolve',
  nestedLabel: 'Nested',
};
`;
const falsePositiveFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-false-positive-'));
try {
  const internal = path.join(falsePositiveFixture, 'src', 'internal');
  const component = path.join(falsePositiveFixture, 'src', 'components', 'utility', 'false-positive-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(component, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), falsePositiveCatalog);
  await writeFile(
    path.join(component, 'false-positive-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveLyraString } from '../../../internal/localization-runtime.js';

// A union member that textually collides with a catalog key name (copy-button.class.ts's
// LyraCopyButtonTooltip does this for 'copy').
export type LyraFalsePositiveSampleTooltip = 'full' | 'copy' | 'none';

// A discriminated-union tag colliding with a catalog key name (icon.class.ts's IconFetchState
// does this for 'loading').
interface FetchState {
  kind: 'idle' | 'loading' | 'done';
}

export class LyraFalsePositiveSample extends LyraElement {
  private fetchState: FetchState = { kind: 'loading' };

  // Lit changed.has()/changed.get() property checks colliding with catalog key names
  // (export-button.class.ts's 'loading'/'open', json-viewer.class.ts's 'search',
  // relative-time.class.ts's 'date').
  protected override updated(changed: Map<string, unknown>): void {
    if (changed.has('loading') || changed.get('open') || changed.has('search') || changed.has('date')) {
      // no-op: exercising the collision, not a real localize() argument
    }
  }

  // A diff-line-type discriminator colliding with a catalog key name (diff-view.class.ts's
  // op.type === 'remove').
  private marker(op: { type: 'add' | 'remove' }): string {
    return op.type === 'remove' ? '-' : '+';
  }

  render() {
    const expanded = true;
    const direct = resolveLyraString(this, 'directResolve', this.strings, undefined, undefined, undefined);
    return direct + this.localize(expanded ? 'jsonCollapseLabel' : 'jsonExpandLabel', undefined, { label: 'x' }) +
      this.localize(direct ? (expanded ? 'nestedLabel' : 'jsonExpandLabel') : 'jsonCollapseLabel');
  }
}
`,
  );
  const result = await generateDefaultStringSlices({
    packageDir: falsePositiveFixture,
    write: true,
    exclusions: {},
  });
  const generated = await readFile(path.join(internal, 'default-strings/utility.generated.ts'), 'utf8');
  assert.doesNotMatch(generated, /LYRA_DEFAULT_copy\b/, 'a type-union member must not be treated as a localize() key');
  assert.doesNotMatch(generated, /LYRA_DEFAULT_loading\b/, 'a discriminated-union tag must not be treated as a localize() key');
  assert.doesNotMatch(generated, /LYRA_DEFAULT_open\b/, 'a changed.get() literal must not be treated as a localize() key');
  assert.doesNotMatch(generated, /LYRA_DEFAULT_search\b/, 'a changed.has() literal must not be treated as a localize() key');
  assert.doesNotMatch(generated, /LYRA_DEFAULT_remove\b/, 'a diff-line-type discriminator must not be treated as a localize() key');
  assert.doesNotMatch(generated, /LYRA_DEFAULT_date\b/, 'a changed.has() literal must not be treated as a localize() key');
  assert.match(generated, /LYRA_DEFAULT_directResolve/, 'a real resolveLyraString(...) call must still be detected');
  assert.match(generated, /LYRA_DEFAULT_jsonCollapseLabel/, 'a ternary operand of this.localize(...) must still be detected');
  assert.match(generated, /LYRA_DEFAULT_jsonExpandLabel/, 'a ternary operand of this.localize(...) must still be detected');
  assert.match(generated, /LYRA_DEFAULT_nestedLabel/, 'a parenthesised nested ternary operand of this.localize(...) must be detected');
  assert.equal(result.usedKeyCount, 4, 'only the 4 real localize()/resolveLyraString() keys must be reachable');
} finally {
  await rm(falsePositiveFixture, { recursive: true, force: true });
}


// A helper module reached through the import graph must NOT leak literals that merely collide with
// catalog key names (internal/a11y.ts -> accessibility-visibility.ts's `visibility === 'collapse'`,
// `localName !== 'details'`, `hasAttribute('open')` did exactly this for lr-typing-indicator, which
// only ever localizes `thinking`). The broad literal walk is reserved for the one shape that
// genuinely hides its key from the call expression -- a dynamic argument like
// `this.localize(FILE_SIZE_UNIT_KEYS[unit])` -- and must still work there.
const helperCatalog = `
type Key = 'collapse' | 'details' | 'open' | 'thinking' | 'byteUnitKb' | 'byteUnitMb';
const DEFAULT_STRINGS: Record<Key, string> = {
  collapse: 'Collapse',
  details: 'Details',
  open: 'Open',
  thinking: 'Thinking',
  byteUnitKb: 'KB',
  byteUnitMb: 'MB',
};
`;
const helperFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-helper-'));
try {
  const internal = path.join(helperFixture, 'src', 'internal');
  const staticOnly = path.join(helperFixture, 'src', 'components', 'utility', 'static-key-sample');
  const dynamicOnly = path.join(helperFixture, 'src', 'components', 'utility', 'dynamic-key-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(staticOnly, { recursive: true });
  await mkdir(dynamicOnly, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), helperCatalog);

  // A pure a11y-style helper with incidental literals and no localize() call of its own.
  await writeFile(
    path.join(internal, 'visibility-helper.ts'),
    `export function isHidden(visibility: string): boolean {
  return visibility === 'hidden' || visibility === 'collapse';
}
export function isOpenDetails(el: Element): boolean {
  return el.localName === 'details' && el.hasAttribute('open');
}
`,
  );
  // A real runtime key map, consumed only through a dynamic subscript.
  await writeFile(
    path.join(internal, 'byte-units.ts'),
    `export const BYTE_UNIT_KEYS: Record<string, string> = { kb: 'byteUnitKb', mb: 'byteUnitMb' };
`,
  );

  await writeFile(
    path.join(staticOnly, 'static-key-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';
import { isHidden, isOpenDetails } from '../../../internal/visibility-helper.js';

export class LyraStaticKeySample extends LyraElement {
  render() {
    void isHidden('visible');
    void isOpenDetails(this);
    return this.localize('thinking');
  }
}
`,
  );
  await writeFile(
    path.join(dynamicOnly, 'dynamic-key-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';
import { BYTE_UNIT_KEYS } from '../../../internal/byte-units.js';

export class LyraDynamicKeySample extends LyraElement {
  render() {
    const unit = 'kb';
    return this.localize(BYTE_UNIT_KEYS[unit]!);
  }
}
`,
  );

  await generateDefaultStringSlices({ packageDir: helperFixture, write: true, exclusions: {} });
  const staticSlice = await readFile(path.join(staticOnly, 'static-key-sample.class.ts'), 'utf8');
  const dynamicSlice = await readFile(path.join(dynamicOnly, 'dynamic-key-sample.class.ts'), 'utf8');

  for (const phantom of ['collapse', 'details', 'open']) {
    assert.doesNotMatch(
      staticSlice,
      new RegExp(`LYRA_DEFAULT_${phantom}\\b`),
      `a helper module's incidental '${phantom}' literal must not become a reachable key`,
    );
  }
  assert.match(staticSlice, /LYRA_DEFAULT_thinking\b/, 'the one real localize() key is still detected');

  // The dynamic-subscript case still pulls the whole key map in, from the helper that declares it.
  assert.match(dynamicSlice, /LYRA_DEFAULT_byteUnitKb\b/, 'a dynamic localize() key map is still reachable');
  assert.match(dynamicSlice, /LYRA_DEFAULT_byteUnitMb\b/, 'a dynamic localize() key map is still reachable');
} finally {
  await rm(helperFixture, { recursive: true, force: true });
}


// A key read from a decorated state field whose module-local type closes the property to string
// literals (lr-qr-code's `this.localize(this.loadState.key)`) resolves to exactly those literals,
// instead of opening the graph and admitting a helper's incidental 'collapse'/'details' literals.
const typedFieldCatalog = `
type Key = 'collapse' | 'details' | 'sampleMissing' | 'sampleFailed' | 'sampleStatus';
const DEFAULT_STRINGS: Record<Key, string> = {
  collapse: 'Collapse',
  details: 'Details',
  sampleMissing: 'Missing',
  sampleFailed: 'Failed',
  sampleStatus: 'Status',
};
`;
const typedFieldFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-typed-field-'));
try {
  const internal = path.join(typedFieldFixture, 'src', 'internal');
  const component = path.join(typedFieldFixture, 'src', 'components', 'utility', 'typed-field-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(component, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), typedFieldCatalog);
  await writeFile(
    path.join(internal, 'visibility-helper.ts'),
    `export const isCollapsed = (value: string): boolean => value === 'collapse' || value === 'details';
`,
  );
  await writeFile(
    path.join(component, 'typed-field-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';
import { isCollapsed } from '../../../internal/visibility-helper.js';

type FailureKey = 'sampleMissing' | 'sampleFailed';
type SampleState = { kind: 'idle' } | { kind: 'error'; key: FailureKey };
interface Status { label: 'sampleStatus' }

export class LyraTypedFieldSample extends LyraElement {
  @state() private sampleState: SampleState = { kind: 'idle' };
  @state() status: Status = { label: 'sampleStatus' };
  render() {
    void isCollapsed('open');
    return this.sampleState.kind === 'error' ? this.localize(this.sampleState.key) : this.localize(this.status.label);
  }
}
`,
  );
  await generateDefaultStringSlices({ packageDir: typedFieldFixture, write: true, exclusions: {} });
  const slice = await readFile(path.join(component, 'typed-field-sample.class.ts'), 'utf8');
  for (const key of ['sampleMissing', 'sampleFailed', 'sampleStatus']) {
    assert.match(slice, new RegExp(`LYRA_DEFAULT_${key}\\b`), `the typed field key '${key}' is reachable`);
  }
  for (const phantom of ['collapse', 'details']) {
    assert.doesNotMatch(slice, new RegExp(`LYRA_DEFAULT_${phantom}\\b`), `a closed typed key keeps '${phantom}' out`);
  }
} finally {
  await rm(typedFieldFixture, { recursive: true, force: true });
}

// A class that hands a `localize` forwarder to an imported controller, passes one where a helper
// names its parameter `localize`, reads an imported key map, and annotates a forwarder parameter
// with an imported closed union attributes each key to the module that localizes it. The graph
// stays closed, so a helper's incidental 'collapse' literal never enters the slice. A forwarder
// handed over under any other name stays open and keeps the conservative walk.
const linkedCatalog = `
type Key = 'collapse' | 'sampleReason' | 'sampleControllerLiteral' | 'sampleCount' | 'sampleTyped' | 'sampleTypedOther';
const DEFAULT_STRINGS: Record<Key, string> = {
  collapse: 'Collapse',
  sampleReason: 'Reason',
  sampleControllerLiteral: 'Controller',
  sampleCount: '{count} items',
  sampleTyped: 'Typed',
  sampleTypedOther: 'Typed other',
};
`;
const linkedFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-linked-'));
try {
  const internal = path.join(linkedFixture, 'src', 'internal');
  const linkedDir = path.join(linkedFixture, 'src', 'components', 'utility', 'linked-sample');
  const openDir = path.join(linkedFixture, 'src', 'components', 'utility', 'renamed-forwarder-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(linkedDir, { recursive: true });
  await mkdir(openDir, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), linkedCatalog);
  await writeFile(path.join(internal, 'visibility-helper.ts'),
    `export const isCollapsed = (value: string): boolean => value === 'collapse';\n`);
  await writeFile(path.join(internal, 'sample-keys.ts'), `export const SAMPLE_REASON = { lost: 'sampleReason' } as const;
export type SampleTypedKey = 'sampleTyped' | 'sampleTypedOther';
`);
  await writeFile(path.join(internal, 'sample-controller.ts'), `import { SAMPLE_REASON } from './sample-keys.js';
import { isCollapsed } from './visibility-helper.js';
export class SampleController {
  constructor(private readonly options: { localize: (key: string) => string }) {}
  text(reason: keyof typeof SAMPLE_REASON): string {
    void isCollapsed('open');
    return this.options.localize(SAMPLE_REASON[reason]) + this.options.localize('sampleControllerLiteral');
  }
}
export function sampleCountText(localize: (key: string, values: Record<string, number>) => string, count: number): string {
  return localize('sampleCount', { count });
}
`);
  await writeFile(path.join(linkedDir, 'linked-sample.class.ts'), `import { LyraElement } from '../../../internal/lyra-element.js';
import { SampleController, sampleCountText } from '../../../internal/sample-controller.js';
import { SAMPLE_REASON, type SampleTypedKey } from '../../../internal/sample-keys.js';

export class LyraLinkedSample extends LyraElement {
  private readonly controller = new SampleController({ localize: key => this.localize(key) });
  private readonly typedMessage = (key: SampleTypedKey) => this.localize(key);
  render() {
    return this.controller.text('lost') + sampleCountText((key, values) => this.localize(key, undefined, values), 2) +
      this.localize(SAMPLE_REASON.lost) + this.typedMessage('sampleTyped');
  }
}
`);
  await writeFile(path.join(openDir, 'renamed-forwarder-sample.class.ts'), `import { LyraElement } from '../../../internal/lyra-element.js';
import { SampleController } from '../../../internal/sample-controller.js';

export class LyraRenamedForwarderSample extends LyraElement {
  private readonly controller = new SampleController({ message: key => this.localize(key) } as never);
  render() { return this.controller.text('lost'); }
}
`);
  await generateDefaultStringSlices({ packageDir: linkedFixture, write: true, exclusions: {} });
  const linked = await readFile(path.join(linkedDir, 'linked-sample.class.ts'), 'utf8');
  for (const key of ['sampleReason', 'sampleControllerLiteral', 'sampleCount', 'sampleTyped', 'sampleTypedOther']) {
    assert.match(linked, new RegExp(`LYRA_DEFAULT_${key}\\b`), `the linked key '${key}' is reachable`);
  }
  assert.doesNotMatch(linked, /LYRA_DEFAULT_collapse\b/, 'a closed linked graph keeps the incidental literal out');
  const renamed = await readFile(path.join(openDir, 'renamed-forwarder-sample.class.ts'), 'utf8');
  assert.match(renamed, /LYRA_DEFAULT_collapse\b/, 'a forwarder under another name keeps the conservative walk');
  assert.match(renamed, /LYRA_DEFAULT_sampleControllerLiteral\b/, 'the receiving module still contributes its keys');
} finally {
  await rm(linkedFixture, { recursive: true, force: true });
}


// A key map feeding a dynamic localize() call very often lives in the CLASS FILE itself rather
// than a helper module (lr-citation-badge's STATUS_MESSAGE_KEY -> this.localize(key)). Restricting
// the broad literal walk to helper modules silently dropped every one of those messages, which
// renders the raw key name to the user.
const rootMapCatalog = `
type Key = 'statusHigh' | 'statusLow' | 'plainLabel';
const DEFAULT_STRINGS: Record<Key, string> = {
  statusHigh: 'High confidence',
  statusLow: 'Low confidence',
  plainLabel: 'Plain',
};
`;
const rootMapFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-root-map-'));
try {
  const internal = path.join(rootMapFixture, 'src', 'internal');
  const component = path.join(rootMapFixture, 'src', 'components', 'utility', 'root-map-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(component, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), rootMapCatalog);
  await writeFile(
    path.join(component, 'root-map-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';

// Module-level key map in the CLASS file, consumed only through a dynamic subscript.
const STATUS_MESSAGE_KEY: Record<string, string | null> = {
  none: null,
  high: 'statusHigh',
  low: 'statusLow',
};

export class LyraRootMapSample extends LyraElement {
  status = 'high';
  render() {
    const key = STATUS_MESSAGE_KEY[this.status];
    return (key ? this.localize(key) : '') + this.localize('plainLabel');
  }
}
`,
  );
  await generateDefaultStringSlices({ packageDir: rootMapFixture, write: true, exclusions: {} });
  const slice = await readFile(path.join(component, 'root-map-sample.class.ts'), 'utf8');
  assert.match(slice, /LYRA_DEFAULT_statusHigh\b/, 'a key map in the class file must be reachable through its dynamic call');
  assert.match(slice, /LYRA_DEFAULT_statusLow\b/, 'a key map in the class file must be reachable through its dynamic call');
  assert.match(slice, /LYRA_DEFAULT_plainLabel\b/, 'the literal key alongside it is still detected');
} finally {
  await rm(rootMapFixture, { recursive: true, force: true });
}

// A dynamic key that resolves entirely to a module-local map is closed: it adds exactly the map's
// keys and leaves the helper graph under the strict call-scoped walk. A key fed by a public field
// stays open, because a caller can assign it, and keeps the conservative whole-graph walk.
const closedMapCatalog = `
type Key = 'collapse' | 'statusHigh' | 'statusLow' | 'plainLabel';
const DEFAULT_STRINGS: Record<Key, string> = {
  collapse: 'Collapse',
  statusHigh: 'High confidence',
  statusLow: 'Low confidence',
  plainLabel: 'Plain',
};
`;
const closedMapFixture = await mkdtemp(path.join(tmpdir(), 'lyra-default-slice-closed-map-'));
try {
  const internal = path.join(closedMapFixture, 'src', 'internal');
  const closedDir = path.join(closedMapFixture, 'src', 'components', 'utility', 'closed-map-sample');
  const openDir = path.join(closedMapFixture, 'src', 'components', 'utility', 'open-field-sample');
  await mkdir(internal, { recursive: true });
  await mkdir(closedDir, { recursive: true });
  await mkdir(openDir, { recursive: true });
  await writeFile(path.join(internal, 'localization.ts'), closedMapCatalog);
  await writeFile(path.join(internal, 'visibility-helper.ts'),
    `export const isCollapsed = (value: string): boolean => value === 'collapse';\n`);
  await writeFile(
    path.join(closedDir, 'closed-map-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';
import { isCollapsed } from '../../../internal/visibility-helper.js';

const STATUS_KEY = { high: 'statusHigh', low: 'statusLow' } as const;

export class LyraClosedMapSample extends LyraElement {
  private readonly level: keyof typeof STATUS_KEY = 'high';
  private message(key: (typeof STATUS_KEY)[keyof typeof STATUS_KEY]): string {
    return this.localize(key);
  }
  render() {
    void isCollapsed('open');
    return this.localize(STATUS_KEY[this.level]) + this.message(STATUS_KEY.low) + this.localize('plainLabel');
  }
}
`,
  );
  await writeFile(
    path.join(openDir, 'open-field-sample.class.ts'),
    `import { LyraElement } from '../../../internal/lyra-element.js';
import { isCollapsed } from '../../../internal/visibility-helper.js';

export class LyraOpenFieldSample extends LyraElement {
  labelKey = 'statusHigh';
  render() {
    void isCollapsed('open');
    return this.localize(this.labelKey);
  }
}
`,
  );
  await generateDefaultStringSlices({ packageDir: closedMapFixture, write: true, exclusions: {} });
  const closedSlice = await readFile(path.join(closedDir, 'closed-map-sample.class.ts'), 'utf8');
  const openSlice = await readFile(path.join(openDir, 'open-field-sample.class.ts'), 'utf8');
  assert.match(closedSlice, /LYRA_DEFAULT_statusHigh\b/, 'a closed local key map stays reachable');
  assert.match(closedSlice, /LYRA_DEFAULT_statusLow\b/, 'a closed local key map stays reachable');
  assert.match(closedSlice, /LYRA_DEFAULT_plainLabel\b/, 'the literal key alongside it is still detected');
  assert.doesNotMatch(closedSlice, /LYRA_DEFAULT_collapse\b/,
    'a closed dynamic key must not reopen the broad walk over incidental helper literals');
  assert.match(openSlice, /LYRA_DEFAULT_statusHigh\b/, 'a public-field key keeps its literal default reachable');
  assert.match(openSlice, /LYRA_DEFAULT_collapse\b/, 'a public-field key keeps the conservative whole-graph walk');
} finally {
  await rm(closedMapFixture, { recursive: true, force: true });
}

// A small number of component graphs intentionally import broad helper modules whose unrelated
// localization lookups or catalog-shaped literals cannot be distinguished by the conservative
// graph walk. Keep those proven false positives out of the owning component slices without
// weakening dynamic-key discovery for the keys the components really resolve.
const configuredFalsePositiveCatalog = `
type Key =
  | 'clear'
  | 'collapse'
  | 'date'
  | 'details'
  | 'fieldRequired'
  | 'kbdEnterWord'
  | 'map'
  | 'navigation'
  | 'open'
  | 'progress'
  | 'radioRequired'
  | 'restore'
  | 'search'
  | 'select'
  | 'selectValueMissing'
  | 'timeInputHour';
const DEFAULT_STRINGS: Record<Key, string> = {
  clear: 'Clear',
  collapse: 'Collapse',
  date: 'Date',
  details: 'Details',
  fieldRequired: 'This field is required.',
  kbdEnterWord: 'Enter',
  map: 'Map',
  navigation: 'Navigation',
  open: 'Open',
  progress: 'Progress',
  radioRequired: 'Select an option.',
  restore: 'Restore',
  search: 'Search',
  select: 'Select',
  selectValueMissing: 'Select an option.',
  timeInputHour: 'Hour',
};
`;
const configuredFalsePositiveFixture = await mkdtemp(
  path.join(tmpdir(), 'lyra-default-slice-configured-false-positive-'),
);
try {
  const internal = path.join(configuredFalsePositiveFixture, 'src', 'internal');
  const select = path.join(configuredFalsePositiveFixture, 'src', 'components', 'forms', 'select');
  const radio = path.join(configuredFalsePositiveFixture, 'src', 'components', 'forms', 'radio');
  const input = path.join(configuredFalsePositiveFixture, 'src', 'components', 'forms', 'input');
  const kbd = path.join(configuredFalsePositiveFixture, 'src', 'components', 'overlays', 'kbd');
  await Promise.all([
    mkdir(internal, { recursive: true }),
    mkdir(select, { recursive: true }),
    mkdir(radio, { recursive: true }),
    mkdir(input, { recursive: true }),
    mkdir(kbd, { recursive: true }),
  ]);
  await writeFile(path.join(internal, 'localization.ts'), configuredFalsePositiveCatalog);
  await writeFile(
    path.join(internal, 'form-associated.ts'),
    `export function unrelatedMixinLookup(host: unknown): string {
  return resolveLyraString(host, 'fieldRequired');
}
export function attachInternalsSafely(): void {}
`,
  );
  await writeFile(
    path.join(internal, 'time-incidental.ts'),
    `export const incidental = [
  'collapse', 'date', 'details', 'map', 'navigation',
  'open', 'progress', 'restore', 'search', 'select',
];
`,
  );
  await writeFile(
    path.join(internal, 'kbd-incidental.ts'),
    `export const incidental = [
  'collapse', 'details', 'map', 'open',
];
`,
  );
  await writeFile(
    path.join(select, 'select.class.ts'),
    `import { attachInternalsSafely } from '../../../internal/form-associated.js';
export class LyraSelect extends LyraElement {
  render() {
    attachInternalsSafely();
    return this.localize('selectValueMissing');
  }
}
`,
  );
  await writeFile(
    path.join(radio, 'radio.class.ts'),
    `import { attachInternalsSafely } from '../../../internal/form-associated.js';
export class LyraRadio extends LyraElement {
  render() {
    attachInternalsSafely();
    return this.localize('radioRequired');
  }
}
`,
  );
  await writeFile(
    path.join(radio, 'radio-group.class.ts'),
    `import { attachInternalsSafely } from '../../../internal/form-associated.js';
export class LyraRadioGroup extends LyraElement {
  render() {
    attachInternalsSafely();
    return this.localize('radioRequired');
  }
}
`,
  );
  await writeFile(
    path.join(radio, 'radio-button.class.ts'),
    `import { LyraRadio } from './radio.class.js';
export class LyraRadioButton extends LyraRadio {}
`,
  );
  await writeFile(
    path.join(input, 'time-input.class.ts'),
    `import { incidental } from '../../../internal/time-incidental.js';
export class LyraTimeInput extends LyraElement {
  render(name: string) {
    void incidental;
    const keys: Record<string, string> = { hour: 'timeInputHour' };
    return this.localize(keys[name]!) + this.localize('clear');
  }
}
`,
  );
  await writeFile(
    path.join(kbd, 'kbd.class.ts'),
    `import { incidental } from '../../../internal/kbd-incidental.js';
const NAMED_KEY_LABELS = { enter: { wordKey: 'kbdEnterWord' } } as const;
function resolveKbd(localize: (key: string) => string): string {
  const named = NAMED_KEY_LABELS.enter;
  const resolve = (key: string): string => localize(key);
  return resolve(named.wordKey);
}
export class LyraKbd extends LyraElement {
  render() {
    void incidental;
    return resolveKbd((key) => this.localize(key));
  }
}
`,
  );

  // This case DOES exercise the real exclusion list -- the fixture mirrors the real source paths
  // (forms/radio, forms/input) precisely so the shipped entries apply to it. But the
  // list also covers components this fixture does not contain, and validateConfiguredExclusions
  // fails closed on an entry it cannot find, so pass only the subset whose paths exist here. That
  // keeps the stale-entry guard armed for everything the fixture does model, without pinning the
  // fixture to every component that ever earns an exclusion.
  const fixtureExclusions = Object.fromEntries(
    Object.entries(DEFAULT_STRING_SLICE_EXCLUSIONS).filter(([file]) =>
      existsSync(path.join(configuredFalsePositiveFixture, file)),
    ),
  );
  await generateDefaultStringSlices({
    packageDir: configuredFalsePositiveFixture,
    write: true,
    exclusions: fixtureExclusions,
  });
  const slices = new Map(await Promise.all([
    ['select', path.join(select, 'select.class.ts')],
    ['radio', path.join(radio, 'radio.class.ts')],
    ['radioGroup', path.join(radio, 'radio-group.class.ts')],
    ['radioButton', path.join(radio, 'radio-button.class.ts')],
    ['timeInput', path.join(input, 'time-input.class.ts')],
    ['kbd', path.join(kbd, 'kbd.class.ts')],
  ].map(async ([name, file]) => [name, await readFile(file, 'utf8')])));

  assert.match(slices.get('select'), /LYRA_DEFAULT_selectValueMissing\b/);
  assert.match(slices.get('select'), /LYRA_DEFAULT_fieldRequired\b/,
    'select retains the required cue now that it resolves that message directly');
  assert.match(slices.get('radio'), /LYRA_DEFAULT_radioRequired\b/);
  assert.doesNotMatch(slices.get('radio'), /LYRA_DEFAULT_fieldRequired\b/);
  assert.match(slices.get('radioGroup'), /LYRA_DEFAULT_radioRequired\b/);
  assert.doesNotMatch(slices.get('radioGroup'), /LYRA_DEFAULT_fieldRequired\b/);
  assert.doesNotMatch(
    slices.get('radioButton'),
    /LYRA_DEFAULT_/,
    'the subclass inherits its parent slice and owns no localize call',
  );
  assert.match(slices.get('timeInput'), /LYRA_DEFAULT_clear\b/);
  assert.match(slices.get('timeInput'), /LYRA_DEFAULT_timeInputHour\b/);
  for (const key of [
    'collapse', 'date', 'details', 'map', 'navigation',
    'open', 'progress', 'restore', 'search', 'select',
  ]) {
    assert.doesNotMatch(slices.get('timeInput'), new RegExp(`LYRA_DEFAULT_${key}\\b`));
  }
  assert.match(slices.get('kbd'), /LYRA_DEFAULT_kbdEnterWord\b/);
  for (const key of [
    'collapse', 'details', 'map', 'navigation', 'open', 'search', 'select',
  ]) {
    assert.doesNotMatch(slices.get('kbd'), new RegExp(`LYRA_DEFAULT_${key}\\b`));
  }
  const checked = await generateDefaultStringSlices({
    packageDir: configuredFalsePositiveFixture,
    write: false,
    exclusions: fixtureExclusions,
  });
  assert.equal(checked.rewrittenFileCount, 0, 'the configured target slices stay clean in check mode');
  assert.equal(checked.generatedChanged, false, 'the configured target catalog stays clean in check mode');

  const selectFile = path.join(select, 'select.class.ts');
  const cleanSelect = slices.get('select');
  const staleSelect = cleanSelect.replace(
    '    selectValueMissing: LYRA_DEFAULT_selectValueMissing,\n',
    '',
  );
  assert.notEqual(staleSelect, cleanSelect, 'the concurrency fixture must begin with a stale slice');
  await writeFile(selectFile, staleSelect);
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      write: true,
      exclusions: fixtureExclusions,
      beforeWrite: async () => {
        await writeFile(selectFile, `${staleSelect}\n// Concurrent authored edit.\n`);
      },
    }),
    /select\.class\.ts changed while default-string slices were being generated; refusing to overwrite it/,
    'write mode must reject a file changed after its source snapshot was read',
  );
  assert.match(
    await readFile(selectFile, 'utf8'),
    /Concurrent authored edit/,
    'the concurrent authored edit must survive the rejected write',
  );
  await generateDefaultStringSlices({
    packageDir: configuredFalsePositiveFixture,
    write: true,
    exclusions: fixtureExclusions,
  });

  const cleanSelectAfterTargetRace = await readFile(selectFile, 'utf8');
  const staleSelectForGraphRace = cleanSelectAfterTargetRace.replace(
    '    selectValueMissing: LYRA_DEFAULT_selectValueMissing,\n',
    '',
  );
  const radioFile = path.join(radio, 'radio.class.ts');
  const cleanRadio = await readFile(radioFile, 'utf8');
  await writeFile(selectFile, staleSelectForGraphRace);
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      write: true,
      exclusions: fixtureExclusions,
      beforeWrite: async () => {
        await writeFile(radioFile, `${cleanRadio}\n// Concurrent clean-graph edit.\n`);
      },
    }),
    /radio\.class\.ts changed while default-string slices were being generated; refusing to overwrite it/,
    'write mode must reject a clean graph source changed after its snapshot was read',
  );
  assert.equal(
    await readFile(selectFile, 'utf8'),
    staleSelectForGraphRace,
    'no pending output may be written when another scanned source changes',
  );
  assert.match(
    await readFile(radioFile, 'utf8'),
    /Concurrent clean-graph edit/,
    'the concurrent clean-graph edit must survive the rejected write',
  );
  await generateDefaultStringSlices({
    packageDir: configuredFalsePositiveFixture,
    write: true,
    exclusions: fixtureExclusions,
  });

  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/select.class.ts': ['selectValueMissing'],
      },
    }),
    /selectValueMissing is now used by a literal localize\(\)\/resolveLyraString\(\) call/,
    'an exclusion must fail closed if the owning class starts localizing that key directly',
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/input/time-input.class.ts': ['timeInputHour'],
      },
    }),
    /timeInputHour is now used by a dynamic localize\(\) flow/,
    'an exclusion must reject a key reached through a local dynamic key map',
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/overlays/kbd/kbd.class.ts': ['kbdEnterWord'],
      },
    }),
    /kbdEnterWord is now used by a dynamic localize\(\) flow/,
    'an exclusion must reject a key reached through a local callback and nested key map',
  );
  const selectBeforeClassField = await readFile(selectFile, 'utf8');
  const selectWithClassField = selectBeforeClassField.replace(
    'export class LyraSelect extends LyraElement {\n',
    `export class LyraSelect extends LyraElement {
  private readonly validationKeys = { missing: 'fieldRequired' } as const;
  validationMessage(name: 'missing'): string {
    return this.localize(this.validationKeys[name]);
  }
`,
  );
  assert.notEqual(
    selectWithClassField,
    selectBeforeClassField,
    'the class-field dynamic-flow fixture must be installed',
  );
  await writeFile(selectFile, selectWithClassField);
  try {
    await assert.rejects(
      generateDefaultStringSlices({
        packageDir: configuredFalsePositiveFixture,
        exclusions: {
          'src/components/forms/select/select.class.ts': ['fieldRequired'],
        },
      }),
      /fieldRequired is now used by a dynamic localize\(\) flow/,
      'an exclusion must reject a key reached through an owning-class field map',
    );
  } finally {
    await writeFile(selectFile, selectBeforeClassField);
  }
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/select.class.ts': ['clear'],
      },
    }),
    /clear is no longer discovered; remove the stale exclusion/,
    'an exclusion must fail closed once the conservative walk stops discovering it',
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/typo.class.ts': ['fieldRequired'],
      },
    }),
    /typo\.class\.ts: default-string slice exclusion target is not a discovered class file/,
    'a typo or deleted exclusion target must fail instead of silently persisting',
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/select.class.ts': ['fieldRequired'],
        'src/components/forms/radio/radio.class.ts': ['fieldRequired'],
      },
    }),
    /Default-string slice exclusion paths must be sorted/,
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/select.class.ts': [],
      },
    }),
    /default-string slice exclusions must be a non-empty array/,
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/select.class.ts': ['fieldRequired', 'fieldRequired'],
      },
    }),
    /default-string slice exclusions must be sorted and unique/,
  );
  await assert.rejects(
    generateDefaultStringSlices({
      packageDir: configuredFalsePositiveFixture,
      exclusions: {
        'src/components/forms/select/select.class.ts': ['notInCatalog'],
      },
    }),
    /excluded default-string key notInCatalog has no DEFAULT_STRINGS entry/,
  );
} finally {
  await rm(configuredFalsePositiveFixture, { recursive: true, force: true });
}

// The walk has always COMPUTED the orphaned-key set and the CLI has always ignored it, so a
// DEFAULT_STRINGS entry no component can reach shipped as a dead translated string in all ten
// locales (check-translations.mjs enforces key parity in both directions) with no gate anywhere.
{
  const clean = {
    classFileCount: 3,
    rewrittenFileCount: 0,
    usedKeyCount: 2,
    unusedKeys: [],
    generatedChanged: false,
  };
  assert.deepEqual(generationFailures(clean), [], 'a clean, orphan-free run must not fail');

  const orphaned = { ...clean, unusedKeys: ['trendGoodSuffix', 'spanTokens'] };
  const checkFailures = generationFailures(orphaned);
  assert.equal(checkFailures.length, 1, 'an orphaned key must fail the check run');
  assert.match(checkFailures[0], /2 orphaned key\(s\)/);
  assert.match(checkFailures[0], /- trendGoodSuffix/);
  assert.match(checkFailures[0], /- spanTokens/);
  assert.match(
    checkFailures[0],
    /localization-types\.ts/,
    'the message must name every file the key has to be removed from',
  );

  // `--write` regenerates slices; it cannot delete a catalog entry, so it must still report.
  assert.equal(
    generationFailures(orphaned, { write: true }).length,
    1,
    'an orphaned key must fail in --write mode too, where it is most likely to be introduced',
  );

  // Staleness stays a separate, check-only failure, and the two are reported together.
  const staleAndOrphaned = { ...orphaned, rewrittenFileCount: 2, generatedChanged: true };
  assert.equal(generationFailures(staleAndOrphaned).length, 2);
  assert.equal(
    generationFailures(staleAndOrphaned, { write: true }).length,
    1,
    '--write fixes staleness by definition, so only the orphan survives',
  );
  assert.equal(generationFailures({ ...clean, generatedChanged: true }).length, 1);
}

const sharedClassFixture = await mkdtemp(path.join(tmpdir(), 'lyra-shared-class-slices-'));
try {
  const internal = path.join(sharedClassFixture, 'src', 'internal');
  const forms = path.join(sharedClassFixture, 'src', 'components', 'forms', 'input');
  const retrieval = path.join(sharedClassFixture, 'src', 'components', 'retrieval', 'search');
  await Promise.all([internal, forms, retrieval].map(directory => mkdir(directory, { recursive: true })));
  await writeFile(path.join(internal, 'localization.ts'), `
    const DEFAULT_STRINGS = { inputLabel: 'Text', showPassword: 'Show', hidePassword: 'Hide', matchMismatch: 'Mismatch', helperLabel: 'Helper' };
  `);
  await writeFile(path.join(forms, 'input-shared.ts'), `
    export class LyraInputShared extends LyraElement {
      render() { return this.localize('inputLabel') + this.localize('showPassword') + this.localize('hidePassword') + this.localize('matchMismatch'); }
    }
  `);
  await writeFile(path.join(forms, 'input.class.ts'), `
    import { LyraInputShared } from './input-shared.js';
    import { helperLabel } from './label-shared.js';
    export class LyraInput extends LyraInputShared { renderHelper() { return helperLabel(this.localize); } }
  `);
  await writeFile(path.join(forms, 'native-input.class.ts'), `
    import { LyraInputShared } from './input-shared.js';
    export class LyraNativeInput extends LyraInputShared {}
  `);
  await writeFile(path.join(forms, 'label-shared.ts'), `
    export function helperLabel(localize) { return localize('helperLabel'); }
  `);
  await writeFile(path.join(retrieval, 'search.class.ts'), `
    import '../../forms/input/input.class.js';
    import { helperLabel } from '../../forms/input/label-shared.js';
    export class LyraSearch extends LyraElement { render() { return helperLabel(this.localize); } }
  `);
  const index = await computeFamilyKeyIndex({ packageDir: sharedClassFixture, exclusions: {} });
  for (const key of ['inputLabel', 'showPassword', 'hidePassword', 'matchMismatch']) {
    assert.deepEqual([...index.keyToFamilies.get(key)].sort(), ['forms'], `${key} belongs to the shared input class, not its cross-family composers`);
  }
  assert.deepEqual([...index.keyToFamilies.get('helperLabel')].sort(), ['forms', 'retrieval'], 'ordinary shared helper functions retain cross-family reachability');
  await generateDefaultStringSlices({ packageDir: sharedClassFixture, write: true, exclusions: {} });
  const shared = await readFile(path.join(forms, 'input-shared.ts'), 'utf8');
  for (const key of ['inputLabel', 'showPassword', 'hidePassword', 'matchMismatch']) {
    assert.ok(shared.includes(`${key}: LYRA_DEFAULT_${key}`), `the shared class owns its generated ${key} fallback`);
  }
  assert.doesNotMatch(await readFile(path.join(retrieval, 'search.class.ts'), 'utf8'), /LYRA_DEFAULT_(?:inputLabel|showPassword|hidePassword|matchMismatch)/);
  assert.equal((await generateDefaultStringSlices({ packageDir: sharedClassFixture, exclusions: {} })).rewrittenFileCount, 0, 'shared class generation is idempotent');
} finally {
  await rm(sharedClassFixture, { recursive: true, force: true });
}

const inputFamilyIndex = await computeFamilyKeyIndex();
for (const key of ['inputLabel', 'showPassword', 'hidePassword', 'matchMismatch']) {
  assert.deepEqual([...inputFamilyIndex.keyToFamilies.get(key)].sort(), ['forms'], `the actual ${key} catalog entry remains forms-only`);
}

// Companion message ownership must be tied to real, matching source, not an orphan allowlist.
const companionFixture = await mkdtemp(path.join(tmpdir(), 'lyra-companion-strings-'));
try {
  const packageDir = path.join(companionFixture, 'ui');
  const companionDir = path.join(companionFixture, 'companion');
  const sampleDir = path.join(packageDir, 'src/components/conversation/sample');
  await Promise.all([path.join(packageDir, 'src/internal'), path.join(packageDir, 'scripts/fixtures'), sampleDir, companionDir].map(directory => mkdir(directory, { recursive: true })));
  await writeFile(path.join(packageDir, 'src/internal/localization.ts'), "const DEFAULT_STRINGS = { label: 'Label', companionEmpty: 'No content.' };\n");
  await writeFile(path.join(sampleDir, 'sample.class.ts'), "export class LyraSample extends LyraElement { render() { return this.localize('label'); } }\n");
  const sourceFile = path.join(companionDir, 'localization.ts');
  await writeFile(sourceFile, "export const COMPANION_STRINGS = Object.freeze({ companionEmpty: 'No content.' });\n");
  await writeFile(path.join(packageDir, 'scripts/fixtures/companion-localization.json'), JSON.stringify([{ source: '../companion/localization.ts', export: 'COMPANION_STRINGS', family: 'conversation' }]));
  const result = await generateDefaultStringSlices({ packageDir, write: true, exclusions: {} });
  assert.deepEqual(result.unusedKeys, [], 'a real companion message is not an orphan');
  const index = await computeFamilyKeyIndex({ packageDir, exclusions: {} });
  assert.deepEqual([...index.keyToFamilies.get('companionEmpty')], ['conversation']);
  assert.doesNotMatch(await readFile(path.join(sampleDir, 'sample.class.ts'), 'utf8'), /companionEmpty/, 'unrelated component default maps stay lean');
  const generatedFile = path.join(packageDir, 'src/internal/default-strings/conversation.generated.ts');
  assert.doesNotMatch(await readFile(generatedFile, 'utf8'), /LYRA_DEFAULT_companionEmpty/, 'companion-only messages do not emit unused core defaults');
  await writeFile(sourceFile, "export const COMPANION_STRINGS = Object.freeze({ companionEmpty: 'No content.', label: 'Label' });\n");
  await generateDefaultStringSlices({ packageDir, write: true, exclusions: {} });
  assert.match(await readFile(generatedFile, 'utf8'), /LYRA_DEFAULT_label/, 'a message used by UI and a companion still emits its core fallback');
  await writeFile(sourceFile, "export const COMPANION_STRINGS = Object.freeze({ companionEmpty: 'Changed without catalog update.' });\n");
  await assert.rejects(generateDefaultStringSlices({ packageDir, exclusions: {} }), /companion.*match|match.*companion/i);
} finally { await rm(companionFixture, { recursive: true, force: true }); }

const actualConversationDefaults = await readFile(new URL('../src/internal/default-strings/conversation.generated.ts', import.meta.url), 'utf8');
for (const key of ['genViewEmpty', 'genViewInvalid', 'genViewLoading', 'genViewLoadFailed', 'genViewInvalidState', 'genViewActionDenied', 'genViewConfirmationRequired']) {
  // The documented lyra-gen contract: every renderer message ships in the conversation slice. A
  // second owning family would route the key to the shared slice instead, so a component that
  // needs similar copy gets its own component-prefixed key rather than reusing a genView* one.
  assert.deepEqual([...(inputFamilyIndex.keyToFamilies.get(key) ?? [])], ['conversation'], `${key} is owned by the conversation family alone`);
  assert.doesNotMatch(actualConversationDefaults, new RegExp(`LYRA_DEFAULT_${key}\\b`), `${key} has no unused UI fallback export`);
}

console.log('per-component default-string slice generator tests passed.');
