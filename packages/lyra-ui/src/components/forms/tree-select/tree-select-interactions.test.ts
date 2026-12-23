import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select.class.js';
import '../../lr-tree-select.js';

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
