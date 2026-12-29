import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname, sep, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { chromium, firefox, webkit } from 'playwright';
import { zipEntry, zipEntryBytes } from '../test/zip.mjs';
import { runImageEditing } from './images-browser.mjs';
import { runImageTools } from './image-tools-browser.mjs';
import { runImageInsertion } from './image-insertion-browser.mjs';
import { runImageInsertionTools } from './image-insertion-tools-browser.mjs';
import { runEditorLayout } from './layout-browser.mjs';
import { runToolStyles } from './tool-styles-browser.mjs';
import { runFileActions } from './file-actions-browser.mjs';
import { runToolbarDensity } from './toolbar-density-browser.mjs';
import { runFormattingTools } from './formatting-browser.mjs';
import { runTableEditing } from './tables-browser.mjs';
import { runEditorContracts } from './editor-contracts-browser.mjs';
import { runEditorHardening } from './editor-hardening-browser.mjs';
import { runCommandsAndSearch } from './commands-search-browser.mjs';
import { runDocumentInspection } from './document-inspection-browser.mjs';
import { runDocumentOperations } from './document-operations-browser.mjs';
import { runExportNavigation } from './export-navigation-browser.mjs';
import { runBlockMoves } from './block-moves-browser.mjs';
import { runReview } from './review-browser.mjs';
import { runTableFormatting } from './tables-formatting-browser.mjs';
import { runImageExtensions } from './image-extensions-browser.mjs';
import { filesUnder } from './lib/static-files.mjs';
import { buildFixture, serveFixture } from './lib/browser-fixture.mjs';
import { runBasicEditing } from './basic-editing-browser.mjs';
import { runEditorWorkflows } from './editor-workflows-browser.mjs';
import { prepareBrowserOutputPaths } from './lib/browser-output.mjs';
import { staticModuleSpecifiers } from '../../lyra-ui/scripts/module-specifiers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const browsers = (process.env.DOCX_BROWSERS ?? 'chromium,firefox,webkit').split(',').map(name => name.trim()).filter(Boolean);
for (const name of browsers) assert.ok(['chromium', 'firefox', 'webkit'].includes(name), `Unknown browser ${name}`);
assert.ok(browsers.length > 0, 'DOCX_BROWSERS names no browser');
// Narrowing selectors take exact values, and a narrowed run is recorded as partial.
const SELECTORS = {
  DOCX_LAYOUT_ONLY: ['1'],
  DOCX_TOOL_STYLES_ONLY: ['1'],
  DOCX_FILE_ACTIONS_ONLY: ['1'],
  DOCX_TOOLBAR_DENSITY_ONLY: ['1'],
  DOCX_FORMATTING_ONLY: ['1'],
  DOCX_INSERTION_ONLY: ['core', 'ui', 'all'],
  DOCX_IMAGES_ONLY: ['core', 'ui', 'all'],
  DOCX_DOCUMENT_TOOLS_ONLY: ['1', 'inspection', 'export', 'moves', 'review', 'tables', 'images', 'commands', 'hardening', 'contracts'],
};
const selection = Object.fromEntries(Object.entries(SELECTORS)
  .filter(([variable]) => (process.env[variable] ?? '') !== '')
  .map(([variable, values]) => {
    assert.ok(values.includes(process.env[variable]), `${variable} must be one of ${values.join(', ')}`);
    return [variable, process.env[variable]];
  }));
assert.ok(Object.keys(selection).length <= 1, `Choose one narrowing selector, not ${Object.keys(selection).join(' and ')}`);
const paths = await prepareBrowserOutputPaths({ packageRoot: root, repositoryRoot: resolve(root, '../..') });
const output = paths.outputDirectory;
const screenshots = paths.evidenceDirectory;
if (paths.isolated) console.log(JSON.stringify({ browserArtifacts: paths }));
const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const evidence = {
  generatedAt: new Date().toISOString(),
  measurementNote: 'Bundle bytes are emitted artifact sizes. Wall samples include browser driver and rendering work and are not latency guarantees.',
  browsers: {}, assets: {}, checks: []
};
const protectedParts = ['custom/payload.bin', 'customXml/item1.xml', 'word/media/pixel.png'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function createEditor(page, id, fixture = null) {
  const source = fixture ? [...await page.evaluate(kind => window.__docxTest.fixture(kind), fixture)] : null;
  const opened = await page.evaluate(async ({ id, source }) => {
    const element = document.createElement('lr-docx-editor');
    element.id = id;
    document.querySelector('#fixture').append(element);
    return source ? element.open(Uint8Array.from(source)) : element.newDocument();
  }, { id, source });
  assert.equal(opened.ok, true, `${id}: ${JSON.stringify(opened)}`);
  await page.locator(`#${id} .docx-pages`).waitFor({ state: 'visible' });
  return source;
}

async function saveEditor(page, id) {
  const result = await page.locator(`#${id}`).evaluate(async element => {
    const saved = await element.save();
    return saved.ok ? { ok: true, bytes: [...saved.value.bytes], dirty: element.snapshot().dirty } : saved;
  });
  assert.equal(result.ok, true, `${id}: ${JSON.stringify(result)}`);
  return result.bytes;
}

function assertProtectedParts(bytes, source) {
  for (const part of protectedParts) {
    assert.equal(sha256(zipEntryBytes(bytes, part)), sha256(zipEntryBytes(source, part)), `Protected part changed: ${part}`);
  }
}

async function bundle() {
  await buildFixture(output, { manifest: true, sourcemap: process.env.DOCX_COVERAGE === '1' });
  const manifest = JSON.parse(await readFile(resolve(output, '.vite/manifest.json'), 'utf8'));
  const lazy = manifest['test/editor-entry.ts'];
  assert.ok(lazy?.isDynamicEntry && lazy.file, 'Editor entry must be a separate lazy chunk');
  const core = Object.entries(manifest).find(([name, entry]) =>
    name === 'src/docx/engine-core-capabilities.ts' && entry.isDynamicEntry);
  assert.ok(core?.[1]?.file, 'DOCX engine must be a separate lazy chunk');
  const store = manifest['src/docx/engine-store-capabilities.ts'];
  assert.ok(store?.isDynamicEntry && store.file, 'DOCX store must be a separate lazy chunk');
  for (const [name, specifier] of [['engine-core-capabilities', '#lyra-docx-engine/core'],
    ['engine-store-capabilities', '#lyra-docx-engine/store']]) {
    const file = resolve(root, `dist/docx/${name}.js`);
    assert.deepEqual(staticModuleSpecifiers(file, await readFile(file, 'utf8'))
      .filter(value => value.startsWith('#lyra-docx-engine/')), [specifier], 'Lazy capability imports the generated internal engine');
  }
  const staticFiles = (key, found, includeFeatures = false) => {
    const entry = manifest[key];
    assert.ok(entry?.file, `Missing engine dependency ${key}`);
    if (found.has(entry.file)) return;
    found.add(entry.file);
    for (const imported of [...entry.imports ?? [], ...(includeFeatures ? entry.dynamicImports ?? [] : [])])
      staticFiles(imported, found, includeFeatures);
  };
  const beforeOpenFiles = new Set();
  for (const key of ['test/browser.html', 'test/editor-entry.ts', 'src/docx/create-session.ts'])
    staticFiles(key, beforeOpenFiles);
  assert.equal(beforeOpenFiles.has(core[1].file) || beforeOpenFiles.has(store.file), false,
    'Public entries must not statically reach engine capability chunks');
  const palette = Object.entries(manifest).find(([name]) => name.endsWith('/lr-command-palette.js'));
  assert.ok(palette?.[1]?.isDynamicEntry && palette[1].file, 'The command palette must be a separate lazy chunk');
  assert.equal(beforeOpenFiles.has(palette[1].file), false, 'The editor entry must not statically load the command palette');
  const engineFiles = new Set();
  staticFiles(core[0], engineFiles, true);
  staticFiles('src/docx/engine-store-capabilities.ts', engineFiles, true);
  // Shared helpers can already be needed by the ordinary entry, independently of the engine.
  for (const file of beforeOpenFiles) engineFiles.delete(file);
  const files = await filesUnder(output);
  for (const file of files) {
    if (file.includes(`${sep}.vite${sep}`)) continue;
    const bytes = await readFile(file);
    evidence.assets[relative(output, file).replaceAll(sep, '/')] = { bytes: bytes.length, gzipBytes: gzipSync(bytes, { level: 6 }).length };
  }
  evidence.assetTotals = Object.entries(evidence.assets).reduce((totals, [name, size]) => {
    const kind = name.endsWith('.js') ? 'js' : name.endsWith('.css') ? 'css' : name.endsWith('.wasm') ? 'wasm' : null;
    if (kind) {
      totals[kind].bytes += size.bytes;
      totals[kind].gzipBytes += size.gzipBytes;
    }
    return totals;
  }, { js: { bytes: 0, gzipBytes: 0 }, css: { bytes: 0, gzipBytes: 0 }, wasm: { bytes: 0, gzipBytes: 0 } });
  evidence.lazyEntry = lazy.file;
  evidence.engineEntry = core[1].file;
  evidence.engineFiles = [...engineFiles];
  return { lazyEntry: lazy.file, engineEntry: core[1].file, engineFiles: [...engineFiles] };
}

// Startup, native input, toolbar and responsive rendering.
async function runMountChecks(page, check, { name, editor, record, engineEntry, navigationStart }) {
  await page.evaluate(() => {
    const element = document.createElement('lr-docx-editor');
    element.id = 'primary';
    document.querySelector('#fixture').append(element);
  });
  await check('new document mounts one real editor', async () => {
    const result = await editor.evaluate(element => element.newDocument());
    assert.equal(result.ok, true, JSON.stringify(result));
    await editor.locator('.docx-pages').waitFor({ state: 'visible' });
    assert.equal(await editor.evaluate(element => element.snapshot()?.status), 'ready');
    assert.ok(record.requests.some(path => path.endsWith(`/${engineEntry}`)), 'Open did not request the lazy engine');
    record.startupWallMs = Math.round(performance.now() - navigationStart);
  });
  await check('native input commits Unicode and revision', async () => {
    await editor.locator('.docx-pages').click();
    await page.keyboard.insertText('Café 東京 مرحبا');
    await page.waitForFunction(() => document.querySelector('#primary')?.snapshot()?.revision?.value > 0);
    assert.equal(await editor.evaluate(element => element.snapshot()?.dirty), true);
  });
  await check('English fallback and instance strings reach rendered controls', async () => {
    assert.equal(await editor.locator('lr-button[data-command="bold"]').getByRole('button', { name: 'Bold', exact: true }).count(), 1);
    const result = await editor.evaluate(async element => {
      element.strings = { docxEditorBold: 'Strong text' };
      await element.updateComplete;
      const label = element.shadowRoot.querySelector('[data-command="bold"]')?.getAttribute('aria-label');
      element.strings = {};
      await element.updateComplete;
      return { label, restored: element.shadowRoot.querySelector('[data-command="bold"]')?.getAttribute('aria-label') };
    });
    assert.deepEqual(result, { label: 'Strong text', restored: 'Bold' });
  });
  await check('formatting retains selected text through toolbar focus', async () => {
    await editor.locator('.docx-pages').click();
    await page.keyboard.press('ControlOrMeta+A');
    await editor.locator('lr-button[data-command="bold"]').click();
    assert.equal(await editor.evaluate(element => element.snapshot()?.status), 'ready');
  });
  await check('Alt+F10 and keyboard toolbar activation retain selection', async () => {
    await editor.locator('.docx-pages').click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Alt+F10');
    const focused = await editor.evaluate(element => element.shadowRoot?.activeElement?.getAttribute('data-command'));
    assert.equal(focused, 'bold');
    await page.keyboard.press('ArrowRight');
    assert.equal(await editor.evaluate(element => element.shadowRoot?.activeElement?.getAttribute('data-command')), 'italic');
    await page.keyboard.press('Enter');
    assert.equal(await editor.evaluate(element => element.snapshot()?.status), 'ready');
  });
  await check('dirty replacement can be vetoed before state changes', async () => {
    const result = await editor.evaluate(async element => {
      const before = element.snapshot().revision;
      const veto = event => event.preventDefault();
      element.addEventListener('lr-before-open', veto, { once: true });
      const refused = await element.newDocument();
      return { refused, sameRevision: before === element.snapshot().revision, dirty: element.snapshot().dirty };
    });
    assert.deepEqual(result.refused, { ok: false, code: 'aborted' });
    assert.equal(result.sameRevision, true);
    assert.equal(result.dirty, true);
  });
  await check('toolbar New asks before discarding dirty work', async () => {
    await editor.locator('[part="new-button"]').click();
    await editor.locator('[part="confirm"]').waitFor({ state: 'visible' });
    await editor.locator('[part="keep-button"]').click();
    assert.equal(await editor.locator('[part="confirm"]').count(), 0);
    assert.equal(await editor.evaluate(element => element.snapshot()?.dirty), true);
  });
  await check('undo and redo remain callable', async () => {
    const result = await editor.evaluate(async element => ({ undo: await element.execute('undo'), redo: await element.execute('redo') }));
    assert.equal(result.undo.ok, true, JSON.stringify(result));
    assert.equal(result.redo.ok, true, JSON.stringify(result));
  });
  await check('desktop and 320px views remain rendered', async () => {
    await page.screenshot({ path: resolve(screenshots, `${name}-desktop.png`), fullPage: true });
    await page.setViewportSize({ width: 320, height: 780 });
    await page.screenshot({ path: resolve(screenshots, `${name}-mobile.png`), fullPage: true });
    assert.ok(await editor.locator('.docx-pages').isVisible());
    await page.setViewportSize({ width: 1440, height: 900 });
  });
}

// Save, reopen, instance independence and locale/theme updates.
async function runSaveChecks(page, check, { editor, record }) {
  let saved;
  await check('explicit save and receipt acknowledgement', async () => {
    await editor.locator('.docx-pages').click();
    await page.keyboard.press('ControlOrMeta+A');
    const savedAt = performance.now();
    saved = await editor.evaluate(async element => {
      const mount = element.querySelector('[slot="document"]');
      const pages = element.querySelector('.docx-pages');
      const active = document.activeElement;
      const selected = document.getSelection()?.toString() ?? '';
      const result = await element.save();
      if (!result.ok) return result;
      const beforeAck = element.snapshot().dirty;
      const acknowledgement = element.acknowledgeSaved(result.value);
      return {
        ok: true, bytes: [...result.value.bytes], beforeAck, afterAck: element.snapshot().dirty, acknowledgement,
        selectedLength: selected.length,
        sameSelection: selected === (document.getSelection()?.toString() ?? ''),
        sameFocus: active === document.activeElement,
        sameMount: mount === element.querySelector('[slot="document"]'),
        samePages: pages === element.querySelector('.docx-pages')
      };
    });
    record.saveWallMs = Math.round(performance.now() - savedAt);
    assert.equal(saved.ok, true, JSON.stringify(saved));
    assert.equal(saved.beforeAck, true);
    assert.equal(saved.acknowledgement.ok, true);
    assert.equal(saved.afterAck, false);
    assert.ok(saved.selectedLength > 0, 'Save focus test had no selection');
    for (const state of ['sameSelection', 'sameFocus', 'sameMount', 'samePages']) assert.equal(saved[state], true, `Save changed ${state}`);
    record.saveBytes = saved.bytes.length;
    const xml = zipEntry(saved.bytes, 'word/document.xml');
    for (const part of ['Café', '東京', 'مرحبا']) assert.ok(xml.includes(part), `Saved text missing ${part}`);
    assert.match(xml, /<w:b(?:\s|\/|>)/u, 'Bold formatting missing from saved XML');
    assert.match(xml, /<w:i(?:\s|\/|>)/u, 'Keyboard italic formatting missing from saved XML');
  });
  await check('saved bytes reopen in a second instance', async () => {
    const result = await page.evaluate(async bytes => {
      const second = document.createElement('lr-docx-editor');
      second.id = 'secondary';
      document.querySelector('#fixture').append(second);
      const opened = await second.open(Uint8Array.from(bytes));
      return { opened, text: second.querySelector('.docx-pages')?.textContent ?? '', status: second.snapshot()?.status };
    }, saved.bytes);
    assert.equal(result.opened.ok, true, JSON.stringify(result));
    assert.equal(result.status, 'ready');
    for (const part of ['Café', '東京', 'مرحبا']) assert.ok(result.text.includes(part), `Reopened text missing ${part}`);
  });
  await check('two instances hold independent revisions', async () => {
    const prior = await editor.evaluate(element => element.snapshot().revision);
    await page.locator('#secondary .docx-pages').click();
    await page.keyboard.insertText(' second');
    await page.waitForFunction(() => document.querySelector('#secondary')?.snapshot()?.revision?.value > 0);
    assert.deepEqual(await editor.evaluate(element => element.snapshot().revision), prior);
  });
  await check('browser session covers aborted open cleanup, SVG admission, and batch preview/apply helpers', async () => {
    const summary = await page.evaluate(async () => {
      const fixtureRoot = document.querySelector('#fixture');
      // 1) Aborted open during session.open() disposes the session and emits null snapshot.
      const abortEl = document.createElement('lr-docx-editor');
      fixtureRoot.append(abortEl);
      const ac = new AbortController();
      abortEl.addEventListener('lr-change', () => ac.abort(), { once: true });
      const abortRes = await abortEl.newDocument({ signal: ac.signal });
      abortEl.remove();

      // 2) SVG media admission inspects SVG references in the browser runtime.
      const svgBytes = Uint8Array.from(await window.__docxTest.fixture('svg'));
      const svgEl = document.createElement('lr-docx-editor');
      fixtureRoot.append(svgEl);
      await svgEl.updateComplete;
      const svgRes = await svgEl.open(svgBytes);
      svgEl.remove();

      // 3) Session previewEdits, confirm-bar proposal helpers, and applyEdits run end-to-end in browser.
      const mount = document.createElement('div');
      fixtureRoot.append(mount);
      const createSession = await window.__docxTest.sessionFactory();
      const created = createSession({ mount });
      if (!created.ok) { mount.remove(); return { abortCode: abortRes.code, svgCode: svgRes.ok ? null : svgRes.code, previewOk: false, proposalFiles: 0, applyOk: false }; }
      const sess = created.value;
      const basicBytes = Uint8Array.from(await window.__docxTest.fixture('basic-editing'));
      const opened = await sess.open({ kind: 'docx', bytes: basicBytes });
      const frag = opened.ok ? sess.readFragment() : { ok: false };
      const target = frag.ok ? frag.value.blocks[0]?.id : undefined;
      const steps = target ? [{ edit: { type: 'alignment', value: 'center' }, target }] : [{ edit: { type: 'alignment', value: 'center' } }];
      const preview = opened.ok ? sess.previewEdits(steps, { expectedRevision: opened.value }) : { ok: false };
      let proposalFiles = 0;
      if (preview.ok) {
        const helpers = await window.__docxTest.previewHelpers();
        const proposal = helpers.docxPreviewToConfirmBarProposal(preview.value, steps);
        proposalFiles = proposal.files.length;
      }
      const applied = preview.ok ? await sess.applyEdits(steps, { expectedRevision: preview.value.revision }) : { ok: false };
      sess.destroy();
      mount.remove();
      return { abortCode: abortRes.code, svgCode: svgRes.ok ? null : svgRes.code, previewOk: preview.ok, proposalFiles, applyOk: applied.ok };
    });
    assert.equal(summary.abortCode, 'aborted');
    assert.equal(summary.svgCode, null);
    assert.equal(summary.previewOk, true);
    assert.equal(summary.proposalFiles, 1);
    assert.equal(summary.applyOk, true);
  });
  await check('locale and theme updates keep the engine mount', async () => {
    const result = await editor.evaluate(async element => {
      const mount = element.querySelector('[slot="document"]');
      const pages = element.querySelector('.docx-pages');
      const revision = element.snapshot().revision;
      element.setAttribute('lang', 'fr');
      element.setAttribute('dir', 'rtl');
      element.setAttribute('data-lr-theme', 'dark');
      element.setAttribute('zoom', '1.25');
      await element.updateComplete;
      return { sameMount: mount === element.querySelector('[slot="document"]'), samePages: pages === element.querySelector('.docx-pages'), sameRevision: revision === element.snapshot().revision, zoom: element.zoom };
    });
    assert.deepEqual(result, { sameMount: true, samePages: true, sameRevision: true, zoom: 1.25 });
    await editor.locator('.docx-pages').click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Alt+F10');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await editor.evaluate(element => element.shadowRoot?.activeElement?.getAttribute('data-command')), 'italic');
    await page.keyboard.press('Escape');
  });
}

async function runLocaleChecks(page, check) {
  await check('the French editor catalog localizes a populated toolbar and its accessible names', async () => {
    await createEditor(page, 'french-editor', 'basic-editing');
    const localized = page.locator('#french-editor');
    await localized.evaluate(async element => {
      element.lang = 'fr-FR';
      await element.updateComplete;
    });
    assert.equal(await localized.getByRole('toolbar', { name: 'Editing tools', exact: true }).count(), 1);
    assert.equal(await localized.getByRole('region', { name: 'Document editor', exact: true }).count(), 1);

    await page.evaluate(() => window.__docxTest.loadFrenchEditorLocale());
    const toolbar = localized.getByRole('toolbar', { name: 'Outils d’édition', exact: true });
    await toolbar.waitFor({ state: 'visible' });
    assert.equal(await toolbar.getByRole('button', { name: 'Enregistrer', exact: true }).isEnabled(), true);
    assert.equal(await toolbar.getByRole('button', { name: 'Gras', exact: true }).count(), 1);
    assert.equal(await localized.getByRole('region', { name: 'Éditeur de documents', exact: true }).count(), 1);
    assert.equal(await localized.getByRole('document', { name: 'Éditeur de documents', exact: true }).count(), 1);
    assert.match(await localized.locator('[part="state"]').textContent(), /Document prêt/u);
    assert.match(await localized.locator('.docx-pages').textContent(), /Café 東京/u);

    await localized.evaluate(async element => {
      element.strings = { docxEditorToolbar: 'Outils personnalisés' };
      await element.updateComplete;
    });
    assert.equal(await localized.getByRole('toolbar', { name: 'Outils personnalisés', exact: true }).count(), 1);
    await localized.evaluate(element => element.remove());
  });
}

// Read-only, oversize, corpus and fallback inputs.
async function runInputChecks(page, check, { record }) {
  await check('read-only instance refuses editing and preserves revision', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'readonly';
      element.readonly = true;
      document.querySelector('#fixture').append(element);
      const opened = await element.newDocument();
      const before = element.snapshot()?.revision;
      const command = await element.execute('bold');
      return { opened, command, before, after: element.snapshot()?.revision };
    });
    assert.equal(result.opened.ok, true, JSON.stringify(result));
    assert.deepEqual(result.command, { ok: false, code: 'read-only' });
    assert.deepEqual(result.before, result.after);
    await page.locator('#readonly .docx-pages').click();
    await page.keyboard.insertText('must not appear');
    await page.waitForTimeout(150);
    assert.deepEqual(await page.locator('#readonly').evaluate(element => element.snapshot().revision), result.before);
  });
  await check('the deprecated read-only attribute and readOnly property still protect the document', async () => {
    const results = await page.evaluate(async () => {
      const out = [];
      for (const set of [element => element.setAttribute('read-only', ''), element => { element.readOnly = true; }, element => element.setAttribute('readonly', '')]) {
        const element = document.createElement('lr-docx-editor');
        set(element);
        document.querySelector('#fixture').append(element);
        await element.newDocument();
        out.push({ readonly: element.readonly, readOnly: element.readOnly, reflected: element.hasAttribute('readonly'), command: await element.execute('bold') });
        element.remove();
      }
      return out;
    });
    assert.deepEqual(results, Array.from({ length: 3 }, () => ({ readonly: true, readOnly: true, reflected: true, command: { ok: false, code: 'read-only' } })));
  });
  await check('oversize source is refused without an engine open', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'oversize';
      document.querySelector('#fixture').append(element);
      return element.open(new Uint8Array(16 * 1024 * 1024 + 1));
    });
    assert.deepEqual(result, { ok: false, code: 'resource-limit' });
  });
  await check('accepted local DOCX corpus input opens and round trips', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'accepted-corpus';
      document.querySelector('#fixture').append(element);
      const source = await window.__docxTest.fixture('accepted');
      const opened = await element.open(source);
      const text = element.querySelector('.docx-pages')?.textContent ?? '';
      const saved = await element.save();
      return { opened, text, saved: saved.ok ? [...saved.value.bytes] : saved };
    });
    assert.equal(result.opened.ok, true, JSON.stringify(result.opened));
    assert.ok(result.text.includes('Hello'));
    assert.ok(Array.isArray(result.saved), JSON.stringify(result.saved));
    assert.ok(zipEntry(result.saved, 'word/document.xml').includes('Hello'));
  });
  await check('unsupported OPC parts, list, table and image survive edit and reopen', async () => {
    const source = await page.evaluate(async () => [...await window.__docxTest.fixture('representative')]);
    const original = Object.fromEntries(protectedParts.map(part => [part, sha256(zipEntryBytes(source, part))]));
    const opened = await page.evaluate(async bytes => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'representative-corpus';
      document.querySelector('#fixture').append(element);
      return element.open(Uint8Array.from(bytes));
    }, source);
    assert.equal(opened.ok, true, JSON.stringify(opened));
    await page.locator('#representative-corpus .docx-pages').click();
    await page.keyboard.insertText('Edited ');
    await page.waitForFunction(() => document.querySelector('#representative-corpus')?.snapshot()?.revision?.value > 0);
    const first = await page.locator('#representative-corpus').evaluate(async element => {
      const saved = await element.save();
      return saved.ok ? [...saved.value.bytes] : saved;
    });
    assert.ok(Array.isArray(first), JSON.stringify(first));
    const reopened = await page.evaluate(async bytes => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'representative-reopened';
      document.querySelector('#fixture').append(element);
      const opened = await element.open(Uint8Array.from(bytes));
      if (!opened.ok) return { opened };
      const saved = await element.save();
      return { opened, saved: saved.ok ? [...saved.value.bytes] : saved };
    }, first);
    assert.equal(reopened.opened.ok, true, JSON.stringify(reopened.opened));
    assert.ok(Array.isArray(reopened.saved), JSON.stringify(reopened.saved));
    for (const bytes of [first, reopened.saved]) {
      for (const part of protectedParts) assert.equal(sha256(zipEntryBytes(bytes, part)), original[part], `Protected part changed: ${part}`);
      const xml = zipEntry(bytes, 'word/document.xml');
      for (const fragment of ['Edited', 'Corpus opening', 'Numbered item', 'Cell A', 'Cell B']) assert.ok(xml.includes(fragment), `Lost ${fragment}`);
      assert.match(xml, /<w:tbl(?:\s|>)/u);
      assert.match(xml, /<w:numPr(?:\s|>)/u);
      assert.ok(zipEntry(bytes, 'word/numbering.xml').includes('abstractNum'));
    }
  });
  await check('external resource and malformed XML show visible fallback', async () => {
    for (const [kind, expected] of [['external', 'external-resource'], ['malformed', 'invalid-document']]) {
      const result = await page.evaluate(async ({ kind, expected }) => {
        const element = document.createElement('lr-docx-editor');
        element.id = `refused-${kind}`;
        document.querySelector('#fixture').append(element);
        const bytes = await window.__docxTest.fixture(kind);
        const opened = await element.open(bytes);
        await element.updateComplete;
        const family = element.shadowRoot.querySelector('[part="font-family"]');
        await family.updateComplete;
        return { opened, unknownFont: Boolean(family.shadowRoot.querySelector('[part="unknown-value"]')),
          errorVisible: Boolean(element.shadowRoot.querySelector('[part="error"]')?.getClientRects().length),
          message: element.shadowRoot.querySelector('[part="error"]')?.textContent ?? '', expected };
      }, { kind, expected });
      assert.deepEqual(result.opened, { ok: false, code: expected });
      assert.equal(result.errorVisible, true, `${kind} did not show a visible fallback`);
      assert.match(result.message, kind === 'external' ? /external content/u : /damaged or uses content/u, 'the fallback names the refusal');
      assert.equal(result.unknownFont, false, 'A missing formatting value must clear font selection');
    }
    const results = await page.evaluate(async () => window.axe.run(document.querySelector('#refused-malformed'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    if (results.violations.length) record.fallbackAxeViolations = results.violations.map(({ id, nodes }) => ({
      id, nodes: nodes.map(node => ({ target: node.target, summary: node.failureSummary,
        checks: [...node.any, ...node.all, ...node.none].map(check => ({ id: check.id, data: check.data, message: check.message })) }))
    }));
    assert.deepEqual(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), []);
  });
}

// Mount ownership, superseded reads, abort and disconnect.
async function runLifecycleChecks(page, check) {
  await check('one mount has one owner through transient removal', async () => {
    const result = await page.evaluate(async () => {
      const create = await window.__docxTest.sessionFactory();
      const mount = document.createElement('div');
      document.querySelector('#fixture').append(mount);
      const first = create({ mount });
      const duplicate = create({ mount });
      const repaint = document.createElement('span');
      mount.append(repaint);
      repaint.remove();
      const survivedRepaint = first.ok && first.value.snapshot().status === 'idle';
      mount.remove();
      document.querySelector('#fixture').append(mount);
      first.ok && first.value.can('bold');
      const lostStatus = first.ok ? first.value.snapshot().status : null;
      first.ok && first.value.destroy();
      const replacement = create({ mount });
      replacement.ok && replacement.value.destroy();
      mount.remove();
      const wrapper = document.createElement('section');
      const nested = document.createElement('div');
      wrapper.append(nested);
      document.querySelector('#fixture').append(wrapper);
      const ancestor = create({ mount: nested });
      wrapper.remove();
      document.querySelector('#fixture').append(wrapper);
      ancestor.ok && ancestor.value.can('bold');
      const ancestorStatus = ancestor.ok ? ancestor.value.snapshot().status : null;
      ancestor.ok && ancestor.value.destroy();
      wrapper.remove();
      const adopted = document.createElement('div');
      document.querySelector('#fixture').append(adopted);
      const adoptedSession = create({ mount: adopted });
      document.implementation.createHTMLDocument('other').adoptNode(adopted);
      adoptedSession.ok && adoptedSession.value.can('bold');
      const adoptionStatus = adoptedSession.ok ? adoptedSession.value.snapshot().status : null;
      adoptedSession.ok && adoptedSession.value.destroy();
      return { first: first.ok, duplicate, survivedRepaint, lostStatus, replacement: replacement.ok, ancestorStatus, adoptionStatus };
    });
    assert.equal(result.first, true);
    assert.deepEqual(result.duplicate, { ok: false, code: 'invalid-mount' });
    assert.equal(result.survivedRepaint, true);
    assert.equal(result.lostStatus, 'destroyed');
    assert.equal(result.replacement, true);
    assert.equal(result.ancestorStatus, 'destroyed');
    assert.equal(result.adoptionStatus, 'destroyed');
  });
  await check('superseded file reads cannot report errors on a new document', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      document.querySelector('#fixture').append(element);
      let rejectRead;
      const read = new Promise((_resolve, reject) => { rejectRead = reject; });
      const errors = [];
      element.addEventListener('lr-error', event => errors.push(event.detail.code));
      const pending = element.open({ size: 1, name: 'old.docx', arrayBuffer: () => read });
      const opened = await element.newDocument();
      rejectRead(new Error('Old file read failed'));
      const stale = await pending;
      await element.updateComplete;
      const failed = Boolean(element.shadowRoot.querySelector('[part="error"]'));
      element.remove();
      return { opened, stale, errors, failed };
    });
    assert.equal(result.opened.ok, true, JSON.stringify(result));
    assert.deepEqual(result.stale, { ok: false, code: 'aborted' });
    assert.deepEqual(result.errors, []);
    assert.equal(result.failed, false);
  });
  await check('disconnect clears pending file status and discards late read errors', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      element.strings = { docxEditorOpening: 'Pending file marker', docxEditorDisconnected: 'Disconnected marker' };
      document.querySelector('#fixture').append(element);
      let rejectRead;
      const read = new Promise((_resolve, reject) => { rejectRead = reject; });
      const errors = [];
      element.addEventListener('lr-error', event => errors.push(event.detail.code));
      const pending = element.open({ size: 1, name: 'detached.docx', arrayBuffer: () => read });
      await element.updateComplete;
      const before = element.shadowRoot.querySelector('[part="state"]').textContent;
      element.remove();
      document.querySelector('#fixture').append(element);
      await element.updateComplete;
      const after = element.shadowRoot.querySelector('[part="state"]').textContent;
      rejectRead(new Error('Detached file read failed'));
      const stale = await pending;
      element.remove();
      return { before, after, stale, errors };
    });
    assert.equal(result.before, 'Pending file marker');
    assert.equal(result.after, 'Disconnected marker');
    assert.deepEqual(result.stale, { ok: false, code: 'aborted' });
    assert.deepEqual(result.errors, []);
  });
  await check('abort and disconnect settle cleanly', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'cancel';
      document.querySelector('#fixture').append(element);
      const controller = new AbortController();
      const fixture = await window.__docxTest.fixture('malformed');
      const pending = element.open(fixture, { signal: controller.signal });
      controller.abort();
      const aborted = await pending;
      const opened = await element.newDocument();
      const mount = element.querySelector('[slot="document"]');
      element.remove();
      document.querySelector('#fixture').append(element);
      await Promise.resolve();
      return { aborted, opened, reused: mount === element.querySelector('[slot="document"]'), status: element.snapshot()?.status };
    });
    assert.deepEqual(result.aborted, { ok: false, code: 'aborted' });
    assert.equal(result.opened.ok, true, JSON.stringify(result));
    assert.notEqual(result.status, 'ready', 'Detached editor retained an active session');
  });
}

// Accessibility plus every shared suite that also runs on its own under a selector.
async function runSharedSuites(page, check, { record }) {
  await check('populated custom element passes axe', async () => {
    const results = await page.evaluate(() => window.axe.run(document.querySelector('#primary'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    if (results.violations.length) record.axeViolations = results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => ({ target: node.target, details: node.any.map(check => check.data), summary: node.failureSummary })) }));
    assert.deepEqual(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), []);
  });
  await runTableEditing(page, check, { createEditor, saveEditor, assertProtectedParts });
  await runEditorLayout(page, check, { createEditor, saveEditor, evidenceDirectory: screenshots });
  await runToolStyles(page, check, { createEditor });
  await runFileActions(page, check, { createEditor });
  await runToolbarDensity(page, check, { createEditor, saveEditor });
  await runFormattingTools(page, check, { saveEditor });
  await runBasicEditing(page, check, { createEditor, saveEditor, assertProtectedParts });
  await runEditorWorkflows(page, check, { createEditor, saveEditor });
  await runImageEditing(page, check, { createEditor, saveEditor, assertProtectedParts });
  await runImageTools(page, check, { createEditor, saveEditor, assertProtectedParts });
  await runImageInsertion(page, check, { createEditor, saveEditor, assertProtectedParts });
  await runImageInsertionTools(page, check, { createEditor, saveEditor, assertProtectedParts });
  await runEditorContracts(page, check, { createEditor, saveEditor });
  await runDocumentTools(page, check);
}

async function runDocumentTools(page, check) {
  const selected = process.env.DOCX_DOCUMENT_TOOLS_ONLY;
  assert.ok(!selected || SELECTORS.DOCX_DOCUMENT_TOOLS_ONLY.includes(selected));
  const includes = name => !selected || selected === '1' || selected === name;
  if (includes('inspection')) {
    await runDocumentInspection(page, check, { createEditor, saveEditor });
    await runDocumentOperations(page, check, { createEditor, saveEditor });
  }
  if (includes('export')) await runExportNavigation(page, check, { createEditor });
  if (includes('moves')) await runBlockMoves(page, check, { createEditor, saveEditor });
  if (includes('review')) await runReview(page, check, { createEditor, saveEditor });
  if (includes('tables')) await runTableFormatting(page, check, { createEditor, saveEditor, assertProtectedParts });
  if (includes('images')) await runImageExtensions(page, check, { createEditor, saveEditor });
  if (includes('commands')) await runCommandsAndSearch(page, check, { createEditor, saveEditor });
  // The full run already covers the contracts suite before the document tools.
  if (selected === 'contracts') await runEditorContracts(page, check, { createEditor, saveEditor });
  if (includes('hardening')) await runEditorHardening(page, check, { createEditor });
}

// A DOCX_*_ONLY selector narrows the run to one suite family.
async function runSelectedSuite(page, check) {
  if (process.env.DOCX_LAYOUT_ONLY) {
    await runEditorLayout(page, check, { createEditor, saveEditor, evidenceDirectory: screenshots });
  } else if (process.env.DOCX_TOOLBAR_DENSITY_ONLY) {
    await runToolbarDensity(page, check, { createEditor, saveEditor });
  } else if (process.env.DOCX_FILE_ACTIONS_ONLY) {
    await runFileActions(page, check, { createEditor });
  } else if (process.env.DOCX_TOOL_STYLES_ONLY) {
    await runToolStyles(page, check, { createEditor });
  } else if (process.env.DOCX_DOCUMENT_TOOLS_ONLY) {
    await runDocumentTools(page, check);
  } else if (process.env.DOCX_FORMATTING_ONLY) {
    await runFormattingTools(page, check, { saveEditor });
  } else if (process.env.DOCX_INSERTION_ONLY) {
    assert.ok(['core', 'ui', 'all'].includes(process.env.DOCX_INSERTION_ONLY));
    if (process.env.DOCX_INSERTION_ONLY !== 'ui') await runImageInsertion(page, check, { createEditor, saveEditor, assertProtectedParts });
    if (process.env.DOCX_INSERTION_ONLY !== 'core') await runImageInsertionTools(page, check, { createEditor, saveEditor, assertProtectedParts });
  } else if (process.env.DOCX_IMAGES_ONLY) {
    assert.ok(['core', 'ui', 'all'].includes(process.env.DOCX_IMAGES_ONLY));
    if (process.env.DOCX_IMAGES_ONLY !== 'ui') await runImageEditing(page, check, { createEditor, saveEditor, assertProtectedParts });
    if (process.env.DOCX_IMAGES_ONLY !== 'core') await runImageTools(page, check, { createEditor, saveEditor, assertProtectedParts });
  }
}

async function runBrowser(name, url, { lazyEntry, engineEntry, engineFiles }) {
  const browser = await ({ chromium, firefox, webkit })[name].launch({ headless: true });
  const record = evidence.browsers[name] = { checks: [], requests: [], externalRequests: [], pageErrors: [], consoleErrors: [], requestFailures: [], startupWallMs: null, saveWallMs: null, saveBytes: null };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const captureCoverage = process.env.DOCX_COVERAGE === '1' && name === 'chromium';
  if (captureCoverage) await page.coverage.startJSCoverage({ resetOnNavigation: false });
  page.setDefaultTimeout(30_000);
  page.on('request', request => {
    const target = new URL(request.url());
    record.requests.push(target.pathname);
    if (target.origin !== new URL(url).origin && target.protocol !== 'data:') record.externalRequests.push(request.url());
  });
  page.on('requestfailed', request => record.requestFailures.push(`${request.url()}: ${request.failure()?.errorText}`));
  page.on('pageerror', error => record.pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') record.consoleErrors.push(`${message.type()}: ${message.text()}`); });
  const check = async (label, work) => {
    const started = performance.now();
    await work();
    record.checks.push({ label, durationMs: Math.round(performance.now() - started) });
    evidence.checks.push(`${name}: ${label}`);
    console.log(`PASS ${name}: ${label}`);
  };
  const editor = page.locator('lr-docx-editor').first();
  try {
    const navigationStart = performance.now();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__docxTest?.ready === true);
    await check('ordinary entry leaves editor lazy', async () => {
      assert.equal(record.requests.some(path => path.endsWith(`/${lazyEntry}`)), false);
      assert.equal(record.requests.some(path => engineFiles.some(file => path.endsWith(`/${file}`))), false);
      assert.equal(await page.evaluate(() => Boolean(customElements.get('lr-docx-editor'))), false);
    });
    await page.evaluate(() => window.__docxTest.loadEditor());
    await page.waitForFunction(() => Boolean(customElements.get('lr-docx-editor')));
    await page.addScriptTag({ path: axePath });
    await check('editor loads on demand', async () => {
      assert.ok(record.requests.some(path => path.endsWith(`/${lazyEntry}`)));
      assert.equal(record.requests.some(path => engineFiles.some(file => path.endsWith(`/${file}`))), false, 'Engine loaded before document open');
    });
    await check('session entry leaves the engine lazy', async () => {
      await page.evaluate(() => window.__docxTest.sessionFactory());
      assert.equal(record.requests.some(path => engineFiles.some(file => path.endsWith(`/${file}`))), false, 'Engine loaded by the session entry');
    });
    await check('document-only controls stay unregistered until a document opens', async () => {
      assert.deepEqual(await page.evaluate(() => ['lr-checkbox', 'lr-color-picker', 'lr-lite-chart', 'lr-swatch-picker', 'lr-textarea']
        .filter(name => customElements.get(name))), []);
    });
    const selected = Object.keys(selection).length > 0;
    if (selected) {
      await runSelectedSuite(page, check);
    } else {
      const context = { name, editor, record, engineEntry, navigationStart };
      await runMountChecks(page, check, context);
      await runSaveChecks(page, check, context);
      await runInputChecks(page, check, context);
      await runLifecycleChecks(page, check, context);
      await runSharedSuites(page, check, context);
      await runLocaleChecks(page, check);
    }
    assert.deepEqual(record.pageErrors, [], 'Browser page errors');
    assert.deepEqual(record.requestFailures, [], 'Browser request failures');
    assert.deepEqual(record.consoleErrors, [], 'Browser console errors');
    assert.deepEqual(record.externalRequests, [], 'Unexpected external browser request');
    record.requestedArtifacts = Object.fromEntries(record.requests
      .map(path => path.slice(1))
      .filter(path => evidence.assets[path])
      .map(path => [path, evidence.assets[path]]));
    if (process.env.DOCX_PERFORMANCE === '1' && name === 'chromium') {
      const { measureDocxPerformance } = await import('./performance.mjs');
      record.performance = await measureDocxPerformance({ browser, url });
    }
  } catch (error) {
    record.failure = error?.stack ?? String(error);
    await page.screenshot({ path: resolve(screenshots, `${name}-failure.png`), fullPage: true }).catch(() => {});
    throw error;
  } finally {
    try {
      if (captureCoverage) {
        const entries = await page.coverage.stopJSCoverage();
        await mkdir(resolve(root, 'coverage'), { recursive: true });
        await writeFile(resolve(root, 'coverage/browser-v8.json'), `${JSON.stringify(entries)}\n`);
      }
    } finally {
      await context.close();
      await browser.close();
    }
  }
}

try {
  const lazyEntries = await bundle();
  await rm(screenshots, { recursive: true, force: true });
  await mkdir(screenshots, { recursive: true });
  await serveFixture(output, async url => {
    for (const name of browsers) await runBrowser(name, url, lazyEntries);
  });
  if (Object.keys(selection).length === 0) {
    const report = resolve(output, 'engine-source-evidence.json');
    const result = spawnSync(process.execPath, [resolve(here, 'engine-regressions.mjs')], {
      cwd: root, stdio: 'inherit', env: { ...process.env, DOCX_BROWSERS: browsers.join(','),
        DOCX_ENGINE_REGRESSION_MUTANT: '', DOCX_ENGINE_REGRESSION_REPORT: report },
    });
    if (result.error) throw result.error;
    assert.equal(result.signal, null, 'Engine source regression process was interrupted');
    assert.equal(result.status, 0, 'Engine source behavioral regressions failed');
    const sourceEvidence = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(sourceEvidence.mutant, '', 'Full qualification cannot use a causal mutant');
    const sourceLock = JSON.parse(await readFile(resolve(here, 'engine-source.lock.json'), 'utf8'));
    assert.equal(sourceEvidence.sourceVersion, sourceLock.upstream.version, 'Engine source version differs');
    assert.equal(sourceEvidence.sourceCommit, sourceLock.upstream.commit, 'Engine source commit differs');
    const expectedCases = ['table-preparation', 'refresh-preparation-rejection', 'refresh-preparation-cancellation', 'chart-paste-preparation', 'image-drop-preparation', 'embedded-object-preparation', 'staged-format-preparation', 'refused-plain-paste'];
    assert.deepEqual(sourceEvidence.checks.map(check => `${check.browser}/${check.testCase}`).sort(),
      browsers.flatMap(browser => expectedCases.map(testCase => `${browser}/${testCase}`)).sort(),
      'Missing, duplicate or unexpected engine source regression cases');
    assert.ok(sourceEvidence.checks.every(check => check.status === 'passed'), 'Engine source regression evidence failed');
    evidence.engineSourceRegressions = sourceEvidence;
    evidence.checks.push(...sourceEvidence.checks.map(check => `${check.browser}: ${check.testCase}`));
  }
  evidence.result = Object.keys(selection).length > 0 ? 'partial' : 'pass';
  if (evidence.result === 'partial') evidence.selection = selection;
} catch (error) {
  evidence.result = 'fail';
  evidence.failure = error?.stack ?? String(error);
  process.exitCode = 1;
  console.error(evidence.failure);
} finally {
  await writeFile(resolve(output, 'browser-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`).catch(error => {
    if (paths.isolated) { evidence.result = 'fail'; evidence.failure = String(error); process.exitCode = 1; console.error(error); }
  });
  if (paths.isolated) console.log(JSON.stringify({ browserArtifacts: paths, result: evidence.result }));
}
