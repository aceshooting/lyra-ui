import { fixture, fixtureSync, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-timeline-item.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';
import type { LyraRelativeTime } from '../../lr-relative-time.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { SLOT_PRESENCE_UNRESOLVED } from '../../../internal/lyra-element.js';
import { SET_TIMELINE_CLUSTER_PRESENTATION } from './timeline-cluster.js';

/**
 * Resolve a design token in the same shadow scope the component's own `var()` chain resolves in.
 * A computed custom-property value already has its `var()` references substituted, so this reads
 * whatever the generated palette currently produces. Colour assertions below compare against this
 * rather than restating a literal hex -- a hardcoded hex asserts the palette instead of this
 * component, and breaks on every legitimate regeneration of the ramp.
 */
const resolve = (node: Element, token: string) => getComputedStyle(node).getPropertyValue(token).trim();

/**
 * Round-trip a colour string through the browser so it is serialized exactly the way a computed
 * `background-color` / `color` is, making the two directly comparable.
 */
const toRgb = (color: string) => {
  const probe = document.createElement('span');
  probe.style.color = color;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color;
  probe.remove();
  return rgb;
};

it('sets role="listitem" on the host in connectedCallback, before first render', async () => {
  const el = fixtureSync<LyraTimelineItem>(html`<lr-timeline-item>Deployed</lr-timeline-item>`);
  // connectedCallback runs synchronously on upgrade/connect, before Lit's first update microtask.
  expect(el.getAttribute('role')).to.equal('listitem');
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('listitem');
});

it('renders default-slot content as the title; an item with no default-slot content does not error', async () => {
  const el = (await fixture(html`<lr-timeline-item>Build started</lr-timeline-item>`)) as LyraTimelineItem;
  const title = el.shadowRoot!.querySelector('[part="title"]')!;
  expect((title.querySelector('slot') as HTMLSlotElement).assignedNodes({ flatten: true })[0]!.textContent).to.equal(
    'Build started'
  );

  const empty = await fixture(html`<lr-timeline-item></lr-timeline-item>`);
  expect(empty.shadowRoot!.querySelector('[part="title"]')).to.exist;
});

it('renders the default color-coded dot marker when the icon slot is empty', async () => {
  const el = (await fixture(html`<lr-timeline-item variant="success">Done</lr-timeline-item>`)) as LyraTimelineItem;
  const marker = el.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
  const iconSlot = el.shadowRoot!.querySelector('slot[name="marker-icon"]') as HTMLSlotElement;
  expect(iconSlot.assignedElements({ flatten: true })).to.have.length(0);
  const success = resolve(marker, '--lr-color-success');
  expect(success).to.not.equal('');
  // The dot is actually painted with it (background: var(--lr-timeline-marker-color)), rather than
  // left transparent the way the [data-has-icon] branch leaves it.
  expect(getComputedStyle(marker).backgroundColor).to.equal(toRgb(success));
});

it('shows only the slotted marker icon once populated, at parse time and via a later slotchange', async () => {
  const el = (await fixture(
    html`<lr-timeline-item><span slot="marker-icon">🚀</span>Launched</lr-timeline-item>`
  )) as LyraTimelineItem;
  const iconSlot = el.shadowRoot!.querySelector('slot[name="marker-icon"]') as HTMLSlotElement;
  expect(iconSlot.assignedElements({ flatten: true })).to.have.length(1);

  const bare = (await fixture(html`<lr-timeline-item>No icon yet</lr-timeline-item>`)) as LyraTimelineItem;
  const bareSlot = bare.shadowRoot!.querySelector('slot[name="marker-icon"]') as HTMLSlotElement;
  expect(bareSlot.assignedElements({ flatten: true })).to.have.length(0);

  const icon = document.createElement('span');
  icon.setAttribute('slot', 'marker-icon');
  icon.textContent = '🔔';
  const changed = oneEvent(bareSlot, 'slotchange');
  bare.appendChild(icon);
  await changed;
  await bare.updateComplete;
  expect(bareSlot.assignedElements({ flatten: true })).to.have.length(1);
});

it('renders both marker-icon and its icon alias slot', async () => {
  const el = (await fixture(html`
    <lr-timeline-item>
      <span id="legacy-marker" slot="icon">legacy</span>
      <span id="canonical-marker" slot="marker-icon">canonical</span>
      Deployed
    </lr-timeline-item>
  `)) as LyraTimelineItem;
  const marker = el.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
  const canonicalSlot = marker.querySelector('slot[name="marker-icon"]') as HTMLSlotElement | null;
  const legacySlot = marker.querySelector('slot[name="icon"]') as HTMLSlotElement | null;
  const canonicalMarker = el.querySelector('#canonical-marker') as HTMLElement;
  const legacyMarker = el.querySelector('#legacy-marker') as HTMLElement;

  expect(canonicalSlot?.localName).to.equal('slot');
  expect(legacySlot?.localName).to.equal('slot');
  expect(legacySlot?.assignedElements().map((assigned) => assigned.id)).to.deep.equal(['legacy-marker']);
  expect(canonicalSlot?.assignedElements().map((assigned) => assigned.id)).to.deep.equal(['canonical-marker']);
  expect(marker.hasAttribute('data-has-icon')).to.be.true;
  expect(canonicalMarker.getClientRects().length > 0).to.be.true;
  expect(legacyMarker.getClientRects().length > 0).to.be.true;

  const changed = oneEvent(canonicalSlot!, 'slotchange');
  canonicalMarker.remove();
  await changed;
  await el.updateComplete;
  expect(marker.hasAttribute('data-has-icon')).to.be.true;
  const aliasChanged = oneEvent(legacySlot!, 'slotchange');
  legacyMarker.remove();
  await aliasChanged;
  await el.updateComplete;
  expect(marker.hasAttribute('data-has-icon')).to.be.false;
});

it('renders the internal <lr-relative-time> fallback, wrapped in a <time> with the correct datetime/title, when timestamp is set and the slot is empty', async () => {
  const date = new Date('2024-06-15T12:00:00Z');
  const el = (await fixture(
    html`<lr-timeline-item .timestamp=${date}>Deployed</lr-timeline-item>`
  )) as LyraTimelineItem;
  const time = el.shadowRoot!.querySelector('[part="timestamp"] time') as HTMLTimeElement;
  expect(time != null).to.equal(true);
  expect(time.getAttribute('datetime')).to.equal(date.toISOString());
  const expectedTitle = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' }).format(date);
  expect(time.getAttribute('title')).to.equal(expectedTitle);
  const relative = time.querySelector('lr-relative-time') as LyraRelativeTime;
  expect(relative).to.exist;
  expect(relative.date).to.equal(date);
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.hasAttribute('hidden')).to.be.false;
});

it('hides [part="timestamp"] entirely when timestamp is an invalid/unparseable value, same as unset', async () => {
  const el = (await fixture(
    html`<lr-timeline-item .timestamp=${'not a real date'}>Deployed</lr-timeline-item>`
  )) as LyraTimelineItem;
  const timestampPart = el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement;
  expect(timestampPart.hidden).to.be.true;
  expect(timestampPart.querySelector('time') == null).to.equal(true);

  const unset = (await fixture(html`<lr-timeline-item>Deployed</lr-timeline-item>`)) as LyraTimelineItem;
  expect((unset.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement).hidden).to.be.true;
});

it('the timestamp slot wins outright over the timestamp property -- the internal <lr-relative-time> fallback is not rendered at all when both are present', async () => {
  const el = (await fixture(html`
    <lr-timeline-item .timestamp=${new Date()}>
      Deployed
      <time slot="timestamp" datetime="2024-01-01">Jan 1</time>
    </lr-timeline-item>
  `)) as LyraTimelineItem;
  const timestampPart = el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement;
  expect(timestampPart.hidden).to.be.false;
  expect((timestampPart.querySelector('lr-relative-time')) == null).to.be.true;
  const slot = timestampPart.querySelector('slot[name="timestamp"]') as HTMLSlotElement;
  expect(slot.assignedElements({ flatten: true })).to.have.length(1);
});

it("forwards sync to the internal <lr-relative-time>'s own sync property", async () => {
  const syncEl = (await fixture(
    html`<lr-timeline-item .timestamp=${new Date()} sync>Deployed</lr-timeline-item>`
  )) as LyraTimelineItem;
  const relative = syncEl.shadowRoot!.querySelector('lr-relative-time') as LyraRelativeTime;
  expect(relative.sync).to.be.true;

  const noSyncEl = (await fixture(
    html`<lr-timeline-item .timestamp=${new Date()}>Deployed</lr-timeline-item>`
  )) as LyraTimelineItem;
  const relative2 = noSyncEl.shadowRoot!.querySelector('lr-relative-time') as LyraRelativeTime;
  expect(relative2.sync).to.be.false;
});

it('hides [part="description"] when the slot is empty, shows it with content, and updates on a later slotchange', async () => {
  const el = (await fixture(html`<lr-timeline-item>No description</lr-timeline-item>`)) as LyraTimelineItem;
  const descPart = el.shadowRoot!.querySelector('[part="description"]') as HTMLElement;
  expect(descPart.hidden).to.be.true;

  const withDesc = (await fixture(
    html`<lr-timeline-item>Has one<span slot="description">Details here.</span></lr-timeline-item>`
  )) as LyraTimelineItem;
  expect((withDesc.shadowRoot!.querySelector('[part="description"]') as HTMLElement).hidden).to.be.false;

  const span = document.createElement('span');
  span.setAttribute('slot', 'description');
  span.textContent = 'Added later.';
  const descSlot = el.shadowRoot!.querySelector('slot[name="description"]') as HTMLSlotElement;
  const changed = oneEvent(descSlot, 'slotchange');
  el.appendChild(span);
  await changed;
  await el.updateComplete;
  expect(descPart.hidden).to.be.false;
});

it('variant reflects the attribute, defaults to "neutral", and drives --lr-timeline-marker-color', async () => {
  const el = (await fixture(html`<lr-timeline-item>Event</lr-timeline-item>`)) as LyraTimelineItem;
  expect(el.variant).to.equal('neutral');
  expect(el.hasAttribute('variant')).to.be.false;
  const neutralMarker = el.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
  // The unset/"neutral" default resolves to the quiet text tone, not to a variant tone.
  const neutralColor = resolve(neutralMarker, '--lr-color-text-quiet');
  expect(neutralColor).to.not.equal('');
  expect(getComputedStyle(neutralMarker).backgroundColor).to.equal(toRgb(neutralColor));

  const success = (await fixture(
    html`<lr-timeline-item variant="success">Event</lr-timeline-item>`
  )) as LyraTimelineItem;
  expect(success.getAttribute('variant')).to.equal('success');
  const successMarker = success.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
  const successColor = resolve(successMarker, '--lr-color-success');
  expect(successColor).to.not.equal('');
  expect(getComputedStyle(successMarker).backgroundColor).to.equal(toRgb(successColor));

  const danger = (await fixture(html`<lr-timeline-item variant="danger">Event</lr-timeline-item>`)) as LyraTimelineItem;
  const dangerMarker = danger.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
  const dangerColor = resolve(dangerMarker, '--lr-color-danger');
  expect(dangerColor).to.not.equal('');
  expect(getComputedStyle(dangerMarker).backgroundColor).to.equal(toRgb(dangerColor));

  // Colour-coded: the three tones are three genuinely different colours, not one token reused --
  // this is what a per-variant marker buys, and it survives any palette regeneration.
  expect(new Set([neutralColor, successColor, dangerColor]).size).to.equal(3);

  danger.setAttribute('variant', 'hostile');
  await danger.updateComplete;
  expect(danger.variant).to.equal('neutral');
  expect(danger.hasAttribute('variant')).to.be.false;

  danger.variant = 'hostile' as never;
  await danger.updateComplete;
  expect(danger.variant).to.equal('neutral');
  expect(danger.hasAttribute('variant')).to.be.false;
});

it('inherits marker and rail theme hooks from an ancestor while direct item overrides win', async () => {
  const wrapper = await fixture(html`
    <div
      style="--lr-timeline-marker-size:31px; --lr-timeline-marker-color:rgb(1, 2, 3); --lr-timeline-rail-width:7px; --lr-timeline-rail-color:rgb(4, 5, 6)"
    >
      <lr-timeline-item variant="success">Event</lr-timeline-item>
    </div>
  `);
  const el = wrapper.querySelector('lr-timeline-item') as LyraTimelineItem;
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
  const rail = el.shadowRoot!.querySelector('[part~="rail"]') as HTMLElement;
  expect(getComputedStyle(marker).inlineSize).to.equal('31px');
  expect(getComputedStyle(marker).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(rail).inlineSize).to.equal('7px');
  expect(getComputedStyle(rail).backgroundColor).to.equal('rgb(4, 5, 6)');

  el.style.setProperty('--lr-timeline-marker-color', 'rgb(7, 8, 9)');
  expect(getComputedStyle(marker).backgroundColor).to.equal('rgb(7, 8, 9)');
});

it('defaults the connecting rail to the decorative --lr-color-border-subtle token', async () => {
  const el = (await fixture(html`
    <lr-timeline-item data-lr-theme-scope
      style="--lr-color-border: rgb(4, 5, 6); --lr-color-border-subtle: rgb(1, 2, 3)"
    >Event</lr-timeline-item>
  `)) as LyraTimelineItem;
  await el.updateComplete;
  const rail = el.shadowRoot!.querySelector('[part~="rail"]') as HTMLElement;
  expect(getComputedStyle(rail).backgroundColor).to.equal('rgb(1, 2, 3)');
});

it('active reflects and drives an explicit aria-current true/false state', async () => {
  const el = (await fixture(html`<lr-timeline-item>Event</lr-timeline-item>`)) as LyraTimelineItem;
  expect(el.active).to.be.false;
  expect(el.getAttribute('aria-current')).to.equal('false');

  const activeEl = (await fixture(html`<lr-timeline-item active>Event</lr-timeline-item>`)) as LyraTimelineItem;
  expect(activeEl.hasAttribute('active')).to.be.true;
  expect(activeEl.getAttribute('aria-current')).to.equal('true');

  activeEl.active = false;
  await activeEl.updateComplete;
  expect(activeEl.getAttribute('aria-current')).to.equal('false');
});

it('retains a rendered static active cue when reduced motion disables the pulse', async () => {
  try {
    await setReducedMotion('no-preference');
    const el = (await fixture(html`<lr-timeline-item active>Running</lr-timeline-item>`)) as LyraTimelineItem;
    const marker = el.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
    expect(getComputedStyle(marker).animationName).to.equal('lr-timeline-item-pulse');
    expect(getComputedStyle(marker).outlineStyle).to.equal('solid');

    await setReducedMotion('reduce');
    const reduced = (await fixture(html`<lr-timeline-item active>Running</lr-timeline-item>`)) as LyraTimelineItem;
    const reducedMarker = reduced.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
    const inactive = (await fixture(html`<lr-timeline-item>Done</lr-timeline-item>`)) as LyraTimelineItem;
    const inactiveMarker = inactive.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;

    expect(getComputedStyle(reducedMarker).animationName).to.equal('none');
    expect(getComputedStyle(reducedMarker).outlineStyle).to.equal('solid');
    expect(getComputedStyle(reducedMarker).outlineWidth).to.not.equal('0px');
    expect(getComputedStyle(inactiveMarker).outlineStyle).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('is accessible standalone with an icon, timestamp, title, and a description containing a nested focusable link', async () => {
  const el = await fixture(html`
    <ul style="list-style:none;margin:0;padding:0;">
      <lr-timeline-item variant="brand" .timestamp=${new Date()}>
        <span slot="marker-icon">🔔</span>
        Deployment started
        <span slot="description">See <a href="#log">the live log</a> for progress.</span>
      </lr-timeline-item>
    </ul>
  `);
  await expect(el).to.be.accessible();
  await expect(el.querySelector('lr-timeline-item')!).to.be.accessible();
});

it('renders correctly with no .strings/locale registered (this component introduces no new message keys of its own -- only <lr-timeline>\'s "timeline" key exists in this family)', async () => {
  const el = (await fixture(html`<lr-timeline-item>Plain English render</lr-timeline-item>`)) as LyraTimelineItem;
  const slot = el.shadowRoot!.querySelector('[part="title"] slot') as HTMLSlotElement;
  expect(slot.assignedNodes({ flatten: true })[0]!.textContent).to.equal('Plain English render');
});

describe('collecting already-slotted marker-icon/timestamp/description content without relying on the initial slotchange', () => {
  function buildSlottedItem(): { el: LyraTimelineItem; icon: HTMLElement; timestamp: HTMLElement; description: HTMLElement } {
    const icon = document.createElement('span');
    icon.slot = 'marker-icon';
    icon.textContent = '★';
    const timestamp = document.createElement('span');
    timestamp.slot = 'timestamp';
    timestamp.textContent = 'yesterday';
    const description = document.createElement('span');
    description.slot = 'description';
    description.textContent = 'Details';
    const el = document.createElement('lr-timeline-item') as LyraTimelineItem;
    el.append(icon, timestamp, description);
    return { el, icon, timestamp, description };
  }

  it('populates hasIconSlot/hasTimestampSlot/hasDescriptionSlot when every named slot\'s initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every initial event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to each `<slot>` itself,
    // before that slot's own bubble-phase `@slotchange` binding ever sees it. There are three named
    // slots here (marker-icon, timestamp, description), each firing its own initial event in a real
    // browser, so this listener is NOT `{ once: true }` -- it must swallow all three.
    const { el } = buildSlottedItem();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      // Give the three real initial slotchange events (queued around slot assignment) time to
      // arrive and be swallowed, so the assertions below only see whatever `firstUpdated()` alone
      // collected.
      await waitUntil(() => intercepted >= 3, 'the initial slotchange events never arrived');
      expect(
        intercepted,
        'a real browser does fire each named slot\'s own initial slotchange -- this test suppresses all of them to reproduce happy-dom, which never fires any of them'
      ).to.equal(3);
      const marker = el.shadowRoot!.querySelector('[part="marker"]')!;
      expect(
        marker.hasAttribute('data-has-icon'),
        "firstUpdated() collected the marker-icon slot's already-assigned content with no slotchange ever reaching the component's own listener"
      ).to.equal(true);
      const timestampPart = el.shadowRoot!.querySelector('[part="timestamp"]')!;
      expect(timestampPart.hasAttribute('hidden'), 'the timestamp slot is treated as populated').to.equal(false);
      const descriptionPart = el.shadowRoot!.querySelector('[part="description"]')!;
      expect(descriptionPart.hasAttribute('hidden'), 'the description slot is treated as populated').to.equal(false);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: real slotchange events landing on top of the firstUpdated() collection do not change or corrupt the result', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed initial
    // slotchange fire for the same three slots. The diagnostic listener below proves the real
    // firings actually happened, so this test exercises the double-invocation path it claims to,
    // rather than accidentally passing because the browser only fired each event once (or fixture
    // timing let `firstUpdated()` win a race that never actually repeats).
    const { el } = buildSlottedItem();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange events never arrived');
      expect(
        realSlotchangeCount,
        'the real initial slotchange events must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      // Same outcome as the suppressed-event test above: re-deriving each boolean from the same
      // still-assigned elements a second time changes nothing and throws nothing.
      const marker = el.shadowRoot!.querySelector('[part="marker"]')!;
      expect(marker.hasAttribute('data-has-icon')).to.equal(true);
      const timestampPart = el.shadowRoot!.querySelector('[part="timestamp"]')!;
      expect(timestampPart.hasAttribute('hidden')).to.equal(false);
      const descriptionPart = el.shadowRoot!.querySelector('[part="description"]')!;
      expect(descriptionPart.hasAttribute('hidden')).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

it('re-reflects a valid variant over a different authored attribute immediately', async () => {
  const el = (await fixture(html`<lr-timeline-item variant="success">Event</lr-timeline-item>`)) as LyraTimelineItem;
  expect(el.getAttribute('variant')).to.equal('success');
  el.variant = 'danger';
  expect(el.getAttribute('variant'), 'the attribute follows the property without waiting for an update').to.equal('danger');
  await el.updateComplete;
  expect(el.variant).to.equal('danger');
  el.variant = 'neutral';
  expect(el.hasAttribute('variant')).to.equal(false);
});

it('reads --lr-timeline-title-font-weight for the title and keeps semibold when unset', async () => {
  const wrap = await fixture<HTMLElement>(html`<div>
    <lr-timeline-item>Default</lr-timeline-item>
    <lr-timeline-item style="--lr-timeline-title-font-weight: 400">Themed</lr-timeline-item>
  </div>`);
  const [plain, themed] = Array.from(wrap.querySelectorAll<LyraTimelineItem>('lr-timeline-item')) as [LyraTimelineItem, LyraTimelineItem];
  await themed.updateComplete;
  const weight = (el: LyraTimelineItem) => getComputedStyle(el.shadowRoot!.querySelector('[part="title"]')!).fontWeight;
  expect(weight(themed)).to.equal('400');
  expect(weight(plain)).to.equal('600');
});

it('keeps the fallback timestamp and the server-render hints authoritative while slot presence is unresolved', async () => {
  const item = document.createElement('lr-timeline-item') as LyraTimelineItem & Record<symbol, () => boolean>;
  item[SLOT_PRESENCE_UNRESOLVED] = () => true;
  item.timestamp = new Date('2024-06-15T12:00:00Z');
  item.textContent = 'Deployed';
  document.body.append(item);
  try {
    await item.updateComplete;
    const root = item.shadowRoot!;
    const state = () => [root.querySelector('[part="track"]')!.hasAttribute('data-has-icon'),
      root.querySelector<HTMLElement>('[part="opposite"]')!.hidden, root.querySelectorAll('[part="timestamp"] time').length];
    expect(state()).to.deep.equal([false, true, 1]);
    item.withIcon = true;
    item.withOpposite = true;
    await item.updateComplete;
    expect(state()).to.deep.equal([true, false, 1]);
  } finally {
    item.remove();
  }
});

it('treats null, non-date values and hostile objects as unset and accepts a Date from another realm', async () => {
  const el = await fixture<LyraTimelineItem>(html`<lr-timeline-item>Deployed</lr-timeline-item>`);
  const part = () => el.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const value of [null, true, Symbol('when'), proxy, {}]) {
    el.timestamp = value as never;
    await el.updateComplete;
    expect(part().hidden).to.equal(true);
  }
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const ForeignDate = (frame.contentWindow as unknown as { Date: DateConstructor }).Date;
    el.timestamp = new ForeignDate(Date.UTC(2024, 5, 15, 12, 0, 0, 123));
    await el.updateComplete;
    expect(part().querySelector('time')?.getAttribute('datetime')).to.equal('2024-06-15T12:00:00.123Z');
  } finally {
    frame.remove();
  }
});

it('hands its own locale to the relative-time fallback', async () => {
  const el = await fixture<LyraTimelineItem>(html`<lr-timeline-item locale="de" .timestamp=${new Date()}>Deployed</lr-timeline-item>`);
  const relative = el.shadowRoot!.querySelector('lr-relative-time') as LyraRelativeTime;
  expect(relative.locale).to.equal('de');
});

it('paints a pressed cluster count with a system highlight in forced colors', async () => {
  const item = await fixture<LyraTimelineItem>(html`<lr-timeline-item>Deployed</lr-timeline-item>`);
  item[SET_TIMELINE_CLUSTER_PRESENTATION]({ accessibleLabel: '3 events', countText: '3', activate: () => undefined });
  await item.updateComplete;
  const button = item.shadowRoot!.querySelector<HTMLElement>('[part="cluster"]')!;
  const count = item.shadowRoot!.querySelector<HTMLElement>('[part="cluster-count"]')!;
  await setForcedColors('active');
  try {
    const resting = getComputedStyle(count).backgroundColor;
    await hoverUntilMatched(button, 'pointer reaches the cluster');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active') && getComputedStyle(count).backgroundColor !== resting, 'pressed fill applies');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('clears cluster presentation when disconnected', async () => {
  const item = await fixture<LyraTimelineItem>(html`<lr-timeline-item>Deployed</lr-timeline-item>`);
  item[SET_TIMELINE_CLUSTER_PRESENTATION]({ accessibleLabel: '3 events', countText: '3', activate: () => undefined });
  await item.updateComplete;
  expect(item.shadowRoot!.querySelector('[part="cluster"]') !== null).to.equal(true);

  const parent = item.parentNode!;
  item.remove();
  parent.append(item);
  await item.updateComplete;
  expect(item.shadowRoot!.querySelector('[part="cluster"]') === null).to.equal(true);
  expect(item.shadowRoot!.querySelector('[part="title"]') !== null).to.equal(true);
});

it('constrains the host and wraps long timestamps cleanly inside narrow allocations', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 200px">
      <lr-timeline-item>
        Deployed
        <span slot="timestamp">2026-12-08T10:07:58.123456789Z_VeryLongUnbreakableTimestampToken</span>
      </lr-timeline-item>
    </div>
  `);
  const item = wrapper.querySelector<LyraTimelineItem>('lr-timeline-item')!;
  await item.updateComplete;
  const timestamp = item.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
  expect(getComputedStyle(item).maxInlineSize).to.equal('100%');
  expect(getComputedStyle(timestamp).maxInlineSize).to.equal('100%');
  expect(getComputedStyle(timestamp).overflowWrap).to.equal('break-word');
  expect(wrapper.scrollWidth).to.be.at.most(200);
});
