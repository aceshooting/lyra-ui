import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-source-card.js';
import { LyraSourceCard } from '../../lr-source-card.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-source-card', 'appearance');

it('defaults to empty source-id/heading and unset page/href', async () => {
  const el = (await fixture(html`<lr-source-card></lr-source-card>`)) as LyraSourceCard;
  expect(el.sourceId).to.equal('');
  expect(el.heading).to.equal('');
  expect(el.page).to.be.undefined;
  expect(el.href).to.be.undefined;
});

it('renders "Untitled source" when heading is unset', async () => {
  const el = (await fixture(html`<lr-source-card></lr-source-card>`)) as LyraSourceCard;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim()).to.equal('Untitled source');
});

it('renders heading alone when page is unset', async () => {
  const el = (await fixture(html`<lr-source-card heading="annual_report.pdf"></lr-source-card>`)) as LyraSourceCard;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim()).to.equal('annual_report.pdf');
});

it('renders heading and page combined', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="annual_report.pdf" page="12"></lr-source-card>`,
  )) as LyraSourceCard;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim()).to.equal('annual_report.pdf — p. 12');
});

it('keeps explicit-empty and dynamic host naming distinct from the visible title button', async () => {
  const el = (await fixture(
    html`<lr-source-card
      heading="annual_report.pdf"
      page="12"
      aria-label="Open the cited annual report"
    ></lr-source-card>`,
  )) as LyraSourceCard;
  const title = el.shadowRoot!.querySelector('[part="title"]')!;
  expect(el.getAttribute('aria-label')).to.equal('Open the cited annual report');
  expect(title.getAttribute('aria-label')).to.equal(null);
  expect(title.textContent!.trim()).to.equal('annual_report.pdf — p. 12');
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(title.getAttribute('aria-label')).to.equal(null);
  el.setAttribute('aria-label', 'Revised report action');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised report action');
  expect(title.getAttribute('aria-label')).to.equal(null);
});

it('renders a non-numeric page label as-is', async () => {
  const el = (await fixture(html`<lr-source-card heading="notes.txt" page="iv"></lr-source-card>`)) as LyraSourceCard;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim()).to.equal('notes.txt — p. iv');
});

it('always renders the excerpt slot content', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="excerpt">Preview text</span></lr-source-card>`,
  )) as LyraSourceCard;
  const excerptSlot = el.shadowRoot!.querySelector('slot[name="excerpt"]') as HTMLSlotElement;
  expect(excerptSlot.assignedElements()[0]!.textContent).to.equal('Preview text');
  expect((el.shadowRoot!.querySelector('[part="excerpt"]') as HTMLElement).hidden).to.be.false;
});

it('hides the excerpt wrapper when no excerpt content is slotted', async () => {
  const el = (await fixture(html`<lr-source-card heading="a.pdf"></lr-source-card>`)) as LyraSourceCard;
  expect((el.shadowRoot!.querySelector('[part="excerpt"]') as HTMLElement).hidden).to.be.true;
});

it('reveals the excerpt wrapper reactively when excerpt content is added after initial mount', async () => {
  const el = (await fixture(html`<lr-source-card heading="a.pdf"></lr-source-card>`)) as LyraSourceCard;
  const excerptPart = el.shadowRoot!.querySelector('[part="excerpt"]') as HTMLElement;
  expect(excerptPart.hidden).to.be.true;

  const excerptSlot = el.shadowRoot!.querySelector('slot[name="excerpt"]') as HTMLSlotElement;
  const excerpt = document.createElement('span');
  excerpt.slot = 'excerpt';
  excerpt.textContent = 'Preview text';
  const slotChanged = oneEvent(excerptSlot, 'slotchange');
  el.appendChild(excerpt);
  await slotChanged;
  await el.updateComplete;

  expect(excerptPart.hidden).to.be.false;
});

it('does not render a show-more toggle when the full slot is empty', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="excerpt">Preview</span></lr-source-card>`,
  )) as LyraSourceCard;
  expect((el.shadowRoot!.querySelector('[part="toggle"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="full"]') as HTMLElement).hidden).to.be.true;
});

it('renders a show-more toggle when the full slot has content, and it starts collapsed', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf">
      <span slot="excerpt">Preview</span>
      <span slot="full">The complete chunk text.</span>
    </lr-source-card>`,
  )) as LyraSourceCard;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  expect((toggle) != null).to.equal(true);
  expect(toggle.textContent!.trim()).to.equal('Show more');
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');
  expect((el.shadowRoot!.querySelector('[part="full"]') as HTMLElement).hidden).to.be.true;
});

it('reveals a toggle reactively when full-slot content is added after initial mount', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="excerpt">Preview</span></lr-source-card>`,
  )) as LyraSourceCard;
  expect((el.shadowRoot!.querySelector('[part="toggle"]')) == null).to.be.true;

  const fullSlot = el.shadowRoot!.querySelector('slot[name="full"]') as HTMLSlotElement;
  const full = document.createElement('span');
  full.slot = 'full';
  full.textContent = 'The complete chunk text.';
  const slotChanged = oneEvent(fullSlot, 'slotchange');
  el.appendChild(full);
  await slotChanged;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="toggle"]') != null).to.equal(true);
});

it('collapses the full wrapper and removes the toggle when its only slotted content is removed while expanded', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="full" id="full-content">Full text.</span></lr-source-card>`,
  )) as LyraSourceCard;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  toggle.click();
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="full"]') as HTMLElement).hidden).to.be.false;

  const fullSlot = el.shadowRoot!.querySelector('slot[name="full"]') as HTMLSlotElement;
  const fullContent = el.querySelector('#full-content')!;
  const slotChanged = oneEvent(fullSlot, 'slotchange');
  fullContent.remove();
  await slotChanged;
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector('[part="toggle"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="full"]') as HTMLElement).hidden).to.be.true;
});

it('announces the automatic collapse through lr-toggle when the full slot empties while expanded', async () => {
  const el = (await fixture(
    html`<lr-source-card source-id="doc-1" heading="a.pdf"><span slot="full" id="full-content">Full text.</span></lr-source-card>`,
  )) as LyraSourceCard;
  (el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement).click();
  await el.updateComplete;

  const details: unknown[] = [];
  el.addEventListener('lr-toggle', (event) => details.push((event as CustomEvent).detail));
  el.addEventListener('lr-expand', () => details.push('removed lr-expand'));
  const fullSlot = el.shadowRoot!.querySelector('slot[name="full"]') as HTMLSlotElement;
  const slotChanged = oneEvent(fullSlot, 'slotchange');
  el.querySelector('#full-content')!.remove();
  await slotChanged;
  await el.updateComplete;

  expect(details).to.deep.equal([{ itemId: 'doc-1', expanded: false }]);
});

it('stays silent when the full slot empties while the card was already collapsed', async () => {
  const el = (await fixture(
    html`<lr-source-card source-id="doc-1" heading="a.pdf"><span slot="full" id="full-content">Full text.</span></lr-source-card>`,
  )) as LyraSourceCard;
  await el.updateComplete;

  const details: unknown[] = [];
  el.addEventListener('lr-toggle', (event) => details.push((event as CustomEvent).detail));
  const fullSlot = el.shadowRoot!.querySelector('slot[name="full"]') as HTMLSlotElement;
  const slotChanged = oneEvent(fullSlot, 'slotchange');
  el.querySelector('#full-content')!.remove();
  await slotChanged;
  await el.updateComplete;

  expect(details.length, 'a collapsed card did not change state, so nothing is announced').to.equal(0);
});

it('toggles the full wrapper and fires lr-toggle with itemId and the new state, and never the removed lr-expand', async () => {
  const el = (await fixture(
    html`<lr-source-card source-id="doc-1" heading="a.pdf">
      <span slot="full">Full text.</span>
    </lr-source-card>`,
  )) as LyraSourceCard;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  const full = el.shadowRoot!.querySelector('[part="full"]') as HTMLElement;
  const toggles: unknown[] = [];
  let removed = 0;
  el.addEventListener('lr-toggle', (event) => toggles.push((event as CustomEvent).detail));
  el.addEventListener('lr-expand', () => (removed += 1));

  toggle.click();
  await el.updateComplete;
  expect(toggle.textContent!.trim()).to.equal('Show less');
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');
  expect(full.hidden).to.be.false;

  toggle.click();
  await el.updateComplete;
  expect(toggle.textContent!.trim()).to.equal('Show more');
  expect(full.hidden).to.be.true;
  expect(toggles).to.deep.equal([
    { itemId: 'doc-1', expanded: true },
    { itemId: 'doc-1', expanded: false },
  ]);
  expect(removed).to.equal(0);
});

it('links the toggle to the full-content wrapper it controls via aria-controls', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="full">Full text.</span></lr-source-card>`,
  )) as LyraSourceCard;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  const full = el.shadowRoot!.querySelector('[part="full"]') as HTMLElement;
  expect(toggle.getAttribute('aria-controls')).to.equal(full.id);
  expect(full.id).to.not.equal('');
});

it('fires lr-open with sourceId and href when the title is activated', async () => {
  const el = (await fixture(
    html`<lr-source-card source-id="doc-1" heading="a.pdf" href="https://example.com/a.pdf"></lr-source-card>`,
  )) as LyraSourceCard;
  const title = el.shadowRoot!.querySelector('[part="title"]') as HTMLButtonElement;

  const firing = oneEvent(el, 'lr-open');
  title.click();
  const event = await firing;
  expect((event as CustomEvent).detail).to.deep.equal({ sourceId: 'doc-1', href: 'https://example.com/a.pdf' });
});

it('fires lr-open with an undefined href when none is set', async () => {
  const el = (await fixture(html`<lr-source-card source-id="doc-1" heading="a.pdf"></lr-source-card>`)) as LyraSourceCard;
  const title = el.shadowRoot!.querySelector('[part="title"]') as HTMLButtonElement;

  const firing = oneEvent(el, 'lr-open');
  title.click();
  const event = await firing;
  expect((event as CustomEvent).detail).to.deep.equal({ sourceId: 'doc-1', href: undefined });
});

it('is accessible with only a title (no excerpt/full content)', async () => {
  const el = (await fixture(html`<lr-source-card heading="a.pdf"></lr-source-card>`)) as LyraSourceCard;
  await expect(el).to.be.accessible();
});

it('is accessible fully populated and expanded', async () => {
  const el = (await fixture(
    html`<lr-source-card source-id="doc-1" heading="annual_report.pdf" page="12" href="https://example.com">
      <span slot="excerpt">Revenue grew 12% year over year.</span>
      <span slot="full">Revenue grew 12% year over year, driven primarily by...</span>
    </lr-source-card>`,
  )) as LyraSourceCard;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('keeps short title and disclosure controls at the live hit-area token override', async () => {
  const el = (await fixture(html`
    <lr-source-card source-id="s" heading="A" style="--lr-icon-button-size: 52px">
      <span slot="full">Full text</span>
    </lr-source-card>
  `)) as LyraSourceCard;
  await el.updateComplete;
  for (const part of ['title', 'toggle']) {
    const target = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
    const bounds = target.getBoundingClientRect();
    expect(bounds.width, part).to.be.at.least(52);
    expect(bounds.height, part).to.be.at.least(52);
  }
});

it('contains an unbroken title inside a 320px allocation', async () => {
  const parent = document.createElement('div');
  parent.style.inlineSize = '320px';
  const el = (await fixture(
    html`<lr-source-card
      heading="source-with-a-deliberately-long-unbroken-filename-that-must-not-overflow-the-card.pdf"
    ></lr-source-card>`,
    { parentNode: parent },
  )) as LyraSourceCard;
  const title = el.shadowRoot!.querySelector('[part="title"]') as HTMLElement;
  expect(title.getBoundingClientRect().width).to.be.at.most(320);
  expect(getComputedStyle(title).overflowWrap).to.equal('anywhere');
});

it('localizes the "Untitled source" fallback via this.localize()', async () => {
  const el = (await fixture(
    html`<lr-source-card .strings=${{ untitledSource: 'Source sans titre' }}></lr-source-card>`,
  )) as LyraSourceCard;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim()).to.equal('Source sans titre');
});

it('needs no translated disclosure messages without full content', async () => {
  const el = await fixture<LyraSourceCard>(html`<lr-source-card lang="ar-u-nu-arab" heading="Report"></lr-source-card>`);
  expect(el.shadowRoot!.querySelector('[part="toggle"]') === null).to.be.true;
});

it('formats numeric pages using the effective locale and keeps string locators', async () => {
  const locale = 'ar-u-nu-arab';
  const page = 12;
  const el = await fixture<LyraSourceCard>(html`
    <lr-source-card
      lang=${locale}
      heading="Report"
      .page=${page}
      .strings=${{ sourcePageSuffix: '{base}, page {page}', showMore: 'More' }}
    ></lr-source-card>
  `);
  const title = el.shadowRoot!.querySelector('[part="title"]')!;
  expect(title.textContent!.trim()).to.equal(`Report, page ${new Intl.NumberFormat(locale).format(page)}`);

  el.page = String(page);
  await el.updateComplete;
  expect(title.textContent!.trim()).to.equal('Report, page 12');
});

it('localizes the page-suffix format via this.localize()', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="Report" .page=${4} .strings=${{ sourcePageSuffix: '{base}, page {page}' }}></lr-source-card>`,
  )) as LyraSourceCard;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim()).to.equal('Report, page 4');
});

const baseChrome = (el: LyraSourceCard) => {
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const s = getComputedStyle(base);
  return {
    paddingTop: s.paddingTop,
    paddingLeft: s.paddingLeft,
    borderTopWidth: s.borderTopWidth,
    borderTopStyle: s.borderTopStyle,
    borderTopLeftRadius: s.borderTopLeftRadius,
    backgroundColor: s.backgroundColor,
    rowGap: s.rowGap,
    columnGap: s.columnGap,
  };
};

it('defaults to size="m" and frame="card", rendering identically to those values restated', async () => {
  const implicit = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`,
  )) as LyraSourceCard;
  const explicit = (await fixture(
    html`<lr-source-card heading="a.pdf" frame="card" size="m"
      ><span slot="excerpt">x</span></lr-source-card
    >`,
  )) as LyraSourceCard;

  expect(implicit.size).to.equal('m');
  expect(implicit.frame).to.equal('card');
  expect(implicit.getAttribute('size')).to.equal('m');
  expect(implicit.getAttribute('frame')).to.equal('card');

  expect(baseChrome(explicit)).to.deep.equal(baseChrome(implicit));
  const chrome = baseChrome(implicit);
  expect(chrome.paddingTop).to.equal('8px'); // --lr-space-s
  expect(chrome.rowGap).to.equal('4px'); // --lr-space-xs
  expect(chrome.borderTopWidth).to.equal('1px');
  expect(chrome.borderTopStyle).to.equal('solid');
  expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
});

it('reflects size="s" and tightens the base padding/gap, keeping the card border', async () => {
  const el = (await fixture(
    html`<lr-source-card size="s" heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`,
  )) as LyraSourceCard;
  expect(el.getAttribute('size')).to.equal('s');
  const chrome = baseChrome(el);
  expect(chrome.paddingTop).to.equal('4px'); // --lr-space-xs
  expect(chrome.rowGap).to.equal('2px'); // --lr-space-2xs
  expect(chrome.borderTopWidth).to.equal('1px');
  expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
});

it('lets a consumer retune the dense-tier values through --lr-source-card-compact-*', async () => {
  const el = (await fixture(
    html`<lr-source-card size="s" heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`,
  )) as LyraSourceCard;
  el.style.setProperty('--lr-source-card-compact-padding', '3px');
  el.style.setProperty('--lr-source-card-compact-gap', '5px');
  await el.updateComplete;
  const chrome = baseChrome(el);
  expect(chrome.paddingTop).to.equal('3px');
  expect(chrome.rowGap).to.equal('5px');
});

it('drops border, background, padding and radius under frame="plain"', async () => {
  const el = (await fixture(
    html`<lr-source-card frame="plain" heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`,
  )) as LyraSourceCard;
  expect(el.getAttribute('frame')).to.equal('plain');
  const chrome = baseChrome(el);
  expect(chrome.borderTopWidth).to.equal('0px');
  expect(chrome.borderTopLeftRadius).to.equal('0px');
  expect(chrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(chrome.paddingTop).to.equal('0px');
  expect(chrome.paddingLeft).to.equal('0px');
});

// The container treatment moved off `appearance` (which now means only how a control FILLS
// itself) onto `frame` in 8.0.0, with no attribute alias. A stale `appearance="plain"` must
// therefore render as an untouched card -- asserted on the rendered box, because a renamed
// selector that still matched the old attribute would be invisible to every other assertion here.
it('ignores a stale appearance="plain", leaving the card chrome intact', async () => {
  const stale = (await fixture(
    html`<lr-source-card appearance="plain" heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`,
  )) as LyraSourceCard;
  expect(stale.frame).to.equal('card');
  const chrome = baseChrome(stale);
  expect(chrome.paddingTop).to.equal('8px'); // --lr-space-s, i.e. the untouched card padding
  expect(chrome.borderTopWidth).to.equal('1px');
  expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
});

it('lets plain win over size="s" when both are set', async () => {
  const el = (await fixture(
    html`<lr-source-card size="s" frame="plain" heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`,
  )) as LyraSourceCard;
  const chrome = baseChrome(el);
  expect(chrome.paddingTop).to.equal('0px');
  expect(chrome.borderTopWidth).to.equal('0px');
});

it('keeps the title/toggle affordances under plain (they never depended on the card chrome)', async () => {
  const el = (await fixture(
    html`<lr-source-card frame="plain" heading="a.pdf">
      <span slot="excerpt">x</span><span slot="full">y</span>
    </lr-source-card>`,
  )) as LyraSourceCard;
  const title = el.shadowRoot!.querySelector('[part="title"]') as HTMLElement;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  // Brand-colored, and still hover-underlined -- the affordance is the text itself, not a border.
  expect(getComputedStyle(title).color).to.not.equal(getComputedStyle(el).color);
  expect((toggle) != null).to.equal(true);
  for (const target of [title, toggle]) {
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
        () => getComputedStyle(target).textDecorationLine.includes('underline'),
        `${target.getAttribute('part')} never painted its hover underline under frame=plain`
      );
    } finally {
      await resetMouse();
    }
  }
});

it('is accessible in the populated size="s" and plain states', async () => {
  const compactEl = (await fixture(
    html`<lr-source-card size="s" source-id="doc-1" heading="annual_report.pdf" page="12">
      <span slot="excerpt">Revenue grew 12% year over year.</span>
      <span slot="full">Revenue grew 12% year over year, driven primarily by...</span>
    </lr-source-card>`,
  )) as LyraSourceCard;
  compactEl.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  await compactEl.updateComplete;
  await expect(compactEl).to.be.accessible();

  const plainEl = (await fixture(
    html`<lr-source-card frame="plain" source-id="doc-2" heading="annual_report.pdf" page="12">
      <span slot="excerpt">Revenue grew 12% year over year.</span>
      <span slot="full">Revenue grew 12% year over year, driven primarily by...</span>
    </lr-source-card>`,
  )) as LyraSourceCard;
  plainEl.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  await plainEl.updateComplete;
  await expect(plainEl).to.be.accessible();
});

describe('lifecycle: super calls', () => {
  it('calls super.willUpdate() so a future shared mixin layered under LyraElement keeps running', async () => {
    // Neither LyraElement nor LitElement override willUpdate today (a true no-op on
    // ReactiveElement.prototype), so this can only be proven by spying on the inherited method
    // itself and confirming lr-source-card's own override still reaches it via
    // `super.willUpdate()` -- mirrors `<lr-graph>`'s identical test for the same pattern.
    const proto = Object.getPrototypeOf(LyraSourceCard.prototype) as {
      willUpdate?: (changed: unknown) => void;
    };
    const hadOwnWillUpdate = Object.prototype.hasOwnProperty.call(proto, 'willUpdate');
    const originalWillUpdate = proto.willUpdate;
    let willUpdateCalls = 0;
    // Created (and the `el` reference bound) via `document.createElement` *before* connecting to
    // the DOM -- unlike `fixture()`, which appends and awaits `updateComplete` internally, so its
    // own first `willUpdate` call would already have fired before an `await fixture(...)`
    // assignment lands, leaving `el` still `undefined` when the spy's `this === el` check runs.
    const el = document.createElement('lr-source-card') as LyraSourceCard;
    proto.willUpdate = function (this: unknown, changed: unknown) {
      if (this === el) willUpdateCalls++;
      originalWillUpdate?.call(this, changed);
    };
    try {
      document.body.appendChild(el);
      await el.updateComplete;
      expect(willUpdateCalls).to.be.greaterThan(0);
    } finally {
      el.remove();
      if (hadOwnWillUpdate) proto.willUpdate = originalWillUpdate;
      else delete proto.willUpdate;
    }
  });
});

it('wraps long unbroken excerpt content inside the card allocation', async () => {
  const el = (await fixture(html`
    <lr-source-card heading="Source"><span slot="excerpt">${'x'.repeat(500)}</span></lr-source-card>
  `)) as LyraSourceCard;
  const excerpt = el.shadowRoot!.querySelector('[part="excerpt"]') as HTMLElement;
  expect(getComputedStyle(excerpt).minInlineSize).to.equal('0px');
  expect(getComputedStyle(excerpt).overflowWrap).to.equal('anywhere');
});

describe('lr-source-card parity pass: resting background token, disabled, pressed/current forwarding', () => {
  const partOf = (el: LyraSourceCard, name: string): HTMLElement =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it('retints the resting card frame through --lr-source-card-bg', async () => {
    const el = (await fixture(
      html`<lr-source-card heading="a.pdf" style="--lr-source-card-bg: rgb(1, 2, 3)"></lr-source-card>`
    )) as LyraSourceCard;
    expect(getComputedStyle(partOf(el, 'base')).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('leaves the resting frame on the shared surface token when --lr-source-card-bg is unset', async () => {
    const el = (await fixture(
      html`<lr-source-card data-lr-theme-scope heading="a.pdf" style="--lr-color-surface: rgb(4, 5, 6)"></lr-source-card>`
    )) as LyraSourceCard;
    expect(getComputedStyle(partOf(el, 'base')).backgroundColor).to.equal('rgb(4, 5, 6)');
  });

  it('keeps frame="plain" transparent regardless of the new token', async () => {
    const el = (await fixture(
      html`<lr-source-card
        heading="a.pdf"
        frame="plain"
        style="--lr-source-card-bg: rgb(1, 2, 3)"
      ></lr-source-card>`
    )) as LyraSourceCard;
    expect(getComputedStyle(partOf(el, 'base')).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('defaults disabled to false and leaves both controls operable', async () => {
    const el = (await fixture(html`
      <lr-source-card heading="a.pdf"><span slot="full">Full text</span></lr-source-card>
    `)) as LyraSourceCard;
    expect(el.disabled).to.equal(false);
    expect(el.hasAttribute('disabled')).to.equal(false);
    expect((partOf(el, 'title') as HTMLButtonElement).disabled).to.equal(false);
    expect((partOf(el, 'toggle') as HTMLButtonElement).disabled).to.equal(false);
  });

  it('disables every self-rendered control, not just the title', async () => {
    const el = (await fixture(html`
      <lr-source-card heading="a.pdf" disabled><span slot="full">Full text</span></lr-source-card>
    `)) as LyraSourceCard;
    expect(el.hasAttribute('disabled')).to.equal(true);
    expect((partOf(el, 'title') as HTMLButtonElement).disabled).to.equal(true);
    expect(
      (partOf(el, 'toggle') as HTMLButtonElement).disabled,
      'the show-more toggle is a self-rendered sub-control too',
    ).to.equal(true);
  });

  it('stops lr-open and lr-toggle while disabled and removes both controls from the tab order', async () => {
    const el = (await fixture(html`
      <lr-source-card source-id="s1" heading="a.pdf" disabled>
        <span slot="full">Full text</span>
      </lr-source-card>
    `)) as LyraSourceCard;
    let opens = 0;
    let expands = 0;
    el.addEventListener('lr-open', () => (opens += 1));
    el.addEventListener('lr-toggle', () => (expands += 1));

    const titleButton = partOf(el, 'title') as HTMLButtonElement;
    const toggleButton = partOf(el, 'toggle') as HTMLButtonElement;
    titleButton.click();
    toggleButton.click();
    await el.updateComplete;
    expect(opens).to.equal(0);
    expect(expands).to.equal(0);

    titleButton.focus();
    expect(
      el.shadowRoot!.activeElement === titleButton,
      'a disabled title button must not take focus',
    ).to.equal(false);
  });

  // title/toggle are rendered <button>s, so their disabled paint keys off the native :disabled they
  // already carry -- which is also the only form that survives after ::part(), where an invented
  // ::part(title)[data-disabled] would never parse.
  it('lets an outside rule reach the disabled title and toggle through ::part(x):disabled', async () => {
    const el = (await fixture(html`
      <lr-source-card heading="a.pdf" disabled><span slot="full">Full text</span></lr-source-card>
    `)) as LyraSourceCard;
    const sheet = document.createElement('style');
    sheet.textContent =
      'lr-source-card::part(title):disabled, lr-source-card::part(toggle):disabled { outline-color: rgb(9, 9, 9); }';
    document.head.append(sheet);
    try {
      expect(getComputedStyle(partOf(el, 'title')).outlineColor).to.equal('rgb(9, 9, 9)');
      expect(getComputedStyle(partOf(el, 'toggle')).outlineColor).to.equal('rgb(9, 9, 9)');
      expect(
        partOf(el, 'title').hasAttribute('data-disabled'),
        'the native :disabled already carries this state on a <button>',
      ).to.equal(false);
      expect(partOf(el, 'toggle').hasAttribute('data-disabled')).to.equal(false);
    } finally {
      sheet.remove();
    }
  });

  it('leaves an enabled title and toggle untouched by that same ::part(x):disabled rule', async () => {
    const el = (await fixture(html`
      <lr-source-card heading="a.pdf"><span slot="full">Full text</span></lr-source-card>
    `)) as LyraSourceCard;
    const sheet = document.createElement('style');
    sheet.textContent =
      'lr-source-card::part(title):disabled, lr-source-card::part(toggle):disabled { outline-color: rgb(9, 9, 9); }';
    document.head.append(sheet);
    try {
      expect(getComputedStyle(partOf(el, 'title')).outlineColor).to.not.equal('rgb(9, 9, 9)');
      expect(getComputedStyle(partOf(el, 'toggle')).outlineColor).to.not.equal('rgb(9, 9, 9)');
    } finally {
      sheet.remove();
    }
  });

  it('applies the disabled opacity and the not-allowed cursor', async () => {
    const el = (await fixture(
      html`<lr-source-card heading="a.pdf" disabled style="--lr-opacity-disabled: 0.42"></lr-source-card>`
    )) as LyraSourceCard;
    expect(getComputedStyle(partOf(el, 'base')).opacity).to.equal('0.42');
    expect(getComputedStyle(partOf(el, 'title')).cursor).to.equal('not-allowed');
  });

  it('resumes emitting once disabled is cleared', async () => {
    const el = (await fixture(
      html`<lr-source-card source-id="s1" heading="a.pdf" disabled></lr-source-card>`
    )) as LyraSourceCard;
    el.disabled = false;
    await el.updateComplete;
    const fired = oneEvent(el, 'lr-open');
    (partOf(el, 'title') as HTMLButtonElement).click();
    expect((await fired).detail.sourceId).to.equal('s1');
  });

  it('forwards host aria-pressed and aria-current reactively onto the title button', async () => {
    const el = (await fixture(
      html`<lr-source-card heading="a.pdf" aria-pressed="true" aria-current="page"></lr-source-card>`
    )) as LyraSourceCard;
    const title = () => partOf(el, 'title');
    expect(title().getAttribute('aria-pressed')).to.equal('true');
    expect(title().getAttribute('aria-current')).to.equal('page');

    el.setAttribute('aria-pressed', 'false');
    await el.updateComplete;
    expect(title().getAttribute('aria-pressed')).to.equal('false');

    el.removeAttribute('aria-pressed');
    el.removeAttribute('aria-current');
    await el.updateComplete;
    expect(title().hasAttribute('aria-pressed')).to.equal(false);
    expect(title().hasAttribute('aria-current')).to.equal(false);
  });

  it('ignores values outside the aria-pressed/aria-current vocabularies', async () => {
    const el = (await fixture(
      html`<lr-source-card heading="a.pdf" aria-pressed="yes" aria-current="maybe"></lr-source-card>`
    )) as LyraSourceCard;
    expect(partOf(el, 'title').hasAttribute('aria-pressed')).to.equal(false);
    expect(partOf(el, 'title').hasAttribute('aria-current')).to.equal(false);
  });

  it('never puts aria-pressed on the expand toggle, which already owns aria-expanded', async () => {
    const el = (await fixture(html`
      <lr-source-card heading="a.pdf" aria-pressed="true">
        <span slot="full">Full text</span>
      </lr-source-card>
    `)) as LyraSourceCard;
    expect(partOf(el, 'toggle').hasAttribute('aria-pressed')).to.equal(false);
    expect(partOf(el, 'toggle').getAttribute('aria-expanded')).to.equal('false');
  });

  it('stays accessible as a selected, right-to-left card', async () => {
    const el = (await fixture(html`
      <lr-source-card dir="rtl" source-id="s1" heading="تقرير.pdf" page="12" aria-pressed="true">
        <span slot="excerpt">مقتطف</span>
        <span slot="full">النص الكامل</span>
      </lr-source-card>
    `)) as LyraSourceCard;
    await expect(el).to.be.accessible();
  });
});

describe('lr-source-card heading and the retired title alias', () => {
  const text = (el: LyraSourceCard): string =>
    el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim();

  it('renders heading with canonical defaults or a host title attribute', async () => {
    let rendered = '';
    let hostTitle: string | null = 'unset';
    const el = await fixture<LyraSourceCard>(html`<lr-source-card heading="annual_report.pdf" page="12"></lr-source-card>`);
    rendered = text(el);
    hostTitle = el.getAttribute('title');
    expect(rendered).to.equal('annual_report.pdf — p. 12');
    expect(hostTitle).to.equal(null);
  });
});

describe('lr-source-card size and the retired compact alias', () => {
  const observe = (el: LyraSourceCard): string => {
    const chrome = baseChrome(el);
    return `${chrome.paddingTop}|${chrome.rowGap}`;
  };
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraSourceCard>(markup);

  it('applies size="s" with canonical defaults', async () => {
    let dense = '';
    let regular = '';
    dense = observe(await mount(html`<lr-source-card size="s" heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`));
    regular = observe(await mount(html`<lr-source-card heading="a.pdf"><span slot="excerpt">x</span></lr-source-card>`));
    expect(dense).to.equal('4px|2px');
    expect(regular).to.equal('8px|4px');
  });
});

it('stretches its bordered base to a taller grid neighbour', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="display: grid; grid-template-columns: 1fr 1fr; inline-size: 400px">
    <lr-source-card heading="Short"></lr-source-card>
    <lr-source-card heading="Tall"><span slot="excerpt">${'long excerpt '.repeat(40)}</span></lr-source-card>
  </div>`);
  const [short, tall] = [...wrapper.querySelectorAll('lr-source-card')] as HTMLElement[];
  await (tall as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  const base = short!.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(Math.round(base.getBoundingClientRect().height)).to.equal(Math.round(short!.getBoundingClientRect().height));
  expect(short!.getBoundingClientRect().height).to.be.greaterThan(100);
});

it('keeps the visible toggle text first in the accessible name and appends the source title', async () => {
  const el = (await fixture(
    html`<lr-source-card heading="a.pdf"><span slot="full">Full text.</span></lr-source-card>`,
  )) as LyraSourceCard;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-label')).to.equal('Show more: a.pdf');
  toggle.click();
  await el.updateComplete;
  expect(toggle.getAttribute('aria-label')).to.equal('Show less: a.pdf');
});

it('isolates the caller title under an RTL host', async () => {
  const el = (await fixture(html`<lr-source-card dir="rtl" heading=".env (draft)"></lr-source-card>`)) as LyraSourceCard;
  const node = el.shadowRoot!.querySelector('[part="title"] > bdi');
  expect(node ? `${node.getAttribute('dir')}:${node.textContent}` : null).to.equal('auto:.env (draft)');
});

it('moves keyboard focus to the card when disabling it disables the focused title', async () => {
  const el = await fixture<LyraSourceCard>(html`<lr-source-card heading="Report"></lr-source-card>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"]')!);
  el.disabled = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

describe('lr-source-card forwarding, page normalization and narrow layout', () => {
  const part = (el: LyraSourceCard, name: string): HTMLElement | null =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

  it('reads forwarded full and excerpt slots by their assigned content', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = wrapper.attachShadow({ mode: 'open' });
    const card = document.createElement('lr-source-card') as LyraSourceCard;
    card.sourceId = 'doc-1';
    for (const name of ['full', 'excerpt']) {
      const forward = document.createElement('slot');
      forward.name = name;
      forward.slot = name;
      forward.textContent = 'Wrapper fallback';
      card.append(forward);
    }
    root.append(card);
    await card.updateComplete;
    await aTimeout(0);
    await card.updateComplete;
    expect(part(card, 'toggle') === null, 'an empty forwarded full slot offers no toggle').to.equal(true);
    expect(part(card, 'excerpt')!.hidden, 'an empty forwarded excerpt slot collapses').to.equal(true);

    const full = document.createElement('span');
    full.slot = 'full';
    full.textContent = 'Full text';
    wrapper.append(full);
    await waitUntil(() => part(card, 'toggle') !== null, 'forwarded full content offers the toggle');
    part(card, 'toggle')!.click();
    await card.updateComplete;
    const collapsed = oneEvent(card, 'lr-toggle');
    full.remove();
    const event = await collapsed;
    expect(event.detail).to.deep.equal({ itemId: 'doc-1', expanded: false });
    await card.updateComplete;
    expect(part(card, 'toggle') === null).to.equal(true);
  });

  it('adds no page reference for a blank, non-finite or non-text page', async () => {
    for (const page of ['   ', Number.NaN, Number.POSITIVE_INFINITY, {}]) {
      const el = await fixture<LyraSourceCard>(
        html`<lr-source-card heading="Report" .page=${page as unknown as string}></lr-source-card>`,
      );
      expect(part(el, 'title')!.textContent!.trim()).to.equal('Report');
    }
    const numeric = await fixture<LyraSourceCard>(html`<lr-source-card heading="Report" .page=${0}></lr-source-card>`);
    expect(part(numeric, 'title')!.textContent!.trim()).to.equal('Report — p. 0');
  });

  it('bounds a long title inside the toggle name and keeps the toggle text flush and wrapped', async () => {
    const heading = 'quarterly_financial_report_'.repeat(10);
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 160px; white-space: pre-wrap">
      <lr-source-card
        heading=${heading}
        .strings=${{ showMore: 'Afficherplusdecontenuimmédiatementmaintenant' }}
      ><span slot="excerpt">Excerpt</span><span slot="full">Full text</span></lr-source-card>
    </div>`);
    const el = wrapper.querySelector('lr-source-card') as LyraSourceCard;
    await el.updateComplete;
    const toggle = part(el, 'toggle')!;
    const name = toggle.getAttribute('aria-label')!;
    expect(name.startsWith('Afficherplusdecontenuimmédiatementmaintenant')).to.equal(true);
    expect(name.length).to.be.below(heading.length);
    expect(name.endsWith('…')).to.equal(true);
    toggle.click();
    await el.updateComplete;
    el.strings = { showLess: 'Afficherplusdecontenuimmédiatementmaintenant' };
    await el.updateComplete;
    for (const partName of ['toggle', 'excerpt', 'full'])
      expect(renderedTemplateWhitespace(part(el, partName)!), partName).to.deep.equal([]);
    expect(Math.round(toggle.getBoundingClientRect().right)).to.be.at.most(
      Math.round(part(el, 'base')!.getBoundingClientRect().right),
    );
  });

  it('rings the card surface when disabling moves keyboard focus onto it', async () => {
    const el = await fixture<LyraSourceCard>(html`<lr-source-card heading="Report"></lr-source-card>`);
    await focusByKeyboard(part(el, 'title')!);
    el.disabled = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    expect(getComputedStyle(part(el, 'base')!).outlineStyle).to.equal('solid');
  });

  it('normalizes invalid and removed size and frame attributes back to their defaults', async () => {
    const el = await fixture<LyraSourceCard>(html`<lr-source-card size="s" frame="plain"></lr-source-card>`);
    el.removeAttribute('size');
    el.setAttribute('frame', 'bogus');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    expect(el.getAttribute('frame')).to.equal('card');

    (el as unknown as { size: string; frame: string }).size = 's';
    await el.updateComplete;
    (el as unknown as { size: string; frame: string }).size = 'invalid';
    (el as unknown as { size: string; frame: string }).frame = 'invalid';
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.frame).to.equal('card');
    expect(el.getAttribute('frame')).to.equal('card');
  });
});
