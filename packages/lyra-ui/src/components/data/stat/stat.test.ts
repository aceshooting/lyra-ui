import { assertCallsBaseWillUpdate } from '../../../../test/contracts/form-lifecycle.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { PropertyValues } from 'lit';
import '../../lr-stat.js';
import type { LyraStat, StatRow } from '../../lr-stat.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

expectLocaleFallback('de-DE', ['statTrendAnnouncement', 'statTrendGood', 'statTrendIncreased']);

it('renders label, value, and unit', async () => {
  const el = (await fixture(html`<lr-stat label="Revenue" value="12.4" unit="k€"></lr-stat>`)) as LyraStat;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal('Revenue');
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent!.trim()).to.equal('12.4');
  expect(el.shadowRoot!.querySelector('[part="unit"]')!.textContent).to.equal('k€');
});

it('seeds slot-presence state when the SSR element shim has no children collection', () => {
  const el = document.createElement('lr-stat') as LyraStat;
  Object.defineProperty(el, 'children', { configurable: true, value: undefined });

  try {
    expect(() => {
      (el as unknown as { willUpdate(changed: PropertyValues): void }).willUpdate(
        new Map() as PropertyValues,
      );
    }).not.to.throw();
  } finally {
    delete (el as unknown as { children?: HTMLCollection }).children;
  }
});

it('renders a real semantic link only when href is safe and forwards target, deriving rel', async () => {
  const plain = (await fixture(html` <lr-stat label="Memories" value="128"></lr-stat> `)) as LyraStat;
  expect(plain.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('div');

  const linked = (await fixture(html`
    <lr-stat label="Memories" value="128" href="/memories" target="_blank"></lr-stat>
  `)) as LyraStat;
  const anchor = linked.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
  expect(anchor.localName).to.equal('a');
  expect(anchor.getAttribute('href')).to.equal('/memories');
  expect(anchor.target).to.equal('_blank');
  expect(anchor.rel).to.equal('noopener noreferrer');
  anchor.focus();
  expect(linked.shadowRoot!.activeElement?.getAttribute('href')).to.equal('/memories');

  const unsafe = (await fixture(html`
    <lr-stat label="Unsafe" value="0" href="java	script:alert(1)"></lr-stat>
  `)) as LyraStat;
  expect(unsafe.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('div');
});

it('derives rel="noopener noreferrer" automatically from target alone (reverse-tabnabbing guard)', async () => {
  const el = (await fixture(html`
    <lr-stat label="Memories" value="128" href="/memories" target="_blank"></lr-stat>
  `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
  expect(anchor.rel).to.equal('noopener noreferrer');
});

it('omits rel entirely when target is unset', async () => {
  const el = (await fixture(html` <lr-stat label="Memories" value="128" href="/memories"></lr-stat> `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
  expect(anchor.hasAttribute('rel')).to.be.false;
});

it('avoids nested focus targets when an exact-value stat is linked', async () => {
  const el = (await fixture(html`
    <lr-stat label="Revenue" value="$1.2K" exact-value="$1,204.37" href="/revenue"></lr-stat>
  `)) as LyraStat;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('a');
  expect(el.shadowRoot!.querySelector('[part="value"]')!.hasAttribute('tabindex')).to.be.false;
  await expect(el).to.be.accessible();
});

it('keeps interactive slotted content outside the linked stat anchor and independently operable', async () => {
  const el = (await fixture(html`
    <lr-stat label="Revenue" value="12.4" href="#revenue-details">
      <button id="stat-slot-action" slot="caption">Compare periods</button>
    </lr-stat>
  `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  const action = el.querySelector<HTMLButtonElement>('#stat-slot-action')!;
  let anchorClicks = 0;
  let actionClicks = 0;
  anchor.addEventListener('click', (event) => {
    anchorClicks += 1;
    event.preventDefault();
  });
  action.addEventListener('click', () => {
    actionClicks += 1;
  });

  expect(anchor.contains(action)).to.be.false;
  action.click();
  expect(actionClicks).to.equal(1);
  expect(anchorClicks).to.equal(0);
  await expect(el).to.be.accessible();
});

it('keeps whole-card activation for non-interactive slotted content outside the link', async () => {
  const el = (await fixture(html`
    <lr-stat label="Revenue" value="12.4" href="#revenue-details">
      <span id="stat-plain-caption" slot="caption">Open details</span>
    </lr-stat>
  `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  let anchorClicks = 0;
  anchor.addEventListener('click', (event) => {
    anchorClicks += 1;
    event.preventDefault();
  });

  el.querySelector<HTMLElement>('#stat-plain-caption')!.click();
  expect(anchorClicks).to.equal(1);
});

it('forwards host click() to the linked whole-card anchor exactly once', async () => {
  const el = (await fixture(html`
    <lr-stat href="/details" label="Revenue" value="12.4"></lr-stat>
  `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  let clicks = 0;
  anchor.addEventListener('click', (event) => {
    event.preventDefault();
    clicks++;
  });
  el.click();
  expect(clicks).to.equal(1);
});

it('forwards a live host aria-label to the linked stat anchor and restores natural naming when removed', async () => {
  const el = (await fixture(html`
    <lr-stat aria-label="Open revenue details" label="Revenue" value="12.4" unit="k€" href="/revenue"></lr-stat>
  `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  expect(anchor.getAttribute('aria-label')).to.equal('Open revenue details');

  el.setAttribute('aria-label', 'Open archived revenue');
  await el.updateComplete;
  expect(anchor.getAttribute('aria-label')).to.equal('Open archived revenue');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(anchor.hasAttribute('aria-label')).to.be.false;
  expect(anchor.textContent?.replace(/\s+/g, ' ').trim()).to.equal('Revenue 12.4 k€');
});

it('hides the trend pill when deltaPercent is null, shows it with direction otherwise', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  expect((el.shadowRoot!.querySelector('[part="trend"]')) == null).to.be.true;

  el.deltaPercent = -12.5;
  await el.updateComplete;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.textContent).to.contain('12.5%');
  expect(trend.getAttribute('data-direction')).to.equal('down');
});

it('prints a fractional delta with the digits it was given, not the float expansion of the division', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  for (const [delta, text] of [[384.9, '384.9%'], [1.1, '1.1%'], [-0.07, '0.07%'], [2.675, '2.675%']] as const) {
    el.deltaPercent = delta;
    await el.updateComplete;
    const trend = el.shadowRoot!.querySelector('[part="trend"]')!.textContent!;
    expect(trend, `delta ${delta}`).to.contain(text);
    expect(trend, `delta ${delta}`).to.not.match(/\d\.\d{6,}/);
  }
});

it('hides the trend pill again after the delta-percent attribute is removed', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5"></lr-stat>`)) as LyraStat;
  expect(el.shadowRoot!.querySelector('[part="trend"]')).to.exist;

  el.removeAttribute('delta-percent');
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="trend"]')) == null).to.be.true;
});

it('is accessible', async () => {
  const el = (await fixture(html`<lr-stat label="Revenue" value="12.4" delta-percent="3"></lr-stat>`)) as LyraStat;
  await expect(el).to.be.accessible();
});

it('normalizes NaN and infinities to the JSON-safe null absence state', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5"></lr-stat>`)) as LyraStat;

  el.deltaPercent = NaN;
  expect(el.deltaPercent).to.equal(null);
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="trend"]')) == null).to.be.true;

  el.deltaPercent = Infinity;
  expect(el.deltaPercent).to.equal(null);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="trend"]') === null).to.be.true;

  el.deltaPercent = -Infinity;
  expect(el.deltaPercent).to.equal(null);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="trend"]') === null).to.be.true;
});

it("stretches [part=base] to fill the host, matching lr-word-cloud/lr-context-meter's convention", async () => {
  const el = (await fixture(html`<lr-stat label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  el.style.blockSize = '200px';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).blockSize).to.equal('200px');
});

it('collapses the icon part when no start-slot content is provided', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
  expect(icon.hasAttribute('hidden')).to.be.true;
});

it('does not collapse the icon part when icon content is slotted', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"><span slot="start">icon</span></lr-stat>`)) as LyraStat;
  const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
  expect(icon.hasAttribute('hidden')).to.be.false;
});

it('projects only the start icon and leaves retired default content hidden after removal', async () => {
  const el = (await fixture(html`
    <lr-stat label="x" value="1">
      <span id="legacy-icon">legacy</span>
      <span id="start-icon" slot="start">start</span>
      <span id="caption-content" slot="caption">caption</span>
    </lr-stat>
  `)) as LyraStat;
  const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
  const startSlot = el.shadowRoot!.querySelector('slot[name="start"]') as HTMLSlotElement | null;
  const defaultSlot = el.shadowRoot!.querySelector('slot:not([name])') as HTMLSlotElement | null;
  const startIcon = el.querySelector('#start-icon') as HTMLElement;
  const legacyIcon = el.querySelector('#legacy-icon') as HTMLElement;

  expect(startSlot?.localName).to.equal('slot');
  expect(defaultSlot === null).to.equal(true);
  expect(startSlot?.assignedElements().map((assigned) => assigned.id)).to.deep.equal(['start-icon']);
  expect(defaultSlot?.assignedElements().length ?? 0).to.equal(0);
  expect(icon.hasAttribute('hidden')).to.be.false;
  expect(startIcon.getClientRects().length > 0).to.be.true;
  expect(legacyIcon.getClientRects().length).to.equal(0);

  const changed = oneEvent(startSlot!, 'slotchange');
  startIcon.remove();
  await changed;
  await el.updateComplete;
  expect(icon.hasAttribute('hidden')).to.be.true;
  expect(legacyIcon.getClientRects().length).to.equal(0);
  expect((el.querySelector('#caption-content') as HTMLElement).getClientRects().length > 0).to.equal(true);
});

it('collapses the caption part when there is no caption attribute or slot', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const caption = el.shadowRoot!.querySelector('[part="caption"]') as HTMLElement;
  expect(caption.hasAttribute('hidden')).to.be.true;
});

it('does not collapse the caption part when a caption attribute is present', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" caption="attr caption"></lr-stat>`)) as LyraStat;
  const caption = el.shadowRoot!.querySelector('[part="caption"]') as HTMLElement;
  expect(caption.hasAttribute('hidden')).to.be.false;
});

it('lets the caption slot override the caption attribute instead of concatenating both', async () => {
  const el = (await fixture(
    html`<lr-stat label="x" value="1" caption="attr"><span slot="caption">rich</span></lr-stat>`
  )) as LyraStat;
  // The `caption` attribute's fallback text lives *inside* the `<slot>` in
  // the shadow tree, so it is only ever painted when nothing is slotted —
  // native `Node.textContent` walks the raw (non-flattened) shadow tree and
  // always reports that fallback text regardless of assignment, so the only
  // reliable way to assert "the slot's projected content is what's actually
  // shown, not a concatenation" is via the slot's real assignment (same
  // pattern `empty.test.ts` uses for its icon/actions slots).
  const slot = el.shadowRoot!.querySelector('slot[name="caption"]') as HTMLSlotElement;
  const assigned = slot.assignedElements({ flatten: true });
  expect(assigned.length).to.equal(1);
  expect(assigned[0]!.textContent).to.equal('rich');
});

it('defaults goodDirection to "up": a negative trend renders data-polarity="bad"', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="-12"></lr-stat>`)) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.getAttribute('data-polarity')).to.equal('bad');
});

it('goodDirection="down" inverts polarity: the same negative trend renders data-polarity="good"', async () => {
  const el = (await fixture(
    html`<lr-stat label="x" value="1" delta-percent="-12" good-direction="down"></lr-stat>`
  )) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.getAttribute('data-polarity')).to.equal('good');
});

it('renders a rotatable chevron icon for up/down trend, and a plain en dash for flat trend', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5"></lr-stat>`)) as LyraStat;
  let trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.querySelector('svg') != null).to.equal(true);
  expect(trend.textContent).to.not.include('▲');

  el.deltaPercent = -5;
  await el.updateComplete;
  trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.querySelector('svg') != null).to.equal(true);
  expect(trend.textContent).to.not.include('▼');

  el.deltaPercent = 0;
  await el.updateComplete;
  trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.querySelector('svg') == null).to.equal(true);
  expect(trend.textContent).to.include('–');
});

it('rotates the trend chevron oppositely for up vs down via CSS on the wrapping part, not inline styles', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5"></lr-stat>`)) as LyraStat;
  const upSvg = el.shadowRoot!.querySelector('[part="trend"] svg') as SVGElement;
  expect(upSvg.getAttribute('style')).to.be.null;
  const upTransform = getComputedStyle(upSvg).transform;

  el.deltaPercent = -5;
  await el.updateComplete;
  const downSvg = el.shadowRoot!.querySelector('[part="trend"] svg') as SVGElement;
  expect(downSvg.getAttribute('style')).to.be.null;
  const downTransform = getComputedStyle(downSvg).transform;

  expect(upTransform).to.not.equal('none');
  expect(downTransform).to.not.equal('none');
  expect(upTransform).to.not.equal(downTransform);
});

it('uses the --lr-space-xs token for the trend chip gap', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5"></lr-stat>`)) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
  expect(getComputedStyle(trend).gap).to.equal('4px');
});

it('omits data-polarity for a flat (zero) trend', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="0"></lr-stat>`)) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.hasAttribute('data-polarity')).to.be.false;
});

it('lets each headline value variant color be rethemed independently', async () => {
  const el = (await fixture(html`
    <lr-stat
      label="x"
      value="1"
      style="
        --lr-stat-value-success-color: rgb(1, 2, 3);
        --lr-stat-value-warning-color: rgb(4, 5, 6);
        --lr-stat-value-danger-color: rgb(7, 8, 9);
      "
    ></lr-stat>
  `)) as LyraStat;
  const expected = new Map([
    ['success', 'rgb(1, 2, 3)'],
    ['warning', 'rgb(4, 5, 6)'],
    ['danger', 'rgb(7, 8, 9)'],
  ]);
  for (const [variant, color] of expected) {
    el.variant = variant as LyraStat['variant'];
    await el.updateComplete;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(value).color).to.equal(color);
  }
});

describe('trend pill tint decoupled from the headline value tint', () => {
  it("defaults the 'good' trend pill's color to the same shared --lr-color-success token the headline value's variant=\"success\" tint reads, byte-identical to before", async () => {
    const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5" variant="success"></lr-stat>`)) as LyraStat;
    const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(trend).color).to.equal(getComputedStyle(value).color);
  });

  it('lets --lr-stat-trend-good-color/-bg retint just the trend pill without touching the headline value\'s variant="success" color', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-stat-trend-good-color: rgb(1, 2, 3); --lr-stat-trend-good-bg: rgb(4, 5, 6);">
        <lr-stat label="x" value="1" delta-percent="5" variant="success"></lr-stat>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-stat') as LyraStat;
    const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(trend).color).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(trend).backgroundColor).to.equal('rgb(4, 5, 6)');
    // The headline value's status tint is untouched by the trend-pill-scoped override.
    expect(getComputedStyle(value).color).to.not.equal('rgb(1, 2, 3)');
  });

  it("lets --lr-stat-trend-bad-color/-bg retint just the 'bad' trend pill without touching the headline value's variant=\"danger\" color", async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-stat-trend-bad-color: rgb(7, 8, 9); --lr-stat-trend-bad-bg: rgb(11, 12, 13);">
        <lr-stat label="x" value="1" delta-percent="-5" variant="danger"></lr-stat>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-stat') as LyraStat;
    const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(trend).color).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(trend).backgroundColor).to.equal('rgb(11, 12, 13)');
    expect(getComputedStyle(value).color).to.not.equal('rgb(7, 8, 9)');
  });
});

it('reflects variant onto the host attribute and gives each variant a distinct value color', async () => {
  const neutral = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  expect(neutral.getAttribute('variant')).to.equal('neutral');
  const neutralColor = getComputedStyle(neutral.shadowRoot!.querySelector('[part="value"]')!).color;

  const success = (await fixture(html`<lr-stat label="x" value="1" variant="success"></lr-stat>`)) as LyraStat;
  expect(success.getAttribute('variant')).to.equal('success');
  const successColor = getComputedStyle(success.shadowRoot!.querySelector('[part="value"]')!).color;
  expect(successColor).to.not.equal(neutralColor);

  const warning = (await fixture(html`<lr-stat label="x" value="1" variant="warning"></lr-stat>`)) as LyraStat;
  expect(warning.getAttribute('variant')).to.equal('warning');
  const warningColor = getComputedStyle(warning.shadowRoot!.querySelector('[part="value"]')!).color;
  expect(warningColor).to.not.equal(neutralColor);
  expect(warningColor).to.not.equal(successColor);

  const danger = (await fixture(html`<lr-stat label="x" value="1" variant="danger"></lr-stat>`)) as LyraStat;
  expect(danger.getAttribute('variant')).to.equal('danger');
  const dangerColor = getComputedStyle(danger.shadowRoot!.querySelector('[part="value"]')!).color;
  expect(dangerColor).to.not.equal(neutralColor);
  expect(dangerColor).to.not.equal(successColor);
  expect(dangerColor).to.not.equal(warningColor);
});

it('reacts to icon and caption content added or removed after initial mount (slotchange)', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
  const caption = el.shadowRoot!.querySelector('[part="caption"]') as HTMLElement;
  expect(icon.hasAttribute('hidden')).to.be.true;
  expect(caption.hasAttribute('hidden')).to.be.true;

  const iconSlot = el.shadowRoot!.querySelector('slot[name="start"]') as HTMLSlotElement;
  const captionSlot = el.shadowRoot!.querySelector('slot[name="caption"]') as HTMLSlotElement;

  let slotChanged = oneEvent(iconSlot, 'slotchange');
  const iconEl = document.createElement('span');
  iconEl.slot = 'start';
  iconEl.textContent = 'icon';
  el.appendChild(iconEl);
  await slotChanged;
  await el.updateComplete;
  expect(icon.hasAttribute('hidden')).to.be.false;

  slotChanged = oneEvent(captionSlot, 'slotchange');
  const captionEl = document.createElement('span');
  captionEl.slot = 'caption';
  captionEl.textContent = 'caption';
  el.appendChild(captionEl);
  await slotChanged;
  await el.updateComplete;
  expect(caption.hasAttribute('hidden')).to.be.false;

  slotChanged = oneEvent(iconSlot, 'slotchange');
  el.removeChild(iconEl);
  await slotChanged;
  await el.updateComplete;
  expect(icon.hasAttribute('hidden')).to.be.true;

  slotChanged = oneEvent(captionSlot, 'slotchange');
  el.removeChild(captionEl);
  await slotChanged;
  await el.updateComplete;
  expect(caption.hasAttribute('hidden')).to.be.true;
});

it('announces trend direction and good/bad polarity as sr-only text, since the icon rotation and color are not perceivable by screen readers', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="-12"></lr-stat>`)) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  const srOnly = trend.querySelector('.sr-only')!;
  expect(srOnly.textContent).to.equal('decreased 12%, bad');

  el.goodDirection = 'down';
  await el.updateComplete;
  expect(trend.querySelector('.sr-only')!.textContent).to.equal('decreased 12%, good');

  el.deltaPercent = 0;
  await el.updateComplete;
  expect(trend.querySelector('.sr-only')!.textContent).to.equal('unchanged');
});

it('interpolates the trend value into a locale override instead of concatenating raw text, so word order can differ from English', async () => {
  // Regression test: trendIncreased/trendDecreased used to be JS-concatenated
  // with a raw number ("increased" + " " + "12" + "%"), which silently broke
  // for any locale whose word order differs from English. A `.strings`
  // override with the `{value}` placeholder moved to the front proves the
  // number is actually interpolated via the localize() `values` argument,
  // not just appended after a fixed English word.
  const el = (await fixture(
    html`<lr-stat
      label="x"
      value="1"
      delta-percent="12"
      .strings=${{
        statTrendIncreased: '{value} de plus',
        statTrendGood: '',
        statTrendAnnouncement: '{trend}{polarity}',
      }}
    ></lr-stat>`
  )) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  expect(trend.querySelector('.sr-only')!.textContent).to.equal('12% de plus');
});

it('formats the trend as a locale-aware percentage in both visible and announced text', async () => {
  const el = (await fixture(html`<lr-stat lang="de-DE" label="x" value="1" delta-percent="12.5"></lr-stat>`)) as LyraStat;
  const trend = el.shadowRoot!.querySelector('[part="trend"]')!;
  const expectedPercent = new Intl.NumberFormat('de-DE', {
    style: 'percent',
    maximumFractionDigits: 20,
  }).format(0.125);

  expect(trend.querySelector('[aria-hidden="true"]')!.textContent).to.contain(expectedPercent);
  expect(trend.querySelector('.sr-only')!.textContent).to.contain(expectedPercent);
});

it('localizes the full trend announcement so direction and polarity can be reordered', async () => {
  const el = (await fixture(
    html`<lr-stat
      label="x"
      value="1"
      delta-percent="12"
      .strings=${{
        statTrendIncreased: '{value} higher',
        statTrendGood: 'favorable',
        statTrendAnnouncement: '[{polarity}] {trend}',
      }}
    ></lr-stat>`
  )) as LyraStat;

  expect(el.shadowRoot!.querySelector('[part="trend"] .sr-only')!.textContent).to.equal('[favorable] 12% higher');
});

it('contains long unbroken content inside a 320px allocation', async () => {
  const long = 'x'.repeat(300);
  const wrapper = await fixture(html`
    <div style="inline-size: 320px">
      <lr-stat
        style="inline-size: 100%"
        label=${long}
        value=${long}
        unit=${long}
        sub=${long}
        caption=${long}
        .rows=${[{ label: long, value: long }]}
      ></lr-stat>
    </div>
  `);
  const el = wrapper.querySelector('lr-stat') as LyraStat;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  expect(el.getBoundingClientRect().width).to.be.at.most(320);
  expect(base.scrollWidth).to.be.at.most(base.clientWidth);
});

it('collapses the spark part when no spark content is slotted', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const spark = el.shadowRoot!.querySelector('[part="spark"]') as HTMLElement;
  expect(spark.hasAttribute('hidden')).to.be.true;
});

it('does not collapse the spark part when spark content is slotted', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"><span slot="spark">spark</span></lr-stat>`)) as LyraStat;
  const spark = el.shadowRoot!.querySelector('[part="spark"]') as HTMLElement;
  expect(spark.hasAttribute('hidden')).to.be.false;
});

it('reacts to spark content added or removed after initial mount (slotchange)', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const spark = el.shadowRoot!.querySelector('[part="spark"]') as HTMLElement;
  const sparkSlot = el.shadowRoot!.querySelector('slot[name="spark"]') as HTMLSlotElement;
  expect(spark.hasAttribute('hidden')).to.be.true;

  let slotChanged = oneEvent(sparkSlot, 'slotchange');
  const sparkEl = document.createElement('span');
  sparkEl.slot = 'spark';
  sparkEl.textContent = 'spark';
  el.appendChild(sparkEl);
  await slotChanged;
  await el.updateComplete;
  expect(spark.hasAttribute('hidden')).to.be.false;

  slotChanged = oneEvent(sparkSlot, 'slotchange');
  el.removeChild(sparkEl);
  await slotChanged;
  await el.updateComplete;
  expect(spark.hasAttribute('hidden')).to.be.true;
});

it('renders no rows part content when rows is empty', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const rows = el.shadowRoot!.querySelector('[part="rows"]') as HTMLElement;
  expect(rows.querySelectorAll('[part="row"]').length).to.equal(0);
  // Mirrors the spark/caption parts: an always-present-but-empty flex
  // container is still a flex item and picks up an unwanted `gap` from
  // [part='base'], so the empty state must collapse via [hidden], not just
  // omit its [part="row"] children.
  expect(rows.hasAttribute('hidden')).to.be.true;
});

it('renders a breakdown row for each label/value pair, in order', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  el.rows = [
    { label: 'Direct', value: '64%' },
    { label: 'Referral', value: '21%' },
    { label: 'Other', value: '15%' },
  ];
  await el.updateComplete;

  const rows = el.shadowRoot!.querySelector('[part="rows"]') as HTMLElement;
  expect(rows.hasAttribute('hidden')).to.be.false;
  const rowEls = el.shadowRoot!.querySelectorAll('[part="row"]');
  expect(rowEls.length).to.equal(3);
  const labels = Array.from(rowEls).map((row) => row.querySelector('[part="row-label"]')!.textContent);
  const values = Array.from(rowEls).map((row) => row.querySelector('[part="row-value"]')!.textContent);
  expect(labels).to.deep.equal(['Direct', 'Referral', 'Other']);
  expect(values).to.deep.equal(['64%', '21%', '15%']);
});

it('does not reflect rows onto an attribute', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  el.rows = [{ label: 'a', value: 'b' }];
  await el.updateComplete;
  expect(el.hasAttribute('rows')).to.be.false;
});

it('snapshots rows so caller mutation cannot bypass rendering', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const rows = [{ label: 'Direct', value: '64%' }];
  el.rows = rows;
  rows[0]!.value = 'mutated';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="row-value"]')!.textContent).to.equal('64%');
  expect(Object.isFrozen(el.rows)).to.equal(true);
  expect(Object.isFrozen(el.rows[0]!)).to.equal(true);
});

it('shows a row exact value as a title tooltip, and makes that row focusable', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  el.rows = [{ label: 'Tokens', value: '1.2K', exactValue: '1,204' }];
  await el.updateComplete;

  const rowValue = el.shadowRoot!.querySelector('[part="row-value"]') as HTMLElement;
  expect(rowValue.getAttribute('title')).to.equal('1,204');
  expect(rowValue.getAttribute('tabindex')).to.equal('0');
});

it('does not make a row focusable when that row has no exactValue', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  el.rows = [{ label: 'Direct', value: '64%' }];
  await el.updateComplete;

  const rowValue = el.shadowRoot!.querySelector('[part="row-value"]') as HTMLElement;
  expect(rowValue.hasAttribute('title')).to.be.false;
  expect(rowValue.hasAttribute('tabindex')).to.be.false;
});

it('applies the exactValue tooltip/focusability independently per row', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  el.rows = [
    { label: 'Direct', value: '64%' },
    { label: 'Tokens', value: '1.2K', exactValue: '1,204' },
    { label: 'Other', value: '15%' },
  ];
  await el.updateComplete;

  const rowValues = Array.from(el.shadowRoot!.querySelectorAll('[part="row-value"]'));
  expect(rowValues.map((el) => el.hasAttribute('title'))).to.deep.equal([false, true, false]);
  expect(rowValues.map((el) => el.hasAttribute('tabindex'))).to.deep.equal([false, true, false]);
  expect(rowValues[1]!.getAttribute('title')).to.equal('1,204');
  expect(rowValues[1]!.getAttribute('tabindex')).to.equal('0');
});

it('reflects emphasis onto the host attribute and adds an accent border to the base part', async () => {
  const plain = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  expect(plain.hasAttribute('emphasis')).to.be.false;
  const plainBase = plain.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const plainBorder = getComputedStyle(plainBase).borderInlineStartWidth;

  const emphasized = (await fixture(html`<lr-stat label="x" value="1" emphasis></lr-stat>`)) as LyraStat;
  expect(emphasized.getAttribute('emphasis')).to.equal('');
  const emphasizedBase = emphasized.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const emphasizedBorder = getComputedStyle(emphasizedBase).borderInlineStartWidth;

  expect(emphasizedBorder).to.equal('3px');
  expect(emphasizedBorder).to.not.equal(plainBorder);
});

it('colors the value with the brand accent when emphasis is set and variant is neutral', async () => {
  const neutral = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  const neutralColor = getComputedStyle(neutral.shadowRoot!.querySelector('[part="value"]')!).color;

  const emphasized = (await fixture(html`<lr-stat label="x" value="1" emphasis></lr-stat>`)) as LyraStat;
  const emphasizedColor = getComputedStyle(emphasized.shadowRoot!.querySelector('[part="value"]')!).color;

  expect(emphasizedColor).to.not.equal(neutralColor);
});

it('themes emphasis border and value independently without retinting the brand variant', async () => {
  const wrapper = await fixture(html`
    <div
      style="--lr-stat-value-brand-color:rgb(10, 11, 12); --lr-stat-emphasis-border-color:rgb(1, 2, 3); --lr-stat-emphasis-value-color:rgb(4, 5, 6)"
    >
      <lr-stat label="Emphasized" value="1" emphasis></lr-stat>
      <lr-stat label="Brand variant" value="2" variant="brand"></lr-stat>
    </div>
  `);
  const [emphasized, brand] = [...wrapper.querySelectorAll('lr-stat')] as LyraStat[];
  await emphasized!.updateComplete;
  await brand!.updateComplete;

  const emphasizedBase = emphasized!.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const emphasizedValue = emphasized!.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  const brandValue = brand!.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  expect(getComputedStyle(emphasizedBase).borderInlineStartColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(emphasizedValue).color).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(brandValue).color).to.equal('rgb(10, 11, 12)');
});

it('does not let emphasis override a non-neutral variant value color', async () => {
  const dangerOnly = (await fixture(html`<lr-stat label="x" value="1" variant="danger"></lr-stat>`)) as LyraStat;
  const dangerColor = getComputedStyle(dangerOnly.shadowRoot!.querySelector('[part="value"]')!).color;

  const dangerEmphasized = (await fixture(
    html`<lr-stat label="x" value="1" variant="danger" emphasis></lr-stat>`
  )) as LyraStat;
  const dangerEmphasizedColor = getComputedStyle(dangerEmphasized.shadowRoot!.querySelector('[part="value"]')!).color;

  expect(dangerEmphasizedColor).to.equal(dangerColor);
});

it('shows the exact value as a title tooltip on the headline value, and makes it focusable', async () => {
  const el = (await fixture(html`<lr-stat value="$1.2K" exact-value="$1,204.37"></lr-stat>`)) as LyraStat;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  expect(valueEl.getAttribute('title')).to.equal('$1,204.37');
  expect(valueEl.getAttribute('tabindex')).to.equal('0');
});

it("renders [part='value']/[part='row-value'] focus rings from the focus tokens", async () => {
  const el = (await fixture(html`
    <lr-stat data-lr-theme-scope
      value="$1.2K"
      exact-value="$1,204.37"
      style="--lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 4px"
    ></lr-stat>
  `)) as LyraStat;
  el.rows = [{ label: 'Tokens', value: '1.2K', exactValue: '1,204' }];
  await el.updateComplete;
  const targets = [
    el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!,
    el.shadowRoot!.querySelector<HTMLElement>('[part="row-value"]')!,
  ];

  for (const target of targets) {
    await sendKeys({ press: 'Tab' });
    target.focus();
    await waitUntil(() => {
      const computed = getComputedStyle(target);
      return (
        computed.outlineWidth === '6px' &&
        computed.outlineColor === 'rgb(1, 2, 3)' &&
        computed.outlineOffset === '4px'
      );
    }, `${target.getAttribute('part')} never painted its keyboard focus ring`);
  }
});

it('renders the help cursor only while an exact-value headline or row is hovered', async () => {
  const el = (await fixture(html`<lr-stat value="$1.2K" exact-value="$1,204.37"></lr-stat>`)) as LyraStat;
  el.rows = [
    { label: 'Exact', value: '1.2K', exactValue: '1,204' },
    { label: 'Rounded only', value: '900' },
  ];
  await el.updateComplete;
  const exactTargets = [
    el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!,
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row-value"]')[0]!,
  ];

  for (const target of exactTargets) {
    target.scrollIntoView({ block: 'center' });
    const rect = target.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => getComputedStyle(target).cursor === 'help');
    } finally {
      await resetMouse();
    }
  }

  const roundedOnly = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row-value"]')[1]!;
  roundedOnly.scrollIntoView({ block: 'center' });
  const rect = roundedOnly.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'move',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    // A "must not change" assertion cannot poll for its own outcome -- give the browser two frames
    // to actually process the already-dispatched pointer event before reading (see
    // test/wtr-mouse.ts's settlePointer() doc); otherwise this passes vacuously whether or not the
    // pointer ever really arrived.
    await settlePointer();
    expect(getComputedStyle(roundedOnly).cursor).to.not.equal('help');
  } finally {
    await resetMouse();
  }
});

it('associates the focusable value with its label via aria-labelledby', async () => {
  const el = (await fixture(
    html`<lr-stat label="Revenue" value="$1.2K" exact-value="$1,204.37"></lr-stat>`
  )) as LyraStat;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  const labelledBy = valueEl.getAttribute('aria-labelledby');
  expect(labelledBy).to.be.a('string').and.not.empty;
  const combinedText = labelledBy!
    .split(' ')
    .map((id) => el.shadowRoot!.getElementById(id)!.textContent!.trim())
    .join(' ');
  expect(combinedText).to.equal('Revenue $1.2K');
});

it('includes the visible unit in the focusable exact-value accessible name', async () => {
  const el = (await fixture(
    html`<lr-stat label="Latency" value="42" unit="ms" exact-value="42.03"></lr-stat>`,
  )) as LyraStat;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  const combinedText = valueEl
    .getAttribute('aria-labelledby')!
    .split(' ')
    .map((id) => el.shadowRoot!.getElementById(id)!.textContent!.trim())
    .join(' ');
  expect(combinedText).to.equal('Latency 42 ms');
});

it('does not add aria-labelledby to the value when there is no label', async () => {
  const el = (await fixture(html`<lr-stat value="42"></lr-stat>`)) as LyraStat;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  expect(valueEl.hasAttribute('aria-labelledby')).to.be.false;
});

it('associates each row value with its row label via aria-labelledby', async () => {
  const el = (await fixture(html`<lr-stat label="x" value="1"></lr-stat>`)) as LyraStat;
  el.rows = [
    { label: 'Direct', value: '64%' },
    { label: 'Referral', value: '21%' },
  ];
  await el.updateComplete;

  const rowEls = Array.from(el.shadowRoot!.querySelectorAll('[part="row"]'));
  const combined = rowEls.map((row) => {
    const rowValue = row.querySelector('[part="row-value"]') as HTMLElement;
    const labelledBy = rowValue.getAttribute('aria-labelledby')!;
    return labelledBy
      .split(' ')
      .map((id) => el.shadowRoot!.getElementById(id)!.textContent!.trim())
      .join(' ');
  });
  expect(combined).to.deep.equal(['Direct 64%', 'Referral 21%']);
});

it('does not make the value focusable when exact-value is unset', async () => {
  const el = (await fixture(html`<lr-stat value="42"></lr-stat>`)) as LyraStat;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  expect(valueEl.hasAttribute('title')).to.be.false;
  expect(valueEl.hasAttribute('tabindex')).to.be.false;
});

it('renders a sub line distinct from caption', async () => {
  const el = (await fixture(
    html`<lr-stat value="42" sub="vs. last week" caption="Updated 2h ago"></lr-stat>`
  )) as LyraStat;
  expect(el.shadowRoot!.querySelector('[part="sub"]')!.textContent!.trim()).to.equal('vs. last week');
  expect(el.shadowRoot!.querySelector('[part="caption"]')!.textContent!.trim()).to.equal('Updated 2h ago');
});

it('lets the sub slot override the sub attribute instead of concatenating both', async () => {
  const el = (await fixture(html`<lr-stat value="1" sub="attr"><span slot="sub">rich</span></lr-stat>`)) as LyraStat;
  // Same reasoning as the caption test above: the `sub` attribute's fallback
  // text lives *inside* the `<slot>` in the shadow tree, so `textContent`
  // (which walks the un-flattened shadow tree) always reports it regardless
  // of assignment — assert via the slot's real assignment instead.
  const slot = el.shadowRoot!.querySelector('slot[name="sub"]') as HTMLSlotElement;
  const assigned = slot.assignedElements({ flatten: true });
  expect(assigned.length).to.equal(1);
  expect(assigned[0]!.textContent).to.equal('rich');
});

it('hides the sub part when unset', async () => {
  const el = (await fixture(html`<lr-stat value="42"></lr-stat>`)) as LyraStat;
  expect(el.shadowRoot!.querySelector('[part="sub"]')!.hasAttribute('hidden')).to.be.true;
});

it('reflects the prose attribute', async () => {
  const el = (await fixture(html`<lr-stat prose value="Loading…"></lr-stat>`)) as LyraStat;
  expect(el.hasAttribute('prose')).to.be.true;
});

it('reflects size and leaves it unset by default', async () => {
  const el = (await fixture(html`<lr-stat size="s" value="42"></lr-stat>`)) as LyraStat;
  expect(el.getAttribute('size')).to.equal('s');
  const bare = (await fixture(html`<lr-stat value="42"></lr-stat>`)) as LyraStat;
  expect(bare.size).to.be.undefined;
  expect(bare.hasAttribute('size')).to.be.false;
});

const baseChrome = (el: LyraStat) => {
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const s = getComputedStyle(base);
  return {
    flexDirection: s.flexDirection,
    flexWrap: s.flexWrap,
    alignItems: s.alignItems,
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

it('leaves the card rendering untouched when both new axes are left unset (they default to card/vertical)', async () => {
  const markup = html`<lr-stat label="Revenue" value="12.4" unit="k€" caption="Last 30 days"></lr-stat>`;
  const implicit = (await fixture(markup)) as LyraStat;
  const explicit = (await fixture(html`<lr-stat
    label="Revenue"
    value="12.4"
    unit="k€"
    caption="Last 30 days"
    frame="card"
    orientation="vertical"
  ></lr-stat>`)) as LyraStat;

  expect(implicit.frame).to.equal('card');
  expect(implicit.orientation).to.equal('vertical');
  expect(implicit.getAttribute('frame')).to.equal('card');
  expect(implicit.getAttribute('orientation')).to.equal('vertical');

  // Explicitly restating the defaults must not change a single chrome declaration…
  expect(baseChrome(explicit)).to.deep.equal(baseChrome(implicit));
  // …and the defaults are still exactly the card chrome that shipped before these axes existed.
  const chrome = baseChrome(implicit);
  expect(chrome.flexDirection).to.equal('column');
  expect(chrome.paddingTop).to.equal('12px'); // --lr-space-m
  expect(chrome.paddingLeft).to.equal('12px');
  expect(chrome.borderTopWidth).to.equal('1px'); // --lr-border-width-thin
  expect(chrome.borderTopStyle).to.equal('solid');
  expect(chrome.rowGap).to.equal('4px'); // --lr-space-xs
  expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(implicit.shadowRoot!.querySelector('[part="base"]') as HTMLElement).blockSize).to.equal(
    getComputedStyle(explicit.shadowRoot!.querySelector('[part="base"]') as HTMLElement).blockSize
  );
});

it('retints the resting tile through --lr-stat-bg', async () => {
  const el = (await fixture(
    html`<lr-stat label="Revenue" value="12.4" style="--lr-stat-bg: rgb(1, 2, 3)"></lr-stat>`
  )) as LyraStat;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).backgroundColor).to.equal('rgb(1, 2, 3)');
});

it('leaves the resting tile on the shared surface token when --lr-stat-bg is unset', async () => {
  const el = (await fixture(
    html`<lr-stat data-lr-theme-scope label="Revenue" value="12.4" style="--lr-color-surface: rgb(4, 5, 6)"></lr-stat>`
  )) as LyraStat;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('keeps frame="plain" transparent regardless of --lr-stat-bg', async () => {
  const el = (await fixture(
    html`<lr-stat frame="plain" label="Revenue" value="12.4" style="--lr-stat-bg: rgb(1, 2, 3)"></lr-stat>`
  )) as LyraStat;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
});

it('drops border, background, padding and the block-size stretch under frame="plain"', async () => {
  const el = (await fixture(html`<lr-stat
    frame="plain"
    label="Revenue"
    value="12.4"
    unit="k€"
    caption="Last 30 days"
  ></lr-stat>`)) as LyraStat;
  expect(el.getAttribute('frame')).to.equal('plain');

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const s = getComputedStyle(base);
  expect(s.borderTopWidth).to.equal('0px');
  expect(s.borderInlineStartWidth).to.equal('0px');
  expect(s.borderTopLeftRadius).to.equal('0px');
  expect(s.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(s.paddingTop).to.equal('0px');
  expect(s.paddingLeft).to.equal('0px');

  // block-size: 100% is card-only: a chrome-less stat sits inline and must not stretch to fill an
  // arbitrarily tall parent.
  el.style.blockSize = '200px';
  await el.updateComplete;
  expect(getComputedStyle(base).blockSize).to.not.equal('200px');
});

it('lets plain win over the small size density when both are set (equal specificity, source order decides)', async () => {
  const el = (await fixture(html`<lr-stat size="s" frame="plain" label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  const s = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
  expect(s.paddingTop).to.equal('0px');
  expect(s.paddingLeft).to.equal('0px');
  expect(s.borderTopWidth).to.equal('0px');
});

describe('--lr-stat-padding / --lr-stat-gap cssprops', () => {
  it('keeps the pre-existing card, compact-density, and plain padding/gap when unset', async () => {
    const card = (await fixture(
      html`<lr-stat label="Revenue" value="12.4"></lr-stat>`
    )) as LyraStat;
    const compact = (await fixture(
      html`<lr-stat size="s" label="Revenue" value="12.4"></lr-stat>`
    )) as LyraStat;
    const plain = (await fixture(
      html`<lr-stat frame="plain" label="Revenue" value="12.4"></lr-stat>`
    )) as LyraStat;
    const cardBase = getComputedStyle(
      card.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const compactBase = getComputedStyle(
      compact.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const plainBase = getComputedStyle(
      plain.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );

    expect(cardBase.paddingTop).to.equal('12px'); // --lr-space-m
    expect(cardBase.rowGap).to.equal('4px'); // --lr-space-xs
    expect(compactBase.paddingTop).to.equal('8px'); // --lr-space-s
    expect(compactBase.rowGap).to.equal('2px'); // --lr-size-0-125rem
    expect(plainBase.paddingTop).to.equal('0px');
  });

  it('reaches both the unlinked base and the linked-card content wrapper identically', async () => {
    const unlinked = (await fixture(html`
      <lr-stat
        style="--lr-stat-padding: 20px; --lr-stat-gap: 6px;"
        label="Revenue"
        value="12.4"
      ></lr-stat>
    `)) as LyraStat;
    const linked = (await fixture(html`
      <lr-stat
        style="--lr-stat-padding: 20px; --lr-stat-gap: 6px;"
        label="Revenue"
        value="12.4"
        href="/revenue"
      ></lr-stat>
    `)) as LyraStat;
    const unlinkedBase = getComputedStyle(
      unlinked.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const linkedContent = getComputedStyle(
      linked.shadowRoot!.querySelector('.linked-content') as HTMLElement
    );

    expect(unlinkedBase.paddingTop).to.equal('20px');
    expect(unlinkedBase.rowGap).to.equal('6px');
    expect(linkedContent.paddingTop).to.equal('20px');
    expect(linkedContent.rowGap).to.equal('6px');
  });

  it('overrides compact-density and plain padding/gap through the same property', async () => {
    const compact = (await fixture(html`
      <lr-stat
        size="s"
        style="--lr-stat-padding: 20px; --lr-stat-gap: 6px;"
        label="Revenue"
        value="12.4"
      ></lr-stat>
    `)) as LyraStat;
    const plain = (await fixture(html`
      <lr-stat
        frame="plain"
        style="--lr-stat-padding: 20px;"
        label="Revenue"
        value="12.4"
      ></lr-stat>
    `)) as LyraStat;
    const compactBase = getComputedStyle(
      compact.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const plainBase = getComputedStyle(
      plain.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );

    expect(compactBase.paddingTop).to.equal('20px');
    expect(compactBase.rowGap).to.equal('6px');
    expect(plainBase.paddingTop).to.equal('20px');
  });
});

it('gives a linked plain stat a rendered text-underline hover/focus affordance, since it has no border to shift', async () => {
  const el = (await fixture(html`
    <lr-stat frame="plain" label="Memories" value="128" href="/memories"></lr-stat>
  `)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  const value = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!;
  try {
    // sendMouse() resolves once the synthesized command completes, not once the browser has
    // actually applied the resulting :hover state -- land the pointer with hoverUntilMatched() and
    // poll the RENDERED result with waitUntil (see test/wtr-mouse.ts), rather than reading a
    // hover-dependent computed style straight after a single move. The rule is
    // `.linked-shell:hover .linked-content [part='value']` -- `.linked-content` (and so
    // `[part="value"]`, which has no `title` here) is `pointer-events: none`, so the anchor itself
    // (the actual hit-testable element) is what must receive hover, not `value`.
    await hoverUntilMatched(anchor, 'the linked anchor receives hover');
    await waitUntil(
      () => getComputedStyle(value).textDecorationLine.includes('underline'),
      'hover must render the underline affordance',
    );
    expect(getComputedStyle(anchor).boxShadow).to.equal('none');
  } finally {
    await resetMouse();
  }

  anchor.focus();
  expect(getComputedStyle(value).textDecorationLine).to.contain('underline');
});

it('inherits linked hover/pressed hooks while direct host values still win', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope
      style="--lr-transition-fast: 0s; --lr-stat-link-hover-border-color: rgb(1, 2, 3); --lr-stat-link-active-bg: rgb(4, 5, 6)"
    >
      <lr-stat label="Memories" value="128" href="#memory-inventory"></lr-stat>
    </div>
  `);
  const el = wrapper.querySelector('lr-stat') as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  anchor.addEventListener('click', (event) => event.preventDefault());
  const rect = anchor.getBoundingClientRect();
  const position: [number, number] = [
    Math.round(rect.left + rect.width / 2),
    Math.round(rect.top + rect.height / 2),
  ];

  try {
    await sendMouse({ type: 'move', position });
    await waitUntil(() => getComputedStyle(anchor).borderTopColor === 'rgb(1, 2, 3)');

    el.style.setProperty('--lr-stat-link-hover-border-color', 'rgb(7, 8, 9)');
    await waitUntil(() => getComputedStyle(anchor).borderTopColor === 'rgb(7, 8, 9)');

    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(anchor).backgroundColor === 'rgb(4, 5, 6)');
    el.style.setProperty('--lr-stat-link-active-bg', 'rgb(10, 11, 12)');
    await waitUntil(() => getComputedStyle(anchor).backgroundColor === 'rgb(10, 11, 12)');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('shifts the linked tile border while the pointer rests on hit-testable slotted content', async () => {
  const el = (await fixture(html`<lr-stat data-lr-theme-scope
    label="Memories"
    value="128"
    href="#memory-inventory"
    style="--lr-transition-fast: 0s; --lr-color-border: rgb(4, 5, 6); --lr-stat-link-hover-border-color: rgb(1, 2, 3)"
    ><span slot="sub">Details</span></lr-stat
  >`)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  const sub = el.querySelector<HTMLElement>('[slot="sub"]')!;
  expect(getComputedStyle(anchor).borderTopColor, 'resting border').to.equal('rgb(4, 5, 6)');
  try {
    // A public slot re-enables hit testing, so the pointer hovers the slotted span and the shared
    // shell -- never the stretched anchor, which is the shell's other child. Only the
    // .linked-shell:hover branch of the hover rule can reach the tile here.
    await hoverUntilMatched(sub, 'the slotted content receives hover');
    expect(anchor.matches(':hover'), 'anchor itself is not hovered').to.be.false;
    await waitUntil(
      () => getComputedStyle(anchor).borderTopColor === 'rgb(1, 2, 3)',
      'hovering slotted content must shift the tile border like hovering the tile itself',
    );
  } finally {
    await resetMouse();
  }
});

it('keeps a linked plain stat shadow-free while the pointer rests on slotted content', async () => {
  const el = (await fixture(html`<lr-stat data-lr-theme-scope
    frame="plain"
    label="Memories"
    value="128"
    href="#memory-inventory"
    style="--lr-transition-fast: 0s"
    ><span slot="sub">Details</span></lr-stat
  >`)) as LyraStat;
  const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
  const value = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!;
  const sub = el.querySelector<HTMLElement>('[slot="sub"]')!;
  try {
    await hoverUntilMatched(sub, 'the slotted content receives hover');
    // The shell-hover underline proves the hover state landed before the shadow is read.
    await waitUntil(
      () => getComputedStyle(value).textDecorationLine.includes('underline'),
      'shell hover must render the plain underline affordance',
    );
    expect(getComputedStyle(anchor).boxShadow).to.equal('none');
  } finally {
    await resetMouse();
  }
});

it('keeps the focus ring on a linked plain stat (an outline needs no border)', async () => {
  const el = (await fixture(html`<lr-stat data-lr-theme-scope
    frame="plain"
    label="Memories"
    value="128"
    href="/memories"
    style="--lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 4px"
  ></lr-stat>`)) as LyraStat;
  expect(el.frame).to.equal('plain');
  const anchor = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
  expect(anchor.localName).to.equal('a');
  await sendKeys({ press: 'Tab' });
  anchor.focus();
  await waitUntil(() => {
    const computed = getComputedStyle(anchor);
    return (
      computed.outlineWidth === '6px' &&
      computed.outlineColor === 'rgb(1, 2, 3)' &&
      computed.outlineOffset === '4px'
    );
  }, 'the linked plain stat never painted its keyboard focus ring');
});

it('puts value, unit and caption on one baseline row under orientation="horizontal"', async () => {
  const el = (await fixture(html`<lr-stat
    orientation="horizontal"
    value="87"
    unit="/100"
    caption="42 of 48 clean"
  ></lr-stat>`)) as LyraStat;
  expect(el.getAttribute('orientation')).to.equal('horizontal');

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const s = getComputedStyle(base);
  expect(s.flexDirection).to.equal('row');
  expect(s.alignItems).to.equal('baseline');

  const valueRow = el.shadowRoot!.querySelector('[part="value-row"]') as HTMLElement;
  const unit = el.shadowRoot!.querySelector('[part="unit"]') as HTMLElement;
  const caption = el.shadowRoot!.querySelector('[part="caption"]') as HTMLElement;
  const valueRect = valueRow.getBoundingClientRect();
  const unitRect = unit.getBoundingClientRect();
  const captionRect = caption.getBoundingClientRect();

  // Same row: they overlap vertically and the caption sits after the value inline-wise.
  expect(unitRect.top).to.be.lessThan(valueRect.bottom);
  expect(captionRect.top).to.be.lessThan(valueRect.bottom);
  expect(valueRect.top).to.be.lessThan(captionRect.bottom);
  expect(captionRect.left).to.be.greaterThanOrEqual(valueRect.right);
});

it('keeps rows and spark stacked on their own line beneath the horizontal row', async () => {
  const el = (await fixture(html`<lr-stat orientation="horizontal" value="87" unit="/100" caption="42 of 48 clean"
    ><span slot="spark">spark</span></lr-stat
  >`)) as LyraStat;
  el.rows = [
    { label: 'Direct', value: '64%' },
    { label: 'Referral', value: '21%' },
  ];
  await el.updateComplete;

  const valueRect = (el.shadowRoot!.querySelector('[part="value-row"]') as HTMLElement).getBoundingClientRect();
  const spark = el.shadowRoot!.querySelector('[part="spark"]') as HTMLElement;
  const rows = el.shadowRoot!.querySelector('[part="rows"]') as HTMLElement;
  expect(spark.hasAttribute('hidden')).to.be.false;
  expect(rows.hasAttribute('hidden')).to.be.false;
  // They are forced onto their own full-width line rather than sharing the baseline row.
  expect(getComputedStyle(spark).flexBasis).to.equal('100%');
  expect(getComputedStyle(rows).flexBasis).to.equal('100%');
  expect(spark.getBoundingClientRect().top).to.be.greaterThanOrEqual(valueRect.bottom);
  expect(rows.getBoundingClientRect().top).to.be.greaterThanOrEqual(spark.getBoundingClientRect().bottom);
});

it('keeps prose\'s hidden unit hidden under orientation="horizontal"', async () => {
  const el = (await fixture(html`<lr-stat
    orientation="horizontal"
    prose
    label="Status"
    value="Waiting for the next sync…"
    caption="Updated 2h ago"
  ></lr-stat>`)) as LyraStat;
  const unit = el.shadowRoot!.querySelector('[part="unit"]') as HTMLElement;
  expect(getComputedStyle(unit).display).to.equal('none');

  const valueRect = (el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).getBoundingClientRect();
  const captionRect = (el.shadowRoot!.querySelector('[part="caption"]') as HTMLElement).getBoundingClientRect();
  expect(captionRect.top).to.be.lessThan(valueRect.bottom);
  expect(captionRect.left).to.be.greaterThanOrEqual(valueRect.right);
});

it('hides the label part only when label is empty, and never when it is set', async () => {
  const empty = (await fixture(html`<lr-stat value="87" unit="/100"></lr-stat>`)) as LyraStat;
  const emptyLabel = empty.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(emptyLabel.hasAttribute('hidden')).to.be.true;
  expect(getComputedStyle(emptyLabel).display).to.equal('none');

  const labelled = (await fixture(html`<lr-stat label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  const label = labelled.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hasAttribute('hidden')).to.be.false;
  expect(getComputedStyle(label).display).to.not.equal('none');
});

it('keeps aria-labelledby resolving to the visible label once a label is set after mount', async () => {
  const el = (await fixture(html`<lr-stat value="$1.2K" exact-value="$1,204.37"></lr-stat>`)) as LyraStat;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
  expect(valueEl.hasAttribute('aria-labelledby')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.be.true;

  el.label = 'Revenue';
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hasAttribute('hidden')).to.be.false;
  const labelledBy = valueEl.getAttribute('aria-labelledby')!;
  expect(labelledBy).to.be.a('string').and.not.empty;
  const combinedText = labelledBy
    .split(' ')
    .map((id) => el.shadowRoot!.getElementById(id)!.textContent!.trim())
    .join(' ');
  expect(combinedText).to.equal('Revenue $1.2K');
});

it("drops emphasis's accent edge under plain (it is card chrome) while keeping its brand value tint", async () => {
  const el = (await fixture(html`<lr-stat frame="plain" emphasis label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).borderInlineStartWidth).to.equal('0px');

  const cardNeutral = (await fixture(html`<lr-stat label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="value"]')!).color).to.not.equal(
    getComputedStyle(cardNeutral.shadowRoot!.querySelector('[part="value"]')!).color
  );
});

it('is accessible in the populated plain/horizontal state', async () => {
  const el = (await fixture(html`<lr-stat
    frame="plain"
    orientation="horizontal"
    label="Checks"
    value="87"
    unit="/100"
    exact-value="87 of 100"
    delta-percent="4.2"
    sub="vs. last run"
    caption="42 of 48 clean"
  ></lr-stat>`)) as LyraStat;
  el.rows = [
    { label: 'Direct', value: '64%' },
    { label: 'Referral', value: '21%', exactValue: '21.4%' },
  ];
  await el.updateComplete;

  // Prove the state actually rendered before asserting on it.
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).flexDirection).to.equal('row');
  expect(getComputedStyle(base).borderTopWidth).to.equal('0px');
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(2);
  expect(el.shadowRoot!.querySelector('[part="trend"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.be.false;

  await expect(el).to.be.accessible();
});

it('calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in', async () => {
  await assertCallsBaseWillUpdate('lr-stat', async () =>
    (await fixture(html`<lr-stat label="Revenue" value="12.4"></lr-stat>`)) as LyraStat
  );
});

it('tints the headline value with the brand tone under variant="brand"', async () => {
  const neutral = (await fixture(html`<lr-stat label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  const brand = (await fixture(html`<lr-stat variant="brand" label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  // `emphasis` on a neutral stat already paints [part='value'] with --lr-color-brand, so it pins
  // the new variant to the same *resolved* token rather than to a literal colour string that a
  // palette regeneration would invalidate.
  const emphasized = (await fixture(html`<lr-stat emphasis label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  const valueColor = (el: LyraStat) =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).color;

  expect(brand.variant).to.equal('brand');
  expect(brand.getAttribute('variant')).to.equal('brand');
  expect(valueColor(brand)).to.not.equal(valueColor(neutral));
  expect(valueColor(brand)).to.equal(valueColor(emphasized));
});

it('lets --lr-stat-value-brand-color retint just the brand headline, like its success/warning/danger siblings', async () => {
  const el = (await fixture(html`<lr-stat variant="brand" label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  el.style.setProperty('--lr-stat-value-brand-color', 'rgb(1, 2, 3)');
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).color).to.equal(
    'rgb(1, 2, 3)'
  );
});

it('keeps card chrome under frame="card" and drops it under frame="plain"', async () => {
  const card = (await fixture(html`<lr-stat frame="card" label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  const plain = (await fixture(html`<lr-stat frame="plain" label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;

  expect(card.frame).to.equal('card');
  expect(plain.frame).to.equal('plain');
  expect(plain.getAttribute('frame')).to.equal('plain');

  const cardChrome = baseChrome(card);
  expect(cardChrome.borderTopWidth).to.equal('1px');
  expect(cardChrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

  const plainChrome = baseChrome(plain);
  expect(plainChrome.borderTopWidth).to.equal('0px');
  expect(plainChrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(plainChrome.paddingTop).to.equal('0px');
  expect(plainChrome.borderTopLeftRadius).to.equal('0px');
});

it('no longer answers to the pre-8.0.0 appearance attribute — frame replaced it outright', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  let legacy: LyraStat;
  try {
    legacy = (await fixture(html`<lr-stat appearance="plain" label="Revenue" value="12.4"></lr-stat>`)) as LyraStat;
  } finally {
    console.warn = originalWarn;
  }
  expect(legacy.frame).to.equal('card');
  const chrome = baseChrome(legacy);
  expect(chrome.borderTopWidth).to.equal('1px');
  expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
});

// A passive tile's edge is decorative; a linked tile's edge is its only visible boundary at rest
// (WCAG 2.2 SC 1.4.11), so only the passive tile moves to the subtle tier.
it('rests a passive tile on the subtle tier and a linked tile on the control tier', async () => {
  const themed = '--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(7, 8, 9)';
  const passive = (await fixture(html`<lr-stat label="Memories" value="128" data-lr-theme-scope style=${themed}></lr-stat>`)) as LyraStat;
  const linked = (await fixture(html`<lr-stat label="Memories" value="128" href="/memories" data-lr-theme-scope style=${themed}></lr-stat>`)) as LyraStat;
  const edge = (el: LyraStat): string => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!).borderTopColor;
  expect(edge(passive)).to.equal('rgb(7, 8, 9)');
  expect(edge(linked)).to.equal('rgb(10, 20, 30)');
});


describe('size density', () => {
  const chrome = (el: LyraStat): string[] => {
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    return [base.paddingTop, base.paddingLeft, base.rowGap];
  };

  it('treats the smaller size steps and the small alias as the small size density, and m and above as the default', async () => {
    for (const size of ['2xs', 'xs', 's', 'small']) {
      const el = (await fixture(html`<lr-stat size=${size} value="1"></lr-stat>`)) as LyraStat;
      expect(chrome(el)[0], size).to.equal('8px');
    }
    for (const size of ['m', 'medium', 'l', 'xl']) {
      const el = (await fixture(html`<lr-stat size=${size} value="1"></lr-stat>`)) as LyraStat;
      expect(chrome(el)[0], size).to.equal('12px');
    }
  });

  it('preserves plain-frame padding and horizontal column gap at small size', async () => {
    const columnGap = (el: LyraStat): string =>
      getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).columnGap;
    const plain = await fixture<LyraStat>(html`<lr-stat size="s" frame="plain" value="1"></lr-stat>`);
    const row = await fixture<LyraStat>(html`<lr-stat size="s" orientation="horizontal" value="1"></lr-stat>`);
    expect(chrome(plain)[0]).to.equal('0px');
    expect(columnGap(row)).to.equal('8px');
  });

  it('writes no compact attribute when size changes', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat size="xs" value="1"></lr-stat>`);
    el.size = 'l';
    await el.updateComplete;
    expect(el.hasAttribute('compact')).to.be.false;
  });
});

/** True when the text node's first `head` characters paint left of the rest (left-to-right reading order). */
function paintsHeadFirst(host: Element, text: string, head: number): boolean {
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && node.textContent !== text) node = walker.nextNode();
  if (!node) return false;
  const a = document.createRange();
  a.setStart(node, 0);
  a.setEnd(node, head);
  const b = document.createRange();
  b.setStart(node, head);
  b.setEnd(node, text.length);
  return a.getBoundingClientRect().left < b.getBoundingClientRect().left;
}

it('keeps number-first value and row values in reading order under dir="rtl"', async () => {
  const wrap = (await fixture(html`
    <div dir="rtl">
      <lr-stat label="Throughput" value="2.4 MiB/s" .rows=${[{ label: 'x', value: '-12' }]}></lr-stat>
    </div>
  `)) as HTMLElement;
  const stat = wrap.querySelector('lr-stat') as LyraStat;
  await stat.updateComplete;
  expect(paintsHeadFirst(stat.shadowRoot!.querySelector('[part="value"]')!, '2.4 MiB/s', 3)).to.equal(true);
  expect(paintsHeadFirst(stat.shadowRoot!.querySelector('[part="row-value"]')!, '-12', 1)).to.equal(true);
});

describe('.strings overrides (every localize() key)', () => {
  // `<lr-stat>` localizes 7 keys; each marker must reach the trend announcement or the limit notice.
  const markers = {
    statTrendAnnouncement: 'ST-ANNOUNCE {trend} / {polarity}',
    statTrendIncreased: 'ST-UP {value}',
    statTrendDecreased: 'ST-DOWN {value}',
    statTrendGood: 'ST-GOOD',
    statTrendBad: 'ST-BAD',
    trendUnchanged: 'ST-FLAT',
    statRowsInputLimit: 'ST-LIMIT {count}/{total}',
  };
  const announced = (el: LyraStat) => el.shadowRoot!.querySelector('[part="trend"] .sr-only')!.textContent!.trim();

  it('routes every trend key, with its placeholders, into the announced trend text', async () => {
    const el = await fixture<LyraStat>(
      html`<lr-stat label="x" value="1" delta-percent="12" .strings=${markers}></lr-stat>`,
    );
    expect(announced(el)).to.equal('ST-ANNOUNCE ST-UP 12% / ST-GOOD');
    el.deltaPercent = -12;
    await el.updateComplete;
    expect(announced(el)).to.equal('ST-ANNOUNCE ST-DOWN 12% / ST-BAD');
    el.deltaPercent = 0;
    await el.updateComplete;
    expect(announced(el)).to.equal('ST-FLAT');
  });

  it('routes statRowsInputLimit, with {count}/{total}, into the limit notice', async () => {
    expectDevWarning('lyra-collection-truncated:lr-stat:rows');
    const el = await fixture<LyraStat>(html`<lr-stat value="1" .strings=${markers}></lr-stat>`);
    el.rows = Array.from({ length: 10_001 }, (_, index) => ({ label: String(index), value: '1' }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent!.trim()).to.equal('ST-LIMIT 10,000/10,001');
  });
});

it('isolates the caller label under an RTL host', async () => {
  const el = (await fixture(html`<lr-stat dir="rtl" label="C++ (beta)" value="3"></lr-stat>`)) as LyraStat;
  const node = el.shadowRoot!.querySelector('[part="label"] > bdi');
  expect(node ? `${node.getAttribute('dir')}:${node.textContent}` : null).to.equal('auto:C++ (beta)');
});

describe('icon chip box, value letter-spacing and rows gap tokens', () => {
  const glyph = html`<span slot="start" style="display:inline-block;inline-size:16px;block-size:16px"></span>`;
  const rows = [{ label: 'North', value: '1' }, { label: 'South', value: '2' }];

  it('sizes the icon chip box from --lr-stat-icon-box-size and centers the glyph in it', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Load" value="12"
      style="--lr-stat-icon-box-size: 40px; --lr-stat-icon-padding: 4px">${glyph}</lr-stat>`);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!.getBoundingClientRect();
    const inner = el.querySelector<HTMLElement>('[slot="start"]')!.getBoundingClientRect();
    expect([chip.width, chip.height]).to.deep.equal([40, 40]);
    expect(Math.abs(inner.left + inner.width / 2 - (chip.left + chip.width / 2))).to.be.below(1);
    // The glyph's line box is what centres, so an inline glyph sits on its baseline inside it.
    expect(inner.top).to.be.at.least(chip.top);
    expect(inner.bottom).to.be.at.most(chip.bottom);
    expect(Math.abs(inner.top + inner.height / 2 - (chip.top + chip.height / 2))).to.be.below(5);
  });

  it('leaves the icon chip hugging its glyph while --lr-stat-icon-box-size is unset', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Load" value="12">${glyph}</lr-stat>`);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!;
    expect(chip.getBoundingClientRect().width).to.equal(16);
  });

  it('applies --lr-stat-value-letter-spacing to the headline value, normal while unset', async () => {
    const plain = await fixture<LyraStat>(html`<lr-stat label="Load" value="12"></lr-stat>`);
    const value = (el: LyraStat) => getComputedStyle(el.shadowRoot!.querySelector('[part="value"]')!).letterSpacing;
    expect(value(plain)).to.equal('normal');
    const spaced = await fixture<LyraStat>(html`<lr-stat label="Load" value="12" style="--lr-stat-value-letter-spacing: 2px"></lr-stat>`);
    expect(value(spaced)).to.equal('2px');
  });

  it('spaces breakdown rows by --lr-stat-rows-gap, 0.125rem while unset', async () => {
    const gap = (el: LyraStat) => getComputedStyle(el.shadowRoot!.querySelector('[part="rows"]')!).rowGap;
    const plain = await fixture<LyraStat>(html`<lr-stat label="Load" value="12" .rows=${rows}></lr-stat>`);
    expect(gap(plain)).to.equal('2px');
    const spaced = await fixture<LyraStat>(html`<lr-stat label="Load" value="12" .rows=${rows} style="--lr-stat-rows-gap: 10px"></lr-stat>`);
    expect(gap(spaced)).to.equal('10px');
  });
});

it('colours a neutral headline from --lr-stat-value-color while variants keep their own token', async () => {
  const value = (el: LyraStat) => getComputedStyle(el.shadowRoot!.querySelector('[part="value"]')!).color;
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-stat label="A" value="1"></lr-stat>
    <lr-stat label="B" value="2" style="--lr-stat-value-color: rgb(10, 20, 30)"></lr-stat>
    <lr-stat label="C" value="3" variant="danger" style="--lr-stat-value-color: rgb(10, 20, 30); --lr-stat-value-danger-color: rgb(40, 50, 60)"></lr-stat>
  </div>`);
  const stats = [...wrapper.querySelectorAll<LyraStat>('lr-stat')];
  await Promise.all(stats.map((stat) => stat.updateComplete));
  // Unset, the value inherits the host's own text colour.
  expect(JSON.stringify(stats.map(value))).to.equal(JSON.stringify([getComputedStyle(stats[0]!).color, 'rgb(10, 20, 30)', 'rgb(40, 50, 60)']));
});

it('aligns the value row and sets the value line height and margin from tokens, keeping defaults unset', async () => {
  const read = (el: LyraStat) => {
    const row = getComputedStyle(el.shadowRoot!.querySelector('[part="value-row"]')!);
    const value = getComputedStyle(el.shadowRoot!.querySelector('[part="value"]')!);
    return [row.alignItems, value.marginInlineStart, value.lineHeight];
  };
  const plain = await fixture<LyraStat>(html`<lr-stat label="A" value="1" unit="ms"></lr-stat>`);
  const defaults = read(plain);
  expect(defaults.slice(0, 2)).to.deep.equal(['baseline', '0px']);
  const tuned = await fixture<LyraStat>(html`<lr-stat label="A" value="1" unit="ms"
    style="--lr-stat-value-row-align: center; --lr-stat-value-margin: 0 4px; --lr-stat-value-line-height: 30px"></lr-stat>`);
  expect(read(tuned)).to.deep.equal(['center', '4px', '30px']);
});

describe('closed-set normalization', () => {
  it('keeps a positive trend good when good-direction is removed or set to an unsupported value', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="12" delta-percent="12" good-direction="down"></lr-stat>`);
    const trend = () => el.shadowRoot!.querySelector('[part="trend"]')!;
    expect(trend().getAttribute('data-polarity')).to.equal('bad');
    el.removeAttribute('good-direction');
    await el.updateComplete;
    expect(el.goodDirection).to.equal('up');
    expect(trend().getAttribute('data-polarity')).to.equal('good');
    el.goodDirection = 'sideways' as never;
    await el.updateComplete;
    expect(el.goodDirection).to.equal('up');
    expect(trend().getAttribute('data-polarity')).to.equal('good');
  });

  it('normalizes null and unsupported variant, frame and orientation writes to their defaults', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1" variant="danger" frame="plain" orientation="horizontal"></lr-stat>`);
    el.variant = null as never;
    el.frame = 'boxed' as never;
    el.orientation = undefined as never;
    await el.updateComplete;
    expect([el.variant, el.frame, el.orientation]).to.deep.equal(['neutral', 'card', 'vertical']);
    expect([el.getAttribute('variant'), el.getAttribute('frame'), el.getAttribute('orientation')])
      .to.deep.equal(['neutral', 'card', 'vertical']);
  });

  it('normalizes a direct write synchronously', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    el.variant = 'loud' as never;
    el.frame = null as never;
    el.orientation = 'diagonal' as never;
    el.goodDirection = 'sideways' as never;
    expect([el.variant, el.frame, el.orientation, el.goodDirection]).to.deep.equal(['neutral', 'card', 'vertical', 'up']);
  });

  it('repairs an unsupported authored attribute, at first render and from the default', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1" variant="loud" frame="boxed" orientation="diagonal"></lr-stat>`);
    const attributes = () => ['variant', 'frame', 'orientation'].map(name => el.getAttribute(name));
    expect(attributes()).to.deep.equal(['neutral', 'card', 'vertical']);
    el.setAttribute('variant', 'loud');
    el.setAttribute('frame', 'boxed');
    el.setAttribute('orientation', 'diagonal');
    await el.updateComplete;
    expect(attributes()).to.deep.equal(['neutral', 'card', 'vertical']);
  });

  it('keeps the emphasis tint when the variant attribute is removed', async () => {
    const reference = await fixture<LyraStat>(html`<lr-stat emphasis value="1"></lr-stat>`);
    const el = await fixture<LyraStat>(html`<lr-stat emphasis variant="danger" value="1"></lr-stat>`);
    const color = (stat: LyraStat) => getComputedStyle(stat.shadowRoot!.querySelector('[part="value"]')!).color;
    el.removeAttribute('variant');
    await el.updateComplete;
    expect(el.variant).to.equal('neutral');
    expect(color(el)).to.equal(color(reference));
  });
});

describe('prose unit exposure', () => {
  it('does not expose the hidden unit in the value relationship or role', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat prose value="Awaiting data" unit="%"></lr-stat>`);
    const value = el.shadowRoot!.querySelector('[part="value"]')!;
    expect(value.hasAttribute('role')).to.equal(false);
    expect(value.hasAttribute('aria-labelledby')).to.equal(false);
  });

  it('omits the hidden unit from the linked anchor name', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat href="#stat" prose label="Rate" value="Awaiting data" unit="%"></lr-stat>`);
    expect(el.shadowRoot!.querySelector('[part="base"] .sr-only')!.textContent).to.equal('Rate Awaiting data');
  });
});

describe('linked anchor naming', () => {
  for (const blank of ['', '   ']) {
    it(`keeps the natural anchor name for a ${blank ? 'whitespace-only' : 'empty'} aria-label`, async () => {
      const el = await fixture<LyraStat>(html`<lr-stat href="#stat" label="Revenue" value="1" aria-label=${blank}></lr-stat>`);
      expect(el.shadowRoot!.querySelector('a[part="base"]')!.hasAttribute('aria-label')).to.equal(false);
    });
  }
});

describe('rows admission', () => {
  const rowLabels = (el: LyraStat) => [...el.shadowRoot!.querySelectorAll('[part="row-label"]')].map(node => node.textContent);

  it('starts with a frozen empty rows collection', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    expect(Object.isFrozen(el.rows)).to.equal(true);
  });

  it('never reads an inherited prototype value through a hole', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    // A scoped prototype, so no other array on the page sees the inherited index.
    // eslint-disable-next-line no-sparse-arrays
    const rows = [{ label: 'A', value: '1' }, , { label: 'B', value: '2' }];
    Object.setPrototypeOf(rows, Object.create(Array.prototype, { 1: { value: { label: 'Inherited', value: 'x' } } }));
    el.rows = rows as never;
    await el.updateComplete;
    expect(rowLabels(el)).to.not.include('Inherited');
  });

  it('skips holes but keeps an explicit null entry as a blank row', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    const rows = new Array(1000) as StatRow[];
    rows[0] = { label: 'A', value: '1' };
    rows[500] = null as never;
    rows[999] = { label: 'B', value: '2' };
    el.rows = rows;
    await el.updateComplete;
    expect(el.rows.map(row => row.label)).to.deep.equal(['A', '', 'B']);
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(3);
  });

  it('keeps the newest reentrant assignment even when it restores the starting rows', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    let fired = false;
    el.rows = [new Proxy({ label: 'Older', value: '1' }, {
      getOwnPropertyDescriptor(target, key) {
        if (!fired) { fired = true; el.rows = [{ label: 'Newer', value: '9' }]; el.rows = []; }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    })];
    await el.updateComplete;
    expect(rowLabels(el)).to.deep.equal([]);
  });

  it('never invokes row accessors and skips a record that has one', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    let reads = 0;
    const row = { value: '1' } as Record<string, unknown>;
    Object.defineProperty(row, 'label', { enumerable: true, get() { reads++; return 'Accessor'; } });
    el.rows = [{ label: 'A', value: '0' }, row as never];
    await el.updateComplete;
    expect(reads).to.equal(0);
    expect(rowLabels(el)).to.deep.equal(['A']);
  });

  it('keeps a newer rows assignment made while an earlier one is read', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    let fired = false;
    const reenter = () => {
      if (fired) return;
      fired = true;
      el.rows = [{ label: 'Newer', value: '9' }];
    };
    const hostile = new Proxy({ label: 'Older', value: '1' }, {
      get(target, key, receiver) { reenter(); return Reflect.get(target, key, receiver) as unknown; },
      getOwnPropertyDescriptor(target, key) { reenter(); return Reflect.getOwnPropertyDescriptor(target, key); },
    });
    el.rows = [hostile];
    await el.updateComplete;
    expect(rowLabels(el)).to.deep.equal(['Newer']);
  });
});

it('keeps modifier intent for a click created in another window', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const el = await fixture<LyraStat>(html`<lr-stat href="#stat-target" value="1"><span slot="caption">Caption</span></lr-stat>`);
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="base"]')!;
    const seen: { shiftKey: boolean; target: string }[] = [];
    anchor.addEventListener('click', (event) => { event.preventDefault(); seen.push({ shiftKey: event.shiftKey, target: anchor.target }); });
    const ForeignMouseEvent = frame.contentWindow!.MouseEvent;
    el.querySelector('span')!.dispatchEvent(new ForeignMouseEvent('click', {
      bubbles: true, composed: true, cancelable: true, shiftKey: true, view: frame.contentWindow,
    }));
    expect(seen).to.deep.equal([{ shiftKey: true, target: '_blank' }]);
    expect(anchor.hasAttribute('target')).to.equal(false);
  } finally {
    frame.remove();
  }
});

it('adds no template whitespace to the sub, spark and caption parts under white-space: pre', async () => {
  const el = await fixture<LyraStat>(html`<lr-stat style="white-space: pre" value="1" sub="Sub" caption="Caption"
    ><span slot="spark">Spark</span></lr-stat
  >`);
  expect(renderedTemplateWhitespace(el, { allow: (text) => text.getRootNode() !== el.shadowRoot })).to.deep.equal([]);
});
