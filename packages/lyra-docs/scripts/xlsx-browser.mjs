import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8 } from 'fflate';
import { chromium, firefox, webkit } from 'playwright';
import { buildFixture, serveFixture } from './lib/browser-fixture.mjs';
import { prepareBrowserOutputPaths } from './lib/browser-output.mjs';
import { addCoverage, assertNoAxeViolations, collectPageErrors, openFileChooser, paints, screenshot, zipParts } from './lib/harness.mjs';
import { contractSuites } from './xlsx-contracts-browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const names = (process.env.DOCX_BROWSERS ?? 'chromium,firefox,webkit').split(',').map(name => name.trim()).filter(Boolean);
assert.ok(names.length > 0, 'DOCX_BROWSERS names no browser');
for (const name of names) assert.ok(['chromium', 'firefox', 'webkit'].includes(name), `Unknown browser ${name}`);
const only = process.env.XLSX_ONLY?.split(',').map(name => name.trim()).filter(Boolean) ?? [];
const id = 'sheet', requests = ['lr-cell-edit-request', 'lr-before-open', 'lr-open-request'];

/** Mounts a fresh editor, records its events and announcements, and opens a fixture. */
async function mount(page, { fixture = 'editor', attributes = {}, dir = 'ltr', width = null, before = '', scale = 1 } = {}) {
  await page.evaluate(async ({ id, fixture, attributes, dir, width, before, scale, requests }) => {
    window.__off?.();
    const host = document.querySelector('#fixture'), editor = document.createElement('lr-xlsx-editor');
    host.replaceChildren();
    document.documentElement.dir = dir;
    host.style.inlineSize = width ?? '';
    host.style.transformOrigin = 'top left';
    host.style.transform = scale === 1 ? '' : `scale(${scale})`;
    host.insertAdjacentHTML('beforeend', before);
    editor.id = id;
    for (const [name, value] of Object.entries(attributes)) editor.setAttribute(name, value);
    const log = window.__log = [], spoken = window.__spoken = [], leaked = window.__leaked = [];
    for (const type of [...requests, 'lr-cell-edit', 'lr-sheet-change', 'lr-selection-change', 'lr-ready', 'lr-change', 'lr-error', 'lr-save']) {
      editor.addEventListener(type, event => {
        if (event.composedPath()[0] !== editor) leaked.push(type);
        const { receipt, snapshot, ...detail } = event.detail;
        log.push({ type, detail: JSON.parse(JSON.stringify(detail)), cancelable: event.cancelable });
        if (window.__veto === type) event.preventDefault();
      });
    }
    for (const type of ['input', 'change', 'lr-tab-show', 'lr-input', 'lr-cell-range-change', 'lr-cell-click', 'lr-editing-error', 'lr-copy'])
      editor.addEventListener(type, () => { leaked.push(type); });
    window.__veto = null;
    const observer = new MutationObserver(records => {
      for (const { addedNodes } of records) for (const node of addedNodes) {
        const region = node.parentElement?.closest('[data-lr-live-region]');
        if (region && node.textContent) spoken.push(`${region.getAttribute('data-lr-live-region')}: ${node.textContent}`);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.__off = () => observer.disconnect();
    host.append(editor);
    await editor.updateComplete;
    if (fixture) {
      const result = await editor.open(window.__xlsxTest.fixture(fixture), { name: 'book.xlsx' });
      if (!result.ok) throw new Error(`open refused: ${result.code}`);
      await editor.updateComplete;
    }
  }, { id, fixture, attributes, dir, width, before, scale, requests });
  if (fixture) await page.locator(`#${id} [role="gridcell"]`).first().waitFor();
  await paints(page);
}

/** A picture for review. WebKit puts a style into the page for it, which the page's own policy refuses. */
const picture = async (page, name) => { if (page.context().browser().browserType().name() !== 'webkit') await screenshot(page, name); };

const editor = page => page.locator(`#${id}`);
const part = (page, name) => page.locator(`#${id} [part~="${name}"]`).first();
/** The text of a part, or an empty one while it is not rendered. */
const textOf = async (page, name) => (await page.locator(`#${id} [part~="${name}"]`).allInnerTexts())[0]?.trim() ?? '';
const field = page => part(page, 'formula-input').locator('textarea');
const position = name => {
  const [, letters, digits] = /^([A-Z]+)(\d+)$/u.exec(name);
  return { row: Number(digits) - 1, column: [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 };
};
/** The rendered cell. The first fixture sheet hides row 4 and column G. */
const cell = (page, name, { plain = false } = {}) => {
  const { row, column } = position(name);
  return page.locator(`#${id} [role="row"][aria-rowindex="${row + 2 - (!plain && row > 3 ? 1 : 0)}"] [role="gridcell"][aria-colindex="${column + 2 - (!plain && column > 6 ? 1 : 0)}"]`);
};
const select = async (page, name, options) => {
  const { row, column } = position(name);
  await editor(page).evaluate((element, { row, column }) => {
    const result = element.selectRange({ sheet: element.activeSheet, startRow: row, startColumn: column, endRow: row, endColumn: column });
    if (!result.ok) throw new Error(result.code);
    element.focusEditor();
  }, { row, column });
  await focusedCell(page, cell(page, name, options), name);
};
async function focusedCell(page, locator, label) {
  await until(page, () => locator.evaluate(element => element.getRootNode().activeElement === element || element.contains(element.getRootNode().activeElement)).catch(() => false), `focus on ${label}`);
}
async function until(page, read, label, expected = true, tries = 100) {
  let last;
  for (let attempt = 0; attempt < tries; attempt++) {
    last = await read();
    if (JSON.stringify(last) === JSON.stringify(expected)) return;
    await page.waitForTimeout(50);
  }
  assert.deepEqual(last, expected, label);
}
const value = (page, name, sheet = 0) => editor(page).evaluate((element, { row, column, sheet }) => {
  const found = element.readCells({ sheet, startRow: row, startColumn: column, endRow: row, endColumn: column });
  return found.ok ? found.value.cells[0]?.value ?? null : found.code;
}, { ...position(name), sheet });
const log = (page, type) => page.evaluate(type => window.__log.filter(entry => entry.type === type).map(({ detail }) => detail), type);
async function heard(page, text) {
  const spoken = () => page.evaluate(() => window.__spoken);
  await until(page, async () => (await spoken()).some(entry => entry.includes(text)), `announcement “${text}”`).catch(async () => { assert.fail(`“${text}” was not announced, only ${JSON.stringify(await spoken())}`); });
}
const text = async (page, name) => (await cell(page, name).innerText()).trim().replaceAll('\u00a0', ' ').replaceAll('\u202f', ' ');
const paste = (page, content) => page.evaluate(content => {
  let target = document.activeElement;
  while (target?.shadowRoot?.activeElement) target = target.shadowRoot.activeElement;
  const data = new DataTransfer();
  data.setData('text/plain', content);
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: data });
  // Firefox does not keep data that a script puts into a synthetic paste.
  if (event.clipboardData?.getData('text/plain') !== content) Object.defineProperty(event, 'clipboardData', { value: data });
  target.dispatchEvent(event);
}, content);

const suites = {
  async formats(page, check) {
    await check('numbers and dates look the same in every engine, with halves rounded away from zero', async () => {
      await mount(page);
      const shown = Object.fromEntries(await Promise.all(['B2', 'C2', 'D2', 'E2', 'B3', 'D3', 'E3', 'B5', 'C5', 'D5'].map(async name => [name, await text(page, name)])));
      assert.deepEqual(shown, { B2: '1,234,567.89', C2: '1/1/2024', D2: '12.35%', E2: '1234569.00', B3: '1.01', D3: '3', E3: '-1', B5: '1,234.50 EUR', C5: '1.23E-05', D5: '0.1' });
      assert.match(await text(page, 'C3'), /^1\/1\/2024,? 6:00 PM$/u);
      // Engines report the line break in a cell as a break or as a space.
      assert.match(await text(page, 'A5'), /^two[\n ]lines$/u);
      await editor(page).evaluate(element => { element.setAttribute('locale', 'de'); return element.updateComplete; });
      await until(page, () => text(page, 'B2'), 'German number', '1.234.567,89');
      assert.equal(await text(page, 'C2'), '1.1.2024');
      // Numbers, dates and numeric results are at the end of the cell, texts at the start.
      assert.deepEqual(await Promise.all(['A2', 'B2', 'C2', 'E2'].map(name => cell(page, name).evaluate(node => node.dataset.align))), ['start', 'end', 'end', 'end']);
      // A number may break into two lines, but no part of it may be cut off.
      assert.equal(await cell(page, 'B2').evaluate(node => node.scrollWidth <= node.clientWidth), true, 'the whole number is visible');
      await select(page, 'D5');
      await page.keyboard.type('2,75');
      await page.keyboard.press('Enter');
      await until(page, () => value(page, 'D5'), 'German input', 2.75);
    });
  },

  async editing(page, check) {
    await check('cells are moved through, typed into, cleared, undone and redone with the keyboard', async () => {
      await mount(page);
      await select(page, 'B2');
      await page.keyboard.press('ArrowDown');
      await focusedCell(page, cell(page, 'B3'), 'B3');
      await until(page, () => textOf(page, 'cell-address'), 'address', 'B3');
      await until(page, () => field(page).inputValue(), 'contents', '1.005');
      await heard(page, 'B3: 1.01');
      await page.keyboard.press('ArrowDown');
      await focusedCell(page, cell(page, 'B5'), 'B5, after the hidden row');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.type('42');
      await assertNoAxeViolations(page, id);
      await page.keyboard.press('Enter');
      await until(page, () => value(page, 'B3'), 'typed number', 42);
      await until(page, () => text(page, 'B3'), 'typed number on screen', '42.00');
      assert.deepEqual(await log(page, 'lr-cell-edit'), [{ source: 'editor', sheet: 0, changes: [{ row: 2, column: 1, previousValue: 1.005, value: 42 }] }]);
      await until(page, () => textOf(page, 'state'), 'state', 'Unsaved changes');
      await select(page, 'E2');
      await until(page, () => textOf(page, 'note'), 'formula with an older result', await page.evaluate(() => window.__xlsxTest.strings.xlsxEditorStale));
      await select(page, 'B3');
      await page.keyboard.press('Delete');
      await until(page, () => value(page, 'B3'), 'cleared', null);
      await page.keyboard.press('ControlOrMeta+Z');
      await until(page, () => value(page, 'B3'), 'undone', 42);
      await page.keyboard.press('ControlOrMeta+Z');
      await until(page, () => value(page, 'B3'), 'undone twice', 1.005);
      await page.keyboard.press('ControlOrMeta+Shift+Z');
      await until(page, () => value(page, 'B3'), 'redone', 42);
      await until(page, () => text(page, 'B3'), 'redone on screen', '42.00');
      await part(page, 'undo-button').click();
      await until(page, () => value(page, 'B3'), 'undone with the button', 1.005);
    });
    await check('Escape keeps the old value, a formula can be typed, and a refused formula says why', async () => {
      await mount(page);
      await select(page, 'B3');
      await page.keyboard.press('F2');
      await cell(page, 'B3').locator('input').fill('7');
      await page.keyboard.press('Escape');
      assert.equal(await value(page, 'B3'), 1.005);
      await focusedCell(page, cell(page, 'B3'), 'B3 after Escape');
      await page.keyboard.type('=SUM(B2');
      await page.keyboard.press('Enter');
      await heard(page, 'This formula is not complete.');
      assert.equal(await value(page, 'B3'), 1.005);
      await assertNoAxeViolations(page, id);
      await cell(page, 'B3').locator('input').fill('=SUM(B2,1)');
      await page.keyboard.press('Enter');
      await until(page, () => value(page, 'B3'), 'formula', { formula: 'SUM(B2,1)' });
    });
    await check('an application can refuse a change', async () => {
      await mount(page);
      await page.evaluate(() => { window.__veto = 'lr-cell-edit-request'; });
      await select(page, 'B3');
      await page.keyboard.type('9');
      await page.keyboard.press('Enter');
      await until(page, async () => (await log(page, 'lr-cell-edit-request')).length, 'request', 1);
      await paints(page);
      assert.equal(await value(page, 'B3'), 1.005);
      assert.equal(await text(page, 'B3'), '1.01');
      assert.deepEqual(await log(page, 'lr-cell-edit'), []);
    });
  },

  async refusals(page, check) {
    await check('a cell that cannot be edited shows and tells the reason', async () => {
      await mount(page);
      const merged = await page.evaluate(() => window.__xlsxTest.strings.xlsxEditorMergedCell);
      await select(page, 'B9');
      await until(page, () => textOf(page, 'note'), 'visible reason', merged);
      await page.keyboard.press('ArrowDown');
      await heard(page, `polite: ${merged}`);
      await page.keyboard.press('Enter');
      await heard(page, `assertive: ${merged}`);
      assert.equal(await textOf(page, 'edit-error'), merged);
      assert.equal(await field(page).evaluate(input => input.readOnly), true);
      await assertNoAxeViolations(page, id);
      await select(page, 'A9');
      assert.equal(await part(page, 'edit-error').count(), 0);
      await page.keyboard.type('new');
      await page.keyboard.press('Enter');
      await until(page, () => value(page, 'A9'), 'first cell of the area', 'new');
    });
    await check('a protected sheet allows only its unlocked cells, and read-only refuses all at once', async () => {
      await mount(page, { attributes: { 'active-sheet': '2' } });
      await select(page, 'A1', { plain: true });
      await page.keyboard.press('F2');
      await heard(page, 'This cell is locked by sheet protection.');
      await select(page, 'B1', { plain: true });
      await page.keyboard.type('open');
      await page.keyboard.press('Enter');
      await until(page, () => value(page, 'B1', 2), 'unlocked cell', 'open');
      await editor(page).evaluate(element => { element.readonly = true; return element.updateComplete; });
      await select(page, 'B1', { plain: true });
      await page.keyboard.type('x');
      await heard(page, 'This workbook is read-only.');
      assert.equal(await value(page, 'B1', 2), 'open');
      assert.equal((await editor(page).evaluate(element => element.setCells([{ sheet: 2, row: 0, column: 1, value: 1 }]))).code, 'read-only');
    });
    await check('a paste is one step to undo, and cells that it cannot change are counted with the reason', async () => {
      await mount(page);
      await select(page, 'B20');
      await paste(page, '1\t2\n3\t4');
      await until(page, () => value(page, 'C21'), 'pasted', 4);
      assert.deepEqual((await log(page, 'lr-cell-edit')).map(({ source, changes }) => [source, changes.length]), [['paste', 4]]);
      await heard(page, 'Cells changed: 4');
      await page.keyboard.press('ControlOrMeta+Z');
      await until(page, () => value(page, 'B20'), 'one undo', null);
      assert.equal(await value(page, 'C21'), null);
      await select(page, 'A9');
      await paste(page, 'p\tq\nr\ts');
      await until(page, () => textOf(page, 'edit-error'), 'count and reason', 'Cells not changed: 3. This cell is part of a merged area. Edit the first cell of the area.');
      assert.equal(await value(page, 'A9'), 'p');
      await select(page, 'B9');
      await page.keyboard.press('Delete');
      await until(page, () => textOf(page, 'edit-error'), 'reason for one cell', await page.evaluate(() => window.__xlsxTest.strings.xlsxEditorMergedCell));

      // HTML-only paste parses table cells, date typing and save rewrite styles/text XML, and invalid sheet reads refuse.
      await select(page, 'B22');
      await page.evaluate(() => {
        let target = document.activeElement;
        while (target?.shadowRoot?.activeElement) target = target.shadowRoot.activeElement;
        const data = new DataTransfer();
        data.setData('text/html', '<table><tr><td>11</td><td>22</td></tr></table>');
        const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: data });
        if (!event.clipboardData?.getData('text/html')) Object.defineProperty(event, 'clipboardData', { value: data });
        target.dispatchEvent(event);
      });
      await until(page, () => value(page, 'C22'), 'pasted HTML table cell', 22);
      await select(page, 'B23');
      await page.keyboard.type('2026-01-15');
      await page.keyboard.press('Enter');
      await until(page, () => value(page, 'B23'), 'typed date cell', { date: '2026-01-15' });
      const checkResult = await editor(page).evaluate(async element => {
        element.setAttribute('max-rows', '100');
        const bad = element.readCells({ sheet: 99, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 });
        const saved = await element.save();
        element.removeAttribute('max-rows');
        return { badCode: bad.ok ? null : bad.code, savedOk: saved.ok };
      });
      assert.deepEqual(checkResult, { badCode: 'invalid-option', savedOk: true });
    });
    await check('a cut clears the cells that can change and counts the others with the reason', async () => {
      await mount(page);
      // The clipboard answers later, as a real one does.
      await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise(resolve => { setTimeout(resolve, 50); }) } }); });
      await select(page, 'A9');
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('ControlOrMeta+X');
      await until(page, () => textOf(page, 'edit-error'), 'count and reason', 'Cells not changed: 2. This cell is part of a merged area. Edit the first cell of the area.');
      await until(page, () => value(page, 'A9'), 'cut', null);
    });
  },

  async formulaBar(page, check) {
    await check('the formula bar shows the active cell and commits, restores and keeps line breaks', async () => {
      await mount(page);
      await select(page, 'E2');
      assert.equal(await textOf(page, 'cell-address'), 'E2');
      assert.equal(await field(page).inputValue(), '=SUM(B2:B3)');
      await select(page, 'D5');
      await field(page).fill('5');
      await field(page).press('Escape');
      await focusedCell(page, cell(page, 'D5'), 'D5 after Escape');
      assert.equal(await field(page).inputValue(), '0.1');
      await field(page).fill('5');
      await field(page).press('Enter');
      await until(page, () => value(page, 'D5'), 'committed', 5);
      await focusedCell(page, cell(page, 'D5'), 'D5 after Enter');
      await select(page, 'A5');
      await page.keyboard.press('Enter');
      await until(page, () => field(page).evaluate(input => input.getRootNode().activeElement === input), 'text with a line break opens in the formula bar');
      await field(page).press('End');
      await field(page).press('ControlOrMeta+End');
      await field(page).press('Alt+Enter');
      await page.keyboard.type('three');
      await field(page).press('Enter');
      await until(page, () => value(page, 'A5'), 'line breaks', 'two\nlines\nthree');
      assert.deepEqual((await log(page, 'lr-cell-edit')).map(({ source }) => source), ['formula-bar', 'formula-bar']);
      await field(page).fill('left');
      await cell(page, 'B2').click();
      await until(page, () => value(page, 'A5'), 'commit when focus leaves', 'left');
    });
    await check('an input method keeps Enter for its own text', async () => {
      await mount(page);
      await select(page, 'D5');
      await field(page).fill('かな');
      await field(page).evaluate(input => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true, isComposing: true })); });
      await paints(page);
      assert.equal(await value(page, 'D5'), 0.1);
      await field(page).press('Enter');
      await until(page, () => value(page, 'D5'), 'text of the input method', 'かな');
    });
  },

  async sheets(page, check) {
    await check('tabs and keys change the sheet, and each sheet keeps its active cell', async () => {
      await mount(page);
assert.deepEqual((await page.locator(`#${id} lr-tab`).allTextContents()).map(name => name.trim()), ['Data', 'Totals', 'Locked']);
      await select(page, 'B3');
      await page.keyboard.press('ControlOrMeta+PageDown');
      await until(page, () => log(page, 'lr-sheet-change'), 'event', [{ sheet: 1, name: 'Totals' }]);
      await focusedCell(page, cell(page, 'A1', { plain: true }), 'A1 of the second sheet');
      await heard(page, 'Sheet Totals');
      await page.keyboard.press('ControlOrMeta+PageUp');
      await focusedCell(page, cell(page, 'B3'), 'B3 again');
      await page.locator(`#${id} [role="tab"]`).nth(1).click();
      await until(page, () => editor(page).evaluate(element => element.activeSheet), 'pointer', 1);
      assert.equal(await cell(page, 'B1', { plain: true }).innerText().then(all => all.trim()), 'twice');
      await editor(page).evaluate(element => { element.setCells([{ sheet: 0, row: 0, column: 0, value: 'x' }]); });
      await select(page, 'A1', { plain: true });
      await page.keyboard.press('ControlOrMeta+Z');
      await until(page, () => editor(page).evaluate(element => element.activeSheet), 'undo shows the changed sheet', 0);
    });
  },

  async pointer(page, check) {
    await check('the pointer selects cells, ranges and rows, and a double click edits', async () => {
      await mount(page);
      await cell(page, 'B2').click();
      await cell(page, 'C3').click({ modifiers: ['Shift'] });
      const last = async () => (await log(page, 'lr-selection-change')).at(-1)?.range;
      await until(page, last, 'range', { sheet: 0, startRow: 1, startColumn: 1, endRow: 2, endColumn: 2 });
      await page.locator(`#${id} [role="row"][aria-rowindex="4"] [role="gridcell"][aria-colindex="1"]`).click();
      await until(page, async () => { const range = await last(); return [range?.startRow, range?.endRow, range?.startColumn, range?.endColumn > 20]; }, 'whole row', [2, 2, 0, true]);
      await cell(page, 'D5').dblclick();
      await cell(page, 'D5').locator('input').fill('8');
      await cell(page, 'B2').click();
      await until(page, () => value(page, 'D5'), 'commit when focus leaves', 8);
    });
  },

  async files(page, check) {
    await check('open, edit, save, confirm and download', async () => {
      await mount(page, { fixture: null, attributes: { 'file-actions': 'open save download' } });
      assert.match(await textOf(page, 'empty'), /^Open a workbook/u);
      await assertNoAxeViolations(page, id);
      const input = part(page, 'file-input');
      const bytes = await page.evaluate(() => [...window.__xlsxTest.fixture('editor')]);
      const file = { name: 'plan.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) };
      await (await openFileChooser(page, input, () => part(page, 'open-button').click())).setFiles(file);
      await until(page, () => textOf(page, 'filename'), 'file name', 'plan.xlsx');
      await heard(page, 'Workbook ready');
      await select(page, 'B3');
      await page.keyboard.type('12');
      // A save leaves out text that is still being typed.
      await page.keyboard.press('Enter');
      await select(page, 'B3');
      const saved = await editor(page).evaluate(async element => { const result = await element.save(); window.__receipt = result.value; return result.ok ? [...result.value.bytes] : result.code; });
      assert.ok(Array.isArray(saved), String(saved));
      const before = zipParts(bytes), after = zipParts(saved), sheet = 'xl/worksheets/sheet1.xml';
      assert.match(strFromU8(Uint8Array.from(after[sheet])), /<c r="B3" s="4"><v>12<\/v><\/c>/u);
      assert.deepEqual(Object.keys(before).filter(name => JSON.stringify(before[name]) !== JSON.stringify(after[name])).filter(name => ![sheet, 'xl/workbook.xml'].includes(name)), ['xl/worksheets/sheet2.xml'], 'only the sheet with a formula that uses the edited cell changes too');
      assert.equal(await editor(page).evaluate(element => element.snapshot().dirty), true);
      const pending = page.waitForEvent('download');
      await part(page, 'download-button').click();
      assert.equal((await pending).suggestedFilename(), 'plan.xlsx');
      await part(page, 'open-button').click();
      await until(page, () => part(page, 'keep-button').evaluate(button => button.getRootNode().activeElement === button).catch(() => false), 'question has focus');
      await assertNoAxeViolations(page, id);
      await page.keyboard.press('Escape');
      await focusedCell(page, cell(page, 'B3'), 'B3 after the question');
      assert.equal(await part(page, 'confirm').count(), 0);
      assert.equal(await editor(page).evaluate(element => element.acknowledgeSaved(window.__receipt).ok && !element.snapshot().dirty), true);
      const reopened = await editor(page).evaluate(async (element, bytes) => (await element.open(new Uint8Array(bytes))).ok, saved);
      assert.equal(reopened, true);
      assert.equal(await value(page, 'B3'), 12);
    });
    await check('a refused file keeps the workbook and shows why; macros and URLs are told', async () => {
      await mount(page);
      const codes = await editor(page).evaluate(async element => [
        (await element.open(new TextEncoder().encode('not a workbook'))).code,
        (await element.open(window.__xlsxTest.fixture('editor'), { unknown: 1 })).code,
        (await element.openUrl('ftp://example.test/a.xlsx')).code,
      ]);
      assert.deepEqual(codes, ['invalid-document', 'invalid-option', 'invalid-option']);
      assert.equal(await part(page, 'error').count(), 1);
      await assertNoAxeViolations(page, id);
      assert.equal(await value(page, 'B3'), 1.005);
      const opened = await editor(page).evaluate(async element => {
        const url = URL.createObjectURL(new Blob([window.__xlsxTest.fixture('macros')]));
        try { return await element.openUrl(url, { name: 'macros.xlsm' }); } finally { URL.revokeObjectURL(url); }
      });
      assert.equal(opened.ok, true, opened.code);
      assert.deepEqual((await log(page, 'lr-before-open')).at(-1).hasMacros, true);
      await until(page, () => textOf(page, 'status').then(all => all.includes('Macros are kept and never run.')), 'macro note');
      await page.evaluate(() => { window.__veto = 'lr-before-open'; });
      assert.equal(await editor(page).evaluate(async element => (await element.open(window.__xlsxTest.fixture('editor'))).code), 'aborted');
      assert.equal(await editor(page).evaluate(element => element.snapshot().kind), 'xlsm');
    });
    await check('a source, limit, save or download that fails has a code and shows it', async () => {
      await mount(page, { attributes: { 'file-actions': 'open download' } });
      const codes = await editor(page).evaluate(async element => {
        const bytes = () => window.__xlsxTest.fixture('editor'), code = async run => (await run).code;
        const seen = {
          unreadable: await code(element.open({ get size() { throw new Error('gone'); } })),
          interrupted: await code(element.open({ size: 4, name: 'a.xlsx', arrayBuffer: () => Promise.reject(new Error('gone')) })),
          canceled: await code(element.save({ signal: AbortSignal.abort() })),
        };
        element.maxRows = -1;
        seen.limit = await code(element.open(bytes()));
        seen.kept = element.snapshot().status;
        element.maxRows = undefined;
        return seen;
      });
      assert.deepEqual(codes, { unreadable: 'invalid-option', interrupted: 'open-failed', canceled: 'aborted', limit: 'invalid-option', kept: 'ready' });
      await page.evaluate(() => { window.__create = URL.createObjectURL; URL.createObjectURL = () => { throw new Error('refused'); }; });
      try {
        await part(page, 'download-button').click();
        await until(page, async () => (await log(page, 'lr-error')).at(-1)?.code, 'download error', 'save-failed');
      } finally { await page.evaluate(() => { URL.createObjectURL = window.__create; }); }
      const after = await editor(page).evaluate(async element => {
        element.maxRows = 1;
        const { code } = await element.open(window.__xlsxTest.fixture('editor'));
        await element.updateComplete;
        return { code, status: element.snapshot().status, cells: element.sheets().ok };
      });
      assert.deepEqual(after, { code: 'resource-limit', status: 'ready', cells: true });
      assert.match(await textOf(page, 'error'), /rows per sheet: 1\./u);
    });
    await check('ten mounts, edits, saves and removals leave no workbook behind', async () => {
      for (let turn = 0; turn < 10; turn++) {
        await mount(page);
        const state = await editor(page).evaluate(async (element, turn) => {
          element.setCells([{ sheet: 0, row: 0, column: 0, value: turn }]);
          const result = await element.save();
          element.remove();
          const removed = [element.snapshot(), element.sheets().code];
          document.querySelector('#fixture').append(element);
          await element.updateComplete;
          return [result.ok, ...removed, element.shadowRoot.querySelector('[part="state"]').textContent.trim()];
        }, turn);
        assert.deepEqual(state, [true, null, 'not-ready', 'The workbook was closed. Open it again to continue.']);
      }
    });
  },

  async replacing(page, check) {
    await check('unsaved changes and their history survive a workbook that is refused, canceled or overtaken', async () => {
      await mount(page);
      const seen = await editor(page).evaluate(async element => {
        const bytes = window.__xlsxTest.fixture('editor'), cell = { sheet: 0, startRow: 2, startColumn: 1, endRow: 2, endColumn: 1 };
        const state = () => [element.snapshot().status, element.snapshot().dirty, element.readCells(cell).value?.cells[0].value, element.can('undo').enabled];
        const set = value => element.setCells([{ sheet: 0, row: 2, column: 1, value }]).ok;
        const canceling = new AbortController(), result = {};
        set(9);
        element.maxRows = 1;
        result.refused = [(await element.open(bytes)).code, ...state()];
        element.maxRows = undefined;
        element.addEventListener('lr-before-open', () => { queueMicrotask(() => { canceling.abort(); }); }, { once: true });
        result.canceled = [(await element.open(bytes, { signal: canceling.signal })).code, ...state()];
        element.addEventListener('lr-before-open', () => { queueMicrotask(() => { set(10); }); }, { once: true });
        result.changed = [(await element.open(bytes)).code, ...state()];
        result.undone = [element.undo().ok, ...state()];
        element.addEventListener('lr-before-open', () => { queueMicrotask(() => { element.readonly = true; }); }, { once: true });
        result.opened = [(await element.open(bytes)).ok, ...state(), element.snapshot().readOnly];
        return result;
      });
      assert.deepEqual(seen, {
        refused: ['resource-limit', 'ready', true, 9, true], canceled: ['aborted', 'ready', true, 9, true], changed: ['stale-revision', 'ready', true, 10, true],
        undone: [true, 'ready', true, 9, true], opened: [true, 'ready', false, 1.005, false, true],
      });
      assert.equal(await editor(page).evaluate(async element => { await element.updateComplete; return element.shadowRoot.querySelector('[part="error"]'); }), null, 'the reason of an earlier refusal is gone');
    });
    await check('an edit that was accepted, or a request that was aborted, never costs the workbook that is open', async () => {
      await mount(page);
      const seen = await editor(page).evaluate(async element => {
        const bytes = window.__xlsxTest.fixture('editor'), cell = { sheet: 0, startRow: 2, startColumn: 1, endRow: 2, endColumn: 1 };
        const state = () => [element.snapshot()?.status, element.snapshot()?.dirty, element.readCells(cell).value?.cells[0].value, element.can('undo').enabled];
        const set = value => element.setCells([{ sheet: 0, row: 2, column: 1, value }]).ok;
        const result = {};
        const run = async (name, type, act, next = () => {}) => {
          const abort = new AbortController();
          const listener = event => {
            if (type === 'lr-change' && event.detail.snapshot) return;
            element.removeEventListener(type, listener);
            act(abort);
          };
          element.addEventListener(type, listener);
          const pending = element.open(bytes, { signal: abort.signal });
          next(abort);
          const outcome = await pending;
          element.removeEventListener(type, listener);
          result[name] = [outcome.code ?? 'ok', ...state()];
        };
        set(9);
        await run('editInEvent', 'lr-before-open', () => { set(10); });
        await run('undoInEvent', 'lr-before-open', () => { element.undo(); });
        element.redo();
        await run('abortInEvent', 'lr-before-open', abort => { abort.abort(); });
        await run('abortAfterCall', 'lr-before-open', () => {}, abort => { abort.abort(); });
        await run('abortWhenCleared', 'lr-change', abort => { abort.abort(); });
        let nested;
        await run('damagedOpenWhenCleared', 'lr-change', () => { nested = element.open(new Uint8Array([1, 2, 3])); });
        result.nested = [(await nested).code === undefined, ...state()];
        const copy = await element.exportBytes();
        result.exported = copy.ok;
        await run('opened', 'none', () => {});
        set(11);
        let edited;
        await run('editWhenCleared', 'lr-change', () => { edited = set(11); });
        result.edited = edited;
        set(12);
        await run('closeWhenCleared', 'lr-change', () => { element.close(); });
        return result;
      });
      assert.deepEqual(seen, {
        editInEvent: ['stale-revision', 'ready', true, 10, true], undoInEvent: ['stale-revision', 'ready', true, 9, true],
        abortInEvent: ['aborted', 'ready', true, 10, true], abortAfterCall: ['aborted', 'ready', true, 10, true],
        abortWhenCleared: ['aborted', 'ready', true, 10, true], editWhenCleared: ['ok', 'ready', false, 1.005, false], edited: false,
        damagedOpenWhenCleared: ['aborted', 'ready', true, 10, true], nested: [false, 'ready', true, 10, true], exported: true,
        opened: ['ok', 'ready', false, 1.005, false], closeWhenCleared: ['aborted', undefined, undefined, undefined, false],
      });
      const draft = await editor(page).evaluate(async element => {
        const bytes = window.__xlsxTest.fixture('editor');
        await element.open(bytes);
        await element.updateComplete;
        element.selectRange({ sheet: 0, startRow: 2, startColumn: 1, endRow: 2, endColumn: 1 });
        await element.updateComplete;
        const field = element.shadowRoot.querySelector('[part="formula-input"]');
        element.addEventListener('lr-before-open', () => {
          field.value = '77';
          field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        }, { once: true });
        const result = await element.open(bytes);
        return [result.code, element.readCells({ sheet: 0, startRow: 2, startColumn: 1, endRow: 2, endColumn: 1 }).value.cells[0].value];
      });
      assert.deepEqual(draft, ['stale-revision', 77], 'text that is still in the formula field counts as an edit');
    });
    await check('whatever a listener calls during a replacement, each workbook is announced once and never after it is gone', async () => {
      await mount(page);
      const wrong = await editor(page).evaluate(async first => {
        const bytes = window.__xlsxTest.fixture('editor'), cell = { sheet: 0, startRow: 2, startColumn: 1, endRow: 2, endColumn: 1 }, found = [];
        const settle = async () => { for (let count = 0; count < 3; count++) await new Promise(resolve => { setTimeout(resolve); }); };
        const actions = {
          nothing: () => {}, snapshot: el => el.snapshot(), sheets: el => el.sheets(), readCells: el => el.readCells(cell),
          can: el => el.can('undo'), canCell: el => el.can({ sheet: 0, row: 2, column: 1 }),
          setCells: el => el.setCells([{ sheet: 0, row: 2, column: 1, value: 10 }]), undo: el => el.undo(), redo: el => el.redo(),
          exportBytes: el => { void el.exportBytes(); }, save: el => { void el.save(); },
          acknowledge: async el => { const saved = await el.save(); if (saved.ok) el.acknowledgeSaved(saved.value); },
          selectRange: el => el.selectRange(cell), focusEditor: el => el.focusEditor(),
          readonly: el => { el.readonly = true; }, readonlyCan: el => { el.readonly = true; el.can('undo'); },
          readonlyEdit: el => { el.readonly = true; el.setCells([{ sheet: 0, row: 2, column: 1, value: 10 }]); },
          locale: el => { el.locale = 'fr'; }, activeSheet: el => { el.activeSheet = 1; }, limits: el => { el.maxRows = 5000; el.maxColumns = 100; },
          fileActions: el => { el.fileActions = 'open download'; }, render: el => { el.requestUpdate(); void el.updateComplete; },
          twice: el => { void el.exportBytes(); el.readonly = true; el.can('undo'); el.undo(); el.focusEditor(); },
          abort: (_, abort) => { abort.abort(); }, close: el => el.close(), remove: el => el.remove(),
          move: el => { const { parentNode } = el; el.remove(); parentNode.append(el); },
          open: (el, _, more) => { more.push(el.open(bytes)); }, openTwice: (el, _, more) => { more.push(el.open(bytes), el.open(bytes)); }, damaged: (el, _, more) => { more.push(el.open(new Uint8Array([1, 2, 3]))); },
          openUrl: (el, _, more) => { more.push(el.openUrl('ftp://example.test/a.xlsx')); },
        };
        const ends = ['close', 'remove', 'move'], starts = ['open', 'openTwice', 'damaged', 'openUrl', 'abort'];
        for (const when of ['before', 'null', 'new', 'ready']) for (const [action, act] of Object.entries(actions)) {
          const el = document.createElement('lr-xlsx-editor');
          first.parentNode.append(el);
          await el.updateComplete;
          const start = (await el.open(bytes)).value, old = start.documentId, abort = new AbortController(), more = [], ready = [], changes = [];
          el.setCells([{ sheet: 0, row: 2, column: 1, value: 9 }]);
          let done = false;
          const listen = (type, name, matches = () => true) => {
            el.addEventListener(type, event => { if (when === name && !done && matches(event.detail)) { done = true; act(el, abort, more); } });
          };
          el.addEventListener('lr-change', ({ detail: { snapshot } }) => { changes.push(snapshot); });
          el.addEventListener('lr-ready', ({ detail: { revision } }) => { ready.push(revision.documentId); });
          listen('lr-before-open', 'before');
          listen('lr-change', 'null', ({ snapshot }) => snapshot === null);
          listen('lr-change', 'new', ({ snapshot }) => snapshot && snapshot.revision && snapshot.revision.documentId !== old);
          listen('lr-ready', 'ready');
          const result = await el.open(bytes, { signal: abort.signal }), others = await Promise.all(more);
          await settle();
          const problems = [], opened = [result, ...others].filter(({ ok }) => ok).length, snapshot = el.snapshot(), late = when === 'new' || when === 'ready';
          const expected = when === 'before' && ['setCells', 'undo'].includes(action) ? 'stale-revision'
            : ends.includes(action) || (!late && starts.includes(action)) ? 'aborted' : 'ok';
          if (!done) problems.push('no event');
          if (action !== 'abort' || !late) { if ((result.code ?? 'ok') !== expected) problems.push(`result ${result.code}`); }
          if (ready.includes(old)) problems.push('the old workbook is ready again');
          if (new Set(ready).size !== ready.length) problems.push('ready twice');
          if (action !== 'abort' && ready.length !== opened + (when === 'ready' && ends.includes(action) ? 1 : 0)) problems.push(`ready ${ready.length} of ${opened}`);
          if (changes.length > 0 && changes.at(-1) !== snapshot) problems.push('the last change is not the state');
          const gone = changes.indexOf(null);
          if (result.ok && gone >= 0 && changes.slice(gone).some(state => state?.revision?.documentId === old)) problems.push('the old workbook after it was gone');
          if (!ends.includes(action) && !snapshot) problems.push('no workbook');
          if (!result.ok && opened === 0 && snapshot && snapshot.revision.documentId === old && !snapshot.dirty) problems.push('changes lost');
          if (snapshot && !(await el.exportBytes()).ok) problems.push('no export');
          // The same file again, after a reconnection without a change of data.
          el.remove();
          first.parentNode.append(el);
          await el.updateComplete;
          el.readonly = false;
          ready.length = 0;
          const again = await el.open(bytes);
          await settle();
          if (!again.ok || ready.join() !== again.value.documentId || el.readCells(cell).value?.cells[0].value !== 1.005) problems.push(`again ${again.code} ${ready.length}`);
          if (el.setCells([{ sheet: 0, row: 2, column: 1, value: 3 }], { expectedRevision: start }).ok) problems.push('an old revision was accepted');
          if (problems.length) found.push([when, action, ...problems]);
          el.remove();
        }
        return found;
      });
      assert.deepEqual(wrong, []);
      const first = await editor(page).evaluate(async other => {
        const bytes = window.__xlsxTest.fixture('editor'), told = {};
        const actions = {
          nothing: () => {}, lock: el => { el.readonly = true; el.can('undo'); }, lockTwice: el => { el.readonly = true; el.can('undo'); el.readonly = false; el.can('undo'); },
          edit: el => { el.setCells([{ sheet: 0, row: 2, column: 1, value: 10 }]); }, exportBytes: el => { void el.exportBytes(); }, focusEditor: el => { el.focusEditor(); },
        };
        for (const status of ['opening', 'ready', 'error']) for (const [action, act] of Object.entries(actions)) {
          const el = document.createElement('lr-xlsx-editor'), events = [];
          if (status === 'error') el.maxRows = 1;
          other.parentNode.append(el);
          await el.updateComplete;
          el.addEventListener('lr-ready', () => { events.push('ready'); });
          el.addEventListener('lr-error', ({ detail }) => { events.push(detail.code); });
          let done = false;
          el.addEventListener('lr-change', ({ detail }) => { if (!done && detail.snapshot?.status === status) { done = true; act(el); } });
          const result = await el.open(bytes);
          await el.updateComplete;
          told[`${status} ${action}`] = [done, result.code ?? 'ok', events.join(), el.shadowRoot.querySelector('[part="error"]') !== null];
          el.remove();
        }
        return told;
      });
      for (const [name, told] of Object.entries(first)) {
        assert.deepEqual(told, name.startsWith('error') ? [true, 'resource-limit', 'resource-limit', true] : [true, 'ok', 'ready', false], name);
      }
    });
    await check('readonly applies to the next call and to a request that is being answered', async () => {
      await mount(page);
      const codes = await editor(page).evaluate(element => {
        const set = value => element.setCells([{ sheet: 0, row: 2, column: 1, value }]).code ?? 'ok', seen = [set(8)];
        element.readonly = true;
        seen.push(set(9), element.undo().code, element.redo().code, element.can('undo').reason);
        element.readonly = false;
        seen.push(set(10));
        element.addEventListener('lr-cell-edit-request', () => { element.readonly = true; }, { once: true });
        return seen;
      });
      assert.deepEqual(codes, ['ok', 'read-only', 'read-only', 'read-only', 'read-only', 'ok']);
      await select(page, 'B3');
      await paste(page, '11');
      await until(page, () => textOf(page, 'edit-error'), 'reason', 'This workbook is read-only.');
      assert.equal(await value(page, 'B3'), 10);
      assert.deepEqual(await log(page, 'lr-cell-edit'), []);
    });
  },

  async edges(page, check) {
    const pasteHtml = (page, html) => page.evaluate(html => {
      let target = document.activeElement;
      while (target?.shadowRoot?.activeElement) target = target.shadowRoot.activeElement;
      const data = new DataTransfer();
      data.setData('text/html', html);
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: data });
      if (!event.clipboardData?.getData('text/html')) Object.defineProperty(event, 'clipboardData', { value: data });
      target.dispatchEvent(event);
    }, html);
    await check('a paste at the last shown row or column writes every cell and shows them', async () => {
      for (const way of ['text', 'html', 'internal']) {
        await mount(page);
        if (way === 'internal') {
          await editor(page).evaluate(element => { element.setCells([{ sheet: 0, row: 19, column: 0, value: 'left' }, { sheet: 0, row: 19, column: 1, value: 'right' }]); });
          await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } }); });
          await select(page, 'A20');
          await page.keyboard.press('Shift+ArrowRight');
          await page.keyboard.press('ControlOrMeta+C');
        }
        await select(page, 'Z1');
        if (way === 'html') await pasteHtml(page, '<table><tr><td>left</td><td>right</td></tr></table>');
        else await paste(page, 'left\tright');
        await until(page, () => Promise.all(['Z1', 'AA1'].map(name => value(page, name))), way, ['left', 'right']);
        await select(page, 'AA1');
        assert.equal(await text(page, 'AA1'), 'right');
      }
      await select(page, 'D20');
      await paste(page, Array.from({ length: 100 }, (_, index) => String(index)).join('\n'));
      await until(page, () => value(page, 'D119'), 'last pasted row', 99);
      await select(page, 'D119');
      assert.equal(await text(page, 'D119'), '99');
    });
    await check('a paste past the last column a sheet can have is refused as a whole', async () => {
      await mount(page, { attributes: { 'max-columns': '26' } });
      await select(page, 'Z1');
      await paste(page, 'left\tright');
      await until(page, () => textOf(page, 'edit-error'), 'reason', 'This change is not possible here.');
      assert.equal(await value(page, 'Z1'), null);
    });
    await check('a selected cell is brought into view from just outside it, and a visible one does not scroll', async () => {
      await mount(page, { width: '910px' });
      const visible = name => cell(page, name).evaluate(node => {
        const body = node.getRootNode().querySelector('[part~="body"]'), box = node.getBoundingClientRect(), area = body.getBoundingClientRect();
        return box.top >= area.top - 1 && box.bottom <= area.top + body.clientHeight + 1;
      }).catch(() => false);
      const scrolled = () => part(page, 'grid').evaluate(grid => grid.shadowRoot.querySelector('[part~="body"]').scrollTop);
      const go = row => editor(page).evaluate((element, row) => element.selectRange({ sheet: 0, startRow: row, startColumn: 0, endRow: row, endColumn: 0 }).ok, row);
      await go(4);
      await paints(page);
      assert.equal(await scrolled(), 0);
      // Every row from the last visible one to well past the rendered ones, each from the top.
      for (let row = 10; row < 34; row++) {
        await go(row);
        await until(page, () => visible(`A${row + 1}`), `A${row + 1} is visible`);
        await go(0);
        await until(page, scrolled, 'back at the top', 0);
      }
    });
    await check('a cell that the sheet offers can be selected before the grid has grown to it', async () => {
      await mount(page);
      const codes = await editor(page).evaluate(async element => {
        const pick = column => element.selectRange({ sheet: 0, startRow: 0, startColumn: column, endRow: 0, endColumn: column }).code ?? 'ok', before = pick(26);
        element.setCells([{ sheet: 0, row: 0, column: 22, value: 1 }]);
        await element.updateComplete;
        return [before, pick(26)];
      });
      assert.deepEqual(codes, ['invalid-option', 'ok']);
      await cell(page, 'AA1').waitFor();
      await until(page, () => textOf(page, 'cell-address'), 'address', 'AA1');
    });
  },

  async scrolling(page, check) {
    await check('only cells near the visible area are rendered and read while a large sheet scrolls', async () => {
      await mount(page, { fixture: 'large' });
      const rendered = () => page.locator(`#${id} [role="gridcell"]`).count();
      assert.ok(await rendered() < 1500, `${await rendered()} cells rendered`);
      const heights = await editor(page).evaluate(async element => {
        const body = () => Math.round(element.shadowRoot.querySelector('[part="grid"]').shadowRoot.querySelector('[part~="body"]').getBoundingClientRect().height), before = body();
        element.style.setProperty('--lr-xlsx-editor-grid-max-block-size', '15rem');
        const lower = body();
        element.style.removeProperty('--lr-xlsx-editor-grid-max-block-size');
        return [before, lower];
      });
      assert.deepEqual(heights, [480, 240], 'the height of the cells can be set');
      const [upper, lower] = await Promise.all([10, 11].map(row => page.locator(`#${id} [role="row"][aria-rowindex="${row}"]`).boundingBox()));
      assert.ok(upper.y + upper.height <= lower.y + 0.5, 'a row does not cover the line of the one before');
      await editor(page).evaluate(element => { window.__changes = window.__log.length; element.selectRange({ sheet: 0, startRow: 2500, startColumn: 50, endRow: 2500, endColumn: 50 }); });
      const far = cell(page, 'AY2501', { plain: true });
      await far.waitFor();
      assert.equal((await far.innerText()).trim(), '250050');
      assert.ok(await rendered() < 1500, `${await rendered()} cells rendered after scrolling`);
      const box = await part(page, 'grid').boundingBox(), inner = await far.boundingBox();
      assert.ok(inner.x >= box.x && inner.x + inner.width <= box.x + box.width + 1 && inner.y >= box.y && inner.y + inner.height <= box.y + box.height + 1, 'the cell is inside the visible area');
    });
  },

  async scaledScrolling(page, check) {
    for (const dir of ['ltr', 'rtl']) for (const scale of [1, 0.5, 1.5]) {
      await check(`active cells stay visible at scale ${scale} in ${dir}`, async () => {
        await mount(page, { dir, scale, width: '600px' });
        const grid = part(page, 'grid');
        const go = row => editor(page).evaluate((element, row) => element.selectRange({ sheet: 0, startRow: row, endRow: row, startColumn: 0, endColumn: 0 }).ok, row);
        assert.equal(await go(4), true);
        await paints(page);
        const { row, visible, scrollTop } = await grid.evaluate((element, scale) => {
          const body = element.shadowRoot.querySelector('[part~="body"]');
          const bottom = body.getBoundingClientRect().top + (body.clientTop + body.clientHeight) * scale;
          const cells = [...body.querySelectorAll('[role="gridcell"][aria-colindex="2"]')];
          const rowOf = cell => cell ? element.data[Number(cell.dataset.rowPosition)].row : null;
          return {
            row: rowOf(cells.find(node => node.getBoundingClientRect().bottom > bottom + 2)),
            visible: rowOf(cells.findLast(node => node.getBoundingClientRect().bottom <= bottom)),
            scrollTop: body.scrollTop,
          };
        }, scale);
        assert.equal(scrollTop, 0, 'choosing a visible cell keeps the scroll position');
        assert.notEqual(visible, null, 'the grid has a last fully visible cell');
        assert.equal(await go(visible), true);
        await paints(page);
        assert.equal(await grid.evaluate(element => element.shadowRoot.querySelector('[part~="body"]').scrollTop),
          0, 'choosing the last fully visible cell keeps the scroll position');
        assert.notEqual(row, null, 'the grid renders cells below the visible area');
        assert.equal(await go(row), true);
        const address = `A${row + 1}`;
        await until(page, () => cell(page, address).evaluate((node, scale) => {
          const body = node.getRootNode().querySelector('[part~="body"]');
          const top = body.getBoundingClientRect().top + body.clientTop * scale;
          const box = node.getBoundingClientRect();
          return box.top >= top - 2 && box.bottom <= top + body.clientHeight * scale + 2;
        }, scale), `${address} is inside the scrollport`);
      });
    }
  },

  async layout(page, check) {
    await check('320 pixels: nothing overflows and frozen columns leave room to scroll', async () => {
      // The pointer still rests where this layout puts a tool, and its tooltip would fade in during the contrast check.
      await page.mouse.move(0, 0);
      await mount(page, { width: '320px' });
      const sizes = await editor(page).evaluate(element => ({ host: element.getBoundingClientRect().width, over: [...element.shadowRoot.querySelectorAll('[part~="toolbar"],[part~="formula-bar"],[part~="grid"],[part~="sheets"],[part~="status"]')].filter(node => node.getBoundingClientRect().width > element.getBoundingClientRect().width).map(node => node.getAttribute('part')) }));
      assert.deepEqual(sizes, { host: 320, over: [] });
      await select(page, 'E2');
      const room = await cell(page, 'E2').evaluate(node => {
        const root = node.getRootNode(), grid = root.host.getBoundingClientRect(), box = node.getBoundingClientRect(), middle = (box.top + box.bottom) / 2;
        return { inside: box.left >= grid.left && box.right <= grid.right + 1, uncovered: [box.left + 2, box.right - 2].map(x => node.contains(root.elementFromPoint(x, middle))) };
      });
      assert.deepEqual(room, { inside: true, uncovered: [true, true] }, 'a cell after the frozen columns scrolls into full view');
      await assertNoAxeViolations(page, id);
      await picture(page, 'xlsx-narrow');
    });
    await check('the active cell stays in the grid after an undo when the width, the locale or the sheet changes', async () => {
      const seen = {};
      for (const kind of ['nothing', 'narrow', 'locale', 'sheet']) {
        await mount(page);
        seen[kind] = await editor(page).evaluate(async (element, kind) => {
          const paint = async () => { for (let count = 0; count < 6; count++) await new Promise(resolve => { requestAnimationFrame(resolve); }); };
          const root = element.shadowRoot, grid = () => root.querySelector('[part="grid"]');
          const used = element.sheets().value[0].columnCount, last = Math.max(26, used + 5) - 1;
          const ok = [element.setCells([{ sheet: 0, row: 0, column: last, value: 1 }]).ok];
          await element.updateComplete;
          ok.push(element.selectRange({ sheet: 0, startRow: 0, endRow: 0, startColumn: last + 3, endColumn: last + 3 }).ok);
          await paint();
          ok.push(element.undo().ok);
          await paint();
          const address = root.querySelector('[part="cell-address"]').textContent.trim();
          if (kind === 'narrow') element.style.width = '320px';
          if (kind === 'locale') element.locale = 'fr';
          if (kind === 'sheet') { element.activeSheet = 1; await paint(); element.activeSheet = 0; }
          await paint();
          ok.push(element.focusEditor().ok);
          // The grid numbers its columns from the row headings on, without the hidden ones.
          const hidden = element.sheets().value[0].columns.reduce((sum, { start, end, hidden }) => sum + (hidden ? end - start + 1 : 0), 0);
          const focused = () => Number(grid().shadowRoot.activeElement?.closest('[role="gridcell"]')?.getAttribute('aria-colindex')) === last + 5 - hidden;
          for (let turn = 0; turn < 20 && !focused(); turn++) await paint();
          return { ok, same: root.querySelector('[part="cell-address"]').textContent.trim() === address, focused: focused() };
        }, kind);
      }
      const kept = { ok: [true, true, true, true], same: true, focused: true };
      assert.deepEqual(seen, { nothing: kept, narrow: kept, locale: kept, sheet: kept });
    });
    await check('right-to-left: columns run from the right, arrows follow the layout and undo is mirrored', async () => {
      await mount(page, { dir: 'rtl' });
      const [first, second] = await Promise.all([cell(page, 'B2').boundingBox(), cell(page, 'C2').boundingBox()]);
      assert.ok(second.x < first.x);
      await select(page, 'B2');
      await page.keyboard.press('ArrowLeft');
      await focusedCell(page, cell(page, 'C2'), 'C2');
      assert.match(await page.locator(`#${id} .directional`).first().evaluate(node => getComputedStyle(node).transform), /^matrix\(-1,/u);
      const order = await cell(page, 'E3').evaluate(node => {
        const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let found;
        while (walk.nextNode()) if (walk.currentNode.data.includes('-1')) found = walk.currentNode;
        const at = found.data.indexOf('-1'), left = offset => { const range = document.createRange(); range.setStart(found, at + offset); range.setEnd(found, at + offset + 1); return range.getBoundingClientRect().left; };
        return left(0) < left(1);
      });
      assert.equal(order, true, 'the minus sign stays before the number');
      assert.deepEqual(await Promise.all(['A2', 'B5'].map(name => cell(page, name).evaluate(node => getComputedStyle(node).textAlign))), ['right', 'left'], 'text at the start, a number at the end');
      await assertNoAxeViolations(page, id);
      await picture(page, 'xlsx-rtl');
    });
    await check('forced colors keep borders and focus visible; dark colors pass the contrast check', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mount(page);
      await select(page, 'B2');
      await picture(page, 'xlsx-default');
      await page.emulateMedia({ forcedColors: 'active' });
      try {
        await paints(page);
        const look = await cell(page, 'B2').evaluate(node => { const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(node); return [outlineStyle, Number.parseFloat(outlineWidth), boxShadow]; });
        if (await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) assert.ok(look[0] !== 'none' && look[1] > 0, `focus in forced colors: ${look}`);
      } finally { await page.emulateMedia({ forcedColors: 'none' }); }
      await page.evaluate(() => { document.documentElement.dataset.lrTheme = 'dark'; });
      await paints(page);
      await assertNoAxeViolations(page, id);
      await page.evaluate(() => { delete document.documentElement.dataset.lrTheme; });
    });
    await check('reduced motion leaves no running animation', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mount(page);
      await editor(page).evaluate(element => { element.shadowRoot.querySelector('lr-tab:nth-of-type(2)').click(); });
      await paints(page);
      assert.equal(await page.evaluate(() => document.getAnimations().filter(({ playState, effect }) => playState === 'running' && Number(effect?.getComputedTiming().duration) > 50).length), 0);
    });
    await check('names, translations and focus order', async () => {
      await mount(page, { attributes: { label: 'Budget' }, before: '<button id="before">before</button>' });
      const name = () => part(page, 'base').getAttribute('aria-label');
      assert.equal(await name(), 'Budget');
      await editor(page).evaluate(element => { element.setAttribute('aria-label', 'Host name'); element.requestUpdate(); return element.updateComplete; });
      assert.equal(await name(), 'Host name');
      await editor(page).evaluate(element => { element.strings = { xlsxEditorEmpty: 'Leer', xlsxEditorOpen: 'Öffnen' }; element.close(); return element.updateComplete; });
      assert.equal(await textOf(page, 'empty'), 'Leer');
      assert.equal(await part(page, 'open-button').getAttribute('aria-label'), 'Öffnen');
      await mount(page);
      await select(page, 'B2');
      await page.keyboard.press('Alt+F10');
      assert.equal(await editor(page).evaluate(element => element.shadowRoot.activeElement?.getAttribute('part')), 'tool open-button');
      // Browser coverage for date save on non-self-closing <xf>, whole-row formula, dimension growth, and refused setCells.
      const savedChecks = await editor(page).evaluate(async element => {
        const badEdit = element.setCells([{ sheet: 0, row: 0, column: 0, value: Number.NaN }]);
        const wholeRowEdit = element.setCells([{ sheet: 0, row: 0, column: 5, value: { formula: 'SUM(1:2)' } }]);
        const dateEdit = element.setCells([{ sheet: 2, row: 0, column: 1, value: { date: '2026-01-15' } }]);
        const savedDate = await element.save();
        await element.open(window.__xlsxTest.fixture('macros'), { name: 'macros.xlsm' });
        await element.updateComplete;
        const growEdit = element.setCells([{ sheet: 0, row: 14, column: 7, value: 99 }]);
        const savedGrow = await element.save();
        return { bad: badEdit.code, wholeRow: wholeRowEdit.ok, date: dateEdit.ok, savedDate: savedDate.ok, grow: growEdit.ok, savedGrow: savedGrow.ok };
      });
      assert.deepEqual(savedChecks, { bad: 'invalid-option', wholeRow: true, date: true, savedDate: true, grow: true, savedGrow: true });
      assert.deepEqual(await page.evaluate(() => window.__leaked), []);
      assert.deepEqual(await page.evaluate(() => window.__xlsxTest.violations), [], 'content security policy');
    });
  },
  ...contractSuites({ id, mount, editor, part, textOf, field, cell, select, until, value, log, heard, paste }),
};
for (const suite of only) assert.ok(Object.hasOwn(suites, suite), `Unknown XLSX_ONLY suite ${suite}`);

async function runBrowser(name, url) {
  const browser = await ({ chromium, firefox, webkit })[name].launch({ headless: true });
  const failures = [], errors = [];
  let passed = 0;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', bypassCSP: false });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    collectPageErrors(page, errors);
    // Before the page's own policy applies to it.
    await context.addInitScript({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
    const measured = process.env.DOCX_COVERAGE === '1' && name === 'chromium';
    if (measured) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__xlsxTest !== undefined);
    const check = async (label, work) => {
      try { await work(); passed++; console.log(`PASS ${name}: ${label}`); }
      catch (error) { failures.push(label); console.error(`FAIL ${name}: ${label}\n${error.stack ?? error}\nLast events: ${JSON.stringify(await page.evaluate(() => window.__log?.slice(-5)).catch(() => null))}`); await picture(page, `xlsx-failure-${failures.length}`); }
    };
    for (const [suite, run] of Object.entries(suites)) if (!only.length || only.includes(suite)) await run(page, check);
    if (measured) await addCoverage(root, 'xlsx', await page.coverage.stopJSCoverage());
  } finally { await browser.close(); }
  if (errors.length) { failures.push('page errors'); console.error(`FAIL ${name}: page errors\n${[...new Set(errors)].join('\n')}`); }
  console.log(`${name}: ${passed} passed, ${failures.length} failed`);
  return failures.length;
}

const { outputDirectory } = await prepareBrowserOutputPaths({ packageRoot: root, repositoryRoot: resolve(root, '../..') });
const output = join(outputDirectory, 'xlsx');
await rm(output, { recursive: true, force: true });
const page = '/test/xlsx-browser.html';
await buildFixture(output, { page, sourcemap: process.env.DOCX_COVERAGE === '1' });
let failed = 0;
await serveFixture(output, async url => { for (const name of names) failed += await runBrowser(name, url); }, page);
if (failed) process.exitCode = 1;
