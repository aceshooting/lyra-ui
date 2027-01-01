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

it('emits lifecycle events and uses the assertive sink for danger', async () => {
  const before = announcementTexts('assertive');
  const el = (await fixture(
    html`<lr-toast-item variant="danger" duration="0">boom</lr-toast-item>`,
  )) as LyraToastItem;

  await oneEvent(el, 'lr-show');
  expect(el.hasAttribute('role')).to.equal(false);
  expect(announcementTexts('assertive').slice(before.length)).to.deep.equal(['boom']);

  setTimeout(() => void el.hide());
  await oneEvent(el, 'lr-after-hide');
  expect(el.isConnected).to.be.false;
});

it('exposes the live toast item surface across state updates and reconnects', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0">Message</lr-toast-item>`)) as LyraToastItem;
  const surface = el.toastItemElement;
  expect(surface === el.shadowRoot!.querySelector('[part="toast-item"]')).to.equal(true);
  el.variant = 'danger';
  await el.updateComplete;
  expect(el.toastItemElement === surface).to.equal(true);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(el.toastItemElement === surface).to.equal(true);
});

it('reports no toast item surface before the first render', () => {
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  expect(el.toastItemElement === null).to.equal(true);
});

it('uses the polite sink for neutral/brand/success', async () => {
  const before = announcementTexts('polite');
  const el = (await fixture(
    html`<lr-toast-item variant="success" duration="0">ok</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  expect(el.hasAttribute('role')).to.equal(false);
  expect(announcementTexts('polite').slice(before.length)).to.deep.equal(['ok']);
});

it('auto-dismisses after its duration', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="10">bye</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-after-hide');
  expect(el.isConnected).to.be.false;
});

it("restarts the full normalized duration after a one-shot auto-dismiss veto", async () => {
  const el = (await fixture(html`
    <lr-toast-item
      duration="80"
      style="--lr-toast-show-duration: 0ms; --lr-toast-hide-duration: 0ms"
      >retry countdown</lr-toast-item
    >
  `)) as LyraToastItem;
  const hideTimes: number[] = [];
  el.addEventListener("lr-close-request", (event) => {
    hideTimes.push(performance.now());
    if (hideTimes.length === 1) event.preventDefault();
  });
  await oneEvent(el, "lr-show");
  const afterHide = oneEvent(el, "lr-after-hide");

  // wait-reason: real restarted-duration semantics: a full duration must not have elapsed yet
  await aTimeout(125);
  expect(
    hideTimes.length,
    "a full restarted duration has not elapsed yet"
  ).to.equal(1);
  expect(el.isConnected).to.be.true;

  await waitUntil(
    () => hideTimes.length === 2,
    "the restarted timer requests dismissal again"
  );
  expect(hideTimes[1]! - hideTimes[0]!).to.be.at.least(60);
  await afterHide;
  expect(el.isConnected).to.be.false;
});

it("restarts the rendered progress animation with a vetoed timer countdown", async () => {
  const el = (await fixture(html`
    <lr-toast-item
      duration="180"
      style="--lr-toast-show-duration: 0ms; --lr-toast-hide-duration: 0ms"
      >retry progress</lr-toast-item
    >
  `)) as LyraToastItem;
  await oneEvent(el, "lr-show");
  const firstIndicator = el.shadowRoot!.querySelector<SVGCircleElement>(
    '[part="progress-ring__indicator"]'
  )!;
  let hideCount = 0;
  el.addEventListener("lr-close-request", (event) => {
    hideCount += 1;
    event.preventDefault();
  });

  await waitUntil(() => hideCount === 1, "the first timer dismissal is vetoed");
  await el.updateComplete;
  const restartedIndicator = el.shadowRoot!.querySelector<SVGCircleElement>(
    '[part="progress-ring__indicator"]'
  )!;
  expect(
    restartedIndicator === firstIndicator,
    "the finished animation node is replaced"
  ).to.equal(false);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const animation = restartedIndicator.getAnimations()[0];
    expect(
      animation !== undefined,
      "the replacement owns a live progress animation"
    ).to.equal(true);
    expect(
      Number(animation!.currentTime),
      "the progress animation restarts near its origin"
    ).to.be.lessThan(90);
  }
  el.remove();
});

it("keeps rearming a full duration while every timer dismissal is vetoed", async () => {
  const el = (await fixture(html`
    <lr-toast-item duration="35" style="--lr-toast-show-duration: 0ms"
      >persistent veto</lr-toast-item
    >
  `)) as LyraToastItem;
  let hideCount = 0;
  el.addEventListener("lr-close-request", (event) => {
    hideCount += 1;
    event.preventDefault();
  });
  await oneEvent(el, "lr-show");

  await waitUntil(() => hideCount >= 3, 'the vetoed dismissal retried repeatedly', { timeout: 3000 });
  expect(hideCount).to.be.at.least(3);
  expect(el.isConnected).to.be.true;
  expect(el.hasAttribute("data-visible")).to.be.true;
  expect(el.hasAttribute("data-hiding")).to.be.false;
  el.remove();
});

it("holds a restarted vetoed countdown while paused, then resumes from the full duration", async () => {
  const el = (await fixture(html`
    <lr-toast-item
      duration="70"
      style="--lr-toast-show-duration: 0ms; --lr-toast-hide-duration: 0ms"
      >paused retry</lr-toast-item
    >
  `)) as LyraToastItem;
  const surface = el.shadowRoot!.querySelector(
    '[part="toast-item"]'
  ) as HTMLElement;
  let hideCount = 0;
  el.addEventListener("lr-close-request", (event) => {
    hideCount += 1;
    if (hideCount === 1) {
      event.preventDefault();
      surface.dispatchEvent(new PointerEvent("pointerenter"));
    }
  });
  await oneEvent(el, "lr-show");
  await waitUntil(() => hideCount === 1, "the first timer dismissal is vetoed");

  // wait-reason: asserting the pointer pause suppresses every retry over real time
  await aTimeout(110);
  expect(hideCount, "the pointer pause suppresses every retry").to.equal(1);
  const afterHide = oneEvent(el, "lr-after-hide");
  surface.dispatchEvent(new PointerEvent("pointerleave"));
  // wait-reason: real time shorter than a full duration after resume
  await aTimeout(35);
  expect(
    hideCount,
    "resume starts from a full duration, not an expired remainder"
  ).to.equal(1);
  await afterHide;
  expect(hideCount).to.equal(2);
});

it("keeps a vetoed countdown stopped while disconnected and restarts it on reconnect", async () => {
  const parent = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement("lr-toast-item") as LyraToastItem;
  el.duration = 70;
  el.style.setProperty("--lr-toast-show-duration", "0ms");
  el.style.setProperty("--lr-toast-hide-duration", "0ms");
  el.textContent = "reconnected retry";
  let hideCount = 0;
  el.addEventListener("lr-close-request", (event) => {
    hideCount += 1;
    if (hideCount === 1) {
      event.preventDefault();
      el.remove();
    }
  });
  parent.append(el);
  await oneEvent(el, "lr-show");
  await waitUntil(() => hideCount === 1, "the first timer dismissal is vetoed");

  // wait-reason: asserting no retry runs while disconnected
  await aTimeout(100);
  expect(hideCount).to.equal(1);
  parent.append(el);
  const afterHide = oneEvent(el, "lr-after-hide");
  // wait-reason: real time shorter than a full duration after reconnect
  await aTimeout(35);
  expect(hideCount, "reconnect starts a full duration").to.equal(1);
  await waitUntil(
    () => hideCount === 2,
    "the reconnected timer requests dismissal again"
  );
  await afterHide;
  expect(el.isConnected).to.be.false;
});

it("uses a duration changed by the veto listener and lets a manual retry dismiss immediately", async () => {
  const el = (await fixture(html`
    <lr-toast-item
      duration="45"
      style="--lr-toast-show-duration: 0ms; --lr-toast-hide-duration: 0ms"
      >changed retry</lr-toast-item
    >
  `)) as LyraToastItem;
  let hideCount = 0;
  el.addEventListener("lr-close-request", (event) => {
    hideCount += 1;
    if (hideCount === 1) {
      event.preventDefault();
      el.duration = 300;
    }
  });
  await oneEvent(el, "lr-show");
  await waitUntil(() => hideCount === 1, "the first timer dismissal is vetoed");
  // wait-reason: real time shorter than the changed duration
  await aTimeout(90);
  expect(
    hideCount,
    "the changed normalized duration controls the retry"
  ).to.equal(1);

  const afterHide = oneEvent(el, "lr-after-hide");
  await el.hide();
  await afterHide;
  expect(hideCount).to.equal(2);
  // wait-reason: asserting a manual success clears the rearmed timer past its duration
  await aTimeout(320);
  expect(hideCount, "manual success clears the rearmed timer").to.equal(2);
});

it("rearms an initial show and a visible auto-dismiss timer after reconnect", async () => {
  const early = document.createElement("lr-toast-item") as LyraToastItem;
  early.duration = 0;
  early.textContent = 'early';
  document.body.appendChild(early);
  await early.updateComplete;
  early.remove();
  document.body.appendChild(early);
  await oneEvent(early, 'lr-show');
  expect(early.hasAttribute('data-visible')).to.be.true;
  early.remove();

  const visible = (await fixture(html`<lr-toast-item duration="100">visible</lr-toast-item>`)) as LyraToastItem;
  await oneEvent(visible, 'lr-show');
  visible.remove();
  // wait-reason: real time elapsed while disconnected
  await aTimeout(30);
  document.body.appendChild(visible);
  await oneEvent(visible, 'lr-after-hide');
  expect(visible.isConnected).to.be.false;
});

it('does not auto-dismiss early after an interleaved pointer+focus pause/resume sequence', async () => {
  // An earlier resumeTimer() call that isn't cleared before a later one
  // orphans its own setTimeout -- that leaked timer keeps running even
  // after a subsequent pauseTimer() call, and can fire hide() while the
  // toast is still meant to be paused (hovering/focused).
  const el = (await fixture(html`<lr-toast-item duration="120">hi</lr-toast-item>`)) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  const item = el.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement;

  item.dispatchEvent(new PointerEvent('pointerenter'));
  item.dispatchEvent(new FocusEvent('focusin'));
  item.dispatchEvent(new PointerEvent('pointerleave')); // resume: schedules a timer
  item.dispatchEvent(new FocusEvent('focusout')); // resume again, no pause between -- leaks the first one
  item.dispatchEvent(new PointerEvent('pointerenter')); // pause: should cancel *every* pending timer

  // wait-reason: asserting paused state survives past duration and any leaked timer
  await aTimeout(300); // well past `duration`, and past any leaked timer's delay
  expect(el.isConnected, 'toast should still be open -- it was paused again after the leak').to.be.true;
});

it('resyncs the running auto-dismiss timer when `duration` changes after creation', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="60">extend me</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');

  el.duration = 400; // extend well past the original 60ms window
  await el.updateComplete;

  // wait-reason: asserting the extended duration outlives the original
  await aTimeout(150); // past the original duration, well before the new one
  expect(el.isConnected, 'toast should still be open -- duration was extended').to.be.true;

  await oneEvent(el, 'lr-after-hide');
  expect(el.isConnected).to.be.false;
});

it('hides immediately when called before the show animation frame has run', async () => {
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.textContent = 'msg';
  let sawShow = false;
  el.addEventListener('lr-show', () => (sawShow = true));
  document.body.appendChild(el);
  const hidden = el.hide(); // runs before firstUpdated()'s rAF has had a chance to fire
  await hidden;
  expect(el.isConnected).to.be.false;
  // The pending rAF must not resurrect the show sequence on top of an
  // already-hiding item -- without the `if (this.hiding) return;` guard, the
  // rAF still fires (it isn't cancelled until disconnectedCallback, which
  // only runs once hide() reaches this.remove()) and re-sets data-visible /
  // emits lr-show underneath the in-flight hide().
  expect(sawShow, 'lr-show should not fire once hide() ran before the first frame').to.be.false;
  expect(el.hasAttribute('data-visible'), 'data-visible should not be resurrected by a stale rAF callback').to
    .be.false;
});

it('hides promptly when duration is shortened below the already-elapsed time', async () => {
  const el = (await fixture(html`<lr-toast-item duration="5000">msg</lr-toast-item>`)) as LyraToastItem;
  // wait-reason: real elapsed time before shortening the duration
  await aTimeout(50);
  el.duration = 10;
  // resumeTimer() must call hide() synchronously once it sees the shortened
  // duration is already behind elapsedMs -- but hide() still runs the full
  // ANIM_MS hide animation before this.remove() actually disconnects it, so
  // the wait budget needs to clear that delay too, not just the (already
  // negative) timer remainder.
  await oneEvent(el, 'lr-after-hide');
  expect(el.isConnected).to.be.false;
});

it('does not schedule a redundant re-render when a shortened duration forces hide() from within its own update cycle', async () => {
  // Lit's dev-mode warns ("scheduled an update ... after an update
  // completed") whenever a reactive property is set from updated() rather
  // than willUpdate(), because that forces a second, wasted render pass on
  // top of the one that just ran. resumeTimer() (called via the `duration`
  // handling above) sets the `hiding` state property when it decides to call
  // hide() -- that handling must live in willUpdate(), not updated(), for
  // this scenario specifically since it's the one where remaining <= 0 makes
  // resumeTimer() call hide() synchronously, during the same tick.
  //
  // Reset Lit's own dedupe set first so this doesn't silently pass just
  // because an earlier test already tripped (and thus suppressed) the exact
  // same warning string.
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  if (globalWarnings) {
    [...globalWarnings].filter((w) => w.includes('scheduled an update')).forEach((w) => globalWarnings.delete(w));
  }

  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    const el = (await fixture(
      html`<lr-toast-item duration="5000">msg</lr-toast-item>`,
    )) as LyraToastItem;
    // wait-reason: real elapsed time before shortening the duration
    await aTimeout(50);
    el.duration = 10; // already behind elapsedMs -- resumeTimer() calls hide() synchronously
    await oneEvent(el, 'lr-after-hide');
  } finally {
    console.warn = originalWarn;
  }

  const messages = calls.flat().map(String);
  expect(messages.some((m) => m.includes('scheduled an update'))).to.be.false;
});

it('restarts the timer when duration changes from disabled (0) back to a positive value', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0">msg</lr-toast-item>`)) as LyraToastItem;
  // wait-reason: asserting duration 0 never auto-dismisses
  await aTimeout(20);
  expect(el.isConnected).to.be.true;
  el.duration = 15;
  await oneEvent(el, 'lr-after-hide');
  expect(el.isConnected).to.be.false;
});

it('keeps an explicit Infinity duration meaning "never auto-dismiss" instead of coercing it into a large finite timeout', async () => {
  const el = (await fixture(html`<lr-toast-item duration="Infinity">msg</lr-toast-item>`)) as LyraToastItem;
  expect((el as any).safeDuration).to.equal(Infinity);
  // wait-reason: asserting Infinity never schedules a dismiss timer
  await aTimeout(60);
  expect(el.isConnected, 'Infinity must never schedule a real dismiss timer').to.be.true;
});

it('self-heals a NaN duration to the constructed default, and a negative duration to the same disabled state as 0', async () => {
  const nanEl = (await fixture(html`<lr-toast-item duration="NaN">msg</lr-toast-item>`)) as LyraToastItem;
  expect((nanEl as any).safeDuration).to.equal(5000);

  const negativeEl = (await fixture(html`<lr-toast-item duration="-50">msg</lr-toast-item>`)) as LyraToastItem;
  expect((negativeEl as any).safeDuration).to.equal(0);
  // wait-reason: asserting a clamped negative duration never dismisses
  await aTimeout(30);
  expect(negativeEl.isConnected, 'a negative duration clamps to 0, which this component already treats as disabled').to.be
    .true;
});

it('resolves hide() even if the element disconnects mid-hide-animation', async () => {
  const el = (await fixture(html`<lr-toast-item>msg</lr-toast-item>`)) as LyraToastItem;
  const hidden = el.hide();
  el.remove();
  await hidden; // must not hang forever
});

it('completes one accepted hide after the toast is moved during its exit', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-toast-item duration="0" style="--lr-toast-hide-duration: 40ms linear">Saved</lr-toast-item>
      <section></section>
    </div>
  `);
  const item = wrapper.querySelector<LyraToastItem>('lr-toast-item')!;
  const destination = wrapper.querySelector('section')!;
  await waitUntil(() => item.hasAttribute('data-visible'), 'the toast shows before removal');
  const lifecycle: string[] = [];
  for (const name of ['lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide'] as const) {
    item.addEventListener(name, () => lifecycle.push(name));
  }

  const hiding = item.hide();
  destination.append(item);
  await hiding;
  expect(lifecycle).to.deep.equal(['lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']);
  expect(destination.childElementCount).to.equal(0);
});

it('resumes an interrupted hide after reconnect and completes exactly once', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0" style="--lr-toast-hide-duration: 20ms linear">msg</lr-toast-item>`,
  )) as LyraToastItem;
  const parent = el.parentElement!;
  let afterHideCount = 0;
  el.addEventListener('lr-after-hide', () => afterHideCount++);

  const interruptedHide = el.hide();
  el.remove();
  await interruptedHide;
  expect(afterHideCount).to.equal(0);

  const completed = oneEvent(el, 'lr-after-hide');
  parent.append(el);
  await completed;

  expect(afterHideCount).to.equal(1);
  expect(el.isConnected).to.be.false;
});

it('continues an in-flight hide after an immediate reconnect and completes exactly once', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0" style="--lr-toast-hide-duration: 2s linear">msg</lr-toast-item>`,
  )) as LyraToastItem;
  const parent = el.parentElement!;
  await oneEvent(el, 'lr-show');

  let afterHideCount = 0;
  el.addEventListener('lr-after-hide', () => afterHideCount++);
  const afterHide = oneEvent(el, 'lr-after-hide');
  const hidden = el.hide();
  el.remove();
  parent.append(el);

  // Let the cancelled first wait restart against the reconnected surface before completing it.
  await Promise.resolve();
  await Promise.resolve();
  const surface = el.shadowRoot!.querySelector('[part="toast-item"]')!;
  surface.dispatchEvent(new Event('transitionend'));
  await afterHide;
  await hidden;

  expect(afterHideCount).to.equal(1);
  expect(el.isConnected).to.be.false;
});

it('continues an accepted show after an immediate reconnect and completes exactly once', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0" style="--lr-toast-show-duration: 2s linear">show reconnect</lr-toast-item>`,
  )) as LyraToastItem;
  const parent = el.parentElement!;
  await oneEvent(el, 'lr-show');
  let afterShowCount = 0;
  el.addEventListener('lr-after-show', () => afterShowCount++);

  el.remove();
  parent.append(el);
  await Promise.resolve();
  await Promise.resolve();
  el.shadowRoot!
    .querySelector('[part="toast-item"]')!
    .dispatchEvent(new Event('transitionend'));

  const completed = await Promise.race([
    waitUntil(() => afterShowCount === 1).then(() => true),
    // wait-reason: failure-detection guard only; never reached when the show resumes
    aTimeout(180).then(() => false),
  ]);
  expect(completed, 'the accepted show transaction must resume after reconnect').to.equal(true);
  el.shadowRoot!
    .querySelector('[part="toast-item"]')!
    .dispatchEvent(new Event('transitionend'));
  await nextFrame();
  expect(afterShowCount).to.equal(1);
});

it('applies distinct visual sizing per the `size` property', async () => {
  const xs = (await fixture(
    html`<lr-toast-item size="xs" duration="0">a</lr-toast-item>`,
  )) as LyraToastItem;
  const xl = (await fixture(
    html`<lr-toast-item size="xl" duration="0">a</lr-toast-item>`,
  )) as LyraToastItem;

  const xsBox = xs.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement;
  const xlBox = xl.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement;
  const xsFontSize = parseFloat(getComputedStyle(xsBox).fontSize);
  const xlFontSize = parseFloat(getComputedStyle(xlBox).fontSize);
  const xsPadding = parseFloat(getComputedStyle(xsBox).paddingBlockStart);
  const xlPadding = parseFloat(getComputedStyle(xlBox).paddingBlockStart);

  expect(xlFontSize, 'xl font-size should render larger than xs').to.be.greaterThan(xsFontSize);
  expect(xlPadding, 'xl padding should render larger than xs').to.be.greaterThan(xsPadding);
});

it("round-trips valid upstream size spellings through IDL, reflection, selectors, and cloning", async () => {
  const el = (await fixture(
    html`<lr-toast-item size="small" duration="0"
      >Migrated toast</lr-toast-item
    >`
  )) as LyraToastItem;
  expect(el.size).to.equal("small");
  expect(el.getAttribute("size")).to.equal("small");
  expect(el.matches('[size="small"]')).to.be.true;
  expect(el.dataset["effectiveSize"]).to.equal("s");
  const canonical = (await fixture(
    html`<lr-toast-item size="s" duration="0">Canonical toast</lr-toast-item>`
  )) as LyraToastItem;
  const surface = el.shadowRoot!.querySelector(
    '[part="toast-item"]'
  ) as HTMLElement;
  const canonicalSurface = canonical.shadowRoot!.querySelector(
    '[part="toast-item"]'
  ) as HTMLElement;
  expect(getComputedStyle(surface).paddingTop).to.equal(
    getComputedStyle(canonicalSurface).paddingTop
  );
  expect(getComputedStyle(surface).fontSize).to.equal(
    getComputedStyle(canonicalSurface).fontSize
  );

  el.size = "large";
  await el.updateComplete;
  expect(el.size).to.equal("large");
  expect(el.getAttribute("size")).to.equal("large");
  expect(el.dataset["effectiveSize"]).to.equal("l");
  expect((el.cloneNode(true) as LyraToastItem).getAttribute("size")).to.equal(
    "large"
  );
});

it("covers the whole shared six-step ladder, including the 2xs step the local union used to omit", async () => {
  const measured: { font: number; padding: number }[] = [];
  for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl'] as const) {
    const el = (await fixture(
      html`<lr-toast-item size=${size} duration="0">a</lr-toast-item>`,
    )) as LyraToastItem;
    const box = getComputedStyle(el.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement);
    measured.push({ font: parseFloat(box.fontSize), padding: parseFloat(box.paddingBlockStart) });
  }
  expect(measured.map(tier => tier.font)).to.deep.equal([10, 12, 14, 14, 18, 20]);
  for (let i = 1; i < measured.length; i += 1) {
    expect(measured[i]!.font, `font tier ${i}`).to.be.at.least(measured[i - 1]!.font);
    expect(measured[i]!.padding, `padding tier ${i}`).to.be.at.least(measured[i - 1]!.padding);
  }
});

it('drives the accent bar from the shared semantic grid for every non-neutral variant', async () => {
  // The four per-variant blocks are gone; the accent now resolves through the shared `variants`
  // sheet's generic slots. Assert the rendered colours, which a slot that never resolved would
  // leave equal to the neutral border.
  const neutral = (await fixture(
    html`<lr-toast-item duration="0">a</lr-toast-item>`,
  )) as LyraToastItem;
  const neutralAccent = getComputedStyle(
    neutral.shadowRoot!.querySelector('[part="accent"]') as HTMLElement,
  ).backgroundColor;
  const seen = new Set<string>();
  for (const variant of ['brand', 'success', 'warning', 'danger'] as const) {
    const el = (await fixture(
      html`<lr-toast-item variant=${variant} duration="0">a</lr-toast-item>`,
    )) as LyraToastItem;
    const accent = getComputedStyle(
      el.shadowRoot!.querySelector('[part="accent"]') as HTMLElement,
    ).backgroundColor;
    expect(accent, `${variant} accent must leave the neutral default`).to.not.equal(neutralAccent);
    seen.add(accent);
  }
  expect(seen.size, 'all four variants must resolve to distinct accents').to.equal(4);
});

it('uses the current sink urgency when `variant` changes after creation', async () => {
  const politeBefore = announcementTexts('polite');
  const assertiveBefore = announcementTexts('assertive');
  const el = (await fixture(
    html`<lr-toast-item variant="neutral" duration="0">progress</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  expect(el.hasAttribute('role')).to.equal(false);
  expect(announcementTexts('polite').slice(politeBefore.length)).to.deep.equal(['progress']);

  el.variant = 'danger';
  await el.updateComplete;
  expect(announcementTexts('assertive').slice(assertiveBefore.length)).to.deep.equal(['progress']);
});

it('adds only the new message to the assertive sink when urgency and text change together', async () => {
  const item = await fixture<LyraToastItem>(html`<lr-toast-item duration="0">Saving</lr-toast-item>`);
  await waitUntil(() => announcementTexts('polite').includes('Saving'));
  const before = announcementTexts('assertive').length;

  item.variant = 'danger';
  item.textContent = 'Save failed';
  await waitUntil(() => announcementTexts('assertive').includes('Save failed'));

  expect(announcementTexts('assertive').slice(before)).to.deep.equal(['Save failed']);
});

it('announces a meaningful message update when a visible toast changes within the same urgency', async () => {
  const assertiveBefore = announcementTexts('assertive');
  const el = (await fixture(
    html`<lr-toast-item variant="warning" duration="0">Initial</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');

  el.firstChild!.textContent = 'Updated';
  el.variant = 'danger';
  await Promise.resolve();
  await el.updateComplete;

  expect(announcementTexts('assertive').slice(assertiveBefore.length)).to.deep.equal([
    'Initial',
    'Updated',
  ]);
});

it('renders the icon part/slot only when withIcon is true', async () => {
  const withoutIcon = (await fixture(
    html`<lr-toast-item duration="0">no icon</lr-toast-item>`,
  )) as LyraToastItem;
  expect(withoutIcon.shadowRoot!.querySelector('[part="icon"]') === null).to.be
    .true;

  const withIcon = (await fixture(
    html`<lr-toast-item with-icon duration="0">has icon</lr-toast-item>`,
  )) as LyraToastItem;
  expect(withIcon.shadowRoot!.querySelector('[part="icon"]')).to.exist;
  expect(withIcon.shadowRoot!.querySelector('[part="icon"] slot[name="icon"]')).to.exist;
});

it('does not fire lr-hide/lr-after-hide twice when hide() is called twice concurrently', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0">dup</lr-toast-item>`)) as LyraToastItem;
  await oneEvent(el, 'lr-show');

  let hideCount = 0;
  let afterHideCount = 0;
  el.addEventListener('lr-hide', () => hideCount++);
  el.addEventListener('lr-after-hide', () => afterHideCount++);

  void el.hide();
  void el.hide();

  await waitUntil(() => afterHideCount >= 1, 'the toast finished hiding', { timeout: 3000 });
  await nextFrame();
  expect(hideCount, 'lr-hide should fire exactly once').to.equal(1);
  expect(afterHideCount, 'lr-after-hide should fire exactly once').to.equal(1);
});

it('marks the close button aria-disabled once hiding starts and ignores a rapid double-click', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0">dup</lr-toast-item>`)) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;

  let hideCount = 0;
  let afterHideCount = 0;
  el.addEventListener('lr-hide', () => hideCount++);
  el.addEventListener('lr-after-hide', () => afterHideCount++);

  button.click();
  expect(button.getAttribute('aria-disabled')).to.equal('true');
  button.click();

  await waitUntil(() => afterHideCount >= 1, 'the toast finished hiding', { timeout: 3000 });
  await nextFrame();
  expect(hideCount, 'lr-hide should fire exactly once').to.equal(1);
  expect(afterHideCount, 'lr-after-hide should fire exactly once').to.equal(1);
});

it("keeps the close button operable after a one-shot hide veto and allows a retry", async () => {
  const el = (await fixture(html`
    <lr-toast-item duration="0" style="--lr-toast-hide-duration: 0ms">
      retry dismissal
    </lr-toast-item>
  `)) as LyraToastItem;
  await oneEvent(el, "lr-show");
  const button = el.shadowRoot!.querySelector(
    '[part="close-button"]'
  ) as HTMLButtonElement;

  let hideCount = 0;
  el.addEventListener("lr-close-request", (event) => {
    hideCount += 1;
    if (hideCount === 1) event.preventDefault();
  });

  button.click();
  expect(hideCount, "the first click should reach the veto point").to.equal(1);
  expect(button.getAttribute("aria-disabled")).to.equal("false");
  expect(el.isConnected, "the vetoed toast should remain visible").to.equal(
    true
  );

  const afterHide = oneEvent(el, "lr-after-hide");
  button.click();
  expect(button.getAttribute("aria-disabled")).to.equal("true");
  await afterHide;

  expect(hideCount, "the retry should request dismissal again").to.equal(2);
  expect(el.isConnected, "the accepted retry should remove the toast").to.equal(
    false
  );
});

it("gives the close button the shared minimum hit area", async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">dismiss me</lr-toast-item>`
  )) as LyraToastItem;
  await oneEvent(el, "lr-show");
  const button = el.shadowRoot!.querySelector(
    '[part="close-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(button).minInlineSize).to.equal("36px");
  expect(getComputedStyle(button).minBlockSize).to.equal("36px");
});

it('keeps a visible gap between the message text and a slotted action button, even under a page-level layered CSS reset', async () => {
  // Mirrors LyraToast.create()'s actual DOM shape (toast.class.ts): a plain
  // text-content message followed by an appended <button>, with no
  // whitespace text node in between -- exactly what toast() produces for
  // `action: { label: 'Undo', ... }`. That button is a real light-DOM node
  // (the shadow root only reaches it through ::slotted()), so it is also
  // reachable by the *consumer's own* page-level CSS -- e.g. Tailwind's
  // Preflight, which zeroes margins via `@layer base { *, ::before, ::after,
  // ::backdrop { margin: 0; ... } }`. An unlayered `::slotted(button)` rule
  // loses to that layered reset (confirmed against Storybook's own
  // tailwind.css bundle, which reproduces "Item deletedUndo" with zero
  // visual gap), so the fix must be robust to it, not just to a plain
  // reset with no layer.
  const resetStyle = document.createElement('style');
  resetStyle.textContent = `
    @layer reset {
      *, ::before, ::after, ::backdrop {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
    }
  `;
  document.head.append(resetStyle);
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  el.textContent = 'Item deleted';
  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = 'Undo';
  el.append(action);
  document.body.append(el);
  try {
    await oneEvent(el, 'lr-show');
    const messageRange = document.createRange();
    messageRange.selectNodeContents(el.firstChild!);
    const messageRect = messageRange.getBoundingClientRect();
    const actionRect = action.getBoundingClientRect();
    expect(
      actionRect.left - messageRect.right,
      'a slotted action button must not visually run into the preceding message text, even under a page-level layered reset',
    ).to.be.greaterThan(0);
  } finally {
    el.remove();
    resetStyle.remove();
  }
});

it('keeps focus on the close button once hiding starts, instead of dropping it to <body>', async () => {
  // A native `disabled` attribute forces the browser to blur the element
  // outright with nothing to move focus to -- the primary way a keyboard or
  // switch-access user dismisses a toast is by activating this exact button
  // while it's focused, so aria-disabled (which doesn't blur) is used instead.
  const el = (await fixture(
    html`<lr-toast-item duration="0">focus me</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;

  button.focus();
  expect((el.shadowRoot!.activeElement) === (button)).to.equal(true);

  button.click();
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (button), 'close button should remain focused, not blurred to <body>').to.equal(true);
});

it('rehomes focus to an adjacent toast when a focused action toast is removed', async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="before">Before toasts</button>
      <lr-toast>
        <lr-toast-item duration="0" style="--lr-toast-hide-duration: 0ms">
          First message <button id="action">Undo</button>
        </lr-toast-item>
        <lr-toast-item duration="0">Second message</lr-toast-item>
      </lr-toast>
    </div>
  `);
  const [first, second] = [...wrapper.querySelectorAll<LyraToastItem>('lr-toast-item')];
  if (!first || !second) throw new Error('expected two toast items');
  const before = wrapper.querySelector('#before') as HTMLButtonElement;
  const action = first.querySelector('#action') as HTMLButtonElement;
  const secondClose = second.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;
  await waitUntil(() => first.hasAttribute('data-visible') && second.hasAttribute('data-visible'));
  before.focus();
  action.focus();

  const afterHide = oneEvent(first, 'lr-after-hide');
  void first.hide();
  await afterHide;

  expect((second.shadowRoot!.activeElement) === (secondClose)).to.equal(true);
});

it('restores pre-toast focus when the only toast closes from its focused close button', async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="before">Before toast</button>
      <lr-toast>
        <lr-toast-item duration="0" style="--lr-toast-hide-duration: 0ms">Only message</lr-toast-item>
      </lr-toast>
    </div>
  `);
  const before = wrapper.querySelector('#before') as HTMLButtonElement;
  const item = wrapper.querySelector('lr-toast-item') as LyraToastItem;
  const close = item.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;
  before.focus();
  close.focus();

  const afterHide = oneEvent(item, 'lr-after-hide');
  close.click();
  await afterHide;

  expect((document.activeElement) === (before)).to.equal(true);
});

it('normalizes removed or invalid size and variant attributes back to their defaults', async () => {
  const el = await fixture<LyraToastItem>(html`<lr-toast-item duration="0" size="l" variant="success">Saved</lr-toast-item>`);
  expect([el.size, el.variant]).to.deep.equal(['l', 'success']);

  el.removeAttribute('size');
  el.removeAttribute('variant');
  await el.updateComplete;
  expect([el.size, el.variant]).to.deep.equal(['m', 'neutral']);

  el.setAttribute('size', 'bogus');
  el.setAttribute('variant', 'bogus');
  await el.updateComplete;
  expect([el.size, el.variant]).to.deep.equal(['m', 'neutral']);
  expect(el.getAttribute('variant')).to.equal('neutral');
});

it('announces the text changes of many toasts once each, and none of a toast that is gone', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>${[0, 1, 2, 3].map((index) =>
    html`<lr-toast-item duration="0" variant=${index === 1 ? 'danger' : 'neutral'}><p>Start ${index}</p></lr-toast-item>`)}</div>`);
  const toasts = [...wrapper.querySelectorAll<LyraToastItem>('lr-toast-item')];
  await waitUntil(() => toasts.every((toast) => toast.hasAttribute('data-visible')));
  await waitUntil(() => announcementTexts('polite').includes('Start 3'));
  const { observe } = MutationObserver.prototype;
  let bindings = 0;
  MutationObserver.prototype.observe = function (target, options) {
    if (toasts.includes(target as LyraToastItem)) bindings += 1;
    observe.call(this, target, options);
  };
  try {
    toasts.forEach((toast, index) => { toast.querySelector('p')!.textContent = `Next ${index}`; });
    toasts[2]!.remove();
    await waitUntil(() => announcementTexts('polite').includes('Next 3'));
  } finally {
    MutationObserver.prototype.observe = observe;
  }
  expect(bindings).to.equal(0);
  expect(announcementTexts('polite').filter((text) => text.startsWith('Next'))).to.deep.equal(['Next 0', 'Next 3']);
  expect(announcementTexts('assertive').filter((text) => text.startsWith('Next'))).to.deep.equal(['Next 1']);
});
