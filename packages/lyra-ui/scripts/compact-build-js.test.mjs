import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import fs from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compactMemberDecorators } from './lib/member-decorators.mjs';
import { compactBuildJavaScript, compactLitStartTags, inlineDirectExports, pruneEmptyBuildJavaScript } from './compact-build-js.mjs';

const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('@web/dev-server-esbuild'))('esbuild');

const litImport = 'import {html} from "lit";';
assert.equal(
  inlineDirectExports('const A="a",B="b";export{A,B};\n', 'strings.js'),
  'export const A="a",B="b";\n',
);
for (const unchanged of [
  'const A="a",B="b";export{A};\n',
  'const A="a";export{A as B};\n',
  'let A="a";export{A};\n',
  'const {A}={A:1};export{A};\n',
  'import{x}from"./x.js";const A=x;export{A};\n',
]) {
  assert.equal(inlineDirectExports(unchanged, 'unchanged.js'), unchanged);
}
const template = 'export const render = v => html`<div title="保  留"\n   .value=${v}\n  @click=${v}  >  text\n  <pre> x  y </pre></div>`;';
const expected = template.replace('\n   .value', ' .value').replace('\n  @click', ' @click').replace('  >', ' >');
assert.equal(compactLitStartTags(litImport + template, 'test.js'), litImport + expected);
const nestedTags = 'const result=html`<template><i\n  id="保">${html`<b    title="a   b"> x  y </b>`}</i></template><svg><path\n  d="a  b"  /></svg>`;';
assert.equal(compactLitStartTags(litImport + nestedTags, 'nested.js'),
  litImport + nestedTags.replace('\n  id', ' id').replace('    title', ' title').replace('\n  d', ' d').replace('  />', ' />'));
for (const source of [
  'import {html} from "lit/static-html.js";' + template,
  'import {html} from "other";' + template,
  litImport + 'export function raw(html) {return html`<div    data-x="x">  text </div>`}',
  litImport + 'export const raw=html`<pre>literal  text</pre><!-- <div    id="x"> --><textarea><div    id="x"></textarea>`;',
  litImport + 'export const escaped=html`<div    title="\\n">hello</div>`;',
]) {
  assert.equal(compactLitStartTags(source, 'test.js'), source);
}

const decorated = await mkdtemp(path.join(tmpdir(), 'lyra-members-'));
try {
  const internal = path.join(decorated, 'internal');
  await mkdir(internal);
  const entry = path.join(decorated, 'component.js');
  const dependency = 'import {__decorate} from "tslib";';
  const field = '__decorate([trace()], Widget.prototype, "field", void 0);';
  const source = `${dependency}
    export const calls = [];
    export class Widget { get value() { return 7; } }
    function trace() {
      calls.push("factory");
      return (target, key, descriptor) => {
        calls.push(target === Widget.prototype, key, descriptor?.get?.call(target));
        if (descriptor) return { ...descriptor, get: () => 11 };
      };
    }
    ${field}
    __decorate([trace()], Widget.prototype, "value", null);`;
  await writeFile(entry, source);
  const rejected = [
    '__decorate([trace(), trace()], Widget.prototype, "pair", null);',
    '__decorate([trace()], Widget);',
    '__decorate([trace()], Widget, "static", void 0);',
    '__decorate([trace()], Widget.prototype, name(), void 0);',
    '__decorate([trace()], Widget.prototype, "other", {});',
    'export { __decorate };',
  ];
  const shadowed = source + 'export function shadow(__decorate) { ' + field + ' }';
  assert.equal(compactMemberDecorators(shadowed, 'shadowed.js'), shadowed);
  for (const [i, extra] of rejected.entries()) await writeFile(path.join(internal, i + '.js'), source + extra);
  const load = async () => {
    const { outputFiles } = await esbuild.build({
      entryPoints: [entry], nodePaths: [path.dirname(path.dirname(require.resolve('tslib/package.json')))],
      bundle: true, write: false, format: 'esm',
    });
    const module = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
    return [module.calls, new module.Widget().value];
  };
  const expectedCalls = await load();
  assert.deepEqual(expectedCalls, [['factory', true, 'field', undefined, 'factory', true, 'value', 7], 11]);
  await compactBuildJavaScript(decorated);
  const published = await readFile(entry, 'utf8');
  assert.match(published, /internal\/member-decorator\.js/u);
  for (const i of rejected.keys()) assert.match(await readFile(path.join(internal, i + '.js'), 'utf8'), /from"tslib"/u);
  assert.deepEqual(await load(), expectedCalls);
  await compactBuildJavaScript(decorated);
  assert.equal(await readFile(entry, 'utf8'), published);
  // A later pass may receive fresh TypeScript output beside a previous build.
  const second = path.join(decorated, 'second.js');
  await writeFile(second, source);
  await compactBuildJavaScript(decorated);
  assert.equal(await readFile(second, 'utf8'), published);
  const helper = path.join(internal, 'member-decorator.js');
  await writeFile(helper, 'export const unrelated = true;');
  await writeFile(second, source);
  await assert.rejects(compactBuildJavaScript(decorated), /member-decorator\.js/u);
  assert.equal(await readFile(helper, 'utf8'), 'export const unrelated = true;');
  assert.equal(await readFile(second, 'utf8'), source);
  await rm(internal, { recursive: true });
  await compactBuildJavaScript(decorated);
  assert.deepEqual(await load(), expectedCalls);
} finally {
  await rm(decorated, { recursive: true, force: true });
}

const fixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-js-'));
try {
  const nested = path.join(fixture, 'nested');
  await mkdir(nested);
  await writeFile(path.join(fixture, 'package.json'), '{"type":"module"}\n');
  await writeFile(
    path.join(nested, 'entry.js'),
    `// duplicate authored prose does not ship in JavaScript\nexport class ReadableName {\n  method(longLocalValue) { return longLocalValue + 1; }\n}\nexport const syntaxOnly = true ? 'kept' : 'discarded';\n`,
  );
  await writeFile(
    path.join(nested, 'cli.mjs'),
    `// copied public executables are emitted after the main build\nexport function migrate(value) { return value ?? 'fallback'; }\n`,
  );
  await writeFile(path.join(nested, 'entry.d.ts'), '/** IDE documentation stays. */\nexport class ReadableName {}\n');
  // Translation catalogs are mostly non-ASCII prose. ES modules are UTF-8 by definition, so the
  // published bytes keep the characters themselves rather than six-byte `\\uXXXX` escapes.
  await writeFile(
    path.join(nested, 'strings.js'),
    "export const strings = { noData: '\u0644\u0627 \u062a\u0648\u062c\u062f', ellipsis: '\u2026' };\n",
  );
  const result = await compactBuildJavaScript(fixture);
  assert.equal(result.files, 3);
  assert.ok(result.afterBytes < result.beforeBytes);
  const output = await readFile(path.join(nested, 'entry.js'), 'utf8');
  assert.doesNotMatch(output, /duplicate authored prose|sourceMappingURL/);
  const publishedEntry = await import(pathToFileURL(path.join(nested, 'entry.js')).href);
  assert.equal(publishedEntry.ReadableName.name, 'ReadableName');
  assert.equal(new publishedEntry.ReadableName().method(2), 3);
  assert.match(output, /kept/);
  assert.doesNotMatch(output, /discarded/);
  assert.doesNotMatch(output, /true\s*\?/);
  const stringsOutput = await readFile(path.join(nested, 'strings.js'), 'utf8');
  assert.match(stringsOutput, /\u0644\u0627 \u062a\u0648\u062c\u062f/u, 'non-ASCII text ships as UTF-8');
  assert.match(stringsOutput, /\u2026/u);
  assert.doesNotMatch(stringsOutput, /\\u[0-9a-fA-F]{4}/u, 'no `\\uXXXX` escapes for printable characters');
  const cliOutput = await readFile(path.join(nested, 'cli.mjs'), 'utf8');
  assert.doesNotMatch(cliOutput, /copied public executables/);
  const cli = await import(pathToFileURL(path.join(nested, 'cli.mjs')).href);
  assert.equal(cli.migrate.name, 'migrate');
  assert.equal(cli.migrate(null), 'fallback');
  assert.match(await readFile(path.join(nested, 'entry.d.ts'), 'utf8'), /IDE documentation stays/);
} finally {
  await rm(fixture, { recursive: true, force: true });
}

// A type-only source file (all `import type`/`export type`) compiles to a bare `export {};`
// module marker -- no runtime statements survive emission. esbuild's printer drops that empty
// export clause entirely when asked to minify whitespace, since it exports nothing; left alone,
// that silently turns a real ES module into a 0-byte non-module file. Consumers importing it
// (e.g. `import type {} from '@aceshooting/lyra-ui/custom-elements-jsx'`) still need a module.
const markerFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-js-marker-'));
try {
  await writeFile(path.join(markerFixture, 'types-only.js'), 'export {};\n');
  await compactBuildJavaScript(markerFixture);
  const output = await readFile(path.join(markerFixture, 'types-only.js'), 'utf8');
  assert.equal(output, 'export {};\n');
} finally {
  await rm(markerFixture, { recursive: true, force: true });
}



// The bootstrap serializes these function bodies. Compact local names without renaming their
// module bindings, introducing closed-over helpers, or changing the standalone script behavior.
const bootstrapFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-bootstrap-'));
try {
  const themeDirectory = path.join(bootstrapFixture, 'theme');
  await mkdir(themeDirectory);
  await writeFile(path.join(bootstrapFixture, 'package.json'), '{"type":"module"}');
  await writeFile(path.join(themeDirectory, 'style-ownership.js'), `
    export function readStyleOwnership(longOwnershipValue) { return longOwnershipValue + 1; }
  `);
  await writeFile(path.join(themeDirectory, 'startup-resolution.js'), `
    export function resolveStyleStartup(longStartupValue) { return longStartupValue; }
  `);
  await writeFile(path.join(themeDirectory, 'before-paint.js'), `
    export function applyStoredThemeBeforePaint(longPaintValue) { return longPaintValue * 2; }
    export function styleTokenAllowed(longTokenValue) { return longTokenValue > 0; }
    export function styleMaterial(longMaterialValue) { return longMaterialValue; }
    export function applyStoredStyleBeforePaint(longInputValue, paintCallback, allowedCallback, ownershipCallback, startupCallback, materialCallback) {
      const resolvedValue = materialCallback(startupCallback(longInputValue));
      return allowedCallback(resolvedValue) ? ownershipCallback(paintCallback(resolvedValue)) : 0;
    }
  `);
  await writeFile(path.join(themeDirectory, 'theme.js'), `
    import { readStyleOwnership } from './style-ownership.js';
    import { resolveStyleStartup } from './startup-resolution.js';
    import { applyStoredThemeBeforePaint, applyStoredStyleBeforePaint, styleTokenAllowed, styleMaterial } from './before-paint.js';
    export const preservedLabel = 'Résumé 🦉';
    export function createLyraThemeBootstrap() { return publicBootstrap(7); }
    export const lyraThemeBootstrap = /* @__PURE__ */ createLyraThemeBootstrap();
    export function publicBootstrap(value) {
      return '(' + applyStoredStyleBeforePaint.toString() + ')(' + value + ',' +
        applyStoredThemeBeforePaint.toString() + ',' + styleTokenAllowed.toString() + ',' +
        readStyleOwnership.toString() + ',' + resolveStyleStartup.toString() + ',' +
        styleMaterial.toString() + ')';
    }
  `);
  const originalSource = await readFile(path.join(themeDirectory, 'theme.js'), 'utf8');
  const originalBeforePaint = await readFile(path.join(themeDirectory, 'before-paint.js'), 'utf8');
  const originalOwnership = await readFile(path.join(themeDirectory, 'style-ownership.js'), 'utf8');
  const originalStartup = await readFile(path.join(themeDirectory, 'startup-resolution.js'), 'utf8');
  const url = pathToFileURL(path.join(themeDirectory, 'theme.js')).href;
  const before = await import(url);
  const uncompressed = before.publicBootstrap(7);
  await compactBuildJavaScript(bootstrapFixture);
  const compactedSource = await readFile(path.join(themeDirectory, 'theme.js'), 'utf8');
  const compactedOwnership = await readFile(path.join(themeDirectory, 'style-ownership.js'), 'utf8');
  const compactedStartup = await readFile(path.join(themeDirectory, 'startup-resolution.js'), 'utf8');
  await compactBuildJavaScript(bootstrapFixture);
  const published = path.join(bootstrapFixture, 'published');
  await cp(themeDirectory, published, { recursive: true });
  // A separate module path also reloads the compacted ownership import, not its cached original.
  const after = await import(pathToFileURL(path.join(published, 'theme.js')).href);
  const compressed = after.publicBootstrap(7);
  assert.ok(compressed.length < uncompressed.length);
  assert.doesNotMatch(compressed, /longInputValue|longPaintValue|longTokenValue|longOwnershipValue|longStartupValue|longMaterialValue/u);
  assert.match(compactedSource, /\/\* @__PURE__ \*\//u);
  const unusedBootstrap = await esbuild.build({
    stdin: { contents: "export { preservedLabel } from './theme/theme.js';", resolveDir: bootstrapFixture },
    bundle: true, write: false, format: 'esm', treeShaking: true,
  });
  assert.doesNotMatch(unusedBootstrap.outputFiles[0].text, /toString|publicBootstrap|applyStored/u,
    'a consumer using another export drops the bootstrap initializer and serialized generators');
  const usedBootstrap = await esbuild.build({
    stdin: { contents: "export { lyraThemeBootstrap } from './theme/theme.js';", resolveDir: bootstrapFixture },
    bundle: true, write: false, format: 'esm', treeShaking: true,
  });
  const bundled = await import('data:text/javascript;base64,' + Buffer.from(usedBootstrap.outputFiles[0].text).toString('base64'));
  assert.equal(Function('return ' + bundled.lyraThemeBootstrap)(), 15,
    'consuming the bootstrap keeps its initializer and standalone script behavior');
  assert.equal(after.publicBootstrap.name, 'publicBootstrap');
  assert.equal(after.preservedLabel, 'Résumé 🦉');
  assert.equal(Function('return ' + compressed)(), 15);
  assert.equal(Function('return ' + after.publicBootstrap(-1))(), 0);
  assert.equal(after.createLyraThemeBootstrap.name, 'createLyraThemeBootstrap');
  // Repeated minification may choose different short names; fresh identical build inputs must
  // still reproduce byte-identical output. The second-pass module above proves semantic stability.
  const repeat = path.join(bootstrapFixture, 'repeat');
  await mkdir(path.join(repeat, 'theme'), { recursive: true });
  await writeFile(path.join(repeat, 'theme/theme.js'), originalSource);
  await writeFile(path.join(repeat, 'theme/before-paint.js'), originalBeforePaint);
  await writeFile(path.join(repeat, 'theme/style-ownership.js'), originalOwnership);
  await writeFile(path.join(repeat, 'theme/startup-resolution.js'), originalStartup);
  await compactBuildJavaScript(repeat);
  assert.equal(await readFile(path.join(repeat, 'theme/theme.js'), 'utf8'), compactedSource);
  assert.equal(await readFile(path.join(repeat, 'theme/style-ownership.js'), 'utf8'), compactedOwnership);
  assert.equal(await readFile(path.join(repeat, 'theme/startup-resolution.js'), 'utf8'), compactedStartup);
  for (const replacement of ['createLyraThemeBootstrap(1)', 'publicBootstrap(7)', '"createLyraThemeBootstrap()"']) {
    await writeFile(path.join(themeDirectory, 'theme.js'), originalSource.replace(
      '/* @__PURE__ */ createLyraThemeBootstrap()', replacement));
    await assert.rejects(compactBuildJavaScript(bootstrapFixture), /pure initializer inventory changed/u,
      `changed initializer must fail closed: ${replacement}`);
  }

} finally {
  await rm(bootstrapFixture, { recursive: true, force: true });
}

// Use the real collection boundary, not a substitute initializer: event-only imports must not
// retain property installation, while full support still snapshots registered reactive accessors.
const collectionFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-collection-'));
try {
  const internal = path.join(collectionFixture, 'internal');
  await mkdir(internal);
  for (const name of ['collection-snapshot', 'collection-policy', 'data-descriptors', 'dom-guards', 'safe-dom-read', 'object-guards', 'intl-cache', 'intl-cache-core', 'intl-cache-options', 'bounded-cache', 'locale-tag']) {
    const source = await readFile(new URL(`../src/internal/${name}.ts`, import.meta.url), 'utf8');
    const emitted = await esbuild.transform(source, { loader: 'ts', format: 'esm', target: 'es2022' });
    await writeFile(path.join(internal, `${name}.js`), emitted.code);
  }
  await writeFile(path.join(internal, 'dev-mode-attribute-warning.js'), 'export const DEV_DIAGNOSTICS = true;\nexport function devWarnOnce() {}');
  await compactBuildJavaScript(collectionFixture);
  const published = await readFile(path.join(internal, 'collection-snapshot.js'), 'utf8');
  async function consume(exported) {
    const result = await esbuild.build({
      stdin: { contents: `export { ${exported} } from './internal/collection-snapshot.js';`, resolveDir: collectionFixture },
      bundle: true, write: false, format: 'esm', treeShaking: true,
      plugins: [{ name: 'collection-lit-fixture', setup(build) {
        build.onResolve({ filter: /^lit$/ }, () => ({ path: 'lit', namespace: 'collection-lit' }));
        build.onLoad({ filter: /.*/, namespace: 'collection-lit' }, () => ({ contents: 'export class LitElement {}' }));
      } }],
    });
    const code = result.outputFiles[0].text;
    return { code, exports: await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64')) };
  }
  const eventOnly = await consume('eventCollectionSupport');
  assert.doesNotMatch(eventOnly.code, /installOwnedCollectionAccessors|ownershipBoundarySetters|collectionPropertyPolicy|normalizedCollectionWrites/u,
    'event-only use drops property ownership machinery');
  class EventHost {}
  EventHost.immutableEventDetails = ['lr-test'];
  const sourceDetail = { rows: [1, 2] };
  const snapshot = eventOnly.exports.eventCollectionSupport.snapshotEvent(new EventHost(), 'lr-test', sourceDetail);
  assert.notEqual(snapshot, sourceDetail);
  assert.deepEqual(snapshot, sourceDetail);
  assert.ok(Object.isFrozen(snapshot.rows));

  const full = await consume('collectionSupport');
  assert.match(full.code, /installOwnedCollectionAccessors/u);
  class CollectionHost {
    static ownedCollectionProperties = ['rows'];
    static elementProperties = new Map([['rows', {}]]);
    get rows() { return this.stored; }
    set rows(value) { this.stored = value; }
  }
  full.exports.collectionSupport.installProperties(CollectionHost);
  const host = new CollectionHost();
  const rows = [{ value: 1 }];
  host.rows = rows;
  assert.notEqual(host.rows, rows);
  assert.deepEqual(host.rows, rows);
  assert.ok(Object.isFrozen(host.rows[0]));
  rows[0].value = 2;
  assert.equal(host.rows[0].value, 1);

  // Every reviewed construction must remain a plain freeze of inert values. Calls, spreads,
  // getters, computed keys, different members and optional invocation must fail closed.
  const original = published;
  for (const mutation of [
    code => code.replace('Object.freeze({installProperties:installOwnedCollectionAccessors', 'Object.seal({installProperties:installOwnedCollectionAccessors'),
    code => code.replace('installProperties:installOwnedCollectionAccessors', 'installProperties:installOwnedCollectionAccessors()'),
    code => code.replace('installProperties:installOwnedCollectionAccessors', '...{installProperties:installOwnedCollectionAccessors}'),
    code => code.replace('installProperties:installOwnedCollectionAccessors', 'get installProperties(){return installOwnedCollectionAccessors}'),
    code => code.replace('installProperties:installOwnedCollectionAccessors', '["installProperties"]:installOwnedCollectionAccessors'),
    code => code.replace('Object.freeze({installProperties:installOwnedCollectionAccessors', 'Object.freeze?.({installProperties:installOwnedCollectionAccessors'),
    code => 'const Object = globalThis.Object;\n' + code,
    code => 'const { Object } = globalThis;\n' + code,
  ]) {
    const changed = mutation(original);
    assert.notEqual(changed, original, 'adversarial fixture changes the initializer');
    await writeFile(path.join(internal, 'collection-snapshot.js'), changed);
    await assert.rejects(compactBuildJavaScript(collectionFixture), /pure initializer inventory changed/u);
  }
} finally {
  await rm(collectionFixture, { recursive: true, force: true });
}

// Every authored pure annotation survives compaction, not only the reviewed initializers: a consumer
// that imports one lazy loader must not retain its unused siblings and their chunks.
const pureFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-pure-'));
try {
  await writeFile(path.join(pureFixture, 'factory.js'), 'export function createLoader(load) { let held; return () => held ??= load(); }\n');
  for (const name of ['first', 'second', 'third']) {
    await writeFile(path.join(pureFixture, `${name}-runtime.js`), `export const marker = 'runtime-${name}';\n`);
  }
  const loaders = path.join(pureFixture, 'loaders.js');
  await writeFile(loaders, `
    import { createLoader } from './factory.js';
    const prefix = [1, 2].map((value) => value * 2);
    export const loadFirst = /* @__PURE__ */ createLoader(() => import('./first-runtime.js'));
    export const loadSecond = /* @__PURE__ */ createLoader(() => import('./second-runtime.js').then((module) => module));
    export const loadThird = /*#__PURE__*/ (createLoader)(() => import('./third-runtime.js'));
    export const table = /* @__PURE__ */ new Map([['kept', /* @__PURE__ */ createLoader(() => 1)]]);
    export const length = true ? prefix.length : 0;
  `);
  await compactBuildJavaScript(pureFixture);
  const compacted = await readFile(loaders, 'utf8');
  assert.equal(compacted.match(/\/\* @__PURE__ \*\//gu)?.length, 5, compacted);
  assert.match(compacted, /table=\/\* @__PURE__ \*\/new Map\(\[\["kept",\/\* @__PURE__ \*\/createLoader/u);
  assert.doesNotMatch(compacted, /PURE__ \*\/\[1,2\]\.map|PURE__ \*\/import/u, 'an unannotated call stays unannotated');
  const consumer = await esbuild.build({
    stdin: { contents: "export { loadFirst } from './loaders.js';", resolveDir: pureFixture },
    bundle: true, write: false, format: 'esm', splitting: true, outdir: pureFixture,
  });
  // esbuild still splits a chunk for each dynamic import it saw, so judge the entry chunk itself.
  const entry = consumer.outputFiles.find((file) => file.path.endsWith('stdin.js')).text;
  assert.match(entry, /first-runtime/u);
  assert.doesNotMatch(entry, /second-runtime|third-runtime|new Map/u, 'unused annotated initializers leave the bundle');
  await compactBuildJavaScript(pureFixture);
  assert.equal(await readFile(loaders, 'utf8'), compacted, 'a second pass is stable');
} finally {
  await rm(pureFixture, { recursive: true, force: true });
}

// Production diagnostics are marked side-effect free, so a consumer bundle drops each call and the
// message it carries, while a used return value and every other module keep working.
const diagnosticsFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-diagnostics-'));
try {
  const internal = path.join(diagnosticsFixture, 'internal');
  await mkdir(internal);
  const productionSource = `
    export function litDevWarnings() { return undefined; }
    export function devWarn(_message) {}
    export function devWarnOnce(_key, _message) {}
    export function warnLocaleFallback(_locale, _key) {}
    export function warnDeprecatedUsage(_host, _kind, _name, _replacement) {}
    export function deprecationWarningKey(tag, kind, name) { return 'lyra-deprecated:' + tag + ':' + kind + ':' + name; }
  `;
  await writeFile(path.join(internal, 'dev-warning.production.js'), productionSource);
  await writeFile(path.join(internal, 'dev-mode-attribute-warning.production.js'), `
    export function warnUnknownAttributes(_host, _observed = [], _known = []) {}
    export function warnThemeScopeUsage(_host) {}
    export function warnRetiredListener(_host, _type) {}
    export function watchRetiredProperties(_host) {}
    export function flushAliasWarnings(_host) {}
    export function settleAliasDefault(_host, _name, _constructed) {}
    export function supersedeAliasDefault(_host, _name, _constructed) {}
    export function warnAliasAttribute(_host, _attribute, _value, _reflecting) {}
    export function warnAliasWrite(_host, _alias, _partner, _next, _oldValue, _constructed) {}
  `);
  await compactBuildJavaScript(diagnosticsFixture);
  const compacted = await readFile(path.join(internal, 'dev-warning.production.js'), 'utf8');
  assert.equal(compacted.match(/@__NO_SIDE_EFFECTS__/gu)?.length, 5, 'every reviewed no-op is marked once');
  await compactBuildJavaScript(diagnosticsFixture);
  assert.equal(await readFile(path.join(internal, 'dev-warning.production.js'), 'utf8'), compacted, 'a second pass is stable');
  const consumer = await esbuild.build({
    stdin: {
      contents: `import { devWarnOnce, devWarn, warnDeprecatedUsage, litDevWarnings, deprecationWarningKey } from './internal/dev-warning.production.js';
        import { warnUnknownAttributes, warnRetiredListener, watchRetiredProperties, settleAliasDefault, warnAliasWrite } from './internal/dev-mode-attribute-warning.production.js';
        export function run(host) {
          devWarnOnce('key', \`<\${host.localName}>: discarded warning text\`);
          devWarn('discarded plain text');
          warnDeprecatedUsage(host, 'property', 'old', 'discarded replacement');
          warnUnknownAttributes(host, ['discarded-attribute']);
          warnRetiredListener(host, 'discarded-event');
          watchRetiredProperties(host, 'discarded-property');
          settleAliasDefault(host, 'discarded-alias', false);
          warnAliasWrite(host, 'discarded-alias', 'discarded-partner', 1, 2, true);
          return [litDevWarnings(), deprecationWarningKey('lr-x', 'property', 'kept')];
        }`,
      resolveDir: diagnosticsFixture,
    },
    bundle: true, write: false, format: 'esm', minify: true,
  });
  const bundle = consumer.outputFiles[0].text;
  assert.doesNotMatch(bundle, /discarded/u, 'consumer bundlers drop the production diagnostic calls and their text');
  const module = await import('data:text/javascript;base64,' + Buffer.from(bundle).toString('base64'));
  assert.deepEqual(module.run({ localName: 'lr-x' }), [undefined, 'lyra-deprecated:lr-x:property:kept']);
  await writeFile(path.join(internal, 'dev-warning.production.js'),
    productionSource.replace('devWarn(_message) {}', 'devWarn(message) { console.warn(message); }'));
  await assert.rejects(compactBuildJavaScript(diagnosticsFixture), /side-effect-free function inventory changed/u,
    'a diagnostic that gains a body is no longer marked side-effect free');
} finally {
  await rm(diagnosticsFixture, { recursive: true, force: true });
}

// A rejected initializer must drain sibling writes before a caller can remove the build tree.
const failedWriteFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-failed-write-'));
const originalReadFile = fs.promises.readFile;
const originalWriteFile = fs.promises.writeFile;
let releaseWrite;
let beginWrite;
let finishWrite;
const writeStarted = new Promise(resolve => { beginWrite = resolve; });
const writeReleased = new Promise(resolve => { releaseWrite = resolve; });
const writeFinished = new Promise(resolve => { finishWrite = resolve; });
let compaction;
try {
  const invalid = path.join(failedWriteFixture, 'internal/collection-snapshot.js');
  const sibling = path.join(failedWriteFixture, 'sibling.js');
  await mkdir(path.dirname(invalid));
  await writeFile(invalid, 'export const changedInitializer = true;');
  await writeFile(sibling, 'export const siblingValue = 1;');
  fs.promises.readFile = async (file, ...args) => {
    const source = await originalReadFile(file, ...args);
    if (file === invalid) await writeStarted;
    return source;
  };
  fs.promises.writeFile = async (file, ...args) => {
    if (file !== sibling) return originalWriteFile(file, ...args);
    beginWrite();
    await writeReleased;
    try { return await originalWriteFile(file, ...args); }
    finally { finishWrite(); }
  };
  syncBuiltinESMExports();
  let settled = false;
  compaction = compactBuildJavaScript(failedWriteFixture);
  compaction.then(() => { settled = true; }, () => { settled = true; });
  await writeStarted;
  await setImmediate();
  assert.equal(settled, false, 'compaction waits for the outstanding sibling write before rejecting');
  releaseWrite();
  await assert.rejects(compaction, /pure initializer inventory changed/u);
  await writeFinished;
} finally {
  releaseWrite();
  if (compaction) {
    await compaction.catch(() => {});
    await writeFinished;
  }
  fs.promises.readFile = originalReadFile;
  fs.promises.writeFile = originalWriteFile;
  syncBuiltinESMExports();
  await rm(failedWriteFixture, { recursive: true, force: true });
}

// Only unreachable private module markers are removable; declarations and every runtime route stay.
const pruneFixture = await mkdtemp(path.join(tmpdir(), 'lyra-prune-empty-js-'));
try {
  const dist = path.join(pruneFixture, 'dist');
  await mkdir(path.join(dist, 'patterns/deep'), { recursive: true });
  const protectedNames = ['public', 'condition', 'side-effect', 'main', 'module', 'browser', 'bin', 'package-import', 'static', 'dynamic', 'reexport', 'asset', 'nondot-url', 'require-resolve', 'alias-require', 'patterns/public', 'patterns/deep/public'];
  for (const name of [...protectedNames, 'private']) await writeFile(path.join(dist, `${name}.js`), 'export {};\n');
  await writeFile(path.join(dist, 'private.d.ts'), '/** Retained type contract. */\nexport interface PrivateType {}\n');
  await writeFile(path.join(dist, 'effect.js'), 'globalThis.pruneEffect = 1;\n');
  await writeFile(path.join(dist, 'entry.js'), `
    import './static.js';
    export * from './reexport.js';
    export const load = () => import('./dynamic.js');
    export const asset = new URL('./asset.js', import.meta.url);
    export const nondot = new URL('nondot-url.js', import.meta.url);
    export const requireTarget = require.resolve('./require-resolve.js');
    export const alias = requireFromPackage('./alias-require.js');
  `);
  const manifest = {
    exports: { '.': './dist/public.js', './conditional': { import: './dist/condition.js' }, './patterns/*': './dist/patterns/*.js' },
    imports: { '#private': { default: './dist/package-import.js' } },
    main: 'dist/main.js', module: './dist/module.js', browser: { 'dist/browser.js': false },
    bin: { cli: 'dist/bin.js' }, sideEffects: ['./dist/side-*.js'],
  };
  const result = await pruneEmptyBuildJavaScript(dist, manifest);
  assert.deepEqual(result.removedPaths, ['private.js']);
  for (const name of protectedNames) assert.equal(await readFile(path.join(dist, `${name}.js`), 'utf8'), 'export {};\n', `${name}: protected runtime route`);
  assert.match(await readFile(path.join(dist, 'private.d.ts'), 'utf8'), /Retained type contract/);
  assert.match(await readFile(path.join(dist, 'effect.js'), 'utf8'), /pruneEffect/);
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest)).removedPaths, [], 'idempotent pruning');

  // Unknown dynamic module names cannot prove an empty file unreachable.
  await writeFile(path.join(dist, 'private.js'), 'export {};\n');
  await writeFile(path.join(dist, 'unknown.js'), 'export const load = name => import(name);\n');
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest)).removedPaths, []);
  await writeFile(path.join(dist, 'unknown.js'), 'export const asset = name => new URL(name, import.meta.url);\n');
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest)).removedPaths, []);
  await writeFile(path.join(dist, 'unknown.js'), 'export const load = name => require.resolve(name);\n');
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest)).removedPaths, []);
  await writeFile(path.join(dist, 'unknown.js'), 'export const validate = name => new URL(name, document.baseURI);\n');
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest)).removedPaths, ['private.js'], 'ordinary URL validation is not a module loader');
  await writeFile(path.join(dist, 'private.js'), 'export {};\n');
  await rm(path.join(dist, 'unknown.js'));
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, { ...manifest, sideEffects: true })).removedPaths, []);

  // Parse all modules before removing any; an unsupported/broken module fails closed.
  await writeFile(path.join(dist, 'broken.js'), 'export const = ;');
  await assert.rejects(pruneEmptyBuildJavaScript(dist, manifest), /cannot parse/);
  assert.equal(await readFile(path.join(dist, 'private.js'), 'utf8'), 'export {};\n');
} finally {
  await rm(pruneFixture, { recursive: true, force: true });
}

const styleFixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-static-style-'));
try {
  const dist = path.join(styleFixture, 'dist');
  const components = path.join(dist, 'components', 'forms');
  const css = 'css`:host{color:red}/* 雪 */`';
  const literal = 'import{css}from"lit";const styles=' + css + ';export{styles};';
  const stylePath = name => path.join(components, name, name + '.styles.js');
  const classPath = name => path.join(components, name, name + '.class.js');
  for (const name of ['leaf', 'public', 'used', 'asset', 'dynamic', 'typed', 'side', 'collision', 'query', 'early', 'interpolation']) {
    await mkdir(path.dirname(stylePath(name)), { recursive: true });
    await writeFile(stylePath(name), name === 'interpolation' ? literal.replace('color:red', 'color:${1}') : literal);
    await writeFile(classPath(name), (name === 'early' ? 'console.log(sheet);' : '') + 'import{styles as sheet}from"./' + name + '.styles.js' + (name === 'query' ? '?raw' : '') + '";export{sheet};' +
      (name === 'collision' ? 'const lyraStaticStyleCss=1;export{lyraStaticStyleCss};' : ''));
  }
  await writeFile(path.join(dist, 'other.js'), [
    'export{styles}from"./components/forms/used/used.styles.js";',
    'new URL("./components/forms/asset/asset.styles.js?raw",import.meta.url);',
    'import("./components/forms/dynamic/dynamic.styles.js");',
  ].join('\n'));
  await writeFile(stylePath('typed').replace(/\.js$/u, '.d.ts'), 'export declare const styles: unknown;');
  const manifest = { exports: { './style': './dist/components/forms/public/public.styles.js' }, sideEffects: ['./dist/components/forms/side/*.js'] };
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest)).removedPaths, []);
  const { removedPaths } = await pruneEmptyBuildJavaScript(dist, manifest, { foldStaticStyles: true });
  assert.deepEqual(removedPaths, ['components/forms/leaf/leaf.styles.js']);
  const consumer = await readFile(classPath('leaf'), 'utf8');
  assert.ok(consumer.includes('const sheet=lyraStaticStyleCss' + css.slice(3)));
  for (const name of ['public', 'used', 'asset', 'dynamic', 'typed', 'side', 'collision', 'query', 'early', 'interpolation']) {
    assert.ok(fs.existsSync(stylePath(name)), name);
  }
  assert.deepEqual((await pruneEmptyBuildJavaScript(dist, manifest, { foldStaticStyles: true })).removedPaths, []);

  const internal = path.join(dist, 'internal');
  await mkdir(internal);
  const fragments = path.join(internal, 'interactive-control.styles.js');
  const fill = 'function activeFill(base){return unsafeCSS(`color-mix(in oklab, ${base}, red)`)}';
  const shared = 'import{css,unsafeCSS}from"lit";const ring=/* @__PURE__ */(()=>css`outline:none;`)();' +
    fill + 'export{activeFill,ring};';
  const dependencies = 'import{ring,activeFill}from"../../../internal/interactive-control.styles.js";import{css}from"lit";';
  const template = 'css`a{content:"雪";${ring}color:${activeFill("blue")}}`';
  const component = dependencies + 'const styles=' + template + ';export{styles};';
  const rejected = {
    effect: 'log();' + component,
    argument: component.replace('"blue"', 'color()'),
    capture: component.replace('${ring}', '${outer}'),
    getter: component.replace('${ring}', '${ring.cssText}'),
    alias: component.replace('ring,activeFill', 'ring as activeFill,activeFill as ring'),
    lexical: component,
    shadow: component,
    reexport: component,
    shared: component,
  };
  const element = 'export class Element{static{this.styles=[sheet]}}';
  for (const [name, source] of Object.entries({ accepted: component, ...rejected })) {
    await mkdir(path.dirname(stylePath(name)));
    await writeFile(stylePath(name), source);
    await writeFile(classPath(name), 'import"./first.js";import{styles as sheet}from"./' + name +
      '.styles.js";import"./last.js";' + element +
      (name === 'reexport' ? 'export{sheet};' : '') +
      (name === 'lexical' ? 'export const read=()=>r\\u0069ng;' : '') +
      (name === 'shadow' ? 'export function read(css){return css}' : ''));
  }
  await writeFile(path.join(dist, 'shared.js'), 'import("./components/forms/shared/shared.styles.js");');
  const fold = async () => (await pruneEmptyBuildJavaScript(dist, manifest, { foldStaticStyles: true })).removedPaths;
  for (const unsafe of [shared.replace('return unsafeCSS', 'track();return unsafeCSS'),
    shared.replace('const ring=', 'let ring='), shared.replace('(()=>css', '(()=>other')]) {
    await writeFile(fragments, unsafe);
    assert.deepEqual(await fold(), [], unsafe);
  }
  await writeFile(fragments, shared);
  assert.deepEqual(await fold(), ['components/forms/accepted/accepted.styles.js']);
  assert.equal(await readFile(classPath('accepted'), 'utf8'),
    'import"./first.js";' + dependencies + 'const sheet=' + template + ';import"./last.js";' + element);
  assert.equal(await readFile(fragments, 'utf8'), shared, 'shared declarations and pure annotations remain intact');
  for (const [name, source] of Object.entries(rejected)) assert.equal(await readFile(stylePath(name), 'utf8'), source);
  assert.deepEqual(await fold(), []);

  // Fragments built from other style modules move too, as long as every value is constant.
  await writeFile(path.join(internal, 'icon.styles.js'), 'import{css,unsafeCSS}from"lit";import{ring}from"./interactive-control.styles.js";' +
    'const cache=new Map;const names=["a","b"];const area=/* @__PURE__ */(()=>css`${ring}inline-size:1px;`)();' +
    'function icon(selector,{color="red"}={}){const all=names.map(name=>`${selector} ${name}`).join(", ");return unsafeCSS(`${all}{color:${color};${area.cssText}}`)}' +
    'function cached(key){return cache.get(key)}function page(){return unsafeCSS(document.title)}function shadow(){const list=names.map(document=>document);return unsafeCSS(document.title)}export{area,cached,icon,page,shadow};');
  await writeFile(path.join(internal, 'stateful.styles.js'), 'import{css}from"lit";import{open}from"./open.js";const outer=css`${open}`;export{outer};');
  await writeFile(path.join(internal, 'open.js'), 'export const open=1;');
  const icons = names => `import{css}from"lit";import{${names}}from"../../../internal/icon.styles.js";const styles=`;
  await writeFile(path.join(internal, 'custom.styles.js'), 'function css(){return "different"}export{css};');
  const moved = {
    nested: literal.replace('color:red', 'color:${css`red`}'),
    list: icons('area,icon') + '[css`a{${area}}`,icon("b",{color:"blue"})];export{styles};',
    text: icons('icon') + 'css`a{${icon("b").cssText}}`;export{styles};',
  };
  const kept = {
    cache: icons('cached') + 'css`${cached("b")}`;export{styles};',
    customTag: literal.replace('from"lit"', 'from"../../../internal/custom.styles.js"'),
    scoped: icons('shadow') + 'css`${shadow()}`;export{styles};',
    dynamicValue: literal.replace('color:red', 'color:${Date.now()}'),
    document: icons('page') + 'css`${page()}`;export{styles};',
    outside: 'import{css}from"lit";import{outer}from"../../../internal/stateful.styles.js";const styles=css`${outer}`;export{styles};',
    call: icons('icon') + '[css`a{}`,register(icon("b"))];export{styles};',
  };
  for (const [name, source] of Object.entries({ ...moved, ...kept })) {
    await mkdir(path.dirname(stylePath(name)));
    await writeFile(stylePath(name), source);
    await writeFile(classPath(name), 'import{styles as sheet}from"./' + name + '.styles.js";' + element);
  }
  assert.deepEqual((await fold()).sort(), Object.keys(moved).sort().map(name => `components/forms/${name}/${name}.styles.js`));
  for (const [name, source] of Object.entries(moved)) {
    assert.equal(await readFile(classPath(name), 'utf8'), source.replace('const styles=', 'const sheet=').replace('export{styles};', '') + element);
  }
  for (const [name, source] of Object.entries(kept)) assert.equal(await readFile(stylePath(name), 'utf8'), source);
} finally {
  await rm(styleFixture, { recursive: true, force: true });
}

console.log('published JavaScript compaction test passed.');
