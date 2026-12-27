import assert from 'node:assert/strict';
import { zipEntry } from '../test/zip.mjs';
import { paints } from './lib/harness.mjs';

/** Element contracts: deferred controls, session loss, steady toolbar, localization, landmarks, zoom and contained events. */
export async function runEditorContracts(page, check, { createEditor, saveEditor }) {
  const host = id => page.locator(`#${id}`);
  const remove = id => page.evaluate(id => document.getElementById(id)?.remove(), id);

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
        const after = element.snapshot(), found = element.find('Keep me'), bytes = await element.exportBytes();
        return { code: result.code, status: after.status, dirty: after.dirty, undo: after.commands.undo.enabled,
          sameRevision: after.revision.value === before.revision.value, matches: found.ok && found.value.matches.length, exported: bytes.ok };
      });
      assert.ok(refused > 0, 'The batch code was not requested');
      assert.deepEqual(kept, { code: 'unsupported', status: 'ready', dirty: true, undo: true, sameRevision: true, matches: 1, exported: true });
    } finally {
      await offline.close();
    }
  });
}
