import { accessibleName } from '../../../../test/accessible-name.js';
import { expectValidAriaRules } from '../../../../test/aria-rules.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-memory-panel.js';
import type { LyraMemoryPanel, LyraMemoryItem } from '../../lr-memory-panel.js';
import type { LyraConfirmBar } from '../../agent-tools/confirm-bar/confirm-bar.class.js';
import {
  composedContains,
  deepActiveElement,
} from '../../../internal/overlay-manager.js';

/** Lets every queued `updateComplete.then()` focus hop settle before focus is asserted. */
async function settleFocus(el: LyraMemoryPanel): Promise<void> {
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

/**
 * A dynamically-inserted `<lr-confirm-bar>` is created as part of `lr-memory-panel`'s own render
 * commit -- awaiting only the parent's `updateComplete` does not guarantee the freshly-connected
 * child (and in turn its own `<lr-button>` children) has completed *its* first Lit update cycle.
 * With the old hand-rolled native `<button>`s this never mattered (a native button needs no
 * upgrade/render cycle to be clickable); `<lr-button>` does. Every test that reaches into a
 * confirm-bar's shadow root right after it appears awaits this first.
 */
async function readyConfirmBar(el: Element): Promise<LyraConfirmBar> {
  const confirmBar = el.querySelector('lr-confirm-bar')!;
  await confirmBar.updateComplete;
  return confirmBar;
}

const shortTermItems: LyraMemoryItem[] = [
  {
    id: 's1',
    text: 'User is debugging a TypeScript build error.',
    confidence: 0.9,
  },
  { id: 's2', text: 'User prefers concise answers.' },
];

const longTermItems: LyraMemoryItem[] = [
  {
    id: 'l1',
    text: "User's name is Alex and they work at Acme Corp.",
    confidence: 0.4,
    provenance: { entities: [{ id: 'e1', label: 'Alex', type: 'person' }] },
  },
  { id: 'l2', text: 'User is allergic to peanuts.', confidence: 0.85 },
];

async function populated(): Promise<LyraMemoryPanel> {
  const el = (await fixture(
    html`<lr-memory-panel></lr-memory-panel>`
  )) as LyraMemoryPanel;
  el.shortTerm = shortTermItems;
  el.longTerm = longTermItems;
  await el.updateComplete;
  return el;
}

it('roves each section primary action while preserving secondary row buttons', async () => {
  const el = await populated();
  const short = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
  const long = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="long-term"] [part="remove-button"]')];
  expect(short.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  expect(long.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  await focusByKeyboard(short[0]!);
  short[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(el.shadowRoot!.activeElement === short[1]).to.equal(true);
  await el.updateComplete;
  expect(short.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  const shortRemove = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="remove-button"]')];
  expect(shortRemove.map((button) => button.tabIndex)).to.deep.equal([-1, -1]);
  await focusByKeyboard(long[0]!);
  long[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === long[1]).to.equal(true);
  long[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === long[1]).to.equal(true);
});

it('keeps one short-term tab stop across the add and remove columns', async () => {
  const el = await populated();
  const add = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
  const remove = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="remove-button"]')];
  const stops = () => [...add, ...remove].filter((button) => button.tabIndex === 0).length;
  expect(stops()).to.equal(1);
  await focusByKeyboard(add[0]!);
  add[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove[0]).to.equal(true);
  await el.updateComplete;
  expect(remove.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  expect(stops()).to.equal(1);
  remove[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove[1]).to.equal(true);
  await el.updateComplete;
  expect(remove.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  remove[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove[1]).to.equal(true);
  remove[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === add[1]).to.equal(true);
  await el.updateComplete;
  expect(add.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  expect(stops()).to.equal(1);
});

it('swaps the short-term column arrows under RTL', async () => {
  const el = await populated();
  el.dir = 'rtl';
  await el.updateComplete;
  const add = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')!;
  const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-scope="short-term"] [part="remove-button"]')!;
  await focusByKeyboard(add);
  add.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === add).to.equal(true);
  add.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove).to.equal(true);
});

it('leaves modified and unrelated keys on a section primary action to the browser', async () => {
  const el = await populated();
  const short = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
  await focusByKeyboard(short[0]!);
  for (const init of [{ key: 'ArrowDown', metaKey: true }, { key: 'PageDown' }]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    short[0]!.dispatchEvent(event);
    expect(event.defaultPrevented, init.key).to.equal(false);
    expect(el.shadowRoot!.activeElement === short[0], init.key).to.equal(true);
  }
});

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'memoryPanelLabel',
  'noData',
  'memoryPanelShortTermHeading',
  'memoryPanelLongTermHeading',
  'memoryPanelForgetAll',
  'removeWithContext',
  'remove',
  'memoryPanelConfirmForgetHeading',
  'memoryPanelConfirmForgetBody',
  'deny',
  'approve',
]);
describe('lr-memory-panel', () => {
  it('bounds the memory text quoted in per-row action names', async () => {
    const text = `Long memory ${'word '.repeat(200)}`;
    const el = await fixture<LyraMemoryPanel>(
      html`<lr-memory-panel .shortTerm=${[{ id: 'l1', text }]} .longTerm=${[{ id: 'l2', text }]}></lr-memory-panel>`
    );
    const names = [...el.shadowRoot!.querySelectorAll('[part~="remove-button"], [part~="add-button"]')].map(
      (button) => button.getAttribute('aria-label') ?? ''
    );
    expect(names.length).to.be.greaterThan(1);
    for (const name of names) expect(name.length, name.slice(0, 20)).to.be.lessThan(200);
  });

  it('renders lr-empty and no sections when both shortTerm and longTerm are empty', async () => {
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    expect(el.shortTerm).to.deep.equal([]);
    expect(el.longTerm).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="section"]') == null).to.be.true;
    const shell = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(shell.getAttribute('role')).to.equal('group');
    expect(shell.getAttribute('aria-label')).to.equal('Memory');
    expect(el.label).to.be.undefined;
  });

  it('fails non-array runtime memory collections closed', async () => {
    const el = await fixture<LyraMemoryPanel>(
      html`<lr-memory-panel></lr-memory-panel>`
    );
    const invalid = {
      0: shortTermItems[0],
      length: 1,
    } as unknown as LyraMemoryItem[];
    el.shortTerm = invalid;
    el.longTerm = invalid;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.lengthOf(
      0
    );
    expect(el.shadowRoot!.querySelectorAll('lr-empty')).to.have.lengthOf(1);
  });

  it('omits memory rows with missing, null, or blank text before rendering actions', async () => {
    const el = await fixture<LyraMemoryPanel>(html`
      <lr-memory-panel
        .shortTerm=${[
          { id: 'missing' },
          { id: 'null', text: null },
          { id: 'blank', text: '   ' },
          { id: 'valid', text: 'Visible memory' },
        ] as unknown as LyraMemoryItem[]}
      ></lr-memory-panel>
    `);

    const rows = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
    ];
    expect(rows).to.have.lengthOf(1);
    expect(rows[0]!.textContent).to.contain('Visible memory');
    expect(
      el.shadowRoot!.querySelectorAll('[part="add-button"]')
    ).to.have.lengthOf(1);
    expect(
      el.shadowRoot!.querySelectorAll('[part="remove-button"]')
    ).to.have.lengthOf(1);
    await expect(el).shadowDom.to.be.accessible();
  });

  it('keeps an explicitly empty label distinct from an omitted one', async () => {
    const el = (await fixture(
      html`<lr-memory-panel label=""></lr-memory-panel>`
    )) as LyraMemoryPanel;
    expect(el.label).to.equal('');
    const shell = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(shell.getAttribute('aria-label')).to.equal('');
  });

  it('renders one section per non-empty list with localized headings and role="list" wrappers', async () => {
    const el = await populated();
    const sections = el.shadowRoot!.querySelectorAll('[part="section"]');
    expect(sections.length).to.equal(2);
    const headings = [
      ...el.shadowRoot!.querySelectorAll('[part="heading"]'),
    ].map((h) => h.textContent);
    expect(headings).to.include('Short-term context');
    expect(headings).to.include('Long-term memories');
    const lists = el.shadowRoot!.querySelectorAll('[part="list"]');
    expect(lists.length).to.equal(2);
    for (const list of lists)
      expect(list.getAttribute('role')).to.equal('list');
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(4);
  });

  it('keeps exactly one stable owner across explicit-empty and dynamic host naming', async () => {
    const el = (await fixture(
      html`<lr-memory-panel
        label="Remembered context"
        aria-label=""
      ></lr-memory-panel>`
    )) as LyraMemoryPanel;
    el.shortTerm = shortTermItems;
    await el.updateComplete;
    const group = () =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    expect(group().getAttribute('role')).to.equal('group');
    expect(el.hasAttribute('aria-label')).to.equal(true);
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(group().getAttribute('aria-label')).to.equal('');

    el.shortTerm = [];
    await el.updateComplete;
    expect(group().getAttribute('role')).to.equal('group');
    expect(group().getAttribute('aria-label')).to.equal('');

    el.setAttribute('aria-label', 'Author memories');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Author memories');
    expect(group().getAttribute('aria-label')).to.equal(null);
    expect(group().getAttribute('role')).to.equal(null);

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal(null);
    expect(group().getAttribute('aria-label')).to.equal('Remembered context');
    expect(group().getAttribute('role')).to.equal('group');
  });

  it('shows a localized "no items" message for an empty section while the other section has items', async () => {
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    el.shortTerm = shortTermItems;
    await el.updateComplete;
    const emptySection = [
      ...el.shadowRoot!.querySelectorAll('[part="section"]'),
    ].find((s) => s.getAttribute('data-scope') === 'long-term')!;
    expect(
      emptySection.querySelector('[part="section-empty"]')!.getAttribute('heading')
    ).to.equal('No data');
    expect(emptySection.querySelector('[part="list"]') == null).to.be.true;
  });

  it('renders a visible, tone-mapped confidence tier label (never color alone) reusing the citation confidence vocabulary', async () => {
    const el = await populated();
    const rows = [...el.shadowRoot!.querySelectorAll('[part="item"]')];
    const high = rows.find((r) => r.getAttribute('data-id') === 's1')!; // 0.9
    const medium = rows.find((r) => r.getAttribute('data-id') === 'l1')!; // 0.4
    const highConfidence = high.querySelector('[part="confidence"]')!;
    expect(highConfidence.textContent).to.equal('High confidence');
    expect(highConfidence.getAttribute('data-tone')).to.equal('success');
    const mediumConfidence = medium.querySelector('[part="confidence"]')!;
    expect(mediumConfidence.textContent).to.equal('Low confidence');
    expect(mediumConfidence.getAttribute('data-tone')).to.equal('danger');
  });

  it('respects a custom thresholds prop when computing the confidence tier', async () => {
    const el = await populated();
    el.thresholds = { high: 0.95, medium: 0.1 };
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!; // 0.9, below the new high bar
    expect(row.querySelector('[part="confidence"]')!.textContent).to.equal(
      'Medium confidence'
    );
  });

  it('omits the confidence part entirely when an item has no confidence', async () => {
    const el = await populated();
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s2"]')!;
    expect(row.querySelector('[part="confidence"]') == null).to.be.true;
  });

  it('only renders the provenance expand-toggle (and disclosure body) when an item defines provenance, collapsed by default', async () => {
    const el = await populated();
    const withProvenance = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"]'
    )!;
    const withoutProvenance = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l2"]'
    )!;
    expect(
      withoutProvenance.querySelector('[part="expand-toggle"]') === null
    ).to.equal(true);
    expect(
      withoutProvenance.querySelector('[part="item-body"]') === null
    ).to.equal(true);

    const toggle = withProvenance.querySelector(
      '[part="expand-toggle"]'
    ) as HTMLButtonElement;
    const body = withProvenance.querySelector(
      '[part="item-body"]'
    ) as HTMLElement;
    expect(toggle == null).to.equal(false);
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    // The body stays mounted for aria-controls; its provenance panel only exists while expanded.
    expect(body == null).to.equal(false);
    expect(body.hasAttribute('hidden')).to.equal(true);
    expect(body.querySelector('lr-provenance-panel') === null).to.equal(true);
  });

  it('toggling the expand-toggle emits lr-retrieval-disclosure-change, unhides the body, and reveals a populated lr-provenance-panel', async () => {
    const el = await populated();
    const withProvenance = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"]'
    )!;
    const toggle = withProvenance.querySelector(
      '[part="expand-toggle"]'
    ) as HTMLButtonElement;

    const listener = oneEvent(el, 'lr-retrieval-disclosure-change');
    const toggles: unknown[] = [];
    el.addEventListener('lr-retrieval-disclosure-change', (event) => toggles.push((event as CustomEvent).detail));
    toggle.click();
    const event = await listener;
    expect(event.detail.memoryId).to.equal('l1');
    expect(event.detail.scope).to.equal('long-term');
    expect(event.detail.expanded).to.equal(true);
    expect(toggles).to.deep.equal([{ kind: 'memory', memoryId: 'l1', scope: 'long-term', expanded: true }]);
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    const body = withProvenance.querySelector(
      '[part="item-body"]'
    ) as HTMLElement;
    expect(body.hasAttribute('hidden')).to.equal(false);
    const panel = withProvenance.querySelector(
      'lr-provenance-panel'
    ) as HTMLElement & { provenance: unknown };
    const receivedEntities =
      (panel.provenance as { entities?: { id: string }[] })?.entities ?? [];
    expect(receivedEntities.length).to.equal(1);
    expect(receivedEntities[0]!.id).to.equal('e1');
  });

  it('toggling the expand-toggle a second time collapses it back and emits expanded: false', async () => {
    const el = await populated();
    const toggle = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"] [part="expand-toggle"]'
    ) as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');

    const listener = oneEvent(el, 'lr-retrieval-disclosure-change');
    toggle.click();
    const event = await listener;
    expect(event.detail).to.deep.equal({
      kind: 'memory',
      memoryId: 'l1',
      scope: 'long-term',
      expanded: false,
    });
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    const body = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"] [part="item-body"]'
    ) as HTMLElement;
    expect(body.hasAttribute('hidden')).to.equal(true);
    expect(body.querySelector('lr-provenance-panel') === null).to.equal(true);
  });

  it('falls back to the default confidence tiers when thresholds is not an object', async () => {
    const el = await populated();
    (el as unknown as { thresholds: unknown }).thresholds = undefined;
    await el.updateComplete;
    const tones = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="confidence"]')].map((node) => node.dataset['tone']);
    expect(tones.length).to.be.greaterThan(0);
    expect(tones.every((tone) => ['success', 'warning', 'danger'].includes(tone ?? ''))).to.equal(true);
  });

  it('forwards types and thresholds through to the nested lr-provenance-panel', async () => {
    const el = await populated();
    el.types = [{ id: 'person', label: 'Person' }];
    el.thresholds = { high: 0.8, medium: 0.3 };
    (
      el.shadowRoot!.querySelector(
        '[part="item"][data-id="l1"] [part="expand-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector(
      'lr-provenance-panel'
    ) as HTMLElement & {
      types: unknown;
      thresholds: unknown;
    };
    expect(panel.types).to.deep.equal([{ id: 'person', label: 'Person' }]);
    expect(panel.thresholds).to.deep.equal({ high: 0.8, medium: 0.3 });
  });

  it('short-term items show Add and Remove actions; long-term items show Remove only', async () => {
    const el = await populated();
    const shortRow = el.shadowRoot!.querySelector(
      '[part="item"][data-id="s1"]'
    )!;
    expect(shortRow.querySelector('[part="add-button"]')).to.exist;
    expect(shortRow.querySelector('[part="remove-button"]')).to.exist;

    const longRow = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"]'
    )!;
    expect(longRow.querySelector('[part="add-button"]') == null).to.be.true;
    expect(longRow.querySelector('[part="remove-button"]')).to.exist;
  });

  it('Add opens an inline lr-confirm-bar; approving emits lr-add with the memory and reverts the row, mutating nothing itself', async () => {
    const el = await populated();
    const originalShortTerm = el.shortTerm;
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
    await el.updateComplete;

    const confirmBar = await readyConfirmBar(row);
    expect(confirmBar != null).to.equal(true);
    expect(confirmBar.variant).to.equal('neutral');
    expect(confirmBar.heading).to.equal('Add this to long-term memory?');
    expect(row.querySelector('[part="add-button"]') == null).to.be.true;
    expect(row.querySelector('[part="remove-button"]') == null).to.be.true;

    const listener = oneEvent(el, 'lr-add');
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    const event = await listener;
    expect(event.detail).to.deep.equal({ memory: shortTermItems[0] });
    await el.updateComplete;

    expect(row.querySelector('lr-confirm-bar') == null).to.be.true;
    expect(row.querySelector('[part="add-button"]')).to.exist;
    expect(el.shortTerm).to.equal(originalShortTerm); // controlled: never mutated by the component itself
  });

  it('Remove opens a danger-tone lr-confirm-bar; approving emits lr-remove with memoryId and scope', async () => {
    const el = await populated();
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="l2"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;

    const confirmBar = await readyConfirmBar(row);
    expect(confirmBar.variant).to.equal('danger');

    const listener = oneEvent(el, 'lr-remove');
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    const event = await listener;
    expect(event.detail).to.deep.equal({
      memoryId: 'l2',
      scope: 'long-term',
    });
  });

  it('Deny cancels the pending action silently: no lr-add/lr-remove/lr-forget fires, and the row reverts', async () => {
    const el = await populated();
    let added = false;
    let removed = false;
    el.addEventListener('lr-add', () => (added = true));
    el.addEventListener('lr-remove', () => (removed = true));
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const confirmBar = await readyConfirmBar(row);
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="deny-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(added).to.be.false;
    expect(removed).to.be.false;
    expect(row.querySelector('lr-confirm-bar') == null).to.be.true;
    expect(row.querySelector('[part="remove-button"]')).to.exist;
  });

  it('only allows one pending confirmation at a time: starting a new action on a different item cancels the first', async () => {
    const el = await populated();
    const rowA = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    const rowB = el.shadowRoot!.querySelector('[part="item"][data-id="s2"]')!;
    (rowA.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(rowA.querySelector('lr-confirm-bar')).to.exist;

    (rowB.querySelector('[part="add-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(rowA.querySelector('lr-confirm-bar') == null).to.be.true;
    expect(rowA.querySelector('[part="remove-button"]')).to.exist;
    expect(rowB.querySelector('lr-confirm-bar')).to.exist;
  });

  it('renders a section-level "Forget all" control only while longTerm is non-empty', async () => {
    const withLongTerm = await populated();
    expect(withLongTerm.shadowRoot!.querySelector('[part="forget-all-button"]'))
      .to.exist;

    const withoutLongTerm = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    withoutLongTerm.shortTerm = shortTermItems;
    await withoutLongTerm.updateComplete;
    expect(
      withoutLongTerm.shadowRoot!.querySelector('[part="forget-all-button"]') ==
        null
    ).to.be.true;
  });

  it('Forget all opens a danger-tone lr-confirm-bar with the memory count in its body; approving emits lr-forget with no id', async () => {
    const el = await populated();
    (
      el.shadowRoot!.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const confirmBar = await readyConfirmBar(
      el.shadowRoot!.querySelector('[part="section"][data-scope="long-term"]')!
    );
    expect(confirmBar.variant).to.equal('danger');
    expect(confirmBar.heading).to.equal('Forget all long-term memories?');
    expect(confirmBar.textContent).to.include('2');

    const listener = oneEvent(el, 'lr-forget');
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    const event = await listener;
    expect(event.detail).to.be.null;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="forget-all-button"]')).to.exist;
  });

  it('Forget all: clicking Deny cancels silently and restores the "Forget all" control', async () => {
    const el = await populated();
    (
      el.shadowRoot!.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const section = el.shadowRoot!.querySelector(
      '[part="section"][data-scope="long-term"]'
    )!;
    const confirmBar = await readyConfirmBar(section);
    let forgot = false;
    el.addEventListener('lr-forget', () => (forgot = true));
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="deny-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(forgot).to.be.false;
    expect(section.querySelector('lr-confirm-bar') == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="forget-all-button"]')).to.exist;
  });

  it('falls back to a surviving item elsewhere when approving Forget all leaves no long-term section', async () => {
    const el = await populated();
    el.addEventListener(
      'lr-forget',
      () => {
        el.longTerm = [];
      },
      { once: true }
    );
    (
      el.shadowRoot!.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const section = el.shadowRoot!.querySelector(
      '[part="section"][data-scope="long-term"]'
    )!;
    const confirmBar = await readyConfirmBar(section);
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(el.shadowRoot!.querySelector('[part="forget-all-button"]') == null)
      .to.be.true;
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)
        ?.closest('[part="item"]')
        ?.getAttribute('data-scope')
    ).to.equal('short-term');
  });

  it('cancels a pending forget-all decision when controlled longTerm data changes', async () => {
    const el = await populated();
    (
      el.shadowRoot!.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const section = el.shadowRoot!.querySelector(
      '[part="section"][data-scope="long-term"]'
    )!;
    const staleConfirmBar = await readyConfirmBar(section);
    const staleApprove = staleConfirmBar.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement;
    let forgot = false;
    el.addEventListener('lr-forget', () => (forgot = true));
    expect(section.querySelectorAll('lr-confirm-bar').length).to.equal(1);

    el.longTerm = [
      ...longTermItems,
      { id: 'l3', text: 'A newly controlled memory.' },
    ];
    await el.updateComplete;

    expect(section.querySelectorAll('lr-confirm-bar').length).to.equal(0);
    expect(
      section.querySelectorAll('[part="forget-all-button"]').length
    ).to.equal(1);
    staleApprove.click();
    expect(forgot).to.be.false;
  });

  it('rejects stale forget-all approval in the same turn as a controlled longTerm replacement', async () => {
    const el = await populated();
    (
      el.shadowRoot!.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const section = el.shadowRoot!.querySelector(
      '[part="section"][data-scope="long-term"]'
    )!;
    const staleConfirmBar = await readyConfirmBar(section);
    const staleApprove = staleConfirmBar.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement;
    let forgot = false;
    el.addEventListener('lr-forget', () => (forgot = true));

    el.longTerm = [
      ...longTermItems,
      { id: 'l3', text: 'A newly controlled memory.' },
    ];
    staleApprove.click();

    expect(forgot).to.be.false;
    await el.updateComplete;
    expect(section.querySelectorAll('lr-confirm-bar').length).to.equal(0);
  });

  it('re-emits one contextual disclosure change from a nested provenance panel', async () => {
    const el = await populated();
    (
      el.shadowRoot!.querySelector(
        '[part="item"][data-id="l1"] [part="expand-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-retrieval-disclosure-change');
    (
      el
        .shadowRoot!.querySelector('lr-provenance-panel')!
        .shadowRoot!.querySelector('[part="header"]') as HTMLButtonElement
    ).click();
    const event = await listener;
    expect(event.detail).to.deep.equal({
      kind: 'section', section: 'entities', expanded: false, memoryId: 'l1', scope: 'long-term',
    });
  });

  it('reports an opened provenance chunk as its own lr-chunk-open carrying the owning memory', async () => {
    const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel .longTerm=${[
      { id: 'g1', text: 'Grounded memory', provenance: { chunks: [{ id: 'ch1', text: 'chunk text', score: 0.8, sourceId: 's1' }] } },
    ]}></lr-memory-panel>`);
    (el.shadowRoot!.querySelector('[part="item"][data-id="g1"] [part="expand-toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('lr-provenance-panel') as HTMLElement & { updateComplete: Promise<unknown> };
    await panel.updateComplete;
    const inspector = panel.shadowRoot!.querySelector('lr-chunk-inspector') as HTMLElement & { updateComplete: Promise<unknown> };
    await inspector.updateComplete;
    const seen: unknown[] = [];
    el.addEventListener('lr-chunk-open', (event) => seen.push((event as CustomEvent).detail));
    inspector.shadowRoot!.querySelector<HTMLElement>('[part="open-button"]')!.click();
    expect(seen).to.have.length(1);
    expect(seen[0]).to.deep.equal({ memoryId: 'g1', scope: 'long-term', chunkId: 'ch1', sourceId: 's1' });
  });

  it('moves focus to a stable element after resolving a pending confirmation, never leaving it stranded', async () => {
    const el = await populated();
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const confirmBar = await readyConfirmBar(row);
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="deny-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));
    expect(el.shadowRoot!.activeElement != null).to.equal(true);
    expect(row.contains(el.shadowRoot!.activeElement)).to.be.true;
  });

  describe('keyboard focus across the confirmation step', () => {
    for (const action of ['add', 'remove', 'forget-all'] as const) {
      it(`respects external focus chosen by the ${action} completion listener`, async () => {
        const el = await populated();
        const outside = await fixture<HTMLButtonElement>(html`<button>Next task</button>`);
        const initiator = el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${action}-button"]`)!;
        await focusByKeyboard(initiator);
        initiator.click();
        await settleFocus(el);
        const bar = el.shadowRoot!.querySelector('lr-confirm-bar')!;
        expect(composedContains(bar, deepActiveElement(document))).to.equal(true);
        const completion = action === 'forget-all' ? 'lr-forget' : `lr-${action}`;
        el.addEventListener(completion, () => outside.focus(), { once: true });
        bar.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
        await settleFocus(el);
        expect(deepActiveElement(document) === outside).to.equal(true);
      });
    }

    it('moves focus into the confirmation when a focused remove action is activated', async () => {
      const el = await populated();
      const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
      const remove = row.querySelector(
        '[part="remove-button"]'
      ) as HTMLButtonElement;
      remove.focus();
      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal(
        'remove-button'
      );

      remove.click(); // what Enter on the focused button dispatches
      await el.updateComplete;
      const bar = await readyConfirmBar(row);
      await settleFocus(el);

      expect(deepActiveElement(document)?.localName).to.not.equal('body');
      expect(composedContains(bar, deepActiveElement(document))).to.be.true;
      expect(bar.shadowRoot!.activeElement?.getAttribute('part')).to.equal(
        'deny-button'
      );
    });

    it('moves focus into the confirmation when a focused add action is activated', async () => {
      const el = await populated();
      const row = el.shadowRoot!.querySelector('[part="item"][data-id="s2"]')!;
      const add = row.querySelector('[part="add-button"]') as HTMLButtonElement;
      add.focus();
      add.click();
      await el.updateComplete;
      const bar = await readyConfirmBar(row);
      await settleFocus(el);

      expect(deepActiveElement(document)?.localName).to.not.equal('body');
      expect(composedContains(bar, deepActiveElement(document))).to.be.true;
    });

    it('moves focus into the confirmation when the focused "forget all" action is activated', async () => {
      const el = await populated();
      const section = el.shadowRoot!.querySelector(
        '[part="section"][data-scope="long-term"]'
      )!;
      const forgetAll = section.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement;
      forgetAll.focus();
      forgetAll.click();
      await el.updateComplete;
      const bar = await readyConfirmBar(section);
      await settleFocus(el);

      expect(deepActiveElement(document)?.localName).to.not.equal('body');
      expect(composedContains(bar, deepActiveElement(document))).to.be.true;
    });

    it('returns focus to the remove action when the confirmation is denied from the keyboard', async () => {
      const el = await populated();
      const row = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"]'
      ) as HTMLElement;
      const initiator = row.querySelector(
        '[part="remove-button"]'
      ) as HTMLButtonElement;
      await focusByKeyboard(initiator);
      initiator.click();
      await el.updateComplete;
      const bar = await readyConfirmBar(row);
      await settleFocus(el);

      (
        bar.shadowRoot!.querySelector('[part="deny-button"]') as HTMLElement
      ).click();
      await settleFocus(el);

      expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
        0
      );
      expect(deepActiveElement(document)?.localName).to.not.equal('body');
      expect(deepActiveElement(document) === row.querySelector('[part="remove-button"]')).to.be.true;
    });

    it('cancels the confirmation on Escape and returns focus to the add action', async () => {
      const el = await populated();
      const row = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"]'
      ) as HTMLElement;
      const initiator = row.querySelector(
        '[part="add-button"]'
      ) as HTMLButtonElement;
      await focusByKeyboard(initiator);
      initiator.click();
      await el.updateComplete;
      await readyConfirmBar(row);
      await settleFocus(el);

      let removed = false;
      el.addEventListener('lr-remove', () => (removed = true));
      (deepActiveElement(document) as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          composed: true,
        })
      );
      await settleFocus(el);

      expect(removed).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
        0
      );
      expect(deepActiveElement(document)?.localName).to.not.equal('body');
      expect(deepActiveElement(document) === row.querySelector('[part="add-button"]')).to.be.true;
    });

    it('cancels the "forget all" confirmation on Escape and returns focus to its control', async () => {
      const el = await populated();
      const section = el.shadowRoot!.querySelector(
        '[part="section"][data-scope="long-term"]'
      ) as HTMLElement;
      const forgetAll = section.querySelector(
        '[part="forget-all-button"]'
      ) as HTMLButtonElement;
      forgetAll.focus();
      forgetAll.click();
      await el.updateComplete;
      await readyConfirmBar(section);
      await settleFocus(el);

      let forgot = false;
      el.addEventListener('lr-forget', () => (forgot = true));
      (deepActiveElement(document) as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          composed: true,
        })
      );
      await settleFocus(el);

      expect(forgot).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
        0
      );
      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal(
        'forget-all-button'
      );
    });

    it('ignores a non-Escape key on the pending confirmation: no cancellation, no propagation stop', async () => {
      const el = await populated();
      const row = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"]'
      ) as HTMLElement;
      const remove = row.querySelector(
        '[part="remove-button"]'
      ) as HTMLButtonElement;
      remove.focus();
      remove.click();
      await el.updateComplete;
      await readyConfirmBar(row);
      await settleFocus(el);

      let removed = false;
      el.addEventListener('lr-remove', () => (removed = true));
      (deepActiveElement(document) as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          composed: true,
        })
      );
      await settleFocus(el);

      expect(removed).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
        1
      );
    });

    it('does not attempt to focus when a synchronous controlled change removes the item before its confirm bar ever mounts', async () => {
      const el = await populated();
      const row = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"]'
      ) as HTMLElement;
      const remove = row.querySelector(
        '[part="remove-button"]'
      ) as HTMLButtonElement;
      remove.click();
      // Same tick, no await: the controlled replacement removes the item before Lit ever commits
      // the render that would have shown its lr-confirm-bar.
      el.shortTerm = el.shortTerm.filter((item) => item.id !== 's1');
      await el.updateComplete;
      await settleFocus(el);
      expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
        0
      );
      expect(
        el.shadowRoot!.querySelector('[part="item"][data-id="s1"]') == null
      ).to.be.true;
    });
  });

  it('uses instance-safe disclosure ids for hostile and duplicate caller ids', async () => {
    const hostile = 'same id"]';
    const item = (text: string): LyraMemoryItem => ({
      id: hostile,
      text,
      provenance: {
        entities: [{ id: 'entity', label: 'Entity', type: 'person' }],
      },
    });
    const first = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    const second = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    first.shortTerm = [item('First')];
    first.longTerm = [item('Second')];
    second.shortTerm = [item('Third')];
    await Promise.all([first.updateComplete, second.updateComplete]);

    const toggles = [
      ...first.shadowRoot!.querySelectorAll('[part="expand-toggle"]'),
      ...second.shadowRoot!.querySelectorAll('[part="expand-toggle"]'),
    ];
    const ids = toggles.map((toggle) => toggle.getAttribute('aria-controls')!);
    expect(new Set(ids).size).to.equal(3);
    expect(ids.some((id) => id.includes(hostile))).to.be.false;
    for (const toggle of toggles) {
      expect(
        first.shadowRoot!.getElementById(
          toggle.getAttribute('aria-controls')!
        ) != null ||
          second.shadowRoot!.getElementById(
            toggle.getAttribute('aria-controls')!
          ) != null
      ).to.be.true;
    }
  });

  it('keys pending confirmations by item identity and scope, not a duplicate public id', async () => {
    const duplicateShort = { id: 'duplicate', text: 'Short' };
    const duplicateLong = { id: 'duplicate', text: 'Long' };
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    el.shortTerm = [duplicateShort];
    el.longTerm = [duplicateLong];
    await el.updateComplete;
    const longRow = el.shadowRoot!.querySelector(
      '[part="section"][data-scope="long-term"] [part="item"]'
    )!;
    (
      longRow.querySelector('[part="remove-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
      1
    );
    expect(longRow.querySelector('lr-confirm-bar')?.textContent).to.contain(
      'Long'
    );
  });

  it('cancels a pending decision when controlled data replaces the captured record', async () => {
    const el = await populated();
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
      1
    );

    el.shortTerm = [{ ...shortTermItems[0]! }, shortTermItems[1]!];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
      0
    );
  });

  it('keeps one item confirmation when a new controlled collection retains the same source object', async () => {
    const item: LyraMemoryItem = { id: 'same', text: 'Same memory' };
    const el = (await fixture(
      html`<lr-memory-panel .shortTerm=${[item]}></lr-memory-panel>`
    )) as LyraMemoryPanel;
    const initialRow = el.shadowRoot!.querySelector('[part="item"]')!;
    (
      initialRow.querySelector('[part="remove-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await readyConfirmBar(initialRow);

    // A controlled host commonly allocates a fresh outer array while retaining its row object.
    // That is the same pending decision, rather than an attempt to authorize a replacement row.
    el.shortTerm = [item];
    await el.updateComplete;

    const currentRow = el.shadowRoot!.querySelector('[part="item"]')!;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
      1
    );
    const confirmBar = await readyConfirmBar(currentRow);
    const listener = oneEvent(el, 'lr-remove');
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    expect((await listener).detail).to.deep.equal({
      memoryId: 'same',
      scope: 'short-term',
    });
  });

  it('keeps focus in a retained confirmation when the equivalent controlled replacement lands immediately', async () => {
    const item: LyraMemoryItem = { id: 'same', text: 'Same memory' };
    const el = (await fixture(
      html`<lr-memory-panel .shortTerm=${[item]}></lr-memory-panel>`
    )) as LyraMemoryPanel;
    const row = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    const remove = row.querySelector(
      '[part="remove-button"]'
    ) as HTMLButtonElement;
    remove.focus();
    remove.click();
    // The host can synchronously reflect an equivalent controlled collection before the child
    // confirmation has completed its first update and received the promised safe-action focus.
    el.shortTerm = [item];
    await el.updateComplete;
    const currentRow = el.shadowRoot!.querySelector(
      '[part="item"]'
    ) as HTMLElement;
    const confirmBar = await readyConfirmBar(currentRow);
    await settleFocus(el);

    expect(composedContains(confirmBar, deepActiveElement(document))).to.be
      .true;
  });

  it('cancels an item confirmation when a controlled collection replaces its source object', async () => {
    const item: LyraMemoryItem = { id: 'same', text: 'Same memory' };
    const el = (await fixture(
      html`<lr-memory-panel .shortTerm=${[item]}></lr-memory-panel>`
    )) as LyraMemoryPanel;
    const row = el.shadowRoot!.querySelector('[part="item"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const staleConfirmBar = await readyConfirmBar(row);
    const staleApprove = staleConfirmBar.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement;
    let removed = false;
    el.addEventListener('lr-remove', () => (removed = true));

    // Equal display fields are not enough: this is a fresh source object controlled by the host.
    el.shortTerm = [{ ...item }];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
      0
    );
    staleApprove.click();
    expect(removed).to.be.false;
  });

  it('rejects stale item approval in the same turn as a controlled collection replacement', async () => {
    const el = await populated();
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="l2"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const staleConfirmBar = await readyConfirmBar(row);
    const staleApprove = staleConfirmBar.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement;
    let removed = false;
    el.addEventListener('lr-remove', () => (removed = true));

    el.longTerm = [
      { ...longTermItems[0]! },
      { id: 'replacement', text: 'Replacement memory.' },
    ];
    staleApprove.click();

    expect(removed).to.be.false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(
      0
    );
  });

  it('does not let a stale item handler clear a newly started pending action', async () => {
    const el = await populated();
    const firstRow = el.shadowRoot!.querySelector(
      '[part="item"][data-id="s1"]'
    )!;
    const secondRow = el.shadowRoot!.querySelector(
      '[part="item"][data-id="s2"]'
    )!;
    (
      firstRow.querySelector('[part="remove-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const staleConfirmBar = await readyConfirmBar(firstRow);
    const staleApprove = staleConfirmBar.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement;
    let removed = false;
    el.addEventListener('lr-remove', () => (removed = true));

    (
      secondRow.querySelector('[part="add-button"]') as HTMLButtonElement
    ).click();
    staleApprove.click();

    expect(removed).to.be.false;
    await el.updateComplete;
    const secondRowAfterUpdate = el.shadowRoot!.querySelector(
      '[part="item"][data-id="s2"]'
    )!;
    expect(
      secondRowAfterUpdate.querySelectorAll('lr-confirm-bar').length
    ).to.equal(1);
  });

  it('moves focus to a surviving row when approval synchronously removes the focused item', async () => {
    const el = await populated();
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const confirmBar = await readyConfirmBar(row);
    el.addEventListener(
      'lr-remove',
      () => {
        el.shortTerm = el.shortTerm.slice(1);
      },
      { once: true }
    );
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute(
        'data-id'
      )
    ).to.equal('s2');
  });

  it('falls back to any surviving item in a different scope when approval empties the whole originating scope', async () => {
    const el = await populated();
    el.shortTerm = [shortTermItems[0]!]; // only s1 left, so removing it empties short-term entirely
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const confirmBar = await readyConfirmBar(row);
    el.addEventListener(
      'lr-remove',
      () => {
        el.shortTerm = [];
      },
      { once: true }
    );
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(el.shadowRoot!.querySelector('[part="item"][data-id="s1"]') == null)
      .to.be.true;
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)
        ?.closest('[part="item"]')
        ?.getAttribute('data-scope')
    ).to.equal('long-term');
  });

  it('falls back to the stable base wrapper when the last memory anywhere is approved away', async () => {
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    el.shortTerm = [shortTermItems[0]!];
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const confirmBar = await readyConfirmBar(row);
    el.addEventListener(
      'lr-remove',
      () => {
        el.shortTerm = [];
      },
      { once: true }
    );
    (
      confirmBar.shadowRoot!.querySelector(
        '[part="approve-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(el.shadowRoot!.querySelector('[part="item"]') == null).to.be.true;
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')
    ).to.equal('base');
  });

  it('repairs focus when an externally controlled collection removes the focused item', async () => {
    const el = await populated();
    const rows = el.shadowRoot!.querySelectorAll<HTMLElement>(
      '[part="section"][data-scope="short-term"] [part="item"]'
    );
    rows[1]!
      .querySelector<HTMLButtonElement>('[part="remove-button"]')!
      .focus();

    el.shortTerm = el.shortTerm.slice(0, 1);
    await el.updateComplete;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );

    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('item');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal(
      's1'
    );
  });

  it('shrinks to a 320px allocation with long item text without horizontal overflow', async () => {
    const longItems: LyraMemoryItem[] = [
      {
        id: 'long',
        text: 'ThisIsAnIntentionallyLongUnbrokenPieceOfMemoryTextUsedToVerifyThatTheComponentWrapsInsteadOfOverflowingItsAllocatedWidth',
        confidence: 0.6,
      },
    ];
    const el = (await fixture(html`
      <lr-memory-panel
        style="inline-size: 320px; max-inline-size: 100%;"
      ></lr-memory-panel>
    `)) as LyraMemoryPanel;
    el.shortTerm = longItems;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(el.clientWidth + 1);
  });

  it('renders correctly under dir="rtl" and stays accessible', async () => {
    const wrapper = (await fixture(
      html`<div dir="rtl"><lr-memory-panel></lr-memory-panel></div>`
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-memory-panel') as LyraMemoryPanel;
    el.shortTerm = shortTermItems;
    el.longTerm = longTermItems;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(4);
    await expect(el).to.be.accessible();
  });

  it('is accessible in the empty state', async () => {
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    await expect(el).to.be.accessible();
  });

  it('is accessible in a populated state with a pending confirmation open', async () => {
    const el = await populated();
    (
      el.shadowRoot!.querySelector(
        '[part="item"][data-id="l1"] [part="remove-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await readyConfirmBar(
      el.shadowRoot!.querySelector('[part="item"][data-id="l1"]')!
    );
    await expect(el).to.be.accessible();
  });

  it('renders expand-toggle, add-button, remove-button, and forget-all-button hover feedback', async () => {
    const el = await populated();
    el.style.setProperty('--lr-color-brand-quiet', 'rgb(1, 2, 3)');
    const targets = [
      'expand-toggle',
      'add-button',
      'remove-button',
      'forget-all-button',
    ].map(
      (part) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!
    );

    for (const target of targets) {
      target.scrollIntoView({ block: 'center' });
      const rect = target.getBoundingClientRect();
      try {
        await sendMouse({
          type: 'move',
          position: [
            Math.round(rect.left + rect.width / 2),
            Math.round(rect.top + rect.height / 2),
          ],
        });
        await waitUntil(
          () =>
            target.getAttribute('part') === 'expand-toggle'
              ? getComputedStyle(target).textDecorationLine.includes(
                  'underline'
                )
              : getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)',
          `${target.getAttribute('part')} never painted its hover feedback`
        );
      } finally {
        await resetMouse();
      }
    }
  });

  describe('localization', () => {
    it('localizes section headings, action labels, and confirm headings via this.localize()', async () => {
      const el = (await fixture(html`
        <lr-memory-panel
          .strings=${{
            memoryPanelShortTermHeading: 'Contexte à court terme',
            memoryPanelLongTermHeading: 'Mémoire à long terme',
            memoryPanelAdd: 'Ajouter à la mémoire',
            remove: 'Supprimer',
            memoryPanelForgetAll: 'Tout oublier',
            memoryPanelConfirmRemoveHeading: 'Supprimer cet élément ?',
          }}
        ></lr-memory-panel>
      `)) as LyraMemoryPanel;
      el.shortTerm = shortTermItems;
      el.longTerm = longTermItems;
      await el.updateComplete;

      const headings = [
        ...el.shadowRoot!.querySelectorAll('[part="heading"]'),
      ].map((h) => h.textContent);
      expect(headings).to.include('Contexte à court terme');
      expect(headings).to.include('Mémoire à long terme');

      const shortRow = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"]'
      )!;
      expect(
        (
          shortRow.querySelector('[part="add-button"]') as HTMLElement
        ).textContent!.trim()
      ).to.equal('Ajouter à la mémoire');
      expect(
        (
          shortRow.querySelector('[part="remove-button"]') as HTMLElement
        ).textContent!.trim()
      ).to.equal('Supprimer');
      expect(
        (
          el.shadowRoot!.querySelector(
            '[part="forget-all-button"]'
          ) as HTMLElement
        ).textContent!.trim()
      ).to.equal('Tout oublier');

      (
        shortRow.querySelector('[part="remove-button"]') as HTMLButtonElement
      ).click();
      await el.updateComplete;
      const confirmBar = shortRow.querySelector(
        'lr-confirm-bar'
      ) as HTMLElement & { heading: string };
      expect(confirmBar.heading).to.equal('Supprimer cet élément ?');
    });

    it('renders the built-in English fallback with no locale registered', async () => {
      const el = await populated();
      const groupLabel = (
        el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).getAttribute('aria-label');
      expect(groupLabel).to.equal('Memory');
    });
  });

  describe('--lr-memory-panel-confidence-<tone>-color', () => {
    it('recolors only the confidence indicator that reads the matching custom property', async () => {
      const el = await populated();
      const successConfidence = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"] [part="confidence"]'
      ) as HTMLElement; // data-tone="success"
      el.style.setProperty(
        '--lr-memory-panel-confidence-success-color',
        'rgb(10, 20, 30)'
      );
      expect(getComputedStyle(successConfidence).color).to.equal(
        'rgb(10, 20, 30)'
      );

      const dangerConfidence = el.shadowRoot!.querySelector(
        '[part="item"][data-id="l1"] [part="confidence"]'
      ) as HTMLElement; // data-tone="danger"
      expect(getComputedStyle(dangerConfidence).color).to.not.equal(
        'rgb(10, 20, 30)'
      );
    });

    it('renders identically to the shared success/warning/danger tokens when unset', async () => {
      const el = await populated();
      const successConfidence = el.shadowRoot!.querySelector(
        '[part="item"][data-id="s1"] [part="confidence"]'
      ) as HTMLElement;
      const unset = getComputedStyle(successConfidence).color;
      el.style.setProperty(
        '--lr-memory-panel-confidence-success-color',
        'var(--lr-color-success)'
      );
      expect(getComputedStyle(successConfidence).color).to.equal(unset);
    });
  });
});

it('formats the forget-all confirmation count with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-memory-panel lang="ar-u-nu-arab"></lr-memory-panel>`
  )) as LyraMemoryPanel;
  el.longTerm = Array.from({ length: 12 }, (_, index) => ({
    id: `memory-${index}`,
    text: `Memory ${index}`,
  }));
  await el.updateComplete;
  (
    el.shadowRoot!.querySelector(
      '[part="forget-all-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const section = el.shadowRoot!.querySelector(
    '[part="section"][data-scope="long-term"]'
  )!;
  expect((await readyConfirmBar(section)).textContent).to.include('١٢');
});

it('keeps focus when a controlled longTerm replacement closes an open forget-all confirmation', async () => {
  // The forget-all <lr-confirm-bar> renders outside every [part="item"] and had no `part`, so
  // `captureControlledFocus()` matched neither its row branch nor its forget-all-button branch.
  // A host reassigning `longTerm` while that confirmation was open unmounted the bar and dropped
  // focus to <body> -- a keyboard user was thrown back to the top of the page.
  const el = await populated();
  const section = el.shadowRoot!.querySelector(
    '[part="section"][data-scope="long-term"]'
  )!;
  const forgetAll = el.shadowRoot!.querySelector(
    '[part="forget-all-button"]'
  ) as HTMLButtonElement;
  forgetAll.focus();
  forgetAll.click(); // what Enter on the focused action dispatches
  await el.updateComplete;
  const bar = await readyConfirmBar(section);
  await settleFocus(el);

  expect(
    bar.getAttribute('part'),
    'the confirmation is addressable as a part'
  ).to.equal('forget-all-confirm');
  expect(
    composedContains(bar, deepActiveElement(document)),
    'focus starts in the bar'
  ).to.be.true;

  // Controlled replacement that still leaves long-term memories: the bar unmounts, the
  // "Forget all" action comes back, and focus must land on it rather than on <body>.
  el.longTerm = el.longTerm.slice(0, Math.max(1, el.longTerm.length - 1));
  await el.updateComplete;
  await settleFocus(el);

  expect(
    deepActiveElement(document)?.localName,
    'focus must not fall to body'
  ).to.not.equal('body');
  expect(
    (deepActiveElement(document) as HTMLElement | null)?.getAttribute('part'),
    'focus returns to the Forget all action'
  ).to.equal('forget-all-button');
});

it('moves focus to the stable base wrapper when a controlled longTerm clear empties the list while the forget-all confirmation holds focus', async () => {
  const el = await populated();
  const forgetAll = el.shadowRoot!.querySelector(
    '[part="forget-all-button"]'
  ) as HTMLButtonElement;
  forgetAll.focus();
  forgetAll.click();
  await el.updateComplete;
  const section = el.shadowRoot!.querySelector(
    '[part="section"][data-scope="long-term"]'
  )!;
  await readyConfirmBar(section);
  await settleFocus(el);

  // Unlike the "still has memories" case above, this controlled replacement empties longTerm
  // entirely -- the section itself loses its "Forget all" control, so focus has nowhere stable to
  // land but the root.
  el.longTerm = [];
  await settleFocus(el);

  expect(el.shadowRoot!.querySelector('[part="forget-all-button"]') == null).to
    .be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

it('moves focus to the stable base wrapper when a controlled longTerm clear empties the list while the focused "Forget all" button itself disappears', async () => {
  const el = await populated();
  const forgetAll = el.shadowRoot!.querySelector(
    '[part="forget-all-button"]'
  ) as HTMLButtonElement;
  forgetAll.focus();
  el.longTerm = [];
  await settleFocus(el);
  expect(el.shadowRoot!.querySelector('[part="forget-all-button"]') == null).to
    .be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

describe('lr-memory-panel controlled-list focus restoration', () => {
  const shortTerm: LyraMemoryItem[] = [
    { id: 's1', text: 'First short-term memory.' },
    { id: 's2', text: 'Second short-term memory.' },
    { id: 's3', text: 'Third short-term memory.' },
  ];
  const longTerm: LyraMemoryItem[] = [{ id: 'l1', text: 'Long-term memory.' }];

  async function controlled(): Promise<LyraMemoryPanel> {
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    el.shortTerm = [...shortTerm];
    el.longTerm = [...longTerm];
    await el.updateComplete;
    return el;
  }

  function focusRowAction(el: LyraMemoryPanel, id: string): void {
    const row = el.shadowRoot!.querySelector(`[part="item"][data-id="${id}"]`)!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).focus();
  }

  it('keeps focus in the same section when the focused row disappears', async () => {
    const el = await controlled();
    focusRowAction(el, 's2');
    expect(el.shadowRoot!.activeElement != null).to.equal(true);

    el.shortTerm = [shortTerm[0]!, shortTerm[2]!];
    await settleFocus(el);
    const focused = el.shadowRoot!.activeElement!;
    expect(focused.closest('[part="item"]')?.getAttribute('data-id')).to.equal(
      's3'
    );
  });

  it('follows a surviving row to its new position when an earlier sibling is removed', async () => {
    const el = await controlled();
    focusRowAction(el, 's3');
    el.shortTerm = [shortTerm[1]!, shortTerm[2]!]; // drop s1; s3 survives, shifting index 2 -> 1
    await settleFocus(el);
    expect(
      el
        .shadowRoot!.activeElement!.closest('[part="item"]')
        ?.getAttribute('data-id')
    ).to.equal('s3');
  });

  it('clamps to the last surviving row when the tail is removed', async () => {
    const el = await controlled();
    focusRowAction(el, 's3');
    el.shortTerm = [shortTerm[0]!];
    await settleFocus(el);
    expect(
      el
        .shadowRoot!.activeElement!.closest('[part="item"]')
        ?.getAttribute('data-id')
    ).to.equal('s1');
  });

  it('leaves focus alone when the focused row keeps its position', async () => {
    const el = await controlled();
    focusRowAction(el, 's2');
    el.shortTerm = [...shortTerm];
    await settleFocus(el);
    expect(
      el
        .shadowRoot!.activeElement!.closest('[part="item"]')
        ?.getAttribute('data-id')
    ).to.equal('s2');
  });

  it('parks focus on the panel itself once every memory is gone', async () => {
    const el = await controlled();
    focusRowAction(el, 's1');
    el.shortTerm = [];
    el.longTerm = [];
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  });

  it('ignores a replacement of the other section entirely', async () => {
    const el = await controlled();
    focusRowAction(el, 's2');
    const before = el.shadowRoot!.activeElement;
    el.longTerm = [];
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement === before).to.equal(true);
  });
});

it('omits blank and later duplicate memory ids before rows, counts, and actions', async () => {
  const first = { id: 'same', text: 'First memory' };
  const el = (await fixture(
    html`<lr-memory-panel></lr-memory-panel>`
  )) as LyraMemoryPanel;
  el.shortTerm = [
    { id: '', text: 'Empty id' },
    { id: '   ', text: 'Blank id' },
    first,
    { id: 'same', text: 'Later duplicate' },
  ];
  await el.updateComplete;

  const rows = el.shadowRoot!.querySelectorAll('[part="item"]');
  expect(rows.length).to.equal(1);
  expect(rows[0]!.textContent).to.contain('First memory');
  expect(rows[0]!.textContent).not.to.contain('Later duplicate');

  const pending = oneEvent(el, 'lr-remove');
  (
    rows[0]!.querySelector('[part="remove-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const confirm = await readyConfirmBar(rows[0]!);
  (
    confirm.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement
  ).click();
  expect((await pending).detail).to.deep.equal({
    memoryId: 'same',
    scope: 'short-term',
  });
});

it('keeps admitted memory provenance opaque through the approved add event', async () => {
  const provenance = {
    entities: [{ id: 'entity', label: 'Opaque provenance', type: 'person' }],
  };
  const memory: LyraMemoryItem = {
    id: 'opaque-memory',
    text: 'The original memory identity must survive approval.',
    provenance,
  };
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel .shortTerm=${[memory]}></lr-memory-panel>
  `);
  const row = el.shadowRoot!.querySelector('[part="item"]')!;
  (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const confirm = await readyConfirmBar(row);

  const added = oneEvent(el, 'lr-add');
  (
    confirm.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement
  ).click();
  const detail = (await added).detail.memory;
  expect(detail === memory).to.equal(true);
  expect(detail.provenance === provenance).to.equal(true);
});

it('uses the cached prior memory projection during controlled focus recovery', async () => {
  const first: LyraMemoryItem = { id: 'first', text: 'First memory' };
  const second: LyraMemoryItem = { id: 'second', text: 'Second memory' };
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel .shortTerm=${[first, second]}></lr-memory-panel>
  `);
  const secondRemove = el.shadowRoot!.querySelector(
    '[part="item"][data-id="second"] [part="remove-button"]'
  ) as HTMLButtonElement;
  secondRemove.focus();

  let idReads = 0;
  Object.defineProperty(second, 'id', {
    configurable: true,
    enumerable: true,
    get: () => {
      idReads += 1;
      throw new Error(
        'prior memory sources must not be reread during focus recovery'
      );
    },
  });
  el.shortTerm = [first];
  await settleFocus(el);

  expect(idReads).to.equal(0);
  expect(
    el
      .shadowRoot!.activeElement!.closest('[part="item"]')
      ?.getAttribute('data-id')
  ).to.equal('first');
});

it('never lets the inline confirm bar\'s own lr-decision-settled notification escape the panel', async () => {
  // The bar is composed internal machinery here, exactly like the nested lr-details/lr-json-viewer
  // events lr-confirm-bar itself already stops. lr-memory-panel documents lr-add/lr-remove/lr-forget
  // and nothing else, so a settled notification surfacing on this host would look like an
  // lr-memory-panel event that does not exist.
  const el = await populated();
  const leaked: string[] = [];
  el.addEventListener('lr-decision-settled', (event) => {
    leaked.push(event.type);
  });

  const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
  (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const confirmBar = await readyConfirmBar(row);
  const added = oneEvent(el, 'lr-add');
  (
    confirmBar.shadowRoot!.querySelector('[part="approve-button"]') as HTMLButtonElement
  ).click();
  await added;
  await el.updateComplete;
  await confirmBar.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  expect(leaked).to.deep.equal([]);
});

it('never lets the forget-all confirm bar\'s lr-decision-settled notification escape the panel', async () => {
  const el = await populated();
  const leaked: string[] = [];
  el.addEventListener('lr-decision-settled', (event) => {
    leaked.push(event.type);
  });

  (
    el.shadowRoot!.querySelector('[part="forget-all-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const section = el.shadowRoot!.querySelector('[part="section"][data-scope="long-term"]')!;
  const confirmBar = await readyConfirmBar(section);
  const forgotten = oneEvent(el, 'lr-forget');
  (
    confirmBar.shadowRoot!.querySelector('[part="approve-button"]') as HTMLButtonElement
  ).click();
  await forgotten;
  await el.updateComplete;
  await confirmBar.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  expect(leaked).to.deep.equal([]);
});

it('contains lr-decision-settled even when the confirm bar settles while still mounted', async () => {
  // The two tests above exercise the panel's own resolve path, where the panel's synchronous
  // re-render happens to unmount the bar before it can announce -- containment by accident of
  // update ordering, not by contract. lr-confirm-bar documents three paths to a settled decision,
  // and one of them is a host writing `.decision` directly, which leaves the bar mounted inside
  // this panel's shadow root. Without an explicit stop handler the notification escapes here.
  const el = await populated();
  const leaked: string[] = [];
  el.addEventListener('lr-decision-settled', (event) => {
    leaked.push(event.type);
  });

  const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
  (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const confirmBar = await readyConfirmBar(row);

  confirmBar.decision = 'approved';
  await confirmBar.updateComplete;

  expect(confirmBar.isConnected).to.equal(true);
  expect(confirmBar.decision).to.equal('approved');
  expect(leaked).to.deep.equal([]);
});

describe('lr-memory-panel render cap', () => {
  it('caps rendered item rows at 500 PER SECTION and shows a localized truncation notice', async () => {
    const manyShortTerm: LyraMemoryItem[] = Array.from({ length: 520 }, (_unused, index) => ({
      id: `s-${index}`,
      text: `Short-term memory ${index}`,
    }));
    const el = (await fixture(html`<lr-memory-panel></lr-memory-panel>`)) as LyraMemoryPanel;
    el.shortTerm = manyShortTerm;
    el.longTerm = longTermItems;
    await el.updateComplete;

    const shortTermSection = [...el.shadowRoot!.querySelectorAll('[part="section"]')].find(
      (section) => section.getAttribute('data-scope') === 'short-term'
    )!;
    expect(
      shortTermSection.querySelectorAll('[part="item"]').length,
      'the short-term projection stays capped'
    ).to.equal(500);
    const limit = shortTermSection.querySelector('[part="limit"]');
    expect(limit, 'a localized truncation notice is shown').to.exist;
    expect(limit!.textContent).to.contain('500');

    // The unaffected long-term section renders every item and shows no truncation notice.
    const longTermSection = [...el.shadowRoot!.querySelectorAll('[part="section"]')].find(
      (section) => section.getAttribute('data-scope') === 'long-term'
    )!;
    expect(longTermSection.querySelectorAll('[part="item"]').length).to.equal(
      longTermItems.length
    );
    expect(longTermSection.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('renders no truncation notice at or under the render cap', async () => {
    const el = await populated();
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });
});

describe('lr-memory-panel disclosure events', () => {
  it('fires only lr-retrieval-disclosure-change, never the removed lr-toggle, lr-memory-toggle, lr-chunk-toggle or lr-expand', async () => {
    const el = await populated();
    const toggle = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"] [part="expand-toggle"]'
    ) as HTMLButtonElement;
    const seen: { type: string; detail: unknown; cancelable: boolean }[] = [];
    for (const type of ['lr-retrieval-disclosure-change', 'lr-toggle', 'lr-memory-toggle', 'lr-chunk-toggle', 'lr-expand']) {
      el.addEventListener(type, (event) => {
        const custom = event as CustomEvent;
        seen.push({ type, detail: { ...custom.detail }, cancelable: custom.cancelable });
      });
    }
    toggle.click();
    await el.updateComplete;
    const detail = { kind: 'memory', memoryId: 'l1', scope: 'long-term', expanded: true };
    expect(seen).to.deep.equal([{ type: 'lr-retrieval-disclosure-change', detail, cancelable: false }]);
  });
});

describe('lr-memory-panel heading level', () => {
  it('keeps level 3 by default, takes heading-level, and drops heading semantics for none', async () => {
    const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel .shortTerm=${[{ id: 's', text: 'note' }]}></lr-memory-panel>`);
    const heading = (): Element => el.shadowRoot!.querySelector('[part="heading"]')!;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal(['heading', '3']);
    el.setAttribute('heading-level', '5');
    await el.updateComplete;
    expect(heading().getAttribute('aria-level')).to.equal('5');
    el.setAttribute('heading-level', 'none');
    await el.updateComplete;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal([null, null]);
  });
});

it('lr-memory-panel drops its card chrome under frame="plain" and tightens padding under a dense size', async () => {
  const el = (await fixture(html`<lr-memory-panel .shortTerm=${shortTermItems}></lr-memory-panel>`)) as LyraMemoryPanel;
  await el.updateComplete;
  const target = () => el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
  expect(el.frame).to.equal('card');
  expect(getComputedStyle(target()).borderTopWidth).to.not.equal('0px');
  const padding = getComputedStyle(target()).paddingTop;
  el.size = 's';
  await el.updateComplete;
  expect(getComputedStyle(target()).paddingTop).to.not.equal(padding);
  el.frame = 'plain';
  await el.updateComplete;
  expect(getComputedStyle(target()).borderTopWidth).to.equal('0px');
});

it('names repeated memory promotion actions and retains the localized description', async () => {
  const el = await populated();
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')];
  const first = buttons[0]!;
  await expectValidAriaRules(first, ['label-content-name-mismatch']);
  expect(buttons.map((button) => accessibleName(button))).to.deep.equal([
    'Add to long-term memory User is debugging a TypeScript build error.',
    'Add to long-term memory User prefers concise answers.',
  ]);
  expect(first.getAttribute('aria-description')).to.equal(
    'Add "User is debugging a TypeScript build error." to long-term memory',
  );
  el.strings = {
    memoryPanelAdd: 'Ajouter à la mémoire',
    memoryPanelAddWithContext: 'Archiver « {label} »',
  };
  await el.updateComplete;
  await expectValidAriaRules(first, ['label-content-name-mismatch']);
  expect(accessibleName(first)).to.equal('Ajouter à la mémoire User is debugging a TypeScript build error.');
  expect(first.getAttribute('aria-description')).to.equal('Archiver « User is debugging a TypeScript build error. »');

  el.shortTerm = [shortTermItems[0]!];
  await el.updateComplete;
  const sole = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;
  expect(accessibleName(sole)).to.equal('Ajouter à la mémoire');
  expect(sole.getAttribute('aria-description')).to.equal('Archiver « User is debugging a TypeScript build error. »');
});

it('distinguishes promotion actions when row text is repeated or blank', async () => {
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel
      .shortTerm=${[
        { id: 'a', text: 'Same text' },
        { id: 'b', text: '  Same   text ' },
        { id: 'c', text: '\u00ad' },
        { id: 'd', text: ' \u00ad ' },
      ]}
      .strings=${{ memoryPanelAdd: 'Promouvoir', memoryPanelAddPosition: 'ligne {index}' }}
    ></lr-memory-panel>
  `);
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')];
  expect(buttons.map((button) => accessibleName(button))).to.deep.equal([
    'Promouvoir Same text ligne 1',
    'Promouvoir Same text ligne 2',
    'Promouvoir ligne 3',
    'Promouvoir ligne 4',
  ]);
});

it('distinguishes promotion actions whose row text differs only past the bounded context', async () => {
  const prefix = 'The user keeps a long running note about the deployment pipeline and its failing stage ';
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel
      .shortTerm=${[{ id: 'a', text: `${prefix}alpha` }, { id: 'b', text: `${prefix}beta` }]}
      .strings=${{ memoryPanelAdd: 'Promote', memoryPanelAddPosition: 'row {index}' }}
    ></lr-memory-panel>
  `);
  const names = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')].map((button) => accessibleName(button));
  expect(names).to.have.lengthOf(2);
  expect(names[0]!.endsWith('row 1'), names[0]).to.equal(true);
  expect(names[1]!.endsWith('row 2'), names[1]).to.equal(true);
});

it('leaves a populated panel to its host-authored name without a second shadow role or label', async () => {
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel
      aria-label="Authored memory name"
      .shortTerm=${shortTermItems}
      .longTerm=${longTermItems}
    ></lr-memory-panel>
  `);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;

  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.lengthOf(4);
  expect(base.getAttribute('role')).to.equal(null);
  expect(base.getAttribute('aria-label')).to.equal(null);
  expect(el.getAttribute('aria-label')).to.equal('Authored memory name');
});

describe('lr-memory-panel hostile memory rows', () => {
  it('omits rows that are not records, cannot be read, or hide a field behind an accessor', async () => {
    const unreadable = Proxy.revocable({ id: 'revoked', text: 'Revoked memory' }, {});
    unreadable.revoke();
    const accessor = { id: 'accessor', text: 'Accessor memory' } as LyraMemoryItem;
    Object.defineProperty(accessor, 'confidence', {
      enumerable: true,
      get: () => {
        throw new Error('confidence accessor must not run');
      },
    });
    const el = await fixture<LyraMemoryPanel>(html`
      <lr-memory-panel
        .shortTerm=${[
          null,
          'text',
          ['array'],
          unreadable.proxy,
          accessor,
          { id: 'valid', text: 'Valid memory' },
        ] as unknown as LyraMemoryItem[]}
      ></lr-memory-panel>
    `);

    expect(
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')].map(
        (row) => row.dataset['id']
      )
    ).to.deep.equal(['valid']);
  });

  it('treats collections that are not objects as empty', async () => {
    const el = await fixture<LyraMemoryPanel>(html`
      <lr-memory-panel
        .shortTerm=${undefined as unknown as LyraMemoryItem[]}
        .longTerm=${'memories' as unknown as LyraMemoryItem[]}
      ></lr-memory-panel>
    `);

    expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelector('lr-empty') === null).to.equal(false);
  });
});

describe('per-item control names', () => {
  it('names the expand toggle with the item text', async () => {
    const el = await populated();
    const toggle = el.shadowRoot!.querySelector('[part="item"][data-id="l1"] [part="expand-toggle"]')!;
    expect(toggle.getAttribute('aria-label')).to.equal(`Show more: ${longTermItems[0]!.text}`);
  });
});

it('delegates memory and nested provenance disclosures with their owning scope', async () => {
  const item = {
    id: 'm1', text: 'Memory',
    provenance: { chunks: [{ id: 'c1', text: 'Chunk', score: 0.8, sourceId: 's1' }] },
  };
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel .shortTerm=${[item]} .longTerm=${[item]}></lr-memory-panel>
  `);
  const seen: unknown[] = [];
  el.parentElement!.addEventListener('lr-retrieval-disclosure-change', (event) => {
    expect(event.composedPath()[0] === el).to.be.true;
    seen.push((event as CustomEvent).detail);
  });
  el.addEventListener('lr-retrieval-disclosure-change', (event) => {
    if (event.composedPath()[0] !== el) return;
    const { detail } = event;
    const id: string = detail.kind === 'chunk' ? detail.chunkId : detail.memoryId;
    expect(id).to.be.a('string');
  });

  const row = el.shadowRoot!.querySelector('[part="item"][data-scope="short-term"]')!;
  row.querySelector<HTMLButtonElement>('[part="expand-toggle"]')!.click();
  await el.updateComplete;
  const panel = row.querySelector('lr-provenance-panel')!;
  const inspector = panel.shadowRoot!.querySelector('lr-chunk-inspector')!;
  inspector.size = 'm';
  await inspector.updateComplete;
  inspector.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  panel.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!.click();

  expect(seen).to.deep.equal([
    { kind: 'memory', memoryId: 'm1', scope: 'short-term', expanded: true },
    { kind: 'chunk', section: 'chunks', chunkId: 'c1', memoryId: 'm1', scope: 'short-term', expanded: true },
    { kind: 'section', section: 'chunks', memoryId: 'm1', scope: 'short-term', expanded: false },
  ]);

  const child = document.createElement('span');
  panel.append(child);
  const unrelated = new CustomEvent('lr-retrieval-disclosure-change', {
    bubbles: true, composed: true, detail: { kind: 'section', section: 'chunks', expanded: true },
  });
  const bubbled: boolean[] = [];
  el.addEventListener('lr-retrieval-disclosure-change', (event) => {
    bubbled.push(event === unrelated && event.composedPath()[0] === child);
    event.stopPropagation();
  });
  child.dispatchEvent(unrelated);
  expect(bubbled).to.deep.equal([true]);
  const unrelatedLegacy = new CustomEvent('lr-toggle', {
    bubbles: true, composed: true, detail: { section: 'chunks', expanded: true },
  });
  const legacy: boolean[] = [];
  el.addEventListener('lr-toggle', (event) => {
    legacy.push(event === unrelatedLegacy && event.composedPath()[0] === child);
  });
  child.dispatchEvent(unrelatedLegacy);
  expect(legacy).to.deep.equal([true]);
});

describe('lr-memory-panel focus continuity and pointer paint', () => {
  it('returns focus to the row action when a clone at the same position closes its focused confirmation', async () => {
    const item: LyraMemoryItem = { id: 'same', text: 'Same memory' };
    const el = (await fixture(html`<lr-memory-panel .shortTerm=${[item]}></lr-memory-panel>`)) as LyraMemoryPanel;
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    await focusByKeyboard(remove);
    remove.click();
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-confirm-bar');
    el.shortTerm = [{ ...item }];
    await settleFocus(el);
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(0);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('remove-button');
  });

  it('returns focus to the row when a replacement at the same position drops the focused disclosure', async () => {
    const grounded: LyraMemoryItem = { id: 'g', text: 'Grounded', provenance: { entities: [{ id: 'e1', label: 'Alex', type: 'person' }] } };
    const el = (await fixture(html`<lr-memory-panel .shortTerm=${[grounded]}></lr-memory-panel>`)) as LyraMemoryPanel;
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-toggle"]')!);
    el.shortTerm = [{ id: 'g', text: 'Grounded' }];
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('item');
  });

  it('leaves focus where the user moved it while a confirmation was opening', async () => {
    const el = (await fixture(html`<div><input aria-label="Elsewhere" /><lr-memory-panel .shortTerm=${shortTermItems}></lr-memory-panel></div>`)) as HTMLDivElement;
    const panel = el.querySelector('lr-memory-panel') as LyraMemoryPanel;
    const elsewhere = el.querySelector('input')!;
    const remove = panel.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    await focusByKeyboard(remove);
    remove.click();
    elsewhere.focus();
    await settleFocus(panel);
    expect(panel.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(1);
    expect(document.activeElement === elsewhere).to.equal(true);
  });

  it('ignores navigation keys on an action that was replaced by its confirmation', async () => {
    const el = (await fixture(html`<lr-memory-panel .shortTerm=${shortTermItems}></lr-memory-panel>`)) as LyraMemoryPanel;
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    remove.click();
    await el.updateComplete;
    expect(remove.isConnected).to.equal(false);
    for (const key of ['ArrowLeft', 'ArrowDown']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      remove.dispatchEvent(event);
      expect(event.defaultPrevented, key).to.equal(false);
    }
  });

  it('wraps long headings and toggles, rings a focused root, and outlines pointer targets under forced colors', async () => {
    const grounded: LyraMemoryItem = { id: 'g', text: 'Grounded', provenance: { entities: [{ id: 'e1', label: 'Alex', type: 'person' }] } };
    const wrapper = (await fixture(html`<div style="inline-size: 320px"><lr-memory-panel data-lr-theme-scope
      style="--lr-focus-ring-width: 3px;" .shortTerm=${[grounded]}
      .strings=${{ memoryPanelShortTermHeading: 'W'.repeat(120) }}
    ></lr-memory-panel></div>`)) as HTMLDivElement;
    const el = wrapper.querySelector('lr-memory-panel') as LyraMemoryPanel;
    expect(getComputedStyle(el).maxInlineSize).to.equal('100%');
    const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
    expect(heading.getBoundingClientRect().width).to.be.at.most(320);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-toggle"]')!;
    expect(getComputedStyle(toggle).textAlign).to.equal('start');
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await focusByKeyboard(base);
    expect(getComputedStyle(base).outlineWidth).to.equal('3px');
    const add = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await hoverUntilMatched(add, 'pointer did not reach the add action');
      await waitUntil(() => getComputedStyle(add).outlineStyle === 'solid', 'hover drew no forced-colors outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

describe('hardening', () => {
  async function openRemoveConfirmation(el: LyraMemoryPanel, id = 's1'): Promise<LyraConfirmBar> {
    const row = el.shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-id="${id}"]`)!;
    const initiator = row.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    await focusByKeyboard(initiator);
    initiator.click();
    await el.updateComplete;
    const bar = await readyConfirmBar(row);
    await settleFocus(el);
    return bar;
  }

  it('does not pull focus back after it moved outside while a closed confirmation recovers', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-memory-panel></lr-memory-panel><button id="outside">Outside</button></div>`);
    const el = wrapper.querySelector<LyraMemoryPanel>('lr-memory-panel')!;
    el.shortTerm = shortTermItems; el.longTerm = longTermItems; await el.updateComplete;
    await openRemoveConfirmation(el);
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    el.shortTerm = [{ ...shortTermItems[0]! }, shortTermItems[1]!];
    await el.updateComplete;
    outside.focus();
    await settleFocus(el);
    expect(document.activeElement?.id).to.equal('outside');
  });

  it('closes a pending confirmation when disconnected', async () => {
    const el = await populated();
    await openRemoveConfirmation(el);
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(0);
  });

  it('leaves the confirmation open for a composing or already-handled Escape', async () => {
    const el = await populated();
    await openRemoveConfirmation(el);
    const target = deepActiveElement(document) as HTMLElement;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(1);
    const veto = (event: Event) => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', veto, { capture: true });
    try {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    } finally { el.shadowRoot!.removeEventListener('keydown', veto, { capture: true }); }
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(1);
  });

  it('does not rove on an arrow key another handler already claimed', async () => {
    const el = await populated();
    const adds = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
    await focusByKeyboard(adds[0]!);
    const veto = (event: Event) => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', veto, { capture: true });
    try {
      adds[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    } finally { el.shadowRoot!.removeEventListener('keydown', veto, { capture: true }); }
    expect(el.shadowRoot!.activeElement === adds[0]).to.equal(true);
  });

  it('normalizes removed or invalid size and frame attributes to their defaults', async () => {
    const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel size="s" frame="plain"></lr-memory-panel>`);
    el.removeAttribute('size'); el.removeAttribute('frame');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    el.setAttribute('size', 'huge'); el.setAttribute('frame', 'glass');
    await el.updateComplete;
    expect([el.size, el.getAttribute('size'), el.frame, el.getAttribute('frame')]).to.deep.equal(['m', 'm', 'card', 'card']);
  });

  it('forwards .strings to its confirmation bars and provenance panels', async () => {
    const el = await populated();
    el.strings = { deny: 'Non merci', provenanceEntities: 'Entités liées' };
    await el.updateComplete;
    const bar = await openRemoveConfirmation(el);
    await bar.updateComplete;
    expect(bar.shadowRoot!.querySelector('[part="deny-button"]')!.textContent).to.include('Non merci');
    await settleFocus(el);
    bar.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
    await settleFocus(el);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="l1"] [part="expand-toggle"]')!.click();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-provenance-panel')!;
    await panel.updateComplete;
    expect(panel.shadowRoot!.textContent).to.include('Entités liées');
  });

  it('renders with thresholds whose tier getters throw, using the default tiers', async () => {
    const el = await populated();
    el.thresholds = { get high(): number { throw new Error('hostile'); }, get medium(): number { throw new Error('hostile'); } };
    await el.updateComplete;
    const tones = [...el.shadowRoot!.querySelectorAll('[part="confidence"]')].map(node => node.getAttribute('data-tone'));
    expect(tones.length).to.equal(3);
  });
});
