import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-path-strip.js';
import type { LyraPathStrip, LyraPathElement } from '../../lr-path-strip.js';
import { hoverUntilMatched,  resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const motionMatchMedia = (ownerWindow: Window, matches: boolean): typeof window.matchMedia => {
  const originalMatchMedia = ownerWindow.matchMedia;
  return (query: string) => {
    const nativeQuery = originalMatchMedia.call(ownerWindow, query);
    return new Proxy(nativeQuery, {
      get(target, property) {
        if (property === 'matches') return matches;
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
};

function sinkElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

const path: LyraPathElement[] = [
  { kind: 'node', node: { id: 'e1', label: 'Marie Curie' } },
  { kind: 'edge', relation: 'discovered', directed: true },
  { kind: 'node', node: { id: 'e2', label: 'Polonium' } },
];

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'pathStripLabel',
  'scrollerLabel',
  'scrollPrevious',
  'scrollNext',
  'pathNodeStatus',
  'pathRelationForward',
]);
it('defaults to an empty path and an unset label', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  expect(el.path).to.deep.equal([]);
  expect(el.label).to.be.undefined;
});

it('keeps an explicitly empty label genuinely empty instead of falling back to the localized default', async () => {
  const el = (await fixture(
    html`<lr-path-strip label="" .path=${path}></lr-path-strip>`
  )) as LyraPathStrip;
  await el.updateComplete;
  expect(el.label).to.equal('');
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('');
});

it('renders one control per path element, in order', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const nodes = el.shadowRoot!.querySelectorAll('[part="node"]');
  const relations = el.shadowRoot!.querySelectorAll('[part="relation"]');
  expect(nodes.length).to.equal(2);
  expect(relations.length).to.equal(1);
  expect(nodes[0]!.textContent).to.include('Marie Curie');
  expect(relations[0]!.textContent).to.include('discovered');
  expect(nodes[1]!.textContent).to.include('Polonium');
});

it('keeps the host as the overall owner while retaining the nested scroll region', async () => {
  const el = (await fixture(
    html`<lr-path-strip
      label="Path fallback"
      aria-label="Author reasoning path"
      .path=${path}
    ></lr-path-strip>`
  )) as LyraPathStrip;
  const scroller = el.shadowRoot!.querySelector(
    'lr-scroller'
  ) as HTMLElement & {
    updateComplete: Promise<boolean>;
  };
  await scroller.updateComplete;
  const viewport = scroller.shadowRoot!.querySelector('[part="viewport"]')!;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal(null);
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal(null);
  expect(el.getAttribute('aria-label')).to.equal('Author reasoning path');
  expect(viewport.getAttribute('role')).to.equal('region');
  expect(viewport.getAttribute('aria-label')).to.equal('Scrollable content');
});

it('keeps one stable owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(
    html`<lr-path-strip
      label="Reasoning path"
      aria-label=""
      .path=${path}
    ></lr-path-strip>`
  )) as LyraPathStrip;
  const shell = () =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect([
    shell().getAttribute('role'),
    shell().getAttribute('aria-label'),
  ]).to.deep.equal(['group', '']);
  expect(el.getAttribute('aria-label')).to.equal('');

  el.path = [];
  await el.updateComplete;
  expect([
    shell().getAttribute('role'),
    shell().getAttribute('aria-label'),
  ]).to.deep.equal(['group', '']);

  el.setAttribute('aria-label', 'Author path');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Author path');
  expect(shell().getAttribute('aria-label')).to.equal(null);
  expect(shell().getAttribute('role')).to.equal(null);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(null);
  expect(shell().getAttribute('aria-label')).to.equal('Reasoning path');
  expect(shell().getAttribute('role')).to.equal('group');
});

it('emits lr-entity-select, and no removed lr-entity-activate alias, when a node element is activated', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const events: [string, unknown][] = [];
  for (const type of ['lr-entity-select', 'lr-entity-activate'])
    el.addEventListener(type, (event) => events.push([type, (event as CustomEvent).detail]));
  (
    el.shadowRoot!.querySelectorAll('[part="node"]')[0] as HTMLButtonElement
  ).click();
  expect(events).to.deep.equal([['lr-entity-select', { entityId: 'e1', occurrenceIndex: 0 }]]);
});

it('emits lr-relation-activate with source/target resolved from adjacent node elements', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const listener = oneEvent(el, 'lr-relation-activate');
  (
    el.shadowRoot!.querySelectorAll('[part="relation"]')[0] as HTMLButtonElement
  ).click();
  const event = await listener;
  expect(event.detail).to.deep.equal({
    relation: 'discovered',
    sourceNodeId: 'e1',
    targetNodeId: 'e2',
    occurrenceIndex: 1,
  });
});

it('has one roving tab stop across every element, moving forward with ArrowRight in LTR', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const controls = () =>
    [
      ...el.shadowRoot!.querySelectorAll('[part="node"], [part="relation"]'),
    ] as HTMLElement[];
  expect(controls().map((c) => c.tabIndex)).to.deep.equal([0, -1, -1]);

  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  base.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(controls().map((c) => c.tabIndex)).to.deep.equal([-1, 0, -1]);
});

it('leaves modified arrows to the browser and keeps the current path step', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node"]')!;
  for (const modifier of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
    const arrow = new KeyboardEvent('keydown', {
      key: 'ArrowRight', bubbles: true, cancelable: true, ...modifier,
    });
    first.dispatchEvent(arrow);
    await el.updateComplete;
    expect(arrow.defaultPrevented).to.equal(false);
    expect(first.tabIndex).to.equal(0);
  }
});

it('uses the adopted owner window reduced-motion preference when revealing a roving item', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const ownerDocument = frame.contentDocument!;
  const ownerWindow = frame.contentWindow!;
  const originalTopMatchMedia = window.matchMedia;
  const originalOwnerMatchMedia = ownerWindow.matchMedia;
  const el = document.createElement('lr-path-strip') as LyraPathStrip;
  try {
    window.matchMedia = motionMatchMedia(window, false);
    ownerWindow.matchMedia = motionMatchMedia(ownerWindow, true);
    el.path = path;
    document.body.append(el);
    await el.updateComplete;
    ownerDocument.body.append(ownerDocument.adoptNode(el));
    await el.updateComplete;

    const controls = [
      ...el.shadowRoot!.querySelectorAll('[part="node"], [part="relation"]'),
    ] as HTMLElement[];
    let behavior: ScrollBehavior | undefined;
    controls[1]!.scrollIntoView = ((options?: ScrollIntoViewOptions) => {
      behavior = options?.behavior;
    }) as HTMLElement['scrollIntoView'];
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
      new ownerWindow.KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        composed: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(behavior).to.equal('instant');
  } finally {
    el.remove();
    window.matchMedia = originalTopMatchMedia;
    ownerWindow.matchMedia = originalOwnerMatchMedia;
    frame.remove();
  }
});

it('draws directed-edge arrows as aria-hidden, logical (inline-end unless reverse)', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const arrow = el.shadowRoot!.querySelector('[part="arrow"]')!;
  expect(arrow.getAttribute('aria-hidden')).to.equal('true');
  expect(arrow.querySelector('svg') !== null).to.equal(true);
  expect(getComputedStyle(arrow).transform).to.equal('none');
});

it('mirrors the directed-edge arrow glyph and swaps ArrowLeft/ArrowRight semantics under dir="rtl"', async () => {
  const el = (await fixture(
    html`<lr-path-strip dir="rtl" .path=${path}></lr-path-strip>`
  )) as LyraPathStrip;
  await el.updateComplete;

  const arrow = el.shadowRoot!.querySelector('[part="arrow"]')!;
  expect(getComputedStyle(arrow).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');

  const controls = () =>
    [
      ...el.shadowRoot!.querySelectorAll('[part="node"], [part="relation"]'),
    ] as HTMLElement[];
  expect(controls().map((c) => c.tabIndex)).to.deep.equal([0, -1, -1]);

  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  base.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(controls().map((c) => c.tabIndex)).to.deep.equal([-1, 0, -1]);

  base.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(controls().map((c) => c.tabIndex)).to.deep.equal([0, -1, -1]);
});

it('shows an empty message when path is empty', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  await el.updateComplete;
  expect(Boolean(el.shadowRoot!.querySelector('[part="empty"]'))).to.be.true;
  await expect(el).to.be.accessible();
});

it('skips entries that are not keyed path elements while keeping original occurrence indexes', async () => {
  const el = await fixture<LyraPathStrip>(html`
    <lr-path-strip
      .path=${[
        null,
        { kind: 'mystery' },
        { kind: 'edge', relation: '   ' },
        { kind: 'node', node: { id: ' ' } },
        { kind: 'node', node: { id: 'only-id' } },
        { kind: 'edge', relation: 'cites' },
      ] as unknown as LyraPathElement[]}
    ></lr-path-strip>
  `);
  const controls = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]')];

  expect(controls.map((control) => [control.getAttribute('part'), control.textContent?.trim()])).to.deep.equal([
    ['node', 'only-id'],
    ['relation', 'cites'],
  ]);
  const entity = oneEvent(el, 'lr-entity-select');
  controls[0]!.click();
  expect((await entity).detail).to.deep.equal({ entityId: 'only-id', occurrenceIndex: 4 });
  const relation = oneEvent(el, 'lr-relation-activate');
  controls[1]!.click();
  const detail = (await relation).detail;
  expect([detail.relation, detail.sourceNodeId, detail.targetNodeId, detail.occurrenceIndex]).to.deep.equal([
    'cites',
    'only-id',
    undefined,
    5,
  ]);
});

it('preserves a newer focus destination while a removed path entry is being replaced', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-path-strip .path=${path}></lr-path-strip><button>Outside</button></div>`);
  const el = wrapper.querySelector<LyraPathStrip>('lr-path-strip')!;
  const outside = wrapper.querySelector('button')!;
  const controls = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]');
  await focusByKeyboard(controls[2]!);
  el.path = path.slice(0, 1);
  queueMicrotask(() => outside.focus());
  await el.updateComplete;
  await Promise.resolve();
  expect(document.activeElement === outside).to.equal(true);
});

it('settles focus on the surviving control when the focused entry is removed, announcing nothing', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const controls = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]')];
  const stale = controls[2]!;
  const before = sinkTexts().length;

  // The replacement lands before Lit re-renders, so the old third control can still take focus.
  el.path = path.slice(0, 1);
  stale.focus();
  await el.updateComplete;
  const survivors = el.shadowRoot!.querySelectorAll('[part="node"], [part="relation"]');
  await waitUntil(() => el.shadowRoot!.activeElement === survivors[0], 'focus settles on the surviving control');
  expect(survivors.length).to.equal(1);
  expect(survivors[0]!.getAttribute('aria-label')).to.equal('Marie Curie, node 1 of 1');
  expect(sinkTexts().slice(before), 'focus moves speak through the button name, not a live region').to.deep.equal([]);
});

it('names each node with its position through a .strings override for pathNodeStatus, interpolating its placeholders', async () => {
  const el = (await fixture(
    html`<lr-path-strip
      .strings=${{ pathNodeStatus: '{label}, nœud {position} sur {total}' }}
    ></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const node = el.shadowRoot!.querySelector<HTMLElement>('[part="node"]')!;
  const before = sinkTexts().length;
  node.focus();
  await el.updateComplete;
  expect(node.getAttribute('aria-label')).to.equal('Marie Curie, nœud 1 sur 3');
  expect(el.shadowRoot!.querySelector('div.sr-only') === null, 'no duplicate live mirror').to.equal(true);
  expect(sinkTexts().length, 'no live announcement duplicates the name').to.equal(before);
});

it('gives both node and relation pills the shared minimum hit area', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  const node = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
  const relation = el.shadowRoot!.querySelector(
    '[part="relation"]'
  ) as HTMLElement;

  expect(getComputedStyle(node).minInlineSize).to.equal('36px');
  expect(getComputedStyle(node).minBlockSize).to.equal('36px');
  expect(getComputedStyle(relation).minInlineSize).to.equal('36px');
  expect(getComputedStyle(relation).minBlockSize).to.equal('36px');
});

it('is accessible with a full path', async () => {
  const el = (await fixture(
    html`<lr-path-strip></lr-path-strip>`
  )) as LyraPathStrip;
  el.path = path;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('paints node and relation hover feedback under a real pointer', async () => {
  const el = await fixture<LyraPathStrip>(html`
    <lr-path-strip
      style="--lr-color-brand-quiet: rgb(1, 2, 3)"
      .path=${path}
    ></lr-path-strip>
  `);
  const targets = ['node', 'relation'].map(
    (part) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!
  );
  for (const target of targets) {
    // The controls are slotted through the nested lr-scroller, whose token boundary becomes
    // their flattened-tree inheritance parent; set the probe token on the rendered control.
    target.style.setProperty('--lr-color-brand-quiet', 'rgb(1, 2, 3)');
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
        () => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)',
        `${target.getAttribute('part')} never painted its hover background`
      );
    } finally {
      await resetMouse();
    }
  }
});

it('formats the positions in a node name with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-path-strip lang="ar-u-nu-arab" .path=${path}></lr-path-strip>`
  )) as LyraPathStrip;
  const name = el.shadowRoot!.querySelector('[part="node"]')!.getAttribute('aria-label')!;
  expect(name).to.contain('١');
  expect(name).to.contain('٣');
});

it('keeps no shared announcement sink, as it announces nothing', async () => {
  const el = (await fixture(
    html`<lr-path-strip .path=${path}></lr-path-strip>`
  )) as LyraPathStrip;
  expect(sinkElement() === null).to.be.true;
  el.remove();
  document.body.append(el);
  expect(sinkElement() === null).to.be.true;
  el.remove();
});

it('moves focus to a surviving path control when the focused item is removed', async () => {
  const el = (await fixture(
    html`<lr-path-strip .path=${path}></lr-path-strip>`
  )) as LyraPathStrip;
  (
    el.shadowRoot!.querySelectorAll('[part="node"]')[1] as HTMLButtonElement
  ).focus();
  el.path = path.slice(0, 1);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('node');
});

it('retains a surviving node when its position in a path changes', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node"]')!;
  const label = first.textContent?.trim();
  await focusByKeyboard(first);
  el.path = [...path].reverse();
  await el.updateComplete;

  const focused = el.shadowRoot!.activeElement;
  expect(focused?.textContent?.trim()).to.equal(label);
  expect(focused?.getAttribute('tabindex')).to.equal('0');
});

it('moves focus to the empty base when the focused path is cleared', async () => {
  const el = (await fixture(
    html`<lr-path-strip .path=${path}></lr-path-strip>`
  )) as LyraPathStrip;
  (
    el.shadowRoot!.querySelector('[part="relation"]') as HTMLButtonElement
  ).focus();

  el.path = [];
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  expect(el.shadowRoot!.activeElement?.getAttribute('tabindex')).to.equal('-1');
});

it('activates the focused relation from the keyboard', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const relation = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="relation"]')!;
  relation.focus();
  const activated = oneEvent(el, 'lr-relation-activate');

  relation.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));

  expect((await activated).detail).to.deep.equal({
    relation: 'discovered',
    sourceNodeId: 'e1',
    targetNodeId: 'e2',
    occurrenceIndex: 1,
  });
});

it('does not re-activate while Enter or Space auto-repeats', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const node = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node"]')!;
  let activations = 0;
  el.addEventListener('lr-entity-select', () => (activations += 1));
  for (const key of ['Enter', ' '])
    node.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, composed: true, cancelable: true }));
  expect(activations).to.equal(0);
});

it('moves the roving stop to either endpoint with End and Home', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const controls = () => [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]'),
  ];
  controls().forEach((control) => {
    control.scrollIntoView = () => {};
  });

  base.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'End',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  await el.updateComplete;
  await Promise.resolve();
  expect(controls().map((control) => control.tabIndex)).to.deep.equal([-1, -1, 0]);
  expect(el.shadowRoot!.activeElement === controls()[2]).to.equal(true);

  base.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Home',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  await el.updateComplete;
  await Promise.resolve();
  expect(controls().map((control) => control.tabIndex)).to.deep.equal([0, -1, -1]);
  expect(el.shadowRoot!.activeElement === controls()[0]).to.equal(true);
});

it('mirrors a reverse directed edge in both logical directions', async () => {
  const reversePath: LyraPathElement[] = [
    { kind: 'node', node: { id: 'source', label: 'Source' } },
    { kind: 'edge', relation: 'reverse', directed: true, reverse: true },
    { kind: 'node', node: { id: 'target', label: 'Target' } },
  ];
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-path-strip .path=${reversePath}></lr-path-strip>
    <lr-path-strip dir="rtl" .path=${reversePath}></lr-path-strip>
  </div>`);
  const [ltr, rtl] = [...wrapper.querySelectorAll('lr-path-strip')] as LyraPathStrip[];

  expect(getComputedStyle(ltr!.shadowRoot!.querySelector('[part="arrow"]')!).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
  expect(getComputedStyle(rtl!.shadowRoot!.querySelector('[part="arrow"]')!).transform).to.equal('none');
});

it('names an unlabeled node by its id', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${[
    { kind: 'node', node: { id: 'unlabeled-node', label: '' } },
    { kind: 'edge', relation: 'cites' },
    { kind: 'node', node: { id: 'e2', label: 'Polonium' } },
  ] as LyraPathElement[]}></lr-path-strip>`);
  expect(el.shadowRoot!.querySelector('[part="node"]')!.getAttribute('aria-label')).to.equal('unlabeled-node, node 1 of 3');
  expect(el.shadowRoot!.querySelector('[part="node"]')!.textContent).to.contain('unlabeled-node');
});

it('leaves keys it does not navigate with to the browser', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const event = new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true, cancelable: true });
  base.dispatchEvent(event);
  await el.updateComplete;
  expect(event.defaultPrevented).to.equal(false);
  expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]')].map((control) => control.tabIndex))
    .to.deep.equal([0, -1, -1]);
});

it('renders the empty state for a runtime path value that is not an array, and ignores keys there', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${'e1 -> e2' as unknown as LyraPathElement[]}></lr-path-strip>`);
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  expect(el.shadowRoot!.querySelectorAll('[part="node"], [part="relation"]')).to.have.lengthOf(0);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]');
  const event = new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true });
  (base ?? el.shadowRoot!.firstElementChild!).dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
});

it('rejects a click on a retired node when capture replaces its path', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const node = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node"]')!;
  const events: string[] = [];
  el.addEventListener('lr-entity-select', () => events.push('node'));
  el.addEventListener('lr-relation-activate', () => events.push('relation'));
  el.addEventListener('click', () => { el.path = path.slice(1); }, { capture: true, once: true });

  node.click();
  expect(events).to.deep.equal([]);

  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="relation"]')!.click();
  expect(events).to.deep.equal(['relation']);
});

describe('nested scroller keys and non-colour direction cue', () => {
  it('leaves keys from the scroller controls and viewport to the scroller', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip style="inline-size: 90px" .path=${path}></lr-path-strip>`);
    const scroller = el.shadowRoot!.querySelector('lr-scroller')!;
    await scroller.updateComplete;
    await waitUntil(() => scroller.shadowRoot!.querySelector('[part~="control"]'));
    const origins = [
      scroller.shadowRoot!.querySelector<HTMLElement>('[part~="control"]')!,
      scroller.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!,
    ];
    let selections = 0;
    el.addEventListener('lr-entity-select', () => (selections += 1));
    el.addEventListener('lr-relation-activate', () => (selections += 1));
    for (const origin of origins) {
      for (const key of ['Enter', ' ', 'ArrowRight', 'Home']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
        origin.dispatchEvent(event);
        expect(event.defaultPrevented, `${key} from ${origin.getAttribute('part')}`).to.equal(false);
      }
    }
    expect(selections).to.equal(0);
  });

  it('ignores keyboard events dispatched on a non-control descendant', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
    const text = document.createTextNode('detail');
    el.shadowRoot!.querySelector('[part="base"]')!.append(text);
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    text.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  });

  it('honors canceled keys on its own node', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
    const node = el.shadowRoot!.querySelector('[part="node"]')!;
    let selections = 0;
    el.addEventListener('lr-entity-select', () => { selections++; });
    for (const key of ['Enter', 'ArrowRight']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      event.preventDefault();
      node.dispatchEvent(event);
    }
    await el.updateComplete;
    expect(selections).to.equal(0);
    expect(node.getAttribute('tabindex')).to.equal('0');
  });

  it('names the direction of a directed relation in text, not only the aria-hidden arrow', async () => {
    const reversed: LyraPathElement[] = [
      { kind: 'node', node: { id: 'a', label: 'A' } },
      { kind: 'edge', relation: 'cites', directed: true, reverse: true },
      { kind: 'node', node: { id: 'b', label: 'B' } },
      { kind: 'edge', relation: 'near' },
    ];
    const forward = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
    const backward = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${reversed}></lr-path-strip>`);
    const text = (e: LyraPathStrip, i: number) =>
      e.shadowRoot!.querySelectorAll<HTMLElement>('[part="relation"]')[i]!.textContent!.replace(/\s+/g, ' ').trim();
    expect(text(forward, 0)).to.equal('discovered directed toward the next node');
    expect(text(backward, 0)).to.equal('cites directed toward the previous node');
    expect(text(backward, 1)).to.equal('near');
    backward.strings = { pathRelationReverse: 'vers le nœud précédent' };
    await backward.updateComplete;
    expect(text(backward, 0)).to.equal('cites vers le nœud précédent');
  });
});

it('paints the configured hover fill on its node', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-path-strip']>(html`<lr-path-strip data-lr-theme-scope .path=${path} style="--lr-path-strip-action-hover-bg:rgb(32,74,96);--lr-transition-fast:0s"></lr-path-strip>`);
  const button = el.shadowRoot!.querySelector('[part="node"]')!;
  await hoverUntilMatched(button, 'hover the control');
  await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(32, 74, 96)', 'configured control hover fill');
});

it('renders at most 200 path elements and discloses the rest in a localized note', async () => {
  const path: LyraPathElement[] = Array.from({ length: 251 }, (_, index): LyraPathElement => index % 2
    ? { kind: 'edge', relation: `r${index}` }
    : { kind: 'node', node: { id: `n${index}`, label: `Node ${index}` } });
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  expect(el.shadowRoot!.querySelectorAll('[part="node"], [part="relation"]').length).to.equal(200);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal('Showing 200 of 251 graph items.');
  el.path = path.slice(0, 3);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

describe('blank labels, the rendered window edge and relation hover text', () => {
  it('names a node whose label is whitespace-only by its id', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${[
      { kind: 'node', node: { id: 'blank-node', label: '   ' } },
      { kind: 'edge', relation: 'cites' },
      { kind: 'node', node: { id: 'e2', label: 'Polonium' } },
    ] as LyraPathElement[]}></lr-path-strip>`);
    const node = el.shadowRoot!.querySelector('[part="node"]')!;
    expect(node.textContent!.trim()).to.equal('blank-node');
    expect(node.getAttribute('aria-label')).to.equal('blank-node, node 1 of 3');
  });

  it('reports the node after the rendered window as the last rendered edge target', async () => {
    const long: LyraPathElement[] = Array.from({ length: 251 }, (_, index): LyraPathElement => index % 2
      ? { kind: 'edge', relation: `r${index}` }
      : { kind: 'node', node: { id: `n${index}`, label: `Node ${index}` } });
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${long}></lr-path-strip>`);
    const relations = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="relation"]');
    const pending = oneEvent(el, 'lr-relation-activate');
    relations[relations.length - 1]!.click();
    const { detail } = await pending;
    expect(detail).to.deep.equal({ relation: 'r199', sourceNodeId: 'n198', targetNodeId: 'n200', occurrenceIndex: 199 });
  });

  it('keeps focus on the 200th-element edge when a path update shifts it inside the window', async () => {
    const long: LyraPathElement[] = Array.from({ length: 205 }, (_, index): LyraPathElement => index % 2
      ? { kind: 'edge', relation: `r${index}` }
      : { kind: 'node', node: { id: `n${index}`, label: `Node ${index}` } });
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${long}></lr-path-strip>`);
    const relations = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="relation"]');
    const edge199 = relations[relations.length - 1]!;
    await focusByKeyboard(edge199);
    expect(el.shadowRoot!.activeElement?.textContent?.trim()).to.equal('r199');

    el.path = long.slice(2);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement?.textContent?.trim() === 'r199', 'focus followed the shifted 200th edge');
    const controls = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]')];
    expect(controls.indexOf(el.shadowRoot!.activeElement as HTMLElement)).to.equal(197);
  });

  it('may shrink inside a flex or grid parent and never exceeds its container', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
    const style = getComputedStyle(el);
    expect([style.minInlineSize, style.maxInlineSize]).to.deep.equal(['0px', '100%']);
  });

  it('raises relation text to the full text colour on its tinted hover fill', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip data-lr-theme-scope .path=${path} style="--lr-transition-fast:0s"></lr-path-strip>`);
    const node = el.shadowRoot!.querySelector<HTMLElement>('[part="node"]')!;
    const relation = el.shadowRoot!.querySelector<HTMLElement>('[part="relation"]')!;
    const textColour = getComputedStyle(node).color;
    expect(getComputedStyle(relation).color).to.not.equal(textColour);
    try {
      await hoverUntilMatched(relation, 'hover the relation');
      await waitUntil(() => getComputedStyle(relation).color === textColour, 'relation hover text colour');
    } finally {
      await resetMouse();
    }
  });
});
