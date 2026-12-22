#!/usr/bin/env node
// jsdom smoke gate (run after a build, part of `test:ssr`): the built `installJsdomShims()` lets the
// built components run under a real jsdom, the way a consumer's Vitest or Jest jsdom environment
// loads them. Run with `node --conditions=browser`, as those environments resolve Lit's browser build.
//
// 1. In plain Node (no DOM globals) the shim installs nothing.
// 2. Under jsdom it gives Document and ShadowRoot `adoptedStyleSheets`, so Lit adopts constructed
//    sheets instead of one `<style>` per shadow root, and Lyra constructs, fills (`replaceSync`)
//    and adopts its document token layer.
// 3. A few components register, connect and render without an error, with no `<style>` element in
//    their shadow roots; form controls construct through the completed ElementInternals and keep
//    their value and validity in sync.
// 4. The returned function removes what the shim added.
// The real-browser no-op is covered by `src/testing/jsdom-shims.test.ts` in all three engines.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = (relative) => pathToFileURL(path.join(packageDir, 'dist', relative)).href;
if (!existsSync(path.join(packageDir, 'dist', 'testing', 'jsdom-shims.js'))) {
  console.error('check-jsdom: dist/ is missing; run the build first.');
  process.exit(1);
}

const { installJsdomBrowserApiShims, installJsdomShims } = await import(dist('testing/index.js'));

// 1. Plain Node.
assert.equal(typeof globalThis.Document, 'undefined', 'the check starts without DOM globals');
installJsdomShims({ browserApis: true })();
installJsdomBrowserApiShims()();
assert.equal(typeof globalThis.Document, 'undefined', 'the shim adds nothing outside jsdom');

// The globals a jsdom test environment exposes. Node's own Event, EventTarget, AbortSignal and
// navigator are replaced too: jsdom rejects foreign events and signals, and the shim detects jsdom
// from its navigator.
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const { window } = dom;
const { adoptStyles } = await import('@aceshooting/lyra-ui/utilities/adopted-styles.js');
assert.equal(typeof globalThis.Node, 'undefined');
const detachedDocument = window.document.implementation.createHTMLDocument();
assert.equal(adoptStyles(detachedDocument, 'body { color: inherit }'), false);
assert.equal(adoptStyles(detachedDocument.body.attachShadow({ mode: 'open' }), ':host { display: block }'), false);
const replaced = new Set(['window', 'self', 'document', 'navigator', 'location', 'Event', 'EventTarget', 'CustomEvent', 'MessageEvent', 'DOMException', 'AbortController', 'AbortSignal']);
for (const key of Object.getOwnPropertyNames(window)) {
  if (key in globalThis && !replaced.has(key)) continue;
  Object.defineProperty(globalThis, key, { configurable: true, enumerable: false, get: () => window[key] });
}
const errors = [];
window.addEventListener('error', (event) => errors.push(event.error ?? event.message));
process.on('unhandledRejection', (reason) => errors.push(reason));

const hadAdoption = 'adoptedStyleSheets' in window.Document.prototype;
const mediaBefore = window.matchMedia;
const animateBefore = window.Element.prototype.animate;
const canvasBefore = window.HTMLCanvasElement.prototype.getContext;
const restore = installJsdomShims();
assert.equal(window.matchMedia, mediaBefore, 'base setup does not opt in to browser APIs');
const restoreBrowserApis = installJsdomShims({ browserApis: true });
assert.equal(window.matchMedia('(forced-colors: active)').matches, false);
const canvasContext = document.createElement('canvas').getContext('2d');
assert.ok(canvasContext === null || typeof canvasContext === 'object', 'handles jsdom canvas getContext cleanly without unimplemented errors');
const dialog = document.createElement('dialog');
assert.equal(typeof dialog.showModal, 'function', 'shims HTMLDialogElement.prototype.showModal');
dialog.showModal();
assert.equal(dialog.open, true);
dialog.close('ok');
assert.equal(dialog.open, false);
assert.equal(dialog.returnValue, 'ok');
assert.equal((await document.createElement('span').animate([]).finished).playState, 'finished');
assert.deepEqual(new window.IntersectionObserver(() => {}).takeRecords(), []);
assert.ok('adoptedStyleSheets' in document, 'Document has adoptedStyleSheets');
assert.ok('adoptedStyleSheets' in window.ShadowRoot.prototype, 'ShadowRoot has adoptedStyleSheets');
assert.equal(typeof window.CSSStyleSheet.prototype.replaceSync, 'function', 'constructed sheets can be filled');
assert.equal(typeof window.ElementInternals.prototype.setFormValue, 'function', 'ElementInternals is form-associated');

// 2 and 3. Lit is first evaluated here, after the shim, as a setupFiles entry orders it.
const { DOCUMENT_TOKEN_SENTINEL } = await import(dist('internal/document-tokens.generated.js'));
for (const entry of ['lr-button', 'lr-card', 'lr-badge', 'lr-checkbox', 'lr-input']) await import(dist(`components/${entry}.js`));

const SHEET_TEXT = Symbol.for('lyra-ui.testing.jsdom-adopted-style-sheets.text');
function sheetText(sheet) {
  if (typeof sheet[SHEET_TEXT] === 'string') return sheet[SHEET_TEXT];
  try {
    return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
  } catch {
    return '';
  }
}

document.body.innerHTML = `
  <lr-card><span slot="header">Title</span>Body<lr-button slot="footer" variant="brand">Save</lr-button></lr-card>
  <lr-badge>New</lr-badge>
  <lr-checkbox>Accept</lr-checkbox>
  <lr-input label="Name"></lr-input>`;
const elements = ['lr-card', 'lr-button', 'lr-badge', 'lr-checkbox', 'lr-input'].map((name) => document.querySelector(name));
const settled = (promise, label) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} did not settle`)), 5000))]);
for (const element of elements) {
  assert.ok(element instanceof window.HTMLElement && element.constructor !== window.HTMLElement, `<${element?.localName}> upgraded`);
  await settled(element.updateComplete, `<${element.localName}> updateComplete`);
}
await new Promise((resolve) => setTimeout(resolve, 0));

assert.ok(document.adoptedStyleSheets.some((sheet) => sheetText(sheet).includes(DOCUMENT_TOKEN_SENTINEL)),
  'the document adopted the token layer it constructed and filled with replaceSync()');
for (const element of elements) {
  const root = element.shadowRoot;
  assert.ok(root && root.childNodes.length > 0, `<${element.localName}> rendered its shadow root`);
  assert.ok(root.adoptedStyleSheets.length > 0, `<${element.localName}> adopted its component styles`);
  assert.equal(root.querySelectorAll('style').length, 0, `<${element.localName}> has no per-root <style> element`);
}
assert.ok(elements[1].shadowRoot.querySelector('button, [part~="base"]'), 'lr-button rendered its control');
elements[1].click();
const input = elements[4];
input.required = true;
await settled(input.updateComplete, 'lr-input update');
assert.equal(input.checkValidity(), false, 'a required empty lr-input is invalid');
const { typeIntoControl, chooseRadio, setChecked, chooseFiles } = await import('@aceshooting/lyra-ui/testing');
await typeIntoControl(input, 'Ada');
assert.equal(input.value, 'Ada');
await setChecked(elements[3], true);
assert.equal(elements[3].checked, true);
await import('@aceshooting/lyra-ui/components/lr-radio-group.js');
await import('@aceshooting/lyra-ui/components/lr-radio.js');
const group = document.createElement('lr-radio-group');
group.innerHTML = '<lr-radio value="email">Email</lr-radio>';
document.body.append(group);
await chooseRadio(group, 'email');
assert.equal(group.value, 'email');
await import('@aceshooting/lyra-ui/components/lr-file-input.js');
const fileInput = document.createElement('lr-file-input');
fileInput.accept = '.csv';
fileInput.multiple = true;
fileInput.nonRetaining = true;
fileInput.withoutAnnouncements = true;
document.body.append(fileInput);
const events = [];
for (const name of ['input', 'lr-input', 'change', 'lr-change', 'lr-files']) {
  fileInput.addEventListener(name, () => events.push(name));
}
const picked = new window.File(['name'], 'report.csv');
let batch;
fileInput.addEventListener('lr-files', event => { batch = event.detail; });
await chooseFiles(fileInput, [picked, new window.File(['text'], 'note.txt')]);
assert.deepEqual(events, ['input', 'lr-input', 'change', 'lr-change', 'lr-files']);
assert.equal(batch?.files[0], picked, 'keeps the original jsdom file in the event detail');
assert.deepEqual(batch.rejected.map(entry => entry.reason), ['type']);
assert.equal(fileInput.files.length, 0, 'non-retaining intake leaves ownership with the caller');
await settled(input.updateComplete, 'lr-input update');
assert.equal(input.checkValidity(), true, 'a filled lr-input is valid');
document.body.replaceChildren();
assert.deepEqual(errors.map(String), [], 'no error under jsdom');

// 4. Restore.
restoreBrowserApis();
assert.equal(window.matchMedia, mediaBefore, 'restore removes shimmed media queries');
assert.equal(window.Element.prototype.animate, animateBefore, 'restore removes shimmed animations');
assert.equal(window.HTMLCanvasElement.prototype.getContext, canvasBefore);
restore();
if (!hadAdoption) assert.ok(!('adoptedStyleSheets' in window.Document.prototype), 'restore() removes the shim');
window.close();
console.log(`check-jsdom: ${elements.length} components rendered under jsdom with the shim; token layer adopted.`);
