import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import type { LyraAlert } from '../../lr-alert.js';
import '../../lr-alert.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { TOAST_REGION_ENQUEUE } from '../../../internal/toast-region-protocol.js';
import { motionless } from '../../../../test/alert-fixtures.js';

afterEach(() => {
  document.querySelectorAll('lr-alert').forEach((alert) => alert.remove());
});

// Keep first in the file: any earlier toast() registers the toast elements for the whole page.
it('registers the toast elements only when toast() is first called', async () => {
  const registered = (name: string): boolean => customElements.get(name) !== undefined;
  expect(registered('lr-toast')).to.equal(false);
  const el = (await fixture(html`<lr-alert style=${motionless}>Notice</lr-alert>`)) as LyraAlert;
  expect(registered('lr-toast')).to.equal(false);
  const completion = el.toast();
  await waitUntil(() => el.parentElement?.localName === 'lr-toast');
  expect(registered('lr-toast-item')).to.equal(true);
  await el.hide();
  await completion;
});

it('is closed by default with the exact Shoelace-compatible property defaults', async () => {
  const el = (await fixture(html`<lr-alert></lr-alert>`)) as LyraAlert;

  expect(el.open).to.be.false;
  expect(el.closable).to.be.false;
  expect(el.countdown).to.equal(undefined);
  expect(el.duration).to.equal(Infinity);
  expect(el.variant).to.equal('brand');
  expect(el.hasAttribute('open')).to.be.false;
  expect(getComputedStyle(el).display).to.equal('none');

  el.open = false;
  expect(el.open).to.be.false;
});

it('admits and reasserts unfocused toast alerts without traversing document focus targets', async () => {
  await import('../../lr-toast.js');
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><button id="outside">Outside</button><lr-toast></lr-toast></div>
  `);
  const region = wrapper.querySelector('lr-toast') as HTMLElement & {
    [TOAST_REGION_ENQUEUE](entry: HTMLElement): void;
  };
  await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#outside')!);

  const documentRoot = document.documentElement;
  const rootChildren = documentRoot.children;
  const originalChildren = Object.getOwnPropertyDescriptor(documentRoot, 'children');
  let documentWalks = 0;
  Object.defineProperty(documentRoot, 'children', {
    configurable: true,
    get() {
      documentWalks += 1;
      return rootChildren;
    },
  });
  try {
    const alerts = Array.from({ length: 5 }, (_, index) => {
      const alert = document.createElement('lr-alert') as LyraAlert;
      alert.textContent = `Notice ${index}`;
      return alert;
    });
    for (const alert of alerts) region[TOAST_REGION_ENQUEUE](alert);
    region[TOAST_REGION_ENQUEUE](alerts[0]!);
    region[TOAST_REGION_ENQUEUE](alerts[4]!);
    await Promise.all(alerts.map((alert) => alert.updateComplete));
    expect(region.querySelectorAll('lr-alert').length).to.equal(5);
    expect(documentWalks, 'unfocused toast updates must not start a document focus traversal').to.equal(0);
  } finally {
    if (originalChildren) Object.defineProperty(documentRoot, 'children', originalChildren);
    else Reflect.deleteProperty(documentRoot, 'children');
  }
});

it('reflects the default brand variant and paints it like an explicit primary alias', async () => {
  const unset = (await fixture(html`<lr-alert open>Saved</lr-alert>`)) as LyraAlert;
  const explicit = (await fixture(html`<lr-alert open variant="primary">Saved</lr-alert>`)) as LyraAlert;
  expect(unset.getAttribute('variant')).to.equal('brand');
  const border = (el: LyraAlert): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).borderTopColor;
  expect(border(unset)).to.equal(border(explicit));
});

it('transitions the close button hover fill like the other icon buttons', async () => {
  const el = (await fixture(html`<lr-alert open closable>Saved</lr-alert>`)) as LyraAlert;
  const close = el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement;
  const style = getComputedStyle(close);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    expect(parseFloat(style.transitionDuration)).to.equal(0);
    return;
  }
  expect(style.transitionProperty.split(', ')).to.include('background-color');
  expect(parseFloat(style.transitionDuration)).to.be.greaterThan(0);
});

it('settles hide() safely when invoked before the first connection', async () => {
  const el = document.createElement('lr-alert') as LyraAlert;
  const hidden = el.hide();
  document.body.append(el);
  await hidden;

  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
});

it('serializes the default host role while preserving an authored alternate role across reconnect', async () => {
  const implicit = (await fixture(html`<lr-alert>Message</lr-alert>`)) as LyraAlert;
  expect(implicit.role).to.equal('alert');
  expect(implicit.getAttribute('role')).to.equal('alert');

  const authored = (await fixture(html`<lr-alert role="status">Status update</lr-alert>`)) as LyraAlert;
  expect(authored.role).to.equal('status');
  expect(authored.getAttribute('role')).to.equal('status');
  const parent = authored.parentElement!;
  authored.remove();
  parent.append(authored);
  await authored.updateComplete;
  expect(authored.role).to.equal('status');
  expect(authored.getAttribute('role')).to.equal('status');
});

it('accepts and reflects the complete public attribute vocabulary', async () => {
  const el = (await fixture(html`
    <lr-alert open closable countdown="rtl" duration="2500" variant="danger">Message</lr-alert>
  `)) as LyraAlert;

  expect(el.open).to.be.true;
  expect(el.closable).to.be.true;
  expect(el.countdown).to.equal('rtl');
  expect(el.duration).to.equal(2500);
  expect(el.variant).to.equal('danger');

  el.countdown = 'ltr';
  el.variant = 'success';
  await el.updateComplete;
  expect(el.getAttribute('countdown')).to.equal('ltr');
  expect(el.getAttribute('variant')).to.equal('success');
});

it('normalizes unsupported closed-set attributes and untyped property writes', async () => {
  const el = (await fixture(html`
    <lr-alert countdown="sideways" variant="bogus"></lr-alert>
  `)) as LyraAlert;
  expect(el.countdown).to.equal(undefined);
  expect(el.hasAttribute('countdown')).to.be.false;
  expect(el.variant).to.equal('brand');
  expect(el.getAttribute('variant')).to.equal('brand');

  el.countdown = 'rtl';
  el.variant = 'danger';
  await el.updateComplete;
  const foreign = el as unknown as Record<string, unknown>;
  foreign['countdown'] = 'diagonal';
  foreign['variant'] = 'loud';
  await el.updateComplete;
  expect(el.countdown).to.equal(undefined);
  expect(el.hasAttribute('countdown')).to.be.false;
  expect(el.variant).to.equal('brand');
  expect(el.getAttribute('variant')).to.equal('brand');
});

it('renders exactly the documented slots and part aliases', async () => {
  const el = (await fixture(html`
    <lr-alert open closable>
      <span slot="icon" aria-hidden="true">!</span>
      A message
    </lr-alert>
  `)) as LyraAlert;

  const slotNames = Array.from(el.shadowRoot!.querySelectorAll('slot'))
    .map((slot) => slot.name)
    .sort();
  expect(slotNames).to.deep.equal(['', 'actions', 'icon']);

  const parts = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part]'))
    .flatMap((node) => (node.getAttribute('part') ?? '').split(/\s+/))
    .filter(Boolean)
    .sort();
  expect(parts).to.deep.equal([
    'actions',
    'base',
    'body',
    'close-button',
    'close-button__base',
    'icon',
    'message',
  ]);

  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  expect(close.getAttribute('part')).to.equal('close-button close-button__base');
});

it('seeds an initially assigned icon before first render without a hidden-state flash', async () => {
  const el = document.createElement('lr-alert') as LyraAlert;
  const icon = document.createElement('span');
  icon.slot = 'icon';
  icon.textContent = '!';
  el.append(icon);
  document.body.append(el);
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!.hidden).to.be.false;
});

it('does not reserve icon chrome for an empty slot or slot fallback', async () => {
  const el = (await fixture(html`<lr-alert open>Message</lr-alert>`)) as LyraAlert;
  const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!;
  expect(icon.hidden, 'an unassigned icon slot stays hidden').to.be.true;

  const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="icon"]')!;
  slot.append(document.createTextNode('internal fallback'));
  slot.dispatchEvent(new Event('slotchange'));
  await el.updateComplete;
  expect(icon.hidden, 'slot fallback is component chrome, not consumer-provided presence').to.be.true;
});

it('keeps flattened interactive icon content visible but inert beside the close action', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <button id="before-alert-icon" type="button">Before</button>
    <lr-alert open closable style=${motionless}>
      <a id="nested-alert-icon" slot="icon" href="#nested-alert-icon">!</a>
      Important message
    </lr-alert>
  </div>`);
  const el = root.querySelector('lr-alert') as LyraAlert;
  const before = root.querySelector<HTMLButtonElement>('#before-alert-icon')!;
  const nested = root.querySelector<HTMLAnchorElement>('#nested-alert-icon')!;
  const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;

  expect(icon.getAttribute('aria-hidden')).to.equal('true');
  expect(icon.hasAttribute('inert')).to.equal(true);
  expect(nested.getBoundingClientRect().width).to.be.greaterThan(0);
  before.focus();
  nested.focus();
  expect(el.ownerDocument.activeElement === before).to.equal(true);
  close.focus();
  expect(el.shadowRoot!.activeElement === close).to.equal(true);
  await expect(el).to.be.accessible();
});

it('localizes the close action and lets per-instance strings reach the rendered button', async () => {
  const el = (await fixture(html`<lr-alert open closable>Message</lr-alert>`)) as LyraAlert;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  expect(close.getAttribute('aria-label')).to.equal('Close');

  el.strings = { close: 'Dismiss notification' };
  await el.updateComplete;
  expect(close.getAttribute('aria-label')).to.equal('Dismiss notification');
});

it('inherits the host font through the close control and its 1em glyph', async () => {
  const el = (await fixture(html`
    <lr-alert open closable style="font-size: 20px">Message</lr-alert>
  `)) as LyraAlert;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  const glyph = close.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(el).fontSize).to.equal('20px');
  expect(getComputedStyle(close).fontSize).to.equal('20px');
  expect(glyph.getAttribute('width')).to.equal('1em');
  expect(glyph.getAttribute('height')).to.equal('1em');
  expect(getComputedStyle(glyph).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it('show() and hide() emit the exact lifecycle in order, vetoable only at lr-show/lr-close-request', async () => {
  const el = (await fixture(html`<lr-alert style=${motionless}>Message</lr-alert>`)) as LyraAlert;
  const seen: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide'] as const) {
    el.addEventListener(name, (event) => {
      expect(event.bubbles).to.be.true;
      expect(event.composed).to.be.true;
      expect(event.cancelable).to.equal(name === 'lr-show' || name === 'lr-close-request');
      seen.push(name);
    });
  }

  await el.show();
  expect(el.open).to.be.true;
  expect(el.hasAttribute('open')).to.be.true;
  expect(seen).to.deep.equal(['lr-show', 'lr-after-show']);

  await el.hide();
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect(seen).to.deep.equal(['lr-show', 'lr-after-show', 'lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']);
});

it('runs the same lifecycle for direct open assignments without announcing initial open markup', async () => {
  const initial = (await fixture(html`
    <lr-alert open style=${motionless}>Initially visible</lr-alert>
  `)) as LyraAlert;
  let initialEvents = 0;
  initial.addEventListener('lr-show', () => initialEvents++);
  await initial.updateComplete;
  // wait-reason: asserting that no lr-show fires for initial open markup
  await aTimeout(20);
  expect(initialEvents).to.equal(0);

  const el = (await fixture(html`<lr-alert style=${motionless}>Message</lr-alert>`)) as LyraAlert;
  const shown = oneEvent(el, 'lr-after-show');
  el.open = true;
  await shown;
  expect(el.open).to.be.true;

  const hidden = oneEvent(el, 'lr-after-hide');
  el.open = false;
  await hidden;
  expect(el.open).to.be.false;
});

it('gives static and later-open alerts one light-DOM host role without a duplicate live sink', async () => {
  const el = (await fixture(html`
    <lr-alert open closable style=${motionless}>
      <span slot="icon"><span aria-hidden="true">Decorative icon text</span></span>
      Initially visible message
    </lr-alert>
  `)) as LyraAlert;
  const sinkSelector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;

  expect(el.getAttribute('role')).to.equal('alert');
  expect(el.shadowRoot!.querySelector('[role="alert"], [aria-live]') === null).to.be.true;
  expect(
    el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')?.getAttribute('aria-hidden'),
  ).to.equal('true');
  expect(
    document.querySelector(sinkSelector) === null,
    'the semantic host is the only assertive surface',
  ).to.be.true;

  await el.hide();
  await el.show();

  expect(el.getAttribute('role')).to.equal('alert');
  expect(document.querySelector(sinkSelector) === null).to.be.true;
});

it('restores host alert semantics after reconnect without creating a shadow or shared live region', async () => {
  const el = (await fixture(html`
    <lr-alert style=${motionless}>Reconnect announcement</lr-alert>
  `)) as LyraAlert;
  const sinkSelector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;

  await el.show();
  expect(el.getAttribute('role')).to.equal('alert');
  expect(document.querySelector(sinkSelector) === null).to.be.true;

  el.remove();
  el.removeAttribute('role');

  document.body.append(el);
  expect(el.getAttribute('role')).to.equal('alert');
  expect(el.shadowRoot!.querySelector('[role="alert"], [aria-live]') === null).to.be.true;
  expect(document.querySelector(sinkSelector) === null).to.be.true;
  el.remove();
});

it('treats show() called immediately after connection as an operation, not silent initial state', async () => {
  const el = document.createElement('lr-alert') as LyraAlert;
  el.style.setProperty('--lr-duration-fast', '0ms');
  document.body.append(el);
  const seen: string[] = [];
  el.addEventListener('lr-show', () => seen.push('lr-show'));
  el.addEventListener('lr-after-show', () => seen.push('lr-after-show'));

  await el.show();
  expect(seen).to.deep.equal(['lr-show', 'lr-after-show']);
});

it('the close button hides the alert through the public lifecycle', async () => {
  const el = (await fixture(html`
    <lr-alert open closable style=${motionless}>Message</lr-alert>
  `)) as LyraAlert;
  const hidden = oneEvent(el, 'lr-after-hide');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!.click();
  await hidden;
  expect(el.open).to.be.false;
});

it('repairs focused close actions only after the hide lifecycle is accepted', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <lr-alert open closable style=${motionless}>Message</lr-alert>
      <button id="after-alert">After</button>
    </div>
  `);
  const el = host.querySelector('lr-alert') as LyraAlert;
  const after = host.querySelector<HTMLButtonElement>('#after-alert')!;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  const veto = (event: Event): void => event.preventDefault();
  el.addEventListener('lr-close-request', veto);
  close.focus();
  close.click();
  expect(el.shadowRoot!.activeElement === close).to.equal(true);
  expect(el.open).to.equal(true);

  el.removeEventListener('lr-close-request', veto);
  close.click();
  expect(el.ownerDocument.activeElement === after).to.equal(true);
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('repairs direct open=false writes without overriding a newer hide-listener destination', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <button id="explicit-alert-focus">Explicit</button>
      <lr-alert open closable style=${motionless}>Message</lr-alert>
      <button id="after-direct-alert">After</button>
    </div>
  `);
  const el = host.querySelector('lr-alert') as LyraAlert;
  const explicit = host.querySelector<HTMLButtonElement>('#explicit-alert-focus')!;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!.focus();
  el.open = false;
  expect(el.ownerDocument.activeElement?.id).to.equal('after-direct-alert');
  await el.updateComplete;

  el.open = true;
  await el.updateComplete;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  el.addEventListener('lr-hide', () => explicit.focus(), { once: true });
  close.focus();
  el.open = false;
  await el.updateComplete;
  expect(el.ownerDocument.activeElement === explicit).to.equal(true);
});

it('uses the adopted owner realm for motion preferences and focus containment', async () => {
  const frame = document.createElement('iframe');
  const loaded = oneEvent(frame, 'load');
  frame.srcdoc = '<!doctype html><html><body></body></html>';
  document.body.append(frame);
  await loaded;

  const frameDocument = frame.contentDocument!;
  const frameView = frame.contentWindow!;
  const parentMatchMedia = window.matchMedia;
  const frameMatchMedia = frameView.matchMedia;
  let parentQueries = 0;
  let frameQueries = 0;
  const mediaResult = (query: string, matches: boolean): MediaQueryList => ({
    matches,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });

  window.matchMedia = ((query: string) => {
    parentQueries += 1;
    return mediaResult(query, false);
  }) as typeof window.matchMedia;
  frameView.matchMedia = ((query: string) => {
    frameQueries += 1;
    return mediaResult(query, true);
  }) as typeof frameView.matchMedia;

  let el: LyraAlert | undefined;
  try {
    el = (await fixture(html`
      <lr-alert countdown="ltr" duration="45" style=${motionless}>Adopted alert</lr-alert>
    `)) as LyraAlert;
    el.remove();
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;

    const inside = frameDocument.createElement('button');
    inside.textContent = 'Inside';
    el.append(inside);
    await el.show();

    expect(frameQueries > 0, 'motion queries use the iframe window').to.be.true;
    expect(parentQueries, 'the parent media state is irrelevant after adoption').to.equal(0);

    el.dispatchEvent(new frameView.FocusEvent('focusin', { bubbles: true, composed: true }));
    el.dispatchEvent(new frameView.FocusEvent('focusout', {
      bubbles: true,
      composed: true,
      relatedTarget: inside,
    }));
    // wait-reason: real auto-hide timer must stay paused across this window
    await new Promise<void>((resolve) => frameView.setTimeout(resolve, 80));
    expect(el.open, 'an iframe-realm descendant keeps the auto-hide timer paused').to.be.true;

    el.dispatchEvent(new frameView.FocusEvent('focusout', {
      bubbles: true,
      composed: true,
      relatedTarget: frameDocument.body,
    }));
    await waitUntil(() => !el!.open, 'leaving the adopted alert resumes its owner-realm timer', {
      timeout: 300,
    });
  } finally {
    window.matchMedia = parentMatchMedia;
    frameView.matchMedia = frameMatchMedia;
    el?.remove();
    frame.remove();
  }
});

it('fits long populated content in a 320px allocation', async () => {
  const wrapper = await fixture(html`
    <div style="width: 320px;">
      <lr-alert open closable>
        <span slot="icon" aria-hidden="true">!</span>
        This_is_a_deliberately_very_long_unbroken_alert_message_that_must_wrap_inside_the_allocation.
      </lr-alert>
    </div>
  `);
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.getBoundingClientRect().width).to.be.at.most(320);
  expect(base.scrollWidth).to.be.at.most(Math.ceil(base.clientWidth) + 1);
});

it('is accessible while closed and when populated/open/closable', async () => {
  const closed = (await fixture(html`<lr-alert>Hidden message</lr-alert>`)) as LyraAlert;
  await expect(closed).to.be.accessible();

  const open = (await fixture(html`
    <lr-alert open closable variant="warning">
      <span slot="icon" aria-hidden="true">!</span>
      Review the pending changes.
    </lr-alert>
  `)) as LyraAlert;
  expect(open.getAttribute('role')).to.equal('alert');
  expect(open.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal(null);
  await expect(open).to.be.accessible();
});

it('honours preventDefault() on lr-show and lr-close-request', async () => {
  const el = (await fixture(html`<lr-alert style=${motionless}>Message</lr-alert>`)) as LyraAlert;
  el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
  await el.show();
  expect(el.open, 'a vetoed open never applies').to.be.false;
  expect(el.hasAttribute('open')).to.be.false;

  await el.show();
  expect(el.open, 'the veto was one-shot').to.be.true;

  el.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
  await el.hide();
  expect(el.open, 'a vetoed close stays open').to.be.true;
  expect(el.hasAttribute('open')).to.be.true;
});

it('keeps the reflected open attribute in step when a veto arrives through the attribute', async () => {
  const el = (await fixture(html`<lr-alert style=${motionless}>Message</lr-alert>`)) as LyraAlert;
  el.addEventListener('lr-show', (event) => event.preventDefault());
  el.setAttribute('open', '');
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open'), 'the attribute cannot outlive the vetoed property').to.be.false;
});

it('never offers a veto for initially-open markup', async () => {
  let vetoable = 0;
  const el = (await fixture(html`<lr-alert open style=${motionless}>Message</lr-alert>`)) as LyraAlert;
  el.addEventListener('lr-show', (event) => { if (event.cancelable) vetoable += 1; });
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(vetoable, 'declarative state is not a transition').to.equal(0);
});

it('retints the close button hover fill through a scoped --lr-alert-close-hover-bg, independent of the shared color-mix tokens', async () => {
  const el = (await fixture(
    html`<lr-alert open closable style="${motionless} --lr-alert-close-hover-bg: rgb(1, 2, 3);">Message</lr-alert>`
  )) as LyraAlert;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  try {
    await hoverUntilMatched(close, 'the close button receives the pointer');
    await waitUntil(
      () => getComputedStyle(close).backgroundColor === 'rgb(1, 2, 3)',
      'the retinted hover background applies',
    );
  } finally {
    await resetMouse();
  }
});

describe('size ladder', () => {
  // Hardcoded in px (root font-size is 16px) rather than re-derived from the tokens the stylesheet
  // reads, so a token edit cannot make this test agree with itself. Padding is the ladder's INLINE
  // gutter on every side and the gap is constant across tiers, both taking <lr-callout>'s values so
  // a tiered alert and a tiered callout of the same size line up in one column. Their UNTIERED
  // states deliberately differ -- see the pre-ladder test below.
  const tiers = [
    { size: '2xs', padding: '2px', fontSize: '10px' },
    { size: 'xs', padding: '4px', fontSize: '12px' },
    { size: 's', padding: '8px', fontSize: '13px' },
    { size: 'm', padding: '12px', fontSize: '14px' },
    { size: 'l', padding: '16px', fontSize: '18px' },
    { size: 'xl', padding: '16px', fontSize: '20px' },
  ] as const;

  const base = (el: LyraAlert): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it('scales the panel padding and text together at every tier of the shared ladder', async () => {
    for (const tier of tiers) {
      const el = (await fixture(
        html`<lr-alert open size=${tier.size}>Saved</lr-alert>`,
      )) as LyraAlert;
      const cs = getComputedStyle(base(el));

      expect(cs.paddingTop, `size=${tier.size} block padding`).to.equal(tier.padding);
      expect(cs.paddingLeft, `size=${tier.size} inline padding`).to.equal(tier.padding);
      expect(cs.fontSize, `size=${tier.size} font-size`).to.equal(tier.fontSize);
      expect(cs.rowGap, `size=${tier.size} gap stays constant`).to.equal('8px');
      expect(el.size, `size=${tier.size} readback`).to.equal(tier.size);
    }
  });

  it('accepts the Web Awesome and Shoelace long-form tier spellings without normalizing them away', async () => {
    const aliases = [
      { alias: 'small', padding: '8px', fontSize: '13px' },
      { alias: 'medium', padding: '12px', fontSize: '14px' },
      { alias: 'large', padding: '16px', fontSize: '18px' },
    ] as const;

    for (const { alias, padding, fontSize } of aliases) {
      const el = (await fixture(html`<lr-alert open size=${alias}>Saved</lr-alert>`)) as LyraAlert;
      const cs = getComputedStyle(base(el));

      expect(cs.paddingLeft, `size=${alias} inline padding`).to.equal(padding);
      expect(cs.fontSize, `size=${alias} font-size`).to.equal(fontSize);
      // The CSS matches both spellings in one selector list, so the authored word survives.
      expect(el.size, `size=${alias} readback`).to.equal(alias);
      expect(el.getAttribute('size'), `size=${alias} attribute`).to.equal(alias);
    }
  });

  it('renders its pre-ladder panel untouched while size is unset, even inside a smaller text context', async () => {
    const wrapper = (await fixture(html`
      <div style="font-size: 10px"><lr-alert open>Saved</lr-alert></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-alert') as LyraAlert;
    await el.updateComplete;
    const cs = getComputedStyle(base(el));

    expect('size' in el, 'the opt-in property exists').to.equal(true);
    expect(el.size, 'unset readback').to.equal(undefined);
    expect(el.hasAttribute('size'), 'no attribute is invented').to.equal(false);
    // The ladder is explicit-only: with no tier the panel keeps the padding it always had and the
    // text size it inherits, so migrated Shoelace markup renders unchanged.
    expect(cs.paddingTop, 'pre-ladder block padding').to.equal('12px');
    expect(cs.paddingLeft, 'pre-ladder inline padding').to.equal('12px');
    expect(cs.fontSize, 'inherited font-size').to.equal('10px');
  });

  it('treats an unsupported tier as no size at all rather than snapping to one', async () => {
    const wrapper = (await fixture(html`
      <div style="font-size: 10px"><lr-alert open size="huge">Saved</lr-alert></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-alert') as LyraAlert;
    await el.updateComplete;
    const cs = getComputedStyle(base(el));

    expect(el.size, 'unsupported readback').to.equal(undefined);
    expect(el.hasAttribute('size'), 'the stale attribute is removed').to.equal(false);
    expect(cs.paddingLeft, 'pre-ladder inline padding').to.equal('12px');
    expect(cs.fontSize, 'inherited font-size').to.equal('10px');

    el.size = 'nonsense' as never;
    await el.updateComplete;
    expect(el.size, 'unsupported property write').to.equal(undefined);
    expect(el.hasAttribute('size'), 'no attribute after an unsupported write').to.equal(false);
  });

  it('keeps a tiered panel symmetrical under RTL', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl"><lr-alert open closable size="s">Saved</lr-alert></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-alert') as LyraAlert;
    await el.updateComplete;
    const cs = getComputedStyle(base(el));

    expect(cs.fontSize, 'tier font-size').to.equal('13px');
    // The tier sets one logical padding for all four sides, so mirroring cannot bias one edge.
    expect(cs.paddingLeft, 'inline-start padding').to.equal('8px');
    expect(cs.paddingRight, 'inline-end padding').to.equal('8px');
    expect(getComputedStyle(base(el)).direction, 'inherited direction').to.equal('rtl');
  });

  it('keeps the close control inside the clipped panel at the tiers whose gutter is tighter than its pull-out', async () => {
    // [part='base'] clips its overflow, and the close control is pulled outward so its glyph reads
    // level with the panel edge. At 2xs and xs the ladder gutter (2px, 4px) is at or below that
    // pull, so an unclamped pull puts part of a 2.5rem tappable target outside the panel, where it
    // is cut off rather than merely tight. Rect edges are compared as numbers, never as nodes.
    for (const size of ['2xs', 'xs', 's', 'm'] as const) {
      const el = (await fixture(
        html`<lr-alert open closable size=${size}>Saved</lr-alert>`,
      )) as LyraAlert;
      await el.updateComplete;
      const closeButton = el.shadowRoot!.querySelector<HTMLButtonElement>(
        '[part~="close-button"]',
      );
      expect(closeButton?.localName, `size=${size} close control renders`).to.equal('button');

      const panel = base(el).getBoundingClientRect();
      const close = closeButton!.getBoundingClientRect();

      expect(close.top >= panel.top, `size=${size} close control block-start stays inside`).to.equal(
        true,
      );
      expect(
        close.bottom <= panel.bottom,
        `size=${size} close control block-end stays inside`,
      ).to.equal(true);
      expect(
        close.right <= panel.right,
        `size=${size} close control inline-end stays inside`,
      ).to.equal(true);
      // The hit area itself is a WCAG 2.5.8 floor, not a density knob, so it does not shrink with
      // the tier, staying at 2.5rem against a 16px root.
      expect(close.height >= 36, `size=${size} tappable height holds the floor`).to.equal(true);
      expect(close.width >= 36, `size=${size} tappable width holds the floor`).to.equal(true);
    }
  });

  it('keeps the close control inside the clipped panel at the tightest tier under RTL', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl"><lr-alert open closable size="2xs">Saved</lr-alert></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-alert') as LyraAlert;
    await el.updateComplete;
    const closeButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]');
    expect(closeButton?.localName, 'close control renders').to.equal('button');
    const panel = base(el).getBoundingClientRect();
    const close = closeButton!.getBoundingClientRect();

    // margin-inline-end mirrors, so the clamped pull has to hold on the left edge here.
    expect(close.left >= panel.left, 'close control inline-end stays inside under RTL').to.equal(
      true,
    );
    expect(close.top >= panel.top, 'close control block-start stays inside under RTL').to.equal(
      true,
    );
  });

  it('keeps its tier and its open state across a disconnect and reconnect', async () => {
    const el = (await fixture(html`<lr-alert open size="s">Saved</lr-alert>`)) as LyraAlert;
    const parent = el.parentNode!;

    el.remove();
    parent.appendChild(el);
    await el.updateComplete;

    expect(el.size, 'readback after reconnect').to.equal('s');
    expect(el.getAttribute('size'), 'attribute after reconnect').to.equal('s');
    expect(el.open, 'open survives the reconnect').to.equal(true);
    expect(getComputedStyle(base(el)).paddingLeft, 'padding after reconnect').to.equal('8px');
  });

  it('is accessible while open, closable and tiered', async () => {
    const el = (await fixture(html`
      <lr-alert open closable size="l" variant="warning">
        <span slot="icon" aria-hidden="true">!</span>
        Review the pending changes.
      </lr-alert>
    `)) as LyraAlert;

    expect(el.size, 'tier applied').to.equal('l');
    await expect(el).to.be.accessible();
  });
});

for (const mountedAsToast of [false, true]) {
  it(`suspends a timed ${mountedAsToast ? 'toast' : 'inline'} alert while hidden and resumes its remaining duration`, async () => {
    const el = await fixture<LyraAlert>(html`
      <lr-alert duration="600" countdown="ltr" style=${motionless}>Saved</lr-alert>
    `);
    let hidden = false;
    const original = Object.getOwnPropertyDescriptor(document, 'hidden');
    const setHidden = (value: boolean) => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    try {
      const shown = oneEvent(el, 'lr-after-show');
      const completion = mountedAsToast ? el.toast() : el.show();
      await shown;
      // wait-reason: let a meaningful part of the countdown elapse before hiding the document
      await aTimeout(250);
      setHidden(true);
      // wait-reason: exceed the entire duration while hidden
      await aTimeout(700);
      expect(el.open, 'the alert stays open in a hidden document').to.equal(true);
      expect(el.shadowRoot!.querySelector('.countdown')!.getAnimations()[0]?.playState).to.equal('paused');
      setHidden(false);
      expect(el.open, 'remaining time is still available after returning').to.equal(true);
      await waitUntil(() => !el.open, 'the countdown resumes with its remaining time', { timeout: 525 });
      await completion;
    } finally {
      if (original) Object.defineProperty(document, 'hidden', original);
      else Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
}

it('restores the alert role after an authored role is removed', async () => {
  const alert = await fixture<HTMLElementTagNameMap['lr-alert']>(html`<lr-alert role="status">Saved</lr-alert>`);
  alert.removeAttribute('role');
  await alert.updateComplete;
  expect(alert.getAttribute('role')).to.equal('alert');
  expect(alert.role).to.equal('alert');
});

it('renders the countdown bar origin without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraAlert;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraAlert>(html`<lr-alert open countdown="rtl" duration="60000">Message</lr-alert>`);
    await el.updateComplete;
    el.countdown = 'ltr';
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const bar = el.shadowRoot!.querySelector<HTMLElement>('.countdown')!;
  expect(bar.style.transformOrigin.startsWith('left center')).to.equal(true);
});

it('resolves a vetoed hide() or show() immediately instead of awaiting an opposing in-flight transition', async () => {
  const el = await fixture<LyraAlert>(html`<lr-alert style="--lr-duration-fast: 240ms;">Message</lr-alert>`);
  let showFinished = false;
  const showStarted = oneEvent(el, 'lr-show');
  const showing = el.show().then(() => { showFinished = true; });
  await showStarted;

  el.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
  await el.hide();
  expect(showFinished, 'vetoed hide() resolved before the in-flight show() finished').to.equal(false);
  expect(el.open).to.equal(true);
  await showing;
  expect(showFinished).to.equal(true);

  let hideFinished = false;
  const hideStarted = oneEvent(el, 'lr-close-request');
  const hiding = el.hide().then(() => { hideFinished = true; });
  await hideStarted;

  el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
  await el.show();
  expect(hideFinished, 'vetoed show() resolved before the in-flight hide() finished').to.equal(false);
  expect(el.open).to.equal(false);
  await hiding;
  expect(hideFinished).to.equal(true);
});

it('keeps plaintext-isolated Latin messages aligned beside the leading icon under RTL', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl" style="inline-size: 480px">
      <lr-alert open closable><span slot="icon">!</span>Saved changes.</lr-alert>
    </div>
  `);
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  await el.updateComplete;
  const message = el.shadowRoot!.querySelector<HTMLElement>('[part="message"]')!;
  const slot = message.querySelector('slot')!;
  expect(getComputedStyle(slot).unicodeBidi).to.equal('plaintext');
  expect(getComputedStyle(slot).textAlign).to.equal('right');
  const textNode = [...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())!;
  const range = document.createRange();
  range.selectNodeContents(textNode);
  const textRect = range.getBoundingClientRect();
  const messageRect = message.getBoundingClientRect();
  expect(messageRect.right - textRect.right).to.be.at.most(4);
});

it('honors reentrant supersession and disconnect during lr-show and lr-close-request', async () => {
  // 1. Reentrant hide() inside lr-show supersedes opening and keeps alert closed.
  const el = await fixture<LyraAlert>(html`<lr-alert>Saved</lr-alert>`);
  let afterShowCount = 0;
  el.addEventListener('lr-after-show', () => { afterShowCount += 1; });
  el.addEventListener('lr-show', () => { void el.hide(); }, { once: true });
  await el.show();
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);
  expect(afterShowCount).to.equal(0);

  // 2. Reentrant show() inside lr-close-request supersedes closing before lr-hide and lr-close fire.
  await el.show();
  expect(el.open).to.equal(true);
  let hides = 0;
  let closes = 0;
  el.addEventListener('lr-hide', () => { hides += 1; });
  el.addEventListener('lr-close', () => { closes += 1; });
  el.addEventListener('lr-close-request', () => { void el.show(); }, { once: true });
  await el.hide();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(hides).to.equal(0);
  expect(closes).to.equal(0);

  // 3. Disconnect inside lr-close-request aborts before committing open=false and emitting lr-hide/lr-close.
  const el2 = await fixture<LyraAlert>(html`<lr-alert open>Saved 2</lr-alert>`);
  let el2Hides = 0;
  let el2Closes = 0;
  el2.addEventListener('lr-hide', () => { el2Hides += 1; });
  el2.addEventListener('lr-close', () => { el2Closes += 1; });
  el2.addEventListener('lr-close-request', () => { el2.remove(); }, { once: true });
  await el2.hide();
  expect(el2.open).to.equal(true);
  expect(el2Hides).to.equal(0);
  expect(el2Closes).to.equal(0);
});

it('sends no lr-close when an lr-hide listener reopens the alert', async () => {
  const el = await fixture<LyraAlert>(html`<lr-alert open>Saved</lr-alert>`);
  let closes = 0;
  el.addEventListener('lr-close', () => { closes += 1; });
  el.addEventListener('lr-hide', () => { el.open = true; }, { once: true });
  el.open = false;
  expect(el.open).to.equal(true);
  expect(closes).to.equal(0);
  await el.hide();
  expect(closes).to.equal(1);
});
