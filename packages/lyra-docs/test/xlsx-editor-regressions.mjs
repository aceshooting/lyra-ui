import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { chromium, firefox, webkit } from 'playwright';
import { buildFixture, serveFixture } from '../scripts/lib/browser-fixture.mjs';
import { prepareBrowserOutputPaths } from '../scripts/lib/browser-output.mjs';
import { addCoverage, collectPageErrors, paints } from '../scripts/lib/harness.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const names = (process.env.DOCX_BROWSERS ?? 'chromium,firefox,webkit').split(',').map(name => name.trim()).filter(Boolean);
assert.ok(names.length > 0, 'DOCX_BROWSERS names no browser');
const id = 'sheet';

const position = name => {
  const [, letters, digits] = /^([A-Z]+)(\d+)$/u.exec(name);
  return { row: Number(digits) - 1, column: [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 };
};
const editor = page => page.locator(`#${id}`);
const part = (page, name) => page.locator(`#${id} [part~="${name}"]`).first();
const field = page => part(page, 'formula-input').locator('textarea');
const textOf = async (page, name) => (await page.locator(`#${id} [part~="${name}"]`).allInnerTexts())[0]?.trim() ?? '';
const cell = (page, name, { plain = false } = {}) => {
  const { row, column } = position(name);
  return page.locator(`#${id} [role="row"][aria-rowindex="${row + 2 - (!plain && row > 3 ? 1 : 0)}"] [role="gridcell"][aria-colindex="${column + 2 - (!plain && column > 6 ? 1 : 0)}"]`);
};
async function until(page, read, label, expected = true, tries = 100) {
  let last;
  for (let attempt = 0; attempt < tries; attempt++) {
    last = await read();
    if (JSON.stringify(last) === JSON.stringify(expected)) return;
    await page.waitForTimeout(40);
  }
  assert.deepEqual(last, expected, label);
}
async function focusedCell(page, locator, label) {
  await until(page, () => locator.evaluate(element => element.getRootNode().activeElement === element || element.contains(element.getRootNode().activeElement)).catch(() => false), `focus on ${label}`);
}
const select = async (page, name, options) => {
  const { row, column } = position(name);
  await editor(page).evaluate((element, { row, column }) => {
    const result = element.selectRange({ sheet: element.activeSheet, startRow: row, startColumn: column, endRow: row, endColumn: column });
    if (!result.ok) throw new Error(result.code);
    element.focusEditor();
  }, { row, column });
  await focusedCell(page, cell(page, name, options), name);
};
const value = (page, name, sheet = 0) => editor(page).evaluate((element, { row, column, sheet }) => {
  const found = element.readCells({ sheet, startRow: row, startColumn: column, endRow: row, endColumn: column });
  return found.ok ? found.value.cells[0]?.value ?? null : found.code;
}, { ...position(name), sheet });
const clipboard = (page, type, content = '') => page.evaluate(({ type, content }) => {
  let target = document.activeElement;
  while (target?.shadowRoot?.activeElement) target = target.shadowRoot.activeElement;
  const data = new DataTransfer();
  if (type === 'paste') data.setData('text/plain', content);
  const event = new ClipboardEvent(type, { bubbles: true, cancelable: true, composed: true, clipboardData: data });
  if (type === 'paste' && event.clipboardData?.getData('text/plain') !== content) Object.defineProperty(event, 'clipboardData', { value: data });
  target.dispatchEvent(event);
  return { defaultPrevented: event.defaultPrevented, text: event.clipboardData?.getData('text/plain') ?? data.getData('text/plain') };
}, { type, content });

async function mount(page, { fixture = 'editor', attributes = {} } = {}) {
  await page.evaluate(async ({ id, fixture, attributes }) => {
    window.__off?.();
    const host = document.querySelector('#fixture'), element = document.createElement('lr-xlsx-editor');
    host.replaceChildren();
    element.id = id;
    for (const [name, val] of Object.entries(attributes)) element.setAttribute(name, val);
    const log = window.__log = [], spoken = window.__spoken = [];
    for (const type of ['lr-cell-edit-request', 'lr-before-open', 'lr-open-request', 'lr-cell-edit', 'lr-sheet-change', 'lr-selection-change', 'lr-ready', 'lr-change', 'lr-error', 'lr-save']) {
      element.addEventListener(type, event => {
        const { receipt, snapshot, ...detail } = event.detail;
        log.push({ type, detail: JSON.parse(JSON.stringify(detail)) });
        if (window.__veto === type) event.preventDefault();
      });
    }
    window.__veto = null;
    const observer = new MutationObserver(records => {
      for (const { addedNodes } of records) for (const node of addedNodes) {
        const region = node.parentElement?.closest('[data-lr-live-region]');
        if (region && node.textContent) spoken.push(`${region.getAttribute('data-lr-live-region')}: ${node.textContent}`);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.__off = () => observer.disconnect();
    host.append(element);
    await element.updateComplete;
    if (fixture) {
      const result = await element.open(window.__xlsxTest.fixture(fixture), { name: 'book.xlsx' });
      if (!result.ok) throw new Error(`open refused: ${result.code}`);
      await element.updateComplete;
    }
  }, { id, fixture, attributes });
  if (fixture) await page.locator(`#${id} [role="gridcell"]`).first().waitFor();
  await paints(page);
}

async function runSuite(page, check) {
  await check('uncapped pane xSplit does not hang the editor on open', async () => {
    await mount(page, { fixture: null });
    const baseBytes = await page.evaluate(() => [...window.__xlsxTest.fixture('editor')]);
    const parts = unzipSync(Uint8Array.from(baseBytes));
    const sheetXml = strFromU8(parts['xl/worksheets/sheet1.xml']).replace('xSplit="1"', 'xSplit="9007199254740991" ySplit="9007199254740991"');
    parts['xl/worksheets/sheet1.xml'] = strToU8(sheetXml);
    const hostile = [...zipSync(parts)];
    const result = await editor(page).evaluate(async (element, raw) => {
      const start = performance.now();
      const opened = await element.open(Uint8Array.from(raw));
      await element.updateComplete;
      const sheets = element.sheets();
      return { ok: opened.ok, elapsed: performance.now() - start, frozen: sheets.ok ? sheets.value[0].frozenColumns : -1 };
    }, hostile);
    assert.equal(result.ok, true);
    assert.ok(result.elapsed < 5000, `opening hostile xSplit took ${result.elapsed}ms`);
    assert.equal(result.frozen, 1000);
  });

  for (const action of ['paste', 'cut']) {
    await check(`${action} on a row number never edits the previous cell`, async () => {
      await mount(page);
      await select(page, 'A2');
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowDown');
      const heading = page.locator('#sheet [role="row"][aria-rowindex="4"] [role="gridcell"][aria-colindex="1"]');
      await focusedCell(page, heading, 'row number 3');
      await clipboard(page, action, 'New\tData');
      assert.equal(await value(page, 'A2'), 'Pears');
      assert.equal(await value(page, 'A3'), 'Plums');
      assert.equal(await editor(page).evaluate(element => element.can('undo').enabled), false);
    });
  }

  await check('paste on a column heading leaves the last active cell alone', async () => {
    await mount(page);
    await select(page, 'A1');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await focusedCell(page, page.locator('#sheet [role="columnheader"][aria-colindex="3"]'), 'column B heading');
    await clipboard(page, 'paste', 'Changed');
    assert.equal(await value(page, 'A1'), 'Item');
    assert.equal(await editor(page).evaluate(element => element.can('undo').enabled), false);
  });

  await check('paste after selecting a whole row edits that row in one undo step', async () => {
    await mount(page);
    await select(page, 'A2');
    await page.locator('#sheet [role="row"][aria-rowindex="4"] [role="gridcell"][aria-colindex="1"]').click();
    await until(page, () => cell(page, 'B3').getAttribute('aria-selected'), 'row 3 selected', 'true');
    await clipboard(page, 'paste', 'New\t42');
    assert.equal(await value(page, 'A2'), 'Pears');
    assert.equal(await value(page, 'A3'), 'New');
    assert.equal(await value(page, 'B3'), 42);
    await page.keyboard.press('ControlOrMeta+Z');
    assert.equal(await value(page, 'A3'), 'Plums');
    assert.equal(await value(page, 'B3'), 1.005);
  });

  await check('copy/paste preserves escaped text, formatted numbers, negative numbers and quotes', async () => {
    await mount(page);
    await select(page, 'D5');
    await clipboard(page, 'paste', "'=SUM(A1:A10)");
    await until(page, () => value(page, 'D5'), 'escaped formula pasted as plain text', '=SUM(A1:A10)');

    // Copy plain-text '=SUM(A1:A10)' and paste into B20: must remain plain text, never a live formula.
    const copiedFormulaText = await clipboard(page, 'copy');
    assert.equal(copiedFormulaText.text, "'=SUM(A1:A10)");
    await select(page, 'B20');
    await clipboard(page, 'paste', copiedFormulaText.text);
    await until(page, () => value(page, 'B20'), 'copied plain-text formula stays plain text', '=SUM(A1:A10)');

    // Copy formatted currency B5 (1,234.50 EUR = 1234.5) and paste into C20: numeric 1234.5, not formatted string.
    await select(page, 'B5');
    const copiedCurrency = await clipboard(page, 'copy');
    assert.equal(copiedCurrency.text, '1234.5');
    await select(page, 'C20');
    await clipboard(page, 'paste', copiedCurrency.text);
    await until(page, () => value(page, 'C20'), 'copied currency stays numeric', 1234.5);

    // Copy negative number E3 (-0.5 displayed -1) and paste into D20: numeric -0.5.
    await select(page, 'E3');
    const copiedNeg = await clipboard(page, 'copy');
    assert.equal(copiedNeg.text, '-0.5');
    await select(page, 'D20');
    await clipboard(page, 'paste', copiedNeg.text);
    await until(page, () => value(page, 'D20'), 'copied negative stays numeric', -0.5);

    // Copy text with quotes and leading apostrophe: lossless round-trip.
    await editor(page).evaluate(el => { el.setCells([{ sheet: 0, row: 19, column: 4, value: '"hello"' }, { sheet: 0, row: 19, column: 5, value: "'quoted" }]); });
    await select(page, 'E20');
    const copiedQuote = await clipboard(page, 'copy');
    await select(page, 'E21');
    await clipboard(page, 'paste', copiedQuote.text);
    await until(page, () => value(page, 'E21'), 'copied quotes preserved', '"hello"');

    await select(page, 'F20');
    const copiedApos = await clipboard(page, 'copy');
    await select(page, 'F21');
    await clipboard(page, 'paste', copiedApos.text);
    await until(page, () => value(page, 'F21'), 'copied leading apostrophe preserved', "'quoted");
  });

  await check('detached Uint8Array passed to editor.open() refuses cleanly without throwing', async () => {
    await mount(page);
    const result = await editor(page).evaluate(async element => {
      const buffer = new ArrayBuffer(16);
      const view = new Uint8Array(buffer);
      structuredClone(buffer, { transfer: [buffer] });
      return element.open(view);
    });
    assert.deepEqual(result, { ok: false, code: 'invalid-option' });
    assert.equal(await value(page, 'B3'), 1.005);
  });

  await check('openUrl honors max-bytes and invalid limits preserve the open workbook', async () => {
    await mount(page);
    await editor(page).evaluate(el => { el.setCells([{ sheet: 0, row: 2, column: 1, value: 99 }]); });
    const outcome = await editor(page).evaluate(async element => {
      const bytes = window.__xlsxTest.fixture('editor');
      let beforeOpenCount = 0;
      const countBefore = () => { beforeOpenCount++; };
      element.addEventListener('lr-before-open', countBefore);
      const url = URL.createObjectURL(new Blob([bytes]));
      try {
        element.maxBytes = 100;
        const urlTooLarge = await element.openUrl(url);
        const lyingFile = await element.open({ size: 4, name: 'lie.xlsx', arrayBuffer: async () => bytes.buffer.slice(0) });
        element.maxBytes = undefined;
        element.maxRows = -1;
        const badLimitUrl = await element.openUrl(url);
        element.maxRows = undefined;
        return {
          urlTooLarge: urlTooLarge.code,
          lyingFile: lyingFile.code,
          badLimitUrl: badLimitUrl.code,
          beforeOpenCount,
          status: element.snapshot()?.status,
          canUndo: element.can('undo').enabled,
        };
      } finally {
        element.removeEventListener('lr-before-open', countBefore);
        URL.revokeObjectURL(url);
      }
    });
    assert.deepEqual(outcome, {
      urlTooLarge: 'resource-limit',
      lyingFile: 'resource-limit',
      badLimitUrl: 'invalid-option',
      beforeOpenCount: 0,
      status: 'ready',
      canUndo: true,
    });
    assert.equal(await value(page, 'B3'), 99);
  });

  await check('reentrant listeners during replace, save, propose and requestOpen never corrupt state', async () => {
    await mount(page);
    const reentrant = await editor(page).evaluate(async element => {
      const bytes = window.__xlsxTest.fixture('editor');
      // 1) Disconnect during replace()'s disposeSession() lr-change
      let removed = false;
      const onDispose = event => {
        if (!removed && event.detail.snapshot === null) { removed = true; element.remove(); }
      };
      element.addEventListener('lr-change', onDispose);
      const replaceRes = await element.open(bytes);
      element.removeEventListener('lr-change', onDispose);
      const afterDisconnect = [replaceRes.code, element.snapshot(), element.sheets().code];

      // Remount and reopen
      document.querySelector('#fixture').append(element);
      await element.updateComplete;
      await element.open(bytes);
      await element.updateComplete;

      // 2) Close during save()'s lr-change: must return destroyed and emit no lr-save
      let saveEventCount = 0;
      const onSave = () => { saveEventCount++; };
      const onSaveFinish = event => {
        if (event.detail.snapshot && event.detail.snapshot.activity === null) element.close();
      };
      element.addEventListener('lr-save', onSave);
      element.addEventListener('lr-change', onSaveFinish);
      const saveRes = await element.save();
      element.removeEventListener('lr-save', onSave);
      element.removeEventListener('lr-change', onSaveFinish);

      // 3) Reopen and close during lr-change inside propose() (after session.setCells): must NOT emit lr-cell-edit
      await element.open(bytes);
      await element.updateComplete;
      let cellEditCount = 0, closedWhileDirty = 0;
      const onCellEdit = () => { cellEditCount++; };
      const onChangeClose = event => {
        if (event.detail.snapshot?.dirty) { closedWhileDirty++; element.close(); }
      };
      element.addEventListener('lr-cell-edit', onCellEdit);
      element.addEventListener('lr-change', onChangeClose);
      const formulaInput = element.shadowRoot.querySelector('[part="formula-input"]');
      formulaInput.value = '123';
      formulaInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      formulaInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
      element.removeEventListener('lr-cell-edit', onCellEdit);
      element.removeEventListener('lr-change', onChangeClose);

      // 4) Reopen, type into formula bar, click Open button; disconnect during settle() lr-cell-edit: must NOT show confirm banner
      await element.open(bytes);
      await element.updateComplete;
      const bar = element.shadowRoot.querySelector('[part="formula-input"]');
      bar.value = '456';
      bar.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      element.addEventListener('lr-cell-edit', () => { element.remove(); }, { once: true });
      element.shadowRoot.querySelector('[part~="open-button"]').click();
      const removedByEdit = !element.isConnected;
      await element.updateComplete;
      const confirmingAfterDisconnect = element.shadowRoot.querySelector('[part="confirm"]') !== null;
      return { afterDisconnect, saveCode: saveRes.code, saveEventCount, closedWhileDirty, cellEditCount, removedByEdit, confirmingAfterDisconnect, closedSnap: element.snapshot() };
    });
    assert.deepEqual(reentrant, {
      afterDisconnect: ['aborted', null, 'not-ready'],
      saveCode: 'destroyed',
      saveEventCount: 0,
      closedWhileDirty: 1,
      cellEditCount: 0,
      removedByEdit: true,
      confirmingAfterDisconnect: false,
      closedSnap: null,
    });
  });

  await check('focusin listeners are removed on sheet switch, close and disconnect', async () => {
    await mount(page);
    const counts = await editor(page).evaluate(async element => {
      const active = new Set();
      const origAdd = ShadowRoot.prototype.addEventListener;
      const origRemove = ShadowRoot.prototype.removeEventListener;
      ShadowRoot.prototype.addEventListener = function (type, listener, options) {
        if (type === 'focusin') active.add(this);
        return origAdd.call(this, type, listener, options);
      };
      ShadowRoot.prototype.removeEventListener = function (type, listener, options) {
        if (type === 'focusin') active.delete(this);
        return origRemove.call(this, type, listener, options);
      };
      try {
        // Trigger a fresh grid on sheet 1, then sheet 0, then close
        element.activeSheet = 1;
        await element.updateComplete;
        const onSheet1 = active.size;
        element.activeSheet = 0;
        await element.updateComplete;
        const onSheet0 = active.size;
        element.close();
        await element.updateComplete;
        const afterClose = active.size;
        return { onSheet1, onSheet0, afterClose };
      } finally {
        ShadowRoot.prototype.addEventListener = origAdd;
        ShadowRoot.prototype.removeEventListener = origRemove;
      }
    });
    assert.deepEqual(counts, { onSheet1: 1, onSheet0: 1, afterClose: 0 });
  });

  await check('formula bar preserves user draft on Enter when validation fails or edit is vetoed', async () => {
    await mount(page);
    await select(page, 'D5');
    await field(page).fill('=SUM(B2');
    await field(page).press('Enter');
    await paints(page);
    assert.equal(await field(page).inputValue(), '=SUM(B2', 'invalid formula draft stays editable on Enter');
    assert.equal(await value(page, 'D5'), 0.1);
    await field(page).press('Escape');
    await until(page, () => field(page).inputValue(), 'Escape restores original text', '0.1');

    await page.evaluate(() => { window.__veto = 'lr-cell-edit-request'; });
    await field(page).fill('99');
    await field(page).press('Enter');
    await paints(page);
    assert.equal(await field(page).inputValue(), '99', 'vetoed draft stays editable on Enter');
    assert.equal(await value(page, 'D5'), 0.1);
  });

  await check('focus never drops to document.body on Discard+Cancel, close() or last-step Undo/Redo', async () => {
    await mount(page, { attributes: { 'file-actions': 'open save' } });
    const focusedInside = () => editor(page).evaluate(el => document.activeElement === el && el.shadowRoot.activeElement !== null);
    const activePart = () => editor(page).evaluate(el => el.shadowRoot.activeElement?.getAttribute('part') ?? null);

    // 1) Make dirty -> Open -> Discard -> Cancel (without picking a file)
    await editor(page).evaluate(el => { el.setCells([{ sheet: 0, row: 2, column: 1, value: 42 }]); });
    await part(page, 'open-button').click();
    await until(page, () => part(page, 'keep-button').count(), 'confirm shown', 1);
    // Prevent native dialog from blocking while clicking discard-button
    await editor(page).evaluate(el => {
      const input = el.shadowRoot.querySelector('[part="file-input"]');
      input.click = () => { input.dispatchEvent(new Event('cancel')); };
    });
    await part(page, 'discard-button').focus();
    await part(page, 'discard-button').click();
    await paints(page);
    assert.equal(await focusedInside(), true, 'focus stays inside editor after Discard+Cancel');

    // 2) Last-step Undo moves focus to Redo; last-step Redo moves focus to Undo
    await part(page, 'undo-button').focus();
    await part(page, 'undo-button').click();
    await until(page, activePart, 'focus moves to redo-button on last undo', 'tool redo-button');
    await part(page, 'redo-button').click();
    await until(page, activePart, 'focus moves to undo-button on last redo', 'tool undo-button');

    // 3) close() while grid has focus keeps focus inside editor (not document.body)
    await select(page, 'B3');
    await editor(page).evaluate(async el => { el.close(); await el.updateComplete; });
    await paints(page);
    assert.equal(await focusedInside(), true, 'focus stays inside editor after close()');
  });

  await check('selectRange validates both corners before changing sheet; row-header and read-only clear report refusals', async () => {
    await mount(page);
    const rangeChecks = await editor(page).evaluate(async el => {
      el.activeSheet = 1;
      await el.updateComplete;
      const hiddenStart = el.selectRange({ sheet: 0, startRow: 3, startColumn: 0, endRow: 3, endColumn: 0 }).code;
      const sheetAfterStart = el.activeSheet;
      const hiddenEndRow = el.selectRange({ sheet: 0, startRow: 1, startColumn: 1, endRow: 3, endColumn: 2 }).code;
      const sheetAfterEndRow = el.activeSheet;
      const hiddenEndCol = el.selectRange({ sheet: 0, startRow: 1, startColumn: 1, endRow: 2, endColumn: 6 }).code;
      const sheetAfterEndCol = el.activeSheet;
      return { hiddenStart, sheetAfterStart, hiddenEndRow, sheetAfterEndRow, hiddenEndCol, sheetAfterEndCol };
    });
    assert.deepEqual(rangeChecks, {
      hiddenStart: 'invalid-option', sheetAfterStart: 1,
      hiddenEndRow: 'invalid-option', sheetAfterEndRow: 1,
      hiddenEndCol: 'invalid-option', sheetAfterEndCol: 1,
    });

    // Switch back to sheet 0, click row 9 header (aria-rowindex 9 because row 4 is hidden -> row 9 is index 8 + 2 - 1 = 9)
    await editor(page).evaluate(async el => { el.activeSheet = 0; await el.updateComplete; });
    await page.locator(`#${id} [role="row"][aria-rowindex="9"] [role="gridcell"][aria-colindex="1"]`).click();
    await paints(page);
    await page.keyboard.press('Delete');
    await until(page, () => textOf(page, 'edit-error'), 'row header Delete reports merged refusals', 'Cells not changed: 2. This cell is part of a merged area. Edit the first cell of the area.');
    await until(page, () => value(page, 'A9'), 'editable cell in row cleared', null);

    // Read-only Delete reports refusal instead of failing silently
    await editor(page).evaluate(async el => { el.readonly = true; await el.updateComplete; });
    await select(page, 'B3');
    await page.keyboard.press('Delete');
    await until(page, () => textOf(page, 'edit-error'), 'read-only Delete shows refusal', 'This workbook is read-only.');
  });

  await check('a save leaves a field that has focus alone', async () => {
    await mount(page);
    const save = () => editor(page).evaluate(async el => (await el.save()).ok), input = cell(page, 'B3').locator('input');
    await select(page, 'B3');
    await page.keyboard.press('1');
    await input.waitFor();
    await page.keyboard.press('2');
    assert.equal(await save(), true);
    assert.equal(await value(page, 'B3'), 1.005, 'the open text is not saved');
    await page.keyboard.press('3');
    await page.keyboard.press('4');
    assert.equal(await input.inputValue(), '1234');
    await page.keyboard.press('Enter');
    await until(page, () => value(page, 'B3'), 'the whole text is applied', 1234);

    await select(page, 'D5');
    await field(page).fill('=SUM(B2');
    assert.equal(await save(), true);
    await field(page).pressSequentially(':B3)');
    await field(page).press('Enter');
    await until(page, () => value(page, 'D5'), 'the formula is finished after the save', { formula: 'SUM(B2:B3)' });
  });

  await check('text entered while a save runs is applied when focus leaves the field', async () => {
    await mount(page);
    await select(page, 'D5');
    const result = await editor(page).evaluate(async el => {
      const bar = el.shadowRoot.querySelector('[part="formula-input"]');
      el.setCells([{ sheet: 0, row: 4, column: 3, value: 5 }]);
      await el.updateComplete;
      const saving = el.save(), { activity } = el.snapshot();
      bar.value = '77';
      bar.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      bar.dispatchEvent(new FocusEvent('blur'));
      const saved = await saving;
      return [activity, saved.ok, el.acknowledgeSaved(saved.value).code, el.snapshot().dirty];
    });
    assert.deepEqual(result, ['saving', true, 'stale-save', true]);
    assert.equal(await value(page, 'D5'), 77);
  });

  await check('setting active-sheet applies open text to the sheet it was typed in', async () => {
    const show = sheet => editor(page).evaluate(async (el, sheet) => { el.activeSheet = sheet; await el.updateComplete; return el.activeSheet; }, sheet);
    await mount(page);
    await select(page, 'B3');
    await field(page).fill('41');
    assert.equal(await show(1), 1);
    assert.deepEqual([await value(page, 'B3'), await value(page, 'B3', 1)], [41, null]);
    await show(0);
    await select(page, 'B3');
    await page.keyboard.press('F2');
    await cell(page, 'B3').locator('input').fill('42');
    await show(1);
    assert.equal(await value(page, 'B3'), 42);
    await show(0);
    await select(page, 'D5');
    await field(page).fill('=SUM(B2');
    assert.equal(await show(-1), 0);
    assert.equal(await field(page).inputValue(), '=SUM(B2', 'a number outside the range that means the same sheet keeps the open text');
  });

  await check('forced-colors error border cue and empty aria-label fallback', async () => {
    await mount(page, { attributes: { 'aria-label': '   ', label: 'Budget' } });
    assert.equal(await part(page, 'base').getAttribute('aria-label'), 'Budget');
    await editor(page).evaluate(async el => { el.setAttribute('aria-label', ''); el.label = '  '; await el.updateComplete; });
    assert.equal(await part(page, 'base').getAttribute('aria-label'), 'Spreadsheet editor');

    await select(page, 'B9');
    await page.keyboard.press('Delete');
    await until(page, () => part(page, 'edit-error').count(), 'edit-error visible', 1);
    await page.emulateMedia({ forcedColors: 'active' });
    try {
      await paints(page);
      const border = await part(page, 'edit-error').evaluate(node => {
        const cs = getComputedStyle(node);
        return { style: cs.borderTopStyle, width: Number.parseFloat(cs.borderTopWidth), startWidth: Number.parseFloat(cs.borderInlineStartWidth) };
      });
      assert.equal(await page.evaluate(() => matchMedia('(forced-colors: active)').matches), true);
      assert.ok(border.style !== 'none' && border.width > 0 && border.startWidth >= border.width, `forced-colors border cue: ${JSON.stringify(border)}`);
    } finally {
      await page.emulateMedia({ forcedColors: 'none' });
    }
  });

  await check('unhandled Ctrl+X never leaks editability and async cut resists races', async () => {
    await mount(page);
    // Rejecting clipboard write on Ctrl+X must not clear cells or leak editability onto merged cell B9.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('denied')) },
      });
    });
    await select(page, 'B9');
    await page.keyboard.press('ControlOrMeta+X');
    await paints(page);
    await page.keyboard.press('F2');
    await paints(page);
    assert.equal(await cell(page, 'B9').locator('input').count(), 0, 'merged cell B9 must never become editable after failed Ctrl+X');

    // Unrelated keydown during async clipboard write must NOT drop refusal reporting on cut.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => new Promise(resolve => { window.__resolveCut = resolve; }),
        },
      });
    });
    await select(page, 'A9');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('ControlOrMeta+X');
    // Unrelated keydown while clipboard write is still pending:
    await page.keyboard.press('Shift');
    await page.evaluate(() => { window.__resolveCut?.(); });
    await until(page, () => textOf(page, 'edit-error'), 'async cut still reports refused cells after unrelated keydown', 'Cells not changed: 2. This cell is part of a merged area. Edit the first cell of the area.');
    await until(page, () => value(page, 'A9'), 'A9 cleared after async cut resolves', null);
  });

  await check('an abort signal with hostile own methods cannot break open()', async () => {
    await mount(page);
    const outcome = await editor(page).evaluate(async el => {
      const { signal } = new AbortController();
      for (const name of ['addEventListener', 'removeEventListener']) Object.defineProperty(signal, name, { value() { throw new Error('hostile'); } });
      const result = await el.open(await window.__xlsxTest.fixture('editor'), { signal });
      await el.updateComplete;
      return { ok: result.ok, disabled: el.shadowRoot.querySelector('[part~="open-button"]')?.disabled ?? false };
    });
    assert.deepEqual(outcome, { ok: true, disabled: false });
  });

  await check('a listener that reattaches the element during removal keeps a working editor', async () => {
    await mount(page);
    const said = await editor(page).evaluate(async el => {
      const parent = el.parentNode;
      el.addEventListener('lr-change', event => { if (event.detail.snapshot === null) parent.append(el); }, { once: true });
      el.remove();
      if (!el.isConnected) return 'not reattached';
      await el.updateComplete;
      const result = await el.open(await window.__xlsxTest.fixture('editor'));
      return result.ok ? 'open' : result.code;
    });
    assert.equal(said, 'open');
    await select(page, 'B3');
    await page.keyboard.press('Delete');
    await page.keyboard.press('ControlOrMeta+Z');
    await until(page, () => page.evaluate(() => window.__spoken.includes('polite: Undo')), 'announcements still work');
  });

  await check('focus returns to a toolbar button that was disabled while it worked', async () => {
    await mount(page, { attributes: { 'file-actions': 'open save' } });
    const activePart = () => editor(page).evaluate(el => document.activeElement === el ? el.shadowRoot.activeElement?.getAttribute('part') ?? null : null);
    // The element's own focus(): the host itself is not focusable.
    const focusPart = name => part(page, name).evaluate(button => { button.focus(); });
    await focusPart('save-button');
    await page.keyboard.press('Enter');
    await until(page, () => editor(page).evaluate(el => el.snapshot()?.activity ?? null), 'saving ends', null);
    await paints(page);
    await until(page, activePart, 'focus stays on Save', 'tool save-button');

    // An application can take the button away while its save is running.
    await editor(page).evaluate(el => { el.addEventListener('lr-save', () => { el.fileActions = 'open'; }, { once: true }); });
    await page.keyboard.press('Enter');
    await until(page, () => part(page, 'save-button').count(), 'Save is gone', 0);
    await until(page, activePart, 'focus moves to a button that is left', 'tool open-button');

    await focusPart('open-button');
    await part(page, 'file-input').setInputFiles({ name: 'broken.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('no workbook') });
    await until(page, () => textOf(page, 'error').then(text => text !== ''), 'the broken file is reported');
    await until(page, activePart, 'focus stays on Open', 'tool open-button');

    await mount(page, { attributes: { 'file-actions': 'open save' } });
    await editor(page).evaluate(el => { el.setCells([{ sheet: 0, row: 2, column: 1, value: 42 }]); });
    await focusPart('undo-button');
    await page.keyboard.press('ControlOrMeta+Z');
    await until(page, activePart, 'the shortcut moves focus from Undo to Redo', 'tool redo-button');
  });

  await check('copy says what happened and falls back when the clipboard is refused', async () => {
    await mount(page);
    const heard = text => page.evaluate(expected => [...document.querySelectorAll('[aria-live]')].some(region => region.textContent.includes(expected)), text);
    const refuse = works => page.evaluate(result => {
      window.__field = null;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
      document.execCommand = () => { window.__field = document.activeElement?.value ?? null; return result; };
    }, works);
    try {
      await refuse(true);
      await select(page, 'B3');
      await page.keyboard.press('ControlOrMeta+C');
      await until(page, () => heard('Copied!'), 'the copy is announced');
      assert.equal(typeof await page.evaluate(() => window.__field), 'string', 'the text field was used');
      await focusedCell(page, cell(page, 'B3'), 'B3 after the fallback');
      const before = await value(page, 'B3');
      await refuse(false);
      await page.keyboard.press('ControlOrMeta+X');
      await until(page, () => heard('Copy failed'), 'the failure is announced');
      assert.deepEqual(await value(page, 'B3'), before, 'a cut that was not copied keeps the cell');
    } finally {
      await page.evaluate(() => { delete navigator.clipboard; delete document.execCommand; });
    }
  });
}

async function runBrowser(name, url) {
  const browser = await ({ chromium, firefox, webkit })[name].launch({ headless: true });
  const failures = [], errors = [];
  let passed = 0;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', bypassCSP: false });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    collectPageErrors(page, errors);
    const measured = process.env.DOCX_COVERAGE === '1' && name === 'chromium';
    if (measured) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__xlsxTest !== undefined);
    const check = async (label, work) => {
      try { await work(); passed++; console.log(`PASS ${name}: ${label}`); }
      catch (error) { failures.push(label); console.error(`FAIL ${name}: ${label}\n${error.stack ?? error}`); }
    };
    await runSuite(page, check);
    if (measured) await addCoverage(root, 'xlsx-regressions', await page.coverage.stopJSCoverage());
  } finally { await browser.close(); }
  if (errors.length) { failures.push('page errors'); console.error(`FAIL ${name}: page errors\n${[...new Set(errors)].join('\n')}`); }
  console.log(`${name}: ${passed} passed, ${failures.length} failed`);
  return failures.length;
}

const { outputDirectory } = await prepareBrowserOutputPaths({ packageRoot: root, repositoryRoot: resolve(root, '../..') });
const output = join(outputDirectory, 'xlsx-regressions');
await rm(output, { recursive: true, force: true });
const page = '/test/xlsx-browser.html';
await buildFixture(output, { page, sourcemap: process.env.DOCX_COVERAGE === '1' });
let failed = 0;
await serveFixture(output, async url => { for (const name of names) failed += await runBrowser(name, url); }, page);
if (failed) process.exitCode = 1;
