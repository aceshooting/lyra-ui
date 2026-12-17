import assert from 'node:assert/strict';
import test from 'node:test';
import { validateRootComponentClassDeprecations } from './component-metadata.mjs';
import { checkPublishedCompatibilitySync } from './check-published-compatibility.mjs';
import { fixture } from './component-metadata-test-fixtures.mjs';

test('every actual root component constructor has an exact deprecation policy', () => {
  const state = fixture();
  assert.deepEqual(validateRootComponentClassDeprecations(state.metadata, { ...state,
    historicalClassAliases: checkPublishedCompatibilitySync().classAliases,
  }), []);
});

function rootClassFixture() {
  const module = './components/utility/widget/widget.class.js';
  const sources = {
    'src/lyra.ts': `export {
      /** @deprecated Import Widget from its class subpath. */
      Widget as Renamed,
      helper,
      CONSTANT,
      type WidgetOptions,
      type Widget as ConstructorType,
    } from '${module}';`,
    'src/components/utility/widget/widget.class.ts': `export class Other {}
      export class Widget {}
      export function helper() {}
      export const CONSTANT = 1;
      export interface WidgetOptions { value: string }`,
  };
  return {
    sources,
    metadata: { deprecations: [], exportDeprecations: [{
      kind: 'class', module: '.', name: 'Renamed', since: 'unreleased', removalNotBefore: '24.0.0',
      replacement: { kind: 'class', module, name: 'Widget' },
    }] },
    options: {
      packageJson: { exports: { '.': './dist/lyra.js', [module]: './dist/components/utility/widget/widget.class.js' } },
      manifest: { schemaVersion: '1.0.0', modules: [{
        path: 'src/components/utility/widget/widget.class.ts',
        declarations: [
          { kind: 'class', name: 'Widget', customElement: true, tagName: 'lr-widget' },
          { kind: 'class', name: 'Other', customElement: true, tagName: 'lr-other' },
        ],
      }] },
      readSource: file => sources[file] ?? null,
    },
  };
}

test('root constructor completeness resolves multiline aliases without deprecating helper or type siblings', () => {
  const { metadata, options, sources } = rootClassFixture();
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  metadata.exportDeprecations = [];
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [
    'root component class Renamed: expected exactly one class deprecation policy',
  ]);
  sources['src/lyra.ts'] = `export { helper, CONSTANT, type Widget, type WidgetOptions } from './components/utility/widget/widget.class.js';`;
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [], 'a class-free root remains valid');
});

function overloadedRootHelperFixture() {
  const state = rootClassFixture();
  const module = 'src/components/utility/widget/widget.class.ts';
  state.sources[module] = state.sources[module].replace('export function helper() {}', `
    export function helper(value: string): string;
    export function helper(value: number): number;
    export function helper(value: string | number): string | number { return value; }`);
  state.options.manifest.modules[0].declarations.push(
    { kind: 'function', name: 'helper', parameters: [{ name: 'value', type: { text: 'string' } }] },
    { kind: 'function', name: 'helper', parameters: [{ name: 'value', type: { text: 'number' } }] },
    { kind: 'function', name: 'helper', parameters: [{ name: 'value', type: { text: 'string | number' } }] },
  );
  return state;
}

function rootErrorFixture(declaration = 'export class ExportError extends Error {}') {
  const state = rootClassFixture();
  const module = 'src/components/utility/widget/export-error.ts';
  state.sources[module] = declaration;
  state.sources['src/lyra.ts'] += `\nexport { ExportError } from './components/utility/widget/export-error.js';`;
  state.options.manifest.modules.push({ path: module, declarations: [{ kind: 'class', name: 'ExportError' }] });
  return state;
}

test('root constructor completeness accepts native Error subclasses without hiding components', () => {
  const { metadata, options } = rootErrorFixture();
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  metadata.exportDeprecations = [];
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [
    'root component class Renamed: expected exactly one class deprecation policy',
  ]);
});

test('root constructor completeness keeps nested lexical and function bindings separate from native Error', () => {
  for (const prefix of [
    '{ let Error = factory(); }',
    'for (const Error of constructors) {}',
    'function helper() { var Error = factory(); }',
    'const helper = () => { var Error = factory(); };',
    'class Helper { method() { var Error = factory(); } }',
  ]) {
    const { metadata, options } = rootErrorFixture(`${prefix} export class ExportError extends Error {}`);
    assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  }
});

test('root constructor completeness follows imported or local classes named Error', () => {
  for (const prefix of [
    `import { Widget as Error } from './widget.class.js';`,
    `import { Widget } from './widget.class.js'; class Error extends Widget {}`,
  ]) {
    const { metadata, options } = rootErrorFixture(`${prefix} export class ExportError extends Error {}`);
    assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [
      'root component class ExportError: expected exactly one class deprecation policy',
    ]);
  }
});

test('root constructor completeness rejects unresolved bindings shadowing native Error', () => {
  for (const prefix of [
    'function Error() {}',
    'declare function Error(): void;',
    'if (enabled) { var Error = factory(); }',
    'for (var Error of constructors) {}',
    'try {} catch { var Error = factory(); }',
    'switch (kind) { case 1: var Error = factory(); }',
    'import type { Error } from "external";',
    'import type Error from "external";',
    'const Error = factory();',
    'const Error = class {};',
    'const { Error } = constructors;',
    'const { constructor: Error = factory() } = constructors;',
    'const [Error] = constructors;',
    'const [...Error] = constructors;',
    'const { ...Error } = constructors;',
    'enum Error { Value }',
    'namespace Error { export const value = 1; }',
    'import Error = require("external");',
  ]) {
    const { metadata, options } = rootErrorFixture(`${prefix} export class ExportError extends Error {}`);
    assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unresolved superclass Error/);
  }
});

test('root constructor completeness accepts overloaded helpers without skipping component policies', () => {
  const { metadata, options } = overloadedRootHelperFixture();
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  metadata.exportDeprecations = [];
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [
    'root component class Renamed: expected exactly one class deprecation policy',
  ]);
});

test('root constructor completeness rejects ambiguous and malformed declarations beside helper overloads', () => {
  for (const mutate of [
    declarations => { declarations.push(structuredClone(declarations[0])); },
    declarations => { declarations[2] = { kind: 'class', name: 'helper' }; },
    declarations => { declarations[3] = { kind: 'class', name: 'helper' }; },
    declarations => { declarations[3].kind = ''; },
    declarations => { declarations[3].name = ''; },
    declarations => { declarations[3].customElement = true; declarations[3].tagName = 'lr-helper'; },
    declarations => { declarations[3].customElement = 'false'; },
    declarations => { declarations[3].tagName = 'lr-helper'; },
    declarations => { declarations[3] = null; },
  ]) {
    const { metadata, options } = overloadedRootHelperFixture();
    mutate(options.manifest.modules[0].declarations);
    assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /invalid component manifest/);
  }
});

test('root constructor completeness follows imported and barrel aliases', () => {
  const { metadata, options, sources } = rootClassFixture();
  sources['src/bridge.ts'] = `import { Widget as Local } from './components/utility/widget/widget.class.js'; export { Local as Public };`;
  sources['src/lyra.ts'] = `/** @deprecated Import the class subpath. */
    export { Public as Renamed } from './bridge.js';`;
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  metadata.exportDeprecations = [];
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /Renamed: expected exactly one/);
});

test('direct immutable constructor aliases retain identity and require their own root notice', () => {
  for (const form of ['direct', 'local-chain', 'barrel']) {
    const { metadata, options, sources } = rootClassFixture();
    const source = `import { Widget } from './components/utility/widget/widget.class.js';\n`;
    if (form === 'barrel') {
      sources['src/alias.ts'] = `${source}export const Binding = Widget;`;
      sources['src/lyra.ts'] = `/** @deprecated Import the class subpath. */\nexport { Binding as Hidden } from './alias.js';`;
    } else {
      sources['src/lyra.ts'] = `${source}${form === 'local-chain' ? 'const Binding = Widget;\n' : ''}
        /** @deprecated Import the class subpath. */
        export const Hidden = ${form === 'local-chain' ? 'Binding' : 'Widget'};`;
    }
    metadata.exportDeprecations[0].name = 'Hidden';
    assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [], form);
    metadata.exportDeprecations[0].replacement.name = 'Other';
    assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /changes constructor/, form);
    metadata.exportDeprecations = [];
    assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [
      'root component class Hidden: expected exactly one class deprecation policy',
    ], form);
  }
});

test('constructor alias resolution excludes helper values and type-only aliases', () => {
  const { metadata, options, sources } = rootClassFixture();
  sources['src/lyra.ts'] = `import { helper, CONSTANT, type WidgetOptions } from './components/utility/widget/widget.class.js';
    const HelperBinding = helper;
    export const helperAlias = HelperBinding;
    export const constantAlias = CONSTANT;
    class IndependentHelper {}
    export const helperClassAlias = IndependentHelper;
    export type OptionsAlias = WidgetOptions;`;
  metadata.exportDeprecations = [];
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
});

test('constructor aliases fail closed on local cycles and mutable bindings', () => {
  const { metadata, options, sources } = rootClassFixture();
  metadata.exportDeprecations = [];
  sources['src/lyra.ts'] = `const First = Second; const Second = First; export { First };`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /cyclic constructor alias/);
  for (const kind of ['let', 'var']) {
    sources['src/lyra.ts'] = `import { Widget, Other } from './components/utility/widget/widget.class.js';
      ${kind} Binding = Widget;
      export const Hidden = Binding;
      Binding = Other;`;
    assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unsupported mutable constructor alias Binding/);
  }
});

test('root constructor completeness rejects unsupported imported bindings instead of skipping them', () => {
  const { metadata, options, sources } = rootClassFixture();
  for (const binding of ['* as Local', 'Local']) {
    sources['src/lyra.ts'] = `import ${binding} from './components/utility/widget/widget.class.js';
      export { Local as Renamed };`;
    assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unsupported imported re-export Local/);
  }
});

test('root constructor completeness requires notice and same-constructor replacement', () => {
  const { metadata, options, sources } = rootClassFixture();
  sources['src/lyra.ts'] = sources['src/lyra.ts'].replace('@deprecated', 'Canonical');
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /no @deprecated JSDoc/);
  sources['src/lyra.ts'] = sources['src/lyra.ts'].replace('Canonical', '@deprecated');
  metadata.exportDeprecations[0].replacement.name = 'Other';
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /changes constructor without a component alias policy/);
  metadata.exportDeprecations[0].replacement.name = 'helper';
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /not a component constructor/);
  metadata.exportDeprecations[0].replacement.name = 'Missing';
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /not exported/);
});

function historicalWidgetAlias() {
  const module = 'src/components/utility/widget/widget.class.ts';
  return { sourceRelease: 'lyra-ui@22.0.0',
    source: { module, name: 'Widget', tag: 'lr-widget' },
    replacement: { module, name: 'Other', tag: 'lr-other' },
    policy: { kind: 'component', tag: 'lr-widget', name: 'lr-widget',
      replacement: { kind: 'component', name: 'lr-other' } },
  };
}

test('a different constructor requires exact historical component identities and actual ancestry', () => {
  const { metadata, options, sources } = rootClassFixture();
  metadata.exportDeprecations[0].replacement.name = 'Other';
  const alias = historicalWidgetAlias();
  metadata.deprecations = [alias.policy];
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /changes constructor/,
    'an arbitrary current component policy cannot authorize a constructor change');
  options.historicalClassAliases = [alias];
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /changes constructor/,
    'a historical relation cannot authorize unrelated current constructors');
  sources[alias.source.module] = sources[alias.source.module].replace('class Widget {}', 'class Widget extends Other {}');
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  for (const mutate of [
    entry => { entry.source.name = 'Unrelated'; },
    entry => { entry.source.module = 'src/unrelated.ts'; },
    entry => { entry.source.tag = 'lr-unrelated'; },
    entry => { entry.replacement.name = 'Widget'; },
    entry => { entry.replacement.tag = 'lr-unrelated'; },
    entry => { entry.policy.replacement.name = 'lr-unrelated'; },
    entry => { entry.policy.kind = 'property'; },
    entry => { entry.sourceRelease = 'unreleased'; },
  ]) {
    const edited = structuredClone(alias); mutate(edited);
    assert.match(validateRootComponentClassDeprecations(metadata, { ...options, historicalClassAliases: [edited] }).join('\n'), /changes constructor/);
  }
});

function untaggedClassFixture() {
  const state = rootClassFixture();
  const { options, sources } = state;
  const alias = historicalWidgetAlias();
  options.manifest.modules[0].declarations[0] = { kind: 'class', name: 'Widget' };
  sources[alias.source.module] = sources[alias.source.module].replace('class Widget {}', 'class Widget extends Base {}');
  sources[alias.source.module] += `\nimport { Base } from '../../../base.js';`;
  sources['src/base.ts'] = `export { Other as Base } from './components/utility/widget/widget.class.js';`;
  options.historicalClassAliases = [alias];
  return { ...state, alias };
}

test('an unregistered component subclass remains in the census through import and re-export ancestry', () => {
  const { metadata, options, sources, alias } = untaggedClassFixture();
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  const records = metadata.exportDeprecations;
  metadata.exportDeprecations = [];
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), [
    'root component class Renamed: expected exactly one class deprecation policy',
  ]);
  metadata.exportDeprecations = records;
  // Root and family must preserve the same distinct compatibility subclass.
  const family = './families/utility.js';
  options.packageJson.exports[family] = './dist/families/utility.js';
  sources['src/families/utility.ts'] = `export { Widget } from '../components/utility/widget/widget.class.js';`;
  metadata.exportDeprecations[0].replacement = { kind: 'class', module: family, name: 'Widget' };
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  sources['src/families/utility.ts'] = `export { Other as Widget } from '../components/utility/widget/widget.class.js';`;
  assert.match(validateRootComponentClassDeprecations(metadata, { ...options, historicalClassAliases: [] }).join('\n'), /changes constructor/);
  metadata.exportDeprecations[0].replacement = { kind: 'class', module: './components/utility/widget/widget.class.js', name: 'Other' };
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  assert.equal(alias.source.name, 'Widget');
});

test('untagged subclasses cannot hide missing, altered, unsupported or cyclic ancestry', () => {
  for (const [replacement, finding] of [
    ['extends Missing', /unresolved superclass/],
    ['extends helper', /unresolved superclass|not a class/],
    ['extends factory()', /unsupported superclass/],
    ['', /no longer has component ancestry/],
    ['extends Widget', /cyclic class ancestry/],
  ]) {
    const { metadata, options, sources, alias } = untaggedClassFixture();
    sources[alias.source.module] = sources[alias.source.module].replace('extends Base', replacement);
    assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), finding);
  }
  const { metadata, options, sources } = untaggedClassFixture();
  sources['src/base.ts'] = `export { Widget as Base } from './components/utility/widget/widget.class.js';`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /cyclic class ancestry/);
  const tagged = rootClassFixture();
  const module = 'src/components/utility/widget/widget.class.ts';
  tagged.sources[module] = tagged.sources[module].replace('class Widget {}', 'class Widget extends Other {}')
    .replace('class Other {}', 'class Other extends Widget {}');
  assert.match(validateRootComponentClassDeprecations(tagged.metadata, tagged.options).join('\n'), /cyclic class ancestry/);
});

test('root constructor completeness fails closed on malformed or incomplete sources and manifests', () => {
  const { metadata, options, sources } = rootClassFixture();
  assert.match(validateRootComponentClassDeprecations(metadata, { ...options, manifest: {} }).join('\n'), /invalid component manifest/);
  for (const mutate of [
    manifest => { manifest.modules.push(structuredClone(manifest.modules[0])); },
    manifest => { manifest.modules[0].declarations.push(structuredClone(manifest.modules[0].declarations[0])); },
    manifest => { manifest.modules[0].declarations[0].tagName = ''; },
    manifest => { manifest.modules[0].declarations[0].kind = 'variable'; },
    manifest => { manifest.modules[0].declarations[0].customElement = false; },
    manifest => { manifest.modules[0].declarations[0] = null; },
  ]) {
    const manifest = structuredClone(options.manifest); mutate(manifest);
    assert.match(validateRootComponentClassDeprecations(metadata, { ...options, manifest }).join('\n'), /invalid component manifest/);
  }
  assert.match(validateRootComponentClassDeprecations(metadata, { ...options, manifest: { schemaVersion: '1.0.0', modules: [] } }).join('\n'), /absent from the manifest/);
  const original = sources['src/lyra.ts'];
  sources['src/lyra.ts'] = 'export {';
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /cannot parse/);
  sources['src/lyra.ts'] = original.replace("'./components/utility/widget/widget.class.js'", "'./missing.js'");
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /missing re-export source/);
  sources['src/lyra.ts'] = original.replace('Widget as Renamed', 'Missing as Renamed');
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unresolved runtime re-export/);
  sources['src/lyra.ts'] = `export * from './bridge.js';`;
  sources['src/bridge.ts'] = `export * from './lyra.js';`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /cyclic re-export/);
});

test('root census excludes independent helper classes and rejects namespace, default and ambiguous exports', () => {
  const { metadata, options, sources } = rootClassFixture();
  sources['src/helpers.ts'] = `export class LyraHelper {}\nexport const answer = 42;`;
  sources['src/lyra.ts'] += `\nexport { LyraHelper, answer } from './helpers.js';`;
  assert.deepEqual(validateRootComponentClassDeprecations(metadata, options), []);
  sources['src/lyra.ts'] = `export * as Widgets from './components/utility/widget/widget.class.js';`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unsupported namespace/);
  sources['src/lyra.ts'] = `export default () => {};`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unsupported/);
  sources['src/lyra.ts'] = `export const Hidden = class {};`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /unsupported exported class expression/);
  sources['src/lyra.ts'] = `export * from './left.js'; export * from './right.js';`;
  sources['src/left.ts'] = `export { Widget as Shared } from './components/utility/widget/widget.class.js';`;
  sources['src/right.ts'] = `export { Other as Shared } from './components/utility/widget/widget.class.js';`;
  assert.match(validateRootComponentClassDeprecations(metadata, options).join('\n'), /ambiguous star export/);
});
