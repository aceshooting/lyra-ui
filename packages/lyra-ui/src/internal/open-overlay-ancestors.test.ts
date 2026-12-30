import { expect, fixture, html, waitUntil, oneEvent } from '@open-wc/testing';
import { acquireOpenOverlayAncestors, OPEN_OVERLAY_ANCESTOR_SELECTOR } from './open-overlay-ancestors.js';
import { activateNonmodalOverlay } from './nonmodal-overlay-manager.js';
import { activateOverlay } from './overlay-manager.js';
import { adoptStyles } from './adopted-styles.js';
import { raiseWhileOverlayOpen } from './open-overlay-raise.styles.js';
import { tag } from './prefix.js';
import { focusAfterPointer, focusByKeyboard } from '../../test/wtr-focus.js';
import '../components/lr-table.js';
import '../components/lr-virtual-list.js';
import '../components/lr-color-picker.js';
import '../components/lr-tooltip.js';
import type { LyraTable, TableColumn } from '../components/lr-table.js';
import type { LyraVirtualList } from '../components/lr-virtual-list.js';
import type { LyraColorPicker } from '../components/lr-color-picker.js';
import type { LyraTooltip } from '../components/lr-tooltip.js';

it('routes Escape through the new document when a connected host keeps its overlay', async () => {
  const box = await fixture<HTMLElement>(html`<div><iframe></iframe><lr-table aria-label="Items"></lr-table></div>`);
  const frame = box.querySelector('iframe')!;
  await waitUntil(() => frame.contentDocument?.readyState === 'complete');
  const other = frame.contentDocument!;
  const host = box.querySelector<LyraTable>('lr-table')!;
  await host.updateComplete;
  let escapes = 0;
  const entry = activateNonmodalOverlay({ host, panel: () => host, onEscape: () => { escapes++; }, restoreFocusTo: null });
  const escape = (doc: Document) => doc.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
  );
  try {
    other.body.append(host);
    await host.updateComplete;
    escape(document);
    expect(escapes).to.equal(0);
    escape(other);
    expect(escapes).to.equal(1);
    box.append(host);
    await host.updateComplete;
    escape(other);
    expect(escapes).to.equal(1);
    escape(document);
    expect(escapes).to.equal(2);
  } finally {
    entry.deactivate({ restoreFocus: false });
  }
});

it('keeps the focus inside a panel above an open modal when moveBefore() moves the panel', async function () {
  if (!('moveBefore' in Element.prototype)) this.skip();
  const box = await fixture<HTMLElement>(html`<div><div><button>In the modal</button></div>
    <lr-table aria-label="Items"></lr-table><span></span></div>`);
  const [modal, host, end] = [...box.children] as [HTMLElement, LyraTable, HTMLElement];
  await host.updateComplete;
  const button = host.shadowRoot!.appendChild(document.createElement('button'));
  const below = activateOverlay({ host: modal, panel: () => modal, onEscape: () => {}, restoreFocusTo: null });
  const above = activateNonmodalOverlay({ host, panel: () => host, onEscape: () => {}, restoreFocusTo: null });
  try {
    // The modal below handles the Tab key, so a press gives the panel the focus.
    await focusAfterPointer(button, modal);
    expect(host.shadowRoot!.activeElement === button, 'the panel has the focus before the move').to.equal(true);
    const inert: boolean[] = [];
    const observer = new MutationObserver(records => { for (const record of records) inert.push(record.oldValue !== null); });
    observer.observe(host, { attributeFilter: ['inert'], attributeOldValue: true });
    (box as unknown as { moveBefore(node: Node, child: Node | null): void }).moveBefore(host, end.nextSibling);
    expect(end.nextElementSibling === host, 'the panel moved').to.equal(true);
    expect(host.shadowRoot!.activeElement === button, 'the focus stays in the panel').to.equal(true);
    await host.updateComplete;
    observer.disconnect();
    expect(inert, 'the panel is never inert').to.deep.equal([]);
    expect([modal.inert, host.inert, above.isTopmost()]).to.deep.equal([false, false, true]);
  } finally {
    above.deactivate({ restoreFocus: false });
    below.deactivate({ restoreFocus: false });
  }
});

describe('raising only the box with an open overlay', () => {
  for (const [name, attribute, value] of [
    ...['dropdown', 'popover', 'select', 'combobox'].map(name => [tag(name), 'open', ''] as const),
    ['span', 'data-lr-open-overlay-descendant', 'open'] as const,
  ]) {
    it(`tracks ${name}[${attribute}] independently of focus and other overlays`, async () => {
      // Keep the tags unregistered so opening a component cannot set a second marker or move focus.
      const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Overlay markup"></iframe>`);
      const doc = frame.contentDocument!;
      const root = doc.body.attachShadow({ mode: 'open' });
      adoptStyles(root, raiseWhileOverlayOpen('.layer', '9', '3').cssText);
      const box = doc.createElement('div');
      box.className = 'layer';
      box.style.position = 'relative';
      const other = box.cloneNode() as HTMLElement;
      root.append(box, other);
      const overlay = box.appendChild(doc.createElement('div')).appendChild(doc.createElement(name));
      const details = other.appendChild(doc.createElement('details'));
      details.open = true;
      details.setAttribute('data-lr-open-overlay-descendant', 'author');
      const layer = (element: HTMLElement) => doc.defaultView!.getComputedStyle(element).zIndex;
      expect(layer(box), 'closed').to.equal('auto');
      overlay.setAttribute(attribute, value);
      expect(layer(box), 'open').to.equal('9');
      expect(layer(other), 'unrelated open details').to.equal('auto');
      overlay.removeAttribute(attribute);
      expect(layer(box), 'closed again').to.equal('auto');
    });
  }
});

describe('open overlay shadow ancestry', () => {
  it('marks the overlay host itself and restores or removes its attribute on release', async () => {
    const plain = await fixture<HTMLElement>(html`<div><button id="plain">Plain</button><button id="authored" data-lr-open-overlay-descendant="author">Authored</button></div>`);
    const target = plain.querySelector<HTMLElement>('#plain')!;
    const authored = plain.querySelector<HTMLElement>('#authored')!;

    const first = acquireOpenOverlayAncestors(target);
    const second = acquireOpenOverlayAncestors(target);
    expect(target.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    first();
    expect(target.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR), 'refcounting retains the host mark until the final release').to.equal(true);
    second();
    expect(target.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);

    const releaseAuthored = acquireOpenOverlayAncestors(authored);
    expect(authored.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    releaseAuthored();
    expect(authored.getAttribute('data-lr-open-overlay-descendant')).to.equal('author');
  });

  it('counts shared closed-shadow boundaries and restores preexisting attributes exactly', async () => {
    const outer = await fixture<HTMLElement>(html`<div data-lr-open-overlay-descendant="author"></div>`);
    const inner = document.createElement('div');
    outer.attachShadow({ mode: 'closed' }).append(inner);
    const root = inner.attachShadow({ mode: 'closed' });
    const first = document.createElement('button');
    const second = document.createElement('button');
    root.append(first, second);
    const releaseFirst = acquireOpenOverlayAncestors(first);
    const releaseSecond = acquireOpenOverlayAncestors(second);
    expect(outer.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    expect(inner.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    expect(first.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    expect(second.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    releaseFirst();
    releaseFirst();
    expect(inner.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR), 'idempotent release retains the other owner').to.equal(true);
    expect(first.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    releaseSecond();
    expect(outer.getAttribute('data-lr-open-overlay-descendant')).to.equal('author');
    expect(inner.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(second.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
  });

  it('preserves later external writes and exposes slotted ownership at its slot boundary', async () => {
    const host = await fixture<HTMLElement>(html`<div><button>Open</button></div>`);
    const slot = document.createElement('slot');
    host.attachShadow({ mode: 'open' }).append(slot);
    const button = host.querySelector('button')!;
    const release = acquireOpenOverlayAncestors(button);
    expect(button.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    expect(slot.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    expect(host.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    host.setAttribute('data-lr-open-overlay-descendant', 'changed');
    release();
    expect(host.getAttribute('data-lr-open-overlay-descendant')).to.equal('changed');
    expect(slot.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(button.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
  });

  it('transfers slot ownership when an open surface is reassigned without disconnecting', async () => {
    const host = await fixture<HTMLElement>(html`<div><button>Open</button></div>`);
    const first = document.createElement('slot');
    const second = document.createElement('slot');
    second.name = 'other';
    host.attachShadow({ mode: 'open' }).append(first, second);
    const button = host.querySelector('button')!;
    const release = acquireOpenOverlayAncestors(button);
    expect(first.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    expect(button.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    button.slot = 'other';
    await waitUntil(() => second.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR), 'the new slot owns the overlay');
    expect(first.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(button.matches(OPEN_OVERLAY_ANCESTOR_SELECTOR)).to.equal(true);
    release();
    const reassigned = oneEvent(first, 'slotchange');
    button.slot = '';
    await reassigned;
    expect(first.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(second.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(host.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(button.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
  });

  it('raises a sticky table cell for non-hardcoded overlays without relying on focus-within', async () => {
    interface Row { id: string; name: string }
    const rows: Row[] = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }];
    const columns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (row) => row.name },
      {
        key: 'picker',
        label: 'Color',
        sticky: 'end',
        cell: (row) => html`<lr-color-picker label=${`Color ${row.id}`} value="#336699"></lr-color-picker>`,
      },
    ];
    const wrapper = await fixture<HTMLElement>(html`<div>
      <button id="outside" type="button">Outside</button>
      <lr-table aria-label="Colors" .columns=${columns} .rows=${rows}></lr-table>
    </div>`);
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const table = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
    await table.updateComplete;
    const stickyCells = [...table.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"][data-sticky]')];
    const firstCell = stickyCells[0]!;
    const picker = firstCell.querySelector<LyraColorPicker>('lr-color-picker')!;
    await picker.updateComplete;
    const popoverLayer = getComputedStyle(firstCell).getPropertyValue('--lr-layer-popover').trim();
    const contentLayer = getComputedStyle(firstCell).getPropertyValue('--lr-layer-content').trim();

    await focusByKeyboard(outside);
    expect(getComputedStyle(firstCell).zIndex).to.equal(contentLayer);

    picker.show();
    await picker.updateComplete;
    await focusByKeyboard(outside);
    expect(picker.getAttribute('data-lr-open-overlay-descendant')).to.equal('open');
    expect(getComputedStyle(firstCell).zIndex).to.equal(popoverLayer);

    picker.hide();
    await picker.updateComplete;
    await focusByKeyboard(outside);
    expect(picker.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(getComputedStyle(firstCell).zIndex).to.equal(contentLayer);
  });

  it('raises a virtual-list row for non-hardcoded overlays without relying on focus-within', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <button id="outside" type="button">Outside</button>
      <lr-virtual-list
        row-height="44"
        .items=${['1', '2', '3']}
        .renderItem=${(item: string) => html`<lr-tooltip content=${`Tip ${item}`} trigger="manual"><button type="button">Info ${item}</button></lr-tooltip>`}
        .keyFunction=${(item: string) => item}
      ></lr-virtual-list>
    </div>`);
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const list = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
    list.style.setProperty('--lr-virtual-list-height', '160px');
    await list.updateComplete;
    await waitUntil(() => list.shadowRoot!.querySelectorAll('[part="row"]').length >= 2);

    const rows = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
    const firstRow = rows[0]!;
    const tooltip = firstRow.querySelector<LyraTooltip>('lr-tooltip')!;
    await tooltip.updateComplete;
    const contentLayer = getComputedStyle(firstRow).getPropertyValue('--lr-layer-content').trim();

    await focusByKeyboard(outside);
    expect(getComputedStyle(firstRow).zIndex).to.equal('auto');

    await tooltip.show();
    await tooltip.updateComplete;
    expect(tooltip.getAttribute('data-lr-open-overlay-descendant')).to.equal('open');
    expect(getComputedStyle(firstRow).zIndex).to.equal(contentLayer);
    expect(getComputedStyle(rows[1]!).zIndex).to.equal('auto');

    await tooltip.hide();
    await tooltip.updateComplete;
    expect(tooltip.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
    expect(getComputedStyle(firstRow).zIndex).to.equal('auto');
  });
});
