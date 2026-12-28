import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-task-list.js';
import type { LyraTaskList, TaskItem } from '../../lr-task-list.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { contrastRatio, effectiveBackground, resolvedColorToken } from '../../../../test/color-contrast.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-task-list', 'appearance');

const items: TaskItem[] = [
  { id: 'step-1', label: 'Read repository', status: 'success' },
  {
    id: 'step-2',
    label: 'Search the web',
    status: 'running',
    detail: 'Searching for recent changelog entries',
  },
  { id: 'step-3', label: 'Write summary', status: 'pending' },
];

it('caps top-level and nested tasks within one render budget and shows the omitted tail', async () => {
  const children: TaskItem[] = Array.from({ length: 600 }, (_, index) => ({
    id: `child-${index}`, label: `Child ${index}`, status: 'pending',
  }));
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${[{ id: 'parent', label: 'Parent', status: 'running', children }]}></lr-task-list>
  `);
  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('Only the first 500 tasks');
  expect(el.shadowRoot!.querySelector('[data-id="child-499"]') === null).to.equal(true);
});

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'taskListLabel',
  'taskListCompletedOfTotal',
  'statusSuccess',
  'statusRunning',
  'statusPending',
]);
it('defaults to items=[], a localized Tasks heading, collapsed=false, withoutCollapse=false', async () => {
  const el = (await fixture(html`<lr-task-list></lr-task-list>`)) as LyraTaskList;
  expect(el.items).to.deep.equal([]);
  expect(el.heading).to.be.undefined;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Tasks');
  expect(el.collapsed).to.be.false;
  expect(el.hasAttribute('collapsed')).to.be.false;
  expect(el.withoutCollapse).to.be.false;
  expect(el.headingLevel).to.equal('none');
  expect(el.shadowRoot!.querySelectorAll('[role="heading"]')).to.have.lengthOf(0);
});

it('renders one [part="item"] row per top-level item, carrying data-status/data-id/data-depth', async () => {
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[];
  expect(rows.length).to.equal(3);
  expect(rows[1]!.dataset['status']).to.equal('running');
  expect(rows[1]!.dataset['id']).to.equal('step-2');
  expect(rows[1]!.dataset['depth']).to.equal('0');
});

it('clips each row\'s sr-only status label to the shared sr-only geometry, keeping the text in the DOM', async () => {
  // Regression test for the sr-only class rendering as ordinary visible text: composing the
  // shared `srOnly` export into this component's own `static override styles` is what actually
  // clips this span -- the class name alone does nothing (see check-visually-hidden.mjs).
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[];
  const statusLabel = rows[0]!.querySelector('.sr-only') as HTMLElement;
  expect(statusLabel.textContent).to.equal('Success');
  const computed = getComputedStyle(statusLabel);
  expect(computed.position).to.equal('absolute');
  expect(computed.clipPath).to.not.equal('none');
  expect(statusLabel.getBoundingClientRect().width).to.be.at.most(1);
});

it('renders each item label and optional detail text', async () => {
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[];
  expect(rows[1]!.querySelector('[part="item-label"]')!.textContent!.trim()).to.equal('Search the web');
  expect(rows[1]!.querySelector('[part="item-detail"]')!.textContent!.trim()).to.equal(
    'Searching for recent changelog entries',
  );
  expect((rows[0]!.querySelector('[part="item-detail"]')) == null).to.be.true;
});

it('renders one nested [part="item"] row per child, at depth 1, inside [part="item-children"]', async () => {
  const withChildren: TaskItem[] = [
    {
      id: 'parent',
      label: 'Refactor module',
      status: 'running',
      children: [
        { id: 'child-1', label: 'Update imports', status: 'success' },
        { id: 'child-2', label: 'Fix tests', status: 'pending' },
      ],
    },
  ];
  const el = (await fixture(html`<lr-task-list .items=${withChildren}></lr-task-list>`)) as LyraTaskList;
  const parentRow = el.shadowRoot!.querySelector('[part="item"][data-id="parent"]') as HTMLElement;
  const childWrapper = parentRow.querySelector('[part="item-children"]') as HTMLElement;
  expect(childWrapper.getAttribute('role')).to.equal('list');
  const childRows = [...childWrapper.querySelectorAll('[part="item"]')] as HTMLElement[];
  expect(childRows.length).to.equal(2);
  expect(childRows[0]!.dataset['depth']).to.equal('1');
  expect(childRows[0]!.dataset['id']).to.equal('child-1');
  const animation = (row: HTMLElement) => getComputedStyle(row.querySelector(':scope > [part="status-icon"] svg')!).animationName;
  expect(animation(parentRow)).to.equal('lr-task-list-spin');
  expect(childRows.map(animation), 'a finished or waiting child does not spin with its parent').to.deep.equal(['none', 'none']);
});

it('drops malformed top-level and child identities while retaining valid neighboring tasks', async () => {
  const malformed = [
    null,
    { label: 'Missing id', status: 'pending' },
    { id: 42, label: 'Numeric id', status: 'pending' },
    {
      id: 'parent',
      label: 'Parent',
      status: 'running',
      children: [
        null,
        { label: 'Missing child id', status: 'pending' },
        { id: 'child', label: 'Child', status: 'success' },
      ],
    },
  ] as unknown as TaskItem[];
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${malformed}></lr-task-list>
  `);

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
  expect(rows.map((row) => row.dataset['id'])).to.deep.equal(['parent', 'child']);
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal('0 of 1 completed');
});

it('uses one fixed development-only diagnostic for unsupported nesting without exposing task data', async () => {
  const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const originalIssuedWarnings = runtime.litIssuedWarnings;
  const originalWarn = console.warn;
  const messages: string[] = [];
  runtime.litIssuedWarnings = new Set();
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(' '));
  try {
    const deep: TaskItem[] = [
      {
        id: 'parent',
        label: 'Parent',
        status: 'running',
        children: [
          {
            id: 'child',
            label: 'Child',
            status: 'running',
            children: [{ id: 'private-grandchild-one', label: 'Grandchild', status: 'pending' }],
          },
        ],
      },
    ];
    const el = (await fixture(html`<lr-task-list .items=${deep}></lr-task-list>`)) as LyraTaskList;
    expect((el.shadowRoot!.querySelector('[part="item"][data-id="private-grandchild-one"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Tasks');

    el.items = [
      {
        ...deep[0]!,
        children: [
          {
            ...deep[0]!.children![0]!,
            children: [{ id: 'private-grandchild-two', label: 'Grandchild', status: 'pending' }],
          },
        ],
      },
    ];
    await el.updateComplete;
    expect(messages).to.deep.equal([
      '<lr-task-list>: task nesting deeper than one level is ignored.',
    ]);
    expect(runtime.litIssuedWarnings!.has('lyra-task-list-nesting-depth')).to.be.true;
    expect(messages.join(' ')).to.not.contain('private-grandchild-one');
    expect(messages.join(' ')).to.not.contain('private-grandchild-two');

    messages.length = 0;
    delete runtime.litIssuedWarnings;
    el.items = [
      {
        ...deep[0]!,
        children: [
          {
            ...deep[0]!.children![0]!,
            children: [{ id: 'private-grandchild-three', label: 'Grandchild', status: 'pending' }],
          },
        ],
      },
    ];
    await el.updateComplete;
    expect(messages).to.deep.equal([]);
  } finally {
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
    console.warn = originalWarn;
  }
});

it('shows a visible completed-of-total summary counting only top-level success items', async () => {
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal('1 of 3 completed');
});

it('formats the completed-of-total summary with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-task-list lang="ar-EG" .items=${items}></lr-task-list>`,
  )) as LyraTaskList;
  const summary = el.shadowRoot!.querySelector('[part="summary"]')!.textContent!;
  const number = new Intl.NumberFormat('ar-EG');
  expect(summary).to.include(number.format(1));
  expect(summary).to.include(number.format(3));
});

it('toggles collapsed and fires lr-toggle on header click', async () => {
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLButtonElement;
  expect(header.tagName).to.equal('BUTTON');

  let firing = oneEvent(el, 'lr-toggle');
  header.click();
  let event = await firing;
  await el.updateComplete;
  expect(el.collapsed).to.be.true;
  expect(el.hasAttribute('collapsed')).to.be.true;
  expect((event as CustomEvent).detail).to.deep.equal({ expanded: false });
  expect(header.getAttribute('aria-expanded')).to.equal('false');
  expect((el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hidden).to.be.true;

  firing = oneEvent(el, 'lr-toggle');
  header.click();
  event = await firing;
  await el.updateComplete;
  expect(el.collapsed).to.be.false;
  expect((event as CustomEvent).detail).to.deep.equal({ expanded: true });
});

it('forwards host focus and blur to the disclosure button', async () => {
  const el = await fixture<LyraTaskList>(html`<lr-task-list .items=${items}></lr-task-list>`);
  const header = el.shadowRoot!.querySelector('button[part="header"]');

  await focusByKeyboard(el);
  expect(el.shadowRoot!.activeElement === header).to.equal(true);

  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('replays connected focus after the first render unless blur cancels it', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-task-list');
  wrapper.append(el);

  el.focus({ preventScroll: true });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('header');
  el.blur();

  const canceled = document.createElement('lr-task-list');
  wrapper.append(canceled);
  canceled.focus();
  canceled.blur();
  await canceled.updateComplete;
  expect(canceled.shadowRoot!.activeElement === null).to.equal(true);
});

it('renders a static, non-interactive heading (no button, no toggle) when without-collapse is set', async () => {
  const el = (await fixture(
    html`<lr-task-list .items=${items} without-collapse></lr-task-list>`,
  )) as LyraTaskList;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  expect(header.tagName).to.not.equal('BUTTON');
  expect(header.hasAttribute('aria-expanded')).to.be.false;
});

it('keeps native host focus, blur and click behavior with without-collapse', async () => {
  const el = await fixture<LyraTaskList>(html`<lr-task-list tabindex="0"></lr-task-list>`);
  const fromHost: boolean[] = [];
  let requests = 0;
  el.addEventListener('click', (event) => fromHost.push(event.composedPath()[0] === el));
  el.addEventListener('lr-toggle-request', () => requests++);

  el.withoutCollapse = true;
  el.click();
  await el.updateComplete;
  el.click();
  expect(fromHost).to.deep.equal([true, true]);
  expect(requests).to.equal(0);
  expect(el.collapsed).to.equal(false);

  await focusByKeyboard(el);
  expect(document.activeElement === el).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.blur();
  expect(document.activeElement === el).to.equal(false);
});

it('wraps either header shape in the configured heading level and supports the explicit none opt-out', async () => {
  const defaultList = (await fixture(
    html`<lr-task-list .items=${items}></lr-task-list>`,
  )) as LyraTaskList;
  expect(defaultList.shadowRoot!.querySelectorAll('[role="heading"]')).to.have.lengthOf(0);

  const collapsible = (await fixture(
    html`<lr-task-list heading-level="2" .items=${items}></lr-task-list>`,
  )) as LyraTaskList;
  const collapsibleHeading = collapsible.shadowRoot!.querySelector<HTMLElement>('[role="heading"]')!;
  expect(collapsibleHeading.getAttribute('aria-level')).to.equal('2');
  expect(collapsibleHeading.querySelectorAll('button[part="header"]')).to.have.lengthOf(1);

  const staticList = (await fixture(
    html`<lr-task-list heading-level="5" without-collapse .items=${items}></lr-task-list>`,
  )) as LyraTaskList;
  const staticHeading = staticList.shadowRoot!.querySelector<HTMLElement>('[role="heading"]')!;
  expect(staticHeading.getAttribute('aria-level')).to.equal('5');
  expect(staticHeading.querySelectorAll('[part="header"]')).to.have.lengthOf(1);

  const unheaded = (await fixture(
    html`<lr-task-list heading-level="none" .items=${items}></lr-task-list>`,
  )) as LyraTaskList;
  expect(unheaded.shadowRoot!.querySelectorAll('[role="heading"]')).to.have.lengthOf(0);

  const invalid = (await fixture(
    html`<lr-task-list heading-level="outside-range" .items=${items}></lr-task-list>`,
  )) as LyraTaskList;
  // An unknown level resolves to the declared default, which is no heading at all.
  expect(invalid.shadowRoot!.querySelectorAll('[role="heading"]')).to.have.lengthOf(0);
});

it('accepts without-collapse as a plain-HTML attribute', async () => {
  const el = (await fixture(html`<lr-task-list without-collapse></lr-task-list>`)) as LyraTaskList;
  expect(el.withoutCollapse).to.be.true;
});

it('accepts collapsed as a plain-HTML attribute', async () => {
  const el = (await fixture(html`<lr-task-list collapsed .items=${items}></lr-task-list>`)) as LyraTaskList;
  expect(el.collapsed).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hidden).to.be.true;
});

it('requests an opt-in controlled sibling reorder with Ctrl+ArrowDown', async () => {
  const el = (await fixture(html`<lr-task-list reorderable .items=${items}></lr-task-list>`)) as LyraTaskList;
  const row = el.shadowRoot!.querySelector('[part="item"][data-id="step-1"]') as HTMLElement;
  const events: CustomEvent[] = [];
  el.addEventListener('lr-reorder', (event) => events.push(event as CustomEvent));
  row.focus();

  row.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      composed: true,
      cancelable: true,
      ctrlKey: true,
    }),
  );
  await el.updateComplete;

  expect(events.length).to.equal(1);
  expect(events[0]!.detail).to.deep.equal({
    taskId: 'step-1',
    parentTaskId: null,
    fromIndex: 0,
    toIndex: 1,
  });
  expect(el.items.map((item) => item.id)).to.deep.equal(['step-1', 'step-2', 'step-3']);
});

it('fails reorder closed when any task identity is empty or blank', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list reorderable .items=${[
      { id: '', label: 'Empty', status: 'pending' },
      { id: 'valid', label: 'Valid', status: 'pending' },
    ]}></lr-task-list>
  `);
  let reorders = 0;
  el.addEventListener('lr-reorder', () => reorders++);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-id="valid"]')!;
  row.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowUp',
    bubbles: true,
    composed: true,
    cancelable: true,
    ctrlKey: true,
  }));
  expect(reorders).to.equal(0);
});

it('renders a dynamic detail-<id> slot per item for rich detail content', async () => {
  const el = (await fixture(html`
    <lr-task-list .items=${items}>
      <span slot="detail-step-2">extra chip content</span>
    </lr-task-list>
  `)) as LyraTaskList;
  const row = el.shadowRoot!.querySelector('[part="item"][data-id="step-2"]') as HTMLElement;
  const slot = row.querySelector('slot[name="detail-step-2"]') as HTMLSlotElement;
  expect(slot.assignedElements()[0]!.textContent).to.equal('extra chip content');
});

it('shows a shape-distinct status icon plus visually-hidden status text per item', async () => {
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[];
  expect(rows[0]!.querySelector('[part="status-icon"]')).to.exist;
  expect(rows[0]!.querySelector('.sr-only')!.textContent!.trim()).to.equal('Success');
  expect(rows[1]!.querySelector('.sr-only')!.textContent!.trim()).to.equal('Running');
});

it('normalizes foreign runtime task statuses to pending instead of throwing', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${[
      { id: 'foreign', label: 'Foreign', status: 42 },
      { id: 'null', label: 'Null', status: null },
    ] as unknown as TaskItem[]}></lr-task-list>
  `);
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
  expect(rows.map((row) => row.dataset['status'])).to.deep.equal(['pending', 'pending']);
  expect(rows.map((row) => row.querySelector('.sr-only')!.textContent!.trim()))
    .to.deep.equal(['Pending', 'Pending']);
});

it('drops a malformed (null) item instead of throwing (regression)', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${[null, { id: 'ok', label: 'Good', status: 'pending' }] as never}></lr-task-list>
  `);
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
  expect(rows).to.have.length(1);
  expect(rows[0]!.dataset['id']).to.equal('ok');
});

it('drops rows with a missing or non-string id instead of rendering an invalid id (regression)', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${[
      { label: 'no-id', status: 'pending' },
      { id: 42, label: 'numeric-id', status: 'pending' },
      { id: 'ok', label: 'Good', status: 'pending' },
    ] as never}></lr-task-list>
  `);
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
  expect(rows).to.have.length(1);
  expect(rows[0]!.dataset['id']).to.equal('ok');
});

it('does not throw with reorderable set and a malformed item present (regression)', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list reorderable .items=${[
      { label: 'no-id', status: 'pending' },
      { id: 'ok', label: 'Good', status: 'pending' },
    ] as never}></lr-task-list>
  `);
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
  expect(rows).to.have.length(1);
  expect(rows[0]!.dataset['id']).to.equal('ok');

  const numericId = await fixture<LyraTaskList>(html`
    <lr-task-list reorderable .items=${[{ id: 42, label: 'numeric-id', status: 'pending' }] as never}></lr-task-list>
  `);
  expect(numericId.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(0);
});

it('drops a malformed direct child instead of throwing, with or without reorderable (regression)', async () => {
  const malformedChildItems = [
    {
      id: 'parent',
      label: 'Parent',
      status: 'pending',
      children: [null, { label: 'no-id' }, { id: 'child', label: 'Child', status: 'pending' }],
    },
  ] as never;

  const plain = await fixture<LyraTaskList>(html`<lr-task-list .items=${malformedChildItems}></lr-task-list>`);
  const plainChildRows = plain.shadowRoot!.querySelectorAll('[part="item-children"] [part="item"]');
  expect(plainChildRows).to.have.length(1);
  expect((plainChildRows[0] as HTMLElement).dataset['id']).to.equal('child');

  const reorderable = await fixture<LyraTaskList>(html`
    <lr-task-list reorderable .items=${malformedChildItems}></lr-task-list>
  `);
  const reorderableChildRows = reorderable.shadowRoot!.querySelectorAll('[part="item-children"] [part="item"]');
  expect(reorderableChildRows).to.have.length(1);
  expect((reorderableChildRows[0] as HTMLElement).dataset['id']).to.equal('child');
});

it('renders an incomplete step with its own glyph, localized text and neutral color, not counted complete', async () => {
  const el = (await fixture(html`<lr-task-list
    .items=${[
      { id: 'a', label: 'A', status: 'success' },
      { id: 'b', label: 'B', status: 'incomplete' },
      { id: 'c', label: 'C', status: 'pending' },
    ] as TaskItem[]}
  ></lr-task-list>`)) as LyraTaskList;
  const row = el.shadowRoot!.querySelector('[data-id="b"]') as HTMLElement;
  expect(row.dataset['status']).to.equal('incomplete');
  expect(row.querySelector('.sr-only')!.textContent).to.equal('Incomplete');
  const pendingIcon = el.shadowRoot!.querySelector('[data-id="c"] [part="status-icon"]')!.innerHTML;
  expect(row.querySelector('[part="status-icon"]')!.innerHTML).to.not.equal(pendingIcon);
  const icon = row.querySelector('[part="status-icon"]') as HTMLElement;
  expect(getComputedStyle(icon).color).to.equal(resolvedColorToken(icon, '--lr-color-text-quiet'));
  expect(el.shadowRoot!.textContent).to.contain('1 of 3');
  el.strings = { statusIncomplete: 'Inachevé' };
  await el.updateComplete;
  expect(row.querySelector('.sr-only')!.textContent).to.equal('Inachevé');
});

describe('status-change announcements', () => {
  async function getLiveRegionText(el: LyraTaskList, mode: 'polite' | 'assertive' = 'polite'): Promise<string> {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return el.shadowRoot!.querySelector(`lr-live-region[mode="${mode}"]`)!.shadowRoot!.querySelector('[part="region"]')!
      .textContent!;
  }

  it('never announces on first sight (mount)', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    expect(await getLiveRegionText(el, 'polite')).to.equal('');
    expect(await getLiveRegionText(el, 'assertive')).to.equal('');
  });

  it('treats reconnect data as a new baseline and does not expose detached status history', async () => {
    const el = document.createElement('lr-task-list') as LyraTaskList;
    el.items = [{ id: 'step', label: 'Fetch data', status: 'pending' }];
    document.body.append(el);
    await el.updateComplete;
    el.remove();

    el.items = [{ id: 'step', label: 'Fetch data', status: 'running' }];
    await el.updateComplete;
    el.items = [{ id: 'step', label: 'Fetch data', status: 'success' }];
    await el.updateComplete;
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(await getLiveRegionText(el, 'polite')).to.equal('');
      expect(await getLiveRegionText(el, 'assertive')).to.equal('');

      el.items = [{ id: 'step', label: 'Fetch data', status: 'error' }];
      await el.updateComplete;
      expect(await getLiveRegionText(el, 'assertive')).to.equal('Step failed: Fetch data');
    } finally {
      el.remove();
    }
  });

  it('announces a step starting (pending -> running)', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    el.items = items.map((it) => (it.id === 'step-3' ? { ...it, status: 'running' } : it));
    await el.updateComplete;
    expect(await getLiveRegionText(el, 'polite')).to.equal('Step started: Write summary');
  });

  it('announces a step completing (running -> success)', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    el.items = items.map((it) => (it.id === 'step-2' ? { ...it, status: 'success' } : it));
    await el.updateComplete;
    expect(await getLiveRegionText(el, 'polite')).to.equal('Step completed: Search the web');
  });

  it('announces a step stopped mid-run (running -> incomplete) politely, as Incomplete', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    el.items = items.map((it) => (it.id === 'step-2' ? { ...it, status: 'incomplete' } : it));
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector<HTMLElementTagNameMap['lr-live-region']>('lr-live-region[mode="polite"]')!;
    expect(region.mode).to.equal('polite');
    expect(await getLiveRegionText(el, 'polite')).to.equal('Search the web: Incomplete');
    el.items = items;
    el.strings = {
      statusIncomplete: 'Inachevé',
      taskListStepIncompleteAnnounce: '{status} : {label}',
    };
    await el.updateComplete;
    el.items = items.map((it) => (it.id === 'step-2' ? { ...it, status: 'incomplete' } : it));
    await el.updateComplete;
    expect(await getLiveRegionText(el, 'polite')).to.equal('Inachevé : Search the web');
  });

  it('announces a step failing (running -> error), assertively', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    el.items = items.map((it) => (it.id === 'step-2' ? { ...it, status: 'error' } : it));
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector<HTMLElementTagNameMap['lr-live-region']>('lr-live-region[mode="assertive"]')!;
    expect(region.mode).to.equal('assertive');
    expect(await getLiveRegionText(el, 'assertive')).to.equal('Step failed: Search the web');
  });

  it('retains both assertive and polite announcements when two steps transition in one batch', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    el.items = items.map((it) => {
      if (it.id === 'step-2') return { ...it, status: 'error' };
      if (it.id === 'step-3') return { ...it, status: 'running' };
      return it;
    });
    await el.updateComplete;

    expect(await getLiveRegionText(el, 'assertive')).to.equal('Step failed: Search the web');
    expect(await getLiveRegionText(el, 'polite')).to.equal('Step started: Write summary');
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)?.textContent ?? '').to.include('Step failed: Search the web');
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '').to.include('Step started: Write summary');
  });

  it('announces one-level-deep child status changes too', async () => {
    const withChildren: TaskItem[] = [
      { id: 'parent', label: 'Parent', status: 'running', children: [{ id: 'child', label: 'Child', status: 'pending' }] },
    ];
    const el = (await fixture(html`<lr-task-list .items=${withChildren}></lr-task-list>`)) as LyraTaskList;
    el.items = [
      { id: 'parent', label: 'Parent', status: 'running', children: [{ id: 'child', label: 'Child', status: 'success' }] },
    ];
    await el.updateComplete;
    expect(await getLiveRegionText(el, 'polite')).to.equal('Step completed: Child');
  });
});

it('honors a programmatic accessibleLabel binding on the owned task list', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .accessibleLabel=${'Deployment tasks'}></lr-task-list>
  `);
  expect(el.shadowRoot!.querySelector('[role="list"]')!.getAttribute('aria-label')).to.equal('Deployment tasks');
});

it('localizes the default "Tasks" heading via .strings while a customized heading renders as-is', async () => {
  const localized = (await fixture(
    html`<lr-task-list .strings=${{ taskListLabel: 'Étapes' }}></lr-task-list>`,
  )) as LyraTaskList;
  expect(localized.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Étapes');

  const custom = (await fixture(
    html`<lr-task-list
      heading="Plan"
      .strings=${{ taskListLabel: 'Étapes' }}
    ></lr-task-list>`,
  )) as LyraTaskList;
  expect(custom.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Plan');

  const explicitEnglish = (await fixture(
    html`<lr-task-list heading="Tasks" .strings=${{ taskListLabel: 'Étapes' }}></lr-task-list>`,
  )) as LyraTaskList;
  expect(explicitEnglish.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Tasks');

  const empty = (await fixture(
    html`<lr-task-list heading="" .strings=${{ taskListLabel: 'Étapes' }}></lr-task-list>`,
  )) as LyraTaskList;
  expect(empty.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('');
});

describe('size / frame escape hatches', () => {
  it('defaults to size="m", frame="card"', async () => {
    const el = (await fixture(html`<lr-task-list></lr-task-list>`)) as LyraTaskList;
    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    expect(el.hasAttribute('compact')).to.be.false;
  });

  it('size="s" tightens header/body padding and body gap via dedicated cssprops, falling back to tuned defaults', async () => {
    const nonCompact = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    const defaultHeaderPadding = getComputedStyle(nonCompact.shadowRoot!.querySelector('[part="header"]')!).padding;
    const defaultBodyPadding = getComputedStyle(nonCompact.shadowRoot!.querySelector('[part="body"]')!).padding;
    const defaultGap = getComputedStyle(nonCompact.shadowRoot!.querySelector('[part="body"]')!).gap;

    const el = (await fixture(html`<lr-task-list .items=${items} size="s"></lr-task-list>`)) as LyraTaskList;
    expect(el.getAttribute('size')).to.equal('s');
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    // Falls back to the tuned compact defaults, which are tighter than the non-compact padding/gap
    // read above.
    expect(getComputedStyle(header).padding).to.not.equal(defaultHeaderPadding);
    expect(getComputedStyle(body).padding).to.not.equal(defaultBodyPadding);
    expect(getComputedStyle(body).gap).to.not.equal(defaultGap);

    el.style.setProperty('--lr-task-list-compact-header-padding', '1px 2px');
    el.style.setProperty('--lr-task-list-compact-body-padding', '3px 4px 5px');
    el.style.setProperty('--lr-task-list-compact-gap', '6px');
    expect(getComputedStyle(header).padding).to.equal('1px 2px');
    expect(getComputedStyle(body).padding).to.equal('3px 4px 5px');
    expect(getComputedStyle(body).gap).to.equal('6px');
  });

  it('tightens the header gap under size="s" too, not just its padding, via its own retunable cssprop', async () => {
    const nonCompact = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    const defaultHeaderGap = getComputedStyle(nonCompact.shadowRoot!.querySelector('[part="header"]')!).gap;

    const el = (await fixture(html`<lr-task-list .items=${items} size="s"></lr-task-list>`)) as LyraTaskList;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(getComputedStyle(header).gap).to.not.equal(defaultHeaderGap);

    el.style.setProperty('--lr-task-list-compact-header-gap', '7px');
    expect(getComputedStyle(header).gap).to.equal('7px');
  });

  it('reduces dense header typography through a dedicated retunable cssprop', async () => {
    const regular = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    const regularHeader = regular.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const compact = (await fixture(html`<lr-task-list size="s" .items=${items}></lr-task-list>`)) as LyraTaskList;
    const compactHeader = compact.shadowRoot!.querySelector('[part="header"]') as HTMLElement;

    expect(Number.parseFloat(getComputedStyle(compactHeader).fontSize)).to.be.lessThan(
      Number.parseFloat(getComputedStyle(regularHeader).fontSize),
    );

    compact.style.setProperty('--lr-task-list-compact-header-font-size', '11px');
    expect(getComputedStyle(compactHeader).fontSize).to.equal('11px');
  });

  it('frame="plain" removes [part="base"]\'s border and background', async () => {
    const cardEl = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    const cardBase = cardEl.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(cardBase).borderTopStyle).to.equal('solid');

    const plainEl = (await fixture(
      html`<lr-task-list .items=${items} frame="plain"></lr-task-list>`,
    )) as LyraTaskList;
    const plainBase = plainEl.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(plainBase).borderTopStyle).to.equal('none');
    expect(getComputedStyle(plainBase).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('frame="card" keeps the border and background, and reassigning frame re-renders the chrome', async () => {
    const el = (await fixture(html`<lr-task-list .items=${items} frame="card"></lr-task-list>`)) as LyraTaskList;
    const baseEl = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(baseEl).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(baseEl).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

    el.frame = 'plain';
    await el.updateComplete;
    expect(el.getAttribute('frame')).to.equal('plain');
    expect(getComputedStyle(baseEl).borderTopStyle).to.equal('none');

    el.frame = 'card';
    await el.updateComplete;
    expect(getComputedStyle(baseEl).borderTopStyle).to.equal('solid');
  });

  it('gives the superseded `appearance` attribute no effect at all -- the rename left no alias', async () => {
    const el = (await fixture(
      html`<lr-task-list .items=${items} appearance="plain"></lr-task-list>`,
    )) as LyraTaskList;
    expect(el.frame).to.equal('card');
    const baseEl = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(baseEl).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(baseEl).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });
});

describe('header hover cascade', () => {
  it('applies a consumer ::part(header):hover override under a real pointer', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-task-list.consumer-hover::part(header):hover { background: rgb(1, 2, 3); }
        </style>
        <lr-task-list class="consumer-hover"></lr-task-list>
      </div>
    `);
    const el = wrapper.querySelector('lr-task-list') as LyraTaskList;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLButtonElement;
    const rect = header.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => getComputedStyle(header).backgroundColor === 'rgb(1, 2, 3)');
      expect(getComputedStyle(header).backgroundColor).to.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });
});

it('is accessible collapsed, with no items', async () => {
  const el = (await fixture(html`<lr-task-list></lr-task-list>`)) as LyraTaskList;
  await expect(el).to.be.accessible();
});

it('is accessible expanded, with items, children, and detail text', async () => {
  const withChildren: TaskItem[] = [
    ...items,
    {
      id: 'parent',
      label: 'Refactor module',
      status: 'error',
      detail: 'Failed on the last file',
      children: [{ id: 'child-1', label: 'Update imports', status: 'success' }],
    },
  ];
  const el = (await fixture(html`<lr-task-list .items=${withChildren}></lr-task-list>`)) as LyraTaskList;
  await expect(el).to.be.accessible();
});

it('contains unbroken public item labels/details in a 256px allocation', async () => {
  const long = `task-${'identifier'.repeat(180)}`;
  const el = (await fixture(html`
    <div style="inline-size:256px">
      <lr-task-list
        .items=${[{ id: 'long', label: long, detail: long, status: 'running' }]}
      ></lr-task-list>
    </div>
  `)).querySelector('lr-task-list') as LyraTaskList;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="item-label"]')!;
  const detail = el.shadowRoot!.querySelector<HTMLElement>('[part="item-detail"]')!;
  expect(Math.ceil(el.getBoundingClientRect().width)).to.be.at.most(256);
  expect(label.scrollWidth).to.be.at.most(Math.ceil(label.getBoundingClientRect().width) + 1);
  expect(detail.scrollWidth).to.be.at.most(Math.ceil(detail.getBoundingClientRect().width) + 1);
});

it('exposes component-scoped status icon colors', async () => {
  const el = (await fixture(html`
    <lr-task-list
      style="
        --lr-task-list-running-color: rgb(1, 2, 3);
        --lr-task-list-success-color: rgb(4, 5, 6);
        --lr-task-list-error-color: rgb(7, 8, 9);
      "
      .items=${[
        { id: 'run', label: 'Run', status: 'running' },
        { id: 'ok', label: 'Ok', status: 'success' },
        { id: 'bad', label: 'Bad', status: 'error' },
      ]}
    ></lr-task-list>
  `)) as LyraTaskList;
  const color = (id: string) =>
    getComputedStyle(el.shadowRoot!.querySelector(`[data-id="${id}"] [part="status-icon"]`)!).color;
  expect(color('run')).to.equal('rgb(1, 2, 3)');
  expect(color('ok')).to.equal('rgb(4, 5, 6)');
  expect(color('bad')).to.equal('rgb(7, 8, 9)');
});

it('renders each status label visually hidden, not duplicated as visible text', async () => {
  // The status is conveyed visually by `[part="status-icon"]` and to assistive tech by an
  // `.sr-only` sibling. Without the shared `srOnly` sheet in this shadow root that sibling painted
  // too, so every row showed its status word next to the icon.
  const el = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
  await el.updateComplete;

  const marker = el.shadowRoot!.querySelector('.sr-only') as HTMLElement;
  const rect = marker.getBoundingClientRect();
  expect(rect.width, 'sr-only marker width').to.be.at.most(1);
  expect(rect.height, 'sr-only marker height').to.be.at.most(1);
});

it('caps the number of rendered rows for a very large items array', async () => {
  const manyItems: TaskItem[] = Array.from({ length: 600 }, (_, i) => ({
    id: `task-${i}`,
    label: `Task ${i}`,
    status: 'pending',
  }));
  const el = (await fixture(html`<lr-task-list .items=${manyItems}></lr-task-list>`)) as LyraTaskList;
  await el.updateComplete;
  const rendered = el.shadowRoot!.querySelectorAll('[role="listitem"]');
  expect(rendered.length).to.be.lessThan(600);
  expect(rendered.length).to.be.greaterThan(0);
});

describe('card chrome theming hooks', () => {
  const part = (el: LyraTaskList, name: string) =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it('repaints the card through --lr-task-list-bg/-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-task-list
        .items=${items}
        style="--lr-task-list-bg: rgb(1, 2, 3); --lr-task-list-border-color: rgb(4, 5, 6); --lr-task-list-radius: 11px"
      ></lr-task-list>
    `)) as LyraTaskList;
    const chrome = getComputedStyle(part(el, 'base'));
    expect(chrome.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(chrome.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(chrome.borderTopLeftRadius).to.equal('11px');
    expect(getComputedStyle(part(el, 'body')).borderTopColor).to.equal('rgb(4, 5, 6)');
  });

  it('leaves the card paint byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`<lr-task-list .items=${items}></lr-task-list>`)) as LyraTaskList;
    const tokened = (await fixture(html`
      <lr-task-list
        .items=${items}
        style="--lr-task-list-bg: var(--lr-color-surface); --lr-task-list-border-color: var(--lr-color-border); --lr-task-list-radius: var(--lr-radius)"
      ></lr-task-list>
    `)) as LyraTaskList;
    const unset = getComputedStyle(part(control, 'base'));
    const explicit = getComputedStyle(part(tokened, 'base'));
    expect(unset.backgroundColor).to.equal(explicit.backgroundColor);
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(part(control, 'body')).borderTopColor).to.equal(
      getComputedStyle(part(tokened, 'body')).borderTopColor,
    );
  });

  // The header is a borderless button, so the card edge is that control's only visible boundary
  // (WCAG 2.2 SC 1.4.11): it stays on the control tier even when the decorative input is set.
  it('keeps the card edge and divider on the --lr-color-border control tier, not the subtle tier', async () => {
    const el = (await fixture(html`
      <lr-task-list data-lr-theme-scope
        .items=${items}
        style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(7, 8, 9)"
      ></lr-task-list>
    `)) as LyraTaskList;
    expect(getComputedStyle(part(el, 'base')).borderTopColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(part(el, 'body')).borderTopColor).to.equal('rgb(10, 20, 30)');
  });
});

describe('header text contrast at rest, hover and press', () => {
  afterEach(async () => {
    await resetMouse();
  });

  for (const theme of ['light', 'dark'] as const) {
    it(`keeps the label and summary readable and following the header colour (${theme})`, async () => {
      const wrapper = await fixture<HTMLElement>(
        html`<div data-lr-theme=${theme}><lr-task-list data-lr-theme-scope style="--lr-transition-fast: 0s" .items=${items}></lr-task-list></div>`,
      );
      const el = wrapper.querySelector('lr-task-list') as LyraTaskList;
      await el.updateComplete;
      const root = el.shadowRoot!;
      const header = root.querySelector<HTMLElement>('button[part="header"]')!;
      const base = root.querySelector<HTMLElement>('[part="base"]')!;
      const texts = ['label', 'summary'].map((partName) => root.querySelector<HTMLElement>(`[part="${partName}"]`)!);
      const assertContrast = (state: string): void => {
        const background = effectiveBackground(header, base);
        for (const node of texts) {
          expect(
            contrastRatio(getComputedStyle(node).color, background),
            `${state} ${node.getAttribute('part')}`,
          ).to.be.at.least(4.5);
        }
      };
      assertContrast('rest');

      const restBackground = getComputedStyle(header).backgroundColor;
      await hoverUntilMatched(header, 'task-list header under the pointer');
      await waitUntil(() => getComputedStyle(header).backgroundColor !== restBackground, 'hover background');
      const brand = resolvedColorToken(root, '--lr-color-brand');
      expect(texts.map((node) => getComputedStyle(node).color)).to.deep.equal([brand, brand]);
      assertContrast('hover');
      const hoverBackground = getComputedStyle(header).backgroundColor;

      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => getComputedStyle(header).backgroundColor !== hoverBackground, 'pressed background');
        const body = resolvedColorToken(root, '--lr-color-text');
        await waitUntil(
          () => texts.every((node) => getComputedStyle(node).color === body),
          'pressed header text returns to the body colour',
        );
        assertContrast('pressed');
      } finally {
        await sendMouse({ type: 'up' });
      }
    });
  }
});


it('paints the pressed header from --lr-task-list-header-active-bg', async () => {
  const el = await fixture<LyraTaskList>(html`<lr-task-list data-lr-theme-scope style="--lr-transition-fast: 0s; --lr-task-list-header-active-bg: rgb(1, 2, 3)" .items=${items}></lr-task-list>`);
  const target = el.shadowRoot!.querySelector<HTMLElement>('button[part="header"]')!;
  try {
    await hoverUntilMatched(target, 'pressed target never reached hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)', 'the active token never painted');
  } finally {
    await resetMouse();
  }
});

describe('lr-task-list deprecated --lr-task-list-background alias', () => {
  const fill = (el: LyraTaskList): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).backgroundColor;

  it('paints from --lr-task-list-bg, keeps honouring --lr-task-list-background as its fallback, and lets --lr-task-list-bg win', async () => {
    const canonical = await fixture<LyraTaskList>(html`<lr-task-list .items=${items} style="--lr-task-list-bg: rgb(1, 2, 3)"></lr-task-list>`);
    const alias = await fixture<LyraTaskList>(html`<lr-task-list .items=${items} style="--lr-task-list-background: rgb(1, 2, 3)"></lr-task-list>`);
    const both = await fixture<LyraTaskList>(
      html`<lr-task-list .items=${items} style="--lr-task-list-bg: rgb(4, 5, 6); --lr-task-list-background: rgb(1, 2, 3)"></lr-task-list>`,
    );
    expect(fill(canonical)).to.equal('rgb(1, 2, 3)');
    expect(fill(alias)).to.not.equal('rgb(1, 2, 3)');
    expect(fill(both)).to.equal('rgb(4, 5, 6)');
  });
});

for (const [offset, expected] of [['0px', '-3px'], ['5px', '-8px'], ['-5px', '-3px']]) {
  it(`keeps the clipped focus ring inward with authored offset ${offset}`, async () => {
    const el = await fixture<LyraTaskList>(html`
      <lr-task-list data-lr-theme-scope .items=${items} style=${`--lr-focus-ring-width: 3px; --lr-focus-ring-offset: ${offset}`}></lr-task-list>
    `);
    for (const part of ['header']) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await focusByKeyboard(target);
      expect(el.shadowRoot!.activeElement === target).to.equal(true);
      const computed = getComputedStyle(target);
      expect(computed.outlineStyle).to.equal('solid');
      expect(computed.outlineWidth).to.equal('3px');
      expect(computed.outlineOffset).to.equal(expected);
    }
  });
}

it('dispatches a native header click through the cancelable lifecycle when the host is clicked', async () => {
  const el = await fixture<LyraTaskList>(html`<lr-task-list .items=${items}></lr-task-list>`);
  const header = el.shadowRoot!.querySelector('button[part="header"]');
  const fromHeader: boolean[] = [];
  const requests: boolean[] = [];
  const toggles: boolean[] = [];
  el.addEventListener('click', (event) => fromHeader.push(event.composedPath()[0] === header));
  el.addEventListener('lr-toggle-request', (event) => requests.push(event.detail.expanded));
  el.addEventListener('lr-toggle-request', (event) => event.preventDefault(), { once: true });
  el.addEventListener('lr-toggle', (event) => toggles.push(event.detail.expanded));

  el.click();
  expect(el.collapsed).to.equal(false);
  expect(toggles).to.deep.equal([]);

  el.click();
  expect(el.collapsed).to.equal(true);
  expect(fromHeader).to.deep.equal([true, true]);
  expect(requests).to.deep.equal([false, false]);
  expect(toggles).to.deep.equal([false]);
});


it('routes post-adoption task-window announcements to the destination document once', async () => {
  const message = 'Task window 500';
  const count = (owner: Document) => [...owner.querySelectorAll('[data-lr-live-region="polite"] > div')]
    .filter((node) => node.textContent === message).length;
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .strings=${{ taskListLimit: 'Task window {count}' }}></lr-task-list>
  `);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const destination = frame.contentDocument!;
  try {
    destination.body.append(destination.adoptNode(el));
    await el.updateComplete;
    el.items = Array.from({ length: 501 }, (_, index) => ({ id: `task-${index}`, label: `Task ${index}`, status: 'pending' as const }));
    await el.updateComplete;
    expect(el.ownerDocument === destination).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(500);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(message);
    expect(count(destination)).to.equal(1);
    expect(count(document)).to.equal(0);
    el.requestUpdate();
    await el.updateComplete;
    expect(count(destination)).to.equal(1);
  } finally {
    document.adoptNode(el);
    el.remove();
    frame.remove();
  }
});

it('drops an immutable platform row whose identity getter throws and retains the later valid task', async () => {
  let reads = 0;
  const malformed = Object.defineProperty(new Blob(['opaque task']), 'id', {
    get() { reads += 1; throw new Error('identity is unavailable'); },
  });
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${[malformed, { id: 'safe-task', label: 'Safe task', status: 'pending' }]}></lr-task-list>
  `);
  expect(reads).to.equal(0);
  expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')].map((row) => row.dataset['id'])).to.deep.equal(['safe-task']);
  expect(el.shadowRoot!.querySelector('[part="summary"]')?.textContent?.trim()).to.equal('0 of 1 completed');
});

it('ignores a queued disclosure activation after the host switches to a static heading', async () => {
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list .items=${[{ id: 'check', label: 'Check the result', status: 'pending' }]}></lr-task-list>
  `);
  const previous = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!;
  const events: string[] = [];
  el.addEventListener('lr-toggle-request', () => events.push('request'));
  el.addEventListener('lr-toggle', () => events.push('toggle'));
  el.withoutCollapse = true;
  previous.click();
  await el.updateComplete;
  expect(el.collapsed).to.equal(false);
  expect(events).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="header"]')?.localName).to.equal('div');
  el.withoutCollapse = false;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!.click();
  expect(events).to.deep.equal(['request', 'toggle']);
});

it('re-seeds legacy status tracking silently when treeSource is cleared', async () => {
  const source = {
    revision: 1,
    total: 1,
    rowAt: () => ({ id: 'src-1', depth: 0, value: { id: 'src-1', label: 'Source step', status: 'running' as const } }),
    summary: () => ({ total: 1, completed: 0 }),
  };
  const el = await fixture<LyraTaskList>(html`
    <lr-task-list
      .items=${[{ id: 'step-1', label: 'Build', status: 'pending' }]}
      .treeSource=${source}
    ></lr-task-list>
  `);
  const regions = [...el.shadowRoot!.querySelectorAll('lr-live-region')] as Array<HTMLElement & {
    announce(text: string, options?: unknown): void;
  }>;
  const announced: string[] = [];
  const originals = regions.map((region) => region.announce.bind(region));
  regions.forEach((region, index) => {
    region.announce = (message: string, options?: unknown) => {
      announced.push(message);
      originals[index]!(message, options);
    };
  });
  try {
    el.treeSource = undefined;
    await el.updateComplete;
    expect(announced).to.deep.equal([]);

    el.items = [{ id: 'step-1', label: 'Build', status: 'success' }];
    await el.updateComplete;
    expect(announced.length).to.equal(1);
    expect(announced[0]).to.include('Build');
  } finally {
    regions.forEach((region, index) => {
      region.announce = originals[index]!;
    });
  }
});

it('transitions the interactive header and focusable items and disables transitions under reduced motion', async () => {
  const el = await fixture<LyraTaskList>(html`<lr-task-list reorderable .items=${items}></lr-task-list>`);
  const header = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="header"]')!;
  const item = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][tabindex]')!;

  expect(getComputedStyle(header).transitionProperty).to.include('background-color');
  expect(getComputedStyle(item).transitionProperty).to.include('background-color');

  try {
    await setReducedMotion('reduce');
    expect(getComputedStyle(header).transitionProperty).to.equal('none');
    expect(getComputedStyle(item).transitionProperty).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
  }
});
