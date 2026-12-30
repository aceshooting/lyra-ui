import assert from 'node:assert/strict';
import { unzipSync, zipSync } from 'fflate';
import { paints, toolbarTo } from './lib/harness.mjs';

const storedZip = entries => zipSync(Object.fromEntries(entries), { level: 0 });

/**
 * Editor hardening: the chart frame loop, panels and errors across document changes, Escape ownership,
 * focus recovery, palette activation, localized composed controls, forced colors and tooltips.
 */
export async function runEditorHardening(page, check, { createEditor }) {
  const host = id => page.locator(`#${id}`);
  const part = (id, name) => host(id).locator(`[part~="${name}"]`);
  const remove = id => page.evaluate(id => document.getElementById(id)?.remove(), id);
  const revision = id => host(id).evaluate(element => element.snapshot()?.revision?.value ?? null);
  const fresh = async (id, text) => {
    await createEditor(page, id);
    await host(id).locator('.docx-pages').click();
    await page.keyboard.insertText(text);
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.revision?.value > 0, id);
    await host(id).locator('.docx-pages').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Home');
    await page.waitForFunction(id => document.getElementById(id).snapshot()?.selection?.kind === 'text', id);
  };

  await check('painted charts stop scheduling frames once their painter is defined', async () => {
    const id = 'hardening-chart';
    await createEditor(page, id, 'chart');
    await host(id).locator('[part="chart"] lr-lite-chart:defined').first().waitFor();
    const frames = await host(id).evaluate(async element => {
      await new Promise(resolve => setTimeout(resolve, 400));
      let count = 0;
      const original = element.overlays.syncCharts;
      element.overlays.syncCharts = function () { count++; return original.call(this); };
      await new Promise(resolve => setTimeout(resolve, 800));
      delete element.overlays.syncCharts;
      return count;
    });
    assert.ok(frames <= 2, `an idle editor with charts ran ${frames} chart frames`);
    await remove(id);
  });

  await check('a tool panel closes and forgets its trigger when another document opens', async () => {
    const id = 'hardening-panel';
    await createEditor(page, id);
    await part(id, 'text-color').click();
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.querySelector('[part="text-color-popover"]').open, id);
    const result = await host(id).evaluate(async element => {
      const opened = await element.newDocument();
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve, 100));
      return { opened: opened.ok, open: element.shadowRoot.querySelector('[part="text-color-popover"]').open,
        trigger: element.tools.openPanelTrigger,
        tooltipDisabled: element.shadowRoot.querySelector('lr-tooltip[for="tool-text-color"]').disabled };
    });
    assert.deepEqual(result, { opened: true, open: false, trigger: null, tooltipDisabled: false });
    await remove(id);
  });

  await check('an aborted open reports no error and tells listeners the editor is empty', async () => {
    const result = await page.evaluate(async () => {
      const element = document.createElement('lr-docx-editor');
      document.querySelector('#fixture').append(element);
      const errors = [], changes = [];
      element.addEventListener('lr-error', event => errors.push(event.detail.code));
      element.addEventListener('lr-change', event => changes.push(event.detail.snapshot?.status ?? null));
      const controller = new AbortController();
      const pending = element.open(await window.__docxTest.fixture('basic-editing'), { signal: controller.signal });
      controller.abort();
      const settled = await pending;
      await element.updateComplete;
      const last = changes.length ? changes.at(-1) : 'none', snapshot = element.snapshot();
      element.remove();
      return { settled, errors, last, snapshot };
    });
    assert.deepEqual(result.settled, { ok: false, code: 'aborted' });
    assert.deepEqual(result.errors, []);
    assert.equal(result.snapshot, null);
    assert.equal(result.last, null, 'listeners learn the aborted session is gone');
  });

  await check('Escape closes an open toolbar tooltip before it leaves the toolbar', async () => {
    const id = 'hardening-tooltip';
    await createEditor(page, id);
    await host(id).locator('.docx-pages').click();
    await page.keyboard.press('Alt+F10');
    // A tooltip opens on plain keyboard navigation, so move one tool along.
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.querySelector('lr-tooltip[for="tool-italic"]')?.open, id);
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !document.getElementById(id).shadowRoot.querySelector('lr-tooltip[for="tool-italic"]').open, id);
    assert.equal(await host(id).evaluate(element => element.shadowRoot.activeElement?.getAttribute('data-command')), 'italic');
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => document.getElementById(id).querySelector('[slot="document"]').contains(document.activeElement), id);
    await remove(id);
  });

  await check('Escape closes the command palette before it dismisses the discard prompt', async () => {
    const id = 'hardening-pending';
    await fresh(id, 'Unsaved words');
    await part(id, 'new-button').click();
    await part(id, 'confirm').waitFor();
    await part(id, 'commands-button').click();
    await page.waitForFunction(id => document.getElementById(id).commands?.commandsOpen === true, id);
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => document.getElementById(id).commands?.commandsOpen === false, id);
    await paints(page);
    assert.equal(await part(id, 'confirm').count(), 1, 'the discard prompt stays until its own Escape');
    await host(id).evaluate(element => { element.pendingAction = null; });
    await remove(id);
  });

  await check('a link editor closed with Escape returns focus to the document', async () => {
    const id = 'hardening-link';
    await createEditor(page, id, 'basic-editing');
    await part(id, 'link-trigger').click();
    await host(id).locator('[part="link-href"] [part="input"]').press('Escape');
    await page.waitForFunction(id => !document.getElementById(id).shadowRoot.querySelector('[part="link-popover"]').open, id);
    await page.waitForFunction(id => document.getElementById(id).querySelector('[slot="document"]').contains(document.activeElement), id);
    await remove(id);
  });

  await check('Escape on the link tool closes its tooltip first and then leaves the toolbar', async () => {
    const id = 'hardening-link-tooltip';
    await createEditor(page, id, 'basic-editing');
    await host(id).locator('.docx-pages').click();
    await toolbarTo(page, id, 'link-trigger');
    const tooltipOpen = open => page.waitForFunction(({ id, open }) =>
      document.getElementById(id).shadowRoot.querySelector('lr-tooltip[for="tool-link"]').open === open, { id, open });
    await tooltipOpen(true);
    await page.keyboard.press('Escape');
    await tooltipOpen(false);
    await paints(page);
    assert.equal(await host(id).evaluate(element => element.shadowRoot.activeElement?.id), 'tool-link');
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => document.getElementById(id).querySelector('[slot="document"]').contains(document.activeElement), id);
    await remove(id);
  });

  await check('Alt+F10 reaches the file or navigation tools of an editor without a document', async () => {
    const id = 'hardening-idle-toolbar';
    const focused = await page.evaluate(async id => {
      const element = Object.assign(document.createElement('lr-docx-editor'), { id });
      document.querySelector('#fixture').append(element);
      const reached = [];
      for (const actions of ['new open save', 'open save', 'save', '']) {
        element.fileActions = actions; await element.updateComplete;
        document.activeElement?.blur();
        element.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', altKey: true, bubbles: true, composed: true, cancelable: true }));
        reached.push(element.shadowRoot.activeElement?.id ?? null);
      }
      element.remove();
      return reached;
    }, id);
    assert.deepEqual(focused, ['tool-new', 'tool-open', 'tool-commands', 'tool-commands']);
  });

  await check('a file picker dismissed after the discard prompt returns focus to an editor control', async () => {
    const id = 'hardening-picker';
    for (const [actions, expected] of [['new open save', 'tool-open'], ['new', 'tool-new'], ['', 'tool-commands']]) {
      await fresh(id, 'Unsaved words');
      const focused = await host(id).evaluate(async (element, actions) => {
        const root = element.shadowRoot;
        root.querySelector('[part="file-input"]').addEventListener('click', event => event.preventDefault());
        root.querySelector('[part="open-button"]').click();
        await element.updateComplete;
        const discard = root.querySelector('[part="discard-button"]');
        element.fileActions = actions; await element.updateComplete;
        discard.focus(); discard.click();
        await element.updateComplete;
        const dropped = root.activeElement === null;
        root.querySelector('[part="file-input"]').dispatchEvent(new Event('cancel', { bubbles: true }));
        await element.updateComplete; await new Promise(resolve => setTimeout(resolve, 0));
        return { dropped, id: root.activeElement?.id ?? null };
      }, actions);
      assert.deepEqual(focused, { dropped: true, id: expected });
      await remove(id);
    }
  });

  await check('a chart inside a tracked deletion or move keeps its picture while the markup shows it', async () => {
    const id = 'hardening-deleted-chart';
    for (const wrapper of ['del', 'moveFrom']) {
      const bytes = storedZip(Object.entries(unzipSync(Uint8Array.from(await page.evaluate(() => window.__docxTest.fixture('chart').then(value => [...value]))))).map(([name, value]) => {
        if (name !== 'word/document.xml') return [name, value];
        const xml = new TextDecoder().decode(value), start = xml.lastIndexOf('<w:r>', xml.indexOf('<w:drawing')), end = xml.indexOf('</w:r>', xml.indexOf('</w:drawing>')) + 6;
        assert.ok(start > 0 && end > start, 'the fixture keeps its first chart in one run');
        return [name, new TextEncoder().encode(`${xml.slice(0, start)}<w:${wrapper} w:id="901" w:author="Writer">${xml.slice(start, end)}</w:${wrapper}>${xml.slice(end)}`)];
      }));
      const state = await page.evaluate(async ({ id, bytes }) => {
        const element = Object.assign(document.createElement('lr-docx-editor'), { id });
        document.querySelector('#fixture').append(element);
        const opened = await element.open(Uint8Array.from(bytes));
        for (let tries = 0; tries < 200 && !element.shadowRoot.querySelector('[part="chart"]'); tries++) await new Promise(resolve => setTimeout(resolve, 25));
        const drawings = [...element.querySelectorAll('[data-drawing-node-id]')].map(node => node.getBoundingClientRect().width > 0);
        return { opened: opened.ok, drawings, charts: element.shadowRoot.querySelectorAll('[part="chart"]').length };
      }, { id, bytes: [...bytes] });
      assert.deepEqual(state, { opened: true, drawings: [true, true], charts: 1 }, wrapper);
      await remove(id);
    }
  });

  await check('a pointer click on the review toggle moves focus to the opened panel', async () => {
    const id = 'hardening-review';
    await createEditor(page, id, 'review');
    await part(id, 'review-toggle').click();
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.activeElement?.getAttribute('part') === 'document-panel-heading', id);
    await part(id, 'review-reply').first().click();
    await part(id, 'review-reply-cancel').click();
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.activeElement?.getAttribute('part') === 'review-text', id);
    await remove(id);
  });

  await check('replacing matches from the keyboard keeps focus in the find bar, never in the document', async () => {
    const id = 'hardening-replace';
    await fresh(id, 'single and single');
    await part(id, 'find-toggle').click();
    await host(id).locator('[part="find-query"] [part="input"]').fill('single');
    await host(id).locator('[part="find-query"] [part="input"]').press('Enter');
    await part(id, 'find-match').first().click();
    await host(id).locator('[part="find-replace"] [part="input"]').fill('double');
    await part(id, 'find-replace-button').getByRole('button').focus();
    const before = await revision(id);
    await page.keyboard.press('Enter');
    await page.waitForFunction(({ id, before }) => document.getElementById(id).snapshot()?.revision?.value > before, { id, before });
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.activeElement?.getAttribute('part') === 'find-replace-button', id);
    await paints(page);
    await page.keyboard.press('Enter');
    await page.waitForFunction(id => document.getElementById(id).search.results?.matches.length === 0, id);
    await page.waitForFunction(id => document.getElementById(id).shadowRoot.activeElement?.getAttribute('part') === 'find-query', id);
    await paints(page);
    assert.equal(await host(id).evaluate(element => element.shadowRoot.activeElement?.getAttribute('part')), 'find-query');
    await remove(id);
  });

  await check('Shift+Enter in the find field does not search; Enter does', async () => {
    const id = 'hardening-find-key';
    await fresh(id, 'searchable');
    await part(id, 'find-toggle').click();
    const query = host(id).locator('[part="find-query"] [part="input"]');
    await query.fill('searchable');
    await query.press('Shift+Enter');
    await paints(page);
    assert.equal(await host(id).evaluate(element => element.search.results), null);
    await query.press('Enter');
    await page.waitForFunction(id => document.getElementById(id).search.results?.matches.length === 1, id);
    await remove(id);
  });

  await check('a palette applies only from a swatch and reopens on the last applied color', async () => {
    const id = 'hardening-swatch';
    await fresh(id, 'Palette words');
    await part(id, 'highlight').click();
    const swatches = part(id, 'highlight-swatches');
    await swatches.waitFor({ state: 'visible' });
    const before = await revision(id);
    await swatches.evaluate(picker => picker.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })));
    await page.waitForTimeout(150);
    assert.equal(await revision(id), before, 'a click on the palette padding applies nothing');
    const applied = await host(id).evaluate(element => element.formatting.lastHighlight);
    await swatches.getByRole('radio').first().focus();
    await page.keyboard.press('ArrowRight');
    assert.notEqual(await swatches.evaluate(picker => picker.value), applied);
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !document.getElementById(id).shadowRoot.querySelector('[part="highlight-popover"]').open, id);
    assert.equal(await revision(id), before, 'arrow keys only move between swatches');
    assert.equal(await swatches.evaluate(picker => picker.value), applied, 'the cancelled choice is not shown when the panel reopens');
    await remove(id);
  });

  await check('localized composed controls receive the editor string overrides', async () => {
    const id = 'hardening-strings';
    await createEditor(page, id);
    const shared = await host(id).evaluate(async element => {
      element.strings = { clear: 'Clear marker' };
      await element.updateComplete;
      return ['paragraph-style', 'font-family', 'font-size', 'zoom', 'text-color-custom', 'link-href']
        .filter(name => element.shadowRoot.querySelector(`[part~="${name}"]`)?.strings?.clear !== 'Clear marker');
    });
    assert.deepEqual(shared, []);
    await remove(id);
  });

  await check('image replacement explains its formats in one tooltip, without a native title', async () => {
    const id = 'hardening-tooltip-title';
    await createEditor(page, id);
    const result = await host(id).evaluate(element => ({
      title: element.shadowRoot.querySelector('#tool-image-replace').getAttribute('title'),
      tooltip: element.shadowRoot.querySelector('lr-tooltip[for="tool-image-replace"]')?.textContent ?? '',
    }));
    assert.equal(result.title, null);
    assert.match(result.tooltip, /Replace image/u);
    assert.match(result.tooltip, /PNG, JPEG/u);
    await remove(id);
  });

  if (page.context().browser()?.browserType().name() === 'chromium') {
    await check('forced colors keep the applied color bar, the current match and matched text visible', async () => {
      const id = 'hardening-forced';
      await fresh(id, 'contrast contrast');
      await part(id, 'find-toggle').click();
      await host(id).locator('[part="find-query"] [part="input"]').fill('contrast');
      await host(id).locator('[part="find-query"] [part="input"]').press('Enter');
      await part(id, 'find-match').first().click();
      await page.emulateMedia({ forcedColors: 'active' });
      try {
        await paints(page);
        const styles = await host(id).evaluate(element => {
          const glyph = element.shadowRoot.querySelector('#tool-text-color .tool-glyph');
          const current = element.shadowRoot.querySelector('[part="find-match"][aria-current="true"]');
          const mark = current.querySelector('mark');
          return { bar: getComputedStyle(glyph, '::after').backgroundColor, swatch: getComputedStyle(glyph).getPropertyValue('--_tool-swatch').trim(),
            outline: getComputedStyle(current).outlineStyle, markAdjust: getComputedStyle(mark).backgroundColor,
            canvas: getComputedStyle(element.shadowRoot.querySelector('[part="find"]')).backgroundColor };
        });
        assert.notEqual(styles.bar, styles.canvas, 'the color bar keeps its color');
        assert.equal(styles.outline, 'solid', 'the current match is outlined');
        assert.notEqual(styles.markAdjust, styles.canvas, 'matched text stays marked');
      } finally {
        await page.emulateMedia({ forcedColors: 'none' });
        await remove(id);
      }
    });
  }
}
