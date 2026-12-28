import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-random-content.js';
import type { LyraRandomContent } from '../../lr-random-content.js';
import { shownChild, shownIds, stubRandomSequence } from '../../../../test/random-content-fixtures.js';

// A stand-in for a wrapper component that re-projects its own light-DOM
// children through a nested `<slot>` (e.g. a card wrapper rendering its own
// shadow tree around whatever's passed to it). From `lr-random-content`'s
// point of view this wrapper is one opaque direct child -- its own further
// children must never become eligible on their own. Flattened slot assignment
// follows forwarding `<slot>` elements but does not cross an arbitrary custom
// element's shadow root.
class RandomContentNestedWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.append(document.createElement('slot'));
  }
}
customElements.define('random-content-nested-wrapper', RandomContentNestedWrapper);

class RandomContentPoolForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const randomContent = document.createElement('lr-random-content');
    randomContent.mode = 'sequence';
    randomContent.append(document.createElement('slot'));
    root.append(randomContent);
  }
}
if (!customElements.get('random-content-pool-forward-wrapper')) {
  customElements.define('random-content-pool-forward-wrapper', RandomContentPoolForwardWrapper);
}

it('reflects the pinned Web Awesome mode property', async () => {
  const el = (await fixture(html`
    <lr-random-content
      ><div>Alpha</div>
      <div>Beta</div></lr-random-content
    >
  `)) as LyraRandomContent;
  el.mode = 'sequence';
  await el.updateComplete;
  expect(el.getAttribute('mode')).to.equal('sequence');
});

it('renders exactly one child by default and marks the rest hidden', async () => {
  const el = (await fixture(html`
    <lr-random-content>
      <div id="a">A</div>
      <div id="b">B</div>
      <div id="c">C</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  const children = [...el.children] as HTMLElement[];
  const shown = children.filter((child) => !child.hidden);
  const hidden = children.filter((child) => child.hidden);
  expect(shown.length).to.equal(1);
  expect(hidden.length).to.equal(2);
  expect(shown[0]!.getAttribute('aria-hidden')).to.equal('false');
  for (const child of hidden) {
    expect(child.getAttribute('aria-hidden')).to.equal('true');
  }
});

it('actually stops painting the candidates it marks hidden', async () => {
  // `hidden` alone is not enough here: the component's own `::slotted(*) { display: inline-block }`
  // is an author-origin declaration and therefore beats the UA stylesheet's `[hidden] { display:
  // none }`. Without an explicit slotted-hidden rule every candidate stayed on screen while
  // carrying `hidden`/`aria-hidden="true"` -- the rotation was visible only to assistive tech.
  // Rendered geometry, never stylesheet text.
  const el = (await fixture(html`
    <lr-random-content>
      <div id="a">A</div>
      <div id="b">B</div>
      <div id="c">C</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  const children = [...el.children] as HTMLElement[];
  const painted = children.filter((child) => child.getBoundingClientRect().width > 0);
  expect(painted.length, 'exactly one candidate occupies a box').to.equal(1);
  expect(painted[0]!.hidden).to.be.false;
  for (const child of children.filter((candidate) => candidate.hidden)) {
    expect(getComputedStyle(child).display).to.equal('none');
  }
});

it('shows one candidate, not the whole pool, before a selection has been applied', async () => {
  // The SSR/hydration flash: selection is applied in firstUpdated(), which a server renderer never
  // runs, so a declarative-shadow-DOM page paints EVERY candidate until the client hydrates and
  // collapses them. Nothing about that is fixable by seeding first-render state -- the selection
  // mutates light-DOM siblings, which Lit's hydration never compares -- so the shadow stylesheet
  // carries a pre-selection rule instead. Asserted as rendered geometry, never stylesheet text.
  const el = (await fixture(html`<lr-random-content></lr-random-content>`)) as LyraRandomContent;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.hasAttribute('data-unselected'), 'no selection applied to an empty pool').to.be.true;

  // Slot assignment is synchronous; `slotchange` (and therefore the component's own selection) is
  // not. This gap is exactly the pre-hydration paint a server-rendered page shows.
  const candidates = ['a', 'b', 'c'].map((id) => {
    const child = document.createElement('div');
    child.id = id;
    child.textContent = id.toUpperCase();
    return child;
  });
  const settled = oneEvent(el, 'lr-content-change');
  el.append(...candidates);
  expect(
    candidates.map((child) => getComputedStyle(child).display),
    'only the first candidate is painted before the component has chosen'
  ).to.deep.equal(['inline-block', 'none', 'none']);

  await settled;
  await el.updateComplete;
  expect(base.hasAttribute('data-unselected'), 'the rule lifts once a selection exists').to.be.false;
  const shown = candidates.filter((child) => getComputedStyle(child).display !== 'none');
  expect(shown.length).to.equal(1);
  expect(shown[0]!.hidden).to.be.false;
});

it('selects direct SVG candidates, reports them as Elements, and restores authored state', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.mode = 'sequence';
  el.innerHTML = `
    <svg id="svg-candidate" hidden="until-found" aria-hidden="true" viewBox="0 0 10 10">
      <circle cx="5" cy="5" r="4"></circle>
    </svg>
    <div id="html-candidate">HTML</div>
  `;
  const eventPromise = oneEvent(el, 'lr-content-change');
  container.append(el);
  const event = await eventPromise;
  await el.updateComplete;

  const svg = el.querySelector('#svg-candidate') as SVGSVGElement;
  expect(event.detail.items.map((item: Element) => item.id)).to.deep.equal([svg.id]);
  expect(event.detail.items[0]).to.be.instanceOf(SVGElement);
  expect(svg.hasAttribute('hidden')).to.be.false;
  expect(svg.getAttribute('aria-hidden')).to.equal('false');

  svg.remove();
  await Promise.resolve();
  expect(svg.getAttribute('hidden')).to.equal('until-found');
  expect(svg.getAttribute('aria-hidden')).to.equal('true');
});

it('clamps items to the pool size in both directions and coerces invalid values to 1', async () => {
  const under = (await fixture(html`
    <lr-random-content items="2">
      <div>1</div>
      <div>2</div>
      <div>3</div>
      <div>4</div>
      <div>5</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await under.updateComplete;
  expect(shownIds(under).length).to.equal(2);

  const over = (await fixture(html`
    <lr-random-content items="10">
      <div>1</div>
      <div>2</div>
      <div>3</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await over.updateComplete;
  expect(([...over.children] as HTMLElement[]).filter((child) => !child.hidden).length).to.equal(3);

  for (const invalid of [0, -1, NaN]) {
    const el = (await fixture(html`
      <lr-random-content .items=${invalid}>
        <div>1</div>
        <div>2</div>
        <div>3</div>
      </lr-random-content>
    `)) as LyraRandomContent;
    await el.updateComplete;
    expect(
      ([...el.children] as HTMLElement[]).filter((child) => !child.hidden).length,
      `items=${invalid} should coerce to 1`,
    ).to.equal(1);
  }
});

it('mode="sequence" is deterministic and wraps around the pool', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="s0">0</div>
      <div id="s1">1</div>
      <div id="s2">2</div>
      <div id="s3">3</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  // The initial connect selection is itself the first step of the sequence.
  expect(shownChild(el).id).to.equal('s0');
  expect(el.randomize().map((c) => c.id)).to.deep.equal(['s1']);
  expect(el.randomize().map((c) => c.id)).to.deep.equal(['s2']);
  expect(el.randomize().map((c) => c.id)).to.deep.equal(['s3']);
  expect(el.randomize().map((c) => c.id)).to.deep.equal(['s0']);
  expect(el.randomize().map((c) => c.id)).to.deep.equal(['s1']);
});

it('mode="random" may repeat the immediately-previous selection', async () => {
  let restore = stubRandomSequence([0]);
  let el: LyraRandomContent;
  try {
    el = (await fixture(html`
      <lr-random-content mode="random">
        <div id="r0">0</div>
        <div id="r1">1</div>
        <div id="r2">2</div>
        <div id="r3">3</div>
      </lr-random-content>
    `)) as LyraRandomContent;
    await el.updateComplete;
  } finally {
    restore();
  }
  expect(shownChild(el).id).to.equal('r0');

  restore = stubRandomSequence([0]);
  try {
    el.randomize();
  } finally {
    restore();
  }
  // 'random' has no anti-repeat logic: the exact same forced draw repeats.
  expect(shownChild(el).id).to.equal('r0');
});

it('mode="unique" retries to avoid repeating the immediately-previous selection when an alternative exists', async () => {
  let restore = stubRandomSequence([0]);
  let el: LyraRandomContent;
  try {
    el = (await fixture(html`
      <lr-random-content mode="unique">
        <div id="u0">0</div>
        <div id="u1">1</div>
        <div id="u2">2</div>
        <div id="u3">3</div>
      </lr-random-content>
    `)) as LyraRandomContent;
    await el.updateComplete;
  } finally {
    restore();
  }
  expect(shownChild(el).id).to.equal('u0');

  // First redraw attempt is stubbed to also land on u0 (forcing the retry
  // path); the retry's second attempt is stubbed to land on a different
  // element, proving the bounded retry actually re-draws.
  restore = stubRandomSequence([0, 0.3]);
  try {
    el.randomize();
  } finally {
    restore();
  }
  expect(shownChild(el).id).to.not.equal('u0');
});

it('mode="unique" accepts a forced repeat when no alternative composition exists (items === pool size)', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="unique" items="3">
      <div id="p0">0</div>
      <div id="p1">1</div>
      <div id="p2">2</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  expect(shownIds(el).sort()).to.deep.equal(['p0', 'p1', 'p2']);
  el.randomize();
  // Every element is always shown -- the "repeat" is unavoidable and unique
  // mode must accept it rather than spin its bounded retry needlessly.
  expect(shownIds(el).sort()).to.deep.equal(['p0', 'p1', 'p2']);
});

it('emits lr-content-change on the first post-connect selection, with detail.items matching what is shown', async () => {
  // The listener must be attached before the element ever connects --
  // `fixture()` itself awaits the first render internally, so attaching
  // afterward would already be too late to observe this event.
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.innerHTML = '<div id="x">X</div><div id="y">Y</div><div id="z">Z</div>';
  const eventPromise = oneEvent(el, 'lr-content-change');
  container.append(el);
  const event = await eventPromise;
  await el.updateComplete;

  const detailIds = (event.detail.items as HTMLElement[]).map((item) => item.id);
  expect(detailIds).to.deep.equal(shownIds(el));
  expect(detailIds.length).to.equal(1);
});

it('emits lr-content-change on randomize(), and its return value matches detail.items', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="m0">0</div>
      <div id="m1">1</div>
      <div id="m2">2</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  const eventPromise = oneEvent(el, 'lr-content-change');
  const returned = el.randomize();
  const event = await eventPromise;
  expect((event.detail.items as HTMLElement[]).map((item) => item.id)).to.deep.equal(returned.map((item) => item.id));
});

it('exposes a frozen selection snapshot that cannot mutate the component-owned previous selection', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="snapshot-0">0</div>
      <div id="snapshot-1">1</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const changed = oneEvent(el, 'lr-content-change');
  const returned = el.randomize();
  const event = await changed;
  expect(Object.isFrozen(returned)).to.equal(true);
  expect(Object.isFrozen(event.detail)).to.equal(true);
  expect(event.detail.items === returned).to.equal(true);
  expect(() => (event.detail.items as Element[]).pop()).to.throw(TypeError);
  expect(shownIds(el)).to.deep.equal((returned as HTMLElement[]).map((item) => item.id));
});

it('re-runs selection and emits again when the slotted pool changes (slotchange)', async () => {
  const el = (await fixture(html`
    <lr-random-content>
      <div id="c0">0</div>
      <div id="c1">1</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  const eventPromise = oneEvent(el, 'lr-content-change');
  const added = document.createElement('div');
  added.id = 'c2';
  el.appendChild(added);
  const event = await eventPromise;
  await el.updateComplete;

  expect(([...el.children] as HTMLElement[]).map((child) => child.id)).to.deep.equal(['c0', 'c1', 'c2']);
  expect((event.detail.items as HTMLElement[]).length).to.equal(1);
});

it('selects flattened candidates from a direct forwarding slot and restores external author state', async () => {
  const wrapper = (await fixture(html`
    <random-content-pool-forward-wrapper>
      <div id="forwarded-a">Forwarded A</div>
      <div id="forwarded-b">Forwarded B</div>
    </random-content-pool-forward-wrapper>
  `)) as RandomContentPoolForwardWrapper;
  const el = wrapper.shadowRoot!.querySelector('lr-random-content') as LyraRandomContent;
  await el.updateComplete;
  const first = wrapper.querySelector('#forwarded-a') as HTMLElement;
  const second = wrapper.querySelector('#forwarded-b') as HTMLElement;
  expect([first, second].filter((candidate) => !candidate.hidden).map((candidate) => candidate.id)).to.deep.equal([
    'forwarded-a',
  ]);

  const change = oneEvent(el, 'lr-content-change');
  const returned = el.randomize();
  const event = await change;
  expect(returned.map((candidate) => candidate.id)).to.deep.equal(['forwarded-b']);
  expect((event.detail.items as HTMLElement[]).map((candidate) => candidate.id)).to.deep.equal(['forwarded-b']);

  el.randomize();
  expect(first.hidden, 'the first forwarded candidate is selected again').to.be.false;
  first.setAttribute('hidden', 'until-found');
  first.setAttribute('aria-hidden', 'true');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(first.hidden, 'component selection remains applied while the candidate is managed').to.be.false;
  expect(first.getAttribute('aria-hidden')).to.equal('false');

  const forwardingSlot = el.querySelector<HTMLSlotElement>('slot')!;
  const slotChanged = oneEvent(forwardingSlot, 'slotchange');
  first.remove();
  await slotChanged;
  await Promise.resolve();
  expect(first.getAttribute('hidden')).to.equal('until-found');
  expect(first.getAttribute('aria-hidden')).to.equal('true');
  expect(second.hidden, 'the remaining forwarded candidate is selected').to.be.false;
});

it('updates the selection when a wrapper changes the forwarded pool during another slot assignment', async () => {
  const wrapper = await fixture<RandomContentPoolForwardWrapper>(html`
    <random-content-pool-forward-wrapper>
      <span id="selected">Selected</span>
      <span id="replacement">Replacement</span>
    </random-content-pool-forward-wrapper>
  `);
  const el = wrapper.shadowRoot!.querySelector('lr-random-content') as LyraRandomContent;
  await el.updateComplete;
  const initial = wrapper.querySelector<HTMLElement>('#selected')!;
  const replacement = wrapper.querySelector<HTMLElement>('#replacement')!;
  expect(initial.hidden).to.equal(false);
  expect(replacement.hidden).to.equal(true);

  const metadataSlot = document.createElement('slot');
  metadataSlot.name = 'metadata';
  metadataSlot.slot = 'metadata';
  el.append(metadataSlot);
  metadataSlot.addEventListener('slotchange', () => initial.remove(), { once: true });
  const metadata = document.createElement('span');
  metadata.slot = 'metadata';
  const changed = oneEvent(el, 'lr-content-change');
  wrapper.append(metadata);

  expect((await changed).detail.items.map((item: Element) => item.id)).to.deep.equal(['replacement']);
  expect(replacement.hidden).to.equal(false);
  expect(replacement.getAttribute('aria-hidden')).to.equal('false');
});

it('renders no group for a blank host aria-label', async () => {
  const el = (await fixture(html`
    <lr-random-content aria-label="   ">
      <div>1</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.hasAttribute('role')).to.be.false;
  expect(base.hasAttribute('aria-label')).to.be.false;
});

it('exposes randomize as a prototype method, not an instance callback field', async () => {
  const el = (await fixture(html`
    <lr-random-content
      ><div>One</div>
      <div>Two</div></lr-random-content
    >
  `)) as LyraRandomContent;
  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'randomize');
  expect(descriptor?.value === el.randomize).to.equal(true);
  expect(el.randomize()).to.have.length(1);
});

it('uses a labelled group for authored aria-label context and no redundant role when unnamed', async () => {
  const withLabel = (await fixture(html`
    <lr-random-content aria-label="Homepage hero copy">
      <div>1</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await withLabel.updateComplete;
  expect(withLabel.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
    'Homepage hero copy',
  );
  expect(withLabel.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('group');

  const withoutLabel = (await fixture(html`
    <lr-random-content>
      <div>1</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await withoutLabel.updateComplete;
  expect(withoutLabel.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-label')).to.be.false;
  expect(withoutLabel.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('role')).to.be.false;
});

it('settles focusout through the ambient microtask queue in an ownerless document', async () => {
  const el = (await fixture(html`
    <lr-random-content>
      <button>First</button>
      <button>Second</button>
    </lr-random-content>
  `)) as LyraRandomContent;
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  el.remove();
  ownerless.body.append(ownerless.adoptNode(el));
  try {
    expect(el.ownerDocument.defaultView).to.equal(null);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    base.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    await Promise.resolve();
    expect(el.isConnected).to.equal(true);
  } finally {
    el.remove();
  }
});

it('restores every author-supplied hidden/aria-hidden state when it stops managing a child', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="author-hidden" hidden aria-hidden="true">Hidden by author</div>
      <div id="author-visible" aria-hidden="false">Visible by author</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const authorHidden = el.querySelector('#author-hidden') as HTMLElement;
  const authorVisible = el.querySelector('#author-visible') as HTMLElement;

  el.remove();
  expect(authorHidden.hidden).to.be.true;
  expect(authorHidden.getAttribute('aria-hidden')).to.equal('true');
  expect(authorVisible.hidden).to.be.false;
  expect(authorVisible.getAttribute('aria-hidden')).to.equal('false');
});

it('restores the author-supplied hidden="until-found" mode exactly', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="until-found" hidden="until-found">Findable hidden content</div>
      <div>Visible content</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const untilFound = el.querySelector('#until-found') as HTMLElement;

  el.remove();
  expect(untilFound.getAttribute('hidden')).to.equal('until-found');
});

it('observes late author hidden/aria-hidden changes and restores their latest values', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="late-author-state">First</div>
      <div>Second</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const item = el.querySelector('#late-author-state') as HTMLElement;

  item.setAttribute('hidden', 'until-found');
  item.setAttribute('aria-hidden', 'true');
  await new Promise((resolve) => setTimeout(resolve, 0));

  item.remove();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(item.getAttribute('hidden')).to.equal('until-found');
  expect(item.getAttribute('aria-hidden')).to.equal('true');
});

it('keeps a nested custom-element wrapper opaque while flattening only forwarding slot elements', async () => {
  const el = (await fixture(html`
    <lr-random-content items="1" mode="sequence">
      <random-content-nested-wrapper id="wrapper">
        <div id="nested">nested</div>
      </random-content-nested-wrapper>
      <div id="direct">direct</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  const wrapper = el.querySelector('#wrapper') as HTMLElement;
  const nested = el.querySelector('#nested') as HTMLElement;
  const direct = el.querySelector('#direct') as HTMLElement;

  expect(wrapper.hidden).to.be.false;
  expect(direct.hidden).to.be.true;
  // Flattening follows assigned <slot> elements, not arbitrary custom-element
  // shadow trees. The wrapper remains one opaque candidate and #nested is
  // never managed independently.
  expect(nested.hasAttribute('hidden')).to.be.false;
  expect(nested.hasAttribute('aria-hidden')).to.be.false;
});

it('ignores stray text nodes between slotted elements', async () => {
  const el = (await fixture(html`
    <lr-random-content items="5">
      <div id="t1">1</div>
      a stray run of text
      <div id="t2">2</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  expect(shownIds(el).sort()).to.deep.equal(['t1', 't2']);
});

it('does not overflow a narrow ancestor even with a long intrinsic-width slotted child', async () => {
  const container = (await fixture(html`<div style="inline-size: 200px; overflow: hidden;"></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  const long = document.createElement('div');
  long.style.whiteSpace = 'pre';
  long.textContent =
    'A very long unbroken line of testimonial copy that would otherwise force a wide intrinsic size onto its ancestor.';
  el.appendChild(long);
  container.append(el);
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  expect(getComputedStyle(base).minInlineSize).to.equal('0px');
});

for (const inlineSize of [319, 320]) {
  it(`owns a wrapping multi-item layout at ${inlineSize}px`, async () => {
    const container = (await fixture(html`
      <div style="inline-size: ${inlineSize}px; overflow: hidden;"></div>
    `)) as HTMLDivElement;
    const el = document.createElement('lr-random-content') as LyraRandomContent;
    el.items = 2;
    el.mode = 'sequence';
    el.innerHTML = `
      <div style="inline-size: 145px">First</div>
      <div style="inline-size: 145px">Second</div>
    `;
    container.append(el);
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const shown = [...el.children].filter((candidate) => !candidate.hasAttribute('hidden'));
    expect(getComputedStyle(base).display).to.equal('flex');
    expect(getComputedStyle(base).flexWrap).to.equal('wrap');
    expect(shown).to.have.length(2);
    expect(base.scrollWidth).to.be.at.most(container.clientWidth);
  });
}

it('honors the public multi-item gap and alignment hooks', async () => {
  const el = (await fixture(html`
    <lr-random-content items="2" style="--lr-random-content-item-gap: 13px; --lr-random-content-item-alignment: center">
      <div>First</div>
      <div>Second</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const style = getComputedStyle(base);
  expect(style.columnGap).to.equal('13px');
  expect(style.rowGap).to.equal('13px');
  expect(style.alignItems).to.equal('center');
});

it('renders non-autoplay content correctly with no locale registered', async () => {
  const el = (await fixture(html`
    <lr-random-content>
      <div id="only">Only child</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
  expect((el.children[0] as HTMLElement).hidden).to.be.false;
});

it('is accessible', async () => {
  const el = (await fixture(html`
    <lr-random-content aria-label="Rotating tips">
      <div>Tip one</div>
      <div>Tip two</div>
      <div>Tip three</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible while autoplaying', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay aria-label="Rotating tips">
      <div>Tip one</div>
      <div>Tip two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('keeps a rotated-out candidate hidden against an author display rule', async () => {
  const authorRule = document.createElement('style');
  authorRule.textContent = '.rc-candidate { display: block; }';
  document.head.append(authorRule);
  try {
    const el = (await fixture(html`<lr-random-content>
      <span class="rc-candidate">A</span>
      <span class="rc-candidate">B</span>
    </lr-random-content>`)) as LyraRandomContent;
    await el.updateComplete;
    const candidates = [...el.children] as HTMLElement[];
    const rotatedOut = candidates.filter((candidate) => candidate.hasAttribute('hidden'));
    expect(rotatedOut.length, 'exactly one candidate is rotated out').to.equal(1);
    // The component OWNS this `hidden`: it is rotation state, not an author declaration, so a
    // light-DOM rule of the author's own must not be able to re-show it. Without `!important` the
    // outer tree's rule wins the encapsulation-context ordering and the rotation goes visually
    // inert while only assistive technology follows it.
    expect(getComputedStyle(rotatedOut[0]!).display).to.equal('none');
    const shown = candidates.filter((candidate) => !candidate.hasAttribute('hidden'));
    expect(getComputedStyle(shown[0]!).display, 'the selected candidate still paints').to.not.equal(
      'none'
    );
  } finally {
    authorRule.remove();
  }
});

it('keeps the shown selection and stays silent when it is moved within the document', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div id="a">A</div>
      <div id="b">B</div>
      <div id="c">C</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  const before = shownIds(el);
  let changes = 0;
  el.addEventListener('lr-content-change', () => (changes += 1));
  const parent = el.parentNode!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(shownIds(el)).to.deep.equal(before);
  expect(changes).to.equal(0);
});

it('sizes its icon buttons from the host font, not the UA control font', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay with-next><div>One</div><div>Two</div></lr-random-content>
  `)) as LyraRandomContent;
  for (const part of ['pause-button', 'next-button']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
    expect(getComputedStyle(button).fontSize).to.equal(getComputedStyle(el).fontSize);
  }
});

it('applies the action hover and pressed colors to the rendered buttons', async () => {
  const el = await fixture<HTMLElement>(html`<lr-random-content autoplay with-next><span>A</span><span>B</span></lr-random-content>`);
  el.style.setProperty('--lr-transition-interactive', 'none');
  try {
    for (const [part, token] of [['pause-button', 'action'], ['next-button', 'action']] as const) {
      const prefix = `--lr-random-content-${token}`;
      el.style.setProperty(`${prefix}-hover-bg`, 'rgb(11, 22, 33)');
      el.style.setProperty(`${prefix}-active-bg`, 'rgb(44, 55, 66)');
      el.style.setProperty(`${prefix}-hover-color`, 'rgb(77, 88, 99)');
      el.style.setProperty(`${prefix}-active-color`, 'rgb(99, 88, 77)');
      const button = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await hoverUntilMatched(button, part);
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(11, 22, 33)' &&
        getComputedStyle(button).color === 'rgb(77, 88, 99)', part);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(44, 55, 66)' &&
        getComputedStyle(button).color === 'rgb(99, 88, 77)', part);
      await resetMouse();
    }
  } finally {
    await resetMouse();
  }
});

it('does not reselect while detached and selects once for a write made across reconnection', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><lr-random-content mode="sequence"><div>A</div><div>B</div><div>C</div></lr-random-content></div>`);
  const el = root.querySelector('lr-random-content') as LyraRandomContent;
  await el.updateComplete;
  let changes = 0;
  el.addEventListener('lr-content-change', () => changes++);
  el.remove();
  el.items = 2;
  await el.updateComplete;
  expect(changes, 'no selection is emitted while detached').to.equal(0);
  expect([...el.children].filter((child) => child.hasAttribute('hidden')).length, 'author state stays restored').to.equal(0);
  root.append(el);
  await el.updateComplete;
  expect(changes).to.equal(1);

  el.remove();
  el.items = 3;
  root.append(el);
  await el.updateComplete;
  expect(changes, 'one reconnect selection for one detached write').to.equal(2);
});

it('paints the action buttons from the shared icon-button tokens and mixes the pressed fill from the hover override', async () => {
  const el = await fixture<LyraRandomContent>(html`<lr-random-content with-next style="
    --lr-transition-interactive: none;
    --lr-icon-button-bg: rgb(1, 2, 3);
    --lr-icon-button-color: rgb(4, 5, 6);
    --lr-icon-button-border: 3px solid rgb(7, 8, 9);
    --lr-icon-button-radius: 5px;
    --lr-random-content-action-hover-bg: rgb(200, 0, 0);
  "><div>A</div><div>B</div></lr-random-content>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="next-button"]')!;
  const style = getComputedStyle(button);
  expect([style.backgroundColor, style.color, style.borderTopWidth, style.borderTopColor, style.borderTopLeftRadius])
    .to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', '3px', 'rgb(7, 8, 9)', '5px']);
  try {
    await hoverUntilMatched(button, 'next-button never registered :hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'), 'next-button never registered :active');
    const pressed = getComputedStyle(button).backgroundColor;
    el.style.removeProperty('--lr-random-content-action-hover-bg');
    await waitUntil(() => getComputedStyle(button).backgroundColor !== pressed, 'the pressed fill ignored the hover override');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('renders no template whitespace between its actions under white-space: pre', async () => {
  const el = await fixture<LyraRandomContent>(html`<lr-random-content autoplay with-next style="white-space: pre"><div>A</div><div>B</div></lr-random-content>`);
  expect(renderedTemplateWhitespace(el.shadowRoot!).length).to.equal(0);
  const next = el.shadowRoot!.querySelector<HTMLElement>('[part="next-button"]')!.getBoundingClientRect();
  const pause = el.shadowRoot!.querySelector<HTMLElement>('[part="pause-button"]')!.getBoundingClientRect();
  expect(Math.round(pause.top), 'both actions share one line').to.equal(Math.round(next.top));
  expect(pause.left - next.right, 'the actions keep a tokenized gap').to.be.above(0);
});

it('returns a frozen empty list without mutating candidates or emitting when randomize() is called while detached', async () => {
  const el = await fixture<LyraRandomContent>(html`
    <lr-random-content mode="sequence">
      <div id="a">A</div>
      <div id="b">B</div>
      <div id="c">C</div>
    </lr-random-content>
  `);
  await el.updateComplete;
  let changes = 0;
  el.addEventListener('lr-content-change', () => { changes += 1; });

  el.remove();
  const result = el.randomize();
  expect(result.length).to.equal(0);
  expect(Object.isFrozen(result)).to.equal(true);
  expect(changes).to.equal(0);
  expect([...el.children].some((child) => child.hasAttribute('hidden') || child.hasAttribute('aria-hidden'))).to.equal(false);

  const fresh = document.createElement('lr-random-content') as LyraRandomContent;
  const child = document.createElement('div');
  child.textContent = 'Detached';
  fresh.append(child);
  let freshChanges = 0;
  fresh.addEventListener('lr-content-change', () => { freshChanges += 1; });
  const freshResult = fresh.randomize();
  expect(freshResult.length).to.equal(0);
  expect(Object.isFrozen(freshResult)).to.equal(true);
  expect(freshChanges).to.equal(0);
  expect(child.hasAttribute('hidden') || child.hasAttribute('aria-hidden')).to.equal(false);
});

it('reports and announces a wrapping sequence in the order it is shown', async () => {
  const el = await fixture<LyraRandomContent>(html`
    <lr-random-content mode="sequence" items="2"><div id="w0">A</div><div id="w1">B</div><div id="w2">C</div></lr-random-content>
  `);
  const changes: string[][] = [];
  el.addEventListener('lr-content-change', (event) => changes.push(event.detail.items.map((item) => item.id)));
  const returned = el.randomize().map((item) => item.id);
  expect(returned).to.deep.equal(['w0', 'w2']);
  expect(changes).to.deep.equal([returned]);
  expect(shownIds(el)).to.deep.equal(returned);
  expect(el.randomize().map((item) => item.id), 'the sequence goes on after the last pick').to.deep.equal(['w1', 'w2']);
});
