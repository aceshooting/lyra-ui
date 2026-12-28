import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { isProductionSource, stripTestOnlyBuildExports, TEST_ONLY_EXPORTS } from './strip-test-only-build-exports.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-strip-test-exports-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(name, source) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
    return file;
  }
  const source = write('src/internal/example.ts', 'export const testOnly = true;\nexport function useful() { return true; }\n');
  const js = write('dist/internal/example.js', '/** Private test seam. */\nexport const testOnly = true;\nexport function useful() { return true; }\n');
  const declaration = write('dist/internal/example.d.ts', '/** Private test seam. */\nexport declare const testOnly = true;\nexport declare function useful(): boolean;\n');
  return { root, write, source, js, declaration };
}

test('removes only audited test exports from emitted runtime and declarations', (t) => {
  const { root, js, declaration } = fixture(t);
  const result = stripTestOnlyBuildExports(root, { 'internal/example': ['testOnly'] });
  assert.deepEqual(result, { files: 2, exports: 1 });
  for (const file of [js, declaration]) {
    const published = readFileSync(file, 'utf8');
    assert.doesNotMatch(published, /testOnly|Private test seam/);
    assert.match(published, /useful/);
  }
});

test('an unexpected production reference fails before any emitted file changes', (t) => {
  const { root, write, js, declaration } = fixture(t);
  write('src/internal/consumer.ts', "import { testOnly } from './example.js';\nexport const value = testOnly;\n");
  const beforeJs = readFileSync(js, 'utf8');
  const beforeDeclaration = readFileSync(declaration, 'utf8');
  assert.throws(() => stripTestOnlyBuildExports(root, { 'internal/example': ['testOnly'] }),
    /referenced by production source/);
  assert.equal(readFileSync(js, 'utf8'), beforeJs);
  assert.equal(readFileSync(declaration, 'utf8'), beforeDeclaration);
  assert.equal(existsSync(js), true);
});

test('an owning-module reference also prevents emitted export removal', (t) => {
  const { root, source, js } = fixture(t);
  writeFileSync(source, 'export const testOnly = true;\nexport const accidental = testOnly;\n');
  const beforeJs = readFileSync(js, 'utf8');
  assert.throws(() => stripTestOnlyBuildExports(root, { 'internal/example': ['testOnly'] }),
    /referenced by owning production source/);
  assert.equal(readFileSync(js, 'utf8'), beforeJs);
});

test('a missing audited export fails before changing either emitted file', (t) => {
  const { root, js, declaration } = fixture(t);
  writeFileSync(declaration, 'export declare function useful(): boolean;\n');
  const beforeJs = readFileSync(js, 'utf8');
  assert.throws(() => stripTestOnlyBuildExports(root, { 'internal/example': ['testOnly'] }),
    /expected exactly one test-only export/);
  assert.equal(readFileSync(js, 'utf8'), beforeJs);
});

test('each source is read once, and fixtures are excluded in both separator styles', (t) => {
  const { root, write } = fixture(t);
  write('src/internal/second.ts', 'export const testTwo = 1;\nexport const keep = 1;\n');
  write('dist/internal/second.js', 'export const testTwo = 1;\nexport const keep = 1;\n');
  write('dist/internal/second.d.ts', 'export declare const testTwo = 1;\nexport declare const keep = 1;\n');
  write('src/internal/fixtures/probe.ts', 'testOnly(testTwo);\n');
  write('src/internal/consumer.ts', 'export const value = true;\n');
  const reads = [];
  stripTestOnlyBuildExports(root, { 'internal/example': ['testOnly'], 'internal/second': ['testTwo'] }, (file) => {
    reads.push(file);
    return readFileSync(file, 'utf8');
  });
  assert.deepEqual(reads.sort(), ['consumer.ts', 'example.ts', 'second.ts'].map((name) => join(root, 'src/internal', name)));
  for (const path of ['fixtures/probe.ts', 'internal/fixtures/probe.ts', 'internal\\fixtures\\probe.ts']) {
    assert.equal(isProductionSource(path), false, path);
  }
  assert.equal(isProductionSource('internal\\my-fixtures.ts'), true);
});

test('handles @internal test hooks omitted from .d.ts while still stripping their .js bodies', (t) => {
  const { root, write } = fixture(t);
  write('src/internal/hook.ts', '/** @internal Test-only cache reset. */\nexport function clearCache(): void {}\nexport function live(): boolean { return true; }\n');
  const js = write('dist/internal/hook.js', '/** @internal Test-only cache reset. */\nexport function clearCache() {}\nexport function live() { return true; }\n');
  const dts = write('dist/internal/hook.d.ts', 'export declare function live(): boolean;\n');
  const result = stripTestOnlyBuildExports(root, { 'internal/hook': ['clearCache'] });
  assert.deepEqual(result, { files: 2, exports: 1 });
  assert.doesNotMatch(readFileSync(js, 'utf8'), /clearCache/);
  assert.match(readFileSync(js, 'utf8'), /live/);
  assert.match(readFileSync(dts, 'utf8'), /live/);
});

test('default inventory strips all peer-loader cache resets and test-only seams', () => {
  const expected = {
    'internal/autoloader-loaders': ['setAutoloaderLoaderForTesting', 'setAutoloaderDefinitionChildrenForTesting'],
    'internal/passive-markup': ['__svgRenderCostForTesting'],
    'components/forms/rich-text-editor/prosemirror-loader': ['__setProseMirrorImporterForTesting', 'clearProseMirrorCache'],
    'internal/dompurify-loader': ['__setDompurifyImporterForTesting', 'clearDompurifyCache'],
    'components/utility/icon/icon.class': ['__setIconChunkLoadersForTesting'],
    'components/viewers/pdf-viewer/pdf-loader': ['clearPdfJsCache'],
    'components/viewers/spreadsheet-viewer/xlsx-native-support': ['clearNativeXlsxReaderCache', 'overrideNativeXlsxPeers'],
    'components/media/qr-code/qr-code-loader': ['clearQrCodeCache'],
    'components/forms/emoji-picker/emoji-data-loader': ['clearEmojiDataCache'],
  };
  for (const [module, names] of Object.entries(expected)) {
    for (const name of names) {
      assert.ok(TEST_ONLY_EXPORTS[module]?.includes(name), `${module} must list ${name}`);
    }
  }
});
