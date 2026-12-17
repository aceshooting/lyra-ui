import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { assertExternalHyperlink, wordText } from '../test/xml.mjs';
import { zipEntry } from '../test/zip.mjs';
import { runProbe } from './lib/browser-fixture.mjs';
import { shape as tableShape } from './tables-browser.mjs';

const cases = {
  'basic-editing': 'Corpus openingNumbered itemCell ACell BCafé été 東京Alpha alphabeta Café 東京Existing link',
  'mixed-formatting': 'First mixed paragraphSecond mixed paragraph',
  'table-simple': 'BeforeA00A01A02A20A21A22After',
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digestParts = bytes => Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, data]) => [name, hash(data)]));

// No caller-supplied documents or existing office profiles. A fresh output directory prevents
// a missing export from passing on a previous invocation's file.
async function writer(directory, files) {
  await mkdir(directory);
  const target = join(directory, 'export');
  await mkdir(target);
  const options = {
    cwd: directory, timeout: 90_000,
    env: {
      PATH: process.env.PATH, HOME: directory, TMPDIR: directory, SAL_USE_VCLPLUGIN: 'svp',
      XDG_CONFIG_HOME: join(directory, 'config'), XDG_CACHE_HOME: join(directory, 'cache'),
    },
  };
  const args = ['-env:UserInstallation=' + pathToFileURL(join(directory, 'profile')).href, '--headless', '--norestore'];
  const invoke = (...parameters) => promisify(execFile)('libreoffice', [...args, ...parameters], options);
  if (!files) return (await invoke('--version')).stdout.trim();
  const inputs = [];
  for (const [name, bytes] of Object.entries(files)) {
    const file = join(directory, name + '.docx');
    await writeFile(file, bytes, { flag: 'wx' });
    inputs.push(file);
  }
  await invoke('--convert-to', 'docx:Office Open XML Text', '--outdir', target, ...inputs);
  const saved = {};
  for (const name of Object.keys(files)) saved[name] = await readFile(join(target, name + '.docx'));
  return saved;
}

async function editor(browser, url, name, input) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === new URL(url).origin) return route.continue();
      errors.push('Unexpected external request');
      return route.abort();
    });
    await page.goto(url);
    const source = input ?? Buffer.from(await page.evaluate(async kind => (await window.__docxTest.fixture(kind)).toBase64(), name), 'base64');
    await page.evaluate(async encoded => {
      await window.__docxTest.loadEditor();
      const element = document.createElement('lr-docx-editor');
      document.querySelector('#fixture').append(element);
      const result = await element.open(Uint8Array.fromBase64(encoded));
      await element.updateComplete;
      if (!result.ok || element.snapshot()?.status !== 'ready') throw new Error('Editor open failed: ' + JSON.stringify(result));
      if (!element.querySelector('.docx-pages')?.textContent) throw new Error('Document surface missing');
    }, source.toString('base64'));
    const host = page.locator('lr-docx-editor');
    if (!input && name === 'table-simple') {
      await host.locator('.docx-pages').getByText('A11', { exact: true }).click();
      await page.keyboard.press('ArrowLeft');
    }
    const saved = await host.evaluate(async (element, { name, edit }) => {
      const check = outcome => {
        if (!outcome.ok) throw new Error(JSON.stringify(outcome));
        return outcome.value;
      };
      const match = text => {
        const { matches } = check(element.find(text));
        if (matches.length !== 1) throw new Error('Expected one match for ' + text);
        return matches[0].id;
      };
      if (edit && name === 'basic-editing') check(element.replaceMatch(match('Café 東京 alpha'), 'Café été 東京'));
      if (edit && name === 'table-simple') check(await element.execute({ type: 'delete-table-row' }));
      if (name === 'mixed-formatting') {
        check(element.selectMatch(match('First mixed paragraph')));
        if (edit) check(await element.execute('bold'));
        if (!element.snapshot().commands.bold.active) throw new Error('Bold formatting missing');
        check(element.selectMatch(match('Second mixed paragraph')));
        const { alignment, fontSizePoints } = element.snapshot().formatting;
        if (alignment !== 'center' || fontSizePoints !== 15) throw new Error('Second paragraph formatting changed');
      }
      if (element.snapshot().dirty !== edit) throw new Error('Unexpected editor dirty state');
      return check(await element.save()).bytes.toBase64();
    }, { name, edit: !input });
    assert.deepEqual(errors, [], name);
    return { source, bytes: Buffer.from(saved, 'base64') };
  } finally { await page.close(); }
}

function inspect(name, bytes, original) {
  const document = zipEntry(bytes, 'word/document.xml');
  assert.equal(wordText(document), cases[name], name + ' body text');
  if (name === 'basic-editing') {
    assertExternalHyperlink(document, zipEntry(bytes, 'word/_rels/document.xml.rels'), {
      text: 'Existing link', target: 'https://example.test/original',
    });
  }
  if (name === 'table-simple') {
    assert.deepEqual(tableShape(bytes), [{ columns: 3, rows: [['A00', 'A01', 'A02'], ['A20', 'A21', 'A22']] }]);
  }
  const parts = digestParts(bytes);
  const state = key => !parts[key] ? 'missing' : parts[key] === original[key] ? 'identical' : 'changed';
  return {
    bytes: bytes.length, sha256: hash(bytes),
    binary: state('custom/payload.bin'), customXml: state('customXml/item1.xml'),
    rasterBytesFound: Object.entries(parts).some(([path, value]) => path.startsWith('word/media/') && value === original['word/media/pixel.png']),
  };
}

async function roundTrips(browser, url, directory) {
  const names = Object.keys(cases);
  const originals = {}, files = {}, results = {};
  // The first save of a Writer package can normalize XML and assign paragraph IDs.
  // Once normalized, a fresh editor must leave every decompressed part byte-identical.
  async function stableSave(name, input) {
    const { source, bytes } = await editor(browser, url, name, input);
    if (!input) originals[name] = digestParts(source);
    const record = inspect(name, bytes, originals[name]);
    const parts = digestParts(bytes);
    if (input) {
      const before = digestParts(input);
      assert.deepEqual(Object.keys(parts).sort(), Object.keys(before).sort(), name + ' changed package inventory');
      for (const [path, digest] of Object.entries(before)) {
        if (!/\.(?:xml|rels)$/u.test(path)) assert.equal(parts[path], digest, name + ' changed ' + path);
      }
    }
    const repeated = await editor(browser, url, name, bytes);
    assert.deepEqual(digestParts(repeated.bytes), parts, name + ' changed parts on repeated editor save');
    files[name] = bytes;
    return { ...record, stablePartsOnRepeat: Object.keys(parts).length };
  }
  for (const name of names) {
    const edited = await stableSave(name);
    assert.equal(edited.binary, 'identical');
    assert.equal(edited.customXml, 'identical');
    assert.equal(edited.rasterBytesFound, true);
    results[name] = { edited, rounds: [] };
  }
  for (let round = 1; round <= 2; round++) {
    const converted = await writer(join(directory, 'writer-' + round), files);
    for (const name of names) {
      const input = converted[name];
      const written = inspect(name, input, originals[name]);
      const reopened = await stableSave(name, input);
      results[name].rounds.push({ written, reopened });
    }
  }
  return results;
}

const report = await runProbe('writer', async (url, directory) => {
  const version = await writer(join(directory, 'version'));
  assert.match(version, /LibreOffice/u);
  const browser = await chromium.launch({ headless: true });
  try {
    return {
      version, chromium: browser.version(), node: process.version,
      results: await roundTrips(browser, url, directory),
    };
  } finally { await browser.close(); }
});
console.log(JSON.stringify(report, null, 2));
