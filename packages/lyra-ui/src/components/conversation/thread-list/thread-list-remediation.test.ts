import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { registerLyraLocale } from '../../../localization.js';
import type { LyraSourceRecord } from '../../../data-sources.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import '../../lr-thread-list.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraChatThread, ThreadListSource } from './thread-list.class.js';

it('treats an explicitly empty slot attribute as default thread content', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list><lr-conversation-item slot="" label="Thread"></lr-conversation-item></lr-thread-list>`);
  const item = el.querySelector('lr-conversation-item')!;
  await waitUntil(() => item.getAttribute('role') === 'listitem', 'default slotted thread should belong to the list');
  expect(el.shadowRoot!.querySelector('[part="list"]')?.getAttribute('role')).to.equal('list');
  item.setAttribute('slot', 'empty');
  await waitUntil(() => item.getAttribute('role') === null, 'moving out of default slot should release its generated role');
  const parent = el.parentElement!;
  el.remove();
  item.setAttribute('slot', '');
  parent.append(el);
  await el.updateComplete;
  await waitUntil(() => item.getAttribute('role') === 'listitem');
});

it('keeps row focus/blur and internal list events inside the component', async () => {
  const wrapper = await fixture(html`<div><lr-thread-list .threads=${[{ id: 'a', title: 'A' }]}></lr-thread-list></div>`);
  const el = wrapper.querySelector('lr-thread-list') as LyraThreadList;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => el.itemElement('a') !== null);
  const leaked: string[] = [];
  const names = ['focus', 'blur', 'lr-visible-range-change', 'lr-load-more', 'lr-virtual-scroll'];
  for (const name of names) wrapper.addEventListener(name, () => leaked.push(name));
  for (const name of names.slice(0, 2)) {
    el.itemElement('a')!.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
  }
  for (const name of names.slice(2)) {
    list.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail: null }));
  }
  expect(leaked).to.deep.equal([]);
  let hostFocus = 0;
  el.addEventListener('focus', () => hostFocus++);
  el.itemElement('a')!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!.focus();
  expect(hostFocus, 'native focus still reaches the host').to.equal(1);
});

const tenThreads = Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }));

it('keeps its item model across updates that do not change it, while rows still update', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .threads=${tenThreads}></lr-thread-list>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  await waitUntil(() => el.itemElement('t1') !== null);
  const items = list.items;
  el.activeConversationId = 't1';
  el.size = 's';
  await el.updateComplete;
  await list.updateComplete;
  expect(list.items === items, 'the same item model stays bound').to.be.true;
  expect(el.itemElement('t1')?.active).to.be.true;
  expect(el.itemElement('t1')?.getAttribute('size')).to.equal('s');
});

it('moves ArrowDown/ArrowUp from a row action to the adjacent row', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .rowActions=${['pin', 'archive']} .threads=${tenThreads}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('t5') !== null);
  const focusedRow = () => (el.itemElement('t4')!.shadowRoot!.activeElement ? 't4' : el.itemElement('t6')!.shadowRoot!.activeElement ? 't6' : 'other');
  await focusByKeyboard(el.itemElement('t5')!.querySelector<HTMLElement>('[part="row-action"]')!);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => focusedRow() !== 'other', 'ArrowDown moved focus to a neighbour');
  expect(focusedRow()).to.equal('t6');
  await focusByKeyboard(el.itemElement('t5')!.querySelector<HTMLElement>('[part="row-action"]')!);
  await sendKeys({ press: 'ArrowUp' });
  await waitUntil(() => focusedRow() !== 'other' && focusedRow() !== 't6', 'ArrowUp moved focus to a neighbour');
  expect(focusedRow()).to.equal('t4');
});

it('files a future-dated thread under Today', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list .threads=${[{ id: 'f', title: 'Future', timestamp: Date.now() + 86_400_000 }]}></lr-thread-list>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  const labels = (list.items as { kind: string; label?: string }[]).filter((item) => item.kind === 'group').map((item) => item.label);
  expect(labels).to.deep.equal(['Today']);
});

it('draws group disclosure with the shared chevron glyph', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list .threads=${[{ id: 'a', title: 'A', timestamp: Date.now() }]}></lr-thread-list>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  await waitUntil(() => list.shadowRoot!.querySelector('[part="group-icon"]'));
  const icon = list.shadowRoot!.querySelector('[part="group-icon"]')!;
  expect(icon.querySelector('svg polyline')?.getAttribute('points')).to.equal('9 6 15 12 9 18');
  expect(icon.textContent!.trim()).to.equal('');
});

it('paints row actions and the clear button from the shared icon-button tokens', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list style="--lr-icon-button-radius: 7px; --lr-icon-button-color: rgb(1, 2, 3); --lr-icon-button-bg: rgb(4, 5, 6)" searchable grouping="none" .rowActions=${['pin']} .threads=${[{ id: 'a', title: 'A' }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('a') !== null);
  const action = el.itemElement('a')!.querySelector<HTMLElement>('[part="row-action"]')!;
  const style = getComputedStyle(action);
  expect([style.borderTopLeftRadius, style.color, style.backgroundColor]).to.deep.equal(['7px', 'rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  input.value = 'a';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  const clear = el.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
  expect(getComputedStyle(clear).borderTopLeftRadius).to.equal('7px');
});

it('styles the failed-load retry button with the shared data-state treatment', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list error></lr-thread-list>`);
  const style = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]')!);
  expect([style.borderTopWidth, style.cursor]).to.deep.equal(['1px', 'pointer']);
});

const virtualListOf = (el: LyraThreadList): LyraVirtualList | null => el.shadowRoot!.querySelector('lr-virtual-list');
const rowFocused = (el: LyraThreadList, id: string): boolean =>
  el.itemElement(id)?.shadowRoot?.activeElement?.getAttribute('part') === 'select-button';

it('navigates Home, End, edge arrows and search ArrowDown through an indexed item model', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list searchable style="block-size:240px"
    .threads=${Array.from({ length: 10000 }, (_, i) => ({ id: `t${i}`, title: `Thread ${i}` }))}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('t0') !== null, 'the first row renders');
  expect(virtualListOf(el)!.source !== undefined, 'precondition: the list is fed an indexed source').to.equal(true);
  await focusByKeyboard(el.itemElement('t0')!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!);
  await sendKeys({ press: 'End' });
  await waitUntil(() => rowFocused(el, 't9999'), 'End reaches the last thread');
  for (let step = 1; step <= 40; step++) {
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => rowFocused(el, `t${9999 - step}`), `ArrowUp step ${step} crosses the rendered window`);
  }
  await sendKeys({ press: 'Home' });
  await waitUntil(() => rowFocused(el, 't0'), 'Home reaches the first thread');
  await sendKeys({ press: 'End' });
  await waitUntil(() => rowFocused(el, 't9999'), 'End reaches the last thread again');
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => rowFocused(el, 't0'), 'search ArrowDown reaches the first thread');
});

it('refreshes group headings and row-action names when its locale catalog is registered later', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list locale="en-ZA" .rowActions=${['pin']}
    .threads=${[{ id: 'a', title: 'Alpha', timestamp: Date.now() }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('a') !== null, 'the row renders');
  const heading = (): string | undefined =>
    virtualListOf(el)!.shadowRoot!.querySelector('[part~="group-header"] [part="group-label"]')?.textContent?.trim();
  const action = (): string | null | undefined => el.itemElement('a')?.querySelector('[part="row-action"]')?.getAttribute('aria-label');
  expect([heading(), action()]).to.deep.equal(['Today', 'Pin conversation: Alpha']);
  try {
    registerLyraLocale('en-ZA', { threadGroupToday: 'Today (ZA)', pinConversation: 'Pin (ZA)' });
    await waitUntil(() => heading() === 'Today (ZA)', 'the group heading follows the registered catalog');
    await waitUntil(() => action() === 'Pin (ZA): Alpha', 'the row action follows the registered catalog');
  } finally {
    registerLyraLocale('en-ZA', { threadGroupToday: 'Today', pinConversation: 'Pin conversation' });
  }
});

it('exports the collapsed group glyph part', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <style>.collapsed-probe lr-thread-list::part(group-icon-collapsed) { color: rgb(1, 2, 3); }</style>
    <div class="collapsed-probe"><lr-thread-list .collapsedGroupIds=${['today']}
      .threads=${[{ id: 'a', title: 'A', timestamp: Date.now() }]}></lr-thread-list></div>
  </div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => virtualListOf(el)?.shadowRoot?.querySelector('[part~="group-icon-collapsed"]'), 'the collapsed glyph renders');
  const icon = virtualListOf(el)!.shadowRoot!.querySelector<HTMLElement>('[part~="group-icon-collapsed"]')!;
  expect(getComputedStyle(icon).color).to.equal('rgb(1, 2, 3)');
});

it('treats non-array collection assignments as empty instead of failing to render', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="custom" .groupBy=${() => 'g'}
    .threads=${[{ id: 'a', title: 'A' }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('a') !== null, 'the row renders');
  for (const value of [null, undefined, 42, {}]) {
    Object.assign(el, { collapsedGroupIds: value, rowActions: value, groupOrder: value });
    await el.updateComplete;
    await virtualListOf(el)!.updateComplete;
    expect(el.itemElement('a') !== null, String(value)).to.equal(true);
  }
  for (const value of [null, undefined, 42, {}]) {
    el.threads = value as unknown as LyraThreadList['threads'];
    await el.updateComplete;
    expect([virtualListOf(el) === null, el.shadowRoot!.querySelectorAll('[part="empty"]').length], String(value)).to.deep.equal([true, 1]);
  }
});

const providerRecord = (order: number): LyraSourceRecord<LyraChatThread> =>
  ({ key: `p${order}`, order, value: { id: `p${order}`, title: `Provider ${order}` } });

it('restores its own sticky heading after a provider is removed', async () => {
  const provider: ThreadListSource = {
    revision: 1,
    query: async () => ({ total: 2, rows: [providerRecord(0), providerRecord(1)],
      groups: [{ key: 'today', label: 'Provider today', startIndex: 0, itemCount: 2 }] }),
    lookup: async keys => keys.map(key => providerRecord(Number(key.slice(1)))),
    locate: async () => null,
  };
  const el = await fixture<LyraThreadList>(html`<lr-thread-list style="block-size:300px" sticky-groups
    .threads=${[{ id: 'a', title: 'A', timestamp: Date.now() }, { id: 'b', title: 'B', timestamp: Date.now() }]}></lr-thread-list>`);
  const band = (): string | undefined =>
    virtualListOf(el)?.shadowRoot?.querySelector('[part~="sticky-group"] [part="group-label"]')?.textContent?.trim();
  await waitUntil(() => band() === 'Today', 'the threads heading is pinned');
  el.dataSource = provider;
  await waitUntil(() => band() === 'Provider today', 'the provider heading is pinned');
  el.dataSource = undefined;
  await waitUntil(() => band() === 'Today', 'the threads heading returns after the provider is removed');
});

it('keeps every row when a row render callback throws for one thread', async () => {
  const hook = (thread: LyraChatThread): TemplateResult => {
    if (thread.id === 'b') throw new Error('row hook failed');
    return html`<span class="hook">${thread.id}</span>`;
  };
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .rowActions=${['pin']}
    .renderStart=${hook} .renderMeta=${hook} .renderExcerpt=${hook} .renderRowContent=${hook} .renderActions=${hook}
    .wrapRow=${(thread: LyraChatThread, row: TemplateResult) => { if (thread.id === 'b') throw new Error('wrap failed'); return row; }}
    .threads=${[{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('c') !== null, 'the last row renders');
  expect(['a', 'b', 'c'].map(id => el.itemElement(id) !== null)).to.deep.equal([true, true, true]);
  const b = el.itemElement('b')!;
  expect([b.querySelectorAll('.hook').length, b.querySelectorAll('[part="row-action"]').length]).to.deep.equal([0, 1]);
  expect(el.itemElement('a')!.querySelectorAll('.hook').length).to.be.greaterThan(0);
});

it('labels a thread from the earliest representable month', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list .threads=${[{ id: 'old', title: 'Old', timestamp: -8.64e15 }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('old') !== null, 'the row renders');
  const label = virtualListOf(el)!.shadowRoot!.querySelector('[part~="group-header"] [part="group-label"]')?.textContent?.trim() ?? '';
  expect(label.length).to.be.greaterThan(0);
});

it('reveals the active provider row without a page-change event when an unnormalized page already matches', async () => {
  const total = 60;
  const record = (order: number): LyraSourceRecord<LyraChatThread> => ({ key: `t${order}`, order, value: { id: `t${order}`, title: `Thread ${order}` } });
  const provider: ThreadListSource = {
    revision: 1,
    query: async ({ pageNumber, pageSize }) => ({ total, groups: [],
      rows: Array.from({ length: Math.max(0, Math.min(pageSize, total - (pageNumber - 1) * pageSize)) }, (_, offset) => record((pageNumber - 1) * pageSize + offset)) }),
    lookup: async keys => keys.map(key => record(Number(key.slice(1)))),
    locate: async key => Number(key.slice(1)),
  };
  const el = await fixture<LyraThreadList>(html`<lr-thread-list style="block-size:200px" grouping="none"
    .sourcePageSize=${total} .dataSource=${provider}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('t0') !== null, 'the first provider row renders');
  const pages: number[] = [];
  el.addEventListener('lr-source-page-change', (event: CustomEvent<{ pageNumber: number }>) => pages.push(event.detail.pageNumber));
  el.sourcePageNumber = -1;
  await el.updateComplete;
  el.activeConversationId = 't55';
  await waitUntil(() => el.itemElement('t55') !== null, 'the active row is revealed');
  await el.updateComplete;
  expect(pages).to.deep.equal([]);
});

it('draws row-action borders from the shared icon-button border tokens in every state', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .rowActions=${['pin']}
    style="--lr-icon-button-border: 2px solid rgb(1, 2, 3); --lr-icon-button-hover-border: 3px solid rgb(4, 5, 6); --lr-icon-button-active-border: 4px solid rgb(7, 8, 9)"
    .threads=${[{ id: 'a', title: 'A' }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('a') !== null, 'the row renders');
  const action = el.itemElement('a')!.querySelector<HTMLElement>('[part="row-action"]')!;
  const border = (): string => `${getComputedStyle(action).borderTopWidth} ${getComputedStyle(action).borderTopColor}`;
  expect(border()).to.equal('2px rgb(1, 2, 3)');
  try {
    await hoverUntilMatched(action, 'the pointer reaches the row action');
    await waitUntil(() => border() === '3px rgb(4, 5, 6)', 'the hover border token applies');
    await sendMouse({ type: 'down' });
    await waitUntil(() => border() === '4px rgb(7, 8, 9)', 'the pressed border token applies');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('paints a hovered row action with the system highlight under forced colors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-thread-list grouping="none" .rowActions=${['pin']} .threads=${[{ id: 'a', title: 'A' }]}></lr-thread-list>
    <div style="background-color: Highlight"></div>
  </div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => el.itemElement('a') !== null, 'the row renders');
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const highlight = getComputedStyle(wrapper.lastElementChild!).backgroundColor;
    const action = el.itemElement('a')!.querySelector<HTMLElement>('[part="row-action"]')!;
    await hoverUntilMatched(action, 'the pointer reaches the row action');
    await waitUntil(() => getComputedStyle(action).backgroundColor === highlight, 'the hovered action paints Highlight');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('passes instance string overrides to managed rows', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list .strings=${{ untitledConversation: 'Sans titre' }}
    .threads=${[{ id: 'a', title: '' }]}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('a') !== null, 'the row renders');
  const item = el.itemElement('a')!;
  await item.updateComplete;
  expect(item.shadowRoot!.querySelector('[part="label"]')?.textContent?.trim()).to.equal('Sans titre');
});

it('wraps a long unbroken custom group label inside a narrow list', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list style="inline-size:320px; block-size:300px" grouping="custom"
    .groupBy=${() => 'UnbrokenGroupLabel'.repeat(8)} .threads=${[{ id: 'a', title: 'A' }]}></lr-thread-list>`);
  await waitUntil(() => virtualListOf(el)?.shadowRoot?.querySelector('[part~="group-header"]'), 'the group header renders');
  const header = virtualListOf(el)!.shadowRoot!.querySelector<HTMLElement>('[part~="group-header"]')!;
  const label = header.querySelector<HTMLElement>('[part="group-label"]')!;
  expect(label.getBoundingClientRect().width).to.be.at.most(header.clientWidth + 1);
});

it('stacks multi-action strips below the title row in a 320px sidebar across LTR and RTL', async () => {
  const now = new Date();
  for (const dir of ['ltr', 'rtl'] as const) {
    const el = await fixture<LyraThreadList>(html`<lr-thread-list
      dir=${dir}
      style="inline-size:320px; block-size:400px"
      active-conversation-id="t2"
      .threads=${[
        { id: 't1', title: 'Deploy pipeline investigation', pinned: true, timestamp: now },
        { id: 't2', title: 'Refactor the auth module', excerpt: 'Can you check why the token refresh fails?', timestamp: now },
      ]}
      .rowActions=${['pin', 'archive', 'delete']}
    ></lr-thread-list>`);
    await waitUntil(() => el.itemElement('t2') !== null, 'the active row renders');
    const item = el.itemElement('t2')!;
    await item.updateComplete;

    const selectButton = item.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
    const label = item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    const renameButton = item.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!;
    const actions = Array.from(item.querySelectorAll<HTMLButtonElement>('[part="row-action"]'));

    expect(actions.length).to.equal(3);
    const selectRect = selectButton.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    const renameRect = renameButton.getBoundingClientRect();

    expect(labelRect.width, `title keeps generous readable width (${dir})`).to.be.greaterThan(160);
    expect(renameRect.top, `rename stacks below title row (${dir})`).to.be.at.least(selectRect.bottom - 1);
    for (const button of [renameButton, ...actions]) {
      const rect = button.getBoundingClientRect();
      expect(rect.top, `action button stacks below title row (${dir})`).to.be.at.least(selectRect.bottom - 1);
      expect(rect.width, `action hit width (${dir})`).to.be.at.least(36);
      expect(rect.height, `action hit height (${dir})`).to.be.at.least(36);
    }
  }
});
