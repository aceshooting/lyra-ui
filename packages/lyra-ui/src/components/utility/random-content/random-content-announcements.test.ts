import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-random-content.js';
import type { LyraRandomContent } from '../../lr-random-content.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { shownIds } from '../../../../test/random-content-fixtures.js';

class RandomContentLiveTextForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const randomContent = document.createElement('lr-random-content');
    randomContent.mode = 'sequence';
    const candidate = document.createElement('div');
    const forwardingSlot = document.createElement('slot');
    forwardingSlot.textContent = 'Fallback selection';
    candidate.append(forwardingSlot);
    randomContent.append(candidate);
    root.append(randomContent);
  }
}
if (!customElements.get('random-content-live-text-forward-wrapper')) {
  customElements.define('random-content-live-text-forward-wrapper', RandomContentLiveTextForwardWrapper);
}

it('suppresses mount announcements, appends every manual selection, and keeps timer-driven autoplay silent', async () => {
  const idle = (await fixture(html`
    <lr-random-content mode="sequence"
      ><div>One</div>
      <div>Two</div></lr-random-content
    >
  `)) as LyraRandomContent;
  await idle.updateComplete;
  const idleBase = idle.shadowRoot!.querySelector('[part="base"]')!;
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(idleBase.hasAttribute('aria-live')).to.be.false;
  expect(idleBase.hasAttribute('role')).to.be.false;
  expect(sink.childElementCount).to.equal(0);
  idle.randomize();
  idle.randomize();
  idle.randomize();
  expect([...sink.children].map((node) => node.textContent)).to.deep.equal(['Two', 'One', 'Two']);

  const autoplaying = (await fixture(html`
    <lr-random-content autoplay autoplay-interval="10000" mode="sequence">
      <div>Auto one</div>
      <div>Auto two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await autoplaying.updateComplete;
  const autoBase = autoplaying.shadowRoot!.querySelector('[part="base"]')!;
  const before = sink.childElementCount;
  autoplaying.randomize();
  expect(autoBase.hasAttribute('aria-live')).to.be.false;
  expect(sink.childElementCount, 'manual randomize announces even while autoplay is enabled').to.equal(before + 1);
  expect(sink.lastElementChild?.textContent).to.equal('Auto two');
});

it('excludes nested hidden and aria-hidden descendants from manual-selection announcements', async () => {
  const el = (await fixture(html`
    <lr-random-content mode="sequence">
      <div>Initial</div>
      <div>
        Visible
        <span hidden>native hidden text</span>
        <span aria-hidden=" TRUE ">ARIA hidden <strong>nested text</strong></span>
        <span style="display: none">CSS display hidden</span>
        <span style="visibility: hidden"
          >CSS visibility hidden <span style="visibility: visible">Visibility override</span></span
        >
        <span style="content-visibility: hidden">CSS content hidden</span>
        <span>ending</span>
      </div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;

  el.randomize();

  expect(sink.lastElementChild?.textContent).to.equal('Visible Visibility override ending');
});

it('extracts and observes assigned text behind a nested forwarding slot without mount noise', async () => {
  const wrapper = (await fixture(html`
    <random-content-live-text-forward-wrapper>
      <span id="forwarded-selection">Initial forwarded selection</span>
    </random-content-live-text-forward-wrapper>
  `)) as RandomContentLiveTextForwardWrapper;
  const el = wrapper.shadowRoot!.querySelector('lr-random-content') as LyraRandomContent;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(sink.childElementCount, 'initial forwarded content stays silent').to.equal(0);

  wrapper.querySelector('#forwarded-selection')!.textContent = 'Updated forwarded selection';
  await Promise.resolve();
  await Promise.resolve();
  expect(sink.lastElementChild?.textContent).to.equal('Updated forwarded selection');
  expect(sink.textContent).to.not.include('Fallback');

  const selection = wrapper.querySelector('#forwarded-selection') as HTMLElement;
  const countBeforeHide = sink.childElementCount;
  selection.hidden = true;
  await Promise.resolve();
  await Promise.resolve();
  expect(sink.childElementCount, 'hiding all selected text does not append an empty message').to.equal(countBeforeHide);
  selection.hidden = false;
  await Promise.resolve();
  await Promise.resolve();
  expect(sink.lastElementChild?.textContent).to.equal('Updated forwarded selection');
  expect(sink.childElementCount).to.equal(countBeforeHide + 1);

  const forwardingSlot = el.querySelector<HTMLSlotElement>('slot')!;
  const slotChanged = oneEvent(forwardingSlot, 'slotchange');
  const detail = document.createElement('span');
  detail.textContent = 'Added forwarded detail';
  wrapper.append(detail);
  await slotChanged;
  await Promise.resolve();
  expect(sink.lastElementChild?.textContent).to.equal('Updated forwarded selection Added forwarded detail');
  expect(sink.textContent).to.not.include('Fallback');
});

it('announces rendered shadow content and image alternatives without leaking an unassigned named slot', async () => {
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.mode = 'sequence';
  const initial = document.createElement('div');
  initial.textContent = 'Initial selection';
  const candidate = document.createElement('div');
  const shadowHost = document.createElement('div');
  const shadow = shadowHost.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<span>Rendered shadow selection</span><slot></slot>';
  const assigned = document.createElement('span');
  assigned.textContent = 'Rendered assigned selection';
  const unassigned = document.createElement('span');
  unassigned.slot = 'missing';
  unassigned.textContent = 'Unassigned selection leak';
  shadowHost.append(assigned, unassigned);
  const image = document.createElement('img');
  image.alt = 'Selection diagram';
  candidate.append(shadowHost, image);
  el.append(initial, candidate);
  document.body.append(el);
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;

  el.randomize();

  expect(sink.lastElementChild?.textContent).to.equal(
    'Rendered shadow selection Rendered assigned selection Selection diagram',
  );
  el.remove();
});

it('observes live accessible text inside a selected open shadow root', async () => {
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.mode = 'sequence';
  const candidate = document.createElement('div');
  const shadow = candidate.attachShadow({ mode: 'open' });
  const text = document.createElement('span');
  text.textContent = 'Initial shadow selection';
  shadow.append(text);
  el.append(candidate);
  document.body.append(el);
  try {
    await el.updateComplete;
    await Promise.resolve();
    const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
    expect(sink.childElementCount, 'mount remains silent').to.equal(0);

    text.textContent = 'Updated shadow selection';
    await Promise.resolve();
    await Promise.resolve();

    expect(sink.lastElementChild?.textContent).to.equal('Updated shadow selection');
  } finally {
    el.remove();
  }
});

it('observes live text in an aria-labelledby target outside the selected subtree', async () => {
  const container = (await fixture(html`
    <div><span id="external-selection-label">Initial external label</span></div>
  `)) as HTMLDivElement;
  const label = container.querySelector('#external-selection-label')!;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.mode = 'sequence';
  const candidate = document.createElement('div');
  candidate.setAttribute('aria-labelledby', 'external-selection-label');
  candidate.textContent = 'Ignored fallback';
  el.append(candidate);
  container.append(el);
  await el.updateComplete;
  await Promise.resolve();
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(sink.childElementCount, 'mount remains silent').to.equal(0);

  label.textContent = 'Updated external label';
  await Promise.resolve();
  await Promise.resolve();

  expect(sink.lastElementChild?.textContent).to.equal('Updated external label');
});

it('wakes a missing external label only when its referenced id appears', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.mode = 'sequence';
  const candidate = document.createElement('div');
  candidate.setAttribute('aria-labelledby', 'later-selection-label');
  candidate.textContent = 'Fallback';
  el.append(candidate);
  container.append(el);
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  const unrelated = document.createElement('span');
  unrelated.id = 'unrelated-selection-label';
  container.append(unrelated);
  await Promise.resolve();
  expect(sink.childElementCount).to.equal(0);
  const label = document.createElement('span');
  label.textContent = 'Later external label';
  container.append(label);
  label.id = 'later-selection-label';
  await Promise.resolve();
  await Promise.resolve();
  expect(sink.lastElementChild?.textContent).to.equal('Later external label');
});

it('keeps explicit randomize() silent while the component host is hidden', async () => {
  const el = (await fixture(html`
    <lr-random-content hidden mode="sequence">
      <div>One</div>
      <div>Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;

  el.randomize();
  expect(sink.childElementCount, 'a hidden source must not speak through a document sink').to.equal(0);

  el.hidden = false;
  el.randomize();
  expect(sink.lastElementChild?.textContent).to.equal('One');
});

it('rebinds observer, media-query, timer, eligibility, and announcement work to an adopted iframe realm', async () => {
  const container = (await fixture(html`<div><iframe></iframe></div>`)) as HTMLDivElement;
  const iframe = container.querySelector('iframe')!;
  const ownerWindow = iframe.contentWindow!;
  const ownerDocument = iframe.contentDocument!;
  const originalMatchMedia = ownerWindow.matchMedia;
  const originalSetInterval = ownerWindow.setInterval;
  const originalClearInterval = ownerWindow.clearInterval;
  const originalMutationObserver = ownerWindow.MutationObserver;
  let matchMediaCalls = 0;
  let setIntervalCalls = 0;
  let clearIntervalCalls = 0;
  let mutationObserverConstructions = 0;
  let el: LyraRandomContent | undefined;

  try {
    ownerWindow.matchMedia = ((query: string) => {
      matchMediaCalls += 1;
      return originalMatchMedia.call(ownerWindow, query);
    }) as typeof ownerWindow.matchMedia;
    ownerWindow.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      setIntervalCalls += 1;
      return originalSetInterval.call(ownerWindow, handler, timeout, ...args);
    }) as typeof ownerWindow.setInterval;
    ownerWindow.clearInterval = ((id?: number) => {
      clearIntervalCalls += 1;
      originalClearInterval.call(ownerWindow, id);
    }) as typeof ownerWindow.clearInterval;
    class RecordingMutationObserver extends originalMutationObserver {
      constructor(callback: MutationCallback) {
        mutationObserverConstructions += 1;
        super(callback);
      }
    }
    Object.defineProperty(ownerWindow, 'MutationObserver', {
      configurable: true,
      writable: true,
      value: RecordingMutationObserver,
    });

    el = document.createElement('lr-random-content') as LyraRandomContent;
    el.autoplay = true;
    el.autoplayInterval = 10_000;
    el.items = 3;
    el.mode = 'sequence';
    el.innerHTML = '<div id="main-one">Main one</div><div id="main-two">Main two</div>';
    container.prepend(el);
    await el.updateComplete;
    const mainSink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;

    ownerDocument.adoptNode(el);
    ownerDocument.body.append(el);
    await el.updateComplete;

    const frameChild = ownerDocument.createElement('div');
    frameChild.id = 'frame-three';
    frameChild.textContent = 'Frame three';
    el.append(frameChild);
    await new Promise((resolve) => ownerWindow.setTimeout(resolve, 0));
    await el.updateComplete;

    expect(el.ownerDocument === ownerDocument).to.be.true;
    expect(shownIds(el).sort()).to.deep.equal(['frame-three', 'main-one', 'main-two']);
    expect(matchMediaCalls).to.be.greaterThan(0);
    expect(setIntervalCalls).to.be.greaterThan(0);
    expect(mutationObserverConstructions).to.be.greaterThan(0);
    expect(mainSink.isConnected, 'the old document sink is released during adoption').to.be.false;

    const frameSink = ownerDocument.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
    const beforeManualSelection = frameSink.childElementCount;
    el.randomize();
    expect(frameSink.childElementCount).to.equal(beforeManualSelection + 1);
    expect(frameSink.lastElementChild?.textContent).to.equal('Main one Main two Frame three');

    el.remove();
    expect(clearIntervalCalls).to.be.greaterThan(0);
    expect(frameSink.isConnected, 'the adopted document sink is released on disconnect').to.be.false;
  } finally {
    el?.remove();
    ownerWindow.matchMedia = originalMatchMedia;
    ownerWindow.setInterval = originalSetInterval;
    ownerWindow.clearInterval = originalClearInterval;
    Object.defineProperty(ownerWindow, 'MutationObserver', {
      configurable: true,
      writable: true,
      value: originalMutationObserver,
    });
  }
});

it('releases its sink on disconnect and reacquires silently on reconnect', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.mode = 'sequence';
  el.innerHTML = '<div>First</div><div>Second</div>';
  container.append(el);
  await el.updateComplete;
  let sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(sink.childElementCount).to.equal(0);
  el.randomize();
  expect(sink.lastElementChild?.textContent).to.equal('Second');

  el.remove();
  expect(sink.isConnected).to.be.false;
  el.items = 2;
  container.append(el);
  await el.updateComplete;
  sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(
    sink.childElementCount,
    'a detached items update that flushes during reconnect is baseline, not an announcement',
  ).to.equal(0);
  el.randomize();
  expect(sink.childElementCount).to.equal(1);
});

it('ignores queued focusout and slotchange work after disconnect', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay autoplay-interval="1000">
      <button id="first">First</button>
      <button id="second">Second</button>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  let changes = 0;
  el.addEventListener('lr-content-change', () => changes++);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  el.remove();
  const changesAtDisconnect = changes;

  const added = document.createElement('button');
  added.textContent = 'Added while detached';
  el.append(added);
  (el.shadowRoot!.querySelector('slot') as HTMLSlotElement).dispatchEvent(new Event('slotchange'));
  await Promise.resolve();

  expect((el as unknown as { timer: { handle?: number } }).timer.handle).to.equal(undefined);
  expect(changes).to.equal(changesAtDisconnect);
  for (const child of Array.from(el.children) as HTMLElement[]) {
    expect(child.hidden).to.be.false;
  }
});

it('announces only its name when the shown item has no text', async () => {
  const el = await fixture<LyraRandomContent>(html`<lr-random-content mode="sequence" aria-label="Tip of the day">
    <p>Save often</p><p></p></lr-random-content>`);
  await el.updateComplete;
  el.randomize();
  await el.updateComplete;
  await waitUntil(() => sinkTexts().includes('Tip of the day'));
});
