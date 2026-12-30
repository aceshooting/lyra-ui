import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stageScripts } from '../../../scripts/lib/coverage/staged-script.mjs';
import { englishDefaultsModuleSource } from '../../lyra-ui/scripts/locale-english-defaults.mjs';
import { assembledCatalogKeys, buildTranslations as assemble, parseStringLiteral, replaceDirectory } from './build.mjs';
import {
  relativeSpecifiersOutsideCatalog,
  retargetCatalogImports,
  retargetLocaleLoaders,
} from '../../lyra-ui/scripts/translations-companion.mjs';

test('catalog modules import the public localization entry', () => {
  assert.equal(
    retargetCatalogImports('import{registerLyraLocale}from"../../internal/localization-runtime.js";x()'),
    'import{registerLyraLocale}from"@aceshooting/lyra-ui/localization.js";x()',
  );
  assert.deepEqual(relativeSpecifiersOutsideCatalog('import"./fr/forms.js";import{a}from"../../internal/x.js"'), ['../../internal/x.js']);
  assert.deepEqual(relativeSpecifiersOutsideCatalog('import"../de/forms.js";import"../../internal/x.js"', 'de-CH/forms.js'), ['../../internal/x.js']);
});

test('locale loaders import the companion package', () => {
  assert.equal(
    retargetLocaleLoaders('{fr:()=>import("../translations/fr.js"),"de-CH":()=>import("../translations/de-CH.js")}'),
    '{fr:()=>import("@aceshooting/lyra-translations/fr.js"),"de-CH":()=>import("@aceshooting/lyra-translations/de-CH.js")}',
  );
});

test('catalog boundary accepts sibling imports and rejects traversal in module specifiers', () => {
  assert.deepEqual(relativeSpecifiersOutsideCatalog('import "../de/forms.js"; const text = "../outside.js";', 'de-CH/forms.js'), []);
  for (const specifier of ['../../outside.js', './../../../outside.js', './x/../../../outside.js']) {
    assert.deepEqual(relativeSpecifiersOutsideCatalog(`import "${specifier}";`, 'de-CH/forms.js'), [specifier]);
  }
  assert.deepEqual(relativeSpecifiersOutsideCatalog('export { x } from "../../outside.js";', 'de-CH/forms.js'), ['../../outside.js']);
  assert.deepEqual(relativeSpecifiersOutsideCatalog('import("../../outside.js")', 'de-CH/forms.js'), ['../../outside.js']);
});

/** Assemble against fixture catalogs, whose English-default list is empty unless the test supplies one. */
function buildTranslations(options) {
  if (options.englishDefaults === undefined && options.source !== undefined) {
    const englishDefaults = join(dirname(options.source), 'no-english-defaults.ts');
    writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map()));
    return assemble({ ...options, englishDefaults });
  }
  return assemble(options);
}

function assemblyFixture(context, entries = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-translations-build-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, 'catalogs');
  const target = join(root, 'output');
  mkdirSync(source);
  for (const [file, content] of Object.entries(entries)) {
    const path = join(source, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  return { source, target };
}

test('assembles nested catalogs with public imports and replaces stale output', context => {
  const nested = `import '../de/forms.js';\nimport { registerLyraLocale } from '../../internal/localization-runtime.js';\n`;
  const { source, target } = assemblyFixture(context, {
    'de/forms.js': 'export const forms = {};\n',
    'de-CH/forms.js': nested,
    'fr.js': 'export const locale = {};\n',
    'pseudo/ar-XB.js': 'throw new Error();\n',
    'fr.json': '{}\n',
    'de/forms.js.map': '{}\n',
  });
  mkdirSync(target);
  writeFileSync(join(target, 'obsolete.js'), 'obsolete');

  assert.equal(buildTranslations({ source, target }), 3);
  assert.equal(readFileSync(join(target, 'de/forms.js'), 'utf8'), 'export const forms = {};\n');
  assert.equal(readFileSync(join(target, 'de-CH/forms.js'), 'utf8'),
    `import '../de/forms.js';\nimport { registerLyraLocale } from '@aceshooting/lyra-ui/localization.js';\n`);
  assert.equal(readFileSync(join(target, 'fr.js'), 'utf8'), 'export const locale = {};\n');
  assert.equal(readFileSync(join(target, 'side-effect-only.d.ts'), 'utf8'), 'export {};\n');
  assert.deepEqual(readdirSync(join(target, 'types')), ['forms.d.ts'], 'locales share one declaration per family');
  for (const file of ['pseudo', 'fr.json', 'de/forms.js.map', 'obsolete.js']) {
    assert.equal(existsSync(join(target, file)), false, file);
  }
});

const ownPackage = dirname(dirname(fileURLToPath(import.meta.url)));

/** The assembler and its lyra-ui helper staged into `packages/*` of a scratch repository. */
function stagedAssembler(root) {
  const packageDir = join(root, 'packages', 'lyra-translations');
  const [builder] = stageScripts({ from: ownPackage, to: packageDir, files: ['scripts/build.mjs'] });
  stageScripts({
    from: join(ownPackage, '..', 'lyra-ui'), to: join(root, 'packages', 'lyra-ui'),
    files: ['scripts/translations-companion.mjs', 'scripts/is-main-module.mjs', 'src/internal/locale-english-defaults.generated.ts'],
  });
  writeFileSync(join(root, 'packages', 'lyra-ui', 'src/internal/locale-english-defaults.generated.ts'), englishDefaultsModuleSource(new Map()));
  return { packageDir, builder, catalogs: join(root, 'packages', 'lyra-ui', 'dist', 'translations') };
}

test('the CLI assembles catalogs using its default package paths', context => {
  const { source: root } = assemblyFixture(context);
  const { packageDir, builder, catalogs } = stagedAssembler(root);
  mkdirSync(catalogs, { recursive: true });
  writeFileSync(join(catalogs, 'fr.js'), 'export {};\n');

  assert.equal(execFileSync(process.execPath, [builder], { encoding: 'utf8' }), 'Locale catalogs assembled: 1 modules.\n');
  assert.equal(readFileSync(join(packageDir, 'dist', 'fr.js'), 'utf8'), 'export {};\n');
  assert.equal(readFileSync(join(packageDir, 'dist', 'side-effect-only.d.ts'), 'utf8'), 'export {};\n');
});

test('refuses a missing catalog source', context => {
  const { source, target } = assemblyFixture(context);
  rmSync(source, { recursive: true });
  assert.throws(() => buildTranslations({ source, target }), /dist\/translations is missing/u);
  assert.equal(existsSync(target), false);
});

test('refuses a source containing only pseudo-locales and non-JavaScript files', context => {
  const { source, target } = assemblyFixture(context, {
    'pseudo/ar-XB.js': 'export {};\n',
    'fr.json': '{}\n',
  });
  assert.throws(() => buildTranslations({ source, target }), /emitted no locale catalogs/u);
  assert.equal(existsSync(join(target, 'side-effect-only.d.ts')), false);
});

for (const file of ['fr.js', 'de-CH/forms.js']) {
  test(`refuses an escaping import in ${file}`, context => {
    const { source, target } = assemblyFixture(context, { [file]: `export { value } from '../../outside.js';\n` });
    assert.throws(() => buildTranslations({ source, target }), /imports outside the catalog tree: \.\.\/\.\.\/outside\.js/u);
    assert.equal(existsSync(join(target, file)), false);
    assert.equal(existsSync(join(target, 'side-effect-only.d.ts')), false);
  });
}

test('the CLI exits non-zero and names the build to run when lyra-ui has not been built', context => {
  const { source: root } = assemblyFixture(context);
  const { packageDir, builder } = stagedAssembler(root);
  const result = spawnSync(process.execPath, [builder], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /packages\/lyra-ui\/dist\/translations is missing; run `pnpm --filter @aceshooting\/lyra-ui build` first/u);
  assert.equal(existsSync(join(packageDir, 'dist')), false);
});

test('only a top-level pseudo directory stays in lyra-ui; a nested one is an ordinary slice', context => {
  const { source, target } = assemblyFixture(context, {
    'pseudo/ar-XB.js': 'export {};\n',
    'fr/pseudo/forms.js': 'export const slice = 1;\n',
    'fr.js': 'export {};\n',
  });
  assert.equal(buildTranslations({ source, target }), 2);
  assert.equal(existsSync(join(target, 'pseudo')), false);
  assert.equal(readFileSync(join(target, 'fr/pseudo/forms.js'), 'utf8'), 'export const slice = 1;\n');
});

test('reports the first offending catalog in name order and writes nothing after it', context => {
  const { source, target } = assemblyFixture(context, {
    'z.js': `export { value } from '../../z-outside.js';\n`,
    'm.js': 'export {};\n',
    'a.js': `export { value } from '../../a-outside.js';\n`,
  });
  assert.throws(() => buildTranslations({ source, target }), /a\.js imports outside the catalog tree: \.\.\/\.\.\/a-outside\.js/u);
  for (const file of ['a.js', 'm.js', 'z.js', 'side-effect-only.d.ts']) assert.equal(existsSync(join(target, file)), false, file);
});

test('packs repeated catalog keys while preserving registration arguments and their order', async context => {
  const strings = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [
    'documentEditorParagraph' + i, ['Open', 'Écrire « {name} »', 'Line\n"two"', ''][i % 4],
  ]));
  const entries = Object.entries(strings).map(([key, value]) => key + ':' + JSON.stringify(value));
  const { source, target } = assemblyFixture(context);
  const runtime = 'import{registerLyraLocale}from"../../internal/localization-runtime.js";';
  async function assembleFrench(properties) {
    const catalog = runtime + 'const strings={' + properties.join(',') + '};registerLyraLocale("fr",strings,{dir:"ltr"});';
    writeFileSync(join(source, 'fr.js'), catalog);
    buildTranslations({ source, target });
    const output = readFileSync(join(target, 'fr.js'), 'utf8');
    const stub = output.replace('import{registerLyraLocale}from"@aceshooting/lyra-ui/localization.js";',
      'export let call;const registerLyraLocale=(...args)=>{call=args};');
    const { call } = await import('data:text/javascript;base64,' + Buffer.from(stub).toString('base64'));
    return { output, call, original: retargetCatalogImports(catalog) };
  }
  for (const lastValue of ['"Open"', '"left|right"', '"a|b~c"', '"a|b~c\\u001fd"', "'single quoted'", '`template $1\\nline`', '"\\x41"']) {
    const { call, output, original } = await assembleFrench([...entries, 'documentEditorParagraphLast:' + lastValue]);
    assert.ok(Buffer.byteLength(output) < Buffer.byteLength(original));
    assert.equal(output.includes('Object.fromEntries'), false);
    assert.equal(call[0], 'fr');
    assert.deepEqual(Object.entries(call[1]).slice(0, -1), Object.entries(strings));
    assert.equal(call[1].documentEditorParagraphLast, {
      '"Open"': 'Open',
      '"left|right"': 'left|right',
      '"a|b~c"': 'a|b~c',
      '"a|b~c\\u001fd"': 'a|b~c\u001fd',
      "'single quoted'": 'single quoted',
      '`template $1\\nline`': 'template $1\nline',
      '"\\x41"': 'A',
    }[lastValue]);
    assert.deepEqual(call[2], { dir: 'ltr' });
  }
  // Interpolated template literals stay untouched rather than being misparsed as plain strings.
  const interpolated = await assembleFrench([...entries, 'documentEditorParagraphLast:`hi ${"x"}`']);
  assert.equal(interpolated.output, interpolated.original);
  // Invalid escapes fall back cleanly to the array form without throwing or corrupting the value.
  writeFileSync(join(source, 'fr.js'), runtime + 'const strings={' + [...entries, 'documentEditorParagraphLast:"\\01"'].join(',') + '};registerLyraLocale("fr",strings,{dir:"ltr"});');
  buildTranslations({ source, target });
  const octalOutput = readFileSync(join(target, 'fr.js'), 'utf8');
  assert.equal(octalOutput.includes('["Open"'), true);
  assert.equal(octalOutput.includes('"\\01"'), true);
  const mixed = Array.from({ length: 250 }, (_, i) => (i % 2 ? 'first' : 'second') + i + ':"Open"');
  const { call, output, original } = await assembleFrench(mixed);
  assert.ok(Buffer.byteLength(output) < Buffer.byteLength(original));
  assert.deepEqual(Object.entries(call[1]), mixed.map(property => [property.split(':')[0], 'Open']));
  const plural = { one: '{count} item', many: '{count} items', other: '{count} items' };
  const withPlurals = entries.map((entry, i) => i % 7 === 3
    ? entry.split(':')[0] + ':{' + Object.entries(plural).map(([category, text]) => category + ':' + JSON.stringify(text)).join(',') + '}'
    : entry);
  const pluralBuild = await assembleFrench([...withPlurals, "documentEditorSingle:{one:'a',other:'b'}"]);
  assert.ok(Buffer.byteLength(pluralBuild.output) < Buffer.byteLength(pluralBuild.original));
  assert.deepEqual(Object.entries(pluralBuild.call[1]), [
    ...Object.entries(strings).map(([key, value], i) => [key, i % 7 === 3 ? plural : value]),
    ['documentEditorSingle', { one: 'a', other: 'b' }],
  ]);
  // The key itself can be a prefix. A standalone key resets it before the next run.
  const run = name => [name, ...Array.from({ length: 60 }, (_, i) => name + i)];
  const grouped = [...run('documentEditorParagraph'), 'single', ...run('viewerAnnotation')];
  for (const value of ['a', { one: 'a', other: 'b' }]) {
    const expected = grouped.map((key, i) => [key, key === 'single' ? value : String(i)]);
    const built = await assembleFrench(expected.map(([key, text]) => key + ':' +
      (typeof text === 'string' ? JSON.stringify(text) : '{one:"a",other:"b"}')));
    assert.match(built.output, /:documentEditorParagraph  0/u);
    assert.deepEqual(assembledCatalogKeys(built.output), grouped);
    assert.deepEqual(Object.entries(built.call[1]), expected);
    assert.throws(() => assembledCatalogKeys(built.output.replace(':documentEditorParagraph', '!')), /unsupported catalog module/u);
  }
  // The short common prefix "form" should not hide better groups within a small slice.
  const nested = [...run('formInput').slice(0, 12), ...run('formValidation').slice(0, 12), 'other'];
  const small = await assembleFrench(nested.map((key, index) => key + ':' + JSON.stringify(String(index))));
  assert.match(small.output, /:formInput  0 .*:formValidation  0 .*: other/u);
  assert.deepEqual(assembledCatalogKeys(small.output), nested);
  assert.deepEqual(Object.entries(small.call[1]), nested.map((key, index) => [key, String(index)]));
  for (const properties of [[], ['short:"small"'], ['plural:{one:"a",other:"b"}']]) {
    const { output, original } = await assembleFrench(properties);
    assert.equal(output, original);
  }
});

test('omits only the listed English-default messages and fails when the list and catalogs disagree', context => {
  const runtime = 'import{registerLyraLocale}from"../../internal/localization-runtime.js";';
  const catalog = runtime + `const strings={keep:"Garder",same:"Same",tick:\`T\`,'quoted':"Q",plural:{one:"un",other:"x{y}"},tail:'T'};registerLyraLocale("fr",strings);`;
  const { source, target } = assemblyFixture(context, { 'fr/forms.js': catalog, 'fr/data.js': 'export {};\n', 'de/forms.js': catalog });
  const englishDefaults = join(source, '..', 'english.ts');
  writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map([['fr', ['same', 'tick', 'quoted', 'plural', 'tail']]])));
  buildTranslations({ source, target, englishDefaults });
  const output = readFileSync(join(target, 'fr/forms.js'), 'utf8');
  assert.match(output, /const strings=\{keep:"Garder"\};registerLyraLocale\("fr",strings\);$/u);
  assert.match(readFileSync(join(target, 'de/forms.js'), 'utf8'), /same:"Same"/u);
  writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map([['fr', ['same', 'absent']]])));
  assert.throws(() => buildTranslations({ source, target, englishDefaults }), /fr: the published catalogs do not carry exactly/u);
  // The same key removed from two slices does not stand in for a listed key that is absent.
  writeFileSync(join(source, 'fr/data.js'), catalog);
  writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map([['fr', ['same', 'absent']]])));
  assert.throws(() => buildTranslations({ source, target, englishDefaults }), /fr: the published catalogs do not carry exactly/u);
  writeFileSync(join(source, 'fr/data.js'), 'export {};\n');
  for (const broken of ['const strings={a:1};', 'const strings={a:`${x}`};', 'const strings={a:"open', 'const strings={a:{one:"x"', 'const strings={a b};']) {
    writeFileSync(join(source, 'fr/forms.js'), broken);
    writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map([['fr', ['a']]])));
    assert.throws(() => buildTranslations({ source, target, englishDefaults }), /catalog module/u, broken);
  }
});

// Resolves every built-in message for every shipped locale (and a regional variant of each) through
// lyra-ui's real runtime, once with lyra-ui's complete compiled catalogs and once with the assembled
// ones, and prints the results as JSON.
const RESOLVE_ALL = `
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [catalogs, dist] = process.argv.slice(1);
const runtime = await import(pathToFileURL(join(dist, 'internal', 'localization-runtime.js')));
const { LYRA_DEFAULT_STRINGS: defaults } = await import(pathToFileURL(join(dist, 'localization.js')));
const tags = readdirSync(catalogs).filter(name => name.endsWith('.js')).map(name => name.slice(0, -3));
for (const tag of tags) await import(pathToFileURL(join(catalogs, tag + '.js')));
const requests = [...new Set(tags.flatMap(tag => [tag, tag + '-ZZ', tag.split('-')[0]]))].sort();
const result = {};
for (const locale of requests) {
  const host = { parentElement: null, ownerDocument: null, getAttribute: name => (name === 'lang' ? locale : null), getRootNode() { return this; } };
  // Danish selects the singular form for fractions such as 0.1, unlike English.
  const valuesToCheck = [undefined, { count: 1 }, { count: 5 }];
  if (locale.split('-')[0] === 'da') valuesToCheck.push({ count: 0.1 });
  result[locale] = Object.keys(defaults).map(key => valuesToCheck
    .map(values => runtime.resolveLyraString(host, key, undefined, undefined, values, defaults)).join('\\u0000'));
}
process.stdout.write(JSON.stringify(result));
`;

test('assembled catalogs resolve every message exactly as the complete catalogs do', context => {
  const lyraDist = join(ownPackage, '..', 'lyra-ui', 'dist');
  assert.ok(existsSync(join(lyraDist, 'translations')), 'build lyra-ui first: pnpm --filter @aceshooting/lyra-ui build');
  // Inside node_modules so the assembled catalogs resolve the workspace lyra-ui, outside the
  // package's own source scan.
  const target = mkdtempSync(join(ownPackage, 'node_modules', '.equivalence-'));
  context.after(() => rmSync(target, { recursive: true, force: true }));
  buildTranslations({ target });
  const resolveAll = catalogs => JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', RESOLVE_ALL, catalogs, lyraDist], { encoding: 'utf8', maxBuffer: 1 << 30 }));
  const complete = resolveAll(join(lyraDist, 'translations'));
  const assembled = resolveAll(target);
  assert.deepEqual(Object.keys(assembled), Object.keys(complete));
  const differing = Object.keys(complete).filter(locale => JSON.stringify(complete[locale]) !== JSON.stringify(assembled[locale]));
  assert.deepEqual(differing, []);
  assert.ok(Object.keys(complete).length > 80);
});

test('parseStringLiteral decodes ECMAScript string and template escapes and rejects invalid forms', () => {
  assert.equal(parseStringLiteral('"\\b\\f\\n\\r\\t\\v\\\\\\\'\\"\\`\\$"'), '\b\f\n\r\t\v\\\'"`$');
  assert.equal(parseStringLiteral("'a\\0b'"), 'a\0b');
  assert.equal(parseStringLiteral('"\\x41\\u00e9\\u{1f600}\\/"'), 'Aé😀/');
  assert.equal(parseStringLiteral('"line\\\nbreak\\\r\nnext\\\rend\\\u2028ok\\\u2029!"'), 'linebreaknextendok!');
  assert.equal(parseStringLiteral('`a\r\nb\rc$1`'), 'a\nb\nc$1');
  for (const invalid of ["'\\01'", "'\\1'", '"\\x4g"', '"\\u123"', '"\\u{}"', '"\\u{12"', '"\\u{110000}"']) {
    assert.equal(parseStringLiteral(invalid), undefined, invalid);
  }
});

test('a refused assembly keeps the previous output and leaves no staging directory', context => {
  const { source, target } = assemblyFixture(context, { 'fr.js': 'export const locale = 1;\n' });
  const englishDefaults = join(source, '..', 'english.ts');
  buildTranslations({ source, target });
  const kept = readdirSync(join(source, '..')).sort();
  writeFileSync(join(source, 'de.js'), `export { value } from '../../outside.js';\n`);
  assert.throws(() => buildTranslations({ source, target }), /imports outside the catalog tree/u);
  rmSync(join(source, 'de.js'));
  writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map([['sw', ['close']]])));
  assert.throws(() => buildTranslations({ source, target, englishDefaults }), /sw: the published catalogs do not carry exactly/u,
    'a listed locale that lyra-ui no longer emits is named');
  rmSync(join(source, 'fr.js'));
  assert.throws(() => buildTranslations({ source, target }), /emitted no locale catalogs/u);
  assert.equal(readFileSync(join(target, 'fr.js'), 'utf8'), 'export const locale = 1;\n');
  assert.deepEqual(readdirSync(join(source, '..')).sort(), [...kept, 'english.ts'].sort());
});

test('a swap that fails after the previous output moved aside puts that output back', context => {
  const { source, target } = assemblyFixture(context, { 'fr.js': 'export const locale = 1;\n' });
  buildTranslations({ source, target });
  const kept = readdirSync(dirname(target)).sort();
  writeFileSync(join(source, 'fr.js'), 'export const locale = 2;\n');
  const rename = fs.renameSync;
  const swap = context.mock.method(fs, 'renameSync', (from, to) => {
    if (to === target && !String(from).endsWith('.previous')) throw Object.assign(new Error('swap refused'), { code: 'EXDEV' });
    return rename(from, to);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => buildTranslations({ source, target }), /swap refused/u);
  } finally {
    swap.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(readFileSync(join(target, 'fr.js'), 'utf8'), 'export const locale = 1;\n');
  assert.deepEqual(readdirSync(dirname(target)).sort(), kept, 'neither the staging nor the moved-aside directory is left');
});

test('a top-level catalog follows the English-default list of the locale its file names', context => {
  const catalog = 'import{registerLyraLocale}from"../internal/localization-runtime.js";const strings={keep:"Garder",same:"Same"};registerLyraLocale("pt-BR",strings);'
    .replace('"../internal', '"../../internal');
  const { source, target } = assemblyFixture(context, { 'pt-BR.js': catalog });
  const englishDefaults = join(source, '..', 'english.ts');
  writeFileSync(englishDefaults, englishDefaultsModuleSource(new Map([['pt-br', ['same']]])));
  buildTranslations({ source, target, englishDefaults });
  assert.match(readFileSync(join(target, 'pt-BR.js'), 'utf8'), /const strings=\{keep:"Garder"\};/u);
});

test('message text and comments that read like imports are not module specifiers', context => {
  const catalog = `import{registerLyraLocale}from"../../internal/localization-runtime.js";/* from "../../x.js" */const strings={a:"Type import \\"../../../outside.js\\"",b:'from "../../../y.js"',c:\`import("../../../z.js")\`};registerLyraLocale("fr",strings);`;
  const { source, target } = assemblyFixture(context, { 'fr/forms.js': catalog });
  assert.equal(buildTranslations({ source, target }), 1);
  assert.deepEqual(relativeSpecifiersOutsideCatalog('import(`../../outside.js`)', 'fr/forms.js'), ['../../outside.js']);
  assert.throws(() => relativeSpecifiersOutsideCatalog(String.raw`import "\x2e./../outside.js"`, 'fr/forms.js'), /escaped module specifier/u);
});

test('reads the keys of literal, compact and aggregate modules and refuses any other shape', context => {
  const keys = Array.from({ length: 60 }, (_, index) => `documentEditorParagraph${index}`);
  const catalog = extra => `import{registerLyraLocale}from"../../internal/localization-runtime.js";const strings={${keys.map(key => `${key}:"Open"`).join(',')}${extra}};registerLyraLocale("fr",strings);`;
  for (const extra of ['', ',other:"x"', ',documentEditorPlural:{one:"a",other:"b"}', ',documentEditorOctal:"\\01"']) {
    const { source, target } = assemblyFixture(context, { 'fr.js': catalog(extra) });
    buildTranslations({ source, target });
    const output = readFileSync(join(target, 'fr.js'), 'utf8');
    assert.match(output, /\.split\(" "\)/u, 'the compact form');
    const expected = [...keys, ...(extra ? [extra.slice(1, extra.indexOf(':'))] : [])];
    assert.deepEqual(assembledCatalogKeys(output), expected);
    assert.deepEqual(assembledCatalogKeys(catalog(extra)), expected);
  }
  assert.deepEqual(assembledCatalogKeys('import"./fr/forms.js";\n'), []);
  assert.throws(() => assembledCatalogKeys('registerLyraLocale("fr",make());'), /unsupported catalog module/u);
  assert.throws(() => assembledCatalogKeys('const strings={a:"x"+b};registerLyraLocale("fr",strings);'), /catalog module/u);
});

test('a failed swap puts the previous output back', context => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-translations-swap-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const staging = join(root, 'staging'), target = join(root, 'dist');
  mkdirSync(staging);
  const refuse = (from, to) => { if (from === staging) throw new Error('swap refused'); renameSync(from, to); };
  assert.throws(() => replaceDirectory(staging, target, refuse), /swap refused/u);
  assert.equal(existsSync(target), false, 'nothing to put back');
  mkdirSync(target);
  writeFileSync(join(target, 'kept.js'), '');
  assert.throws(() => replaceDirectory(staging, target, refuse), /swap refused/u);
  assert.deepEqual(readdirSync(target), ['kept.js']);
  replaceDirectory(staging, target);
  assert.deepEqual(readdirSync(root), ['dist']);
  assert.deepEqual(readdirSync(target), []);
});
