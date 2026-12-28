import assert from 'node:assert/strict';

/** What the workbook editor answers to calls, sources and keys that it cannot serve. Run by `xlsx-browser.mjs`. */
export function contractSuites({ id, mount, editor, part, textOf, field, cell, select, until, value, log, heard, paste }) {
  return {
    async contracts(page, check) {
      await check('without a workbook every command has an answer', async () => {
        await mount(page, { fixture: null });
        const answers = await editor(page).evaluate(async element => {
          const range = { sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 };
          const codes = [
            element.undo(), element.redo(), element.sheets(), element.readCells(range), element.setCells([]), element.selectRange(range),
            element.acknowledgeSaved({}), await element.save(), await element.exportBytes(),
          ].map(({ code }) => code);
          return [...new Set(codes), element.can('undo').reason, element.snapshot()];
        });
        assert.deepEqual(answers, ['not-ready', 'not-ready', null]);
        const focused = await editor(page).evaluate(element => [element.focusEditor().code, element.shadowRoot.activeElement?.getAttribute('part')]);
        assert.deepEqual(focused, ['not-ready', 'tool open-button'], 'focus goes to the first button that can be used');
        await editor(page).evaluate(element => { element.fileActions = null; return element.updateComplete; });
        assert.equal(await part(page, 'open-button').count(), 0);
      });

      await check('a source that is too large, malformed, canceled or out of place has a code and changes nothing', async () => {
        await mount(page);
        const codes = await editor(page).evaluate(async element => {
          const bytes = window.__xlsxTest.fixture('editor'), code = async run => (await run).code;
          const reads = (arrayBuffer, size = 4) => ({ size, name: 'a.xlsx', arrayBuffer });
          const seen = {
            url: await code(element.openUrl('book.xlsx', { unknown: 1 })),
            size: await code(element.open(reads(async () => bytes.buffer, -1))),
            reader: await code(element.open({ size: 4, name: 'a.xlsx' })),
            content: await code(element.open(reads(async () => 'text'))),
            canceled: await code(element.open(bytes, { signal: AbortSignal.abort() })),
          };
          element.maxBytes = 10;
          seen.largeBytes = await code(element.open(bytes));
          seen.largeFile = await code(element.open(reads(async () => bytes.buffer, 11)));
          element.maxBytes = undefined;
          const canceling = new AbortController();
          seen.canceledWhileReading = await code(element.open(reads(async () => { canceling.abort(); return bytes.buffer; }), { signal: canceling.signal }));
          let fail;
          const replaced = element.open(reads(() => new Promise((_, reject) => { fail = reject; })));
          await Promise.resolve();
          const next = element.open(reads(async () => 'text'));
          fail(new Error('gone'));
          seen.replaced = await code(replaced);
          seen.next = await code(next);
          seen.kept = element.snapshot().status;
          seen.detached = await code(document.createElement('lr-xlsx-editor').open(bytes));
          return seen;
        });
        assert.deepEqual(codes, {
          url: 'invalid-option', size: 'invalid-option', reader: 'invalid-option', content: 'open-failed', canceled: 'aborted', largeBytes: 'resource-limit',
          largeFile: 'resource-limit', canceledWhileReading: 'aborted', replaced: 'aborted', next: 'open-failed', kept: 'ready', detached: 'not-ready',
        });
        assert.equal(await value(page, 'B3'), 1.005);
      });

      await check('an application can close, cancel or repeat an opening at every step', async () => {
        await mount(page, { fixture: null });
        const codes = await editor(page).evaluate(async element => {
          const bytes = window.__xlsxTest.fixture('editor'), seen = {};
          for (const [name, type, act] of [
            ['before', 'lr-before-open', () => { element.close(); }],
            ['change', 'lr-change', () => { element.close(); }],
            ['ready', 'lr-ready', () => { element.close(); }],
          ]) {
            element.addEventListener(type, act, { once: true });
            seen[name] = [(await element.open(bytes)).code, element.snapshot()];
          }
          let nested;
          const canceling = new AbortController();
          const onChange = event => {
            if (event.detail.snapshot?.status !== 'opening') return;
            nested = element.open(bytes);
            canceling.abort();
          };
          element.addEventListener('lr-change', onChange);
          seen.canceled = [(await element.open(bytes, { signal: canceling.signal })).code, element.snapshot()];
          element.removeEventListener('lr-change', onChange);
          seen.nested = (await nested)?.code;
          seen.last = (await element.open(bytes)).ok;
          return seen;
        });
        assert.deepEqual(codes, { before: ['aborted', null], change: ['aborted', null], ready: ['aborted', null], canceled: ['aborted', null], nested: 'busy', last: true });
      });

      await check('a file whose buffer is transferred while the application is asked still opens', async () => {
        await mount(page, { fixture: null });
        const seen = await editor(page).evaluate(async element => {
          const { buffer } = window.__xlsxTest.fixture('editor').slice();
          element.addEventListener('lr-before-open', () => { structuredClone(buffer, { transfer: [buffer] }); }, { once: true });
          const result = await element.open({ size: buffer.byteLength, name: 'a.xlsx', arrayBuffer: async () => buffer });
          return [result.ok, buffer.byteLength, element.snapshot()?.status];
        });
        assert.deepEqual(seen, [true, 0, 'ready']);
      });

      await check('a downloaded workbook without a name is saved as an untitled one', async () => {
        await mount(page, { fixture: null, attributes: { 'file-actions': 'save download' } });
        const opened = await editor(page).evaluate(async element => {
          const url = URL.createObjectURL(new Blob([window.__xlsxTest.fixture('editor')]));
          try { return (await element.openUrl(url)).ok; } finally { URL.revokeObjectURL(url); }
        });
        assert.equal(opened, true);
        assert.equal(await textOf(page, 'filename'), 'Untitled workbook');
        const pending = page.waitForEvent('download');
        await part(page, 'download-button').click();
        // An engine may replace the space in a suggested name, so a plain link shows what it makes of it.
        const saved = (await pending).suggestedFilename();
        const plain = page.waitForEvent('download');
        await page.evaluate(() => {
          const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['x'])), download: 'Untitled workbook.xlsx' });
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        });
        assert.equal(saved, (await plain).suggestedFilename());
        assert.match(saved, /^Untitled[ _]workbook\.xlsx$/);
        await part(page, 'save-button').click();
        await until(page, async () => (await log(page, 'lr-save')).length, 'saved with the button', 1);
      });

      await check('a sheet or range that does not exist is clamped or refused', async () => {
        await mount(page);
        const seen = await editor(page).evaluate(async element => {
          const shown = [];
          for (const sheet of [99, Number.NaN, -1]) { element.activeSheet = sheet; await element.updateComplete; shown.push(element.activeSheet); }
          const range = (startRow, startColumn, endRow, endColumn, sheet = 0) => element.selectRange({ sheet, startRow, startColumn, endRow, endColumn }).code ?? 'ok';
          return { shown, ranges: [element.selectRange(null).code, range(5, 5, 4, 5), range(0, 0, 0, 0, 9), range(3, 0, 3, 0), range(0, 6, 0, 6), range(1, 1, 4, 3)] };
        });
        assert.deepEqual(seen, { shown: [2, 0, 0], ranges: ['invalid-option', 'invalid-option', 'invalid-option', 'invalid-option', 'invalid-option', 'ok'] });
        await until(page, () => page.locator(`#${id} [role="gridcell"][aria-selected="true"]`).count().then(count => count > 1), 'the range is selected in the grid');
      });

      await check('a refused formula or an unfinished text never blocks saving', async () => {
        await mount(page);
        await select(page, 'D5');
        await field(page).fill('=SUM(B2');
        await field(page).press('Enter');
        await heard(page, 'This formula is not complete.');
        assert.equal(await value(page, 'D5'), 0.1);
        await select(page, 'B3');
        await page.keyboard.press('F2');
        await cell(page, 'B3').locator('input').fill('=SUM(B2');
        assert.equal(await editor(page).evaluate(async element => (await element.save()).ok), true);
        assert.equal(await value(page, 'B3'), 1.005);
        assert.equal(await cell(page, 'B3').locator('input').inputValue(), '=SUM(B2', 'the open cell keeps its text');
        await page.keyboard.press('Escape');
      });

      await check('keys that cannot change a cell say why, or do nothing', async () => {
        await mount(page);
        await select(page, 'B3');
        await page.keyboard.press('ControlOrMeta+Z');
        await heard(page, 'There is nothing to undo.');
        await select(page, 'B9');
        await field(page).press('Alt+Enter');
        assert.equal(await field(page).inputValue(), '');
        await select(page, 'B9');
        // The editor leaves Space to the browser, whose animated scroll makes Firefox print a performance hint.
        await page.evaluate(() => { window.addEventListener('keydown', event => { event.preventDefault(); }, { once: true }); });
        await page.keyboard.press('Space');
        assert.equal(await part(page, 'edit-error').count(), 0);
        await page.locator(`#${id} [role="columnheader"]`).nth(2).dblclick();
        assert.equal(await page.locator(`#${id} [role="gridcell"] input`).count(), 0);
        await editor(page).evaluate(element => { element.withoutFormulaBar = true; return element.updateComplete; });
        await select(page, 'A5');
        await page.keyboard.press('Enter');
        await heard(page, 'This change is not possible here.');
        assert.equal(await value(page, 'A5'), 'two\nlines');
      });

      await check('a paste of more cells than one step may have is refused as a whole', async () => {
        await mount(page, { fixture: 'large' });
        await select(page, 'A1', { plain: true });
        const before = await value(page, 'A1');
        await paste(page, Array.from({ length: 1001 }, () => Array.from({ length: 10 }, () => '7').join('\t')).join('\n'));
        await until(page, async () => (await textOf(page, 'edit-error')) !== '', 'reason');
        assert.deepEqual(await value(page, 'A1'), before);
        assert.deepEqual(await log(page, 'lr-cell-edit'), []);
      });

      await check('column widths follow the root font size and fall back when it is zero', async () => {
        await mount(page);
        const width = () => cell(page, 'B2').evaluate(node => Math.round(node.getBoundingClientRect().width));
        const normal = await width();
        try {
          for (const [size, label, expected] of [['32px', 'twice the width', 2 * normal], ['0px', 'the same width', normal]]) {
            await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
            await editor(page).evaluate(async element => { const { bytes } = (await element.save()).value; await element.open(bytes); await element.updateComplete; });
            await until(page, width, label, expected);
          }
        } finally { await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); }
      });
    },
  };
}
