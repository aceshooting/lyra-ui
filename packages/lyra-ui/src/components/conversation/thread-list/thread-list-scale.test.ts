import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-thread-list.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import type { LyraVirtualList, LyraVirtualListIndexedSource } from '../../lr-virtual-list.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('keeps all 10000 admitted threads addressable after structural group rows are added', async () => {
  const host = await fixture<LyraThreadList>(html`<lr-thread-list style="height:240px"
    .threads=${Array.from({ length: 10000 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
    active-conversation-id="t9999"
  ></lr-thread-list>`);
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  for (let i = 0; i < 6; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }
  const source = list.source ?? list.items;
  const count = Array.isArray(source) ? source.length : (source as LyraVirtualListIndexedSource).count;
  const last = (Array.isArray(source) ? source[count - 1] : (source as LyraVirtualListIndexedSource).itemAt(count - 1)) as { thread?: { id: string } };
  recordScaleMeasurement('lr-thread-list', 'n=10000 grouped admission', { admitted: host.threads.length, addressable: count, mountedRows: list.shadowRoot!.querySelectorAll('[part="row"]').length });
  expect(last.thread?.id).to.equal('t9999');
  list.scrollToIndex(count - 1, { align: 'end', behavior: 'auto' });
  for (let i = 0; i < 6; i++) { await list.updateComplete; await nextFrame(); }
  expect(list.shadowRoot!.querySelector('[data-row-key="string:thread:t9999"]') !== null).to.equal(true);
});

it('refreshes the derived indexed group model when a keyless update coalesces with a property', async () => {
  let group = 'before';
  const host = await fixture<LyraThreadList>(html`<lr-thread-list grouping="custom"
    .groupBy=${() => group}
    .threads=${Array.from({ length: 10000 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
  ></lr-thread-list>`);
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  await list.updateComplete;
  expect((list.source as LyraVirtualListIndexedSource).keyAt!(0)).to.equal('group:before');
  group = 'after';
  host.size = 's';
  host.requestUpdate();
  await host.updateComplete;
  await list.updateComplete;
  expect((list.source as LyraVirtualListIndexedSource).keyAt!(0)).to.equal('group:after');
});

it('keeps every admitted thread reachable when each has its own structural heading', async () => {
  const host = await fixture<LyraThreadList>(html`<lr-thread-list style="height:240px" grouping="custom"
    .groupBy=${(thread: { id: string }) => thread.id}
    .threads=${Array.from({ length: 10000 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
  ></lr-thread-list>`);
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  await list.updateComplete;
  const source = list.source as LyraVirtualListIndexedSource;
  expect(source.count).to.equal(20000);
  expect(source.indexOfKey!('thread:t9999')).to.equal(19999);
  list.scrollToIndex(19999, { align: 'end', behavior: 'auto' });
  for (let i = 0; i < 8; i++) { await list.updateComplete; await nextFrame(); }
  const row = list.shadowRoot!.querySelector<HTMLElement>('lr-conversation-item[conversation-id="t9999"]')!;
  expect(row !== null).to.equal(true);
  let selected = '';
  host.addEventListener('lr-select', event => { selected = event.detail.conversationId; });
  row.shadowRoot!.querySelector<HTMLButtonElement>('[part="select-button"]')!.click();
  expect(selected).to.equal('t9999');
  expect(list.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.lessThan(40);
});

it('retains indexed groups and measurements during a render-only parent update', async () => {
  const host = await fixture<LyraThreadList>(html`<lr-thread-list style="height:240px" grouping="custom" sticky-groups
    .groupBy=${(thread: { id: string }) => thread.id}
    .threads=${Array.from({ length: 10000 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
  ></lr-thread-list>`);
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  for (let i = 0; i < 8; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }
  const source = list.source;
  const seam = list as unknown as { recomputeGroups(): void; measuredHeights: Map<string, number> };
  const recomputeGroups = seam.recomputeGroups;
  const clear = seam.measuredHeights.clear;
  let groupPasses = 0, measurementClears = 0;
  seam.recomputeGroups = function () { groupPasses++; recomputeGroups.call(this); };
  seam.measuredHeights.clear = function () { measurementClears++; clear.call(this); };
  try {
    host.label = 'New accessible label';
    await host.updateComplete;
    await list.updateComplete;
    await nextFrame();
    expect(list.source === source).to.equal(true);
    expect(groupPasses).to.equal(0);
    expect(measurementClears).to.equal(0);
    recordScaleMeasurement('lr-thread-list', 'n=10000 structural groups render-only refresh', { groupPasses, measurementClears });
  } finally {
    seam.recomputeGroups = recomputeGroups;
    seam.measuredHeights.clear = clear;
  }
  host.withoutRename = true;
  await host.updateComplete;
  await list.updateComplete;
  const row = list.shadowRoot!.querySelector<HTMLElement & { withoutRename: boolean }>('lr-conversation-item')!;
  expect(row.withoutRename).to.equal(true);
});

it('recycles built-in conversation-item rows across scroll windows without dropping list roles', async () => {
  const host = await fixture<LyraThreadList>(html`<lr-thread-list style="height:240px" grouping="none"
    .threads=${Array.from({ length: 400 }, (_, i) => ({
      id: `t${i}`,
      title: `Thread ${i}`,
      excerpt: `Excerpt ${i}`,
    }))}
  ></lr-thread-list>`);
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  for (let i = 0; i < 6; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }
  const initialItems = new Set(list.shadowRoot!.querySelectorAll<HTMLElement>('lr-conversation-item'));
  expect(initialItems.size).to.be.greaterThan(0);
  expect(list.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('list');
  expect(list.shadowRoot!.querySelector('[part="row"]')!.getAttribute('role')).to.equal('listitem');

  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  for (let i = 0; i < 6; i++) { await list.updateComplete; await nextFrame(); }
  const scrolledItems = [...list.shadowRoot!.querySelectorAll<HTMLElement & { conversationId: string }>('lr-conversation-item')];
  expect(scrolledItems.length).to.be.greaterThan(0);
  expect(scrolledItems.every(item => item.conversationId !== 't0')).to.equal(true);
  const reused = scrolledItems.filter(item => initialItems.has(item));
  expect(reused.length).to.be.greaterThan(0);

  let selected = '';
  host.addEventListener('lr-select', event => { selected = event.detail.conversationId; });
  const target = reused[0]!;
  target.shadowRoot!.querySelector<HTMLButtonElement>('[part="select-button"]')!.click();
  expect(selected).to.equal(target.conversationId);
  expect(list.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('list');
});

it('isolates caller DOM state whenever a row render hook is set or added dynamically', async () => {
  const host = await fixture<LyraThreadList>(html`<lr-thread-list style="height:240px" grouping="none"
    .threads=${Array.from({ length: 300 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
  ></lr-thread-list>`);
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  for (let i = 0; i < 6; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }

  host.renderRowContent = thread => html`<details><summary>${thread.title}</summary></details>`;
  await host.updateComplete;
  await list.updateComplete;
  await nextFrame();
  const details = list.shadowRoot!.querySelector<HTMLDetailsElement>('details')!;
  expect(details !== null).to.equal(true);
  details.open = true;

  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  for (let i = 0; i < 6; i++) { await list.updateComplete; await nextFrame(); }
  expect(list.shadowRoot!.querySelectorAll('details[open]').length).to.equal(0);
});

it('does not leak rename draft text across conversations when rows are recycled on scroll out and back', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div>
    <button id="outside" type="button">Outside</button>
    <lr-thread-list style="height:240px" grouping="none"
      .threads=${Array.from({ length: 400 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
    ></lr-thread-list>
  </div>`);
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  const host = wrap.querySelector<LyraThreadList>('lr-thread-list')!;
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const settle = async () => {
    for (let i = 0; i < 6; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }
  };
  await settle();
  const initialItems = new Set(list.shadowRoot!.querySelectorAll<LyraConversationItem>('lr-conversation-item'));
  const renames: Array<{ conversationId: string; label: string }> = [];
  host.addEventListener('lr-thread-rename', event => renames.push(event.detail));

  // Part 1: focused rename stays pinned to t0 while distant rows recycle cleanly.
  const t0 = host.itemElement('t0')!;
  t0.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await t0.updateComplete;
  const input0 = t0.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  input0.value = 'Unsaved t0 draft';
  input0.dispatchEvent(new Event('input', { bubbles: true }));
  await t0.updateComplete;

  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  const distant1 = [...list.shadowRoot!.querySelectorAll<LyraConversationItem>('lr-conversation-item')]
    .filter(item => item.conversationId !== 't0');
  expect(distant1.length).to.be.greaterThan(0);
  expect(distant1.some(item => initialItems.has(item))).to.equal(true);
  for (const item of distant1) {
    expect(item.shadowRoot!.querySelector('[part="label-input"]') === null).to.equal(true);
    expect(item.label).to.not.equal('Unsaved t0 draft');
  }
  expect(renames.length).to.equal(0);

  list.scrollContainer!.scrollTop = 0;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  expect(host.itemElement('t0')!.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')?.value)
    .to.equal('Unsaved t0 draft');

  // Part 2: unfocused rename element recycled on scroll cancels cleanly without leaking draft text.
  outside.focus();
  await t0.updateComplete;
  const t1 = host.itemElement('t1')!;
  t1.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await t1.updateComplete;
  const input1 = t1.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  input1.value = 'Stale t1 draft';
  input1.dispatchEvent(new Event('input', { bubbles: true }));
  // Move focus out synchronously before scrolling so t1's DOM element enters the recycle pool.
  outside.focus();
  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  expect(t1.isConnected).to.equal(true);
  expect(t1.conversationId).to.not.equal('t1');
  expect(t1.shadowRoot!.querySelector('[part="label-input"]') === null).to.equal(true);
  expect(t1.label).to.not.equal('Stale t1 draft');
  expect(renames.every(entry => entry.conversationId === 't0' || entry.conversationId === 't1')).to.equal(true);
  // Opening rename on the recycled element seeds from the new conversation's own label.
  t1.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await t1.updateComplete;
  expect(t1.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')?.value).to.equal(t1.label);
  outside.focus();
  list.scrollContainer!.scrollTop = 0;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  expect(host.itemElement('t1')!.shadowRoot!.querySelector('[part="label-input"]') === null).to.equal(true);
});

it('does not leak an open row menu across conversations when scrolling out and back', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div>
    <button id="outside" type="button">Outside</button>
    <lr-thread-list style="height:240px" grouping="none"
      .threads=${Array.from({ length: 400 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
      .renderActions=${(thread: { id: string }) => html`
        <lr-dropdown data-row-menu=${thread.id}>
          <button slot="trigger" type="button">Actions</button>
          <lr-menu><lr-menu-item value="archive">Archive</lr-menu-item></lr-menu>
        </lr-dropdown>
      `}
    ></lr-thread-list>
  </div>`);
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  const host = wrap.querySelector<LyraThreadList>('lr-thread-list')!;
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const settle = async () => {
    for (let i = 0; i < 6; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }
  };
  await settle();

  const t0 = host.itemElement('t0')!;
  const dropdown0 = t0.querySelector<LyraDropdown>('lr-dropdown')!;
  await dropdown0.show();
  await waitUntil(() => dropdown0.open && t0.shadowRoot!.querySelector('[part~="base-menu-open"]') !== null);

  // Move focus outside so t0 leaves the window on scroll.
  outside.focus();
  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  const distant = [...list.shadowRoot!.querySelectorAll<LyraConversationItem>('lr-conversation-item')];
  expect(distant.length).to.be.greaterThan(0);
  expect(distant.every(item => item.conversationId !== 't0')).to.equal(true);
  for (const item of distant) {
    const dd = item.querySelector<LyraDropdown>('lr-dropdown');
    expect(dd?.open ?? false).to.equal(false);
    expect(item.shadowRoot!.querySelector('[part~="base-menu-open"]') === null).to.equal(true);
  }

  list.scrollContainer!.scrollTop = 0;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  const t0Back = host.itemElement('t0')!;
  expect(t0Back.querySelector<LyraDropdown>('lr-dropdown')?.open ?? false).to.equal(false);
  expect(t0Back.shadowRoot!.querySelector('[part~="base-menu-open"]') === null).to.equal(true);
});

it('keeps keyboard focus and active state bound to their own conversation across recycled scroll out and back', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div>
    <button id="outside" type="button">Outside</button>
    <lr-thread-list style="height:240px" grouping="none" active-conversation-id="t0"
      .threads=${Array.from({ length: 400 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}
    ></lr-thread-list>
  </div>`);
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  const host = wrap.querySelector<LyraThreadList>('lr-thread-list')!;
  const list = host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const settle = async () => {
    for (let i = 0; i < 6; i++) { await host.updateComplete; await list.updateComplete; await nextFrame(); }
  };
  await settle();

  const initialItems = new Set(list.shadowRoot!.querySelectorAll<LyraConversationItem>('lr-conversation-item'));
  const t0 = host.itemElement('t0')!;
  const selectBtn0 = t0.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
  expect(t0.active).to.equal(true);
  expect(selectBtn0.getAttribute('aria-current')).to.equal('true');
  expect(t0.shadowRoot!.querySelector('[part="active-indicator"]') !== null).to.equal(true);

  // Keyboard focus stays pinned to t0 while other rows recycle on scroll out and back.
  await focusByKeyboard(selectBtn0);
  expect(t0.matches(':focus-within')).to.equal(true);
  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  const distantFocused = [...list.shadowRoot!.querySelectorAll<LyraConversationItem>('lr-conversation-item')]
    .filter(item => item.conversationId !== 't0');
  expect(distantFocused.some(item => initialItems.has(item))).to.equal(true);
  for (const item of distantFocused) {
    expect(item.matches(':focus-within')).to.equal(false);
    expect(item.active).to.equal(false);
    expect(item.shadowRoot!.querySelector('[part="select-button"]')?.getAttribute('aria-current')).to.equal('false');
    expect(item.shadowRoot!.querySelector('[part="active-indicator"]') === null).to.equal(true);
  }
  expect(t0.matches(':focus-within')).to.equal(true);

  list.scrollContainer!.scrollTop = 0;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  expect(host.itemElement('t0')!.matches(':focus-within')).to.equal(true);
  expect(host.itemElement('t0')!.active).to.equal(true);

  // Unfocused active row t0 actually recycles on scroll out without carrying active or focus to another conversation.
  outside.focus();
  list.scrollContainer!.scrollTop = 6000;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  expect(t0.isConnected).to.equal(true);
  expect(t0.conversationId).to.not.equal('t0');
  expect(t0.active).to.equal(false);
  expect(t0.matches(':focus-within')).to.equal(false);
  expect(t0.shadowRoot!.querySelector('[part="active-indicator"]') === null).to.equal(true);
  expect(t0.shadowRoot!.querySelector('[part="select-button"]')?.getAttribute('aria-current')).to.equal('false');
  for (const row of list.renderedRows) {
    expect(row.getAttribute('aria-current')).to.equal('false');
  }

  list.scrollContainer!.scrollTop = 0;
  list.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle();
  const t0Restored = host.itemElement('t0')!;
  expect(t0Restored.active).to.equal(true);
  expect(t0Restored.matches(':focus-within')).to.equal(false);
  expect(t0Restored.shadowRoot!.querySelector('[part="active-indicator"]') !== null).to.equal(true);
  expect(t0Restored.shadowRoot!.querySelector('[part="select-button"]')?.getAttribute('aria-current')).to.equal('true');
});
