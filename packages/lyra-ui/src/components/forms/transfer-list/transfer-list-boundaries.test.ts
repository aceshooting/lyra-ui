import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-transfer-list.js';
import type { LyraTransferItem, LyraTransferList } from './transfer-list.class.js';

const ITEMS: readonly LyraTransferItem[] = [
  { value: 'alpha', label: 'Alpha' },
  { value: 'beta', label: 'Beta' },
  { value: 'gamma', label: 'Gamma' },
  { value: 'delta', label: 'Delta' },
];

describe('<lr-transfer-list> focus repair, virtualization, and boundary edges', () => {
  it('repairs button focus across search-clear, move, and reorder actions when focused controls disable or disappear', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list
      searchable
      reorderable
      aria-label=""
      .items=${ITEMS}
      .value=${['gamma', 'delta']}
    ></lr-transfer-list>`);
    await el.updateComplete;

    // 1. search-clear in available pane disappearing while focused -> buttonFocusFallbacks restores available search input.
    const availSearch = el.shadowRoot!.querySelector<HTMLInputElement>(
      '[part~="available-pane"] [part="search-input"]',
    )!;
    availSearch.value = 'Alp';
    availSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const availClear = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="available-pane"] [part="search-clear"]',
    )!;
    availClear.focus();
    availSearch.value = '';
    availSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === availSearch).to.equal(true);

    // 2. search-clear in selected pane disappearing while focused -> buttonFocusFallbacks restores selected search input.
    const selSearch = el.shadowRoot!.querySelector<HTMLInputElement>(
      '[part~="selected-pane"] [part="search-input"]',
    )!;
    selSearch.value = 'Del';
    selSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const selClear = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="selected-pane"] [part="search-clear"]',
    )!;
    selClear.focus();
    selSearch.value = '';
    selSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === selSearch).to.equal(true);

    // 3. reorder-button reaching boundary -> repairs focus away from disabled move-up button.
    const selRow = el.shadowRoot!.querySelector<HTMLElement>(
      '[part~="selected-pane"] [part="item"][data-value="delta"]',
    )!;
    selRow.click();
    await el.updateComplete;
    const moveUpBtn = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="reorder-button"][part~="move-up"]',
    )!;
    moveUpBtn.focus();
    moveUpBtn.click();
    await el.updateComplete;
    expect(moveUpBtn.disabled).to.equal(true);
    expect(el.shadowRoot!.activeElement !== null && el.shadowRoot!.activeElement !== moveUpBtn).to.equal(true);

    // 4. move-all-right emptying available pane -> repairs focus away from disabled move-all-right.
    const moveAllRight = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-right"]')!;
    moveAllRight.focus();
    moveAllRight.click();
    await el.updateComplete;
    expect(moveAllRight.disabled).to.equal(true);
    expect(el.shadowRoot!.activeElement !== null && el.shadowRoot!.activeElement !== moveAllRight).to.equal(true);

    // 5. move-all-left emptying selected pane -> repairs focus away from disabled move-all-left.
    const moveAllLeft = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-left"]')!;
    moveAllLeft.focus();
    moveAllLeft.click();
    await el.updateComplete;
    expect(moveAllLeft.disabled).to.equal(true);
    expect(el.value).to.deep.equal([]);
    expect(el.shadowRoot!.activeElement !== null && el.shadowRoot!.activeElement !== moveAllLeft).to.equal(true);
  });

  it('repairs non-button focus across panes, slotted controls outside panes, and empty lists', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list
      searchable
      .items=${ITEMS}
      .value=${['delta']}
    ><input slot="hint" id="slotted-hint-input" type="text" /></lr-transfer-list>`);
    await el.updateComplete;

    // Non-button focus inside shadowRoot outside both panes exercises focusedPane === null.
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.setAttribute('tabindex', '0');
    base.focus();
    expect(el.shadowRoot!.activeElement === base).to.equal(true);
    el.label = 'Updated label';
    await el.updateComplete;
    base.removeAttribute('tabindex');

    // Empty the selected pane while its list holds focus -> nonButtonFocusFallback moves focus to available-list.
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
    selList.focus();
    expect(el.shadowRoot!.activeElement === selList).to.equal(true);
    el.value = [];
    await el.updateComplete;
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    expect(el.shadowRoot!.activeElement === availList).to.equal(true);

    // Empty the available pane while its list holds focus -> focus falls back via primaryFocusTarget when refocused.
    el.items = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(0);
    el.focus();
    const availSearch = el.shadowRoot!.querySelector<HTMLElement>(
      '[part~="available-pane"] [part="search-input"]',
    )!;
    expect(el.shadowRoot!.activeElement === availSearch).to.equal(true);

    // With searchable off and both panes empty, every internal control is disabled so focus stays null.
    el.searchable = false;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('measures customized virtualized row height, handles hidden/viewless measurement fallbacks, and reveals non-virtualized rows', async () => {
    const many: LyraTransferItem[] = Array.from({ length: 140 }, (_, i) => ({
      value: `item-${i}`,
      label: `Item ${i}`,
    }));
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list
      style="--lr-size-2-5rem: 48px"
      .items=${many}
    ></lr-transfer-list>`);
    await el.updateComplete;
    await twoFrames();
    await el.updateComplete;
    const virtRow = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-virtualized]');
    expect(virtRow !== null).to.equal(true);

    // Zero content-box block-size with padding gives computed blockSize === 0 while offsetHeight >= 1.
    const zeroRowEl = await fixture<LyraTransferList>(html`<lr-transfer-list
      style="--lr-size-2-5rem: 0px"
      .items=${many}
    ></lr-transfer-list>`);
    await zeroRowEl.updateComplete;
    const firstVirt = zeroRowEl.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-virtualized]')!;
    firstVirt.style.boxSizing = 'content-box';
    firstVirt.style.paddingBlock = '12px';
    const zeroAvail = zeroRowEl.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    zeroAvail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await zeroRowEl.updateComplete;

    // Hidden host (display:none -> offsetHeight is 0, clientHeight is 0) in both panes.
    const hiddenEl = await fixture<LyraTransferList>(html`<lr-transfer-list
      style="display: none; --lr-size-2-5rem: 0px"
      .items=${many}
      .value=${many.slice(0, 120).map((i) => i.value)}
    ></lr-transfer-list>`);
    await hiddenEl.updateComplete;
    const hiddenAvail = hiddenEl.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    hiddenAvail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const hiddenSel = hiddenEl.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
    hiddenSel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await hiddenEl.updateComplete;

    // Detached viewless iframe exercises measureVirtualRowHeight when ownerDocument.defaultView is null.
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      const viewless = document.createElement('lr-transfer-list') as LyraTransferList;
      viewless.items = many;
      doc.body.append(viewless);
      await viewless.updateComplete;
      iframe.remove();
      expect(viewless.ownerDocument.defaultView === null).to.equal(true);
      // Trigger updated() directly while view === null so measureVirtualRowHeight runs with view === null.
      viewless.value = ['item-0'];
      await viewless.updateComplete;
    } finally {
      iframe.remove();
    }

    // Non-virtualized list: arrow navigation schedules scrollRevealFrame callback and runs it after a frame.
    const small = await fixture<LyraTransferList>(html`<lr-transfer-list .items=${ITEMS}></lr-transfer-list>`);
    await small.updateComplete;
    const availList = small.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    availList.focus();
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await small.updateComplete;
    await twoFrames();
    const activeRow = small.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-active]');
    expect(activeRow?.dataset['value']).to.equal('beta');
  });

  it('handles empty defaultValue reflection, text-node clicks, empty background clicks, and stale row targets', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list
      value="alpha"
      .items=${ITEMS}
    ></lr-transfer-list>`);
    await el.updateComplete;
    expect(el.getAttribute('value')).to.equal('alpha');

    // Empty defaultValue removes reflected value attribute (toAttribute -> null).
    el.defaultValue = [];
    await el.updateComplete;
    expect(el.hasAttribute('value')).to.equal(false);

    // Clicking a text node inside an item resolves via parentElement.closest('[part="item"]').
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    const labelSpan = availList.querySelector<HTMLElement>('[part="item-label"]')!;
    const textNode = labelSpan.firstChild!;
    textNode.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await el.updateComplete;

    // Clicking the list background itself (not an item) is a clean no-op.
    availList.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    availList.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;

    // Stale/mismatched data-index and data-value on a synthetic item node are ignored safely.
    const fakeBadIndex = document.createElement('div');
    fakeBadIndex.setAttribute('part', 'item');
    fakeBadIndex.dataset['index'] = '999';
    fakeBadIndex.dataset['value'] = 'beta';
    availList.append(fakeBadIndex);
    fakeBadIndex.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fakeBadIndex.dataset['index'] = '0';
    fakeBadIndex.dataset['value'] = 'mismatch';
    fakeBadIndex.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fakeBadIndex.remove();

    // Move the item checked by the text-node click right via move-selected-right.
    const moveRight = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-selected-right"]')!;
    expect(moveRight.disabled).to.equal(false);
    moveRight.focus();
    moveRight.click();
    await waitUntil(() => el.value.length > 0, 'moved right');
    expect(el.value.length).to.equal(1);
  });
});

describe('<lr-transfer-list> rows that change under the user', () => {
  const many = (count: number): LyraTransferItem[] => Array.from({ length: count }, (_, i) => ({ value: `v${i}`, label: `Item ${i}` }));

  it('shows rows in the viewport after a long list shrank and grew again', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list .items=${many(1_000)}></lr-transfer-list>`);
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-pane"] [part="list-viewport"]')!;
    viewport.scrollTop = 20_000;
    await twoFrames();
    el.items = many(40);
    await el.updateComplete;
    await twoFrames();
    el.items = many(1_000);
    await el.updateComplete;
    await twoFrames();
    const box = viewport.getBoundingClientRect();
    const visible = [...viewport.querySelectorAll('[part="item"]')].filter((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return bottom > box.top && top < box.bottom;
    });
    expect(visible.length).to.be.greaterThan(0);
  });

  it('starts a Shift selection at the chosen row after a row returned above it', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list .items=${many(10)} .value=${['v1']}></lr-transfer-list>`);
    const row = (value: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="available-list"] [data-value="${value}"]`)!;
    row('v5').click();
    el.value = [];
    await el.updateComplete;
    row('v8').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await el.updateComplete;
    const checked = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="available-list"] [aria-selected="true"]')];
    expect(checked.map((item) => item.dataset['value'])).to.deep.equal(['v5', 'v6', 'v7', 'v8']);
  });
});
