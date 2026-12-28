import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import '../../lr-tree-select.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select.class.js';

const TREE: readonly LyraTreeSelectNode[] = [
  {
    id: 'eng',
    label: 'Engineering',
    children: [
      { id: 'fe', label: 'Frontend' },
      { id: 'be', label: 'Backend' },
      { id: 'non-sel', label: 'Info only', selectable: false },
    ],
  },
  { id: 'design', label: 'Design' },
];

describe('<lr-tree-select> lifecycle and boundary edges', () => {
  it('blurs when unfocused, resets empty defaultValues, handles empty aria-label and non-string text props', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-tree-select aria-label="" .nodes=${TREE}></lr-tree-select>
    </form>`);
    const el = form.querySelector<LyraTreeSelect>('lr-tree-select')!;
    await el.updateComplete;

    // Blurring when nothing inside shadowRoot is focused falls back to triggerElement.blur().
    el.blur();

    // Non-string assignments to label/placeholder/hint/errorText degrade to empty strings.
    el.label = null as unknown as string;
    el.placeholder = undefined as unknown as string;
    el.hint = null as unknown as string;
    el.errorText = undefined as unknown as string;
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    expect(trigger.getAttribute('aria-label')).to.equal('');

    // Form reset with explicit empty defaultValues restores empty value cleanly.
    el.defaultValues = [];
    el.values = ['fe'];
    await el.updateComplete;
    form.reset();
    await el.updateComplete;
    expect(el.values).to.deep.equal([]);
    expect(el.value).to.equal('');
  });

  it('restores focus to search input when search-clear disappears while focused', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select searchable .nodes=${TREE}></lr-tree-select>`);
    await el.updateComplete;
    await el.show();
    await el.updateComplete;

    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    searchInput.value = 'Front';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    expect(clearBtn !== null).to.equal(true);
    clearBtn.focus();
    // Clear via input event while search-clear retains focus so update() repairs focus from search-clear to searchInput.
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.equal(true);
    expect(el.shadowRoot!.activeElement === searchInput).to.equal(true);

    // If searchable turns off while search-clear holds focus, focus falls back to triggerElement.
    searchInput.value = 'Front';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const clearBtn2 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    clearBtn2.focus();
    el.searchable = false;
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    expect(el.shadowRoot!.activeElement === trigger).to.equal(true);
  });

  it('closes on backdrop pointer press and handles disconnected open/hide and vetoed transitions', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <button type="button" id="outside">Outside</button>
      <fieldset><lr-tree-select .nodes=${TREE}></lr-tree-select></fieldset>
    </div>`);
    const fieldset = host.querySelector<HTMLFieldSetElement>('fieldset')!;
    const el = host.querySelector<LyraTreeSelect>('lr-tree-select')!;
    const outside = host.querySelector<HTMLButtonElement>('#outside')!;
    await el.updateComplete;

    // Backdrop click closes popup without stealing focus back.
    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await waitUntil(() => !el.open, 'popup closed on backdrop');

    // Disabling an ancestor fieldset inside lr-show blocks interaction synchronously while _open is still true.
    el.addEventListener(
      'lr-show',
      () => {
        fieldset.disabled = true;
      },
      { once: true },
    );
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    fieldset.disabled = false;
    await el.updateComplete;

    // Vetoing lr-hide while making the control readonly leaves it closed and clears openVetoed.
    await el.show();
    await el.updateComplete;
    el.addEventListener(
      'lr-hide',
      (event: Event) => {
        el.readonly = true;
        event.preventDefault();
      },
      { once: true },
    );
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    el.readonly = false;
    await el.updateComplete;

    // Disconnected open write is vetoed and disconnected update skips external description sync.
    el.remove();
    el.open = true;
    await el.updateComplete;
    el.open = false;
    el.label = 'Detached';
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('ignores non-selectable rows, redundant expand/collapse keys, removes tags without cascade, retries lazy loads, and clamps active index', async () => {
    let attempts = 0;
    const lazyNodes: readonly LyraTreeSelectNode[] = [
      ...TREE,
      { id: 'lazy', label: 'Lazy Branch', hasChildren: true },
    ];
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select
      multiple
      searchable
      cascade="none"
      .nodes=${lazyNodes}
      .loadChildren=${async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('temporary failure');
        return [{ id: 'lazy-1', label: 'Loaded Child' }];
      }}
    ></lr-tree-select>`);
    await el.updateComplete;
    await el.show();
    await el.updateComplete;

    const tree = el.shadowRoot!.querySelector<HTMLElement>('[part="tree"]')!;

    // Pressing ArrowLeft on a collapsed root branch hits collapseBranch no-op.
    const engRow = () => el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')!;
    engRow().focus();
    tree.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;

    // Expand eng, then click selectable:false node and confirm it does not select.
    const toggle = () => engRow().querySelector<HTMLElement>('[part="toggle"]')!;
    toggle().click();
    await el.updateComplete;
    expect(engRow().getAttribute('aria-expanded')).to.equal('true');

    const nonSelRow = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="non-sel"]')!;
    nonSelRow.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal([]);

    // Select a leaf and remove its tag via the non-cascade removal path.
    const feRow = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="fe"]')!;
    feRow.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal(['fe']);
    const removeTag = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tag-remove"]')!;
    removeTag.click();
    await el.updateComplete;
    expect(el.values).to.deep.equal([]);

    // Move active index to the last row (index 5), then collapse eng so rows shrink below _activeIndex (clamped in render).
    tree.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    toggle().click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="node"]').length).to.equal(3);

    // Search auto-expands eng without adding it to _expandedIds; ArrowLeft from tree hits collapseBranch's non-expanded guard.
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    searchInput.value = 'Frontend';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const autoEng = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')!;
    expect(autoEng.getAttribute('aria-expanded')).to.equal('true');
    autoEng.focus();
    tree.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;

    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    // Trigger lazy load failure then retry on the same node to clear _loadErrorNodeId.
    const lazyToggle = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="lazy"] [part="toggle"]')!;
    lazyToggle.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="retry-button"]') !== null, 'retry button shown');
    const retryBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
    retryBtn.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[data-node-id="lazy-1"]') !== null, 'lazy child loaded');
    expect(attempts).to.equal(2);
  });
});

it('announces nothing when show() and hide() cancel out in one task', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Team" .nodes=${TREE}></lr-tree-select>`);
  const events: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) {
    el.addEventListener(name, () => events.push(name));
  }
  await Promise.all([el.show(), el.hide()]);
  await el.updateComplete;
  await nextFrame();
  expect(events).to.deep.equal([]);
  expect(el.open).to.equal(false);

  await el.show();
  expect(events.splice(0)).to.deep.equal(['lr-show', 'lr-after-show']);
  await Promise.all([el.hide(), el.show()]);
  await el.updateComplete;
  await nextFrame();
  expect(events).to.deep.equal([]);
  expect(el.open).to.equal(true);
  await el.hide();
  expect(events.splice(0)).to.deep.equal(['lr-hide', 'lr-after-hide']);

  // The pair interrupts an opening that is still settling: it finishes once.
  const opening = el.show();
  await el.updateComplete;
  await Promise.all([el.hide(), el.show()]);
  await opening;
  expect(events).to.deep.equal(['lr-show', 'lr-after-show']);
});

it('blurs its search field after moving into another document', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const el = document.createElement('lr-tree-select') as LyraTreeSelect;
    el.label = 'Team';
    el.searchable = true;
    el.nodes = TREE;
    document.body.append(el);
    await el.updateComplete;
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    await el.show();
    const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    search.focus();
    expect(el.shadowRoot!.activeElement === search).to.equal(true);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  } finally {
    frame.remove();
  }
});

for (const [running, request, after] of [['hide', 'lr-show', 'lr-after-hide'], ['show', 'lr-hide', 'lr-after-show']] as const) {
  it(`finishes a running ${running}() when an ${request} listener reverses the opposite request`, async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select data-lr-theme-scope label="Team" style="--lr-transition-fast: 300ms" .nodes=${TREE}></lr-tree-select>`);
    const opposite = running === 'hide' ? 'show' : 'hide';
    if (running === 'hide') await el.show();
    const events: string[] = [];
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) el.addEventListener(name, () => events.push(name));
    const finished = el[running]();
    await el.updateComplete;
    let reversed = false;
    el.addEventListener(request, () => { void el[running]().then(() => { reversed = true; }); }, { once: true });
    await el[opposite]();
    await waitUntil(() => events.includes(after), `${after} never fired`);
    await finished;
    await waitUntil(() => reversed, 'the reversing call stayed pending');
    expect(events).to.deep.equal([`lr-${running}`, request, after]);
    expect(el.open).to.equal(running === 'show');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="popup"]')!).display !== 'none').to.equal(running === 'show');
  });
}

it('settles hide() after disabling the control interrupted an opening', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select data-lr-theme-scope label="Team" style="--lr-transition-fast: 300ms" .nodes=${TREE}></lr-tree-select>`);
  void el.show();
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  let hidden = false;
  void el.show();
  void el.hide().then(() => { hidden = true; });
  await waitUntil(() => hidden, 'hide() stayed pending');
});

it('closes and settles show() when the popup cannot be placed, and opens on the next attempt', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Team" .nodes=${TREE}></lr-tree-select>`);
  const events: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) el.addEventListener(name, () => events.push(name));
  __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.reject(new Error('Positioning chunk unavailable')));
  try {
    await el.show();
    await waitUntil(() => events.includes('lr-after-hide'), 'the close is announced');
    expect(events.splice(0)).to.deep.equal(['lr-show', 'lr-hide', 'lr-after-hide']);
    expect(el.open).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded')).to.equal('false');
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
  await el.show();
  expect(events).to.deep.equal(['lr-show', 'lr-after-show']);
});

it('disables the search field inside its popup with the control', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Team" searchable .nodes=${TREE}></lr-tree-select>`);
  await el.show();
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  expect(search.disabled).to.equal(false);
  el.disabled = true;
  await el.updateComplete;
  expect(search.disabled).to.equal(true);
});

describe('<lr-tree-select> active row while branches change', () => {
  const REGIONS: readonly LyraTreeSelectNode[] = [{ id: 'eu', label: 'Europe', hasChildren: true }, { id: 'as', label: 'Asia' }];
  const active = (el: LyraTreeSelect) => el.shadowRoot!.querySelector<HTMLElement>('[data-active]')?.dataset['nodeId'];
  const row = (el: LyraTreeSelect, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
  const toggle = (el: LyraTreeSelect, id: string) => row(el, id)!.querySelector<HTMLElement>('[part="toggle"]')!.click();

  it('stays on its node when a branch above finishes loading, and focus follows it', async () => {
    let finish!: (children: readonly LyraTreeSelectNode[]) => void;
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select .nodes=${REGIONS}
      .loadChildren=${() => new Promise<readonly LyraTreeSelectNode[]>((resolve) => { finish = resolve; })}></lr-tree-select>`);
    await el.show();
    const press = async (key: string) => {
      const target = el.shadowRoot!.activeElement!;
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    };
    row(el, 'eu')!.focus();
    await press('ArrowRight');
    await press('ArrowDown');
    expect(active(el)).to.equal('as');
    finish([{ id: 'fr', label: 'France' }]);
    await waitUntil(() => row(el, 'fr') !== null);
    expect(active(el)).to.equal('as');
    expect((el.shadowRoot!.activeElement as HTMLElement).dataset['nodeId']).to.equal('as');
    await press('Enter');
    expect(el.value).to.equal('as');
  });

  it('moves to the branch that closes over the active row and closes an unloaded branch for new nodes', async () => {
    let loads = 0;
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select .nodes=${REGIONS} .loadChildren=${async () => {
      loads += 1;
      return [{ id: 'fr', label: 'France' }, { id: 'it', label: 'Italy' }];
    }}></lr-tree-select>`);
    await el.show();
    toggle(el, 'eu');
    await waitUntil(() => row(el, 'it') !== null);
    const tree = el.shadowRoot!.querySelector('[part="tree"]')!;
    for (const key of ['Home', 'ArrowDown', 'ArrowDown']) {
      tree.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await el.updateComplete;
    }
    expect(active(el)).to.equal('it');
    toggle(el, 'eu');
    await el.updateComplete;
    expect(active(el)).to.equal('eu');
    toggle(el, 'eu');
    await el.updateComplete;
    expect(row(el, 'eu')!.getAttribute('aria-expanded')).to.equal('true');
    el.nodes = [...REGIONS];
    await el.updateComplete;
    expect(row(el, 'eu')!.getAttribute('aria-expanded')).to.equal('false');
    toggle(el, 'eu');
    await waitUntil(() => row(el, 'it') !== null);
    expect(loads).to.equal(2);
  });

  it('closes an unloaded branch that returns with its parent, so that it loads again', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select .nodes=${REGIONS}
      .loadChildren=${async (node: LyraTreeSelectNode) => node.id === 'eu'
        ? [{ id: 'fr', label: 'France', hasChildren: true }] : [{ id: 'paris', label: 'Paris' }]}></lr-tree-select>`);
    await el.show();
    for (const nodes of [REGIONS, [...REGIONS]]) {
      el.nodes = nodes;
      await el.updateComplete;
      toggle(el, 'eu');
      await waitUntil(() => row(el, 'fr') !== null);
      expect(row(el, 'fr')!.getAttribute('aria-expanded')).to.equal('false');
      toggle(el, 'fr');
      await waitUntil(() => row(el, 'paris') !== null);
    }
  });
});
