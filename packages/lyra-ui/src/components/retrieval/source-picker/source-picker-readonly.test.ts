import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-source-picker.js';
import type { LyraSourcePicker } from '../../lr-source-picker.js';
import { type CheckboxElement, selectAllCheckbox, checkboxControl, sources } from '../../../../test/source-picker-fixtures.js';

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('tr', [
  'sourceListDefaultLabel',
  'search',
  'selectAllSources',
  'sourcePickerSelection',
  'fieldRequired',
  'fileTypeFile',
  'sourcePickerMatches',
]);
expectLocaleFallback('ar-u-nu-arab', [
  'sourceListDefaultLabel',
  'search',
  'selectAllSources',
  'sourcePickerSelection',
  'fieldRequired',
  'fileTypeFile',
  'fileTypeText',
]);

describe('readonly mode', () => {
  it('blocks row and select-all selection changes while keeping search, expansion, and keyboard inspection usable', async () => {
    const el = await fixture<LyraSourcePicker>(html`
      <lr-source-picker
        readonly
        style="--lr-opacity-disabled: 0.45"
        .sources=${sources}
        .selectedSourceIds=${['doc1']}
      ></lr-source-picker>
    `);
    expect(el.readonly).to.equal(true);
    expect(el.hasAttribute('readonly')).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="summary"]')?.textContent?.trim()).to.equal('1 of 3 selected');

    const selectAll = selectAllCheckbox(el) as CheckboxElement & { disabled: boolean };
    await selectAll.updateComplete;
    expect(selectAll.disabled).to.equal(true);
    expect(checkboxControl(selectAll).getAttribute('aria-disabled')).to.equal('true');
    // Named by its visible label, so the label belongs to the disabled control (contrast-exempt).
    expect([selectAll.hasAttribute('aria-label'), checkboxControl(selectAll).getAttribute('aria-labelledby')])
      .to.deep.equal([false, 'checkbox-label']);

    const events: string[] = [];
    for (const name of ['lr-selection-change-request', 'lr-selection-change']) {
      el.addEventListener(name, () => events.push(name));
    }

    const folderRow = el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!;
    expect(getComputedStyle(folderRow).cursor).to.equal('default');
    expect(getComputedStyle(folderRow.querySelector('[part="checkbox"]')!).opacity).to.equal('0.45');

    // Pointer click, select-all click, Space, and Enter emit zero selection events.
    folderRow.click();
    selectAll.click();
    await focusByKeyboard(folderRow);
    await sendKeys({ press: ' ' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect([...el.selectedSourceIds]).to.deep.equal(['doc1']);
    expect(folderRow.getAttribute('aria-checked')).to.equal('mixed');

    // Keyboard folder expansion and roving navigation remain usable for inspection.
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(folderRow.getAttribute('aria-expanded')).to.equal('true');
    const expandedRows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    expect(expandedRows).to.have.lengthOf(4);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === expandedRows[1]).to.equal(true);
    expect(expandedRows[1]!.getAttribute('aria-checked')).to.equal('true');
    await sendKeys({ press: ' ' });
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect([...el.selectedSourceIds]).to.deep.equal(['doc1']);

    // Search filtering remains usable in readonly mode.
    const search = el.shadowRoot!.querySelector<HTMLElement>('[part="search"]')!;
    search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'nobel' }, bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).to.have.lengthOf(2);

    // Clear filter and verify accessibility in expanded readonly state.
    search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: '' }, bubbles: true }));
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('describes the tree as read-only to assistive technology only while readonly is set', async () => {
    const describedText = (el: LyraSourcePicker): string | null => {
      const tree = el.shadowRoot!.querySelector<HTMLElement>('[part="tree"]')!;
      const ids = tree.getAttribute('aria-describedby');
      if (ids === null) return null;
      return ids.split(/\s+/).map((id) => el.shadowRoot!.getElementById(id)?.textContent?.trim() ?? '<missing>').join(' ');
    };
    // Without select-all, so axe audits the tree and its description rather than the disabled checkbox.
    const el = await fixture<LyraSourcePicker>(html`
      <lr-source-picker without-select-all .sources=${sources} .selectedSourceIds=${['doc1']}></lr-source-picker>
    `);
    expect(el.shadowRoot!.querySelector('[part="tree"]')!.hasAttribute('aria-describedby')).to.equal(false);
    await expect(el).to.be.accessible();

    el.readonly = true;
    await el.updateComplete;
    expect(describedText(el)).to.equal('Read-only. Selection cannot be changed.');
    const description = el.shadowRoot!.querySelector<HTMLElement>('[part="tree"]')!.getAttribute('aria-describedby')!;
    const hidden = el.shadowRoot!.getElementById(description)!;
    expect([hidden.getBoundingClientRect().width <= 1, hidden.getBoundingClientRect().height <= 1]).to.deep.equal([true, true]);
    await expect(el).to.be.accessible();

    el.strings = { sourcePickerReadonlyDescription: 'Locked sources' };
    await el.updateComplete;
    expect(describedText(el)).to.equal('Locked sources');

    el.readonly = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tree"]')!.hasAttribute('aria-describedby')).to.equal(false);
    expect(el.shadowRoot!.querySelector('.sr-only') === null).to.equal(true);
  });

  it('blocks same-tick toggles and repairs focus when readonly turns on while select-all holds focus', async () => {
    const el = await fixture<LyraSourcePicker>(html`
      <lr-source-picker .sources=${sources} .selectedSourceIds=${['doc1']}></lr-source-picker>
    `);
    const selectAll = selectAllCheckbox(el) as CheckboxElement & { disabled: boolean };
    await selectAll.updateComplete;
    await focusByKeyboard(checkboxControl(selectAll));

    const events: string[] = [];
    for (const name of ['lr-selection-change-request', 'lr-selection-change']) {
      el.addEventListener(name, () => events.push(name));
    }

    el.readonly = true;
    // Same-tick activation before render still changes nothing.
    selectAll.click();
    el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.click();
    await el.updateComplete;
    await selectAll.updateComplete;

    expect(events).to.deep.equal([]);
    expect([...el.selectedSourceIds]).to.deep.equal(['doc1']);
    expect(selectAll.disabled).to.equal(true);
    expect(el.shadowRoot!.activeElement?.getAttribute('role')).to.equal('treeitem');
    expect(document.activeElement === document.body).to.equal(false);
  });
});

it('refuses select-all as soon as readonly is set, before the next render', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
  await el.updateComplete;
  const requests: unknown[] = [];
  el.addEventListener('lr-selection-change-request', (event) => requests.push(event.detail));
  el.readonly = true;
  checkboxControl(selectAllCheckbox(el)).click();
  await el.updateComplete;
  await selectAllCheckbox(el).updateComplete;
  expect(requests.length).to.equal(0);
  expect([...el.selectedSourceIds]).to.deep.equal([]);
  expect(selectAllCheckbox(el).checked).to.equal(false);
});
