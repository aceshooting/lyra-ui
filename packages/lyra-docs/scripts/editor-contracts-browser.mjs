import assert from 'node:assert/strict';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { zipEntry } from '../test/zip.mjs';
import { paints } from './lib/harness.mjs';

/** Element contracts: deferred controls, session loss, steady toolbar, localization, landmarks, zoom and contained events. */
export async function runEditorContracts(page, check, { createEditor, saveEditor }) {
  const host = id => page.locator(`#${id}`);
  const remove = id => page.evaluate(id => document.getElementById(id)?.remove(), id);
  /** Clipboard markup with a document part inside, and `window.__pasteFragment()` in the page to paste it. */
  const fragmentHtml = async (target, source) => {
    await createEditor(target, source);
    await target.locator(`#${source} .docx-pages`).click();
    await target.keyboard.insertText('RichSample');
    await target.waitForFunction(id => document.getElementById(id).snapshot()?.dirty, source);
    const fragment = Buffer.from(await saveEditor(target, source)).toString('base64');
    await target.evaluate(id => {
      document.getElementById(id).remove();
      window.__pasteFragment = (element, html, then, plain = 'Fallback') => {
        const data = new DataTransfer();
        data.setData('text/plain', plain);
        if (html) data.setData('text/html', html);
        const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true });
        Object.defineProperty(event, 'clipboardData', { value: data });
        element.querySelector('.docx-pages').dispatchEvent(event);
        return then?.();
      };
    }, source);
    return `<div data-docx-fragment="${fragment}" data-docx-fragment-end="open"><p>Fallback</p></div>`;
  };

  await check('opening registers the deferred controls and charts load their painter', async () => {
    const id = 'contracts-chart';
    await createEditor(page, id, 'chart');
    await page.waitForFunction(() => ['lr-checkbox', 'lr-color-picker', 'lr-lite-chart', 'lr-swatch-picker', 'lr-textarea']
      .every(name => customElements.get(name)));
    await host(id).locator('[part="chart"] lr-lite-chart:defined').first().waitFor();
    await remove(id);
  });

  await check('bulk ancestor mutations keep the session, and a lost session is reported', async () => {
    const id = 'contracts-loss';
    await createEditor(page, id);
    await host(id).locator('.docx-pages').click();
    await page.keyboard.insertText('Unsaved');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.dirty, id);
    assert.equal(await page.evaluate(async id => {
      const parent = document.getElementById(id).parentNode;
      for (let index = 0; index < 1100; index++) parent.append(Object.assign(document.createElement('span'), { className: 'bulk' }));
      await new Promise(resolve => setTimeout(resolve, 50));
      for (const node of parent.querySelectorAll(':scope > .bulk')) node.remove();
      await new Promise(resolve => setTimeout(resolve, 50));
      return document.getElementById(id).snapshot().status;
    }, id), 'ready');
    const lost = await host(id).evaluate(async element => {
      const errors = [];
      element.addEventListener('lr-error', event => errors.push(event.detail.code));
      const mount = element.querySelector('[slot="document"]');
      mount.remove(); element.prepend(mount);
      await new Promise(resolve => setTimeout(resolve, 50));
      await element.updateComplete;
      return { errors, status: element.snapshot()?.status, state: element.shadowRoot.querySelector('[part="state"]').textContent,
        error: element.shadowRoot.querySelector('[part="error"]')?.textContent ?? null };
    });
    assert.deepEqual(lost, { errors: ['destroyed'], status: 'destroyed',
      state: 'The editor was disconnected. Open the document again to continue.',
      error: 'The editor was disconnected. Open the document again to continue.' });
    await host(id).locator('[part="new-button"]').click();
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.status === 'ready', id);
    assert.equal(await host(id).locator('[part="confirm"]').count(), 0);
    await remove(id);
  });

  await check('a look-alike abort signal is refused once, before it is observed, and leaves the editor usable', async () => {
    const id = 'contracts-bad-signal';
    await page.evaluate(id => {
      const element = document.createElement('lr-docx-editor');
      element.id = id;
      document.querySelector('#fixture').append(element);
    }, id);
    const outcome = await host(id).evaluate(async element => {
      const errors = [];
      element.addEventListener('lr-error', event => errors.push(event.detail.code));
      const signal = { aborted: false, addEventListener() { throw new Error('private signal diagnostics'); }, removeEventListener() {} };
      const refused = await element.newDocument({ signal });
      return { refused, status: element.snapshot()?.status ?? null, errors: [...errors] };
    });
    assert.deepEqual(outcome, { refused: { ok: false, code: 'invalid-option' }, status: null, errors: ['invalid-option'] });
    const reopened = await host(id).evaluate(element => element.newDocument());
    assert.equal(reopened.ok, true, JSON.stringify(reopened));
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.status === 'ready', id);
    await remove(id);
  });

  await check('typing keeps formatting controls enabled and the remembered toolbar stop', async () => {
    const id = 'contracts-typing';
    await createEditor(page, id);
    await host(id).locator('.docx-pages').click();
    await page.keyboard.press('Alt+F10');
    await page.keyboard.press('ArrowRight');
    assert.equal(await host(id).evaluate(element => element.shadowRoot.activeElement?.getAttribute('data-command')), 'italic');
    await page.keyboard.press('Escape');
    // An Escape that closed an open tooltip leaves focus in the toolbar; the next one returns it to the document.
    if (await host(id).evaluate(element => element.shadowRoot.activeElement !== null)) await page.keyboard.press('Escape');
    await host(id).evaluate(element => {
      window.__disabledFlips = 0;
      window.__flipObserver = new MutationObserver(records => { window.__disabledFlips += records.length; });
      for (const button of element.shadowRoot.querySelectorAll('[part="format-button"]:not([data-command="undo"])'))
        window.__flipObserver.observe(button, { attributes: true, attributeFilter: ['disabled'] });
    });
    await page.keyboard.type('steady');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.commands.bold.enabled, id);
    await paints(page);
    const result = await host(id).evaluate(element => {
      window.__flipObserver.disconnect();
      return { flips: window.__disabledFlips, italic: element.shadowRoot.querySelector('[data-command="italic"]').getAttribute('tabindex') };
    });
    assert.deepEqual(result, { flips: 0, italic: '0' });
    await remove(id);
  });

  await check('the locale property and later catalogs reach the editor strings', async () => {
    const label = id => host(id).evaluate(async element => {
      await element.updateComplete;
      return element.shadowRoot.querySelector('[part="new-button"]').getAttribute('aria-label');
    });
    await page.evaluate(() => {
      for (const [id, locale] of [['contracts-attribute', 'tlh'], ['contracts-property', null]]) {
        const element = document.createElement('lr-docx-editor');
        element.id = id;
        if (locale) element.setAttribute('locale', locale);
        document.querySelector('#fixture').append(element);
      }
    });
    assert.equal(await label('contracts-attribute'), 'New');
    await page.evaluate(() => window.__docxTest.registerLocale('tlh', { docxEditorNew: 'Late catalog new' }));
    await page.waitForFunction(() => document.getElementById('contracts-attribute').shadowRoot
      .querySelector('[part="new-button"]').getAttribute('aria-label') === 'Late catalog new');
    assert.equal(await host('contracts-property').evaluate(async element => {
      element.locale = 'tlh';
      await element.updateComplete;
      return element.shadowRoot.querySelector('[part="new-button"]').getAttribute('aria-label');
    }), 'Late catalog new');
    await remove('contracts-attribute');
    await remove('contracts-property');
  });

  await check('one named region, a distinct toolbar name and a described editing surface', async () => {
    const id = 'contracts-names';
    await createEditor(page, id);
    assert.deepEqual(await host(id).evaluate(element => {
      const root = element.shadowRoot, mount = element.querySelector('[slot="document"]'), documentPart = root.querySelector('[part="document"]');
      return { base: root.querySelector('[part="base"]').getAttribute('aria-label'),
        toolbar: root.querySelector('[part="toolbar"]').getAttribute('aria-label'),
        documentPart: ['role', 'tabindex', 'aria-label'].map(name => documentPart.getAttribute(name)), title: mount.getAttribute('title'),
        description: document.getElementById(mount.getAttribute('aria-describedby'))?.textContent ?? null };
    }), { base: 'Document editor', toolbar: 'Editing tools', documentPart: [null, null, null], title: null,
      description: 'Press Alt+F10 to reach the toolbar or Mod+K to search commands.' });
    await remove(id);
  });

  await check('an editor inside another shadow root names the placement problem', async () => {
    const result = await page.evaluate(async () => {
      const shell = document.createElement('div');
      document.querySelector('#fixture').append(shell);
      const element = document.createElement('lr-docx-editor');
      shell.attachShadow({ mode: 'open' }).append(element);
      const opened = await element.newDocument();
      await element.updateComplete;
      const text = element.shadowRoot.querySelector('[part="error"]')?.textContent ?? null;
      shell.remove();
      return { opened, text };
    });
    assert.deepEqual(result.opened, { ok: false, code: 'invalid-mount' });
    assert.match(result.text ?? '', /shadow root/u);
  });

  await check('the zoom select shows custom factors and the applied zoom', async () => {
    const id = 'contracts-zoom';
    await createEditor(page, id);
    assert.deepEqual(await host(id).evaluate(async element => {
      const select = element.shadowRoot.querySelector('[part="zoom"]'), shown = [];
      for (const zoom of [0.3, 10, 1]) {
        element.zoom = zoom;
        await element.updateComplete;
        shown.push(select.querySelector(`[value="${select.value}"]`) ? select.value : null);
      }
      return shown;
    }), ['0.3', '1', '1']);
    await remove(id);
  });

  await check('inner control events stay inside the editor', async () => {
    const id = 'contracts-events';
    await createEditor(page, id);
    await host(id).evaluate(element => {
      window.__escaped = [];
      window.__escapeListener = event => { if (event.composedPath()[0] !== element) window.__escaped.push(event.type); };
      for (const type of ['lr-input', 'lr-change', 'lr-change-request', 'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-clear', 'lr-filter', 'lr-invalid'])
        document.addEventListener(type, window.__escapeListener);
    });
    await host(id).locator('[part="find-toggle"]').click();
    await host(id).locator('[part="find-query"] input').fill('steady');
    await host(id).locator('[part="font-family"] input').focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.querySelector('[part="font-family"]').open, id);
    await page.keyboard.press('Escape');
    // Every toolbar picker raises the shared cancelable request name before it commits a pick.
    await host(id).evaluate(element => {
      for (const part of ['font-family', 'text-color-swatches', 'highlight-swatches'])
        element.shadowRoot.querySelector(`[part~="${part}"]`)?.dispatchEvent(new CustomEvent('lr-change-request', {
          bubbles: true, composed: true, cancelable: true, detail: {}
        }));
      for (const type of ['lr-clear', 'lr-filter', 'lr-invalid'])
        element.shadowRoot.querySelector('[part="font-family"]').dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
      // An icon the application slots in is its own content: its events still reach it.
      const icon = document.createElement('span');
      icon.slot = 'bold-icon';
      element.append(icon);
      icon.dispatchEvent(new CustomEvent('lr-clear', { bubbles: true, composed: true, detail: 'slotted' }));
      icon.remove();
    });
    await paints(page);
    assert.deepEqual(await page.evaluate(() => {
      for (const type of ['lr-input', 'lr-change', 'lr-change-request', 'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-clear', 'lr-filter', 'lr-invalid'])
        document.removeEventListener(type, window.__escapeListener);
      return window.__escaped;
    }), ['lr-clear'], 'only the slotted icon event leaves the editor');
    await remove(id);
  });

  // Synthetic events carry their own data; some engines ignore the constructor's and need the property.
  const transfer = (id, type, html, plain, point = null) => host(id).locator('.docx-pages').evaluate((node, { type, html, plain, point }) => {
    const data = new DataTransfer();
    data.setData('text/plain', plain);
    data.setData('text/html', html);
    const init = { bubbles: true, cancelable: true, composed: true, ...(point ? { clientX: point.x, clientY: point.y } : {}) };
    const event = type === 'paste' ? new ClipboardEvent(type, init) : new DragEvent(type, init);
    Object.defineProperty(event, type === 'paste' ? 'clipboardData' : 'dataTransfer', { value: data });
    (point ? document.elementFromPoint(point.x, point.y) : node).dispatchEvent(event);
  }, { type, html, plain, point });
  const waitForText = (id, text) => page.waitForFunction(({ id, text }) =>
    document.getElementById(id).querySelector('.docx-pages').textContent.includes(text), { id, text });
  const type = async (id, text) => {
    await host(id).locator('.docx-pages').click();
    await page.keyboard.insertText(text);
    await waitForText(id, text);
  };
  const svg = `<img src="data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><text>vector</text></svg>').toString('base64')}">`;

  await check('pasted web content loses SVG images and refused document fragments', async () => {
    const id = 'contracts-paste';
    await createEditor(page, id);
    await type(id, 'Typed ');
    // A complete document whose body the engine would insert, with a remote frame that admission refuses.
    const forged = Buffer.from(await page.evaluate(async () => [...await window.__docxTest.fixture('external')])).toString('base64');
    await transfer(id, 'paste', `<div data-docx-fragment="${forged}"><p>pasted ${svg}</p></div>`, 'pasted');
    await waitForText(id, 'pasted');
    await paints(page);
    const bytes = await saveEditor(page, id), xml = zipEntry(bytes, 'word/document.xml');
    assert.ok(xml.includes('pasted'), 'The pasted text was not saved');
    assert.equal(xml.includes('Hello'), false, 'The body of a refused fragment was inserted');
    assert.equal(/<w:drawing|<w:pict/u.test(xml), false, 'A pasted SVG image was inserted');
    assert.equal(/\.svg|image\/svg|frame\.html/u.test(Buffer.from(bytes).toString('latin1')), false, 'A refused part was stored');
    await remove(id);
  });

  await check('the notice about left-out content stays until the document changes again', async () => {
    const id = 'contracts-left-out';
    await createEditor(page, id);
    const notice = host(id).locator('[part="edit-error"]');
    for (const [index, change] of [
      () => transfer(id, 'paste', '<p>clean</p>', 'clean'),
      () => type(id, 'Typed'),
      () => page.keyboard.press('ControlOrMeta+z'),
    ].entries()) {
      await host(id).locator('.docx-pages').click();
      await transfer(id, 'paste', `<p>partial${index}</p>${svg}`, `partial${index}`);
      await notice.waitFor();
      await paints(page);
      assert.equal(await notice.count(), 1, `The notice did not stay (${index})`);
      await change();
      await notice.waitFor({ state: 'detached' });
    }
    await remove(id);
  });

  await check('a refused fragment written as escaped or unquoted text is not inserted either', async () => {
    const bytes = await page.evaluate(async () => [...await window.__docxTest.fixture('external')]);
    const forged = Buffer.from(bytes).toString('base64');
    const cases = [
      `<p>pasted data-docx-fragm&#101;nt=&quot;${forged}&quot;</p>${svg}`,
      `<p data-docx-fragment=${forged}>pasted</p>${svg}`,
    ];
    for (const [index, html] of cases.entries()) {
      const id = `contracts-escaped-${index}`;
      await createEditor(page, id);
      await type(id, 'Typed ');
      await transfer(id, 'paste', html, 'pasted');
      await waitForText(id, 'pasted');
      await paints(page);
      const xml = zipEntry(await saveEditor(page, id), 'word/document.xml');
      assert.equal(xml.includes('Hello'), false, `The body of a refused fragment was inserted (${index})`);
      await remove(id);
    }
  });

  await check('dropped web content lands at the drop point and keeps the selected text', async () => {
    const id = 'contracts-drop';
    await createEditor(page, id);
    await type(id, 'Alpha Bravo');
    await page.keyboard.press('Home');
    for (let index = 0; index < 5; index++) await page.keyboard.press('Shift+ArrowRight');
    await page.waitForFunction(() => document.getSelection()?.toString() === 'Alpha');
    const point = await host(id).locator('.docx-pages').evaluate(node => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const at = walker.currentNode.data.indexOf('Bravo');
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(walker.currentNode, at + 4); range.setEnd(walker.currentNode, at + 5);
        const box = range.getBoundingClientRect();
        return { x: box.right - 1, y: box.top + box.height / 2 };
      }
      return null;
    });
    assert.ok(point, 'The typed text is not on the page');
    await transfer(id, 'drop', `<b>Dropped</b>${svg}`, 'Dropped', point);
    await waitForText(id, 'Dropped');
    assert.match(await host(id).locator('.docx-pages').textContent(), /Alpha Bravo\s*Dropped/u);
    await remove(id);
  });

  await check('a save right after a paste or a drop holds the inserted text once', async () => {
    const source = 'contracts-fragment';
    await createEditor(page, source);
    await type(source, 'RichSample');
    const fragment = Buffer.from(await saveEditor(page, source)).toString('base64');
    await remove(source);
    const html = `<div data-docx-fragment="${fragment}" data-docx-fragment-end="open"><p>Fallback</p></div>`;
    for (const kind of ['paste', 'drop']) {
      const id = `contracts-save-${kind}`;
      await createEditor(page, id);
      await type(id, 'Anchor');
      await paints(page);
      const saved = await host(id).evaluate(async (element, { kind, html }) => {
        const pages = element.querySelector('.docx-pages'), data = new DataTransfer();
        data.setData('text/plain', 'Fallback');
        data.setData('text/html', html);
        const init = { bubbles: true, cancelable: true, composed: true };
        let target = pages;
        if (kind === 'drop') {
          const walker = document.createTreeWalker(pages, NodeFilter.SHOW_TEXT);
          while (walker.nextNode() && !walker.currentNode.data.includes('Anchor'));
          const range = document.createRange(), at = walker.currentNode.data.indexOf('Anchor');
          range.setStart(walker.currentNode, at + 5); range.setEnd(walker.currentNode, at + 6);
          const box = range.getBoundingClientRect();
          init.clientX = box.right - 1; init.clientY = box.top + box.height / 2;
          target = document.elementFromPoint(init.clientX, init.clientY);
        }
        const event = kind === 'paste' ? new ClipboardEvent(kind, init) : new DragEvent(kind, init);
        Object.defineProperty(event, kind === 'paste' ? 'clipboardData' : 'dataTransfer', { value: data });
        const accepted = !target.dispatchEvent(event);
        const result = await element.save();
        if (!result.ok) return { accepted, code: result.code };
        const opened = await element.open(result.value.bytes);
        const count = text => { const found = element.find(text); return found.ok ? found.value.matches.length : found.code; };
        return { accepted, opened: opened.ok, anchor: count('Anchor'), marker: count('RichSample') };
      }, { kind, html });
      assert.deepEqual(saved, { accepted: true, opened: true, anchor: 1, marker: 1 }, kind);
      await remove(id);
    }
  });

  await check('a batch whose code cannot be downloaded leaves the text, undo and export of the document', async () => {
    // A page of its own: the other pages may have loaded the code already.
    const offline = await page.context().newPage();
    try {
      let refused = 0;
      await offline.route(/eigenpal-batch/u, route => { refused++; return route.abort(); });
      await offline.goto(page.url());
      await offline.waitForFunction(() => window.__docxTest?.ready === true);
      await offline.evaluate(() => window.__docxTest.loadEditor());
      const id = 'contracts-offline-batch';
      await createEditor(offline, id);
      await offline.locator(`#${id} .docx-pages`).click();
      await offline.keyboard.insertText('Keep me');
      await offline.waitForFunction(id => document.getElementById(id).snapshot()?.commands.undo.enabled, id);
      const kept = await offline.locator(`#${id}`).evaluate(async element => {
        const before = element.snapshot();
        const result = await element.applyEdits([{ edit: { type: 'alignment', value: 'center' } }], { expectedRevision: before.revision });
        const after = element.snapshot(), count = () => element.find('Keep me').value?.matches.length, matches = count();
        const undone = [(await element.execute('undo')).ok, count()], redone = [(await element.execute('redo')).ok, count()];
        const bytes = await element.exportBytes(), opened = bytes.ok && await element.open(bytes.value);
        return { code: result.code, status: after.status, dirty: after.dirty, matches, undone, redone,
          sameRevision: after.revision.value === before.revision.value, reopened: [opened.ok, count()] };
      });
      assert.ok(refused > 0, 'The batch code was not requested');
      assert.deepEqual(kept, { code: 'unsupported', status: 'ready', dirty: true, matches: 1, undone: [true, 0], redone: [true, 1],
        sameRevision: true, reopened: [true, 1] });
      const pasted = await offline.locator(`#${id}`).evaluate(async (element, html) => {
        const code = await window.__pasteFragment(element, html, () => element.applyEdits(
          [{ edit: { type: 'alignment', value: 'center' } }], { expectedRevision: element.snapshot().revision }).then(result => result.code));
        const saved = await element.save(), opened = await element.open(saved.value.bytes);
        return { code, opened: opened.ok, markers: element.find('RichSample').value?.matches.length };
      }, await fragmentHtml(offline, 'contracts-offline-source'));
      assert.deepEqual(pasted, { code: 'unsupported', opened: true, markers: 1 }, 'a paste before the batch');
    } finally {
      await offline.close();
    }
  });

  await check('undo and redo after a rich paste follow the order of the edits, even while the paste waits', async () => {
    const id = 'contracts-paste-undo';
    const html = await fragmentHtml(page, 'contracts-paste-undo-source');
    const results = [];
    for (const keys of ['z', 'zy', 'zz']) {
      await createEditor(page, id);
      await type(id, 'Earlier');
      await page.waitForFunction(id => document.getElementById(id).snapshot()?.commands.undo.enabled, id);
      results.push(await host(id).evaluate(async (element, { html, keys }) => {
        const pages = element.querySelector('.docx-pages');
        const text = () => element.readFragment().value.blocks.map(block => block.text).join('');
        window.__pasteFragment(element, html);
        for (const key of keys) {
          pages.dispatchEvent(new KeyboardEvent('keydown', {
            key, code: 'Key' + key.toUpperCase(), ctrlKey: true, bubbles: true, cancelable: true, composed: true,
          }));
        }
        const saved = await element.save();
        if (!saved.ok) return saved.code;
        const redone = (await element.execute('redo')).ok ? text() : null;
        await element.open(saved.value.bytes);
        return [keys, text(), redone];
      }, { html, keys }));
      await remove(id);
    }
    assert.deepEqual(results, [
      ['z', 'Earlier', 'EarlierRichSample'],
      ['zy', 'EarlierRichSample', null],
      ['zz', '', 'Earlier'],
    ]);
  });

  await check('a pending paste leaves composing keys alone and a read-only document accepts no paste', async () => {
    const id = 'contracts-paste-composition';
    const html = await fragmentHtml(page, 'contracts-paste-composition-source');
    await createEditor(page, id);
    await type(id, 'Earlier');
    const result = await host(id).evaluate(async (element, html) => {
      const pages = element.querySelector('.docx-pages'), init = { bubbles: true, cancelable: true, composed: true };
      pages.dispatchEvent(new CompositionEvent('compositionstart', init));
      window.__pasteFragment(element, html);
      pages.dispatchEvent(new KeyboardEvent('keydown', { ...init, key: 'z', code: 'KeyZ', ctrlKey: true, isComposing: true }));
      pages.dispatchEvent(new CompositionEvent('compositionend', init));
      await Promise.resolve();
      const saved = await element.save();
      if (!saved.ok) return saved.code;
      element.readonly = true;
      if (!(await element.open(saved.value.bytes)).ok || !element.snapshot()?.readOnly) return 'not read-only';
      window.__pasteFragment(element, html);
      const exported = await element.exportBytes();
      if (!exported.ok) return exported.code;
      await element.open(exported.value);
      return element.readFragment().value.blocks.map(block => block.text).join('');
    }, html);
    assert.equal(result, 'EarlierRichSample');
    await remove(id);
  });

  await check('every accepted paste and drop reaches the saved document, whatever follows it at once', async () => {
    const html = await fragmentHtml(page, 'contracts-order-source');
    for (const [name, expected] of [
      ['twice', { markers: 2, text: 'AnchorRichSampleRichSample' }],
      ['three times', { markers: 3, text: 'AnchorRichSampleRichSampleRichSample' }],
      ['then ordinary content', { markers: 1, text: 'AnchorRichSampleOrdinary' }],
      ['after ordinary content', { markers: 1, text: 'AnchorOrdinaryRichSample' }],
      ['then plain text', { markers: 1, text: 'AnchorRichSamplePlain' }],
      ['then typing', { markers: 1, text: 'AnchorRichSampleTyped' }],
      ['then a batch', { markers: 1, text: 'AnchorRichSample' }],
      ['then a command', { markers: 1, text: 'AnchorRichSample' }],
      ['then another selection', { markers: 1, text: 'AnchorRichSample' }],
      ['then a microtask', { markers: 2, text: 'AnchorRichSampleRichSample' }],
      ['two exports', { markers: 2, text: 'AnchorRichSampleRichSample' }],
    ]) {
      const id = 'contracts-paste-order';
      await createEditor(page, id);
      await type(id, 'Anchor');
      await paints(page);
      const seen = await host(id).evaluate(async (element, { name, html }) => {
        const paste = (markup, plain = 'Fallback') => window.__pasteFragment(element, markup, undefined, plain);
        const results = [];
        if (name === 'after ordinary content') paste('<svg></svg><span>Ordinary</span>', 'Ordinary');
        paste(html);
        if (name === 'twice' || name === 'three times' || name === 'two exports') paste(html);
        if (name === 'three times') paste(html);
        if (name === 'then ordinary content') paste('<svg></svg><span>Ordinary</span>', 'Ordinary');
        if (name === 'then plain text') paste('', 'Plain');
        if (name === 'then typing') element.querySelector('.docx-pages').dispatchEvent(new InputEvent('beforeinput',
          { inputType: 'insertText', data: 'Typed', bubbles: true, cancelable: true, composed: true }));
        if (name === 'then a batch') results.push((await element.applyEdits([{ edit: { type: 'alignment', value: 'center' } }],
          { expectedRevision: element.snapshot().revision })).ok);
        if (name === 'then a command') results.push((await element.execute({ type: 'alignment', value: 'center' })).ok);
        if (name === 'then another selection') results.push(element.selectFragmentBlock(element.readFragment().value.blocks[0].id).ok);
        if (name === 'then a microtask') { await Promise.resolve(); paste(html); }
        const [saved, copy] = await Promise.all([element.save(), name === 'two exports' ? element.exportBytes() : null]);
        // Two exports at once: one of them may answer that the editor is busy, but neither may leave a paste out.
        const receipt = saved.ok ? saved.value.bytes : copy?.value;
        if (!receipt) return { code: saved.code };
        const opened = await element.open(receipt), fragment = element.readFragment();
        return { results, opened: opened.ok, markers: element.find('RichSample').value?.matches.length,
          text: fragment.value?.blocks.map(block => block.text).join('') };
      }, { name, html });
      assert.deepEqual(seen, { results: /batch|command|selection/u.test(name) ? [true] : [], opened: true, ...expected }, name);
      await remove(id);
    }
  });

  await check('a request that is aborted before the document is replaced keeps the document, its undo and export', async () => {
    const id = 'contracts-abort-replace';
    await createEditor(page, id);
    await type(id, 'Keep me');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.commands.undo.enabled, id);
    const seen = await host(id).evaluate(async element => {
      const bytes = (await element.exportBytes()).value, url = URL.createObjectURL(new Blob([bytes])), wrong = [];
      const before = element.snapshot().revision;
      const requests = {
        bytes: signal => element.open(bytes, { signal }),
        file: signal => element.open(new File([bytes], 'next.docx'), { signal }),
        url: signal => element.openUrl(url, { signal }),
        blank: signal => element.newDocument({ signal }),
      };
      for (const [kind, request] of Object.entries(requests)) for (const step of ['sync', 'microtask', 'after the call']) {
        // Nothing asked the application yet when the download itself is canceled.
        if (kind === 'url' && step === 'after the call') continue;
        const abort = new AbortController();
        const cancel = () => {
          if (step === 'sync') abort.abort();
          else if (step === 'microtask') queueMicrotask(() => abort.abort());
        };
        element.addEventListener('lr-before-open', cancel, { once: true });
        const pending = request(abort.signal);
        if (step === 'after the call') abort.abort();
        const result = await pending;
        element.removeEventListener('lr-before-open', cancel);
        const now = element.snapshot(), exported = await element.exportBytes();
        const state = [result.code, now?.status, now?.dirty, now?.commands.undo.enabled, now?.revision.value === before.value,
          element.find('Keep me').value?.matches.length, exported.ok];
        if (JSON.stringify(state) !== JSON.stringify(['aborted', 'ready', true, true, true, 1, true])) wrong.push([kind, step, ...state]);
      }
      // A listener that exports as soon as the new document is there still leaves one lr-ready, for that document.
      const ready = [], note = event => { ready.push(event.detail.revision.documentId); };
      const exportAtOnce = ({ detail: { snapshot } }) => {
        if (snapshot?.status !== 'ready' || snapshot.revision.documentId === before.documentId) return;
        element.removeEventListener('lr-change', exportAtOnce);
        void element.exportBytes();
      };
      element.addEventListener('lr-ready', note);
      element.addEventListener('lr-change', exportAtOnce);
      const opened = await element.open(new File([bytes], 'next.docx'));
      element.removeEventListener('lr-ready', note);
      URL.revokeObjectURL(url);
      return { wrong, opened: opened.ok, filename: element.filename, ready: ready.map(id => id === opened.value?.documentId) };
    });
    assert.deepEqual(seen, { wrong: [], opened: true, filename: 'next.docx', ready: [true] });
    await remove(id);
  });

  await check('unsaved text is asked about while its page is blank, an emptied document is not', async () => {
    const id = 'contracts-blank-page';
    await createEditor(page, id);
    await type(id, 'Keep me');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.dirty, id);
    const seen = await host(id).evaluate(async first => {
      const bytes = (await first.exportBytes()).value, rows = [];
      for (const [text, blank] of [['Keep me changed', false], ['Keep me changed', true], ['', false]]) {
        const el = document.createElement('lr-docx-editor');
        first.parentNode.append(el);
        await el.updateComplete;
        await el.open(bytes);
        const edited = el.replaceMatch(el.find('Keep me').value.matches[0].id, text).ok, { dirty } = el.snapshot();
        // As before the first paint: the document has the text, its page does not show it yet.
        if (blank) for (const sheet of el.querySelectorAll('.docx-page')) sheet.replaceChildren();
        let asked = 0;
        el.addEventListener('lr-before-open', event => { asked++; event.preventDefault(); });
        const { ok } = await el.open(bytes);
        rows.push([text, blank, edited, dirty, asked, ok]);
        el.remove();
      }
      return rows;
    });
    assert.deepEqual(seen, [
      ['Keep me changed', false, true, true, 1, false],
      ['Keep me changed', true, true, true, 1, false],
      ['', false, true, true, 0, true],
    ]);
    await remove(id);
  });

  await check('whatever a listener calls while a document is replaced, each document is announced once and the editor stays usable', async () => {
    const id = 'contracts-replace-listeners';
    await createEditor(page, id);
    await type(id, 'Keep me');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.dirty, id);
    const wrong = await host(id).evaluate(async first => {
      const bytes = (await first.exportBytes()).value, found = [];
      const settle = async () => { for (let count = 0; count < 5; count++) await new Promise(resolve => { setTimeout(resolve); }); };
      const actions = {
        nothing: () => {}, snapshot: el => el.snapshot(), can: el => el.can('undo'), find: el => el.find('Keep me'),
        edit: el => { const match = el.find('Keep').value?.matches[0]; if (match) el.replaceMatch(match.id, 'Hold'); },
        exportBytes: el => { void el.exportBytes(); }, save: el => { void el.save(); }, focusEditor: el => { el.focusEditor(); },
        readonly: el => { el.readonly = true; }, readonlyCan: el => { el.readonly = true; el.can('undo'); el.readonly = false; el.can('undo'); },
        locale: el => { el.locale = 'fr'; }, abort: (_, abort) => { abort.abort(); }, remove: el => el.remove(),
        move: el => { const { parentNode } = el; el.remove(); parentNode.append(el); },
        open: (el, _, more) => { more.push(el.open(bytes)); }, damaged: (el, _, more) => { more.push(el.open(new Uint8Array([1, 2, 3, 4]))); },
        blank: (el, _, more) => { more.push(el.newDocument()); },
        openTwice: (el, _, more) => { more.push(el.open(bytes), el.open(bytes)); },
      };
      for (const when of ['before', 'new', 'ready']) for (const [action, act] of Object.entries(actions)) {
        const el = document.createElement('lr-docx-editor'), problems = [], thrown = [], follow = el.syncSession;
        // The session goes on when a listener throws, so a failure in there shows only here.
        el.syncSession = function () { try { follow.call(this); } catch (error) { thrown.push(String(error?.stack ?? error)); throw error; } };
        const failed = ({ error }) => { if (error) thrown.push(String(error?.stack ?? error)); };
        window.addEventListener('error', failed);
        first.parentNode.append(el);
        await el.updateComplete;
        const start = await el.open(bytes), old = start.value?.documentId;
        const match = el.find('Keep me').value.matches[0];
        const edit = el.replaceMatch(match.id, 'Keep me changed'), pages = [...el.querySelectorAll('.docx-page')].map(sheet => sheet.textContent.trim());
        if (!edit.ok || !el.snapshot().dirty) problems.push('not edited');
        const abort = new AbortController(), more = [], ready = [];
        let done = false, last = el.snapshot();
        const listen = (type, name, matches = () => true) => {
          el.addEventListener(type, event => { if (when === name && !done && matches(event.detail)) { done = true; act(el, abort, more); } });
        };
        el.addEventListener('lr-change', ({ detail }) => { last = detail.snapshot; });
        el.addEventListener('lr-ready', ({ detail }) => { ready.push(detail.revision.documentId); });
        listen('lr-before-open', 'before');
        listen('lr-change', 'new', ({ snapshot }) => snapshot?.status === 'ready' && snapshot.revision.documentId !== old);
        listen('lr-ready', 'ready');
        const result = await el.open(bytes, { signal: abort.signal });
        const others = [];
        for (const one of more) others.push(await one);
        await settle();
        const opened = [result, ...others].filter(({ ok }) => ok).length;
        if (!done) problems.push('no event');
        if (ready.includes(old)) problems.push('the old document is ready again');
        if (new Set(ready).size !== ready.length) problems.push('ready twice');
        if (ready.length < opened) problems.push(`ready ${ready.length} of ${opened}`);
        if (last !== el.snapshot() && el.snapshot()) problems.push('the last change is not the state');
        const states = [last, el.snapshot()].map(state => state && [state.status, state.revision?.value, state.dirty, state.activity, state.selection.version]);
        if (when === 'before' && opened === 0 && !['remove', 'move'].includes(action)) {
          if (el.find('Keep me changed').value?.matches.length !== 1 && action !== 'edit') problems.push('changes lost');
          if (!el.snapshot()?.commands.undo.enabled) problems.push('undo lost');
        }
        // The same file again, after a reconnection without a change of data.
        const { parentNode } = first;
        el.remove();
        parentNode.append(el);
        await el.updateComplete;
        el.readonly = false;
        ready.length = 0;
        const again = await el.open(bytes);
        await settle();
        if (!again.ok || ready.join() !== again.value.documentId || !(await el.exportBytes()).ok) problems.push(`again ${again.code} ${ready.length}`);
        // A revision or match of an earlier document never applies to this one.
        if (el.replaceMatch(match.id, 'Wrong').ok || el.applyEdits && (await el.exportBytes({ expectedRevision: start.value })).ok) problems.push('an old revision was accepted');
        window.removeEventListener('error', failed);
        if (thrown.length) problems.push('an exception');
        if (problems.length) found.push([when, action, result.code ?? 'ok', ...problems, JSON.stringify({ edit: edit.code ?? 'ok', pages, states, thrown })]);
        el.remove();
      }
      return found;
    });
    assert.deepEqual(wrong, []);
    await remove(id);
  });

  await check('a paste that is still prepared belongs to its document, whatever is called next', async () => {
    const id = 'contracts-paste-orders';
    const html = await fragmentHtml(page, 'contracts-paste-orders-source');
    await createEditor(page, id);
    const wrong = await host(id).evaluate(async (first, html) => {
      const bytes = (await first.exportBytes()).value, found = [], count = el => el.find('RichSample').value?.matches.length;
      const lateAbort = new AbortController();
      const actions = {
        // [what follows the paste, markers in the open document afterwards]
        reopen: [el => el.open(bytes, {}), 1], blank: [el => el.newDocument(), 1],
        reconnect: [async el => { const { parentNode } = el; el.remove(); parentNode.append(el); await el.updateComplete; return el.open(bytes); }, 0],
        abortedSave: [async el => { const abort = new AbortController(), saved = el.save({ signal: abort.signal }); abort.abort(); const { code } = await saved; return { ok: code === 'aborted' }; }, 1],
        lateAbort: [async el => { const saved = await el.save({ signal: lateAbort.signal }); lateAbort.abort(); return saved; }, 1],
        saveTwice: [async el => { const [one, two] = await Promise.all([el.save(), el.save()]); return { ok: one.ok && two.code === 'busy' }; }, 1],
        lockAndUnlock: [async el => { el.readonly = true; el.can('undo'); el.readonly = false; el.can('undo'); return el.exportBytes(); }, 1],
        bold: [el => el.execute('bold'), 1],
        boldWhileSaving: [async el => { const saved = el.exportBytes(), bold = await el.execute('bold'); return { ok: (await saved).ok && bold.code === 'busy' }; }, 1],
      };
      for (const [name, [act, markers]] of Object.entries(actions)) {
        const el = document.createElement('lr-docx-editor');
        first.parentNode.append(el);
        await el.updateComplete;
        await el.open(bytes);
        el.focusEditor();
        window.__pasteFragment(el, html);
        const result = await Promise.race([act(el), new Promise(resolve => { setTimeout(resolve, 15_000, { ok: false, code: 'no answer' }); })]);
        const saved = await el.exportBytes();
        const seen = count(el);
        // A replacement may be refused for the pending content, or go on without it; the content never moves to the next document.
        const expected = ['reopen', 'blank'].includes(name) ? (result.ok ? 0 : 1) : markers;
        if ((!result.ok && !['reopen', 'blank'].includes(name)) || !saved.ok || seen !== expected) found.push([name, result.ok, result.code, saved.code, seen]);
        el.remove();
      }
      return found;
    }, html);
    assert.deepEqual(wrong, []);
    await remove(id);
  });

  await check('a document that is not one, or an edit after the approval, keeps the document that is open', async () => {
    const id = 'contracts-refused-replace';
    await createEditor(page, id);
    await type(id, 'Keep me');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.dirty, id);
    const seen = await host(id).evaluate(async element => {
      const bytes = (await element.exportBytes()).value;
      const damaged = await element.open(new Uint8Array([1, 2, 3, 4]));
      const afterDamaged = [element.snapshot()?.status, element.find('Keep me').value?.matches.length];
      const match = element.find('Keep me').value.matches[0];
      let edited;
      element.addEventListener('lr-before-open', () => { queueMicrotask(() => { edited = element.replaceMatch(match.id, 'Changed').ok; }); }, { once: true });
      const late = await element.open(new File([bytes], 'next.docx'));
      return { damaged: damaged.ok, afterDamaged, edited, late: late.code, changed: element.find('Changed').value?.matches.length };
    });
    assert.deepEqual(seen, { damaged: false, afterDamaged: ['ready', 1], edited: true, late: 'stale-revision', changed: 1 });
    await remove(id);
  });

  for (const activity of ['inserting-image', 'replacing-image']) await check(`unsaved text survives a replacement that is canceled or refused while ${activity}`, async () => {
    for (const way of ['new', 'bytes', 'file', 'invalid', 'replace']) {
      const id = `contracts-${activity}-${way}`;
      await createEditor(page, id);
      await type(id, 'Keep me');
      await page.waitForFunction(id => { const element = document.getElementById(id); return element.snapshot()?.dirty && element.canInsertImage().enabled; }, id);
      if (activity === 'replacing-image') {
        assert.equal((await host(id).evaluate(async element => element.insertImage({ bytes: await window.__docxTest.imageBytes('png'), widthPoints: 48, heightPoints: 24 }))).ok, true);
        assert.equal((await host(id).evaluate(element => element.selectImage('next'))).ok, true);
        await page.waitForFunction(id => document.getElementById(id).canReplaceImage().enabled, id);
      }
      const seen = await host(id).evaluate(async (element, { activity, way }) => {
        const next = Uint8Array.from(await window.__docxTest.fixture('accepted')), bytes = await window.__docxTest.imageBytes('jpeg');
        const abort = new AbortController(), { signal } = abort;
        let request;
        const onChange = event => {
          if (event.detail.snapshot?.activity !== activity) return;
          element.removeEventListener('lr-change', onChange);
          request = {
            new: () => element.newDocument({ signal }), bytes: () => element.open(next, { signal }), file: () => element.open(new File([next], 'next.docx'), { signal }),
            invalid: () => element.open(new Uint8Array([1, 2, 3, 4])), replace: () => element.newDocument(),
          }[way]();
          if (['new', 'bytes', 'file'].includes(way)) abort.abort();
        };
        element.addEventListener('lr-change', onChange);
        const image = await (activity === 'inserting-image' ? element.insertImage({ bytes, widthPoints: 48, heightPoints: 24 }) : element.replaceImage(bytes));
        const result = await request, snapshot = element.snapshot();
        return { image: image.ok, result: result.ok ? 'ok' : result.code, status: snapshot?.status, activity: snapshot?.activity, undo: snapshot?.commands.undo.enabled, text: element.find('Keep me').value?.matches.length };
      }, { activity, way });
      // The picture that arrives first is a change, so the replacement is refused; otherwise it goes on without the picture.
      const replaced = way === 'replace' && seen.result === 'ok';
      const { result, ...state } = seen;
      assert.deepEqual(state, { image: !replaced, status: 'ready', activity: null, undo: !replaced, text: replaced ? 0 : 1 }, `${way}: ${result}`);
      if (!replaced) assert.equal(result, { invalid: 'invalid-document', replace: 'stale-revision' }[way] ?? 'aborted', way);
      await remove(id);
    }
  });

  /** Pastes in the page, sends keys to the editor before the pasted content can go in, and reads the blocks of the saved file. */
  const pasteThenKeys = (id, html, plain, keys = []) => host(id).evaluate(async (element, { html, plain, keys }) => {
    const pages = element.querySelector('.docx-pages'), init = { bubbles: true, cancelable: true, composed: true };
    const data = new DataTransfer(), event = new ClipboardEvent('paste', init);
    data.setData('text/plain', plain);
    data.setData('text/html', html);
    Object.defineProperty(event, 'clipboardData', { value: data });
    pages.dispatchEvent(event);
    for (const key of keys) pages.dispatchEvent(key.length === 1 ? new InputEvent('beforeinput', { ...init, inputType: 'insertText', data: key }) : new KeyboardEvent('keydown', { ...init, key }));
    const saved = await element.save();
    if (!saved.ok) return saved.code;
    await element.open(saved.value.bytes);
    return element.readFragment().value.blocks.filter(block => block.kind !== 'other').map(block => block.text);
  }, { html, plain, keys });

  await check('pasted words reach the saved document, also below the depth limit and when they name clipboard attributes', async () => {
    const id = 'contracts-paste-words', within = (tag, depth, content) => `<${tag}>`.repeat(depth) + content + `</${tag}>`.repeat(depth);
    for (const [html, words] of [
      [`<p>A${within('span', 65, 'B')}C</p>`, 'ABC'],
      ...[61, 62, 63, 64, 65].map(depth => [`<p>A</p>${within('div', depth, '<table><tr><td>B</td></tr></table>')}<p>C</p>`, 'ABC']),
      ['<p>Use data-docx-fragment here</p>', 'Use data-docx-fragment here'],
      [`<p>Use data-docx-cut here</p>${svg}`, 'Use data-docx-cut here'],
    ]) {
      await createEditor(page, id);
      await host(id).locator('.docx-pages').click();
      const blocks = await pasteThenKeys(id, html, words);
      assert.equal(blocks.join(''), words, html.slice(0, 60));
      await remove(id);
    }
  });

  await check('a paste that waits keeps its place among equal characters and spares what is typed inside its selection', async () => {
    const id = 'contracts-paste-place';
    for (const [name, lines, before, keys, expected] of [
      ['typed before', ['aa'], ['ArrowLeft'], ['Home', 'a'], ['aaXa']], ['typed after', ['aa'], ['ArrowLeft'], ['End', 'a'], ['aXaa']],
      ['deleted before', ['aa'], ['ArrowLeft'], ['Home', 'Delete'], ['Xa']], ['deleted after', ['aa'], ['ArrowLeft'], ['End', 'Backspace'], ['aX']],
      ['typed inside the selection', ['aa', 'bb', 'cc', 'dd'], ['ArrowUp', 'Shift+ArrowUp', 'Shift+ArrowUp'], ['ArrowLeft', 'ArrowDown', 'K'], ['aaX', 'bbK', 'cc', 'dd']],
      ['typed after the selection', ['aa', 'bb', 'cc', 'dd'], ['ArrowUp', 'Shift+ArrowUp', 'Shift+ArrowUp'], ['ArrowRight', 'ArrowDown', 'K'], ['aaX', 'ddK']],
    ]) {
      await createEditor(page, id);
      await host(id).locator('.docx-pages').click();
      for (const [index, line] of lines.entries()) {
        if (index) await page.keyboard.press('Enter');
        await page.keyboard.insertText(line);
      }
      await waitForText(id, lines.at(-1));
      for (const key of before) await page.keyboard.press(key);
      await paints(page);
      assert.deepEqual(await pasteThenKeys(id, '<svg></svg><span>X</span>', 'X', keys), expected, name);
      await remove(id);
    }
  });

  await check('text after a page break takes the width of the first column', async () => {
    const id = 'contracts-column-width', words = Array(30).fill('word').join(' ');
    const run = content => `<w:r>${content}</w:r>`, text = value => run(`<w:t xml:space="preserve">${value}</w:t>`);
    await createEditor(page, id);
    const blank = unzipSync(Uint8Array.from(await saveEditor(page, id)));
    for (const [name, paragraphs] of [
      ['page break', `<w:p>${text('second ')}${run('<w:br w:type="page"/>')}${text(words)}</w:p>`],
      ['page break before', `<w:p>${text('second')}</w:p><w:p><w:pPr><w:pageBreakBefore/></w:pPr>${text(words)}</w:p>`],
    ]) {
      const body = `<w:body><w:p>${text('first')}${run('<w:br w:type="column"/>')}</w:p>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>` +
        '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>' +
        '<w:cols w:num="2" w:equalWidth="0"><w:col w:w="2000" w:space="400"/><w:col w:w="6960"/></w:cols></w:sectPr></w:body>';
      const bytes = [...zipSync({ ...blank, 'word/document.xml': strToU8(strFromU8(blank['word/document.xml']).replace(/<w:body>.*<\/w:body>/su, () => body)) })];
      assert.equal(await host(id).evaluate(async (element, bytes) => (await element.open(Uint8Array.from(bytes))).ok, bytes), true, name);
      await page.waitForFunction(id => document.querySelectorAll(`#${id} .docx-page`).length === 2 && document.querySelectorAll(`#${id} .docx-page`)[1].textContent.includes('word'), id);
      await paints(page);
      const { width, lines } = await host(id).evaluate(element => {
        const sheet = element.querySelectorAll('.docx-page')[1], walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT), rects = [];
        for (let node; (node = walker.nextNode());) if (node.data.includes('word')) {
          const range = document.createRange();
          range.selectNodeContents(node);
          rects.push(...range.getClientRects());
        }
        const left = Math.min(...rects.map(rect => rect.left)), scale = sheet.getBoundingClientRect().width / 12240;
        return { width: (Math.max(...rects.map(rect => rect.right)) - left) / scale, lines: new Set(rects.map(rect => Math.round(rect.top))).size };
      });
      assert.ok(width <= 2100 && lines > 5, `${name}: ${Math.round(width)} twips in ${lines} lines`);
    }
    await remove(id);
  });
}
