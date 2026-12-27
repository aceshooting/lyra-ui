import { fixture, expect, nextFrame, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-toast-item.js';
import '../../lr-toast.js';
import type { LyraToastItem } from '../../lr-toast-item.js';

function announcementTexts(politeness: 'polite' | 'assertive', ownerDocument = document): string[] {
  const sink = ownerDocument.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

class ToastMessageForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const toast = this.ownerDocument.createElement('lr-toast-item');
    toast.duration = 0;
    toast.append(this.ownerDocument.createElement('slot'));
    root.append(toast);
  }
}

customElements.define('toast-message-forward-wrapper', ToastMessageForwardWrapper);

it('repairs focus immediately on reconnect when a standalone visible item never entered an lr-toast region', async () => {
  const el = (await fixture(html`
    <lr-toast-item duration="0">
      Standalone toast <button id="action">Undo</button>
    </lr-toast-item>
  `)) as LyraToastItem;
  const parent = el.parentElement!;
  await waitUntil(() => el.hasAttribute('data-visible'));
  const action = el.querySelector('#action') as HTMLButtonElement;
  action.focus();
  expect(document.activeElement === action).to.equal(true);

  el.remove();
  parent.append(el);
  await el.updateComplete;

  expect(
    document.activeElement === action,
    'a standalone item outside any lr-toast region must repair focus synchronously on reconnect, not wait for region promotion',
  ).to.equal(true);
});

it('stays paused on pointerleave while focus still holds it paused', async () => {
  const el = (await fixture(html`<lr-toast-item duration="120">hi</lr-toast-item>`)) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  const item = el.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement;

  item.dispatchEvent(new PointerEvent('pointerenter'));
  item.dispatchEvent(new FocusEvent('focusin'));
  item.dispatchEvent(new PointerEvent('pointerleave')); // hover ends, but focus still holds the pause

  // wait-reason: asserting focus holds the pause past duration
  await aTimeout(200); // past `duration`, but focus should still hold the toast paused
  expect(el.isConnected, 'toast should still be open -- focus still holds the pause').to.be.true;
});

it('stays paused on focusout while the pointer is still hovering', async () => {
  const el = (await fixture(html`<lr-toast-item duration="120">hi</lr-toast-item>`)) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  const item = el.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement;

  item.dispatchEvent(new FocusEvent('focusin'));
  item.dispatchEvent(new PointerEvent('pointerenter'));
  item.dispatchEvent(new FocusEvent('focusout')); // focus ends, but hover still holds the pause

  // wait-reason: asserting hover holds the pause past duration
  await aTimeout(200); // past `duration`, but hover should still hold the toast paused
  expect(el.isConnected, 'toast should still be open -- hover still holds the pause').to.be.true;
});

it('cancels the pending first-paint rAF when removed before it fires, so it cannot resurrect a detached toast', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">gone before paint</lr-toast-item>`,
  )) as LyraToastItem;
  await el.updateComplete; // firstUpdated ran and scheduled its rAF, which hasn't fired yet

  let sawShow = false;
  el.addEventListener('lr-show', () => (sawShow = true));
  el.remove(); // disconnect before the browser's next paint

  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // wait-reason: asserting no lr-show fires for a toast removed before first paint
  await aTimeout(20);

  expect(sawShow, 'lr-show should not fire for a toast removed before first paint').to.be.false;
  expect(el.hasAttribute('data-visible')).to.be.false;
});

it('cancels the pending show-animation timeout when disconnected out-of-band, so it cannot emit on a detached node', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">detach mid-show</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show'); // the lr-after-show setTimeout is now pending

  let sawAfterShow = false;
  el.addEventListener('lr-after-show', () => (sawAfterShow = true));

  el.remove(); // disconnect out-of-band (e.g. the hosting region itself was torn down)

  // wait-reason: asserting no lr-after-show fires past the animation window
  await aTimeout(220); // past ANIM_MS
  expect(sawAfterShow, 'lr-after-show should not fire for a node disconnected mid-show-animation').to.be
    .false;
});

it('cancels the pending hide-animation timeout when disconnected out-of-band, so it cannot emit or re-remove a detached node', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">detach mid-hide</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');

  let sawAfterHide = false;
  el.addEventListener('lr-after-hide', () => (sawAfterHide = true));

  void el.hide(); // starts the ANIM_MS hide delay
  el.remove(); // disconnect out-of-band before the hide animation timeout fires

  // wait-reason: asserting no lr-after-hide fires past the animation window
  await aTimeout(220); // past ANIM_MS
  expect(sawAfterHide, 'lr-after-hide should not fire for a node disconnected mid-hide-animation').to.be
    .false;
});

it('is accessible', async () => {
  const el = (await fixture(
    html`<lr-toast-item variant="brand" duration="0">hello</lr-toast-item>`,
  )) as LyraToastItem;
  // `lr-show` only confirms the show sequence started (it fires synchronously before the
  // [part='toast-item'] opacity transition begins from data-visible), not that the transition
  // finished. Left running, axe's color-contrast check factors in the toast's current
  // (transitional) opacity, so sampling mid-fade blends its text and background toward each other
  // and reports a false "serious" violation. Finishing it outright matches the idiom
  // overlay.test.ts already uses for this same kind of reveal animation.
  await oneEvent(el, 'lr-show');
  await nextFrame();
  el.shadowRoot!.querySelector('[part="toast-item"]')?.getAnimations().forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it('derives the close button aria-label from the toast message for a11y in multi-toast stacks', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">Upload complete</lr-toast-item>`,
  )) as LyraToastItem;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');
});

it('matches the server close label on the first hydration render, then adopts declarative text and reconnect overrides', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  // A shadow root present before first connection is the base class's hydration signal. Building
  // that boundary directly keeps the regression portable to engines whose imperative HTML parser
  // does not yet upgrade an empty declarative shadow root consistently in the test harness.
  el.attachShadow({ mode: 'open' });
  el.innerHTML = '<strong>Upload complete</strong>';
  container.append(el);

  await el.updateComplete;
  const firstSurface = el.shadowRoot?.querySelector<HTMLElement>('[part="toast-item"]');
  expect(firstSurface?.hidden, 'the server-equivalent first render must remain hidden').to.be.true;
  expect(firstSurface?.inert, 'the server-equivalent first render must remain inert').to.be.true;
  const closeLabel = (): string | null =>
    el.shadowRoot?.querySelector<HTMLElement>('[part="close-button"]')?.getAttribute('aria-label') ?? null;
  expect(closeLabel()).to.equal('Close');

  await el.updateComplete;
  expect(closeLabel()).to.equal('Close: Upload complete');
  await waitUntil(() => el.hasAttribute('data-visible'));
  expect(firstSurface?.hidden, 'an accepted client show releases hidden state').to.be.false;
  expect(firstSurface?.inert, 'an accepted client show releases inert state').to.be.false;

  el.strings = { closeWithContext: 'Dismiss {snippet}' };
  el.remove();
  container.append(el);
  await el.updateComplete;
  expect(closeLabel()).to.equal('Dismiss Upload complete');
});

it('renders a per-instance .strings override in the close button accessible name', async () => {
  const el = (await fixture(html`
    <lr-toast-item
      duration="0"
      .strings=${{ closeWithContext: 'Dismiss {snippet}' }}
    >Upload complete</lr-toast-item>
  `)) as LyraToastItem;
  const button = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="close-button"]',
  );

  expect(button !== null).to.be.true;
  expect(button?.getAttribute('aria-label')).to.equal('Dismiss Upload complete');
});

it('truncates contextual close labels at grapheme boundaries through a localized whole-label template', async () => {
  const prefix = 'x'.repeat(39);
  const cases = [
    [`${prefix}👩‍💻y`, `${prefix}👩‍💻`],
    [`${prefix}e\u0301y`, `${prefix}e\u0301`],
  ] as const;

  for (const [message, snippet] of cases) {
    const el = (await fixture(html`
      <lr-toast-item
        locale="ja"
        duration="0"
        .strings=${{
          closeWithContext: 'Wrong template {snippet}',
          closeWithTruncatedContext: 'Dismiss [{snippet}] (more)',
        }}
      >${message}</lr-toast-item>
    `)) as LyraToastItem;
    try {
      const button = el.shadowRoot?.querySelector<HTMLElement>('[part="close-button"]');
      expect(button?.getAttribute('aria-label')).to.equal(`Dismiss [${snippet}] (more)`);
    } finally {
      el.remove();
    }
  }
});

it('keeps the whole contextual label when grapheme segmentation is unavailable', async () => {
  const originalSegmenter = Intl.Segmenter;
  Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined });
  const message = `${'x'.repeat(39)}e\u0301y`;
  try {
    const el = (await fixture(html`
      <lr-toast-item
        duration="0"
        .strings=${{
          closeWithContext: 'Dismiss [{snippet}]',
          closeWithTruncatedContext: 'Wrong truncated template [{snippet}]',
        }}
      >${message}</lr-toast-item>
    `)) as LyraToastItem;
    const button = el.shadowRoot?.querySelector<HTMLElement>('[part="close-button"]');
    expect(button?.getAttribute('aria-label')).to.equal(`Dismiss [${message}]`);
    el.remove();
  } finally {
    Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: originalSegmenter });
  }
});

it('falls back to the default-locale segmenter when the effective-locale segmenter construction throws', async () => {
  const originalSegmenter = Intl.Segmenter;
  let calls = 0;
  class ThrowingFirstSegmenter {
    constructor(locale?: string | string[], options?: Intl.SegmenterOptions) {
      calls += 1;
      if (calls === 1) throw new RangeError('unsupported locale');
      // eslint-disable-next-line constructor-super
      return new originalSegmenter(locale, options);
    }
  }
  Object.defineProperty(Intl, 'Segmenter', {
    configurable: true,
    value: ThrowingFirstSegmenter,
  });
  // A locale unused elsewhere in this file -- getSegmenter() caches per locale+options key, so a
  // previously-warmed cache entry would return the cached real Segmenter without ever attempting
  // (and failing) construction again, defeating the whole point of this test.
  const prefix = 'x'.repeat(39);
  const message = `${prefix}éy`;
  const snippet = `${prefix}é`;
  try {
    const el = (await fixture(html`
      <lr-toast-item
        locale="fr"
        duration="0"
        .strings=${{
          closeWithContext: 'Wrong template {snippet}',
          closeWithTruncatedContext: 'Dismiss [{snippet}] (more)',
        }}
      >${message}</lr-toast-item>
    `)) as LyraToastItem;
    const button = el.shadowRoot?.querySelector<HTMLElement>('[part="close-button"]');
    // Proves the RangeError-catch fallback path itself ran and produced a correct grapheme-aware
    // truncation -- not just that some result rendered. The fallback getSegmenter(undefined, ...)
    // call may hit an already-cached instance for the resolved default locale rather than
    // constructing a fresh one (a legitimate cache hit, not a missed code path), so `calls` is not
    // asserted beyond having attempted (and failed) construction at least once.
    expect(calls, 'the effective-locale segmenter construction must have been attempted').to.be.at.least(1);
    expect(button?.getAttribute('aria-label')).to.equal(`Dismiss [${snippet}] (more)`);
    el.remove();
  } finally {
    Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: originalSegmenter });
  }
});

it('derives and live-updates the close label from rich message markup', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0"><strong>Upload complete</strong></lr-toast-item>`,
  )) as LyraToastItem;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  const message = el.querySelector('strong')!;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');

  message.textContent = 'Upload failed';
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload failed');
});

it('tracks an external aria-labelledby target for close context and live announcements', async () => {
  const before = announcementTexts('polite');
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <span id="external-toast-label">Upload complete</span>
      <lr-toast-item duration="0">
        <span aria-labelledby="external-toast-label">Ignored fallback</span>
      </lr-toast-item>
    </div>
  `);
  const el = wrapper.querySelector('lr-toast-item') as LyraToastItem;
  await oneEvent(el, 'lr-show');
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');

  wrapper.querySelector('#external-toast-label')!.textContent = 'Upload failed';
  await waitUntil(
    () => button.getAttribute('aria-label') === 'Close: Upload failed',
    'external referenced text should remain in the observer graph',
  );
  expect(announcementTexts('polite').slice(before.length)).to.deep.equal([
    'Upload complete',
    'Upload failed',
  ]);
});

it('tracks an external label through its open shadow root across reconnect, adoption, and replacement', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const fixtureRoot = await fixture<HTMLDivElement>(html`<div></div>`);
  const scenario = document.createElement('div');
  const label = document.createElement('toast-open-shadow-label');
  label.id = 'external-shadow-toast-label';
  label.attachShadow({ mode: 'open' }).textContent = 'Alpha';
  const message = document.createElement('span');
  message.setAttribute('aria-labelledby', label.id);
  message.textContent = 'Ignored fallback';
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  el.append(message);
  scenario.append(label, el);
  const before = announcementTexts('polite');
  const shown = oneEvent(el, 'lr-show');
  fixtureRoot.append(scenario);

  try {
    await shown;
    const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
    expect(close.getAttribute('aria-label')).to.equal('Close: Alpha');

    label.shadowRoot!.textContent = 'Beta';
    await waitUntil(
      () => close.getAttribute('aria-label') === 'Close: Beta',
      'a referenced open shadow root remains in the observer graph',
    );
    expect(announcementTexts('polite').slice(before.length)).to.deep.equal(['Alpha', 'Beta']);

    scenario.remove();
    fixtureRoot.append(scenario);
    await el.updateComplete;
    label.shadowRoot!.textContent = 'Gamma';
    await waitUntil(
      () => close.getAttribute('aria-label') === 'Close: Gamma',
      'reconnect restores observation of the traversed root',
    );

    scenario.remove();
    frameDocument.body.append(frameDocument.adoptNode(scenario));
    await el.updateComplete;
    label.shadowRoot!.textContent = 'Delta';
    await waitUntil(
      () => close.getAttribute('aria-label') === 'Close: Delta',
      'adoption rebinds observation through the new owner realm',
    );

    const replacement = frameDocument.createElement('toast-open-shadow-label');
    replacement.id = label.id;
    replacement.attachShadow({ mode: 'open' }).textContent = 'Epsilon';
    label.replaceWith(replacement);
    await waitUntil(
      () => close.getAttribute('aria-label') === 'Close: Epsilon',
      'replacing the referenced host discovers its new traversed root',
    );
    replacement.shadowRoot!.textContent = 'Zeta';
    await waitUntil(
      () => close.getAttribute('aria-label') === 'Close: Zeta',
      'the replacement shadow root remains observed after discovery',
    );
  } finally {
    scenario.remove();
    frame.remove();
  }
});

it('keeps pruned action shadow content out of message observation and accessible context', async () => {
  const fixtureRoot = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  const action = document.createElement('button');
  const actionLabel = document.createElement('toast-pruned-shadow-label');
  actionLabel.attachShadow({ mode: 'open' }).textContent = 'Alpha';
  action.append(actionLabel);
  const message = document.createElement('span');
  message.textContent = 'Visible message';
  el.append(action, message);
  fixtureRoot.append(el);
  await oneEvent(el, 'lr-show');
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  const before = announcementTexts('polite');

  expect(close.getAttribute('aria-label')).to.equal('Close: Visible message');
  actionLabel.shadowRoot!.textContent = 'Beta';
  await nextFrame();
  await el.updateComplete;

  expect(close.getAttribute('aria-label')).to.equal('Close: Visible message');
  expect(announcementTexts('polite')).to.deep.equal(before);
});

it('uses a localized truthful fallback when bounded traversal yields no message prefix', async () => {
  const before = announcementTexts('polite');
  const fixtureRoot = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  let cursor: HTMLElement = el;
  for (let depth = 0; depth < 260; depth += 1) {
    const child = document.createElement('span');
    cursor.append(child);
    cursor = child;
  }
  cursor.textContent = 'Text beyond the traversal boundary';
  const shown = oneEvent(el, 'lr-show');
  fixtureRoot.append(el);
  await shown;

  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  expect(close.getAttribute('aria-label')).to.equal('Close: Notification with incomplete content');
  expect(announcementTexts('polite').slice(before.length)).to.deep.equal([
    'Notification with incomplete content',
  ]);

  el.strings = {
    closeWithContext: 'Dismiss: {snippet}',
    closeWithTruncatedContext: 'Wrong truncated template: {snippet}',
    toastContentIncomplete: 'Localized incomplete notification',
  };
  await el.updateComplete;
  expect(close.getAttribute('aria-label')).to.equal('Dismiss: Localized incomplete notification');
});

it('marks a traversal-limited message as incomplete in both the close name and announcement', async () => {
  const before = announcementTexts('polite');
  const message = 'x'.repeat(5_000);
  const el = (await fixture(html`
    <lr-toast-item
      duration="0"
      .strings=${{
        closeWithContext: 'Wrong complete template {snippet}',
        closeWithTruncatedContext: 'Dismiss [{snippet}] (more)',
      }}
    >${message}</lr-toast-item>
  `)) as LyraToastItem;
  await oneEvent(el, 'lr-show');

  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  expect(button.getAttribute('aria-label')).to.equal(`Dismiss [${'x'.repeat(40)}] (more)`);
  const announcement = announcementTexts('polite').slice(before.length).at(-1)!;
  expect(announcement.length, 'the bounded prefix carries one explicit truncation marker').to.equal(4_097);
  expect(announcement.endsWith('…')).to.equal(true);
});

it('tracks contextual close text through a forwarding slot', async () => {
  const wrapper = (await fixture(html`
    <toast-message-forward-wrapper><span data-message>Upload complete</span></toast-message-forward-wrapper>
  `)) as ToastMessageForwardWrapper;
  const el = wrapper.shadowRoot!.querySelector('lr-toast-item') as LyraToastItem;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  const message = wrapper.querySelector<HTMLElement>('[data-message]')!;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');

  message.textContent = 'Upload failed';
  await Promise.resolve();
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload failed');

  message.hidden = true;
  await Promise.resolve();
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Close');

  message.hidden = false;
  message.setAttribute('aria-label', 'Upload retried');
  await Promise.resolve();
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload retried');

  const replacement = wrapper.ownerDocument.createElement('span');
  replacement.textContent = 'Upload restored';
  const reassigned = oneEvent(el.querySelector('slot')!, 'slotchange');
  message.replaceWith(replacement);
  await reassigned;
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload restored');
});

it('tracks direct text through a forwarding slot', async () => {
  const wrapper = (await fixture(html`
    <toast-message-forward-wrapper>Upload complete</toast-message-forward-wrapper>
  `)) as ToastMessageForwardWrapper;
  const el = wrapper.shadowRoot!.querySelector('lr-toast-item') as LyraToastItem;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  const message = wrapper.firstChild as Text;

  expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');

  message.data = 'Upload failed';
  await Promise.resolve();
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload failed');
});

it('derives its initial close label without MutationObserver support', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
  Object.defineProperty(window, 'MutationObserver', { configurable: true, value: undefined });
  try {
    const el = (await fixture(
      html`<lr-toast-item duration="0">Upload complete</lr-toast-item>`,
    )) as LyraToastItem;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');
  } finally {
    if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    else Reflect.deleteProperty(window, 'MutationObserver');
  }
});

it('releases and reacquires announcement sinks across adoption without replaying a visible toast', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  el.textContent = 'Already visible';
  const shown = oneEvent(el, 'lr-show');
  document.body.append(el);

  try {
    await shown;
    const originalPolite = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
    );
    const originalAssertive = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
    );
    expect(originalPolite !== null, 'connected toast owns its polite sink').to.equal(true);
    expect(originalAssertive !== null, 'connected toast owns its assertive sink').to.equal(true);

    frameDocument.adoptNode(el);
    expect(originalPolite?.isConnected ?? true, 'adoption releases the old polite sink').to.equal(false);
    expect(originalAssertive?.isConnected ?? true, 'adoption releases the old assertive sink').to.equal(false);

    frameDocument.body.append(el);
    await el.updateComplete;
    const adoptedPolite = frameDocument.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
    );
    const adoptedAssertive = frameDocument.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
    );
    expect(adoptedPolite !== null, 'reconnect acquires a polite sink in the adopted document').to.equal(true);
    expect(adoptedAssertive !== null, 'reconnect acquires an assertive sink in the adopted document').to.equal(true);
    expect(announcementTexts('polite', frameDocument)).to.deep.equal([]);
    expect(announcementTexts('assertive', frameDocument)).to.deep.equal([]);

    el.remove();
    expect(adoptedPolite?.isConnected ?? true, 'disconnect releases the adopted polite sink').to.equal(false);
    expect(adoptedAssertive?.isConnected ?? true, 'disconnect releases the adopted assertive sink').to.equal(false);
  } finally {
    el.remove();
    frame.remove();
  }
});

it('rebinds its observer, animation frame, and timers to the adopted owner realm', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const observerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'MutationObserver');
  const NativeMutationObserver = frameWindow.MutationObserver;
  const originalRaf = frameWindow.requestAnimationFrame;
  const originalCancelRaf = frameWindow.cancelAnimationFrame;
  const originalSetTimeout = frameWindow.setTimeout;
  const originalClearTimeout = frameWindow.clearTimeout;
  let constructions = 0;
  let nextRaf = 70;
  let nextTimer = 170;
  const rafCallbacks = new Map<number, FrameRequestCallback>();
  const cancelledRafs: number[] = [];
  const clearedTimers: number[] = [];
  class TrackingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions += 1;
    }
  }
  Object.defineProperty(frameWindow, 'MutationObserver', {
    configurable: true,
    value: TrackingMutationObserver,
  });
  frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback): number => {
    const handle = ++nextRaf;
    rafCallbacks.set(handle, callback);
    return handle;
  }) as typeof frameWindow.requestAnimationFrame;
  frameWindow.cancelAnimationFrame = ((handle: number): void => {
    cancelledRafs.push(handle);
    rafCallbacks.delete(handle);
  }) as typeof frameWindow.cancelAnimationFrame;
  frameWindow.setTimeout = ((handler: TimerHandler): number => {
    void handler;
    return ++nextTimer;
  }) as typeof frameWindow.setTimeout;
  frameWindow.clearTimeout = ((handle?: number): void => {
    if (handle !== undefined) clearedTimers.push(handle);
  }) as typeof frameWindow.clearTimeout;

  const el = (await fixture(html`<lr-toast-item duration="1000">Upload complete</lr-toast-item>`)) as LyraToastItem;
  el.remove();
  el.removeAttribute('data-visible');
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(constructions, 'base and message observers use the adopted window').to.be.greaterThan(1);
    const firstRaf = nextRaf;
    expect(rafCallbacks.has(firstRaf), 'show schedules in the adopted window').to.be.true;
    el.remove();
    expect(cancelledRafs.includes(firstRaf), 'disconnect cancels through the scheduling window').to.be.true;

    frameDocument.body.append(el);
    await el.updateComplete;
    const secondRaf = nextRaf;
    const show = rafCallbacks.get(secondRaf)!;
    rafCallbacks.delete(secondRaf);
    show(frameWindow.performance.now());
    await el.updateComplete;
    expect(nextTimer, 'show and auto-dismiss schedule adopted-window timers').to.be.greaterThan(170);
    el.remove();
    expect(clearedTimers.length, 'disconnect clears adopted-window timers').to.be.greaterThan(0);
  } finally {
    el.remove();
    frameWindow.requestAnimationFrame = originalRaf;
    frameWindow.cancelAnimationFrame = originalCancelRaf;
    frameWindow.setTimeout = originalSetTimeout;
    frameWindow.clearTimeout = originalClearTimeout;
    if (observerDescriptor) Object.defineProperty(frameWindow, 'MutationObserver', observerDescriptor);
    else Reflect.deleteProperty(frameWindow, 'MutationObserver');
    frame.remove();
  }
});

it('queues inertly then self-releases when its lr-toast parent never gets an upgraded region controller', async () => {
  const frame = document.createElement('iframe');
  const loaded = oneEvent(frame, 'load');
  frame.srcdoc = '<!doctype html><html><body></body></html>';
  document.body.append(frame);
  await loaded;
  const frameDocument = frame.contentDocument!;
  try {
    expect(frame.contentWindow!.customElements.get('lr-toast')).to.equal(undefined);
    const item = (await fixture(
      html`<lr-toast-item duration="0">Adopted item</lr-toast-item>`,
    )) as LyraToastItem;
    item.remove();
    const region = frameDocument.createElement('lr-toast');
    frameDocument.body.append(region);
    region.append(frameDocument.adoptNode(item));
    await item.updateComplete;

    expect(item.hasAttribute('data-toast-queued'), 'queues inertly behind the unavailable parent').to.be
      .true;
    await waitUntil(() => !item.isConnected, 'an unavailable owner-realm controller must release the queued item', {
      timeout: 300,
    });
  } finally {
    frame.remove();
  }
});

it('falls back to a generic close label when the toast has no text content', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0"></lr-toast-item>`)) as LyraToastItem;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  expect(button.getAttribute('aria-label')).to.equal('Close');
});

it('excludes an appended action button\'s text from the derived close label', async () => {
  // Mirrors toaster.ts, which appends a light-DOM <button> sibling of the
  // message text after the item's first render (the action-button feature).
  const el = (await fixture(
    html`<lr-toast-item duration="0">Item deleted</lr-toast-item>`,
  )) as LyraToastItem;
  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = 'Undo';
  action.setAttribute('aria-label', 'Undo deletion');
  el.appendChild(action);

  // Force the same re-render that happens when the user presses close (or
  // the action itself calls item.hide()), which is what previously
  // recomputed `closeLabel` off of the now-contaminated `textContent`.
  const hidePromise = el.hide();
  await el.updateComplete;

  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  expect(button.getAttribute('aria-label')).to.equal('Close: Item deleted');
  await hidePromise;
});

it('excludes slot="icon" text from the derived close label', async () => {
  // Mirrors the WithIcon story, which appends a slot="icon" element whose
  // own text content ("✓") must not bleed into the close-button label.
  const el = (await fixture(
    html`<lr-toast-item with-icon duration="0">Upload complete</lr-toast-item>`,
  )) as LyraToastItem;
  const icon = document.createElement('span');
  icon.slot = 'icon';
  icon.textContent = '✓';
  el.appendChild(icon);

  const hidePromise = el.hide();
  await el.updateComplete;

  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  expect(button.getAttribute('aria-label')).to.equal('Close: Upload complete');
  await hidePromise;
});

it('renders the shared close icon svg instead of a literal times-entity glyph', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">hi</lr-toast-item>`,
  )) as LyraToastItem;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  expect((button.querySelector('svg')) != null).to.equal(true);
  expect(button.textContent?.trim()).to.equal('');
});

it('exports the mapped close-icon and progress-ring part trees', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="5000">Progress</lr-toast-item>`,
  )) as LyraToastItem;
  const expectedParts = [
    'close-icon',
    'close-icon__svg',
    'progress-ring',
    'progress-ring__base',
    'progress-ring__indicator',
    'progress-ring__label',
    'progress-ring__track',
  ];

  for (const part of expectedParts) {
    expect(el.shadowRoot!.querySelector(`[part~="${part}"]`), `${part} should be exported`).to.exist;
  }
  expect(el.shadowRoot!.querySelector('[part~="close-icon__svg"]')?.localName).to.equal('svg');

  el.duration = 0;
});

it('honors the mapped item token aliases at the rendered surface', async () => {
  const el = (await fixture(html`
    <lr-toast-item
      duration="0"
      style="--accent-width: 7px; --padding: 19px; --show-duration: 23ms linear; --hide-duration: 31ms linear"
    >
      Aliased
    </lr-toast-item>
  `)) as LyraToastItem;
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
  const accent = el.shadowRoot!.querySelector<HTMLElement>('[part="accent"]')!;

  expect(getComputedStyle(accent).inlineSize).to.equal('7px');
  expect(getComputedStyle(surface).paddingBlockStart).to.equal('19px');
  expect(getComputedStyle(surface).transitionDuration.split(',')[0]).to.equal('0.023s');

  el.setAttribute('data-hiding', '');
  expect(getComputedStyle(surface).transitionDuration.split(',')[0]).to.equal('0.031s');
});

it('honors durations that the page sets on the toast-item part, and reports the end of the show with them', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>
      lr-toast-item::part(toast-item) { --show-duration: 700ms linear; --hide-duration: 31ms linear; }
      lr-toast-item.library::part(toast-item) { --lr-toast-show-duration: 23ms linear; }
    </style>
  </div>`);
  const shown = async (className: string): Promise<[string, number]> => {
    const el = document.createElement('lr-toast-item') as LyraToastItem;
    el.duration = 0;
    el.className = className;
    el.textContent = 'Saved';
    const done = oneEvent(el, 'lr-after-show');
    wrapper.append(el);
    await waitUntil(() => el.hasAttribute('data-visible'));
    const start = performance.now();
    await done;
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    const duration = getComputedStyle(surface).transitionDuration.split(',')[0]!;
    el.setAttribute('data-hiding', '');
    expect(getComputedStyle(surface).transitionDuration.split(',')[0]).to.equal('0.031s');
    el.remove();
    return [duration, performance.now() - start];
  };
  const [slow, elapsed] = await shown('');
  expect(slow).to.equal('0.7s');
  expect(elapsed).to.be.at.least(600);
  expect((await shown('library'))[0], 'the --lr-toast-* name wins').to.equal('0.023s');
});

it('keeps the region stack gap separate from inherited item geometry hooks', async () => {
  const region = await fixture(html`
    <lr-toast
      style="--lr-toast-gap: 31px; --lr-toast-item-gap: 23px; --lr-toast-item-radius: 17px"
    >
      <lr-toast-item duration="0">Scoped geometry</lr-toast-item>
    </lr-toast>
  `);
  const stack = region.shadowRoot!.querySelector<HTMLElement>('[part="stack"]')!;
  const item = region.querySelector<LyraToastItem>('lr-toast-item')!;
  const surface = item.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
  const accent = item.shadowRoot!.querySelector<HTMLElement>('[part="accent"]')!;

  expect(getComputedStyle(stack).gap).to.equal('31px');
  expect(getComputedStyle(surface).gap).to.equal('23px');
  expect(getComputedStyle(surface).borderTopLeftRadius).to.equal('17px');
  expect(getComputedStyle(accent).borderTopLeftRadius).to.equal('17px');
});

it('keeps shared item geometry fallbacks available at compact and large sizes', async () => {
  for (const size of ['2xs', 'xl'] as const) {
    const item = (await fixture(html`
      <lr-toast-item data-lr-theme-scope
        duration="0"
        size=${size}
        style="--lr-space-s: 13px; --lr-radius: 19px"
      >
        ${size} geometry
      </lr-toast-item>
    `)) as LyraToastItem;
    const surface = item.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    const accent = item.shadowRoot!.querySelector<HTMLElement>('[part="accent"]')!;

    expect(getComputedStyle(surface).gap, `${size} keeps the unset shared gap fallback`).to.equal('13px');
    expect(getComputedStyle(surface).borderTopLeftRadius, `${size} keeps the unset shared radius fallback`).to.equal('19px');
    expect(getComputedStyle(accent).borderTopLeftRadius, `${size} keeps the accent radius in sync`).to.equal('19px');
  }
});
