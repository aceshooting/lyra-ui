import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import '../../lr-thread-list.js';
import '../../lr-chip.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { ThreadListSource } from './thread-list.class.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { dataRows, dataRow } from '../../../../test/thread-list-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('tr-u-nu-arab', [
  'threadListLabel',
  'searchThreads',
  'rename',
  'clear',
]);

it('retunes the viewport scrollbar from the theme-level scrollbar hooks, defaulting to auto', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-thread-list .threads=${[{ id: 'a', title: 'Launch notes' }]}></lr-thread-list>
  </div>`);
  const el = wrapper.querySelector('lr-thread-list') as LyraThreadList;
  await waitUntil(() => dataRows(el).length === 1);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  const viewport = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(readScrollbarWidth(viewport, '[part="base"]')).to.equal('auto');
  expect(getComputedStyle(viewport).scrollbarGutter).to.equal('auto');
  expect(readScrollbarColor(viewport) ?? 'auto').to.equal('auto');
  wrapper.style.setProperty('--lr-theme-scrollbar-width', 'thin');
  wrapper.style.setProperty('--lr-theme-scrollbar-gutter', 'stable');
  wrapper.style.setProperty('--lr-theme-scrollbar-color', 'rgb(255, 0, 0) rgb(0, 0, 255)');
  expect(readScrollbarWidth(viewport, '[part="base"]')).to.equal('thin');
  expect(getComputedStyle(viewport).scrollbarGutter).to.equal('stable');
  const color = readScrollbarColor(viewport);
  if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
  else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
});

it('omits empty metadata and leading content while keeping populated adornments and pinned status', async () => {
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" style="block-size: 30rem"
      .threads=${[
        { id: 'template', title: 'Empty template' },
        { id: 'interpolation', title: 'Empty interpolation' },
        { id: 'text', title: 'Empty text' },
        { id: 'list', title: 'Empty tag list' },
        { id: 'pinned', title: 'Pinned', pinned: true },
        { id: 'populated', title: 'Tagged thread' },
      ]}
      .renderStart=${({ id }: { id: string }) =>
        id === 'populated' ? html`<span>R</span>` : html``}
      .renderMeta=${({ id }: { id: string }) => {
        switch (id) {
          case 'template': return html``;
          case 'interpolation': return html` ${nothing} `;
          case 'text': return '';
          case 'list': return html`${([] as string[]).map((tag) => html`<span>${tag}</span>`)}`;
          case 'populated': return html`<strong>Research</strong>`;
          default: return nothing;
        }
      }}
    ></lr-thread-list>
  `);
  await waitUntil(() => dataRows(list).length === 6);
  const rows = new Map(dataRows(list).map((row) => [row.label, row]));
  for (const label of ['Empty template', 'Empty interpolation', 'Empty text', 'Empty tag list']) {
    const row = rows.get(label)!;
    await row.updateComplete;
    expect(row.querySelectorAll('[slot="start"]')).to.have.length(0);
    expect(row.shadowRoot!.querySelector<HTMLElement>('[part="start"]')?.hidden).to.equal(true);
    expect(row.querySelectorAll('[slot="meta"]')).to.have.length(0);
    expect(row.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')?.hidden).to.equal(true);
  }
  expect(rows.get('Pinned')!.querySelector('[slot="meta"] [role="img"]')?.getAttribute('aria-label')).to.equal('Pinned');
  expect(rows.get('Tagged thread')!.querySelector('[slot="start"] span')?.textContent).to.equal('R');
  expect(rows.get('Tagged thread')!.querySelector('[slot="meta"] strong')?.textContent).to.equal('Research');
});

it('renders non-template renderer results from JavaScript callers as row start and meta content', async () => {
  const badge = () => Object.assign(document.createElement('b'), { textContent: 'Node badge' });
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none"
      .threads=${[{ id: 'node', title: 'Node meta' }, { id: 'zero', title: 'Zero meta' }]}
      .renderStart=${(() => badge()) as unknown as LyraThreadList['renderStart']}
      .renderMeta=${(({ id }: { id: string }) => (id === 'zero' ? 0 : badge())) as unknown as LyraThreadList['renderMeta']}
    ></lr-thread-list>
  `);
  await waitUntil(() => dataRows(list).length === 2);
  const rows = new Map(dataRows(list).map((row) => [row.label, row]));
  await rows.get('Zero meta')!.updateComplete;
  expect(rows.get('Node meta')!.querySelector('[slot="start"] b')?.textContent).to.equal('Node badge');
  expect(rows.get('Node meta')!.querySelector('[slot="meta"] b')?.textContent).to.equal('Node badge');
  // A falsy but renderable value is content, not an empty result.
  expect(rows.get('Zero meta')!.querySelector('[slot="meta"]')?.textContent).to.equal('0');
});

it('collapses the metadata line after a renderer changes or is removed from an existing row', async () => {
  const list = await fixture<LyraThreadList>(html`<lr-thread-list
    .threads=${[{ id: 'one', title: 'Planning' }]}></lr-thread-list>`);
  await waitUntil(() => dataRows(list).length === 1);
  const row = dataRow(list, 'one');
  await row.updateComplete;
  const meta = row.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!;
  const content = row.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  const height = () => content.getBoundingClientRect().height;
  const originalHeight = height();
  expect(getComputedStyle(meta).display).to.equal('none');
  const filled = () => html`<span>Reviewed<br>Yesterday</span>`;
  for (const empty of [() => html`${[[], [nothing, ' ']]}`, undefined]) {
    list.renderMeta = filled;
    await waitUntil(() => height() > originalHeight);
    expect(row.querySelector('[slot="meta"]')?.textContent).to.contain('Reviewed');
    list.renderMeta = empty;
    await waitUntil(() => getComputedStyle(meta).display === 'none');
    expect(row.querySelectorAll('[slot="meta"]').length).to.equal(0);
    expect(height()).to.equal(originalHeight);
  }
});

it('projects host aria-describedby onto [part="list"][role="list"] in slotted mode and transfers it across mode switches', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="slotted-hint">Thread sidebar help</p>
    <lr-thread-list aria-describedby="slotted-hint">
      <lr-conversation-item conversation-id="s1" label="Slotted"></lr-conversation-item>
    </lr-thread-list>
  </div>`);
  const host = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await host.updateComplete;
  const idsOf = (target: (HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }) | null): string[] => {
    if (!target) return [];
    return Reflect.has(target, 'ariaDescribedByElements')
      ? Array.from(target.ariaDescribedByElements ?? []).map((node) => node.id)
      : target.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
  };
  const baseEl = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="base"]');
  const listEl = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="list"]');

  await waitUntil(() => listEl()?.getAttribute('role') === 'list' && idsOf(listEl()).includes('slotted-hint'),
    'slotted mode projects host aria-describedby onto [part="list"][role="list"]');
  expect(idsOf(baseEl())).to.not.include('slotted-hint');

  const slotted = host.querySelector('lr-conversation-item')!;
  slotted.remove();
  await host.updateComplete;
  await waitUntil(() => baseEl()?.getAttribute('role') === 'region' && idsOf(baseEl()).includes('slotted-hint'),
    'switching to data mode transfers aria-describedby onto [part="base"][role="region"]');
  expect(idsOf(listEl())).to.not.include('slotted-hint');

  host.append(slotted);
  await host.updateComplete;
  await waitUntil(() => listEl()?.getAttribute('role') === 'list' && idsOf(listEl()).includes('slotted-hint'),
    'switching back to slotted mode transfers aria-describedby onto [part="list"][role="list"]');
  expect(idsOf(baseEl())).to.not.include('slotted-hint');

  host.removeAttribute('aria-describedby');
  await waitUntil(() => !idsOf(listEl()).includes('slotted-hint'), 'removing host aria-describedby clears the list');
});

it('keeps Home, End, and ArrowDown inside a renderActions input and ignores repeated ArrowDown during inline rename', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      grouping="none"
      style="block-size:300px"
      .threads=${[{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Beta' }]}
      .renderActions=${() => html`<input type="text" value="note" />`}
    ></lr-thread-list>
  `);
  await waitUntil(() => el.itemElement('a') !== null && el.itemElement('b') !== null);
  const virtual = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const actionInput = el.itemElement('a')!.querySelector<HTMLInputElement>('input')!;
  await focusByKeyboard(actionInput);
  actionInput.setSelectionRange(2, 2);
  const preventedKeys: string[] = [];
  el.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) preventedKeys.push(event.key);
  });

  for (const key of ['Home', 'End', 'ArrowDown'] as const) {
    await sendKeys({ press: key });
    expect(virtual.shadowRoot!.activeElement === actionInput, `${key} keeps focus in action input`).to.equal(true);
    expect(el.itemElement('a')!.shadowRoot!.activeElement === null, `${key} does not move focus to row a`).to.equal(true);
    expect(el.itemElement('b')!.shadowRoot!.activeElement === null, `${key} does not move focus to row b`).to.equal(true);
  }
  expect(preventedKeys).to.deep.equal([]);

  const renames: unknown[] = [];
  el.addEventListener('lr-thread-rename', (event) => renames.push(event.detail));
  const rowA = el.itemElement('a')!;
  rowA.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await waitUntil(() => rowA.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]') !== null);
  const renameInput = rowA.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  await waitUntil(() => rowA.shadowRoot!.activeElement === renameInput);
  renameInput.value = 'Draft title';
  renameInput.dispatchEvent(new Event('input', { bubbles: true }));

  const repeatedDown = new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    repeat: true,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  renameInput.dispatchEvent(repeatedDown);
  await Promise.resolve();
  await rowA.updateComplete;
  expect(repeatedDown.defaultPrevented).to.equal(false);
  expect(rowA.shadowRoot!.activeElement === renameInput).to.equal(true);
  expect(rowA.shadowRoot!.querySelector('[part="label-input"]') !== null).to.equal(true);
  expect(el.itemElement('b')!.shadowRoot!.activeElement === null).to.equal(true);
  expect(renames).to.deep.equal([]);
});

it('ignores descendant lr-rename events and malformed rename payloads without throwing or emitting lr-thread-rename', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      grouping="none"
      .threads=${[{ id: 'a', title: 'Alpha' }]}
      .renderActions=${() => html`<button type="button" class="custom-action">Action</button>`}
    ></lr-thread-list>
  `);
  await waitUntil(() => el.itemElement('a') !== null);
  const row = el.itemElement('a')!;
  const descendant = row.querySelector<HTMLButtonElement>('.custom-action')!;
  const renames: Array<{ conversationId: string; label: string }> = [];
  const leaked: Event[] = [];
  el.addEventListener('lr-thread-rename', (event) => renames.push(event.detail));
  el.addEventListener('lr-rename', (event) => leaked.push(event));

  descendant.dispatchEvent(new CustomEvent('lr-rename', { detail: { label: 'x' }, bubbles: true, composed: true }));
  descendant.dispatchEvent(new CustomEvent('lr-rename', { detail: null, bubbles: true, composed: true }));
  row.dispatchEvent(new CustomEvent('lr-rename', { detail: null, bubbles: true, composed: true }));
  row.dispatchEvent(new CustomEvent('lr-rename', { detail: { label: 42 }, bubbles: true, composed: true }));
  expect(renames).to.deep.equal([]);
  expect(leaked.length).to.equal(0);

  row.dispatchEvent(new CustomEvent('lr-rename', {
    detail: { conversationId: 'a', label: 'Renamed' },
    bubbles: true,
    composed: true,
  }));
  expect(renames).to.deep.equal([{ conversationId: 'a', label: 'Renamed' }]);
});

it('toggles aria-busy on [part="list"] during provider requests and lets error suppress loading announcements until cleared', async () => {
  let calls = 0;
  let resolveQuery!: (result: { total: number; rows: Array<{ key: string; order: number; value: { id: string; title: string } }> }) => void;
  let rejectQuery!: (error: unknown) => void;
  const provider: ThreadListSource = {
    revision: 1,
    query: () => {
      calls++;
      return new Promise((resolve, reject) => {
        resolveQuery = resolve;
        rejectQuery = reject;
      });
    },
    lookup: async () => [],
    locate: async () => null,
  };

  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none"></lr-thread-list>`);
  await el.updateComplete;
  const listBusy = () => el.shadowRoot!.querySelector('[part="list"]')?.getAttribute('aria-busy');
  expect(listBusy()).to.equal('false');

  el.dataSource = provider;
  await waitUntil(() => calls === 1 && listBusy() === 'true', 'pending provider request marks list busy');
  await waitUntil(() => sinkTexts('polite').includes('Loading…'), 'pending provider request announces loading');

  resolveQuery({ total: 1, rows: [{ key: 'p0', order: 0, value: { id: 'p0', title: 'Loaded' } }] });
  await waitUntil(() => listBusy() === 'false' && el.itemElement('p0') !== null, 'resolved provider clears aria-busy');

  const loadingCountBeforeError = sinkTexts('polite').filter((text) => text === 'Loading…').length;
  el.error = true;
  el.dataSource = provider;
  await waitUntil(() => calls === 2);
  await el.updateComplete;
  expect(listBusy()).to.equal('false');
  expect(el.shadowRoot!.querySelector('[part="source-status"]') === null).to.equal(true);
  expect(sinkTexts('polite').filter((text) => text === 'Loading…').length).to.equal(loadingCountBeforeError);

  el.error = false;
  await el.updateComplete;
  expect(listBusy()).to.equal('true');
  expect(sinkTexts('polite').filter((text) => text === 'Loading…').length).to.equal(loadingCountBeforeError + 1);

  rejectQuery(new Error('network failure'));
  await waitUntil(() => el.shadowRoot!.querySelector('[part="retry-button"]') !== null);
  expect(listBusy()).to.equal('false');
  await waitUntil(() => sinkTexts('polite').includes('Could not load data'), 'failed load announces error');

  const failCountBeforeError = sinkTexts('polite').filter((text) => text === 'Could not load data').length;
  el.error = true;
  el.dataSource = provider;
  await waitUntil(() => calls === 3);
  const suppressedError = new Error('suppressed failure');
  rejectQuery(suppressedError);
  await waitUntil(
    () => (el as unknown as { sourcePages: { state: { error: unknown } } }).sourcePages.state.error === suppressedError,
    'rejected provider query settled',
  );
  await el.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Could not load data').length).to.equal(failCountBeforeError);
});

it('delivers pending source-page-change notifications after a move or adoption, and drops them when source mode ends', async () => {
  const provider: ThreadListSource = {
    revision: 1,
    query: async ({ pageNumber, pageSize }) => ({
      total: 10,
      rows: Array.from({ length: pageSize }, (_, offset) => ({
        key: `t${(pageNumber - 1) * pageSize + offset}`,
        order: (pageNumber - 1) * pageSize + offset,
        value: { id: `t${(pageNumber - 1) * pageSize + offset}`, title: `Thread ${(pageNumber - 1) * pageSize + offset}` },
      })),
      groups: [],
    }),
    lookup: async () => [],
    locate: async () => null,
  };

  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-thread-list grouping="none" .sourcePageSize=${2} .sourcePageNumber=${3} .dataSource=${provider}></lr-thread-list>
  </div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => el.itemElement('t4') !== null);
  const pageChanges: number[] = [];
  el.addEventListener('lr-source-page-change', (event) => pageChanges.push(event.detail.pageNumber));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  // (a) A same-task move keeps the query-reset notification.
  el.withArchived = true;
  el.remove();
  wrapper.append(el);
  await waitUntil(() => el.itemElement('t0') !== null);
  await el.updateComplete;
  expect(pageChanges).to.deep.equal([1]);

  // (b) An update while detached never emits; reconnecting delivers it once.
  pageChanges.length = 0;
  el.sourcePageNumber = 3;
  await waitUntil(() => el.itemElement('t4') !== null);
  el.withArchived = false;
  el.remove();
  await el.updateComplete;
  await settle();
  expect(pageChanges).to.deep.equal([]);
  wrapper.append(el);
  await waitUntil(() => el.itemElement('t0') !== null);
  await el.updateComplete;
  expect(pageChanges).to.deep.equal([1]);

  // (c) Adoption into another document delivers it once after reconnecting there.
  pageChanges.length = 0;
  el.sourcePageNumber = 3;
  await waitUntil(() => el.itemElement('t4') !== null);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameDoc = frame.contentDocument!;
    el.withArchived = true;
    const adopted = frameDoc.adoptNode(el);
    await el.updateComplete;
    await settle();
    expect(pageChanges).to.deep.equal([]);
    frameDoc.body.append(adopted);
    await waitUntil(() => el.itemElement('t0') !== null);
    await el.updateComplete;
    expect(pageChanges).to.deep.equal([1]);
    adopted.remove();
    wrapper.append(el);
    await el.updateComplete;
  } finally {
    frame.remove();
  }

  // Leaving source mode drops a pending notification.
  pageChanges.length = 0;
  el.sourcePageNumber = 3;
  await waitUntil(() => el.itemElement('t4') !== null);
  el.withArchived = false;
  el.dataSource = undefined;
  el.dataSource = provider;
  await waitUntil(() => el.itemElement('t0') !== null);
  await el.updateComplete;
  expect(pageChanges).to.deep.equal([]);
});

it('aborts group-toggle commit when lr-group-toggle-request disconnects, reattaches, or adopts the list', async () => {
  for (const mode of ['disconnect', 'reattach', 'adopt'] as const) {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-thread-list
        style="block-size:200px"
        grouping="custom"
        .groupBy=${() => 'team'}
        .threads=${[{ id: 'a', title: 'Alpha' }]}
      ></lr-thread-list>
    </div>`);
    const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="group-toggle"]') != null);
    const toggle = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="group-toggle"]')!;
    let commits = 0;
    el.addEventListener('lr-group-toggle', () => { commits++; });
    const frame = mode === 'adopt' ? document.createElement('iframe') : null;
    if (frame) document.body.append(frame);
    try {
      el.addEventListener('lr-group-toggle-request', () => {
        if (mode === 'disconnect') {
          el.remove();
        } else if (mode === 'reattach') {
          el.remove();
          wrapper.append(el);
        } else {
          const frameDoc = frame!.contentDocument!;
          frameDoc.body.append(frameDoc.adoptNode(el));
        }
      }, { once: true });
      toggle.click();
      expect(el.collapsedGroupIds, mode).to.deep.equal([]);
      expect(commits, mode).to.equal(0);
    } finally {
      if (frame) {
        el.remove();
        frame.remove();
      }
    }
  }
});

it('paints a hovered and active group toggle with system highlight colors under forced colors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-thread-list
      style="block-size:200px"
      grouping="custom"
      .groupBy=${() => 'work'}
      .threads=${[{ id: 'a', title: 'Alpha' }]}
    ></lr-thread-list>
    <div style="background-color: Highlight; color: HighlightText"></div>
  </div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="group-toggle"]') != null);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  let pressed = false;
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probeStyle = getComputedStyle(wrapper.lastElementChild!);
    const highlight = probeStyle.backgroundColor;
    const highlightText = probeStyle.color;
    const toggle = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLElement>('[part="group-toggle"]')!;
    await hoverUntilMatched(toggle, 'pointer reaches group toggle');
    await waitUntil(
      () => getComputedStyle(toggle).backgroundColor === highlight && getComputedStyle(toggle).color === highlightText,
      'hovered group toggle paints system highlight colors',
    );
    await sendMouse({ type: 'down' });
    pressed = true;
    await waitUntil(
      () => getComputedStyle(toggle).backgroundColor === highlight && getComputedStyle(toggle).color === highlightText,
      'active group toggle paints system highlight colors',
    );
  } finally {
    if (pressed) await sendMouse({ type: 'up' });
    await resetMouse();
    await setForcedColors('none');
  }
});

it('does not commit a group toggle whose group the request listener removed', async () => {
  const changes: Record<string, (el: LyraThreadList) => void> = {
    'cleared threads': (el) => { el.threads = []; },
    'grouping none': (el) => { el.grouping = 'none'; },
    'other groupBy': (el) => { el.groupBy = () => 'elsewhere'; },
    'same group': (el) => { el.threads = [{ id: 'b', title: 'Beta' }]; },
  };
  for (const [name, change] of Object.entries(changes)) {
    const el = await fixture<LyraThreadList>(html`
      <lr-thread-list style="block-size:200px" grouping="custom" .groupBy=${() => 'team'}
        .threads=${[{ id: 'a', title: 'Alpha' }]}></lr-thread-list>
    `);
    const toggle = (): HTMLButtonElement | null | undefined =>
      el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector<HTMLButtonElement>('[part="group-toggle"]');
    await waitUntil(() => toggle() != null);
    const commits: string[] = [];
    el.addEventListener('lr-group-toggle', (event) => commits.push(event.detail.groupId));
    el.addEventListener('lr-group-toggle-request', () => change(el), { once: true });
    toggle()!.click();
    const kept = name === 'same group';
    expect(commits, name).to.have.length(kept ? 1 : 0);
    expect(el.collapsedGroupIds, name).to.have.length(kept ? 1 : 0);
  }
});
