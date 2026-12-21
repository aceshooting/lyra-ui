import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { ownedTimerPending } from '../../../../test/timer-probe.js';
import '../../lr-random-content.js';
import type { LyraRandomContent } from '../../lr-random-content.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { shownChild, shownIds } from '../../../../test/random-content-fixtures.js';

it('restarts autoplay after a disconnect/reconnect cycle instead of leaving it permanently stopped', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.autoplay = true;
  el.setAttribute('autoplay-interval', '1000');
  el.setAttribute('mode', 'sequence');
  el.innerHTML = '<div id="d0">0</div><div id="d1">1</div>';
  container.append(el);
  await el.updateComplete;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle, 'autoplay should be running after the initial connect').to.not.be.undefined;

  el.remove();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle, 'disconnect must stop the timer').to.be.undefined;

  container.append(el);
  await el.updateComplete;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle, 'reconnecting must restart autoplay -- firstUpdated() never runs again').to.not.be
    .undefined;
});

it('clears stale focus-within suspension across a focused disconnect/reconnect cycle', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.autoplay = true;
  el.autoplayInterval = 1000;
  el.mode = 'sequence';
  el.innerHTML = '<button id="focused-reconnect">Focused</button><button>Other</button>';
  container.append(el);
  await el.updateComplete;

  (el.querySelector('#focused-reconnect') as HTMLButtonElement).focus();
  await Promise.resolve();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.be.undefined;

  el.remove();
  container.append(el);
  await el.updateComplete;
  await Promise.resolve();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.not.be.undefined;
});

it('immediately reapplies one configured selection on reconnect without enabling mount announcements', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.setAttribute('mode', 'sequence');
  el.innerHTML = '<div id="reconnect-0">0</div><div id="reconnect-1">1</div>';
  container.append(el);
  await el.updateComplete;
  expect(shownIds(el).length).to.equal(1);

  el.remove();
  expect(shownIds(el).length).to.equal(2);
  container.append(el);
  await el.updateComplete;

  expect(shownIds(el).length).to.equal(1);
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(sink.childElementCount).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-live')).to.be.false;
});

it('keeps the same selection and emits no lr-content-change on a pure reconnect', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-random-content') as LyraRandomContent;
  el.setAttribute('mode', 'sequence');
  el.innerHTML = '<div id="keep-0">0</div><div id="keep-1">1</div><div id="keep-2">2</div>';
  container.append(el);
  await el.updateComplete;
  el.randomize();
  await el.updateComplete;
  const before = shownIds(el);
  expect(before.length).to.equal(1);
  expect(before[0]).to.not.equal('keep-0');

  let changes = 0;
  el.addEventListener('lr-content-change', () => (changes += 1));
  el.remove();
  container.append(el);
  await el.updateComplete;
  await Promise.resolve();
  expect(shownIds(el)).to.deep.equal(before);
  expect(changes).to.equal(0);
});

it('autoplay ticks at the clamped 1000ms floor and stops on disconnect', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay autoplay-interval="10" mode="sequence">
      <div id="a0">0</div>
      <div id="a1">1</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  expect(shownChild(el).id).to.equal('a0');
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  const announcementsBeforeTick = sink.childElementCount;

  // autoplay-interval="10" is clamped up to the 1000ms floor -- confirm no
  // tick has happened well before that floor.
  // wait-reason: negative assertion, no tick may happen before the clamped 1000ms autoplay floor
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(shownChild(el).id).to.equal('a0');

  const eventPromise = oneEvent(el, 'lr-content-change');
  await eventPromise;
  await el.updateComplete;
  expect(shownChild(el).id).to.equal('a1');
  expect(sink.childElementCount, 'timer-driven selections stay silent').to.equal(announcementsBeforeTick);

  let firedAfterDisconnect = false;
  el.addEventListener('lr-content-change', () => (firedAfterDisconnect = true));
  el.remove();
  // wait-reason: negative assertion, no timer-driven selection may fire after disconnect (longer than the 1000ms autoplay floor)
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(firedAfterDisconnect).to.be.false;
  expect(
    ([...el.children] as HTMLElement[]).every((child) => !child.hidden),
    'disconnect restores the author-owned visibility state instead of freezing the last managed selection',
  ).to.be.true;
});

it('pauses autoplay while focus is inside and never hides the focused subtree', async () => {
  const outside = (await fixture(html`<button>Outside</button>`)) as HTMLButtonElement;
  const el = (await fixture(html`
    <lr-random-content autoplay autoplay-interval="1000" mode="sequence">
      <button id="focus-a">A</button>
      <button id="focus-b">B</button>
      <button id="focus-c">C</button>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;

  const focused = el.querySelector('#focus-c') as HTMLButtonElement;
  focused.hidden = false;
  focused.removeAttribute('aria-hidden');
  focused.focus();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle, 'focus inside must suspend autoplay').to.be.undefined;

  el.randomize();
  expect(focused.hidden, 'a manual reselection must not hide the subtree that still owns focus').to.be.false;

  outside.focus();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle, 'autoplay resumes after focus leaves').to.not.be.undefined;
});

it('does not advance the selection from a timer tick while the document is hidden', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay autoplay-interval="1000" mode="sequence">
      <div id="hidden-a">A</div>
      <div id="hidden-b">B</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const visibleIds = (): string[] =>
    Array.from(el.children).filter((child) => !(child as HTMLElement).hidden).map((child) => child.id);
  const before = visibleIds();
  const original = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')!;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  try {
    // wait-reason: negative assertion, outlives one 1000ms autoplay tick
    await new Promise((resolve) => setTimeout(resolve, 1250));
    expect(visibleIds()).to.deep.equal(before);
  } finally {
    Reflect.deleteProperty(document, 'hidden');
    expect(Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')).to.deep.equal(original);
  }
});

it('exposes a localized pause/resume action whenever autoplay is enabled', async () => {
  const el = (await fixture(html`
    <lr-random-content
      autoplay
      .strings=${{
        randomContentPause: 'Pause locale',
        randomContentResume: 'Resume locale',
      }}
    >
      <div>One</div>
      <div>Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  const button = el.shadowRoot!.querySelector('[part="pause-button"]') as HTMLButtonElement;
  expect(button.getAttribute('aria-label')).to.equal('Pause locale');
  expect(button.hasAttribute('aria-pressed')).to.equal(false);

  button.click();
  await el.updateComplete;
  expect(el.paused).to.be.true;
  expect(el.hasAttribute('paused')).to.be.true;
  expect(button.getAttribute('aria-label')).to.equal('Resume locale');
  expect(button.hasAttribute('aria-pressed')).to.equal(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.be.undefined;
});

it('emits lr-pause-change with the new paused state from the built-in pause/resume button', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay>
      <div>One</div>
      <div>Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  const button = el.shadowRoot!.querySelector('[part="pause-button"]') as HTMLButtonElement;

  // A host mirroring `paused` into its own UI (or persisting it) has no other way to learn the
  // user toggled the built-in control -- matching <lr-poll-status>'s identical lr-pause-change
  // contract for the identical affordance.
  const pausedEvent = oneEvent(el, 'lr-pause-change');
  button.click();
  const paused = await pausedEvent;
  expect(paused.detail).to.deep.equal({ paused: true });
  expect(Object.isFrozen(paused.detail)).to.equal(true);
  expect(el.paused).to.equal(true);

  const resumedEvent = oneEvent(el, 'lr-pause-change');
  button.click();
  const resumed = await resumedEvent;
  expect(resumed.detail).to.deep.equal({ paused: false });
  expect(el.paused).to.equal(false);
});

it('does not emit lr-pause-change when the host writes paused programmatically', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay>
      <div>One</div>
      <div>Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  let emitted = 0;
  el.addEventListener('lr-pause-change', () => {
    emitted += 1;
  });

  // Self-mutation must not echo back: a controlled binding writing `paused` would otherwise loop.
  el.paused = true;
  await el.updateComplete;
  expect(emitted).to.equal(0);
});

it('leaves paused explicitly unset by default', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay>
      <div>One</div>
      <div>Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  const button = el.shadowRoot!.querySelector('[part="pause-button"]') as HTMLButtonElement;
  expect(el.paused).to.be.false;
  expect(el.hasAttribute('paused')).to.be.false;
  expect(button.hasAttribute('aria-pressed')).to.equal(false);
});

it('does not autoplay-tick when only one eligible child exists', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay autoplay-interval="1000">
      <div id="only">Only</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.be.undefined;
});

it('disables autoplay ticking entirely under prefers-reduced-motion', async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = (query: string) => {
    const nativeQuery = originalMatchMedia.call(window, query);
    return new Proxy(nativeQuery, {
      get(target, property) {
        if (property === 'matches') return query === '(prefers-reduced-motion: reduce)';
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };

  try {
    const el = (await fixture(html`
      <lr-random-content autoplay autoplay-interval="1000" mode="sequence">
        <div id="r0">0</div>
        <div id="r1">1</div>
      </lr-random-content>
    `)) as LyraRandomContent;
    await el.updateComplete;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((el as any).reduceMotion).to.be.true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((el as any).timer.handle).to.be.undefined;
    expect(shownChild(el).id).to.equal('r0');
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it('retires a stale autoplay callback from an earlier connection generation', async () => {
  const originalSetInterval = window.setInterval;
  const originalClearInterval = window.clearInterval;
  let queued: (() => void) | undefined;
  const cleared: number[] = [];
  try {
    window.setInterval = ((handler: TimerHandler) => {
      if (typeof handler === 'function') queued = handler as () => void;
      return 731;
    }) as typeof window.setInterval;
    window.clearInterval = ((handle?: number) => {
      if (handle !== undefined) cleared.push(handle);
    }) as typeof window.clearInterval;
    const el = (await fixture(html`
      <lr-random-content autoplay autoplay-interval="1000" mode="sequence">
        <div>First</div>
        <div>Second</div>
      </lr-random-content>
    `)) as LyraRandomContent;
    await el.updateComplete;
    expect(queued).to.be.a('function');
    let changes = 0;
    el.addEventListener('lr-content-change', () => changes++);

    el.remove();
    queued!();

    expect(changes).to.equal(0);
    expect(cleared).to.include(731);
  } finally {
    window.setInterval = originalSetInterval;
    window.clearInterval = originalClearInterval;
  }
});

it('renders no next button by default and a localized icon action with with-next', async () => {
  const plain = (await fixture(html`<lr-random-content><div>One</div><div>Two</div></lr-random-content>`)) as LyraRandomContent;
  expect(plain.shadowRoot!.querySelector('[part="next-button"]') === null).to.equal(true);

  const el = (await fixture(html`
    <lr-random-content with-next .strings=${{ randomContentNext: 'Another one' }}>
      <div>One</div>
      <div>Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  const button = el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
  expect(button.getAttribute('aria-label')).to.equal('Another one');
  expect(button.querySelector('svg[aria-hidden="true"]') !== null).to.equal(true);
  expect(button.querySelector('lr-icon') === null).to.equal(true);
  expect(customElements.get('lr-icon') === undefined).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="pause-button"]') === null).to.equal(true);
  expect(button.getBoundingClientRect().height).to.be.greaterThan(0);
});

it('the next button falls back to the English default label', async () => {
  const el = (await fixture(html`<lr-random-content with-next><div>One</div><div>Two</div></lr-random-content>`)) as LyraRandomContent;
  expect(el.shadowRoot!.querySelector('[part="next-button"]')!.getAttribute('aria-label')).to.equal('Show another');
});

it('the next button selects another item, emits lr-content-change and re-arms the autoplay timer', async () => {
  const el = (await fixture(html`
    <lr-random-content with-next autoplay mode="sequence">
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  const shown = () =>
    [...el.children].filter((c) => !(c as HTMLElement).hidden).map((c) => c.textContent);
  expect(shown()).to.deep.equal(['One']);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const before = (el as any).timer.handle;
  expect(before).to.not.be.undefined;
  const button = el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
  const changed = oneEvent(el, 'lr-content-change');
  button.click();
  await changed;
  expect(shown()).to.deep.equal(['Two']);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.not.equal(before);
});

it('restart() re-arms the autoplay timer', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay><div>One</div><div>Two</div></lr-random-content>
  `)) as LyraRandomContent;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const before = (el as any).timer.handle;
  el.restart();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.not.equal(before);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.not.be.undefined;
});

it('the next button keeps autoplay armed after a real focus-and-click, and restart() honors its no-op guards', async () => {
  const el = (await fixture(html`
    <lr-random-content with-next autoplay mode="sequence">
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const timer = () => (el as any).timer.handle;
  const button = el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
  await focusAfterPointer(button);
  expect(timer()).to.not.equal(undefined);
  const before = timer();
  const changed = oneEvent(el, 'lr-content-change');
  button.click();
  await changed;
  expect(timer()).to.not.equal(undefined);
  expect(timer()).to.not.equal(before);

  el.paused = true;
  await el.updateComplete;
  el.restart();
  expect(timer()).to.equal(undefined);
  el.paused = false;
  await el.updateComplete;

  el.autoplay = false;
  await el.updateComplete;
  el.restart();
  expect(timer()).to.equal(undefined);
});

it('restart() does nothing with fewer than two candidates', async () => {
  const el = (await fixture(html`<lr-random-content autoplay><div>One</div></lr-random-content>`)) as LyraRandomContent;
  el.restart();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.equal(undefined);
});

it('the next button is axe-clean', async () => {
  const el = (await fixture(html`
    <lr-random-content with-next autoplay><div>One</div><div>Two</div></lr-random-content>
  `)) as LyraRandomContent;
  await expect(el).to.be.accessible();
});

it('resumes autoplay when Resume is pressed while the pause button holds focus', async () => {
  const el = (await fixture(html`
    <lr-random-content autoplay><div>One</div><div>Two</div></lr-random-content>
  `)) as LyraRandomContent;
  const button = el.shadowRoot!.querySelector('[part="pause-button"]') as HTMLButtonElement;
  await focusByKeyboard(button);
  button.click();
  await el.updateComplete;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.equal(undefined);
  button.click();
  await el.updateComplete;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).timer.handle).to.not.equal(undefined);
});

it('resumes autoplay when focus passes through the next button and then leaves', async () => {
  const root = await fixture<HTMLDivElement>(html`<div>
    <lr-random-content autoplay with-next autoplay-interval="1000"><button>A</button><button>B</button></lr-random-content>
    <button id="after">After</button>
  </div>`);
  const el = root.querySelector('lr-random-content') as LyraRandomContent;
  await el.updateComplete;
  const pending = (): boolean => ownedTimerPending(el, 'timer');
  const shown = [...el.querySelectorAll('button')].find((button) => !button.hidden)!;
  await focusByKeyboard(shown);
  await waitUntil(() => !pending(), 'focus inside the content suspends autoplay');
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="next-button"]')!);
  await focusByKeyboard(root.querySelector<HTMLElement>('#after')!);
  await waitUntil(() => pending(), 'autoplay stayed suspended after focus left through the next button');
});
