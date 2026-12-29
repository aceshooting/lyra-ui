import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyReviewedExceptions, diffPublicApi, minimumRequiredBump, normalizePublicApi,
} from './public-api-diff.mjs';

// Semantic rules: a change is only breaking when a consumer can observe a loss. Each rule below is
// paired with the real break it must keep reporting.

function packageFixture(files, exports = { './sample.js': './dist/sample.js' }) {
  return normalizePublicApi({
    packageJson: { name: 'sample', version: '1.0.0', exports },
    manifest: { modules: [] },
    declarations: {
      files,
      packageFiles: Object.keys(files).flatMap((file) => [file, file.replace('.d.ts', '.js')]),
    },
  });
}

const bump = (before, after) => minimumRequiredBump(diffPublicApi(before, after));

function litFixture(own) {
  return packageFixture({
    'dist/sample.d.ts': `import { LitElement, type PropertyValues } from 'lit';
      export declare class Sample extends LitElement { value: string; ${own} }`,
  });
}

test('removing a redundant lifecycle override still inherited from LitElement is not breaking', () => {
  const plain = litFixture('');
  for (const own of [
    'protected updated(changed: PropertyValues): void;',
    'protected willUpdate(changed: PropertyValues): void;',
    'connectedCallback(): void; disconnectedCallback(): void;',
  ]) {
    assert.notEqual(bump(litFixture(own), plain), 'major', own);
    assert.notEqual(bump(plain, litFixture(own)), 'major', own);
  }
});

test('a removed member that no ancestor provides, or a changed override, stays breaking', () => {
  const plain = litFixture('');
  for (const own of [
    'refresh(): void;',
    'updated(changed: PropertyValues): void;',
    'protected updated(changed: PropertyValues): string;',
    'protected requestUpdateLater(): void;',
  ]) {
    assert.equal(bump(litFixture(own), plain), 'major', own);
  }
  assert.equal(bump(plain, litFixture('protected updated(changed: string): void;')), 'major');
});

function mixinFixture(own, mixinMembers = 'checked: boolean;', baseMembers = 'connectedCallback(): void; label: string;') {
  return packageFixture({
    'dist/base.d.ts': `export declare class Base { ${baseMembers} }
      export interface Mixin { ${mixinMembers} }`,
    'dist/sample.d.ts': `import { Base, type Mixin } from './base.js';
      declare const Sample_base: typeof Base & (new (...args: any[]) => Mixin);
      export declare class Sample extends Sample_base { ${own} }`,
  });
}

test('members inherited through a mixin constructor keep a removed override reachable', () => {
  assert.notEqual(bump(mixinFixture('connectedCallback(): void;'), mixinFixture('')), 'major');
  assert.notEqual(bump(mixinFixture('label: string;'), mixinFixture('')), 'major');
});

test('a mixin that redeclares the name, or one that cannot be resolved, keeps the removal breaking', () => {
  assert.equal(bump(
    mixinFixture('connectedCallback(): void;', 'connectedCallback(): void;'),
    mixinFixture('', 'connectedCallback(): void;'),
  ), 'major');
  const unresolved = (own) => packageFixture({
    'dist/base.d.ts': 'export declare class Base { connectedCallback(): void; }',
    'dist/sample.d.ts': `import { Base } from './base.js'; import type { Mixin } from 'elsewhere';
      declare const Sample_base: typeof Base & (new (...args: any[]) => Mixin);
      export declare class Sample extends Sample_base { ${own} }`,
  });
  assert.equal(bump(unresolved('connectedCallback(): void;'), unresolved('')), 'major');
});

test('an own field or accessor may give way to the same property of a mixin interface, and back', () => {
  const accessor = 'get checked(): boolean; set checked(value: boolean);';
  for (const own of ['checked: boolean;', accessor]) {
    assert.equal(bump(mixinFixture(own), mixinFixture('')), 'none', own);
    assert.equal(bump(mixinFixture(''), mixinFixture(own)), 'none', own);
  }
  for (const [mixin, base] of [
    ['checked: string;'], ['readonly checked: boolean;'], ['other: boolean;'],
    // The base class declares it too, so both kinds of override are no longer accepted.
    ['checked: boolean;', 'get checked(): boolean; set checked(value: boolean);'],
  ]) assert.equal(bump(mixinFixture(accessor, mixin, base), mixinFixture('', mixin, base)), 'major', `${mixin} ${base}`);
  assert.equal(bump(mixinFixture('checked: boolean;'), mixinFixture(accessor)), 'major');
  assert.equal(bump(mixinFixture(accessor), mixinFixture('checked: boolean;')), 'major');
});

function movedFieldFixture(own, base) {
  return packageFixture({
    'dist/base.d.ts': `export declare class Base { ${base} }`,
    'dist/sample.d.ts': `import { Base } from './base.js';
      export declare class Sample extends Base { ${own} }`,
  });
}

test('a field may move to a base class but not become an inherited accessor', () => {
  assert.equal(bump(
    movedFieldFixture('collapsed: boolean;', ''),
    movedFieldFixture('', 'get collapsed(): boolean; set collapsed(value: boolean);'),
  ), 'major');
  assert.notEqual(bump(
    movedFieldFixture('collapsed: boolean;', ''),
    movedFieldFixture('', 'collapsed: boolean;'),
  ), 'major');
});

test('an inherited replacement that is read-only, retyped or hidden stays breaking', () => {
  for (const base of [
    'get collapsed(): boolean;',
    'collapsed: string;',
    'protected collapsed: boolean;',
    'private collapsed;',
  ]) {
    assert.equal(bump(movedFieldFixture('collapsed: boolean;', ''), movedFieldFixture('', base)), 'major', base);
  }
});

test('an inherited member is projected only when its named types mean the same in both scopes', () => {
  const fixture = (own, derivedImport) => packageFixture({
    'dist/kinds.d.ts': "export type Strategy = 'a' | 'b';",
    'dist/other.d.ts': "export type Strategy = 'z';",
    'dist/base.d.ts': `import type { Strategy } from './kinds.js';
      export declare class Base { protected moved(next: Strategy): void; }`,
    'dist/sample.d.ts': `import { Base } from './base.js'; import type { Strategy } from '${derivedImport}';
      export declare class Sample extends Base { ${own} }`,
  });
  const own = 'protected moved(next: Strategy): void;';
  assert.notEqual(bump(fixture(own, './kinds.js'), fixture('', './kinds.js')), 'major');
  assert.equal(bump(fixture(own, './other.js'), fixture('', './other.js')), 'major');
});

function eventFixture(detail) {
  return packageFixture({
    'dist/sample.d.ts': `export interface Base { id: string; }
      export interface SampleEventMap { 'lr-sample': CustomEvent<${detail}>; }`,
  });
}

test('an optional event-detail field added beside an intersection member is minor', () => {
  assert.equal(bump(eventFixture('Base & { args?: unknown }'),
    eventFixture('Base & { args?: unknown; waitUntil?: number }')), 'minor');
});

test('a required event-detail field, a removed one or a changed one stays breaking', () => {
  const before = eventFixture('Base & { args?: unknown }');
  for (const detail of [
    'Base & { args?: unknown; waitUntil: number }',
    'Base & {}',
    'Base & { args?: string }',
    '{ args?: unknown; waitUntil?: number }',
  ]) {
    assert.equal(bump(before, eventFixture(detail)), 'major', detail);
  }
});

function aliasFixture(field, extra = '') {
  return packageFixture({
    'dist/sample.d.ts': `${extra}
      export interface Detail { readonly via: ${field}; }`,
  });
}

test('extracting an alias for an identical union is not a change', () => {
  const changes = diffPublicApi(aliasFixture("'back' | 'goto' | 'next'"),
    aliasFixture('Navigation', "type Navigation = 'next' | 'back' | 'goto';"));
  assert.notEqual(minimumRequiredBump(changes), 'major');
  assert.ok(changes.every((change) => change.bump !== 'major'));
});

test('an extracted alias that narrows, or one that is ambiguous, stays breaking', () => {
  assert.equal(bump(aliasFixture("'back' | 'goto' | 'next'"),
    aliasFixture('Navigation', "type Navigation = 'back' | 'next';")), 'major');
  const ambiguous = packageFixture({
    'dist/sample.d.ts': `import type { Navigation } from './a.js';
      export interface Detail { readonly via: Navigation; }`,
    'dist/a.d.ts': "export type Navigation = 'back' | 'goto' | 'next';",
    'dist/b.d.ts': "export type Navigation = 'other';",
    'dist/c.d.ts': "export type { Navigation as Other } from './b.js';",
  }, { './sample.js': './dist/sample.js', './c.js': './dist/c.js' });
  assert.equal(bump(aliasFixture("'back' | 'goto' | 'next'"), ambiguous), 'major');
});

function unitsFixture(file, declarations) {
  return packageFixture({ 'dist/sample.d.ts': `export * from './${file}.js';`, [`dist/${file}.d.ts`]: declarations },
    { './sample.js': './dist/sample.js' });
}

test('a function moved to another module with an identically resolving signature is not breaking', () => {
  const before = unitsFixture('file-size', `declare const BYTE_UNITS: readonly ['B', 'KB'];
    export declare function formatSize(bytes: number, unit?: (typeof BYTE_UNITS)[number]): string;`);
  const after = unitsFixture('bytes', `declare const SIZE_UNITS: readonly ['B', 'KB'];
    export type SizeUnit = (typeof SIZE_UNITS)[number];
    export declare function formatSize(bytes: number, unit?: SizeUnit): string;`);
  assert.notEqual(bump(before, after), 'major');
});

test('a moved function whose resolved parameter or return type changed stays breaking', () => {
  const before = unitsFixture('file-size', `declare const BYTE_UNITS: readonly ['B', 'KB'];
    export declare function formatSize(bytes: number, unit?: (typeof BYTE_UNITS)[number]): string;`);
  for (const declarations of [
    `declare const SIZE_UNITS: readonly ['B'];
      export type SizeUnit = (typeof SIZE_UNITS)[number];
      export declare function formatSize(bytes: number, unit?: SizeUnit): string;`,
    `declare const SIZE_UNITS: readonly ['B', 'KB'];
      export type SizeUnit = (typeof SIZE_UNITS)[number];
      export declare function formatSize(bytes: number, unit: SizeUnit): string;`,
    `declare const SIZE_UNITS: readonly ['B', 'KB'];
      export type SizeUnit = (typeof SIZE_UNITS)[number];
      export declare function formatSize(bytes: number, unit?: SizeUnit): number;`,
  ]) {
    assert.equal(bump(before, unitsFixture('bytes', declarations)), 'major', declarations);
  }
});

function internalMoveFixture(file, hooks, retainOriginal = false) {
  const files = {
    'dist/sample.d.ts': `import type { Hooks } from './${file}.js';
      export declare function attach(hooks: Hooks): void;`,
    [`dist/${file}.d.ts`]: `export interface Hooks { ${hooks} }`,
  };
  if (!retainOriginal) return packageFixture(files);
  files['dist/anchor.d.ts'] = 'export interface Hooks { onAnchor(): void; }';
  return packageFixture(files, { './sample.js': './dist/sample.js', './anchor.js': './dist/anchor.js' });
}

test('an unexported declaration moved between internal modules is compared, not removed', () => {
  assert.notEqual(bump(internalMoveFixture('anchor', 'onAnchor(): void;'),
    internalMoveFixture('anchor-base', 'onAnchor(): void;')), 'major');
  assert.equal(bump(internalMoveFixture('anchor', 'onAnchor(): void;'),
    internalMoveFixture('anchor-base', 'onAnchor(): void; onMove?(): void;')), 'minor');
  // The caller of attach() creates the hooks, so it would have to add a required one.
  assert.equal(bump(internalMoveFixture('anchor', 'onAnchor(): void;'),
    internalMoveFixture('anchor-base', 'onAnchor(): void; onMove(): void;')), 'major');
});

test('a moved internal declaration that lost a member, or a rewiring to a surviving namesake, stays breaking', () => {
  assert.equal(bump(internalMoveFixture('anchor', 'onAnchor(): void; onMove(): void;'),
    internalMoveFixture('anchor-base', 'onAnchor(): void;')), 'major');
  // The original is still public, so pointing at a same-named declaration elsewhere is a rewiring.
  assert.equal(bump(packageFixture({
    'dist/sample.d.ts': `import type { Hooks } from './anchor.js';
      export declare function attach(hooks: Hooks): void;`,
    'dist/anchor.d.ts': 'export interface Hooks { onAnchor(): void; }',
  }, { './sample.js': './dist/sample.js', './anchor.js': './dist/anchor.js' }),
  internalMoveFixture('anchor-base', 'onAnchor(): void;', true)), 'major');
});

function heritageFixture(clause, own = '') {
  return packageFixture({
    'dist/sample.d.ts': `export interface PanelEventMap { 'lr-toggle': CustomEvent<string>; 'lr-open': CustomEvent<number>; 'lr-close': Event; }
      export interface SampleEventMap extends ${clause} { 'lr-select': Event; ${own} }`,
  });
}

test('interface heritage that omits a key the interface redeclares itself is not breaking', () => {
  assert.notEqual(bump(heritageFixture("Omit<PanelEventMap, 'lr-toggle'>", "'lr-toggle': CustomEvent<boolean>;"),
    heritageFixture("Omit<PanelEventMap, 'lr-toggle' | 'lr-open'>",
      "'lr-toggle': CustomEvent<boolean>; 'lr-open': CustomEvent<number>;")), 'major');
  assert.notEqual(bump(heritageFixture("Pick<PanelEventMap, 'lr-open'>"),
    heritageFixture("Pick<PanelEventMap, 'lr-open' | 'lr-close'>")), 'major');
});

test('an intersection of generics is not read as one generic with wider arguments', () => {
  const property = (type) => packageFixture({
    'dist/sample.d.ts': `export interface Options { value: ${type}; }`,
  });
  assert.equal(bump(property('Set<string>'), property('Set<string | number>')), 'minor');
  assert.equal(bump(property('Set<string> & Iterable<string>'), property('Set<string> & Iterable<string | number>')), 'major');
});

test('only a plain type reference has arguments that widen on their own', () => {
  const property = (type) => packageFixture({
    'dist/sample.d.ts': `export interface Options { value: ${type}; }`,
  });
  for (const [before, after] of [
    ['Alpha & Iterable<string>', 'Alpha & Iterable<string | number>'],
    ['keyof Box<string>', 'keyof Box<string | number>'],
    ['typeof create<string>', 'typeof create<string | number>'],
    ['() => Set<string>', '() => Set<string | number>'],
  ]) assert.equal(bump(property(before), property(after)), 'major', before);
  for (const name of ['Set', 'ns.Box', '$Box_1', "import('./box.js').Box", 'import("./box.js").ns.Box']) {
    assert.equal(bump(property(`${name}<string>`), property(`${name}<string | number>`)), 'minor', name);
  }
});

test('a base that gains its first type arguments is a specialization only under the same name', () => {
  const heritage = (clause) => packageFixture({
    'dist/sample.d.ts': `export interface Sample extends ${clause} { own: string; }`,
  });
  assert.equal(bump(heritage('ns.Base'), heritage('ns.Base<string>')), 'minor');
  assert.equal(bump(heritage('ns.Base'), heritage('ns.Other<string>')), 'major');
});

test('interface heritage that omits an inherited key nobody redeclares stays breaking', () => {
  assert.equal(bump(heritageFixture("Omit<PanelEventMap, 'lr-toggle'>"),
    heritageFixture("Omit<PanelEventMap, 'lr-toggle' | 'lr-open'>")), 'major');
  assert.equal(bump(heritageFixture("Pick<PanelEventMap, 'lr-open' | 'lr-close'>"),
    heritageFixture("Pick<PanelEventMap, 'lr-open'>")), 'major');
});

test('the generated framework map gaining its first event map is additive', () => {
  const snapshot = (events, eventNames) => packageFixture({
    'dist/framework-types.d.ts': [
      "export interface LyraSampleEventMap { 'lr-show': Event; }",
      `export interface LyraComponentTypeMap { 'lr-sample': { events: ${events}; eventNames: ${eventNames} } }`,
      "export type Consumer = LyraComponentTypeMap['lr-sample'];",
    ].join('\n'),
  }, { './framework-types': './dist/framework-types.js' });
  assert.equal(bump(snapshot('{}', 'never'), snapshot('LyraSampleEventMap', "'lr-show'")), 'minor');
  assert.equal(bump(snapshot('{ old: Event }', 'never'), snapshot('LyraSampleEventMap', "'lr-show'")), 'major');
  assert.equal(bump(snapshot('LyraSampleEventMap', "'lr-show'"), snapshot('{}', 'never')), 'major');
});

test('framework write overrides retain the original indexed property input', () => {
  const snapshot = (keys, overrides) => packageFixture({
    'dist/components/lr-sample.d.ts': 'export declare class Sample { get value(): string; set value(input: string); count: number; }',
    'dist/framework-types.d.ts': `
      import type { Sample } from './components/lr-sample.js';
      type LyraElementProperties<E, K extends keyof E, O extends object> = Partial<Omit<Pick<E, K>, keyof O> & O>;
      export interface LyraComponentTypeMap { 'lr-sample': {
        element: Sample; properties: LyraElementProperties<Sample, ${keys}, ${overrides}>
      } }
      export type Consumer = LyraComponentTypeMap['lr-sample'];`,
  }, { './framework-types': './dist/framework-types.js', './components/lr-sample.js': './dist/components/lr-sample.js' });
  const original = snapshot("'value'", '{}');
  assert.equal(bump(original, snapshot("'value' | 'count'", '{ value: string | number }')), 'minor');
  assert.equal(bump(original, snapshot("'value'", '{ value: number }')), 'major');
  assert.equal(bump(original, snapshot("'count'", '{ value: string | number }')), 'major');
  const existing = snapshot("'value' | 'count'", '{ count: number | boolean }');
  assert.equal(bump(existing, snapshot("'value' | 'count'", '{ count: number; value: string | number }')), 'major');
});

function registrationFixture(withChild) {
  return packageFixture({
    'dist/child.d.ts': `export declare class Child {} declare global { interface HTMLElementTagNameMap { 'lr-child': Child; } }`,
    'dist/parent.d.ts': `${withChild ? "import './child.js';" : ''}
      export declare class Parent {} declare global { interface HTMLElementTagNameMap { 'lr-parent': Parent; } }`,
  }, { './parent.js': './dist/parent.js', './child.js': './dist/child.js' });
}

test('a member exception lowers only the reviewed members of every matching route', () => {
  const before = registrationFixture(true);
  const after = registrationFixture(false);
  const changes = diffPublicApi(before, after);
  const reviewed = (members, changeId = 'augmentation:*:"global":HTMLElementTagNameMap:contract') => ({
    exceptions: [{
      changeId, requiredBump: 'major', allowedBump: 'minor', members,
      reason: 'Child registration moved to its own entry point.', reviewer: 'maintainer', reviewedOn: '2026-11-20',
    }],
  });
  const removal = [{ key: ':property:lr-child', before: true, after: null }];
  const adjusted = applyReviewedExceptions(changes, reviewed(removal), { baseline: before, current: after });
  assert.notEqual(minimumRequiredBump(adjusted), 'major');
  assert.ok(adjusted.some((change) => change.exception));

  // Another loss in the same contract is still breaking, so the review does not apply there.
  const parentLoss = packageFixture({
    'dist/child.d.ts': `export declare class Child {} declare global { interface HTMLElementTagNameMap { 'lr-child': Child; } }`,
    'dist/parent.d.ts': 'export declare class Parent {} declare global { interface HTMLElementTagNameMap { } }',
  }, { './parent.js': './dist/parent.js', './child.js': './dist/child.js' });
  assert.throws(() => applyReviewedExceptions(diffPublicApi(before, parentLoss), reviewed(removal),
    { baseline: before, current: parentLoss }), /does not match/);

  assert.throws(() => applyReviewedExceptions(changes,
    reviewed([...removal, { key: ':property:lr-other', before: true, after: null }]),
    { baseline: before, current: after }), /unused members: :property:lr-other/);
  assert.throws(() => applyReviewedExceptions(changes, reviewed(removal)), /needs the compared snapshots/);
  assert.throws(() => applyReviewedExceptions(changes, reviewed([{ key: ':property:lr-child' }]),
    { baseline: before, current: after }), /members need key, before and after/);
});

test('a defaulted generic member review follows only the named declaration through public routes', () => {
  const snapshot = (list, other = 'Other { item: unknown; }') => packageFixture({
    'dist/sample.d.ts': `export declare class ${list}
      export declare class ${other}
      export interface ListConsumer { list: List }
      export interface Both { list: List; other: Other }`,
  });
  const before = snapshot('List { item: unknown; }');
  const review = { exceptions: [{
    changeId: 'subpath-export:*',
    declaration: 'subpath-export:./sample.js:List',
    requiredBump: 'major', allowedBump: 'minor', reason: 'The item still defaults to unknown.',
    reviewer: 'maintainer', reviewedOn: '2026-11-29',
    members: [
      { key: ':property:item:type', before: 'unknown', after: 'T0_0' },
      { key: ':type-parameters', before: [], after: [
        { name: 'T0_0', constraint: null, default: 'unknown', in: false, out: false, const: false },
      ] },
    ],
  }] };
  const compare = (after) => applyReviewedExceptions(diffPublicApi(before, after), review, { baseline: before, current: after });
  const list = 'List<T = unknown> { item: T; }';
  const compatible = compare(snapshot(list));
  assert.ok(compatible.some(({ id, exception }) => id.endsWith(':ListConsumer:dependencies') && exception));
  assert.notEqual(minimumRequiredBump(compatible), 'major');

  // Both declarations now have identical old and new contract hashes. The second declaration
  // and its dependents still require their own review.
  const mixed = compare(snapshot(list, 'Other<T = unknown> { item: T; }'));
  assert.equal(mixed.find(({ id }) => id.endsWith(':Other:contract')).bump, 'major');
  assert.equal(mixed.find(({ id }) => id.endsWith(':Both:dependencies')).bump, 'major');
  for (const generic of ['T', 'T = string', 'T extends string = string']) {
    assert.throws(() => compare(snapshot(`List<${generic}> { item: T; }`)), /does not match/);
  }
  assert.throws(() => compare(snapshot('List<T = unknown> { item: T[]; }')), /does not match/);
});

test('optional fields in inline call arguments can explicitly accept undefined', () => {
  const input = (type) => packageFixture({
    'dist/sample.d.ts': `export declare function open(options: ${type}): void;`,
  });
  const before = "{ document?: Document; project?: (value: string) => number }";
  const wider = "{ document?: Document | undefined; project?: ((value: string) => number) | undefined }";
  assert.equal(bump(input(before), input(wider)), 'minor');
  assert.equal(bump(input(`Base & (${before} | { mode: 'other' })`),
    input(`Base & (${wider} | { mode: 'other' })`)), 'minor');
  assert.equal(bump(input(wider), input(before)), 'major');
  for (const incompatible of [
    '{ document: Document | undefined; project?: (value: string) => number }',
    '{ document?: string | undefined; project?: (value: string) => number }',
    '{ document?: Document | undefined; project?: (value: string) => number | undefined }',
  ]) assert.equal(bump(input(before), input(incompatible)), 'major');
});

test('a callback option can accept undefined while keeping its existing union return', () => {
  const option = (type) => packageFixture({ 'dist/sample.d.ts': `export interface Options { root?: ${type} }` });
  assert.equal(bump(option('() => Node | null'), option('(() => Node | null) | undefined')), 'minor');
  assert.equal(bump(option('() => Node'), option('() => Node | undefined')), 'major');
  assert.equal(bump(option('() => Node | null'), option('(() => number | null) | undefined')), 'major');
});

test('an optional inline record retains its member contracts when undefined is accepted explicitly', () => {
  const option = (type) => packageFixture({ 'dist/sample.d.ts': `export interface Options { item?: ${type} }` });
  const original = '{ readonly size?: number; open: (name: string) => void }';
  const widened = '{ readonly size?: number | undefined; open: (name: string) => void } | undefined';
  assert.equal(bump(option(original), option(widened)), 'minor');
  assert.equal(bump(option(widened), option(original)), 'major');
  assert.equal(bump(option(original), option(widened.replace('number', 'string'))), 'major');
  assert.equal(bump(option(original), option(widened.replace('open:', 'close:'))), 'major');
});

test('a record property with a named base preserves its nested optional member and the base', () => {
  const fixture = (type) => packageFixture({ 'dist/sample.d.ts': `
    export interface Source { url: string }
    export interface Raster { readonly source: ${type} }` });
  const original = 'Source & { readonly tileSize?: number }';
  const widened = 'Source & { readonly tileSize?: number | undefined }';
  assert.equal(bump(fixture(original), fixture(widened)), 'minor');
  assert.equal(bump(fixture(widened), fixture(original)), 'major');
  assert.equal(bump(fixture(original), fixture(widened.replace('Source & ', ''))), 'major');
  const output = (type) => packageFixture({ 'dist/sample.d.ts': `export declare function saved(): ${type}` });
  assert.equal(bump(output(original), output(widened)), 'major');
});

test('Partial inputs accept the same mapped members with explicit undefined', () => {
  const fixture = (type, support = '') => packageFixture({ 'dist/sample.d.ts': `
    export interface Limits { size: number } ${support}
    export declare function open(options: ${type}): void;` });
  const mapped = '{ [Key in keyof T]?: T[Key] | undefined }';
  const next = fixture('Overrides<Limits>', `type Overrides<T> = ${mapped};`);
  assert.equal(bump(fixture('Partial<Limits>'), next), 'minor');
  assert.equal(bump(fixture('Partial<Limits> | Readonly<Limits>'), next), 'minor');
  assert.equal(bump(fixture('Partial<Limits>'), fixture('{ readonly [K in keyof Limits]?: Limits[K] | undefined }')), 'minor');
  for (const changed of [mapped.replace(']?:', ']:'), mapped.replace('T[Key]', 'string')]) {
    assert.equal(bump(fixture('Partial<Limits>'), fixture('Overrides<Limits>', `type Overrides<T> = ${changed};`)), 'major');
  }
  assert.equal(bump(fixture('Partial<Limits>', 'type Partial<T> = T | boolean;'), next), 'major');
  assert.equal(bump(next, fixture('Partial<Limits>')), 'major');
});

test('a setter accepting readonly input arrays can retain an unchanged named element alias', () => {
  const fixture = (writeType, alias = 'string | { id: string }') => packageFixture({ 'dist/sample.d.ts': `
    export type Format = ${alias};
    export type Input = Format | { id: string; description?: string | undefined };
    export declare class Picker { get formats(): readonly Format[]; set formats(next: ${writeType}); }` });
  assert.equal(bump(fixture('readonly Format[]'), fixture('readonly Input[]')), 'minor');
  assert.equal(bump(fixture('readonly Input[]'), fixture('readonly Format[]')), 'major');
  assert.equal(bump(fixture('readonly Format[]'), fixture('readonly Input[]', 'string')), 'major');
  assert.equal(bump(fixture('Format[]'), fixture('Input[]')), 'major');
});

test('a choices property retains a public result alias alongside its wider input shape', () => {
  const fixture = (type, alias = 'string | { light?: string }') => packageFixture({ 'dist/sample.d.ts': `
    export type Color = ${alias};
    type Input = Color | { light?: string | undefined };
    export interface Choices { background?: ${type} }` });
  assert.equal(bump(fixture('Color | null'), fixture('Input | null | undefined')), 'minor');
  assert.equal(bump(fixture('Color | null'), fixture('Input | undefined')), 'major');
  assert.equal(bump(fixture('Color | null'), fixture('Input | null | undefined', 'string')), 'major');
});

test('callback returns, positional unions and literal whitespace survive the declaration comparison', () => {
  const snapshot = (text) => packageFixture({ 'dist/sample.d.ts': text });
  for (const [before, after] of [
    ['export declare function run(cb: () => string): void;', 'export declare function run(cb: () => number): void;'],
    ["export type Pair = ['a'|'b','c'|'d'];", "export type Pair = ['d'|'b','c'|'a'];"],
    ["export type Fn = (x:'a'|'b'|'d', y:'c'|'e') => void;", "export type Fn = (x:'a'|'e'|'d', y:'c'|'b') => void;"],
    ["export type Mode = 'a: b';", "export type Mode = 'a:b';"],
    ['export type Mode = `a  b`;', 'export type Mode = `a b`;'],
  ]) assert.equal(bump(snapshot(before), snapshot(after)), 'major', before);
  for (const [before, after] of [
    ["['a'|'b','c'|'d']", "['b'|'a', 'd'|'c']"],
    ["(x:'a'|'b', y:'c'|'d') => void", "(x: 'b'|'a', y: 'd'|'c') => void"],
  ]) assert.deepEqual(diffPublicApi(snapshot(`export type T = ${before};`), snapshot(`export type T = ${after};`)), []);
});

test('retaining shared dependencies permits optional fields but still detects a changed dependency', () => {
  const snapshot = (extra, type = 'string') => packageFixture({
    'dist/sample.d.ts': `interface Shared { value: ${type} }
      export interface First { shared: Shared; ${extra} }
      export interface Second { shared: Shared; ${extra} }`,
  });
  assert.equal(bump(snapshot(''), snapshot('label?: string;')), 'minor');
  assert.equal(bump(snapshot(''), snapshot('label?: string;', 'number')), 'major');
});

test('distinguishes required fields returned by a supplied method from a new overload', () => {
  const provider = (members) => packageFixture({
    'dist/sample.d.ts': `export interface Provider { ${members} }
      export declare function register(provider: Provider): void;`,
  });
  const original = provider('load(): { name: string };');
  assert.equal(bump(original, provider('load(): { name: string; size: number };')), 'major');
  assert.equal(bump(original, provider('load(): { name: string; size?: number };')), 'minor');
  assert.equal(bump(original, provider('load(): { name: string }; load(key: string): { name: string };')), 'minor');
});
