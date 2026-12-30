import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-masonry.js';
import type { LyraMasonry, LyraMasonryLayoutDetail } from './masonry.class.js';

function createCard(height: number, text: string): HTMLDivElement {
  const card = document.createElement('div');
  card.style.height = `${height}px`;
  card.textContent = text;
  return card;
}

function rectsOverlap(a: DOMRect, b: DOMRect): boolean {
  const eps = 0.5;
  return (
    a.left + eps < b.right &&
    a.right - eps > b.left &&
    a.top + eps < b.bottom &&
    a.bottom - eps > b.top
  );
}

describe('<lr-masonry>', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await setForcedColors('none');
  });

  it('lays out variable-height slotted cards shortest-column-first and passes axe', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry columns="3" gap="10px" label="Featured cards" style="inline-size: 620px;">
        <div style="height: 220px;">Card 1</div>
        <div style="height: 80px;">Card 2</div>
        <div style="height: 140px;">Card 3</div>
        <div style="height: 60px;">Card 4</div>
        <div style="height: 90px;">Card 5</div>
      </lr-masonry>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'masonry did not enter ready state');

    expect(el.columns).to.equal(3);
    expect(el.packing).to.equal('balanced');
    expect(el.minColumnWidth).to.equal(240);
    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Featured cards');

    const baseRect = base.getBoundingClientRect();
    const cards = Array.from(el.children) as HTMLElement[];
    const rects = cards.map((card) => card.getBoundingClientRect());

    // Column width = (620 - 20) / 3 = 200px
    for (const rect of rects) {
      expect(rect.width).to.be.closeTo(200, 1);
    }

    // Cards 0, 1, 2 fill columns 0, 1, 2 at top = 0
    expect(rects[0]!.left - baseRect.left).to.be.closeTo(0, 1);
    expect(rects[1]!.left - baseRect.left).to.be.closeTo(210, 1);
    expect(rects[2]!.left - baseRect.left).to.be.closeTo(420, 1);
    expect(rects[0]!.top - baseRect.top).to.be.closeTo(0, 1);
    expect(rects[1]!.top - baseRect.top).to.be.closeTo(0, 1);
    expect(rects[2]!.top - baseRect.top).to.be.closeTo(0, 1);

    // Card 3 (60px) lands in shortest column (col 1, height 80 -> y = 90)
    expect(rects[3]!.left - baseRect.left).to.be.closeTo(210, 1);
    expect(rects[3]!.top - baseRect.top).to.be.closeTo(90, 1);

    // Card 4 (90px) lands in next shortest column (col 2, height 140 -> y = 150)
    expect(rects[4]!.left - baseRect.left).to.be.closeTo(420, 1);
    expect(rects[4]!.top - baseRect.top).to.be.closeTo(150, 1);

    // Total height = max(220, 150, 240) = 240px
    expect(baseRect.height).to.be.closeTo(240, 1);

    // Zero overlap across all pairs
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        expect(rectsOverlap(rects[i]!, rects[j]!), `cards ${i} and ${j} overlap`).to.be.false;
      }
    }

    await expect(el).to.be.accessible();
  });

  it('supports sequential packing and repairs invalid packing and columns attributes', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry columns="3" gap="10px" packing="sequential" style="inline-size: 620px;">
        <div style="height: 220px;">Card 1</div>
        <div style="height: 80px;">Card 2</div>
        <div style="height: 140px;">Card 3</div>
        <div style="height: 60px;">Card 4</div>
      </lr-masonry>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'masonry did not lay out');

    const baseRect = base.getBoundingClientRect();
    const card3Rect = (el.children[3] as HTMLElement).getBoundingClientRect();
    // Sequential puts index 3 into column 0 (under 220px + 10px gap = 230px)
    expect(card3Rect.left - baseRect.left).to.be.closeTo(0, 1);
    expect(card3Rect.top - baseRect.top).to.be.closeTo(230, 1);
    expect(baseRect.height).to.be.closeTo(290, 1);

    // Repeat identical property writes are no-ops
    el.packing = 'sequential';
    el.columns = 3;
    expect(el.packing).to.equal('sequential');
    expect(el.columns).to.equal(3);

    // Invalid packing falls back to balanced and repairs reflected attribute
    el.setAttribute('packing', 'diagonal');
    await el.updateComplete;
    expect(el.packing).to.equal('balanced');
    expect(el.getAttribute('packing')).to.equal('balanced');

    // Out-of-range columns clamp and repair reflected attribute
    el.columns = 99;
    await el.updateComplete;
    expect(el.columns).to.equal(12);
    expect(el.getAttribute('columns')).to.equal('12');

    el.setAttribute('columns', 'invalid');
    await el.updateComplete;
    expect(el.columns).to.equal('auto');
    expect(el.getAttribute('columns')).to.equal('auto');

    el.removeAttribute('columns');
    await el.updateComplete;
    expect(el.columns).to.equal('auto');
  });

  it('derives auto columns from container width, min-column-width blankNumberConverter, and --lr-masonry-min-column-width', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry min-column-width="" gap="12px" style="inline-size: 744px;">
        <div style="height: 100px;">A</div>
        <div style="height: 100px;">B</div>
        <div style="height: 100px;">C</div>
      </lr-masonry>
    `);

    // Blank min-column-width restores default 240px -> 3 columns in 744px with 12px gap
    expect(el.minColumnWidth).to.equal(240);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'initial auto layout did not run');

    const firstLayout = el.children[2]!.getBoundingClientRect().left - base.getBoundingClientRect().left;
    expect(firstLayout).to.be.closeTo(504, 2);

    // Author CSS --lr-masonry-min-column-width overrides minColumnWidth (including rem units)
    const eventPromise = oneEvent(el, 'lr-layout');
    el.style.setProperty('--lr-masonry-min-column-width', '22rem');
    el.relayout();
    const event = (await eventPromise) as CustomEvent<LyraMasonryLayoutDetail>;
    // 22rem = 352px at 16px root -> 2 columns fit in 744px (352*2 + 12 = 716 <= 744)
    expect(event.detail.columns).to.equal(2);
    expect(event.detail.itemCount).to.equal(3);

    // Invalid CSS --lr-masonry-min-column-width falls back cleanly to property minColumnWidth
    el.style.setProperty('--lr-masonry-min-column-width', 'not-a-length');
    el.minColumnWidth = 180;
    await el.updateComplete;
    el.relayout();
    // 4 columns of 180px + 3*12 = 756 > 744 -> 3 columns
    expect(el.children[0]!.getBoundingClientRect().width).to.be.closeTo((744 - 24) / 3, 2);
  });

  it('honors gap property, attribute removal, invalid gap fallback, and independent column/row gap tokens', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry
        columns="2"
        gap="20px"
        style="inline-size: 420px; --lr-masonry-transition-duration: 0s;"
      >
        <div style="height: 80px;">A</div>
        <div style="height: 80px;">B</div>
        <div style="height: 80px;">C</div>
      </lr-masonry>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'layout ready');
    expect(el.children[0]!.getBoundingClientRect().width).to.be.closeTo(200, 1);
    expect(el.children[2]!.getBoundingClientRect().top - base.getBoundingClientRect().top).to.be.closeTo(100, 1);

    // Independent axis tokens override gap property
    el.style.setProperty('--lr-masonry-column-gap', '40px');
    el.style.setProperty('--lr-masonry-row-gap', '6px');
    el.relayout();
    expect(el.children[0]!.getBoundingClientRect().width).to.be.closeTo(190, 1);
    expect(el.children[2]!.getBoundingClientRect().top - base.getBoundingClientRect().top).to.be.closeTo(86, 1);

    // Clearing axis overrides and setting invalid/blank gap falls back to --lr-space-m
    el.style.removeProperty('--lr-masonry-column-gap');
    el.style.removeProperty('--lr-masonry-row-gap');
    el.gap = 'not-a-gap';
    await el.updateComplete;
    el.relayout();
    const expectedFallbackGap = Number.parseFloat(getComputedStyle(el).getPropertyValue('--lr-space-m')) * 16 || 12;
    expect(el.children[2]!.getBoundingClientRect().top - base.getBoundingClientRect().top).to.be.closeTo(
      80 + expectedFallbackGap,
      2,
    );

    // Removing gap attribute restores default token expression
    el.removeAttribute('gap');
    await el.updateComplete;
    expect(el.gap).to.equal('var(--lr-space-m)');

    // Blank gap string falls back cleanly to CSS default
    el.gap = '';
    await el.updateComplete;
    el.relayout();
    expect(el.children[0]!.getBoundingClientRect().width).to.be.closeTo((420 - expectedFallbackGap) / 2, 2);
  });

  it('reflows on container resize, child height growth, and emits lr-layout only when dimensions change', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry min-column-width="200" gap="10px" style="inline-size: 620px;">
        <div style="height: 100px;">One</div>
        <div style="height: 100px;">Two</div>
        <div style="height: 100px;">Three</div>
        <div style="height: 100px;">Four</div>
      </lr-masonry>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'initial layout');

    const events: LyraMasonryLayoutDetail[] = [];
    el.addEventListener('lr-layout', (event) => {
      events.push(event.detail);
    });

    // Calling relayout() with no geometry change does not fire duplicate lr-layout
    el.relayout();
    expect(events.length).to.equal(0);

    // Narrow container from 620px (3 cols) to 410px (2 cols)
    el.style.inlineSize = '410px';
    await waitUntil(() => events.some((detail) => detail.columns === 2), 'resize did not reflow to 2 columns');
    expect(events.at(-1)!.columns).to.equal(2);
    expect(events.at(-1)!.itemCount).to.equal(4);
    expect(events.at(-1)!.height).to.equal(210);

    // Grow a slotted child's height dynamically — child ResizeObserver triggers reflow
    const beforeCount = events.length;
    (el.children[0] as HTMLElement).style.height = '260px';
    await waitUntil(() => events.length > beforeCount, 'child resize did not trigger reflow');
    expect(events.at(-1)!.height).to.be.at.least(260);
  });

  it('cleans up managed inline styles on unslot, hidden toggle, and disconnect while preserving author styles', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry columns="2" gap="10px" style="inline-size: 410px;">
        <div id="plain">Plain card</div>
        <div id="styled" style="position: relative; height: 120px; background-color: rgb(10, 20, 30);">Styled card</div>
        <div id="toggleable" style="height: 90px;">Toggleable</div>
        <div id="hidden-start" hidden style="height: 80px;">Initially hidden</div>
      </lr-masonry>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'initial layout');

    const plain = el.querySelector<HTMLElement>('#plain')!;
    const styled = el.querySelector<HTMLElement>('#styled')!;
    const toggleable = el.querySelector<HTMLElement>('#toggleable')!;
    const hiddenStart = el.querySelector<HTMLElement>('#hidden-start')!;

    expect(plain.style.position).to.equal('absolute');
    expect(styled.style.position).to.equal('absolute');
    expect(hiddenStart.style.position).to.equal('');

    // Hiding a visible card excludes it and restores its managed styles
    toggleable.hidden = true;
    await waitUntil(() => toggleable.style.position === '', 'hidden item styles were not restored');
    expect(toggleable.style.transform).to.equal('');

    // Showing an initially hidden card brings it into layout via ResizeObserver
    hiddenStart.hidden = false;
    await waitUntil(() => hiddenStart.style.position === 'absolute', 'unhidden item did not enter layout');

    // Removing a plain card strips all managed styles and leaves no empty style attribute
    plain.remove();
    await waitUntil(() => plain.style.position === '', 'removed item styles were not restored');
    expect(plain.getAttribute('style')).to.equal(null);

    // Appending a new card adds it cleanly
    const appended = createCard(110, 'Appended');
    el.append(appended);
    await waitUntil(() => appended.style.position === 'absolute', 'appended item was not laid out');

    // Disconnecting restores author inline styles on remaining children
    const parent = el.parentElement!;
    el.remove();
    expect(styled.style.position).to.equal('relative');
    expect(styled.style.height).to.equal('120px');
    expect(styled.style.backgroundColor).to.equal('rgb(10, 20, 30)');
    expect(styled.style.transform).to.equal('');
    expect(base.hasAttribute('data-ready')).to.be.false;

    // Reconnecting resumes layout cleanly
    parent.append(el);
    await waitUntil(() => base.hasAttribute('data-ready') && styled.style.position === 'absolute', 'reconnect did not resume');
  });

  it('handles empty state, display:none items, and zero-width containers gracefully', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry columns="2" gap="10px" style="inline-size: 410px;"></lr-masonry>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await twoFrames();
    expect(base.hasAttribute('data-ready')).to.be.false;

    // Adding only display:none items keeps empty state cleanly
    const noneCard = createCard(100, 'Hidden by CSS');
    noneCard.style.display = 'none';
    el.append(noneCard);
    await twoFrames();
    expect(base.hasAttribute('data-ready')).to.be.false;

    // Zero-width host defers layout until given inline size
    const zeroHost = await fixture<LyraMasonry>(html`
      <lr-masonry columns="2" gap="10px" style="inline-size: 0px;">
        <div style="height: 80px;">Deferred</div>
      </lr-masonry>
    `);
    const zeroBase = zeroHost.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await twoFrames();
    expect(zeroBase.hasAttribute('data-ready')).to.be.false;

    zeroHost.style.inlineSize = '410px';
    await waitUntil(() => zeroBase.hasAttribute('data-ready'), 'zero-width masonry did not recover on resize');
    expect(zeroHost.children[0]!.getBoundingClientRect().width).to.be.closeTo(200, 1);

    // Calling relayout() on a detached element is a safe no-op
    const detached = document.createElement('lr-masonry') as LyraMasonry;
    detached.relayout();
    expect(detached.isConnected).to.be.false;
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`places cards by the ${dir} container even when a card has its own direction`, async () => {
      const el = await fixture<LyraMasonry>(html`
        <lr-masonry dir=${dir} columns="2" gap="10px" style="inline-size: 310px;">
          <div dir=${dir === 'ltr' ? 'rtl' : 'ltr'}>First</div>
          <div>Second</div>
        </lr-masonry>
      `);
      el.relayout();
      const left = el.getBoundingClientRect().left;
      const offsets = [...el.children].map(card => Math.round(card.getBoundingClientRect().left - left));
      expect(offsets).to.deep.equal(dir === 'ltr' ? [0, 160] : [160, 0]);
    });
  }

  it('mirrors column order under RTL and reflows automatically when ancestor dir changes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 620px;">
        <lr-masonry columns="3" gap="10px">
          <div style="height: 180px;">First</div>
          <div style="height: 90px;">Second</div>
          <div style="height: 120px;">Third</div>
        </lr-masonry>
      </div>
    `);

    const el = wrapper.querySelector<LyraMasonry>('lr-masonry')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'RTL layout did not run');

    const rtlBaseRect = base.getBoundingClientRect();
    const cards = Array.from(el.children) as HTMLElement[];
    // In RTL, item 0 is at the right edge (inline-start), item 2 is at the left edge
    expect(cards[0]!.getBoundingClientRect().right).to.be.closeTo(rtlBaseRect.right, 1.5);
    expect(cards[0]!.getBoundingClientRect().left).to.be.greaterThan(cards[1]!.getBoundingClientRect().left);
    expect(cards[1]!.getBoundingClientRect().left).to.be.greaterThan(cards[2]!.getBoundingClientRect().left);
    expect(cards[2]!.getBoundingClientRect().left).to.be.closeTo(rtlBaseRect.left, 1.5);

    // Flipping ancestor dir to LTR mirrors automatically and settles at exact edges
    wrapper.setAttribute('dir', 'ltr');
    await waitUntil(() => {
      const ltrBaseRect = base.getBoundingClientRect();
      return (
        Math.abs(cards[0]!.getBoundingClientRect().left - ltrBaseRect.left) <= 1.5 &&
        Math.abs(cards[2]!.getBoundingClientRect().right - ltrBaseRect.right) <= 1.5
      );
    }, 'dynamic dir flip did not mirror masonry back to LTR');
    const ltrBaseRect = base.getBoundingClientRect();
    expect(cards[0]!.getBoundingClientRect().left).to.be.closeTo(ltrBaseRect.left, 1.5);
    expect(cards[2]!.getBoundingClientRect().right).to.be.closeTo(ltrBaseRect.right, 1.5);
  });

  it('collapses to a single column at 320px, wraps long content, and keeps intrinsic size in shrink-to-fit', async () => {
    const narrow = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px;">
        <lr-masonry gap="12px">
          <div>SupercalifragilisticexpialidociousUnbrokenMasonryHeadingTokenThatMustWrapCleanly</div>
          <div style="height: 80px;">Second card</div>
        </lr-masonry>
      </div>
    `);
    const el = narrow.querySelector<LyraMasonry>('lr-masonry')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'narrow layout did not run');

    const baseRect = base.getBoundingClientRect();
    const firstRect = el.children[0]!.getBoundingClientRect();
    const secondRect = el.children[1]!.getBoundingClientRect();
    expect(baseRect.width).to.be.closeTo(320, 1);
    expect(firstRect.width).to.be.closeTo(320, 1);
    expect(secondRect.left).to.be.closeTo(firstRect.left, 1);
    expect(secondRect.top).to.be.at.least(firstRect.bottom + 11);

    // Shrink-to-fit grid parent does not collapse container-type: inline-size host to 0px
    const shrinkParent = await fixture<HTMLDivElement>(html`
      <div style="display: grid; place-items: center;">
        <lr-masonry>
          <div style="height: 60px;">Intrinsic item</div>
        </lr-masonry>
      </div>
    `);
    const shrinkHost = shrinkParent.querySelector<LyraMasonry>('lr-masonry')!;
    await twoFrames();
    expect(shrinkHost.getBoundingClientRect().width).to.be.greaterThan(200);

    // Enlarged root font size resolves rem-based --lr-masonry-min-column-width live
    const prevFontSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = '24px';
    try {
      const remEl = await fixture<LyraMasonry>(html`
        <lr-masonry style="inline-size: 600px; --lr-masonry-min-column-width: 15rem;">
          <div style="height: 80px;">First</div>
          <div style="height: 80px;">Second</div>
        </lr-masonry>
      `);
      const remBase = remEl.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      await waitUntil(() => remBase.hasAttribute('data-ready'), 'enlarged-root layout did not run');
      // 15rem at 24px root = 360px -> only 1 column fits in 600px
      expect(remEl.children[0]!.getBoundingClientRect().width).to.be.closeTo(600, 1);
      expect(remEl.children[1]!.getBoundingClientRect().top).to.be.greaterThan(
        remEl.children[0]!.getBoundingClientRect().bottom,
      );
    } finally {
      document.documentElement.style.fontSize = prevFontSize;
    }
  });

  it('respects prefers-reduced-motion, data-lr-motion="reduce", --lr-masonry-transition-duration, and avoids initial fly-in', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry
        columns="2"
        gap="10px"
        style="inline-size: 410px; --lr-masonry-transition-duration: 240ms;"
      >
        <div style="height: 80px;">Card 1</div>
        <div style="height: 120px;">Card 2</div>
      </lr-masonry>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const card = el.children[0] as HTMLElement;

    // Run initial layout synchronously — data-animated must NOT be present on the initial layout commit
    el.relayout();
    expect(base.hasAttribute('data-ready')).to.be.true;
    expect(base.hasAttribute('data-animated')).to.be.false;

    // On the post-paint frame under no-preference motion, reflow transitions arm with the custom token
    await waitUntil(() => base.hasAttribute('data-animated'), 'reflow transition did not arm');
    expect(getComputedStyle(card).transitionProperty).to.include('transform');
    expect(getComputedStyle(card).transitionDuration).to.equal('0.24s');

    // Switching OS preference to reduce immediately suppresses the CSS transition
    await setReducedMotion('reduce');
    expect(getComputedStyle(card).transitionDuration).to.equal('0s');
    el.relayout();
    expect(base.hasAttribute('data-animated')).to.be.false;

    // Returning to no-preference and relayout re-arms data-animated
    await setReducedMotion('no-preference');
    el.relayout();
    expect(base.hasAttribute('data-animated')).to.be.true;

    // Ancestor data-lr-motion="reduce" also suppresses reflow transitions
    el.setAttribute('data-lr-motion', 'reduce');
    el.relayout();
    expect(base.hasAttribute('data-animated')).to.be.false;
  });

  it('preserves slotted content visibility and geometry under forced colors', async () => {
    if (!(await enterForcedColors())) return;
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry columns="2" gap="12px" style="inline-size: 412px;">
        <div style="height: 90px; border: 1px solid currentColor;">Forced A</div>
        <div style="height: 110px; border: 1px solid currentColor;">Forced B</div>
      </lr-masonry>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'forced colors layout did not run');
    expect(rectsOverlap(el.children[0]!.getBoundingClientRect(), el.children[1]!.getBoundingClientRect())).to.be.false;
  });

  it('exposes optional landmark semantics, host aria-label precedence, aria-describedby projection, and clean template whitespace', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="masonry-desc">Sorted by shortest column</span>
        <lr-masonry aria-describedby="masonry-desc" style="inline-size: 420px; white-space: pre;">
          <div style="height: 60px;">Item 1</div>
          <div style="height: 80px;">Item 2</div>
        </lr-masonry>
      </div>
    `);
    const el = wrapper.querySelector<LyraMasonry>('lr-masonry')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'layout ready');

    // Unnamed default omits region landmark role
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;
    expect(renderedTemplateWhitespace(el.shadowRoot!).length).to.equal(0);

    // Setting label enables region landmark
    el.label = 'Gallery';
    await el.updateComplete;
    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Gallery');

    // Host aria-label wins over label
    el.setAttribute('aria-label', 'Pinned photos');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Pinned photos');

    // Explicitly empty host aria-label opts out of landmark naming
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;

    // Removing host aria-label restores label fallback
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Gallery');
    await expect(el).to.be.accessible();
  });

  it('renders a non-overlapping CSS Grid fallback before measurement (SSR / DSD progressive enhancement)', async () => {
    const host = document.createElement('div');
    host.style.inlineSize = '620px';
    document.body.append(host);
    try {
      // Simulate pre-ready shadow DOM before client measurement commits [data-ready]
      const el = document.createElement('lr-masonry') as LyraMasonry;
      el.columns = 3;
      el.gap = '10px';
      el.append(createCard(120, 'SSR 1'), createCard(90, 'SSR 2'), createCard(140, 'SSR 3'));
      host.append(el);
      await el.updateComplete;

      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      // Before layoutFrame runs, [part="base"] uses CSS Grid fallback with zero overlap
      expect(base.hasAttribute('data-ready')).to.be.false;
      expect(getComputedStyle(base).display).to.equal('grid');
      const r0 = el.children[0]!.getBoundingClientRect();
      const r1 = el.children[1]!.getBoundingClientRect();
      const r2 = el.children[2]!.getBoundingClientRect();
      expect(rectsOverlap(r0, r1)).to.be.false;
      expect(rectsOverlap(r1, r2)).to.be.false;
      expect(r0.width).to.be.closeTo(200, 2);
      expect(r1.left).to.be.greaterThan(r0.right);
    } finally {
      host.remove();
    }
  });

  it('handles document adoption cleanly across iframe boundaries', async () => {
    const iframe = document.createElement('iframe');
    iframe.style.inlineSize = '500px';
    iframe.style.blockSize = '400px';
    document.body.append(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      const el = await fixture<LyraMasonry>(html`
        <lr-masonry columns="2" gap="10px" style="inline-size: 410px;">
          <div style="height: 80px;">One</div>
          <div style="height: 100px;">Two</div>
        </lr-masonry>
      `);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      await waitUntil(() => base.hasAttribute('data-ready'), 'initial layout');

      iframeDoc.body.append(el);
      await waitUntil(
        () => el.ownerDocument === iframeDoc && base.hasAttribute('data-ready'),
        'adopted masonry did not resume layout in iframe document',
      );
      expect(el.children[0]!.getBoundingClientRect().width).to.be.closeTo(200, 2);
    } finally {
      iframe.remove();
    }
  });

  it('coalesces same-turn mutations and tolerates legacy or malformed ResizeObserver entries', async () => {
    const OriginalResizeObserver = window.ResizeObserver;
    const callbacks: ResizeObserverCallback[] = [];
    class StubResizeObserver {
      private readonly cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
        callbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      trigger(entries: ResizeObserverEntry[]): void {
        this.cb(entries, this as unknown as ResizeObserver);
      }
    }
    window.ResizeObserver = StubResizeObserver as unknown as typeof ResizeObserver;
    try {
      const el = await fixture<LyraMasonry>(html`
        <lr-masonry columns="2" gap="10px" style="inline-size: 410px;">
          <div style="height: 80px;">A</div>
          <div style="height: 120px;">B</div>
        </lr-masonry>
      `);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      await waitUntil(() => base.hasAttribute('data-ready'), 'stubbed layout ready');

      // Exercise malformed container & item ResizeObserver entries (legacy contentRect fallback,
      // non-HTML target, NaN size, and throwing getter) without throwing or corrupting layout.
      const card = el.children[0] as HTMLElement;
      const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const throwingEntry = {
        target: card,
        get borderBoxSize(): readonly ResizeObserverSize[] {
          throw new Error('hostile entry');
        },
      } as unknown as ResizeObserverEntry;
      const legacyEntry = {
        target: card,
        borderBoxSize: undefined,
        contentRect: { height: 150, width: 200 },
      } as unknown as ResizeObserverEntry;
      const badContainerEntry = {
        target: base,
        contentBoxSize: [{ inlineSize: Number.NaN, blockSize: 0 }],
        contentRect: { width: Number.NaN, height: 0 },
      } as unknown as ResizeObserverEntry;

      for (const cb of callbacks) {
        cb([badContainerEntry], {} as ResizeObserver);
        cb(
          [
            { target: svgEl } as unknown as ResizeObserverEntry,
            throwingEntry,
            legacyEntry,
          ],
          {} as ResizeObserver,
        );
      }
      // Exercise non-string gap property fallback as well
      el.gap = null as unknown as string;
      await el.updateComplete;
      await twoFrames();
      expect(base.hasAttribute('data-ready')).to.be.true;
    } finally {
      window.ResizeObserver = OriginalResizeObserver;
    }
  });

  it('sanitizes gap at the styleMap sink and honors ancestor and host reduced-motion rules', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="--_lr-motion-duration: 0.001ms;">
        <lr-masonry
          columns="2"
          gap="10px; background: red"
          style="inline-size: 420px; --lr-masonry-transition-duration: 240ms;"
        >
          <div style="height: 80px;">Card A</div>
          <div style="height: 100px;">Card B</div>
        </lr-masonry>
      </div>
    `);
    const el = wrap.querySelector<LyraMasonry>('lr-masonry')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'masonry did not lay out');
    await twoFrames();

    for (const payload of [
      '10px; background: red',
      'var(--x, url(https://evil.example/a.png))',
      '10px !important',
      'calc(10px',
      'not-a-length',
    ]) {
      el.gap = payload;
      await el.updateComplete;
      expect(base.style.getPropertyValue('--_lr-masonry-gap'), payload).to.equal('');
    }

    el.gap = '12px';
    await el.updateComplete;
    expect(base.style.getPropertyValue('--_lr-masonry-gap')).to.equal('12px');

    const card = el.children[0] as HTMLElement;
    expect(Number.parseFloat(getComputedStyle(card).transitionDuration)).to.be.at.most(0.002);

    el.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    expect(getComputedStyle(card).transitionProperty).to.equal('none');
  });

  it('tracks item ownership across reparenting between instances without clobbering styles', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-masonry id="a" columns="2" gap="10px" style="inline-size: 410px;">
          <div id="shared" style="height: 80px;">Shared</div>
          <div style="height: 100px;">Stay</div>
        </lr-masonry>
        <lr-masonry id="b" columns="2" gap="10px" style="inline-size: 410px;">
          <div style="height: 90px;">Other</div>
        </lr-masonry>
      </div>
    `);
    const masonryA = wrap.querySelector<LyraMasonry>('#a')!;
    const masonryB = wrap.querySelector<LyraMasonry>('#b')!;
    const shared = wrap.querySelector<HTMLElement>('#shared')!;
    const baseA = masonryA.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const baseB = masonryB.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => baseA.hasAttribute('data-ready') && baseB.hasAttribute('data-ready'));

    // Move shared from A to B and lay out B BEFORE A cleans up, then move straight back to A so A reclaims it.
    masonryB.append(shared);
    masonryB.relayout();
    expect(shared.style.position).to.equal('absolute');
    const bTransform = shared.style.transform;
    expect(bTransform).to.not.equal('');

    masonryA.append(shared);
    masonryA.relayout();
    expect(shared.style.position).to.equal('absolute');
    masonryB.relayout();
    expect(shared.style.position).to.equal('absolute');

    // Move shared from A to B again: A's delayed relayout and disconnect must NOT strip B's styles.
    masonryB.append(shared);
    masonryB.relayout();
    const bTransform2 = shared.style.transform;
    masonryA.relayout();
    expect(shared.style.position).to.equal('absolute');
    expect(shared.style.transform).to.equal(bTransform2);
    masonryA.remove();
    expect(shared.style.position).to.equal('absolute');
    expect(shared.style.transform).to.equal(bTransform2);

    // Removing shared from B restores its true pre-masonry baseline styles.
    wrap.append(shared);
    masonryB.relayout();
    expect(shared.style.position).to.equal('');
    expect(shared.style.transform).to.equal('');
    expect(shared.style.height).to.equal('80px');
  });

  it('positions an item again when its interim owner released it before the return layout', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-masonry id="a" columns="2" gap="10px" style="inline-size: 500px;"><div id="shared" style="height: 80px;">Shared</div></lr-masonry>
        <lr-masonry id="b" columns="2" gap="10px" style="inline-size: 300px;"></lr-masonry>
      </div>
    `);
    const a = wrap.querySelector<LyraMasonry>('#a')!;
    const b = wrap.querySelector<LyraMasonry>('#b')!;
    const shared = wrap.querySelector<HTMLElement>('#shared')!;
    a.relayout();
    b.relayout();
    const { width, transform } = shared.style;
    const inlineSize = shared.style.getPropertyValue('inline-size');
    expect(transform).to.not.equal('');

    b.append(shared);
    b.relayout();
    a.append(shared);
    b.relayout();
    a.relayout();
    expect(shared.style.position).to.equal('absolute');
    expect(shared.style.transform).to.equal(transform);
    expect(shared.style.width).to.equal(width);
    expect(shared.style.getPropertyValue('inline-size')).to.equal(inlineSize);
    expect(shared.offsetWidth).to.equal(245);

    wrap.append(shared);
    a.relayout();
    expect(shared.getAttribute('style')?.replace(/\s/g, '')).to.equal('height:80px;');
  });

  it('caches calc() token lengths across repeated layouts without injecting extra shadow DOM probes', async () => {
    const el = await fixture<LyraMasonry>(html`
      <lr-masonry
        gap="10px"
        style="inline-size: 620px; --lr-masonry-min-column-width: calc(10rem + 20px);"
      >
        <div style="height: 80px;">One</div>
        <div style="height: 120px;">Two</div>
        <div style="height: 90px;">Three</div>
      </lr-masonry>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'), 'initial calc() layout');

    let probesAdded = 0;
    const origAppend = el.shadowRoot!.append.bind(el.shadowRoot!);
    el.shadowRoot!.append = (...nodes: (Node | string)[]) => {
      probesAdded += nodes.length;
      origAppend(...nodes);
    };
    try {
      el.relayout();
      el.relayout();
      expect(probesAdded).to.equal(0);

      // Font-size change invalidates the cache and re-resolves accurately.
      el.style.fontSize = '20px';
      el.relayout();
      expect(probesAdded).to.equal(1);

      // Viewport-unit math expressions bypass the static cache and re-resolve live.
      el.style.setProperty('--lr-masonry-min-column-width', 'calc(10vw + 100px)');
      el.relayout();
      expect(probesAdded).to.equal(2);

      // Normal gap falls back to --lr-space-m through the cached token resolver.
      el.style.setProperty('--lr-masonry-gap', 'normal');
      el.relayout();
      expect(base.hasAttribute('data-ready')).to.equal(true);
    } finally {
      el.shadowRoot!.append = origAppend;
    }
  });

  it('does not collapse shrink-to-fit hosts to 20rem via unqueried container-type: inline-size', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="display: flex; inline-size: 720px;">
        <lr-masonry columns="2" gap="10px" style="inline-size: fit-content;">
          <div style="inline-size: 260px; block-size: 60px;">Wide card 1</div>
          <div style="inline-size: 260px; block-size: 60px;">Wide card 2</div>
        </lr-masonry>
      </div>
    `);
    const el = wrap.querySelector<LyraMasonry>('lr-masonry')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-ready'));

    expect(getComputedStyle(el).containerType).to.equal('normal');
    expect(el.getBoundingClientRect().width).to.be.greaterThan(400);
  });

  it('shrinks with the page inside a flex item and a grid track', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 1200px">
        <div style="display: flex"><div style="flex: 1"><lr-masonry gap="10px">${[1, 2, 3, 4].map(() => html`<div style="block-size: 40px">Card</div>`)}</lr-masonry></div></div>
        <div style="display: grid; grid-template-columns: 1fr"><div><lr-masonry gap="10px">${[1, 2, 3, 4].map(() => html`<div style="block-size: 40px">Card</div>`)}</lr-masonry></div></div>
      </div>
    `);
    const all = [...wrap.querySelectorAll<LyraMasonry>('lr-masonry')];
    const ready = (el: LyraMasonry): boolean => el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-ready');
    await waitUntil(() => all.every(ready));
    const columns = (el: LyraMasonry): number => new Set([...el.children].map((card) => Math.round(card.getBoundingClientRect().left))).size;
    expect(all.map(columns)).to.deep.equal([4, 4]);
    for (const width of [600, 200]) {
      wrap.style.inlineSize = `${width}px`;
      await waitUntil(() => all.every((el) => el.getBoundingClientRect().width <= width), `${width}px wide`);
      await waitUntil(() => all.every((el) => columns(el) === (width === 600 ? 2 : 1)), `columns at ${width}px`);
    }
  });

  it('follows a minimum column width in container units', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="container-type: inline-size; inline-size: 900px">
        <lr-masonry gap="0px" style="--lr-masonry-min-column-width: calc(40cqi - 100px)">${[1, 2, 3, 4].map(() => html`<div style="block-size: 40px">Card</div>`)}</lr-masonry>
      </div>
    `);
    const el = wrap.querySelector<LyraMasonry>('lr-masonry')!;
    const columns = (): number => (el as unknown as { lastLayoutDetail?: LyraMasonryLayoutDetail }).lastLayoutDetail?.columns ?? 0;
    // 900 / 260 and 500 / 100; the first measurement kept would give 500 / 260.
    await waitUntil(() => columns() === 3, 'three columns');
    wrap.style.inlineSize = '500px';
    await waitUntil(() => columns() === 5, 'five columns');
  });

  it('drops only the oldest token length when its cache is full', async () => {
    const el = await fixture<LyraMasonry>(html`<lr-masonry gap="10px"><div style="block-size: 40px">Card</div></lr-masonry>`);
    const measure = async (value: number): Promise<number> => {
      let probes = 0;
      const root = el.shadowRoot!;
      const append = root.append.bind(root);
      root.append = (...nodes: (Node | string)[]) => { probes += 1; append(...nodes); };
      try {
        el.style.setProperty('--lr-masonry-min-column-width', `calc(10rem + ${value}px)`);
        el.relayout();
      } finally {
        root.append = append;
      }
      return probes;
    };
    for (let value = 0; value < 14; value += 1) await measure(value);
    expect(await measure(0), 'used again').to.equal(0);
    for (let value = 14; value < 22; value += 1) await measure(value);
    expect(await measure(0), 'a recently used length survives a full cache').to.equal(0);
    expect(await measure(1), 'the oldest one was dropped').to.equal(1);
  });

  it('places items beyond the ceiling of the public layout helper', async () => {
    const el = document.createElement('lr-masonry') as LyraMasonry;
    el.columns = 12;
    el.append(...Array.from({ length: 10_001 }, () => {
      const item = document.createElement('i');
      item.style.blockSize = '1px';
      return item;
    }));
    document.body.append(el);
    try {
      await waitUntil(() => el.shadowRoot?.querySelector('[part="base"]')?.hasAttribute('data-ready'), 'laid out', { timeout: 10_000 });
      expect((el.lastElementChild as HTMLElement).style.transform).to.contain('translate3d');
    } finally {
      el.remove();
    }
  }).timeout(20_000);
});

it('does not take the gap of a masonry around it', async () => {
  const outer = await fixture<HTMLElement>(html`<lr-masonry gap="32px" columns="1" style="inline-size: 600px">
    <lr-masonry class="inner" gap="" columns="2"><p>A</p><p>B</p></lr-masonry></lr-masonry>`);
  const alone = await fixture<HTMLElement>(html`<lr-masonry gap="" columns="2" style="inline-size: 600px"><p>A</p><p>B</p></lr-masonry>`);
  const gap = (el: Element) => getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).columnGap;
  expect(gap(outer.querySelector('.inner')!)).to.equal(gap(alone));
});
