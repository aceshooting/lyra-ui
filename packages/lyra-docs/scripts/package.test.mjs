import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { staticModuleSpecifiers } from '../../lyra-ui/scripts/module-specifiers.mjs';
import { eagerEngineImports } from './lib/engine-imports.mjs';
import { renderedControlTags } from './lib/editor-tags.mjs';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));

/** Walk static imports and re-exports from a built `dist/` entry, returning relative local files and external specifiers. */
function staticReachability(entryRelPath) {
  const entryFile = resolve(packageRoot, entryRelPath);
  const visited = new Set();
  const localFiles = new Set();
  const externalSpecifiers = new Set();
  const visit = file => {
    if (visited.has(file)) return;
    visited.add(file);
    localFiles.add(relative(packageRoot, file).replaceAll('\\', '/'));
    for (const specifier of staticModuleSpecifiers(file, readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('.')) visit(resolve(file, '..', specifier));
      else externalSpecifiers.add(specifier);
    }
  };
  visit(entryFile);
  return { localFiles, externalSpecifiers };
}

test('root and session entries resolve without a DOM, engine, fetch or stylesheet side effects', async () => {
  for (const specifier of ['@aceshooting/lyra-docs', '@aceshooting/lyra-docs/docx']) {
    const source = `globalThis.window = undefined; globalThis.document = undefined;
      globalThis.HTMLElement = undefined;
      globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
      const entry = await import(${JSON.stringify(specifier)});
      const expected = ${JSON.stringify(specifier)}.endsWith('/docx') ? ['DOCX_BATCH_LIMITS', 'DOCX_COMMAND_CATALOG', 'DOCX_FRAGMENT_LIMITS', 'DOCX_REMOTE_LIMITS', 'buildDocxCommandAction', 'createDocxSession', 'docxPreviewToChangeReviewFiles', 'docxPreviewToConfirmBarProposal', 'fetchDocxBytes', 'filterDocxBatchByReviewDecisions'] : [];
      if (JSON.stringify(Object.keys(entry).sort()) !== JSON.stringify(expected)) throw new Error('Unexpected runtime export');
      if (entry.createDocxSession) {
        const result = entry.createDocxSession({ mount: {} });
        if (result.ok || result.code !== 'invalid-mount') throw new Error('Expected invalid mount refusal');
      }`;
    execFileSync(process.execPath, ['--input-type=module', '-e', source], { stdio: 'pipe' });
  }
  await assert.rejects(import('@aceshooting/lyra-docs/docx/session'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  await assert.rejects(import('@aceshooting/lyra-docs/docx/engine-port'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
});

test('the spreadsheet entry works without a DOM, an engine or a fetch', () => {
  const source = `globalThis.window = undefined; globalThis.document = undefined; globalThis.HTMLElement = undefined;
    globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
    const entry = await import('@aceshooting/lyra-docs/xlsx');
    const expected = ['XLSX_LIMITS', 'XLSX_MEDIA_TYPES', 'XLSX_REMOTE_LIMITS', 'createXlsxSession', 'fetchXlsxBytes', 'inspectXlsxPackage', 'parseXlsxCellName', 'xlsxCellName', 'xlsxColumnName'];
    if (JSON.stringify(Object.keys(entry).sort()) !== JSON.stringify(expected)) throw new Error('Unexpected runtime export');
    const session = entry.createXlsxSession().value;
    const opened = await session.open(new Uint8Array(4));
    if (opened.ok || opened.code !== 'invalid-document') throw new Error('Expected a refusal');`;
  execFileSync(process.execPath, ['--input-type=module', '-e', source], { stdio: 'pipe' });
});

test('the root, session and editor-class entries never resolve the document engine', () => {
  // The engine is installed here, so only a resolution record can show an eager import.
  const directory = mkdtempSync(join(tmpdir(), 'lyra-docs-resolutions-'));
  try {
    const record = join(directory, 'resolutions.jsonl');
    writeFileSync(record, '');
    const hooks = `data:text/javascript,${encodeURIComponent(`
      import { appendFileSync } from 'node:fs';
      export async function resolve(specifier, context, nextResolve) {
        const result = await nextResolve(specifier, context);
        appendFileSync(process.env.LYRA_DOCS_RESOLUTIONS, JSON.stringify({ specifier, url: result.url }) + '\\n');
        return result;
      }`)}`;
    const source = `import { register } from 'node:module';
      register(${JSON.stringify(hooks)});
      globalThis.customElements = {
        get: () => undefined,
        define: () => { throw new Error('Unexpected component registration'); }
      };
      globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
      await import('@aceshooting/lyra-docs');
      await import('@aceshooting/lyra-docs/docx');
      await import('@aceshooting/lyra-docs/docx/editor.class');
      await import('@aceshooting/lyra-docs/xlsx/editor.class');`;
    execFileSync(process.execPath, ['--input-type=module', '-e', source], {
      env: { ...process.env, LYRA_DOCS_RESOLUTIONS: record },
      stdio: 'pipe',
    });
    const resolutions = readFileSync(record, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    assert.ok(resolutions.some(({ specifier }) => specifier === '@aceshooting/lyra-docs/docx'), 'the recorder saw the session entry');
    assert.deepEqual(
      resolutions.filter(({ specifier, url }) => specifier.startsWith('@docx-editor.dev/') || specifier.startsWith('#lyra-docx-engine/') || url.includes('/@docx-editor.dev/') || url.includes('/dist/engine/')),
      [],
      'no entry may resolve the document engine before a document is opened',
    );
    assert.deepEqual(resolutions.filter(({ specifier }) => specifier === 'saxes' || specifier === 'fflate'), [],
      'package admission and parsing load with the first open');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the class entries do not register an editor or its controls', () => {
  const source = `globalThis.customElements = {
    get: () => undefined,
    define: () => { throw new Error('Unexpected component registration'); }
  };
  globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
  const { LyraDocxEditor } = await import('@aceshooting/lyra-docs/docx/editor.class');
  const { LyraXlsxEditor } = await import('@aceshooting/lyra-docs/xlsx/editor.class');
  if (typeof LyraDocxEditor !== 'function' || typeof LyraXlsxEditor !== 'function') throw new Error('Missing editor class');`;
  execFileSync(process.execPath, ['--input-type=module', '-e', source], { stdio: 'pipe' });
});

test('the registration entry defines the editor and every rendered Lyra control', () => {
  const editorTags = readFileSync(new URL('../src/docx/editor-tags.ts', import.meta.url), 'utf8');
  const controls = renderedControlTags(editorTags).map((name) => `lr-${name}`);
  const deferred = [...readFileSync(new URL('../src/docx/editor.ts', import.meta.url), 'utf8')
    .matchAll(/\bimport\('@aceshooting\/lyra-ui\/components\/lr-([a-z][a-z0-9-]*)\.js'\)/gu)].map((match) => match[1]);
  assert(controls.length > 0);
  assert.deepEqual(deferred.sort(), [
    'checkbox', 'color-picker', 'combobox', 'command-palette', 'input', 'lite-chart',
    'number-input', 'option', 'popover', 'select', 'swatch-picker', 'textarea',
  ]);
  const source = `const definitions = new Map();
    globalThis.customElements = {
      get: name => definitions.get(name),
      define: (name, ctor) => {
        if (definitions.has(name)) throw new Error('Duplicate registration: ' + name);
        definitions.set(name, ctor);
      }
    };
    globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
    await import('@aceshooting/lyra-docs/docx/editor');
    const required = ${JSON.stringify(['lr-docx-editor', ...controls].sort())};
    const deferred = ${JSON.stringify(deferred)};
    const early = required.filter(name => deferred.includes(name.slice(3)) === definitions.has(name));
    if (early.length) throw new Error('Wrong first-paint registrations: ' + early.join(', '));
    const { loadDocumentControls } = await import(${JSON.stringify(new URL('../dist/docx/editor-controls.js', import.meta.url).href)});
    await loadDocumentControls(...deferred);
    const missing = required.filter(name => !definitions.has(name));
    if (missing.length) throw new Error('Missing registrations: ' + missing.join(', '));
    const { LyraDocxEditor } = await import('@aceshooting/lyra-docs/docx/editor.class');
    if (definitions.get('lr-docx-editor') !== LyraDocxEditor)
      throw new Error('Editor registration does not use the public class');`;
  execFileSync(process.execPath, ['--input-type=module', '-e', source], { stdio: 'pipe' });
});

test('the spreadsheet entry defines its editor and first-paint controls eagerly, and defers sheet controls', () => {
  const controls = renderedControlTags(readFileSync(new URL('../src/xlsx/editor-tags.ts', import.meta.url), 'utf8')).map((name) => `lr-${name}`);
  const deferred = [...readFileSync(new URL('../src/xlsx/editor.ts', import.meta.url), 'utf8')
    .matchAll(/\bimport\('@aceshooting\/lyra-ui\/components\/lr-([a-z][a-z0-9-]*)\.js'\)/gu)].map((match) => match[1]);
  assert(controls.length > 0);
  assert.deepEqual(deferred.sort(), ['data-grid', 'tab', 'tab-group', 'textarea']);
  const source = `const definitions = new Map();
    globalThis.customElements = {
      get: name => definitions.get(name),
      define: (name, ctor) => {
        if (definitions.has(name)) throw new Error('Duplicate registration: ' + name);
        definitions.set(name, ctor);
      }
    };
    await import('@aceshooting/lyra-docs/xlsx/editor');
    const { LyraXlsxEditor } = await import('@aceshooting/lyra-docs/xlsx/editor.class');
    if (definitions.get('lr-xlsx-editor') !== LyraXlsxEditor) throw new Error('Editor registration does not use the public class');
    const required = ${JSON.stringify(['lr-xlsx-editor', ...controls].sort())};
    const deferred = ${JSON.stringify(deferred)};
    const early = required.filter(name => deferred.includes(name.slice(3)) === definitions.has(name));
    if (early.length || definitions.has('lr-docx-editor')) throw new Error('Wrong first-paint registrations: ' + early.join(', '));
    const { loadSpreadsheetControls } = await import(${JSON.stringify(new URL('../dist/xlsx/editor-chrome.js', import.meta.url).href)});
    await loadSpreadsheetControls(...deferred);
    const missing = required.filter(name => !definitions.has(name));
    if (missing.length) throw new Error('Missing registrations: ' + missing.join(', '));`;
  execFileSync(process.execPath, ['--input-type=module', '-e', source], { stdio: 'pipe' });
});

test('docx/editor does not eagerly bundle closed editing panels, deferred controls or session loaders', () => {
  const { localFiles, externalSpecifiers } = staticReachability('dist/docx/editor.js');
  const excludedLocal = [
    'dist/docx/create-session.js',
    'dist/docx/session.js',
    'dist/docx/commands.js',
    'dist/docx/paragraph-paint.js',
    'dist/docx/editor-document-panels.js',
    'dist/docx/editor-search.js',
    'dist/docx/editor-commands.js',
    'dist/docx/editor-overlays.js',
    'dist/docx/editor-formatting.js',
    'dist/docx/editor-tables.js',
    'dist/docx/editor-images.js',
    'dist/docx/editor-image-insertion.js',
  ];
  assert.deepEqual(excludedLocal.filter(file => localFiles.has(file)), [],
    'empty docx/editor must not statically pull closed panels, tool controllers or session setup');
  const excludedControls = [
    'checkbox', 'color-picker', 'combobox', 'command-palette', 'input', 'lite-chart',
    'number-input', 'option', 'popover', 'select', 'swatch-picker', 'textarea',
  ].map(name => `@aceshooting/lyra-ui/components/lr-${name}.js`);
  assert.deepEqual(excludedControls.filter(spec => externalSpecifiers.has(spec)), [],
    'empty docx/editor must not statically import deferred editing controls');

  const adapter = staticReachability('dist/docx/eigenpal-adapter.js');
  const excludedAdapterFeatures = [
    'dist/docx/eigenpal-image-insertion.js',
    'dist/docx/eigenpal-image-replacement.js',
    'dist/docx/eigenpal-tables.js',
    'dist/docx/eigenpal-batch.js',
    'dist/docx/eigenpal-block-move.js',
    'dist/docx/edit-preview.js',
    'dist/docx/eigenpal-review.js',
  ];
  assert.deepEqual(excludedAdapterFeatures.filter(file => adapter.localFiles.has(file)), [],
    'eigenpal-adapter must lazily split heavy optional feature adapters');
});

test('xlsx/editor and xlsx/create-session do not eagerly bundle lr-data-grid or workbook-patch', () => {
  const editor = staticReachability('dist/xlsx/editor.js');
  const excludedEditorLocal = [
    'dist/xlsx/create-session.js',
    'dist/xlsx/session.js',
    'dist/xlsx/editor-cells.js',
    'dist/xlsx/workbook-patch.js',
    'dist/xlsx/sheet-patch.js',
    'dist/xlsx/package-writer.js',
  ];
  assert.deepEqual(excludedEditorLocal.filter(file => editor.localFiles.has(file)), [],
    'empty xlsx/editor must not statically pull session, grid controller or save patchers');
  const excludedEditorControls = ['data-grid', 'tab', 'tab-group', 'textarea']
    .map(name => `@aceshooting/lyra-ui/components/lr-${name}.js`);
  assert.deepEqual(excludedEditorControls.filter(spec => editor.externalSpecifiers.has(spec)), [],
    'empty xlsx/editor must not statically import sheet controls');

  const session = staticReachability('dist/xlsx/create-session.js');
  const excludedSessionLocal = [
    'dist/xlsx/workbook-patch.js',
    'dist/xlsx/sheet-patch.js',
    'dist/xlsx/package-writer.js',
  ];
  assert.deepEqual(excludedSessionLocal.filter(file => session.localFiles.has(file)), [],
    'xlsx/create-session must defer workbook-patch and sheet-patch until save/export');
});

const entry = resolve('entry.js');
const facade = resolve('capabilities.js');
const read = modules => file => {
  assert(modules.has(file), 'Every statically reachable local module must be inspected');
  return modules.get(file);
};

test('a capability facade stays outside the public static dependency graph', () => {
  assert.deepEqual(eagerEngineImports([entry], read(new Map([
    [entry, "export const load = () => import('./capabilities.js');"],
    [facade, "import * as source from '#lyra-docx-engine/core'; export const capabilities = source;"],
  ]))), []);
});

test('a static import or reexport reaching the engine fails the lazy boundary', () => {
  for (const source of ["import './capabilities.js';", "export * from './capabilities.js';"]) {
    assert.deepEqual(eagerEngineImports([entry], read(new Map([
      [entry, source],
      [facade, "import * as source from '#lyra-docx-engine/store'; export const capabilities = source;"],
    ]))), [{ file: facade, specifier: '#lyra-docx-engine/store' }]);
  }
});

test('an absolute path or file URL specifier is followed like a relative one', () => {
  for (const specifier of [facade, pathToFileURL(facade).href]) {
    assert.deepEqual(eagerEngineImports([entry], read(new Map([
      [entry, `import ${JSON.stringify(specifier)};`],
      [facade, "import * as source from '#lyra-docx-engine/core'; export const capabilities = source;"],
    ]))), [{ file: facade, specifier: '#lyra-docx-engine/core' }], specifier);
  }
});

test('an unresolved local static dependency refuses inspection', () => {
  assert.throws(() => eagerEngineImports([entry], read(new Map([
    [entry, "import './missing.js';"],
  ]))), /Every statically reachable/);
  assert.throws(() => eagerEngineImports([entry], read(new Map([
    [entry, "import '#capabilities';"],
  ]))), /unresolved package-import alias/);
});
