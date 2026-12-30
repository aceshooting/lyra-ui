import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import {
  DEFAULT_VIEWPORT_HEIGHT,
  VIRTUAL_ROW_HEIGHT,
  applyRangeSelection,
  canReorderSelectedValues,
  computeScrollTopForIndex,
  computeVirtualWindow,
  findNextEnabledIndex,
  normalizeTransferItems,
  normalizeTransferValues,
  parseTransferValueAttribute,
  reorderSelectedValues,
  transferValues,
} from './transfer-list-model.js';
import type { LyraTransferItem, LyraTransferList } from './transfer-list.class.js';
import '../../lr-transfer-list.js';

const ITEMS: readonly LyraTransferItem[] = [
  { value: 'alpha', label: 'Alpha', description: 'First item', group: 'Group A' },
  { value: 'beta', label: 'Beta', description: 'Second item', group: 'Group A' },
  { value: 'gamma', label: 'Résumé', description: 'Accented search item', group: 'Group B' },
  { value: 'delta', label: 'Delta', disabled: true, group: 'Group B' },
  { value: 'epsilon', label: 'Epsilon', description: 'Fifth item', group: 'Group B' },
];

describe('<lr-transfer-list> interactions, scale virtualization, RTL, and visual contracts', () => {
  it('does not check a clicked item when focusing its pane disables the control', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list .items=${ITEMS}></lr-transfer-list>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[data-value="beta"]')!;
    el.addEventListener('focus', () => { el.disabled = true; }, { once: true });
    row.click();
    await el.updateComplete;
    expect(el.disabled).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-value="beta"]')?.getAttribute('aria-selected')).to.equal('false');
  });

  it('moves and submits only the remaining capacity, keeping rejected rows checked until space opens', async () => {
    const old = Array.from({ length: 9999 }, (_, i) => String(i));
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-transfer-list name="items" label="Catalog" .items=${ITEMS.slice(0, 2)} .value=${old}
        .strings=${{ toolParamMaxItems: 'Selection limit {count}' }}></lr-transfer-list></form>
    `);
    const el = form.querySelector<LyraTransferList>('lr-transfer-list')!;
    const root = el.shadowRoot!;
    const events: string[] = [];
    const moves: (readonly string[])[] = [];
    for (const type of ['lr-transfer', 'input', 'lr-input', 'change', 'lr-change']) {
      el.addEventListener(type, event => {
        events.push(type);
        if (type === 'lr-transfer') moves.push((event as CustomEvent<{ moved: readonly string[] }>).detail.moved);
      });
    }
    root.querySelector<HTMLInputElement>('[part~="available-pane"] [part="select-all-checkbox"]')!.click();
    await el.updateComplete;
    events.length = 0;
    const add = root.querySelector<HTMLButtonElement>('[part~="move-selected-right"]')!;
    add.click();
    await el.updateComplete;
    expect(moves).to.deep.equal([['alpha']]);
    expect(el.value.length).to.equal(10000);
    expect(new FormData(form).getAll('items').slice(-2)).to.deep.equal(['9998', 'alpha']);
    expect(root.textContent).to.include('Selection limit');
    expect(add.disabled).to.equal(true);
    expect(root.querySelector<HTMLButtonElement>('[part~="move-all-right"]')!.disabled).to.equal(true);
    const beta = root.querySelector<HTMLElement>('[data-value="beta"]')!;
    expect(beta.getAttribute('aria-selected')).to.equal('true');
    beta.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    expect(events).to.deep.equal(['lr-transfer', 'input', 'lr-input', 'change', 'lr-change']);
    root.querySelector<HTMLButtonElement>('[part~="move-all-left"]')!.click();
    await el.updateComplete;
    expect(add.disabled).to.equal(false);
    expect(root.textContent).not.to.include('Selection limit');
    add.click();
    expect(el.value.at(-1)).to.equal('beta');
  });

  it('clears both filters without losing checks or blocking reorder when search is hidden', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list label="Catalog" searchable reorderable .items=${ITEMS} .value=${['alpha', 'beta']}></lr-transfer-list>
    `);
    const root = el.shadowRoot!;
    root.querySelector<HTMLElement>('[data-value="beta"]')!.click();
    for (const input of root.querySelectorAll<HTMLInputElement>('[part="search-input"]')) {
      input.value = 'missing';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await el.updateComplete;
    expect(root.querySelectorAll('[part="item"]').length).to.equal(0);
    el.searchable = false;
    await el.updateComplete;
    expect(root.querySelectorAll('[part="item"]').length).to.equal(ITEMS.length);
    root.querySelector<HTMLButtonElement>('[part~="move-up"]')!.click();
    expect(el.value).to.deep.equal(['beta', 'alpha']);
  });

  for (const action of ['clear', 'hide', 'reset']) {
    it(`resets real and virtual pane offsets on search ${action}`, async () => {
      const items = Array.from({ length: 600 }, (_, i) => ({ value: String(i), label: `Item ${i}` }));
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-transfer-list searchable label="Catalog" .items=${items}
          .defaultValue=${items.slice(0, 300).map(item => item.value)}></lr-transfer-list></form>
      `);
      const el = form.querySelector<LyraTransferList>('lr-transfer-list')!;
      const root = el.shadowRoot!;
      for (const input of root.querySelectorAll<HTMLInputElement>('[part="search-input"]')) {
        input.value = 'item';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await el.updateComplete;
      const viewports = [...root.querySelectorAll<HTMLElement>('[part="list-viewport"]')];
      expect(viewports.length).to.equal(2);
      for (const viewport of viewports) {
        viewport.style.setProperty('overflow-anchor', 'none');
        viewport.scrollTop = 5000;
        viewport.dispatchEvent(new Event('scroll'));
        expect(viewport.scrollTop).to.be.greaterThan(0);
      }
      await el.updateComplete;
      if (action === 'reset') form.reset();
      else if (action === 'hide') el.searchable = false;
      else for (const clear of root.querySelectorAll<HTMLButtonElement>('[part="search-clear"]')) clear.click();
      await el.updateComplete;
      for (const viewport of viewports) {
        expect(viewport.scrollTop).to.equal(0);
        expect(viewport.querySelector('[part="item"]')?.getAttribute('aria-posinset')).to.equal('1');
      }
    });
  }

  it('virtualizes 1,000 items with ~12–20 rendered rows per pane, fast mount, scrolling, and keyboard jumps', async () => {
    const thousandItems: LyraTransferItem[] = Array.from({ length: 1_000 }, (_, idx) => ({
      value: `item-${idx + 1}`,
      label: `Item ${idx + 1}`,
      group: idx < 500 ? 'Metrics' : 'Dimensions',
    }));

    const start = performance.now();
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list
        label="Large catalog"
        searchable
        .items=${thousandItems}
      ></lr-transfer-list>
    `);
    const elapsed = performance.now() - start;
    expect(elapsed < 2000).to.equal(true);

    const availViewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-pane"] [part="list-viewport"]')!;
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    expect(availList.hasAttribute('data-virtualized')).to.equal(true);

    const initialRendered = availList.querySelectorAll<HTMLElement>('[part="item"]');
    expect(initialRendered.length > 0 && initialRendered.length <= 30).to.equal(true);
    expect(initialRendered[0]?.getAttribute('aria-setsize')).to.equal('1000');
    expect(initialRendered[0]?.getAttribute('aria-posinset')).to.equal('1');
    expect(initialRendered[0]?.querySelector('[part="item-group"]')?.textContent?.trim()).to.equal('Metrics');
    await expect(el).to.be.accessible();

    // Scroll to row ~250 -> rendered window updates while keeping ~15–25 DOM nodes
    availViewport.scrollTop = 250 * VIRTUAL_ROW_HEIGHT;
    availViewport.dispatchEvent(new Event('scroll'));
    await el.updateComplete;

    const midRendered = availList.querySelectorAll<HTMLElement>('[part="item"]');
    expect(midRendered.length > 0 && midRendered.length <= 30).to.equal(true);
    const firstMidPos = Number(midRendered[0]?.getAttribute('aria-posinset'));
    expect(firstMidPos >= 240 && firstMidPos <= 255).to.equal(true);

    // The active row scrolled out of the rendered window, so nothing may point at it.
    expect(availList.hasAttribute('aria-activedescendant')).to.equal(false);

    // Sub-row scroll within same window is a clean no-op
    availViewport.scrollTop += 1;
    availViewport.dispatchEvent(new Event('scroll'));
    await el.updateComplete;

    // Keyboard End jumps to item 1000 and reveals it in the virtualized window; Home returns to item 1
    availList.focus();
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    const endPosList = [...availList.querySelectorAll('[part="item"]')].map((n) =>
      Number(n.getAttribute('aria-posinset')),
    );
    expect(endPosList.includes(1000)).to.equal(true);

    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await el.updateComplete;
    const startPosList = [...availList.querySelectorAll('[part="item"]')].map((n) =>
      Number(n.getAttribute('aria-posinset')),
    );
    expect(startPosList.includes(1)).to.equal(true);

    // Moving all 1,000 items to Selected activates virtualization on Selected pane too
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-right"]')!.click();
    await el.updateComplete;
    const selViewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-pane"] [part="list-viewport"]')!;
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
    expect(el.value.length).to.equal(1_000);
    expect(selList.hasAttribute('data-virtualized')).to.equal(true);
    expect(selList.querySelectorAll('[part="item"]').length <= 30).to.equal(true);

    // Scroll inside virtualized Selected pane
    selViewport.scrollTop = 500 * VIRTUAL_ROW_HEIGHT;
    selViewport.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    const selMidPos = Number(selList.querySelector('[part="item"]')?.getAttribute('aria-posinset'));
    expect(selMidPos >= 490 && selMidPos <= 510).to.equal(true);
  });

  it('supports click, Shift+Click range select, select-all/none/indeterminate, shuttle buttons, and announcements', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list label="Shuttle" .items=${ITEMS}></lr-transfer-list>
    `);

    const events: string[] = [];
    let lastTransfer: { direction: string; moved: readonly string[]; value: readonly string[] } | undefined;
    el.addEventListener('lr-transfer', (e) => {
      events.push('lr-transfer');
      lastTransfer = e.detail;
    });
    el.addEventListener('lr-input', () => events.push('lr-input'));
    el.addEventListener('input', () => events.push('input'));
    el.addEventListener('lr-change', () => events.push('lr-change'));
    el.addEventListener('change', () => events.push('change'));

    const availItems = () =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="available-list"] [part="item"]')];
    const availSelectAll = el.shadowRoot!.querySelector<HTMLInputElement>(
      '[part~="available-pane"] [part="select-all-checkbox"]',
    )!;
    const selSelectAll = el.shadowRoot!.querySelector<HTMLInputElement>(
      '[part~="selected-pane"] [part="select-all-checkbox"]',
    )!;

    // Click item 0 (alpha) -> select-all becomes indeterminate
    availItems()[0]!.click();
    await el.updateComplete;
    expect(availItems()[0]?.getAttribute('aria-selected')).to.equal('true');
    expect(availSelectAll.indeterminate).to.equal(true);
    expect(availSelectAll.checked).to.equal(false);

    // Clicking disabled item (delta, index 3) does not check it
    availItems()[3]!.click();
    await el.updateComplete;
    expect(availItems()[3]?.getAttribute('aria-selected')).to.equal('false');

    // Shift+Click index 4 (epsilon) range-selects alpha, beta, gamma, epsilon (skipping disabled delta)
    availItems()[4]!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await el.updateComplete;
    expect(availSelectAll.checked).to.equal(true);
    expect(availSelectAll.indeterminate).to.equal(false);

    // Clicking item 0 again unchecks it
    availItems()[0]!.click();
    await el.updateComplete;
    expect(availItems()[0]?.getAttribute('aria-selected')).to.equal('false');

    // Move selected right moves beta, gamma, epsilon (3 items)
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-selected-right"]')!.click();
    await el.updateComplete;
    expect(events).to.deep.equal(['lr-transfer', 'input', 'lr-input', 'change', 'lr-change']);
    expect(lastTransfer).to.deep.equal({
      direction: 'to-selected',
      moved: ['beta', 'gamma', 'epsilon'],
      value: ['beta', 'gamma', 'epsilon'],
    });
    expect(sinkTexts().some((t) => t.includes('Moved 3 items to Selected'))).to.equal(true);

    // Select-all in Available selects remaining enabled item (alpha); clicking again unselects all
    availSelectAll.click();
    await el.updateComplete;
    expect(availSelectAll.checked).to.equal(true);
    availSelectAll.click();
    await el.updateComplete;
    expect(availSelectAll.checked).to.equal(false);

    // Move all right moves alpha (skipping disabled delta)
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-right"]')!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['beta', 'gamma', 'epsilon', 'alpha']);
    expect(sinkTexts().some((t) => t.includes('Moved 1 item to Selected'))).to.equal(true);

    // Select-all in Selected + move-selected-left moves all 4 back; check Shift+Click in Selected too
    const selItems = () =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="selected-list"] [part="item"]')];
    selItems()[0]!.click();
    selItems()[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-selected-left"]')!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['epsilon', 'alpha']);
    expect(sinkTexts().some((t) => t.includes('Moved 2 items to Available'))).to.equal(true);

    // Select-all checkbox in Selected toggles all on and off
    selSelectAll.click();
    await el.updateComplete;
    expect(selSelectAll.checked).to.equal(true);
    selSelectAll.click();
    await el.updateComplete;
    expect(selSelectAll.checked).to.equal(false);

    // Move all left empties Selected
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-left"]')!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);
  });

  it('supports keyboard navigation (ArrowDown/Up/Home/End/Space/Shift+Space/Enter), dblclick, and per-pane search', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list label="Keyboard" searchable .items=${ITEMS}></lr-transfer-list>
    `);

    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;

    // Space checks alpha (index 0), ArrowDown moves to beta (1), ArrowDown to gamma (2), ArrowDown skips disabled delta (3) to epsilon (4)
    availList.focus();
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await el.updateComplete;
    expect(availList.getAttribute('aria-activedescendant')?.endsWith('-4')).to.equal(true);

    // Shift+Space range selects 0..4 (skipping disabled delta)
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', shiftKey: true, bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [aria-selected="true"]').length).to.equal(4);

    // ArrowUp skips disabled delta (3) back to gamma (2); Space toggles gamma off; Enter transfers gamma immediately!
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await el.updateComplete;
    expect(availList.getAttribute('aria-activedescendant')?.endsWith('-2')).to.equal(true);
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal(['gamma']);

    // Ignored modifier keys & defaultPrevented do not move or throw
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true }));
    const prevented = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    prevented.preventDefault();
    availList.dispatchEvent(prevented);
    expect(el.value).to.deep.equal(['gamma']);

    // Double-click in available pane transfers item immediately; dblclick on disabled item is a no-op
    const firstAvail = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"] [part="item"]')!;
    firstAvail.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal(['gamma', 'alpha']);

    const disabledAvail = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"] [aria-disabled="true"]')!;
    disabledAvail.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal(['gamma', 'alpha']);

    // Double-click and Enter in selected pane transfer items back to available
    const firstSel = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"] [part="item"]')!;
    firstSel.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal(['alpha']);

    selList.focus();
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);

    // Per-pane search matches label, description, group, and accented text without bubbling host input/change
    let hostInputFired = 0;
    let hostChangeFired = 0;
    el.addEventListener('input', () => {
      hostInputFired += 1;
    });
    el.addEventListener('change', () => {
      hostChangeFired += 1;
    });

    const availSearch = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="search-input"]')!;
    availSearch.value = 'resume';
    availSearch.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    availSearch.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(hostInputFired).to.equal(0);
    expect(hostChangeFired).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [part="item"]').length).to.equal(1);

    // Match by description
    availSearch.value = 'Fifth item';
    availSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [part="item"]').length).to.equal(1);

    // Match by group
    availSearch.value = 'Group A';
    availSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [part="item"]').length).to.equal(2);

    // Clear search button restores full list and focuses input
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="available-pane"] [part="search-clear"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [part="item"]').length).to.equal(5);
  });

  it('reorders selected items via buttons and Alt+ArrowUp/Down without emitting lr-transfer', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-transfer-list
          name="order"
          label="Ordered items"
          searchable
          reorderable
          .items=${ITEMS}
          .value=${['alpha', 'beta', 'gamma', 'epsilon']}
        ></lr-transfer-list>
      </form>
    `);
    const el = form.querySelector<LyraTransferList>('lr-transfer-list')!;

    let transferCount = 0;
    let changeCount = 0;
    el.addEventListener('lr-transfer', () => {
      transferCount += 1;
    });
    el.addEventListener('lr-change', () => {
      changeCount += 1;
    });

    const moveUp = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-up"]')!;
    const moveDown = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-down"]')!;
    const selItems = () =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="selected-list"] [part="item"]')];
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;

    // Initially nothing checked -> both reorder buttons disabled
    expect(moveUp().disabled).to.equal(true);
    expect(moveDown().disabled).to.equal(true);

    // Check beta (index 1) -> both enabled; move up -> ['beta', 'alpha', 'gamma', 'epsilon']
    selItems()[1]!.click();
    await el.updateComplete;
    expect(moveUp().disabled).to.equal(false);
    expect(moveDown().disabled).to.equal(false);

    moveUp().click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['beta', 'alpha', 'gamma', 'epsilon']);
    expect(new FormData(form).getAll('order')).to.deep.equal(['beta', 'alpha', 'gamma', 'epsilon']);
    expect(transferCount).to.equal(0);
    expect(changeCount).to.equal(1);
    expect(sinkTexts().some((t) => t.includes('Moved to position 1 of 4'))).to.equal(true);
    expect(moveUp().disabled).to.equal(true);

    // Check gamma too (multi-item reorder down -> announces Reordered 2 items)
    selItems()[2]!.click();
    await el.updateComplete;
    moveDown().click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['alpha', 'beta', 'epsilon', 'gamma']);
    expect(sinkTexts().some((t) => t.includes('Reordered 2 items'))).to.equal(true);

    // Keyboard Alt+ArrowUp moves checked items up; uncheck all then Alt+ArrowDown moves active item down
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal(['beta', 'alpha', 'gamma', 'epsilon']);

    // Uncheck both checked items
    selItems()[0]!.click();
    selItems()[2]!.click();
    await el.updateComplete;
    // Active index is now 2 (gamma); Alt+ArrowDown moves gamma to index 3
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal(['beta', 'alpha', 'epsilon', 'gamma']);

    // Active search in selected pane disables reorder buttons and blocks Alt+ArrowUp
    const selSearch = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="selected-pane"] [part="search-input"]')!;
    selItems()[0]!.click();
    selSearch.value = 'beta';
    selSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(moveUp().disabled).to.equal(true);
    expect(moveDown().disabled).to.equal(true);
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    expect(el.value).to.deep.equal(['beta', 'alpha', 'epsilon', 'gamma']);

    // Clear search and test boundary Alt+ArrowUp no-op when top item is already first
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="selected-pane"] [part="search-clear"]')!.click();
    await el.updateComplete;
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    expect(el.value).to.deep.equal(['beta', 'alpha', 'epsilon', 'gamma']);

    // Double-clicking one item while another item is checked preserves the other item's checked state
    const availItems = () =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="available-list"] [part="item"]')];
    // Move two back to available first: available is [gamma, delta(disabled), epsilon]
    el.value = ['beta', 'alpha'];
    await el.updateComplete;
    availItems()[0]!.click();
    availItems()[2]!.click();
    await el.updateComplete;
    availItems()[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [aria-selected="true"]').length).to.equal(1);

    // Same in selected pane: check both beta and alpha, double-click beta -> alpha remains checked
    selItems()[0]!.click();
    selItems()[1]!.click();
    await el.updateComplete;
    selItems()[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="selected-list"] [aria-selected="true"]').length).to.equal(1);

    // Programmatically updating items prunes removed/disabled checked entries while keeping surviving ones
    el.items = [
      { value: 'alpha', label: 'Alpha' },
      { value: 'gamma', label: 'Gamma', disabled: true },
      { value: 'epsilon', label: 'Epsilon' },
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="selected-list"] [aria-selected="true"]').length).to.equal(1);

    // Non-virtualized scroll event is a clean no-op
    const availViewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-pane"] [part="list-viewport"]')!;
    availViewport.dispatchEvent(new Event('scroll'));

    // Pane with only disabled items + empty pane keydown edge cases
    el.items = [{ value: 'only-disabled', label: 'Disabled Only', disabled: true }];
    el.value = [];
    await el.updateComplete;
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', ' ', 'Enter']) {
      availList.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    expect(el.value).to.deep.equal([]);

    // Empty selected list keydown + all-disabled selected Alt+ArrowUp
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    el.value = ['only-disabled'];
    await el.updateComplete;
    selList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    expect(el.value).to.deep.equal(['only-disabled']);
  });

  it('mirrors shuttle icons under RTL, stacks vertically at 320px with zero overflow, and honors reduced-motion & forced-colors', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 720px;">
        <lr-transfer-list label="Responsive" searchable .items=${ITEMS} .value=${['alpha']}></lr-transfer-list>
      </div>
    `);
    const el = container.querySelector<LyraTransferList>('lr-transfer-list')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
    const rightIcon = el.shadowRoot!.querySelector<HTMLElement>('[part~="move-selected-right"] [part="action-icon"]')!;
    const leftIcon = el.shadowRoot!.querySelector<HTMLElement>('[part~="move-selected-left"] [part="action-icon"]')!;

    // Wide LTR: horizontal actions column, right points right (none), left rotated 180deg
    expect(getComputedStyle(actions).flexDirection).to.equal('column');
    expect(getComputedStyle(rightIcon).transform).to.equal('none');
    expect(getComputedStyle(leftIcon).transform).to.not.equal('none');

    // Wide RTL: right icon mirrors horizontally via scaleX(-1)
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    expect(getComputedStyle(rightIcon).transform).to.not.equal('none');

    // Narrow 320px viewport: stacks vertically into 1 column, actions become row, arrows point vertically, zero overflow
    container.style.inlineSize = '320px';
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(getComputedStyle(actions).flexDirection).to.equal('row');
    expect(getComputedStyle(rightIcon).transform).to.not.equal('none');
    expect(base.scrollWidth <= base.clientWidth + 1).to.equal(true);

    // Narrow LTR 320px also stacks vertically with zero overflow
    el.removeAttribute('dir');
    await el.updateComplete;
    expect(getComputedStyle(actions).flexDirection).to.equal('row');
    expect(base.scrollWidth <= base.clientWidth + 1).to.equal(true);

    // Reduced motion via host attribute, ancestor scope, and media query
    el.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    expect(getComputedStyle(rightIcon).transitionProperty === 'none' || getComputedStyle(rightIcon).transitionDuration === '0s').to.equal(true);
    el.removeAttribute('data-lr-motion');
    const motionScope = el.parentElement!;
    motionScope.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    expect(getComputedStyle(rightIcon).transitionProperty === 'none' || getComputedStyle(rightIcon).transitionDuration === '0s').to.equal(true);
    motionScope.removeAttribute('data-lr-motion');

    await setReducedMotion('reduce');
    try {
      await el.updateComplete;
      expect(getComputedStyle(rightIcon).transitionProperty === 'none' || getComputedStyle(rightIcon).transitionDuration === '0s').to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }

    // Forced-colors active rendering
    if (!await enterForcedColors()) return;
    const swatch = document.createElement('div');
    swatch.style.cssText = 'forced-color-adjust: none; background-color: Highlight; color: HighlightText';
    container.append(swatch);
    try {
      await el.updateComplete;
      const active = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-active]')!;
      const description = active.querySelector<HTMLElement>('[part="item-description"]')!;
      const system = getComputedStyle(swatch);
      expect(getComputedStyle(active).backgroundColor).to.equal(system.backgroundColor);
      expect(getComputedStyle(description).color).to.equal(system.color);
      // The engine owns the contrast of its own Highlight pair; the assertions above pin its use.
      await expect(el).to.be.accessible({ ignoredRules: ['color-contrast'] });
    } finally {
      await setForcedColors('none');
    }
  });

  it('paints a checked row in the disabled system colors while the host or its fieldset is disabled', async function () {
    if (!await enterForcedColors()) return this.skip();
    try {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
        <lr-transfer-list label="Fields" .items=${[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]}></lr-transfer-list>
        <i style="forced-color-adjust: none; color: GrayText; background-color: Canvas"></i>
        <i style="forced-color-adjust: none; color: HighlightText; background-color: Highlight"></i>
      </fieldset>`);
      const el = fieldset.querySelector<LyraTransferList>('lr-transfer-list')!;
      await el.updateComplete;
      const row = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
      row().click();
      await el.updateComplete;
      const paint = (element: Element): string[] => [getComputedStyle(element).color, getComputedStyle(element).backgroundColor];
      const [disabled, enabled] = [...fieldset.querySelectorAll('i')].map(paint);
      const expectPaint = async (expected: string[], message: string): Promise<void> => {
        await waitUntil(() => {
          const box = row().querySelector('[part~="item-checkbox-checked"]');
          return box !== null && paint(box).join() === expected.join();
        }, message);
        expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="pane"]')!).opacity, message).to.equal('1');
      };
      await expectPaint(enabled!, 'enabled');
      el.disabled = true;
      await expectPaint(disabled!, 'disabled host');
      el.disabled = false;
      await expectPaint(enabled!, 'enabled again');
      fieldset.disabled = true;
      await expectPaint(disabled!, 'disabled fieldset');
      fieldset.disabled = false;
      await expectPaint(enabled!, 'enabled after the fieldset');
    } finally {
      await setForcedColors('none');
    }
  });

  it('covers pure model boundary conditions cleanly', () => {
    // Non-finite window inputs
    const nonVirt = computeVirtualWindow(50, 10, 200);
    expect(nonVirt.virtualized).to.equal(false);
    expect(nonVirt.endIndex).to.equal(50);

    const virt = computeVirtualWindow(200, Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, -5);
    expect(virt.virtualized).to.equal(true);
    expect(virt.startIndex).to.equal(0);
    expect(virt.totalHeightPx).to.equal(200 * VIRTUAL_ROW_HEIGHT);

    // computeScrollTopForIndex edge cases
    expect(computeScrollTopForIndex(-1, 80, DEFAULT_VIEWPORT_HEIGHT, 200)).to.equal(80);
    expect(computeScrollTopForIndex(200, 80, DEFAULT_VIEWPORT_HEIGHT, 200)).to.equal(80);
    expect(computeScrollTopForIndex(1, 200, DEFAULT_VIEWPORT_HEIGHT, 200)).to.equal(VIRTUAL_ROW_HEIGHT);
    expect(computeScrollTopForIndex(3, 80, DEFAULT_VIEWPORT_HEIGHT, 200)).to.equal(80);
    expect(computeScrollTopForIndex(15, 0, 200, 200)).to.equal(16 * VIRTUAL_ROW_HEIGHT - 200);

    // parseTransferValueAttribute edge cases (including >10,000 cap & commas-only)
    expect(parseTransferValueAttribute('   ')).to.deep.equal([]);
    expect(parseTransferValueAttribute(', , ,')).to.deep.equal([]);
    expect(parseTransferValueAttribute('a, , b, a, ')).to.deep.equal(['a', 'b']);
    const overLimitAttr = Array.from({ length: 10_005 }, (_, i) => `v${i}`).join(',');
    expect(parseTransferValueAttribute(overLimitAttr).length).to.equal(10_000);

    // normalizeTransferItems all-invalid non-empty array returns truncated empty catalog
    const allInvalid = normalizeTransferItems([null, { value: '', label: '' }]);
    expect(allInvalid.items.length).to.equal(0);
    expect(allInvalid.truncated).to.equal(true);
    expect(normalizeTransferValues(['', 123 as unknown as string])).to.deep.equal([]);

    // transferValues no-ops
    expect(transferValues(['a'], [], 'to-selected').moved).to.deep.equal([]);
    expect(transferValues(['a'], ['a'], 'to-selected').moved).to.deep.equal([]);
    expect(transferValues(['a'], ['missing'], 'to-available').moved).to.deep.equal([]);

    // reorder & canReorder edge cases including uncataloged values
    const catalog = normalizeTransferItems([
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B', disabled: true },
      { value: 'c', label: 'C' },
    ]);
    expect(canReorderSelectedValues([], new Set(['a']), 'up')).to.equal(false);
    expect(canReorderSelectedValues(catalog.items, new Set(['a']), 'up')).to.equal(false);
    expect(canReorderSelectedValues(catalog.items, new Set(['c']), 'down')).to.equal(false);
    expect(canReorderSelectedValues(catalog.items, new Set(['b']), 'up')).to.equal(false);

    const noOp = reorderSelectedValues(['a', 'unknown'], catalog, new Set(['a']), 'up');
    expect(noOp.changed).to.equal(false);

    const preservedUnknown = reorderSelectedValues(['a', 'c', 'unknown'], catalog, new Set(['c']), 'up');
    expect(preservedUnknown.changed).to.equal(true);
    expect(preservedUnknown.value).to.deep.equal(['c', 'a', 'unknown']);

    // applyRangeSelection with inverted indices & disabled skip
    const range = applyRangeSelection(catalog.items, new Set(), 2, 0);
    expect([...range]).to.deep.equal(['a', 'c']);

    // findNextEnabledIndex edge cases
    expect(findNextEnabledIndex([], 0, 1)).to.equal(-1);
    const allDisabled = normalizeTransferItems([{ value: 'x', label: 'X', disabled: true }]).items;
    expect(findNextEnabledIndex(allDisabled, -1, 1)).to.equal(-1);
    expect(findNextEnabledIndex(allDisabled, 0, 1)).to.equal(-1);
    expect(findNextEnabledIndex(catalog.items, 0, -1)).to.equal(0);
    expect(findNextEnabledIndex(catalog.items, 5, -1)).to.equal(2);
  });
});

it('ranges, jumps and reveals rows by keyboard in the selected pane, even while it has no layout', async () => {
  const items = Array.from({ length: 300 }, (_, index) => ({ value: `v${index}`, label: `Item ${index}` }));
  const el = await fixture<LyraTransferList>(html`<lr-transfer-list label="Large" .items=${items}
    .value=${items.map(item => item.value)}></lr-transfer-list>`);
  const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
  const press = async (key: string, shiftKey = false) => {
    list.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
    await el.updateComplete;
  };
  await press('Home');
  await press(' ');
  await press('ArrowDown');
  await press('ArrowDown');
  await press(' ', true);
  expect(list.querySelectorAll('[part="item"][aria-selected="true"]').length).to.equal(3);
  el.style.display = 'none';
  await press('End');
  el.style.display = '';
  await el.updateComplete;
  const positions = [...list.querySelectorAll('[part="item"]')].map(row => Number(row.getAttribute('aria-posinset')));
  expect(positions.includes(300)).to.equal(true);
});

it('repairs focus on shuttle transfers, reorder bounds, and emptying a pane, and formats localized reorder indices', async () => {
  const el = await fixture<LyraTransferList>(html`
    <lr-transfer-list
      label="Roles"
      reorderable
      .items=${[
        { value: 'a', label: 'Alpha' },
        { value: 'b', label: 'Beta' },
      ]}
    ></lr-transfer-list>
  `);
  await el.updateComplete;

  // 1. Shuttle transfer disables move-selected-right -> focus stays inside host (never document.body).
  el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"] [part="item"]')!.click();
  await el.updateComplete;
  const moveSelRight = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-selected-right"]')!;
  moveSelRight.focus();
  moveSelRight.click();
  await el.updateComplete;
  expect(moveSelRight.disabled).to.equal(true);
  expect(document.activeElement === el).to.equal(true);
  expect(el.shadowRoot!.activeElement !== null).to.equal(true);

  // 2. Pressing Enter on the last visible item in available-list empties Available -> focus repairs to selected-list.
  const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
  availList.focus();
  availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="available-pane"] [part="list-viewport"]')?.hidden).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.include('selected-list');

  // 3. Reordering via move-up to index 0 disables move-up -> focus repairs to move-down, with locale-formatted announcement.
  el.locale = 'en-u-nu-arab';
  await el.updateComplete;
  const selRows = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="selected-list"] [part="item"]');
  selRows[1]!.click();
  await el.updateComplete;
  const moveUp = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-up"]')!;
  moveUp.focus();
  moveUp.click();
  await el.updateComplete;
  expect(moveUp.disabled).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.include('move-down');
  const polite = sinkTexts('polite').join(' ');
  const arabFormat = getNumberFormat('en-u-nu-arab');
  expect(polite).to.include(arabFormat.format(1));
  expect(polite).to.include(arabFormat.format(2));

  // Checked rows expose canonical item-checkbox-checked alongside the legacy item-checkbox--checked alias.
  const checkedBox = selRows[0]!.querySelector<HTMLElement>('[part~="item-checkbox"]')!;
  const uncheckedBox = selRows[1]!.querySelector<HTMLElement>('[part~="item-checkbox"]')!;
  expect(checkedBox.getAttribute('part')!.split(/\s+/)).to.include('item-checkbox-checked');
  expect(checkedBox.getAttribute('part')!.split(/\s+/)).to.include('item-checkbox--checked');
  expect(uncheckedBox.getAttribute('part')!.split(/\s+/)).to.not.include('item-checkbox-checked');
  expect(uncheckedBox.getAttribute('part')!.split(/\s+/)).to.not.include('item-checkbox--checked');

  // Forced colors keeps unchecked item-checkbox distinct from raw surface tokens on active rows.
  if (await enterForcedColors()) {
    try {
      const selItem = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"] [part="item"][data-active]')!;
      const cb = selItem.querySelector<HTMLElement>('[part~="item-checkbox"]')!;
      const probe = document.createElement('span');
      probe.style.color = 'HighlightText';
      document.body.append(probe);
      const highlightText = getComputedStyle(probe).color;
      probe.style.color = 'CanvasText';
      const canvasText = getComputedStyle(probe).color;
      probe.remove();
      expect(highlightText).to.not.equal(canvasText);
      expect(getComputedStyle(cb).borderTopColor).to.equal(highlightText);
    } finally {
      await setForcedColors('none');
    }
  }
});

it('delegates item click and dblclick through the list container for nested targets while ignoring headers, gaps, and disabled rows', async () => {
  const el = await fixture<LyraTransferList>(html`
    <lr-transfer-list
      label="Delegated items"
      .items=${[
        { value: 'a', label: 'Alpha', description: 'First', group: 'G1' },
        { value: 'b', label: 'Beta', description: 'Disabled', group: 'G1', disabled: true },
        { value: 'c', label: 'Gamma', description: 'Third', group: 'G2' },
      ]}
    ></lr-transfer-list>
  `);
  await el.updateComplete;
  const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
  const groupLabel = availList.querySelector<HTMLElement>('[part="group-label"]')!;
  const rows = [...availList.querySelectorAll<HTMLElement>('[part="item"]')];

  // Clicking/double-clicking list background or group headers is a clean no-op.
  availList.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  groupLabel.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  groupLabel.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.value).to.deep.equal([]);
  expect(availList.querySelectorAll('[part="item"][aria-selected="true"]').length).to.equal(0);

  // Clicking nested label inside enabled row toggles selection via container delegation.
  rows[0]!.querySelector<HTMLElement>('[part="item-label"]')!.click();
  await el.updateComplete;
  expect(rows[0]!.getAttribute('aria-selected')).to.equal('true');

  // Clicking nested description inside a disabled row moves active focus without checking it, and dblclick does not transfer.
  const disabledDesc = rows[1]!.querySelector<HTMLElement>('[part="item-description"]')!;
  disabledDesc.click();
  await el.updateComplete;
  expect(rows[1]!.getAttribute('aria-selected')).to.equal('false');
  disabledDesc.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.value).to.deep.equal([]);

  // Double-clicking nested label inside an enabled row transfers it to Selected.
  rows[2]!.querySelector<HTMLElement>('[part="item-label"]')!.dispatchEvent(
    new MouseEvent('dblclick', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect(el.value).to.deep.equal(['c']);

  // Double-clicking nested checkbox inside the Selected pane transfers it back.
  const selRow = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"] [part="item"]')!;
  selRow.querySelector<HTMLElement>('[part~="item-checkbox"]')!.dispatchEvent(
    new MouseEvent('dblclick', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect(el.value).to.deep.equal([]);
});
