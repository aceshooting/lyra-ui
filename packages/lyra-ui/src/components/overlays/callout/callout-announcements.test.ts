import { LitElement } from 'lit';

import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE, acquireAnnouncementSink } from '../../../internal/announcer.js';
import { registerLyraLocaleDelta } from '../../../internal/localization.js';
import '../../lr-callout.js';
import type { LyraCallout } from '../../lr-callout.js';
import { settleLiveRegion, flushMutations } from '../../../../test/callout-fixtures.js';
import { sinkTexts } from '../../../../test/announcements.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-callout', 'accessible-label');

class CalloutLiveTextForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const callout = document.createElement('lr-callout');

    const headingWrapper = document.createElement('span');
    headingWrapper.slot = 'heading';
    const headingSlot = document.createElement('slot');
    headingSlot.name = 'heading';
    headingSlot.textContent = 'Fallback heading';
    headingWrapper.append(headingSlot);

    const messageWrapper = document.createElement('span');
    const messageSlot = document.createElement('slot');
    messageSlot.name = 'message';
    messageSlot.textContent = 'Fallback message';
    messageWrapper.append(messageSlot);

    callout.append(headingWrapper, messageWrapper);
    root.append(callout);
  }
}
if (!customElements.get('callout-live-text-forward-wrapper')) {
  customElements.define('callout-live-text-forward-wrapper', CalloutLiveTextForwardWrapper);
}

afterEach(() => {
  document.querySelectorAll('lr-callout').forEach((callout) => callout.remove());
});

for (const origin of ['client', 'server'])
it(`keeps initial content of a ${origin} render silent, then announces later mutations through light DOM`, async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  // A shadow root before the first connection is what marks a server render.
  if (origin === 'server') el.attachShadow({ mode: 'open' });
  el.textContent = 'Historical status';
  document.body.append(el);
  const firstUpdate = el.updateComplete;
  await firstUpdate;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(base.hasAttribute('role')).to.be.false;
  expect(base.hasAttribute('aria-live')).to.be.false;
  expect(polite.childElementCount).to.equal(0);
  await settleLiveRegion(el);
  expect(polite.childElementCount).to.equal(0);

  el.firstChild!.textContent = 'Fresh status';
  await flushMutations();
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal(['Fresh status']);
  el.remove();
});

it('announces direct child additions, removals, text changes, and heading property changes', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.heading = 'Initial heading';
  const initialMessage = document.createElement('span');
  initialMessage.textContent = 'Initial message';
  el.append(initialMessage);
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal([]);

  const added = document.createTextNode('  Added   detail  ');
  el.append(added);
  await flushMutations();
  initialMessage.remove();
  await flushMutations();
  added.textContent = 'Updated detail';
  await flushMutations();
  el.heading = 'New heading';
  await el.updateComplete;

  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal([
    'Initial heading Initial message Added detail',
    'Initial heading Added detail',
    'Initial heading Updated detail',
    'New heading Updated detail',
  ]);
  el.remove();
});

it('extracts and observes assigned text behind nested forwarding slots without mount noise', async () => {
  const wrapper = (await fixture(html`
    <callout-live-text-forward-wrapper>
      <strong id="forwarded-heading" slot="heading">Forwarded heading</strong>
      <span id="forwarded-message" slot="message">Initial forwarded message</span>
    </callout-live-text-forward-wrapper>
  `)) as CalloutLiveTextForwardWrapper;
  const el = wrapper.shadowRoot!.querySelector('lr-callout') as LyraCallout;
  await settleLiveRegion(el);
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(sink.childElementCount, 'initial forwarded content stays silent').to.equal(0);

  const message = wrapper.querySelector('#forwarded-message')!;
  message.textContent = 'Updated forwarded message';
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal(
    'Forwarded heading Updated forwarded message',
  );
  expect(sink.textContent).to.not.include('Fallback');

  (message as HTMLElement).hidden = true;
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal('Forwarded heading');
  (message as HTMLElement).hidden = false;
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal(
    'Forwarded heading Updated forwarded message',
  );

  const forwardingSlot = el.querySelector<HTMLSlotElement>('slot[name="message"]')!;
  const slotChanged = oneEvent(forwardingSlot, 'slotchange');
  const detail = document.createElement('span');
  detail.slot = 'message';
  detail.textContent = 'Added forwarded detail';
  wrapper.append(detail);
  await slotChanged;
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal(
    'Forwarded heading Updated forwarded message Added forwarded detail',
  );
  expect(sink.textContent).to.not.include('Fallback');
});

it('announces only the rendered shadow branch and closed details summary', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.heading = 'Initial heading';
  const shadowHost = document.createElement('div');
  const shadow = shadowHost.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<span>Rendered callout shadow</span><slot></slot>';
  const assigned = document.createElement('span');
  assigned.textContent = 'Rendered callout assignment';
  const unassigned = document.createElement('span');
  unassigned.slot = 'missing';
  unassigned.textContent = 'Unassigned callout leak';
  shadowHost.append(assigned, unassigned);
  const details = document.createElement('details');
  details.innerHTML = '<summary>Collapsed callout summary</summary><span>Collapsed callout body leak</span>';
  el.append(shadowHost, details);
  document.body.append(el);
  await settleLiveRegion(el);
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;

  el.heading = 'Updated heading';
  await el.updateComplete;

  expect(sink.lastElementChild?.textContent).to.equal(
    'Updated heading Rendered callout shadow Rendered callout assignment Collapsed callout summary',
  );

  details.open = true;
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal(
    'Updated heading Rendered callout shadow Rendered callout assignment Collapsed callout summary Collapsed callout body leak',
  );
  el.remove();
});

it('recomputes live text when a direct child moves into and out of the icon slot', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  const message = document.createElement('span');
  message.textContent = 'Visible status';
  el.append(message);
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  const before = polite.childElementCount;

  message.slot = 'icon';
  await flushMutations();
  expect(polite.childElementCount).to.equal(before);

  message.removeAttribute('slot');
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal('Visible status');
  expect(polite.childElementCount).to.equal(before + 1);
  el.remove();
});

it('announces a changed accessible context even when there is no visible message', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.setAttribute('aria-label', 'Initial context');
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;

  el.setAttribute('aria-label', 'Updated context');
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal('Updated context');
  el.remove();
});

it('keeps live-content tracking silent without animation frames in an ownerless document', async () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  const el = (await fixture(html`<lr-callout>Ownerless status</lr-callout>`)) as LyraCallout;
  el.remove();
  ownerless.body.append(ownerless.adoptNode(el));

  await el.updateComplete;
  await Promise.resolve();
  await Promise.resolve();
  el.heading = 'Detached document';
  await el.updateComplete;
  const sink = ownerless.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
  expect(sink?.textContent ?? '').to.equal('');
  el.remove();
});

it('extracts only rendered accessible message text and dedupes irrelevant mutations', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.closable = true;
  el.innerHTML = `
    <span slot="icon">ICON CHROME</span>
    <span id="message">
      Visible message
      <span id="aria-hidden" aria-hidden="true"><span aria-label="Hidden label">Hidden text</span></span>
      <span hidden>Hidden attribute text</span>
      <span inert>Inert text</span>
      <span style="display: none">CSS-hidden text</span>
      <span style="visibility: hidden">Hidden visibility text <span style="visibility: visible">Visible override</span></span>
      <span style="visibility: collapse">Collapsed visibility text <span style="visibility: visible">Collapsed override</span></span>
      <span id="named" aria-label="Named control"><b>Leaked descendant</b></span>
      <span aria-label="   ">Fallback child</span>
      <span id="hidden-parent" hidden><span aria-label="Revealed label">Hidden descendant</span></span>
      <span id="inert-parent" inert><span>Nested inert text</span></span>
    </span>
  `;
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  const message = el.querySelector('#message')!;
  const firstText = message.firstChild!;
  firstText.textContent = '  Updated    message  ';
  await flushMutations();

  expect(polite.lastElementChild?.textContent).to.equal(
    'Updated message Visible override Collapsed override Named control Fallback child',
  );
  expect(polite.childElementCount).to.equal(1);
  expect(polite.textContent).to.not.include('ICON CHROME');
  expect(polite.textContent).to.not.include('×');
  expect(polite.textContent).to.not.include('Hidden');
  expect(polite.textContent).to.not.include('Inert');
  expect(polite.textContent).to.not.include('CSS-hidden');
  expect(polite.textContent).to.not.include('Hidden visibility text');
  expect(polite.textContent).to.not.include('Collapsed visibility text');
  expect(polite.textContent).to.not.include('Leaked descendant');

  el.querySelector('#aria-hidden')!.textContent = 'Changed hidden text';
  el.querySelector('#named b')!.textContent = 'Changed leaked descendant';
  firstText.textContent = 'Updated message';
  el.querySelector('#inert-parent span')!.textContent = 'Changed nested inert text';
  await flushMutations();
  expect(
    polite.childElementCount,
    'mutations that preserve normalized accessible output stay silent',
  ).to.equal(1);

  el.querySelector('#named')!.setAttribute('aria-label', 'Renamed control');
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal(
    'Updated message Visible override Collapsed override Renamed control Fallback child',
  );
  expect(polite.childElementCount).to.equal(2);

  el.querySelector('#hidden-parent')!.removeAttribute('hidden');
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal(
    'Updated message Visible override Collapsed override Renamed control Fallback child Revealed label',
  );
  expect(polite.childElementCount).to.equal(3);
  el.remove();
});

it('does not announce updates while the host or a composed ancestor is hidden', async () => {
  const wrapper = (await fixture(html`
    <section><lr-callout>Initial callout</lr-callout></section>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-callout') as LyraCallout;
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;

  el.hidden = true;
  el.firstChild!.textContent = 'Hidden host update';
  await flushMutations();
  expect(polite.childElementCount, 'a hidden host is not a live update').to.equal(0);

  el.hidden = false;
  await flushMutations();
  const afterHostReveal = polite.childElementCount;
  wrapper.style.display = 'none';
  el.firstChild!.textContent = 'CSS-hidden ancestor update';
  await flushMutations();
  expect(polite.childElementCount).to.equal(afterHostReveal);

  wrapper.style.display = '';
  wrapper.setAttribute('inert', '');
  el.firstChild!.textContent = 'Inert ancestor update';
  await flushMutations();
  expect(polite.childElementCount).to.equal(afterHostReveal);

  wrapper.removeAttribute('inert');
  el.firstChild!.textContent = 'Visible callout update';
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal('Visible callout update');
});

it('routes danger mutations assertively and ordinary mutations politely', async () => {
  const el = (await fixture(html`<lr-callout variant="danger">Historical status</lr-callout>`)) as LyraCallout;
  await settleLiveRegion(el);
  const assertive = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  )!;
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  el.firstChild!.textContent = 'Danger update';
  await flushMutations();
  expect(assertive.textContent).to.equal('Danger update');
  expect(polite.childElementCount).to.equal(0);

  el.variant = 'success';
  await el.updateComplete;
  el.firstChild!.textContent = 'Ordinary update';
  await flushMutations();
  expect(polite.textContent).to.equal('Ordinary update');
});

it('routes an unset callout through its live composed contextual variant', async () => {
  const wrapper = await fixture(html`
    <div variant="danger"><lr-callout>Historical status</lr-callout></div>
  `);
  const el = wrapper.querySelector('lr-callout') as LyraCallout;
  expect(el.hasAttribute('variant')).to.be.false;
  await settleLiveRegion(el);
  const assertive = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  )!;
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  const assertiveBefore = assertive.childElementCount;
  const politeBefore = polite.childElementCount;

  el.firstChild!.textContent = 'Inherited danger update';
  await flushMutations();
  expect(assertive.lastElementChild?.textContent).to.equal('Inherited danger update');
  expect(assertive.childElementCount).to.equal(assertiveBefore + 1);
  expect(polite.childElementCount).to.equal(politeBefore);

  const assertiveAfterInherited = assertive.childElementCount;
  el.setAttribute('variant', 'success');
  el.firstChild!.textContent = 'Explicit ordinary update';
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal('Explicit ordinary update');
  expect(assertive.childElementCount).to.equal(assertiveAfterInherited);

  el.removeAttribute('variant');
  el.firstChild!.textContent = 'Inherited danger again';
  await flushMutations();
  expect(assertive.lastElementChild?.textContent).to.equal('Inherited danger again');

  wrapper.setAttribute('variant', 'success');
  el.firstChild!.textContent = 'Moved to ordinary context';
  await flushMutations();
  expect(polite.lastElementChild?.textContent).to.equal('Moved to ordinary context');

  const dangerContext = wrapper.ownerDocument.createElement('div');
  dangerContext.setAttribute('variant', 'danger');
  wrapper.append(dangerContext);
  dangerContext.append(el);
  await settleLiveRegion(el);
  const reconnectedAssertive = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  )!;
  const assertiveBeforeReconnectMutation = reconnectedAssertive.childElementCount;
  el.firstChild!.textContent = 'Reconnected danger context';
  await flushMutations();
  expect(reconnectedAssertive.lastElementChild?.textContent).to.equal('Reconnected danger context');
  expect(reconnectedAssertive.childElementCount).to.equal(assertiveBeforeReconnectMutation + 1);
});

it('keeps queued and detached changes silent across reconnect staging', async () => {
  const el = (await fixture(html`<lr-callout>Historical status</lr-callout>`)) as LyraCallout;
  await settleLiveRegion(el);
  const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
  expect(document.querySelector<HTMLElement>(selector)?.childElementCount).to.equal(0);

  el.firstChild!.textContent = 'Queued before detach';
  el.remove();
  expect(document.querySelector(selector) === null).to.be.true;
  el.firstChild!.textContent = 'Detached status';
  el.heading = 'Detached heading';
  const detachedAddition = document.createElement('span');
  detachedAddition.textContent = 'Detached addition';
  el.append(detachedAddition);
  document.body.append(el);
  detachedAddition.textContent = 'Reattached during staging';
  const reconnectedInitialUpdate = el.updateComplete;
  await reconnectedInitialUpdate;
  expect(document.querySelector<HTMLElement>(selector)?.childElementCount).to.equal(0);
  await settleLiveRegion(el);
  expect(document.querySelector<HTMLElement>(selector)?.childElementCount).to.equal(0);
  detachedAddition.textContent = 'After reconnect';
  await flushMutations();
  expect(document.querySelector<HTMLElement>(selector)?.textContent).to.equal(
    'Detached heading Detached status After reconnect',
  );
  el.remove();
});

it('rebinds mutation observation and announcement sinks after iframe adoption', async () => {
  const frame = document.createElement('iframe');
  const loaded = new Promise<void>((resolve) =>
    frame.addEventListener('load', () => resolve(), { once: true }),
  );
  document.body.append(frame);
  await loaded;

  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const OriginalFrameObserver = frameWindow.MutationObserver;
  let frameObserverConstructions = 0;
  frameWindow.MutationObserver = function (
    callback: MutationCallback,
  ): MutationObserver {
    frameObserverConstructions += 1;
    return new OriginalFrameObserver(callback);
  } as unknown as typeof MutationObserver;
  const adoptLocale = 'fr-x-callout-adopt';
  registerLyraLocaleDelta(adoptLocale, 'en', { close: 'Fermer' });
  let el: LyraCallout | undefined;
  const host = document.createElement('div');
  host.lang = adoptLocale;
  document.body.append(host);

  try {
    el = document.createElement('lr-callout') as LyraCallout;
    el.closable = true;
    el.textContent = 'Main document state';
    host.append(el);
    await settleLiveRegion(el);

    frameDocument.documentElement.lang = adoptLocale;
    frameDocument.body.setAttribute('variant', 'danger');
    frameDocument.body.append(el);
    const frameMessage = frameDocument.createElement('span');
    frameMessage.textContent = 'Iframe initial state';
    el.replaceChildren(frameMessage);
    await el.updateComplete;
    await settleLiveRegion(el);
    await waitUntil(() => frameObserverConstructions >= 2);
    await settleLiveRegion(el);

    expect(
      frameObserverConstructions,
      'both Lyra context and callout content observers use the adopted realm',
    ).to.be.at.least(2);
    expect(
      frameDocument.querySelector(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
      ) !== null,
      'the adopted document owns the live sink',
    ).to.be.true;
    const frameSink = frameDocument.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
    )!;
    expect(frameSink.childElementCount, 'adoption and staged content stay silent').to.equal(0);

    const addition = frameDocument.createElement('span');
    addition.textContent = 'Iframe update';
    el.append(addition);
    await flushMutations();
    expect(frameSink.lastElementChild?.textContent).to.equal(
      'Iframe initial state Iframe update',
    );
  } finally {
    el?.remove();
    host.remove();
    frameWindow.MutationObserver = OriginalFrameObserver;
    frame.remove();
  }
});

it('distributes an initial slotted heading while announcements are still off', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.innerHTML = '<span slot="heading">Initial heading</span>Initial message';
  document.body.append(el);
  await el.updateComplete;
  await Promise.resolve();
  await el.updateComplete;

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
  expect(heading.hidden).to.equal(false);
  expect(base.hasAttribute('role')).to.be.false;
  expect(base.hasAttribute('aria-live')).to.be.false;

  await settleLiveRegion(el);
  expect(document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )?.childElementCount).to.equal(0);
  el.remove();
});

it('announces its initial content on mount when announce is set, at the danger urgency', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.announce = true;
  el.setAttribute('variant', 'danger');
  el.heading = 'Deployment failed';
  el.append(document.createTextNode('Retry the release job.'));
  document.body.append(el);
  await settleLiveRegion(el);
  const assertive = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  )!;
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(el.getAttribute('announce'), 'announce reflects').to.equal('');
  expect(Array.from(assertive.children, (child) => child.textContent)).to.deep.equal([
    'Deployment failed Retry the release job.',
  ]);
  expect(polite.childElementCount, 'danger initial content uses the assertive sink only').to.equal(0);
  await expect(el).to.be.accessible();
  el.remove();
});

it('announces initial content politely and keeps later updates live, without repeating itself', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.announce = true;
  el.textContent = 'Import finished';
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal([
    'Import finished',
  ]);

  el.firstChild!.textContent = 'Import finished with warnings';
  await flushMutations();
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal([
    'Import finished',
    'Import finished with warnings',
  ]);
  el.remove();
});

it('keeps mount silent while announce is unset, with later updates still live', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.textContent = 'Import finished';
  document.body.append(el);
  await settleLiveRegion(el);
  expect(el.announce, 'announce defaults to false').to.equal(false);
  expect(el.hasAttribute('announce')).to.equal(false);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(polite.childElementCount, 'an unannounced callout stays silent on mount').to.equal(0);

  el.firstChild!.textContent = 'Import failed';
  await flushMutations();
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal(['Import failed']);
  el.remove();
});

it('keeps a closed announce callout silent on mount', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.announce = true;
  el.open = false;
  el.textContent = 'Nothing to see';
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(polite.childElementCount).to.equal(0);
  el.remove();
});

it('does not replay the initial announcement when an announce callout reconnects', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.announce = true;
  el.textContent = 'Session expired';
  document.body.append(el);
  await settleLiveRegion(el);
  expect(
    document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)
      ?.childElementCount,
  ).to.equal(1);

  el.remove();
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(polite.childElementCount, 'reconnect stages the existing content again').to.equal(0);

  el.firstChild!.textContent = 'Session restored';
  await flushMutations();
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal([
    'Session restored',
  ]);
  el.remove();
});

it('composes the initial announcement through the localized context template, under rtl too', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.announce = true;
  el.setAttribute('dir', 'rtl');
  el.strings = { calloutAnnouncementWithContext: '{content} ← {context}' };
  el.setAttribute('aria-label', 'Storage warning');
  el.textContent = 'Disk is nearly full';
  document.body.append(el);
  await settleLiveRegion(el);
  const polite = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(Array.from(polite.children, (child) => child.textContent)).to.deep.equal([
    'Disk is nearly full ← Storage warning',
  ]);
  el.remove();
});


describe('late-rendering child announcements', () => {
  it('announces a newly appended custom element once its shadow content renders', async () => {
    const tagName = 'lr-callout-late-render-test';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          private readonly root = this.attachShadow({ mode: 'open' });
          connectedCallback(): void {
            setTimeout(() => {
              this.root.innerHTML = '<span>Late rendered detail</span>';
            }, 20);
          }
        },
      );
    }
    const el = document.createElement('lr-callout') as LyraCallout;
    el.append('Saved');
    document.body.append(el);
    await settleLiveRegion(el);
    const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;

    el.replaceChildren('Saved ', document.createElement(tagName));
    await waitUntil(() => sink.lastElementChild?.textContent === 'Saved Late rendered detail');
    el.remove();
  });

  it('announces an initially slotted custom element whose shadow content renders after arming', async () => {
    const tagName = 'lr-callout-initial-late-test';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          private readonly root = this.attachShadow({ mode: 'open' });
          connectedCallback(): void {
            setTimeout(() => {
              this.root.innerHTML = '<span>Late rendered detail</span>';
            }, 300);
          }
        },
      );
    }
    const el = document.createElement('lr-callout') as LyraCallout;
    el.append('Saved ', document.createElement(tagName));
    document.body.append(el);
    await settleLiveRegion(el);
    const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
    await waitUntil(() => sink.lastElementChild?.textContent === 'Saved Late rendered detail');
    el.remove();
  });
});


describe('lazy custom-element announcement content', () => {
  it('observes a Lit child defined after arming and its subsequent delayed render', async () => {
    const tagName = `test-callout-lazy-lit-child-${crypto.randomUUID()}`;
    let release!: () => void;
    const renderReady = new Promise<void>((resolve) => { release = resolve; });
    const el = document.createElement('lr-callout') as LyraCallout;
    const child = document.createElement(tagName);
    el.append('Saved ');
    el.append(child);
    document.body.append(el);
    try {
      await settleLiveRegion(el);
      customElements.define(tagName, class extends LitElement {
        protected override async scheduleUpdate(): Promise<void> {
          await renderReady;
          await super.scheduleUpdate();
        }
        protected override render() { return html`<span>Lazy rendered detail</span>`; }
      });
      await customElements.whenDefined(tagName);
      release();
      const sink = document.querySelector<HTMLElement>(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
      )!;
      await waitUntil(() => sink.lastElementChild?.textContent === 'Saved Lazy rendered detail');
    } finally {
      release();
      el.remove();
    }
  });

  it('seeds plain silent callout mounts without getComputedStyle and omits the close button unless closable', async () => {
    const origGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    window.getComputedStyle = ((...args: Parameters<typeof window.getComputedStyle>) => {
      styleReads += 1;
      return origGetComputedStyle.apply(window, args);
    }) as typeof window.getComputedStyle;
    try {
      const el = await fixture<LyraCallout>(html`<lr-callout>Plain status message</lr-callout>`);
      await el.updateComplete;
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      expect(styleReads, 'silent plain mount avoids getComputedStyle').to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="close-button"]') === null).to.equal(true);

      el.closable = true;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="close-button"]') !== null).to.equal(true);
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  });
});

it('announces the first reveal of a message that a page rule hid, beside an SVG element named slot', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>.late-message > span { display: none }</style>
    <lr-callout class="late-message"><span>Payment failed</span><svg aria-hidden="true"><slot></slot></svg></lr-callout>
  </div>`);
  const el = wrapper.querySelector<LyraCallout>('lr-callout')!;
  await settleLiveRegion(el);
  const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  el.querySelector('span')!.style.display = 'block';
  await waitUntil(() => sink.lastElementChild?.textContent === 'Payment failed');
});

it('announces many changes of one task once each and in order, without a style read after a write', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>${[0, 1, 2, 3, 4, 5].map((index) =>
    html`<lr-callout variant=${index % 2 ? 'danger' : 'neutral'}><p>Start ${index}</p></lr-callout>`)}</div>`);
  const callouts = [...wrapper.querySelectorAll<LyraCallout>('lr-callout')];
  for (const el of callouts) await settleLiveRegion(el);
  const written = () => sinkTexts('polite').length + sinkTexts('assertive').length;
  const { getComputedStyle: original } = window;
  const before = written();
  let late = 0;
  window.getComputedStyle = (...args) => {
    if (written() > before) late += 1;
    return original.apply(window, args);
  };
  try {
    callouts.forEach((el, index) => { el.querySelector('p')!.textContent = `Next ${index}`; });
    callouts[2]!.open = false;
    callouts[3]!.remove();
    await waitUntil(() => sinkTexts('assertive').includes('Next 5'));
  } finally {
    window.getComputedStyle = original;
  }
  expect(late).to.equal(0);
  expect(sinkTexts('polite').slice(-2)).to.deep.equal(['Next 0', 'Next 4']);
  expect(sinkTexts('assertive').slice(-2)).to.deep.equal(['Next 1', 'Next 5']);
  expect([...sinkTexts('polite'), ...sinkTexts('assertive')].filter((text) => text.startsWith('Next'))).to.have.length(4);
});

it('hears a component that attached its shadow root after the last look, once other text changes', async () => {
  const name = 'callout-late-root';
  if (!customElements.get(name)) customElements.define(name, class extends HTMLElement {});
  const el = await fixture<LyraCallout>(html`<lr-callout><p>Import</p><callout-late-root></callout-late-root></lr-callout>`);
  await settleLiveRegion(el);
  const root = el.querySelector(name)!.attachShadow({ mode: 'open' });
  root.innerHTML = '<span>10 rows</span>';
  el.querySelector('p')!.textContent = 'Import running';
  await waitUntil(() => sinkTexts().at(-1) === 'Import running 10 rows');
  root.querySelector('span')!.textContent = '20 rows';
  await waitUntil(() => sinkTexts().at(-1) === 'Import running 20 rows');
});

describe('changes arriving after a batched callout announcement is queued', () => {
  it('drops the queued announcement when the callout closes before flush', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Start</p></lr-callout>`);
    await settleLiveRegion(el);
    el.querySelector('p')!.textContent = 'First';
    await Promise.resolve();
    el.open = false;
    await el.updateComplete;
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal([]);
    expect(sinkTexts('assertive')).to.deep.equal([]);
  });

  it('announces only the replacement text when closed and reopened with new text', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Start</p></lr-callout>`);
    await settleLiveRegion(el);
    el.querySelector('p')!.textContent = 'First';
    await Promise.resolve();
    el.open = false;
    el.querySelector('p')!.textContent = 'Second';
    el.open = true;
    await el.updateComplete;
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Second']);
  });

  it('announces once when closed and reopened with the same text', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Start</p></lr-callout>`);
    await settleLiveRegion(el);
    el.querySelector('p')!.textContent = 'First';
    await Promise.resolve();
    el.open = false;
    el.open = true;
    await el.updateComplete;
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['First']);
  });

  for (const [label, markup] of [
    ['explicit variant="neutral"', html`<lr-callout variant="neutral"><p>Start</p></lr-callout>`],
    ['unset variant', html`<lr-callout><p>Start</p></lr-callout>`],
  ] as const) {
    it(`reroutes to assertive and never leaks politely when ${label} flips to danger`, async () => {
      const el = await fixture<LyraCallout>(markup);
      await settleLiveRegion(el);
      el.querySelector('p')!.textContent = 'First';
      await Promise.resolve();
      el.variant = 'danger';
      await el.updateComplete;
      await flushMutations();
      expect(sinkTexts('polite')).to.deep.equal([]);
      expect(sinkTexts('assertive')).to.deep.equal(['First']);
    });
  }

  it('announces nothing when the queued text is emptied before flush', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Start</p></lr-callout>`);
    await settleLiveRegion(el);
    el.querySelector('p')!.textContent = 'First';
    await Promise.resolve();
    el.querySelector('p')!.textContent = '';
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal([]);
    expect(sinkTexts('assertive')).to.deep.equal([]);
  });

  it('flushes the queued announcement ahead of a direct sink write without duplicating it', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Start</p></lr-callout>`);
    await settleLiveRegion(el);
    const direct = acquireAnnouncementSink('polite');
    try {
      el.querySelector('p')!.textContent = 'First';
      await Promise.resolve();
      expect(direct.announce('Direct')).to.equal(true);
      expect(sinkTexts('polite')).to.deep.equal(['First', 'Direct']);
      await flushMutations();
      expect(sinkTexts('polite')).to.deep.equal(['First', 'Direct']);
    } finally {
      direct.release();
    }
  });

  it('announces once when aria-label is set to match the queued text before flush', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Start</p></lr-callout>`);
    await settleLiveRegion(el);
    el.querySelector('p')!.textContent = 'Saved';
    await Promise.resolve();
    el.setAttribute('aria-label', 'Saved');
    await el.updateComplete;
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Saved']);
    expect(sinkTexts('assertive')).to.deep.equal([]);
  });
});

describe('callout baseline seeding style reads and visibility contracts', () => {
  const readsEveryAncestor = CSS.supports('-webkit-backdrop-filter', 'none');

  it('bounds getComputedStyle and checkVisibility during silent baseline seeding without reading ancestors', async function () {
    if (readsEveryAncestor) this.skip();
    const wrapper = await fixture<HTMLElement>(html`<div><div><div><div></div></div></div></div>`);
    const mountPoint = wrapper.querySelector('div > div > div')!;
    const origStyle = window.getComputedStyle;
    const origCheck = Element.prototype.checkVisibility;
    let styleReads = 0;
    let visibilityChecks = 0;
    window.getComputedStyle = ((...args: Parameters<typeof window.getComputedStyle>) => {
      styleReads += 1;
      return origStyle.apply(window, args);
    }) as typeof window.getComputedStyle;
    if (typeof origCheck === 'function') {
      Element.prototype.checkVisibility = function (...args: Parameters<Element['checkVisibility']>) {
        visibilityChecks += 1;
        return origCheck.apply(this, args);
      };
    }
    try {
      const rich = document.createElement('lr-callout') as LyraCallout;
      rich.innerHTML = '<p>Initial status</p>';
      mountPoint.append(rich);
      await settleLiveRegion(rich);
      expect(styleReads, 'rich callout reads style only for callout and slotted paragraph').to.be.at.most(2);

      styleReads = 0;
      visibilityChecks = 0;
      const plain = document.createElement('lr-callout') as LyraCallout;
      plain.textContent = 'Plain status';
      mountPoint.append(plain);
      await settleLiveRegion(plain);
      expect(styleReads, 'plain callout reads style only for the callout itself').to.equal(1);
      if (typeof origCheck === 'function') {
        expect(visibilityChecks, 'plain callout checks visibility once').to.equal(1);
      }
    } finally {
      window.getComputedStyle = origStyle;
      if (origCheck) Element.prototype.checkVisibility = origCheck;
    }
  });

  it('excludes text hidden by page CSS display:none and visibility:hidden rules from the initial baseline', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>
        .css-hide-display p { display: none; }
        .css-hide-visibility p { visibility: hidden; }
      </style>
      <lr-callout class="css-hide-display"><p>Display hidden</p></lr-callout>
      <lr-callout class="css-hide-visibility"><p>Visibility hidden</p></lr-callout>
    </div>`);
    const [displayCallout, visibilityCallout] = [...wrapper.querySelectorAll<LyraCallout>('lr-callout')] as [LyraCallout, LyraCallout];
    await settleLiveRegion(displayCallout);
    await settleLiveRegion(visibilityCallout);
    expect(sinkTexts('polite')).to.deep.equal([]);

    displayCallout.querySelector('p')!.style.display = 'block';
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Display hidden']);

    visibilityCallout.querySelector('p')!.style.visibility = 'visible';
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Display hidden', 'Visibility hidden']);
  });

  it('seeds an empty baseline for a hidden callout so revealing it later announces properly', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-callout id="attr-hidden" hidden><p>Deferred notice</p></lr-callout>
      <div id="css-wrap" style="display: none"><lr-callout id="css-hidden"><p>Wrapped notice</p></lr-callout></div>
    </div>`);
    const attrHidden = wrapper.querySelector<LyraCallout>('#attr-hidden')!;
    const cssWrap = wrapper.querySelector<HTMLElement>('#css-wrap')!;
    const cssHidden = wrapper.querySelector<LyraCallout>('#css-hidden')!;
    await settleLiveRegion(attrHidden);
    await settleLiveRegion(cssHidden);
    expect(sinkTexts('polite')).to.deep.equal([]);

    attrHidden.hidden = false;
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Deferred notice']);

    cssWrap.style.display = '';
    cssHidden.querySelector('p')!.textContent = 'Wrapped notice';
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Deferred notice', 'Wrapped notice']);
  });

  it('announces the first content change immediately after mount while deduping an unchanged baseline', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><p>Initial notice</p></lr-callout>`);
    await settleLiveRegion(el);
    const polite = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(polite !== null, 'eager polite sink is mounted ahead of first update').to.equal(true);
    expect(sinkTexts('polite')).to.deep.equal([]);

    el.querySelector('p')!.textContent = '  Initial   notice  ';
    await flushMutations();
    expect(sinkTexts('polite'), 'equivalent normalized text stays silent').to.deep.equal([]);

    el.querySelector('p')!.textContent = 'Updated notice';
    await flushMutations();
    expect(sinkTexts('polite')).to.deep.equal(['Updated notice']);
  });
});
