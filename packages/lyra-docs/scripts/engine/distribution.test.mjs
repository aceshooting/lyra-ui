import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { staticModuleSpecifiers } from '../../../lyra-ui/scripts/module-specifiers.mjs';
import { zipEntry } from '../../test/zip.mjs';
import { sha256 } from './source.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const directory = process.env.DOCX_ENGINE_OUTPUT ?? path.join(root, 'dist/engine');
const lock = JSON.parse(await readFile(path.join(root, 'scripts/engine-source.lock.json')));
const provenance = JSON.parse(await readFile(path.join(directory, 'provenance.json')));

test('text boxes keep legacy language and paragraph ids until the displayed story changes', async () => {
  const { readOoxmlPart, writeOoxmlPackage } = await import(pathToFileURL(path.join(directory, 'store.js')).href);
  const name = '/word/footer1.xml';
  const contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';
  const story = (id, text, props) => `<w:txbxContent><w:p w14:paraId="${id}"><w:r>
    <w:rPr>${props}</w:rPr><w:t>${text}</w:t></w:r></w:p></w:txbxContent>`;
  const legacy = story('22334455', 'Chapter', '<w:b/><w:lang w:val="fr-FR"/>');
  function save(text, props, { requires = 'wps', fallback = legacy } = {}) {
    const xml = `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
      xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"
      xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
      xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
      xmlns:v="urn:schemas-microsoft-com:vml" xmlns:future="urn:example:unsupported">
      <w:p><w:r><mc:AlternateContent>
        <mc:Choice Requires="${requires}"><w:drawing><wps:wsp><wps:txbx>
          ${story('11223344', text, props)}
        </wps:txbx></wps:wsp></w:drawing></mc:Choice>
        <mc:Fallback><w:pict><v:shape><v:textbox>${fallback}</v:textbox></v:shape></w:pict></mc:Fallback>
      </mc:AlternateContent></w:r></w:p></w:ftr>`;
    const parsed = readOoxmlPart(xml, { name, contentType });
    assert.equal(parsed.ok, true);
    const bytes = writeOoxmlPackage({
      parts: new Map([[name, parsed.part]]), partBytes: new Map(), mainDocumentPart: name,
      relationships: new Map(), externalTargets: [], contentTypes: { defaults: new Map(), overrides: new Map([[name, contentType]]) },
    });
    return zipEntry(bytes, name.slice(1)).split('<v:textbox>')[1].split('</v:textbox>')[0];
  }
  const compact = xml => xml.replace(/>\s+</gu, '><');
  assert.equal(compact(save('Chapter', '<w:b/>')), compact(legacy));
  assert.equal(compact(save('Other', '<w:i/>', { requires: 'future' })), compact(legacy));
  const multilingual = story('22334455', 'Chapter', '<w:b/><w:lang w:bidi="ar-SA" w:eastAsia="ja-JP"/>');
  assert.equal(compact(save('Chapter', '<w:b/>', { fallback: multilingual })), compact(multilingual));
  for (const extra of ['<w:lang val="fr"/>', '<w:lang future:val="fr"/>', '<w:lang w:val="fr" w:id="1"/>',
    '<future:lang w:val="fr"/>', '<w:lang w:val="fr"><w:i/></w:lang>']) {
    const fallback = story('22334455', 'Chapter', '<w:b/>' + extra);
    assert.equal(compact(save('Chapter', '<w:b/>', { fallback })), compact(story('11223344', 'Chapter', '<w:b/>')), extra);
  }
  for (const [text, props] of [['Updated', '<w:b/>'], ['Chapter', '<w:i/>'], ['Chapter', '<w:b/><w:lang w:val="it-IT"/>']]) {
    assert.equal(compact(save(text, props)), compact(story('11223344', text, props)));
  }
});

test('engine distribution leaves preload resolution to the consuming application', async () => {
  let dynamicImports = 0;
  let annotations = 0;
  for (const asset of provenance.assets.filter(asset => asset.file.endsWith('.js'))) {
    const bytes = await readFile(path.join(directory, asset.file));
    assert.equal(sha256(bytes), asset.sha256, `${asset.file} provenance differs`);
    assert(bytes.length <= 500_000, `${asset.file} exceeds the normal 500 kB chunk limit`);
    const source = bytes.toString('utf8');
    assert(!source.includes('__vite__mapDeps'), `${asset.file} contains application preload URLs that become stale when rebundled`);
    assert(!source.includes('data:application/wasm'), `${asset.file} inlines the text shaper binary`);
    dynamicImports += [...source.matchAll(/\bimport\(/gu)].length;
    annotations += [...source.matchAll(/[@#]__PURE__/gu)].length;
  }
  assert(dynamicImports > 0, 'Semantic features must remain dynamically imported');
  assert(annotations > 0, 'Preserve purity annotations for consumer tree shaking');
});

test('engine distribution emits the exact external text shaper binary', async () => {
  const expected = lock.assets.find(asset => asset.relative === 'harfbuzz.wasm');
  const binaries = provenance.assets.filter(asset => asset.file.endsWith('.wasm'));
  assert.equal(binaries.length, 1);
  const bytes = await readFile(path.join(directory, binaries[0].file));
  assert.equal(bytes.length, expected.bytes);
  assert.equal(sha256(bytes), expected.sha256);
});

async function staticClosure(...entries) {
  const initial = new Set();
  const pending = [...entries];
  while (pending.length) {
    const file = pending.pop();
    if (initial.has(file)) continue;
    initial.add(file);
    const source = await readFile(path.join(directory, file), 'utf8');
    for (const specifier of staticModuleSpecifiers(file, source)) {
      pending.push(path.posix.join(path.posix.dirname(file), specifier));
    }
  }
  return initial;
}

test('the store entry loads independently of the editor layout', async () => {
  const editor = await staticClosure('core.js');
  const store = await staticClosure('store.js');
  const layout = [...editor].filter(file => file.startsWith('layout-core-'));
  assert(layout.length > 0, 'Missing the independent editor layout chunks');
  for (const file of layout) assert(!store.has(file), `Store eagerly loads editor layout: ${file}`);
});

test('the full metafile decoder stays outside the initial engine imports', async () => {
  const decoder = provenance.assets.filter(asset => path.basename(asset.file).startsWith('metafile-'));
  assert(decoder.some(({ file }) => file.startsWith('metafile-browser-')), 'Missing the browser decoder entry');
  assert(decoder.some(({ file }) => file.startsWith('metafile-jpeg-cmyk-')), 'Missing the separate JPEG color tables');
  assert(decoder.some(({ file }) => file.startsWith('metafile-gdi-font-engine-')), 'Missing the separate GDI font engine');
  const initial = await staticClosure('core.js', 'store.js');
  for (const { file } of decoder) {
    assert(!initial.has(file), `Eager metafile decoder chunk: ${file}`);
    assert.match(await readFile(path.join(directory, file), 'utf8'), /emf-converter \(Apache-2\.0\)\. Browser modules bundled/u);
  }
});
