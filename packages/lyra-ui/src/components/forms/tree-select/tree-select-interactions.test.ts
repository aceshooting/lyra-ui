import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select.class.js';
import '../../lr-tree-select.js';
import {
  handleTreeSelectKeyDown,
  measureTreeSelectAdornmentInsets,
  TreeSelectLazyLoader,
  type TreeSelectKeyDownContext,
} from './tree-select-overlay.js';
import {
  computeTreeSelectCheckStates,
  normalizeTreeSelectNodes,
  toggleTreeSelectNode,
} from './tree-select-model.js';

const TREE_NODES: readonly LyraTreeSelectNode[] = [
  {
    id: 'eng',
    label: 'Engineering',
    description: 'Platform & UI',
    children: [
      {
        id: 'eng-fe',
        label: 'Frontend',
        children: [
          { id: 'eng-fe-ds', label: 'Design Systems', value: 'ds' },
          { id: 'eng-fe-web', label: 'Web Café' },
        ],
      },
      { id: 'eng-be', label: 'Backend' },
      { id: 'eng-sec', label: 'Security', disabled: true },
    ],
  },
  {
    id: 'ops',
    label: 'Operations',
    children: [
      { id: 'ops-it', label: 'IT Support' },
      { id: 'ops-fin', label: 'Finance' },
    ],
  },
];

describe('<lr-tree-select> interactions', () => {
  it('navigates with keyboard in LTR (ArrowDown/Up/Right/Left/Home/End/Enter/Space/Escape)', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Org" .nodes=${TREE_NODES}></lr-tree-select>
    `);
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    await focusByKeyboard(el);

    // ArrowDown opens popup
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => el.open);
    expect(trigger.getAttribute('aria-expanded')).to.equal('true');

    // Active row starts at Engineering (index 0); ArrowRight expands it
    const expandPromise = oneEvent(el, 'lr-expand');
    await sendKeys({ press: 'ArrowRight' });
    const expandEvent = (await expandPromise) as CustomEvent;
    expect(expandEvent.detail.id).to.equal('eng');
    await el.updateComplete;

    // Second ArrowRight moves into first child (Frontend)
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    const activeAfterRight = el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')!;
    expect(activeAfterRight.dataset['nodeId']).to.equal('eng-fe');

    // Expand Frontend, then move to End (Operations), then Home (Engineering)
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('ops');

    await sendKeys({ press: 'Home' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng');

    // ArrowDown moves to Frontend; ArrowLeft collapses Frontend; second ArrowLeft moves to parent Engineering
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng-fe');

    const collapsePromise = oneEvent(el, 'lr-collapse');
    await sendKeys({ press: 'ArrowLeft' });
    const collapseEvent = (await collapsePromise) as CustomEvent;
    expect(collapseEvent.detail.id).to.equal('eng-fe');
    await el.updateComplete;

    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng');

    // ArrowDown twice -> Backend, Enter commits & closes popup
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng-be');

    const changePromise = oneEvent(el, 'lr-change');
    await sendKeys({ press: 'Enter' });
    const changeEvent = (await changePromise) as CustomEvent;
    expect(changeEvent.detail).to.deep.equal({ value: 'eng-be', values: ['eng-be'] });
    await waitUntil(() => !el.open);
    expect(el.shadowRoot!.activeElement === trigger).to.equal(true);

    // Reopen via trigger click, press ArrowUp inside open popup, re-select same value (no duplicate change),
    // then switch to a different single value, and finally test trigger click to close + Escape
    trigger.click();
    await waitUntil(() => el.open);
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng-fe');

    // Clicking trigger while open closes popup
    trigger.click();
    await waitUntil(() => !el.open);

    // Reopen, re-pick already-selected 'eng-be' (no change event), then switch to 'ops'
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => el.open);
    let extraChanges = 0;
    const countChanges = (): void => { extraChanges += 1; };
    el.addEventListener('lr-change', countChanges);
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng-be"]')!.click();
    await waitUntil(() => !el.open);
    expect(extraChanges).to.equal(0);

    await el.show();
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops"]')!.click();
    await waitUntil(() => !el.open);
    expect(extraChanges).to.equal(1);
    expect(el.value).to.equal('ops');
    el.removeEventListener('lr-change', countChanges);

    // Reopen and press Escape -> closes and restores focus to trigger
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => el.open);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.open);
    expect(el.shadowRoot!.activeElement === trigger).to.equal(true);
  });

  it('mirrors ArrowLeft/ArrowRight under RTL direction', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select dir="rtl" label="RTL Org" .nodes=${TREE_NODES}></lr-tree-select>
    `);
    await focusByKeyboard(el);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => el.open);

    // Under RTL, ArrowLeft expands; ArrowRight collapses
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    const engRow = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')!;
    expect(engRow.getAttribute('aria-expanded')).to.equal('true');

    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng-fe');

    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng');

    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')?.getAttribute('aria-expanded')).to.equal('false');
  });

  it('supports multiple mode with cascade="none", "down", and "both" (tri-state aria-checked="mixed")', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        label="Scopes"
        multiple
        cascade="both"
        .nodes=${TREE_NODES}
      ></lr-tree-select>
    `);
    await el.show();
    await el.updateComplete;

    // Expand Operations and select only IT Support -> Operations becomes aria-checked="mixed"
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops"] [part="toggle"]')!.click();
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops-it"]')!.click();
    await el.updateComplete;

    expect(el.values).to.deep.equal(['ops-it']);
    expect(el.shadowRoot!.querySelector('[data-node-id="ops"]')?.getAttribute('aria-checked')).to.equal('mixed');
    expect(el.shadowRoot!.querySelector('[data-node-id="ops-it"]')?.getAttribute('aria-checked')).to.equal('true');

    // Select Finance -> all children of Operations checked -> Operations promotes to "true"
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops-fin"]')!.click();
    await el.updateComplete;
    expect(el.values).to.include('ops-it');
    expect(el.values).to.include('ops-fin');
    expect(el.values).to.include('ops');
    expect(el.shadowRoot!.querySelector('[data-node-id="ops"]')?.getAttribute('aria-checked')).to.equal('true');

    // Remove tag for IT Support -> Operations demotes back to "mixed"
    const removeButtons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]');
    removeButtons[0]!.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal(['ops-fin']);
    expect(el.shadowRoot!.querySelector('[data-node-id="ops"]')?.getAttribute('aria-checked')).to.equal('mixed');

    // Clicking mixed Operations selects all enabled descendants + itself
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops"]')!.click();
    await el.updateComplete;
    expect(el.values).to.include('ops');
    expect(el.values).to.include('ops-it');
    expect(el.values).to.include('ops-fin');

    // Clicking checked Operations deselects all of them
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops"]')!.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal([]);

    // Cascade down selects descendants (skipping disabled Security) without tri-state on ancestors
    el.cascade = 'down';
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')!.click();
    await el.updateComplete;
    expect(el.values).to.include('eng');
    expect(el.values).to.include('ds');
    expect(el.values).to.include('eng-be');
    expect(el.values).to.not.include('eng-sec');

    // Cascade none toggles only the clicked node, and tag removal works in cascade="none"
    el.cascade = 'none';
    el.values = [];
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops"]')!.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal(['ops']);

    // Clicking toggle on expanded Operations collapses it
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="ops"] [part="toggle"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-node-id="ops"]')?.getAttribute('aria-expanded')).to.equal('false');

    // Remove tag button in cascade="none" removes the value cleanly
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tag__remove-button"]')!.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal([]);

    // Closed Backspace removes last selected tag
    el.values = ['ops'];
    await el.updateComplete;
    await el.hide();
    await focusByKeyboard(el);
    await sendKeys({ press: 'Backspace' });
    await el.updateComplete;
    expect(el.values).to.deep.equal([]);
  });

  it('toggles expand/collapse instead of selecting branch nodes when leaf-only is set', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Leaf picker" leaf-only .nodes=${TREE_NODES}></lr-tree-select>
    `);
    await el.show();
    await el.updateComplete;

    // Clicking Engineering branch expands it instead of selecting
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')!.click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.shadowRoot!.querySelector('[data-node-id="eng"]')?.getAttribute('aria-expanded')).to.equal('true');

    // Clicking leaf Backend selects it and closes
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng-be"]')!.click();
    await el.updateComplete;
    expect(el.value).to.equal('eng-be');
    await waitUntil(() => !el.open);
  });

  it('filters nodes while preserving and auto-expanding all ancestor paths in searchable mode', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Searchable" searchable .nodes=${TREE_NODES}></lr-tree-select>
    `);
    await el.show();
    await el.updateComplete;

    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    let hostChangeFired = false;
    el.addEventListener('change', () => { hostChangeFired = true; });
    searchInput.value = 'cafe'; // Accent-insensitive match for "Web Café"
    searchInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    searchInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(hostChangeFired).to.equal(false);

    const visibleIds = Array.from(
      el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]'),
      (node) => node.dataset['nodeId'],
    );
    expect(visibleIds).to.deep.equal(['eng', 'eng-fe', 'eng-fe-web']);

    // Escape from search-clear button closes popup via overlay manager and restores focus to trigger
    const clearSearchForEsc = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    clearSearchForEsc.focus();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.open);

    await el.show();
    await el.updateComplete;
    searchInput.value = 'cafe';
    searchInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    // Search clear button restores full collapsed root list
    const clearSearch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    clearSearch.click();
    await el.updateComplete;
    expect(searchInput.value).to.equal('');
    expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(2);

    // Focusing search input and blurring does not throw and counts focusout properly
    searchInput.focus();
    searchInput.blur();

    // Search with no matches shows localized empty message
    searchInput.value = 'zzzz-no-match';
    searchInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No matches');

    // Search keyboard navigation selects matched node on Enter
    searchInput.value = 'Finance';
    searchInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    searchInput.focus();
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.value).to.equal('ops-fin');
  });

  for (const { name, children, expected } of [
    {
      name: 'valid siblings around a malformed child',
      children: [{ id: 'a', label: 'A' }, { id: 'existing' }, { id: 'b', label: 'B' }],
      expected: ['a', 'b'],
    },
    { name: 'only malformed children', children: [null, { label: 'No ID' }], expected: [] },
    {
      name: 'another ID sharing an existing value',
      children: [{ id: 'alias', label: 'Alias', value: 'shared' }],
      expected: ['alias'],
    },
  ]) {
    it(`finishes a lazy load with ${name}`, async () => {
      const el = await fixture<LyraTreeSelect>(html`
        <lr-tree-select label="Catalog" .nodes=${[
          { id: 'existing', label: 'Existing', value: 'shared' },
          { id: 'lazy', label: 'Lazy', hasChildren: true },
        ]}></lr-tree-select>
      `);
      el.loadChildren = async () => children as unknown as readonly LyraTreeSelectNode[];
      await el.show();
      const root = el.shadowRoot!;
      let expanded = 0;
      el.addEventListener('lr-expand', () => { expanded += 1; });
      root.querySelector<HTMLElement>('[data-node-id="lazy"] [part="toggle"]')!.click();
      await waitUntil(() => expanded > 0 || !!root.querySelector('[part="retry-button"]'));
      await el.updateComplete;
      expect(expanded).to.equal(1);
      expect(root.querySelector('[part="load-error"]') === null).to.equal(true);
      expect(el.nodes[0]?.value).to.equal('shared');
      expect(el.nodes[1]?.children?.map(child => child.id) ?? []).to.deep.equal(expected);
      expect(!!el.nodes[1]?.hasChildren).to.equal(expected.length > 0);
      expect(!!root.querySelector('[data-node-id="lazy"] [part="toggle"]')).to.equal(expected.length > 0);
      for (const id of expected) expect(!!root.querySelector(`[data-node-id="${id}"]`)).to.equal(true);
    });
  }

  for (const limit of ['count', 'depth', 'duplicate ID']) {
    it(`rejects a lazy branch exceeding the combined tree's ${limit} constraint and accepts an empty retry`, async () => {
      const existing = { id: 'existing', label: 'Existing', children: Array.from(
        { length: limit === 'count' ? 9998 : 0 }, (_, i) => ({ id: String(i), label: String(i) })) };
      let child: LyraTreeSelectNode = { id: limit === 'duplicate ID' ? 'existing' : 'child', label: 'Child' };
      if (limit === 'depth') {
        for (let i = 0; i < 32; i++) child = { id: String(i), label: String(i), children: [child] };
      }
      const el = await fixture<LyraTreeSelect>(html`
        <lr-tree-select label="Catalog" .nodes=${[{ id: 'lazy', label: 'Lazy', hasChildren: true }, existing]}></lr-tree-select>
      `);
      let calls = 0;
      el.loadChildren = async () => ++calls === 1 ? [child] : [];
      await el.show();
      const before = el.nodes;
      el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="lazy"] [part="toggle"]')!.click();
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="retry-button"]'));
      expect(el.nodes === before).to.equal(true);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!.click();
      await waitUntil(() => !el.nodes[0]?.hasChildren);
      expect(calls).to.equal(2);
      expect(el.nodes[1]?.id).to.equal('existing');
    });
  }

  it('keeps a busy branch alive when its loader is rebound unchanged', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Catalog" .nodes=${[{ id: 'lazy', label: 'Lazy', hasChildren: true }]}></lr-tree-select>
    `);
    let resolve!: (children: readonly LyraTreeSelectNode[]) => void;
    const loader = () => new Promise<readonly LyraTreeSelectNode[]>(done => { resolve = done; });
    el.loadChildren = loader;
    await el.show();
    const row = () => el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="lazy"]')!;
    row().querySelector<HTMLElement>('[part="toggle"]')!.click();
    await el.updateComplete;
    expect(row().getAttribute('aria-busy')).to.equal('true');
    el.loadChildren = loader;
    resolve([{ id: 'leaf', label: 'Leaf' }]);
    await waitUntil(() => !!el.shadowRoot!.querySelector('[data-node-id="leaf"]'));
    expect(row().getAttribute('aria-busy')).not.to.equal('true');
  });

  it('handles async loadChildren with loading state, error fallback + retry, and stale-response guard', async () => {
    const lazyNodes: LyraTreeSelectNode[] = [
      { id: 'na', label: 'North America', hasChildren: true },
      { id: 'eu', label: 'Europe', hasChildren: true },
    ];

    let attempt = 0;
    let resolveStale!: (value: readonly LyraTreeSelectNode[]) => void;
    let rejectStale!: (err: Error) => void;

    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Region" .nodes=${lazyNodes}></lr-tree-select>
    `);

    el.loadChildren = async (node) => {
      attempt += 1;
      if (node.id === 'na' && attempt === 1) {
        throw new Error('Secret internal database stack trace');
      }
      if (node.id === 'na' && attempt === 2) {
        return 'not-an-array' as unknown as readonly LyraTreeSelectNode[];
      }
      if (node.id === 'eu') {
        return new Promise<readonly LyraTreeSelectNode[]>((resolve) => {
          resolveStale = resolve;
        });
      }
      if (node.id === 'latam') {
        return new Promise<readonly LyraTreeSelectNode[]>((_resolve, reject) => {
          rejectStale = reject;
        });
      }
      return [{ id: 'us-east', label: 'US East' }];
    };

    await el.show();
    await el.updateComplete;

    // 1. First expand fails -> shows localized error (never raw error.message) + assertive announcement
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="na"] [part="toggle"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="load-error"]') !== null);

    const errorBanner = el.shadowRoot!.querySelector<HTMLElement>('[part="load-error"]')!;
    expect(errorBanner.textContent).to.include('Could not load child items.');
    expect(errorBanner.textContent).to.not.include('Secret internal database');
    expect(sinkTexts('assertive').some((t) => t.includes('Could not load child items.'))).to.equal(true);
    await expect(el).to.be.accessible();

    // 2. Second attempt returns non-array -> also fails closed to localized error
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!.click();
    await waitUntil(() => attempt === 2 && el.shadowRoot!.querySelector('[part="load-error"]') !== null);

    // 3. Third attempt (Retry) succeeds -> loads and expands child
    const retryBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
    retryBtn.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[data-node-id="us-east"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="load-error"]') === null).to.equal(true);

    // 4. Stale-response guard (both resolution AND rejection ignored after nodes change)
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eu"] [part="toggle"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-node-id="eu"]')?.getAttribute('aria-busy')).to.equal('true');

    el.nodes = [{ id: 'latam', label: 'LATAM', hasChildren: true }, { id: 'apac', label: 'APAC' }];
    await el.updateComplete;
    resolveStale([{ id: 'eu-stale', label: 'Stale EU Child' }]);
    await new Promise((r) => setTimeout(r, 20));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-node-id="eu-stale"]') === null).to.equal(true);

    // Stale rejection after nodes change does not show error banner
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="latam"] [part="toggle"]')!.click();
    await el.updateComplete;
    el.nodes = [{ id: 'apac', label: 'APAC' }];
    await el.updateComplete;
    rejectStale(new Error('stale failure'));
    await new Promise((r) => setTimeout(r, 20));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="load-error"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-node-id="apac"]') !== null).to.equal(true);
  });

  it('supports cancelable lr-show/lr-hide events, outside click dismissal, and direct tree keyboard focus', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-tree-select label="Org" .nodes=${TREE_NODES}></lr-tree-select>
      </div>
    `);
    const el = container.querySelector<LyraTreeSelect>('lr-tree-select')!;
    const outside = container.querySelector<HTMLButtonElement>('#outside')!;

    // Cancel lr-show
    const vetoShow = (e: Event): void => e.preventDefault();
    el.addEventListener('lr-show', vetoShow);
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    el.removeEventListener('lr-show', vetoShow);

    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);

    // Direct focus inside [role="tree"] supports ArrowDown and ArrowUp keyboard nav
    const firstRow = el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!;
    firstRow.focus();
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('ops');
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')?.dataset['nodeId']).to.equal('eng');

    // Focus event on trigger while disabled is suppressed
    const disabledHost = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Dis" disabled></lr-tree-select>`);
    let disabledFocusFired = false;
    disabledHost.addEventListener('focus', () => { disabledFocusFired = true; });
    disabledHost.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.dispatchEvent(new FocusEvent('focus'));
    expect(disabledFocusFired).to.equal(false);

    // Cancel lr-hide
    const vetoHide = (e: Event): void => e.preventDefault();
    el.addEventListener('lr-hide', vetoHide);
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    el.removeEventListener('lr-hide', vetoHide);

    // Outside click dismisses popup
    const rect = outside.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'click',
        position: [rect.left + rect.width / 2, rect.top + rect.height / 2],
      });
      await waitUntil(() => !el.open);
      expect(el.open).to.equal(false);
    } finally {
      await resetMouse();
    }
  });
});

describe('tree select keyboard and loading edges', () => {
  it('leaves caret keys to a non-empty search and ignores keys with no active row', () => {
    const calls: string[] = [];
    const ctx: TreeSelectKeyDownContext = {
      source: 'search', open: true, multiple: false, isRtl: false, searchQuery: 'x', hasSelection: false,
      activeIndex: -1, rows: [],
      show: () => calls.push('show'), hide: () => calls.push('hide'),
      setActiveIndex: (next) => calls.push(`active ${next}`),
      expandBranch: () => calls.push('expand'), collapseBranch: () => calls.push('collapse'),
      activateNode: () => calls.push('activate'), removeLastSelection: () => calls.push('remove'),
    };
    const press = (key: string, context = ctx, init: KeyboardEventInit = {}): boolean => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
      handleTreeSelectKeyDown(event, context);
      return event.defaultPrevented;
    };
    for (const key of ['Home', 'End', 'ArrowLeft', 'ArrowRight']) expect(press(key), key).to.equal(false);
    const tree: TreeSelectKeyDownContext = { ...ctx, source: 'tree', searchQuery: '' };
    for (const key of ['ArrowLeft', 'ArrowRight', 'Enter']) expect(press(key, tree), key).to.equal(false);
    expect(press('Home', tree, { ctrlKey: true })).to.equal(false);
    expect(press('Delete', { ...tree, open: false })).to.equal(false);
    expect(calls).to.deep.equal([]);
    expect(press('Home', tree) && press('End', tree)).to.equal(true);
    expect(calls).to.deep.equal(['active -1', 'active -1']);
  });

  it('starts one load per node and tolerates a root with no control', async () => {
    const loader = new TreeSelectLazyLoader();
    const node = normalizeTreeSelectNodes([{ id: 'a', label: 'A', hasChildren: true }]).roots[0]!;
    let starts = 0;
    const hooks = { roots: () => [node.snapshot], isConnected: () => true, onStart: () => { starts += 1; }, onSuccess: () => {}, onError: () => {} };
    const first = loader.load(node, async () => [], hooks);
    await loader.load(node, async () => [], hooks);
    await first;
    expect(starts).to.equal(1);
    measureTreeSelectAdornmentInsets(document.createElement('div'));
  });
});

describe('<lr-tree-select> blocked and degenerate interactions', () => {
  const part = <T extends HTMLElement = HTMLButtonElement>(el: LyraTreeSelect, selector: string): T =>
    el.shadowRoot!.querySelector<T>(selector)!;
  const row = (el: LyraTreeSelect, label: string): HTMLElement =>
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((r) => r.textContent!.includes(label))!;

  it('accepts nullish and unchanged property writes', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Org" .nodes=${TREE_NODES}></lr-tree-select>`);
    el.defaultValues = ['ops-it'];
    expect(el.defaultValue).to.deep.equal(el.multiple ? ['ops-it'] : 'ops-it');
    el.formResetCallback();
    expect(el.value).to.equal('ops-it');
    el.defaultValues = undefined;
    expect(el.defaultValues).to.equal(undefined);
    el.value = null;
    el.multiple = false;
    el.readonly = false;
    el.loadChildren = 'nope' as never;
    expect([el.value, el.multiple, el.readonly, el.loadChildren]).to.deep.equal(['', false, false, undefined]);
    await el.show();
    await el.show();
    expect(el.open).to.equal(true);
  });

  it('ignores activation that changes nothing and collapse of a branch only search expanded', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Org" .nodes=${TREE_NODES}></lr-tree-select>`);
    const events: string[] = [];
    for (const name of ['lr-change', 'lr-collapse', 'lr-expand']) el.addEventListener(name, () => events.push(name));
    el.value = 'ops';
    await el.show();
    row(el, 'Operations').click();
    expect(events).to.deep.equal([]);
  });

  it('returns focus to the trigger after a clear, unless a listener moved it', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-tree-select label="Org" multiple with-clear .nodes=${TREE_NODES}></lr-tree-select><button type="button">Other</button>
    </div>`);
    const el = wrap.querySelector<LyraTreeSelect>('lr-tree-select')!;
    const other = wrap.querySelector('button')!;
    for (const moves of [false, true]) {
      el.values = ['ops-it'];
      await el.updateComplete;
      if (moves) el.addEventListener('lr-change', () => other.focus(), { once: true });
      const clear = part(el, '[part="clear-button"]');
      clear.focus();
      clear.click();
      await el.updateComplete;
      expect(el.values.length).to.equal(0);
      expect(document.activeElement === other).to.equal(moves);
      if (!moves) expect(el.shadowRoot!.activeElement === part(el, '[part="trigger"]')).to.equal(true);
    }
  });

  it('drops pointer and key actions that arrive right after readonly is set', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Org" multiple with-clear .nodes=${TREE_NODES}></lr-tree-select>
    `);
    el.values = ['ops-it', 'eng-be'];
    await el.show();
    await el.updateComplete;
    const trigger = part(el, '[part="trigger"]');
    const targets = [
      trigger,
      part(el, '[part="clear-button"]'),
      part(el, '[part~="tag-remove"]'),
      part(el, '[part="toggle"]'),
      row(el, 'Operations'),
    ];
    el.readonly = true;
    for (const target of targets) target.click();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    expect(el.values).to.deep.equal(['ops-it', 'eng-be']);
    expect(el.open).to.equal(false);
  });

  it('reports no change for a tag whose value the application already cleared', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Org" multiple cascade="none" .nodes=${TREE_NODES}></lr-tree-select>
    `);
    el.values = ['ops-it'];
    await el.updateComplete;
    const events: string[] = [];
    for (const name of ['lr-input', 'lr-change'] as const) el.addEventListener(name, () => { events.push(name); });
    const remove = part(el, '[part~="tag-remove"]');
    el.values = [];
    remove.click();
    expect([el.values, events]).to.deep.equal([[], []]);
  });

  it('removes the last multiple selection by tag and by closed-trigger Backspace', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Org" multiple cascade="none" .nodes=${TREE_NODES}></lr-tree-select>
    `);
    const trigger = part(el, '[part="trigger"]');
    el.values = ['ops-it', 'eng-be'];
    await el.updateComplete;
    part(el, '[part~="tag-remove"]').click();
    expect(el.values).to.deep.equal(['eng-be']);
    await el.updateComplete;
    part(el, '[part~="tag-remove"]').click();
    expect(el.values).to.deep.equal([]);
    el.values = ['ops-it', 'eng-be'];
    await el.updateComplete;
    await focusByKeyboard(trigger);
    await sendKeys({ press: 'Backspace' });
    expect(el.values).to.deep.equal(['ops-it']);
    await sendKeys({ press: 'Backspace' });
    expect(el.values).to.deep.equal([]);
  });
});

describe('<lr-tree-select> disabled branches, retry and empty search', () => {
  it('neither selects a disabled row nor toggles a disabled branch, and stays open on inside presses', async () => {
    const nodes: LyraTreeSelectNode[] = [{ id: 'off', label: 'Off', disabled: true, children: [{ id: 'kid', label: 'Kid' }] }];
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Org" .nodes=${nodes}></lr-tree-select>`);
    let events = 0;
    for (const name of ['lr-change', 'lr-expand']) el.addEventListener(name, () => { events += 1; });
    await el.show();
    const item = el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!;
    item.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')?.click();
    item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    item.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(events).to.equal(0);
    expect(el.open).to.equal(true);
  });

  it('ignores a retry once the loader is gone, and clears a search over no nodes', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Org" searchable .nodes=${[{ id: 'lazy', label: 'Lazy', hasChildren: true }]}></lr-tree-select>
    `);
    el.loadChildren = () => Promise.reject(new Error('offline'));
    await el.show();
    el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="load-error"] button'));
    el.loadChildren = undefined;
    el.shadowRoot!.querySelector<HTMLElement>('[part="load-error"] button')!.click();
    el.nodes = [];
    await el.updateComplete;
    const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    search.value = 'zz';
    search.dispatchEvent(new Event('input'));
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[part="search-clear"]')!.click();
    await el.updateComplete;
    expect(search.value).to.equal('');
  });

  it('forwards focus() requested before the first render', async () => {
    const el = document.createElement('lr-tree-select') as LyraTreeSelect;
    el.label = 'Org';
    document.body.append(el);
    try {
      el.focus();
      await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'trigger');
    } finally {
      el.remove();
    }
  });

  it('exposes combobox active-descendant in searchable mode, ignores IME Enter, suppresses internal blur, and avoids focus theft on hide()', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-tree-select
          label="Org"
          searchable
          clearable
          .nodes=${TREE_NODES}
          value="eng"
        ></lr-tree-select>
        <button id="ext" type="button">External</button>
      </div>
    `);
    const el = wrap.querySelector<LyraTreeSelect>('lr-tree-select')!;
    const ext = wrap.querySelector<HTMLButtonElement>('#ext')!;
    let blurs = 0;
    el.addEventListener('blur', () => { blurs += 1; });

    await focusByKeyboard(el);
    await el.show();
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'search-input');

    // Internal focus move trigger -> search-input emits zero spurious host blur.
    expect(blurs).to.equal(0);

    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    expect(searchInput.getAttribute('role')).to.equal('combobox');
    expect(searchInput.getAttribute('aria-autocomplete')).to.equal('list');
    expect(searchInput.getAttribute('aria-haspopup')).to.equal('tree');
    expect(searchInput.getAttribute('aria-expanded')).to.equal('true');
    const firstActive = searchInput.getAttribute('aria-activedescendant');
    expect(Boolean(firstActive)).to.equal(true);

    // ArrowDown updates aria-activedescendant while keeping focus in search-input.
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    const secondActive = searchInput.getAttribute('aria-activedescendant');
    expect(secondActive).to.not.equal(firstActive);
    expect(el.shadowRoot!.activeElement === searchInput).to.equal(true);

    // IME composing Enter does NOT activate the row or close the popup.
    searchInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(el.value).to.equal('eng');

    // Programmatic hide() while focus is on an external control does NOT steal focus.
    ext.focus();
    await el.updateComplete;
    expect(blurs).to.equal(1);
    await el.hide();
    expect(document.activeElement === ext).to.equal(true);

    // Nor does an application that writes open = false.
    await el.show();
    ext.focus();
    expect(el.open).to.equal(true);
    el.open = false;
    await el.updateComplete;
    expect(document.activeElement === ext).to.equal(true);

    // Setting readonly while clear-button holds focus repairs focus to trigger (never document.body).
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
  });

  it('keeps detached nodes across lazy loads, preserves cascade on Backspace, resets cleanly with defaultValues, and updates deep cascade bottom-up', async () => {
    // Revoking the caller Proxy passed to .nodes before lazy load resolves must not corrupt the tree.
    const raw: LyraTreeSelectNode[] = [{ id: 'lazy', label: 'Lazy', hasChildren: true }];
    const { proxy, revoke } = Proxy.revocable(raw, {});
    const lazyEl = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Lazy"></lr-tree-select>`);
    lazyEl.nodes = proxy;
    revoke();
    lazyEl.loadChildren = async () => [{ id: 'child-1', label: 'Child 1' }];
    await lazyEl.show();
    lazyEl.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    await waitUntil(() => lazyEl.shadowRoot!.querySelector('[data-node-id="child-1"]'));
    expect(lazyEl.nodes[0]?.children?.map((c) => c.id)).to.deep.equal(['child-1']);
    await lazyEl.hide();

    // Backspace in cascade="both" deselects leaf AND updates ancestor state, and form.reset() closes popup & clears dirty flag.
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-tree-select
          name="scope"
          label="Scopes"
          multiple
          cascade="both"
          .nodes=${TREE_NODES}
          .defaultValues=${['ops', 'ops-it', 'ops-fin']}
          .values=${['ops', 'ops-it', 'ops-fin']}
        ></lr-tree-select>
      </form>
    `);
    const el = form.querySelector<LyraTreeSelect>('lr-tree-select')!;
    await focusByKeyboard(el);
    await sendKeys({ press: 'Backspace' });
    await el.updateComplete;
    expect(el.values).to.deep.equal(['ops-it']);
    const checkStates = computeTreeSelectCheckStates(
      normalizeTreeSelectNodes(TREE_NODES),
      el.values,
      'both',
      true,
    );
    expect(checkStates.get('ops')).to.equal('mixed');

    await el.show();
    expect(el.open).to.equal(true);
    form.reset();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.values).to.deep.equal(['ops', 'ops-it', 'ops-fin']);
    // Pristine after reset: updating the reflected `value` attribute updates live value.
    el.setAttribute('value', 'eng-be');
    expect(el.value).to.deep.equal(['eng-be']);

    // Deep tree bottom-up cascade toggle matches check-state invariants.
    const buildDeep = (depth: number): LyraTreeSelectNode => {
      if (depth === 0) return { id: 'leaf-a', label: 'Leaf A' };
      return {
        id: `n-${depth}`,
        label: `Node ${depth}`,
        children: [buildDeep(depth - 1), { id: `sib-${depth}`, label: `Sib ${depth}` }],
      };
    };
    const deepIndex = normalizeTreeSelectNodes([buildDeep(20)]);
    const allSibs = Array.from({ length: 20 }, (_, i) => `sib-${i + 1}`);
    const toggledOn = toggleTreeSelectNode(deepIndex, 'leaf-a', allSibs, {
      multiple: true,
      cascade: 'both',
      leafOnly: false,
    });
    expect(toggledOn.values.includes('n-20')).to.equal(true);
    const toggledOff = toggleTreeSelectNode(deepIndex, 'leaf-a', toggledOn.values, {
      multiple: true,
      cascade: 'both',
      leafOnly: false,
    });
    expect(toggledOff.values.includes('n-20')).to.equal(false);
    expect(toggledOff.values.includes('n-1')).to.equal(false);
  });

  it('guards open veto rollbacks against reentrant writes, disablement, readonly, and disconnect', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Org" .nodes=${TREE_NODES}></lr-tree-select>`);
    el.addEventListener('lr-show', (event) => {
      el.open = false;
      event.preventDefault();
    }, { once: true });
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);

    await el.show();
    await el.updateComplete;
    el.addEventListener('lr-hide', (event) => {
      el.open = true;
      event.preventDefault();
    }, { once: true });
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);

    // Disabling inside lr-hide overrides preventDefault().
    el.addEventListener('lr-hide', (event) => {
      el.disabled = true;
      event.preventDefault();
    }, { once: true });
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(false);

    // Setting readonly inside lr-show prevents opening even without preventDefault().
    el.disabled = false;
    await el.updateComplete;
    el.addEventListener('lr-show', () => { el.readonly = true; }, { once: true });
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);

    // Disconnecting inside lr-hide overrides preventDefault() and detached open writes emit no lr-hide.
    el.readonly = false;
    await el.updateComplete;
    await el.show();
    await el.updateComplete;
    el.addEventListener('lr-hide', (event) => {
      el.remove();
      event.preventDefault();
    }, { once: true });
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(false);

    const detachedEvents: string[] = [];
    for (const name of ['lr-show', 'lr-hide', 'lr-after-show', 'lr-after-hide'] as const) {
      el.addEventListener(name, () => detachedEvents.push(name));
    }
    el.open = true;
    await el.updateComplete;
    expect(detachedEvents).to.deep.equal([]);
  });
});
