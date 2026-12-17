import assert from 'node:assert/strict';
import { zipEntry } from '../test/zip.mjs';
import { openFileChooser, selectDocumentText } from './lib/harness.mjs';

export async function runEditorWorkflows(page, check, { createEditor, saveEditor }) {
  // Earlier suites have completed; keep native pointer coordinates bounded for this independent suite.
  await page.evaluate(() => document.querySelector('#fixture').replaceChildren());
  await check('leaving an unchanged size field and reselecting text retains the new formatting target', async () => {
    const id = 'workflow-selection';
    await createEditor(page, id);
    const editor = page.locator(`#${id}`);
    await editor.locator('.docx-pages').click();
    await page.keyboard.insertText('Selection lease');
    await editor.locator('[part="font-size"] input').click();
    assert.equal(await editor.evaluate(element => {
      const field = element.shadowRoot.activeElement;
      return field?.getAttribute('part') === 'font-size' && field.shadowRoot.activeElement?.getAttribute('part') === 'input';
    }), true, 'The native pointer action must focus the font-size input');
    await selectDocumentText(page, id);
    const before = await editor.evaluate(element => element.snapshot().revision.value);
    await editor.locator('[data-command="bold"]').click();
    const after = await editor.evaluate(element => element.snapshot());
    assert.ok(after.revision.value > before, 'Reselecting after an unchanged field must not retain a stale toolbar lease');
    assert.match(zipEntry(await saveEditor(page, id), 'word/document.xml'), /<w:b(?:\s|\/|>)/u);
  });
  await check('native file picking opens, rejects, and restores focus without retaining input files', async () => {
    const id = 'workflow-files';
    await page.evaluate(id => {
      const element = document.createElement('lr-docx-editor');
      element.id = id;
      document.querySelector('#fixture').append(element);
    }, id);
    const editor = page.locator(`#${id}`);
    const choose = async (kind, name) => {
      const bytes = await page.evaluate(kind => window.__docxTest.fixture(kind), kind);
      const pending = await openFileChooser(page, editor.locator('[part="file-input"]'), () => editor.locator('[part="open-button"]').click());
      await pending.setFiles({ name, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(bytes) });
    };
    await choose('accepted', 'picked.docx');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'ready', id);
    assert.equal(await editor.locator('[part="filename"]').textContent(), 'picked.docx');
    assert.equal(await editor.locator('[part="file-input"]').inputValue(), '');
    await choose('malformed', 'broken.docx');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'error', id);
    assert.equal(await editor.locator('p[part="error"]').isVisible(), true);
    assert.equal(await editor.locator('[part="open-button"]').getByRole('button').isDisabled(), false,
      'A refused file must leave Open available for recovery');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.shadowRoot.activeElement?.getAttribute('part') === 'open-button', id);
    assert.equal(await editor.evaluate(element => element.shadowRoot.activeElement?.getAttribute('part')), 'open-button');
    const failedRead = await editor.evaluate(element => element.open({ size: 1, name: 'unreadable.docx',
      arrayBuffer: () => Promise.reject(new Error('Test file read refusal')) }));
    assert.deepEqual(failedRead, { ok: false, code: 'open-failed' });
    await choose('accepted', 'recovered.docx');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'ready', id);
    assert.equal(await editor.locator('[part="filename"]').textContent(), 'recovered.docx');
    // A session whose open rejects settles as the same recoverable refusal and shows the error.
    const rejectedOpen = await editor.evaluate(async element => {
      const prototype = Object.getPrototypeOf(element.session);
      const open = Object.getOwnPropertyDescriptor(prototype, 'open');
      prototype.open = () => Promise.reject(new Error('Test session rejection'));
      try { return await element.open(await window.__docxTest.fixture('accepted')); }
      finally { Object.defineProperty(prototype, 'open', open); }
    });
    assert.deepEqual(rejectedOpen, { ok: false, code: 'open-failed' });
    assert.equal(await editor.locator('p[part="error"]').isVisible(), true);
  });
  await check('New and Open discard confirmation support keyboard cancellation and explicit replacement', async () => {
    const id = 'workflow-discard';
    await page.evaluate(id => {
      const element = document.createElement('lr-docx-editor');
      element.id = id;
      document.querySelector('#fixture').append(element);
    }, id);
    const editor = page.locator(`#${id}`);
    await editor.locator('[part="new-button"]').click();
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'ready', id);
    const untouched = await editor.evaluate(element => element.snapshot().revision.documentId);
    assert.equal(await editor.evaluate(element => element.snapshot().dirty), false, 'An untouched blank document is clean');
    await editor.locator('[part="new-button"]').click();
    await page.waitForFunction(({ id, untouched }) => document.querySelector(`#${id}`)?.snapshot()?.revision?.documentId !== untouched, { id, untouched });
    assert.equal(await editor.locator('[part="confirm"]').count(), 0, 'Replacing an untouched blank document never asks');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'ready', id);
    await editor.locator('.docx-pages').click();
    await page.keyboard.insertText('x');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.dirty === true, id);
    await page.keyboard.press('Backspace');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.revision?.value >= 2, id);
    const emptied = await editor.evaluate(element => element.snapshot().revision.documentId);
    await editor.locator('[part="new-button"]').click();
    await page.waitForFunction(({ id, emptied }) => document.querySelector(`#${id}`)?.snapshot()?.revision?.documentId !== emptied, { id, emptied });
    assert.equal(await editor.locator('[part="confirm"]').count(), 0, 'An emptied page has nothing to discard');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'ready', id);
    await editor.locator('.docx-pages').click();
    await page.keyboard.insertText('Draft');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.dirty === true, id);
    const original = await editor.evaluate(element => element.snapshot().revision.documentId);
    await editor.locator('[part="new-button"]').click();
    await editor.locator('[part="keep-button"]').press('Escape');
    assert.equal(await editor.locator('[part="confirm"]').count(), 0);
    assert.equal(await editor.evaluate(element => element.snapshot().revision.documentId), original);
    await editor.locator('[part="new-button"]').click();
    await editor.locator('[part="discard-button"]').click();
    await page.waitForFunction(({ id, original }) => {
      const state = document.querySelector(`#${id}`)?.snapshot();
      return state?.status === 'ready' && state.revision.documentId !== original;
    }, { id, original });
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.status === 'ready', id);
    await editor.locator('.docx-pages').click();
    await page.keyboard.insertText('Second draft');
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.snapshot()?.dirty === true, id);
    const blank = await editor.evaluate(element => element.snapshot().revision.documentId);
    await editor.locator('[part="open-button"]').click();
    assert.equal(await editor.locator('[part="confirm"]').isVisible(), true);
    const bytes = await page.evaluate(() => window.__docxTest.fixture('accepted'));
    const pending = await openFileChooser(page, editor.locator('[part="file-input"]'), () => editor.locator('[part="discard-button"]').click());
    await pending.setFiles({ name: 'replacement.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(bytes) });
    await page.waitForFunction(({ id, blank }) => {
      const state = document.querySelector(`#${id}`)?.snapshot();
      return state?.status === 'ready' && state.revision.documentId !== blank;
    }, { id, blank });
    assert.equal(await editor.locator('[part="filename"]').textContent(), 'replacement.docx');
    assert.equal(await editor.locator('[part="confirm"]').count(), 0);
  });
  await check('a superseded native file read cannot steal focus from the replacement document', async () => {
    const id = 'workflow-file-focus';
    await createEditor(page, id, 'accepted');
    const editor = page.locator(`#${id}`);
    const bytes = await page.evaluate(() => window.__docxTest.fixture('accepted'));
    await page.evaluate(bytes => {
      window.__fileBufferOriginal = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function () {
        if (this.name !== 'delayed.docx') return window.__fileBufferOriginal.call(this);
        return new Promise(resolve => {
          window.__releaseFileRead = () => resolve(Uint8Array.from(bytes).buffer);
        });
      };
    }, [...bytes]);
    try {
      const chooser = await openFileChooser(page, editor.locator('[part="file-input"]'), () => editor.locator('[part="open-button"]').click());
      await chooser.setFiles({ name: 'delayed.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(bytes) });
      await page.waitForFunction(() => typeof window.__releaseFileRead === 'function');
      const result = await editor.evaluate(async element => {
        const opened = await element.newDocument();
        const focused = element.focusEditor();
        const before = element.snapshot().revision;
        window.__releaseFileRead();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { opened, focused, before, after: element.snapshot().revision,
          focusRetained: element.querySelector('[slot="document"]').contains(document.activeElement) };
      });
      assert.equal(result.opened.ok, true);
      assert.equal(result.focused.ok, true);
      assert.deepEqual(result.after, result.before);
      assert.equal(result.focusRetained, true, 'Late File completion must not move focus back to Open');
    } finally {
      await page.evaluate(() => {
        File.prototype.arrayBuffer = window.__fileBufferOriginal;
        delete window.__fileBufferOriginal;
        delete window.__releaseFileRead;
      });
    }
  });
  await check('Escape closes link, find and style editors and returns document focus', async () => {
    const id = 'workflow-escape';
    await createEditor(page, id, 'basic-editing');
    const editor = page.locator(`#${id}`);
    await editor.locator('[part="link-trigger"]').click();
    await editor.locator('[part="link-href"] [part="input"]').press('Escape');
    await page.waitForFunction(id => !document.querySelector(`#${id}`)?.shadowRoot.querySelector('[part="link-popover"]').open, id);
    await editor.locator('[part="find-toggle"]').click();
    await editor.locator('[part="find-query"] [part="input"]').press('Escape');
    assert.equal(await editor.locator('[part="find"]').count(), 0);
    const select = editor.locator('[part="paragraph-style"]');
    await select.getByRole('combobox').click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !document.querySelector(`#${id}`)?.shadowRoot.querySelector('[part="paragraph-style"]').open, id);
    await page.waitForFunction(id => document.querySelector(`#${id}`)?.querySelector('[slot="document"]')?.contains(document.activeElement), id);
  });
  await check('find options update search and invalid size edits show localized refusal without changing content', async () => {
    const id = 'workflow-options';
    await createEditor(page, id, 'basic-editing');
    const editor = page.locator(`#${id}`);
    await editor.locator('[part="find-toggle"]').click();
    await editor.locator('[part="find-query"] [part="input"]').fill('Alpha');
    await editor.locator('[part="find-match-case"]').getByRole('checkbox').click();
    await editor.locator('[part="find-whole-word"]').getByRole('checkbox').click();
    await editor.locator('[part="find-query"] [part="input"]').press('Enter');
    assert.match((await editor.locator('[part="find-count"]').textContent()) ?? '', /1/u);
    const before = await editor.evaluate(element => element.snapshot().revision);
    await editor.locator('[part="font-size"] [part="input"]').fill('0');
    await editor.locator('[part="font-size"] [part="input"]').press('Tab');
    await editor.locator('[part="edit-error"]').waitFor({ state: 'visible' });
    assert.deepEqual(await editor.evaluate(element => element.snapshot().revision), before);
    assert.equal((await editor.locator('[part="edit-error"]').textContent()).includes('invalid-option'), false);
  });
  await check('superseded public searches refuse stale pane navigation and replacement', async () => {
    const id = 'workflow-stale-search';
    await createEditor(page, id, 'basic-editing');
    const editor = page.locator(`#${id}`);
    await editor.locator('[part="find-toggle"]').click();
    await editor.locator('[part="find-query"] [part="input"]').fill('Café 東京');
    await editor.locator('[part="find-submit"]').click();
    const before = await editor.evaluate(element => element.snapshot().revision);
    await editor.evaluate(element => element.find('Existing link'));
    await editor.locator('[part="find-next"]').click();
    await editor.locator('[part="edit-error"]').waitFor({ state: 'visible' });
    assert.equal(await editor.locator('[part="find-next"]').getByRole('button').isDisabled(), true);
    await editor.locator('[part="find-submit"]').click();
    await editor.locator('[part="find-next"]').click();
    await editor.locator('[part="find-replace"] [part="input"]').fill('Must not appear');
    await editor.evaluate(element => element.find('Existing link'));
    await editor.locator('[part="find-replace-button"]').click();
    await editor.locator('[part="edit-error"]').waitFor({ state: 'visible' });
    assert.deepEqual(await editor.evaluate(element => element.snapshot().revision), before);
    assert.equal(zipEntry(await saveEditor(page, id), 'word/document.xml').includes('Must not appear'), false);
  });
  await check('catalog failures and unsupported link ranges render localized edit feedback', async () => {
    const id = 'workflow-edit-refusals';
    await createEditor(page, id, 'basic-editing');
    const editor = page.locator(`#${id}`);
    await editor.evaluate(element => { element.strings = { docxEditorEditUnavailable: 'Editing unavailable marker' }; });
    for (const [method, part] of [['paragraphStyles', 'paragraph-style'], ['fontFamilies', 'font-family']]) {
      await editor.evaluate((element, method) => {
        element.__catalogOriginal = element[method];
        element.__catalogCalls = 0;
        element[method] = () => { element.__catalogCalls++; return { ok: false, code: 'engine-failed' }; };
      }, method);
      try {
        const field = editor.locator(`[part="${part}"]`);
        if (method === 'paragraphStyles') await field.getByRole('combobox').click();
        else await field.locator('[part="combobox-input"]').press('ArrowDown');
        await editor.locator('[part="edit-error"]').waitFor({ state: 'visible' });
        assert.equal(await editor.evaluate(element => element.__catalogCalls), 1);
        assert.equal(await editor.locator('[part="edit-error"]').textContent(), 'Editing unavailable marker');
        await page.keyboard.press('Escape');
      } finally {
        await editor.evaluate((element, method) => {
          element[method] = element.__catalogOriginal; delete element.__catalogOriginal; delete element.__catalogCalls;
        }, method);
      }
    }
    await selectDocumentText(page, id);
    const before = await editor.evaluate(element => element.snapshot().revision);
    await editor.locator('[part="link-trigger"]').click();
    await editor.locator('[part="link-href"] [part="input"]').fill('https://example.test/refused-range');
    await editor.locator('[part="link-apply"]').click();
    assert.equal(await editor.locator('[part="edit-error"]').textContent(), 'Editing unavailable marker');
    assert.deepEqual(await editor.evaluate(element => element.snapshot().revision), before);
    assert.equal(await editor.evaluate(element => element.shadowRoot.querySelector('[part="link-popover"]').open), true);
    await editor.locator('[part="link-href"] [part="input"]').press('Escape');
  });
}
