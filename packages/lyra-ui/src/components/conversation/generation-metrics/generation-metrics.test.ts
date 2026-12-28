import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { ownedTimerPending } from "../../../../test/timer-probe.js";
import "../../lr-generation-metrics.js";
import type { LyraGenerationMetrics } from "../../lr-generation-metrics.js";

// The browser runner has no compatible fake-timer harness, so timer-driven behavior here uses
// real `setInterval` ticks with generous margins. Most assertions below sidestep
// waiting on the ~1s ticker entirely by seeding `started-at` with an
// already-elapsed epoch-ms timestamp before setting `status="running"` -- since the
// elapsed display is recomputed synchronously when the run begins (not just on the next tick),
// that alone deterministically produces
// a known elapsed reading with no real-time wait required.

function elapsedText(el: LyraGenerationMetrics): string {
  return el.shadowRoot!.querySelector('[part="elapsed"]')!.textContent!.trim();
}

function tokensText(el: LyraGenerationMetrics): string | null {
  return (
    el.shadowRoot!.querySelector('[part="tokens"]')?.textContent?.trim() ?? null
  );
}

function throughputText(el: LyraGenerationMetrics): string | null {
  return (
    el.shadowRoot!.querySelector('[part="throughput"]')?.textContent?.trim() ??
    null
  );
}

/** Parses this component's own `"12.3s"` / `"1m 23s"` format back into a
 *  plain seconds count, so tests can assert numeric closeness instead of
 *  hardcoding an exact string a few milliseconds of real-clock jitter could
 *  break. */
function parseElapsedSeconds(text: string): number {
  const minuteMatch = text.match(/^(\d+)m (\d+)s$/);
  if (minuteMatch) return Number(minuteMatch[1]) * 60 + Number(minuteMatch[2]);
  const secondMatch = text.match(/^(\d+(?:\.\d+)?)s$/);
  if (secondMatch) return Number(secondMatch[1]);
  throw new Error(`Unrecognized elapsed format: "${text}"`);
}

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('de-DE', [
  'generationStatusElapsedSeconds',
  'generationStatusTokens',
  'generationStatusThroughput',
  'stopGenerating',
]);
it("defaults to idle with no optional segments and no Stop action", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(el.status).to.equal("idle");
  expect(el.getAttribute("status")).to.equal("idle");
  expect(el.startedAt).to.be.undefined;
  expect(el.tokenCount).to.be.undefined;
  expect(el.tokensPerSecond).to.be.undefined;
  expect(el.withoutStop).to.be.false;

  expect(elapsedText(el)).to.equal("0.0s");
  expect(tokensText(el)).to.be.null;
  expect(throughputText(el)).to.be.null;

  expect(el.shadowRoot!.querySelector('[part="stop-button"]') === null).to.be
    .true;
});

it("gives the stop button the shared minimum hit area", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  const stopButton = el.shadowRoot!.querySelector(
    '[part="stop-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(stopButton).minInlineSize).to.equal("36px");
  expect(getComputedStyle(stopButton).minBlockSize).to.equal("36px");
});

it('inherits a 20px consumer font into the stop control and its glyph', async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running" style="font-size:20px"></lr-generation-metrics>`,
  )) as LyraGenerationMetrics;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="stop-button"]')!;
  const glyph = button.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(button).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it("localizes the stop button aria-label via .strings (stopGenerating)", async () => {
  const el = (await fixture(html`
    <lr-generation-metrics
      status="running"
      .strings=${{ stopGenerating: "Arrêter" }}
    ></lr-generation-metrics>
  `)) as LyraGenerationMetrics;
  const stopButton = el.shadowRoot!.querySelector(
    '[part="stop-button"]'
  ) as HTMLButtonElement;
  expect(stopButton.getAttribute("aria-label")).to.equal("Arrêter");
});

it("status reflects and distinguishes idle, running, and complete", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.status = "running";
  await el.updateComplete;
  expect(el.getAttribute("status")).to.equal("running");
  expect(el.shadowRoot!.querySelector('[part="stop-button"]')).to.exist;

  el.status = "complete";
  await el.updateComplete;
  expect(el.getAttribute("status")).to.equal("complete");
  expect(el.shadowRoot!.querySelector('[part="stop-button"]') === null).to.be
    .true;
});

it("normalizes invalid status attributes and direct JavaScript writes to idle", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="unknown"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(el.status).to.equal("idle");
  expect(el.getAttribute("status")).to.equal("idle");

  (el as unknown as { status: string }).status = "paused";
  await el.updateComplete;
  expect(el.status).to.equal("idle");
});

it('normalizes shared success spellings to the completed metrics state', async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="done"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(el.status).to.equal('complete');
  expect(el.getAttribute('status')).to.equal('complete');
  el.status = 'success';
  await el.updateComplete;
  expect(el.status).to.equal('complete');
  el.status = 'completed';
  await el.updateComplete;
  expect(el.getAttribute('status')).to.equal('complete');
});

it("hides the stop button entirely while without-stop is set", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics
      status="running"
      without-stop
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(el.shadowRoot!.querySelector('[part="stop-button"]') == null).to.be
    .true;
});

it("defaults to showing the stop button while running when without-stop is absent", async () => {
  const absent = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(absent.withoutStop).to.be.false;
  expect(absent.shadowRoot!.querySelector('[part="stop-button"]')).to.exist;
});

for (const [reason, invalidate] of [
  ['generation completes', (el: LyraGenerationMetrics) => { el.status = 'complete'; }],
  ['Stop is hidden', (el: LyraGenerationMetrics) => { el.withoutStop = true; }],
  ['the element disconnects', (el: LyraGenerationMetrics) => el.remove()],
] as const) {
  it(`rejects Stop when ${reason} during the click capture phase`, async () => {
    const el = await fixture<LyraGenerationMetrics>(html`<lr-generation-metrics status="running"></lr-generation-metrics>`);
    const stop = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="stop-button"]')!;
    let events = 0;
    el.addEventListener('lr-stop', () => { events++; });
    el.addEventListener('click', () => invalidate(el), { capture: true, once: true });
    stop.click();
    expect(events).to.equal(0);
  });
}

it("emits lr-stop (no detail) when the built-in stop button is clicked", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  const listener = oneEvent(el, "lr-stop");
  (
    el.shadowRoot!.querySelector('[part="stop-button"]') as HTMLButtonElement
  ).click();
  const event = await listener;
  // CustomEventInit's `detail` member defaults to `null` (not `undefined`)
  // per the WebIDL dictionary-conversion algorithm -- see
  // `<lr-chat-composer>`'s identical no-detail `lr-stop` test for the
  // same note.
  expect(event.detail).to.equal(null);
});

it("immediately re-baselines elapsed from started-at when status becomes running", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.startedAt = Date.now() - 2000;
  el.status = "running";
  await el.updateComplete;

  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(2.0, 0.3);
});

it("falls back to capturing the current time when status becomes running with no started-at", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.status = "running";
  await el.updateComplete;

  // Freshly activated with no started-at -- the fallback clock starts at
  // (approximately) this very instant, so elapsed should read ~0, not the
  // full mount-to-now span.
  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(0, 0.3);
});

it("starts the ticker immediately when the element mounts already running", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics
      .status=${"running"}
      .startedAt=${Date.now() - 1000}
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(1.0, 0.3);
});

it("formats sub-minute elapsed time with one decimal place of seconds", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.startedAt = Date.now() - 12300;
  el.status = "running";
  await el.updateComplete;
  expect(elapsedText(el)).to.match(/^12\.[0-4]s$/);
});

it('formats elapsed time at or beyond a minute as "Xm Ys"', async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.startedAt = Date.now() - 65000;
  el.status = "running";
  await el.updateComplete;
  expect(elapsedText(el)).to.equal("1m 5s");
});

it('never displays "60.0s" -- a value that rounds up to a full minute at one-decimal precision rolls over to "1m 0s"', async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  // 59.96s: Math.round(59.96 * 10) / 10 === 60.0 if formatted via the
  // sub-minute branch, which is exactly the bug this cutoff avoids.
  el.startedAt = Date.now() - 59960;
  el.status = "running";
  await el.updateComplete;
  expect(elapsedText(el)).to.equal("1m 0s");
});

it("the ticker keeps advancing the elapsed display roughly once per second while running", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  const before = parseElapsedSeconds(elapsedText(el));
  await waitUntil(() => parseElapsedSeconds(elapsedText(el)) > before + 0.5, "ticker never advanced", { timeout: 5000 });
  const after = parseElapsedSeconds(elapsedText(el));
  expect(
    after,
    "the ticker should have advanced the display by roughly a second"
  ).to.be.greaterThan(before + 0.5);
});

it("freezes elapsed when status becomes complete, and stops ticking", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  await waitUntil(() => parseElapsedSeconds(elapsedText(el)) > 0.5, "ticker never advanced", { timeout: 5000 });
  expect(ownedTimerPending(el, "tickTimer"), "a running meter owns a ticker").to.equal(true);
  el.status = "complete";
  await el.updateComplete;
  const frozen = elapsedText(el);
  expect(parseElapsedSeconds(frozen)).to.be.greaterThan(0.5);

  // The ticker is gone, so the display cannot advance again.
  expect(ownedTimerPending(el, "tickTimer"), "the ticker stops once complete").to.equal(false);
  expect(
    elapsedText(el),
    "the display must not keep advancing once complete"
  ).to.equal(frozen);
});

it("resets elapsed when status returns to idle instead of presenting a completed summary", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics
      status="running"
      .startedAt=${Date.now() - 2000}
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.greaterThan(1);
  el.status = "idle";
  await el.updateComplete;
  expect(elapsedText(el)).to.equal("0.0s");
});

it("never renders a NaN-containing elapsed string when started-at is a malformed (non-numeric) value, falling back to its own clock instead", async () => {
  // `type: Number` conversion of a non-numeric attribute string (an ISO date,
  // here) fails and lands as `NaN`, exactly like a `Number("...")` parse
  // failure would -- this is the malformed input this guard exists for.
  const el = (await fixture(
    html`<lr-generation-metrics
      status="running"
      started-at="2024-01-01T00:00:00.000Z"
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;

  expect(Number.isNaN(el.startedAt)).to.be.true;
  const text = elapsedText(el);
  expect(text).to.not.include("NaN");
  expect(parseElapsedSeconds(text)).to.be.closeTo(0, 0.3);

  await waitUntil(() => parseElapsedSeconds(elapsedText(el)) > 0.5, "fallback ticker never advanced", { timeout: 5000 });
  const later = elapsedText(el);
  expect(
    later,
    "the ticker should still be advancing from the fallback clock, not stuck on a NaN reading"
  ).to.not.include("NaN");
  expect(parseElapsedSeconds(later)).to.be.greaterThan(0.5);
});

it('clamps a negative started-at to epoch 0 rather than treating it the same as "unset"', async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.startedAt = -5000;

  // Clamped to 0, not `undefined` -- an `undefined` result here would mean this negative value
  // was (wrongly) treated the same as "unset", which instead falls back to capturing `Date.now()`
  // as the start instant (see `validStartedAt`'s own doc).
  expect(
    (el as unknown as { validStartedAt: number | undefined }).validStartedAt
  ).to.equal(0);
});

it("restarts the fallback clock from scratch on a fresh complete -> running transition", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  await waitUntil(() => parseElapsedSeconds(elapsedText(el)) > 0.5, "ticker never advanced", { timeout: 5000 });
  el.status = "complete";
  await el.updateComplete;

  el.status = "running";
  await el.updateComplete;
  expect(
    parseElapsedSeconds(elapsedText(el)),
    "reactivating should re-baseline, not resume the old clock"
  ).to.be.closeTo(0, 0.3);
});

it("renders the tokens segment once token-count is set, using singular/plural wording", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics token-count="340"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(tokensText(el)).to.equal("340 tokens");

  el.tokenCount = 1;
  await el.updateComplete;
  expect(tokensText(el)).to.equal("1 token");
});

it("clamps a negative token-count to 0 and omits the segment entirely for a non-numeric token-count", async () => {
  const negative = (await fixture(
    html`<lr-generation-metrics token-count="-5"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(tokensText(negative)).to.equal("0 tokens");

  const nonFinite = (await fixture(
    html`<lr-generation-metrics
      token-count="not-a-number"
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(Number.isNaN(nonFinite.tokenCount)).to.be.true;
  expect(
    tokensText(nonFinite),
    "a non-numeric token-count must omit the segment, the same as unset"
  ).to.be.null;
});

it("rounds fractional token counts and treats non-finite rates as omitted before deriving", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics
      status="running"
      .startedAt=${Date.now() - 2000}
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.tokenCount = 3.6;
  el.tokensPerSecond = Number.POSITIVE_INFINITY;
  await el.updateComplete;
  expect(tokensText(el)).to.equal("4 tokens");
  const derived = throughputText(el);
  expect(derived).to.match(/^2(?:\.\d)? tok\/s$/);

  el.tokenCount = undefined;
  await el.updateComplete;
  expect(throughputText(el)).to.be.null;
});

it("clamps a negative host-supplied tokens-per-second to 0 rather than rendering a negative rate", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics
      tokens-per-second="-12"
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(throughputText(el)).to.equal("0 tok/s");
});

it("localizes the complete tokens segment via .strings so translations can reorder the count", async () => {
  const el = (await fixture(html`
    <lr-generation-metrics
      token-count="340"
      .strings=${{
        generationStatusTokens: {
          one: "Jeton : {count}",
          other: "Jetons : {count}",
        },
      }}
    ></lr-generation-metrics>
  `)) as LyraGenerationMetrics;
  expect(tokensText(el)).to.equal("Jetons : 340");

  el.tokenCount = 1;
  await el.updateComplete;
  expect(tokensText(el)).to.equal("Jeton : 1");
});

it("localizes complete elapsed and throughput messages via .strings", async () => {
  const el = (await fixture(html`
    <lr-generation-metrics
      tokens-per-second="3.2"
      .strings=${{
        generationStatusElapsedSeconds: "Secondes : {seconds}",
        generationStatusThroughput: "Par seconde : {rate}",
      }}
    ></lr-generation-metrics>
  `)) as LyraGenerationMetrics;
  el.startedAt = Date.now() - 12_300;
  el.status = "running";
  await el.updateComplete;

  expect(elapsedText(el)).to.match(/^Secondes : 12\.[3-4]$/);
  expect(throughputText(el)).to.equal("Par seconde : 3.2");
});

it("formats elapsed time, token counts, and throughput with the effective locale", async () => {
  const el = (await fixture(html`
    <lr-generation-metrics
      lang="de-DE"
      token-count="1234"
      tokens-per-second="3.2"
    ></lr-generation-metrics>
  `)) as LyraGenerationMetrics;
  el.startedAt = Date.now() - 12_300;
  el.status = "running";
  await el.updateComplete;

  expect(elapsedText(el)).to.match(/^12,[3-4]s$/);
  expect(tokensText(el)).to.equal("1.234 tokens");
  expect(throughputText(el)).to.equal("3,2 tok/s");
});

it("uses a normalized host-supplied tokens-per-second even while idle with zero elapsed time", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics tokens-per-second="27"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(throughputText(el)).to.equal("27 tok/s");
});

it("omits the throughput segment when only token-count is available and under a second has elapsed", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.tokenCount = 10;
  el.startedAt = Date.now() - 500;
  el.status = "running";
  await el.updateComplete;
  expect(
    throughputText(el),
    "a sub-second elapsed window should not yet produce a derived rate"
  ).to.be.null;
});

it("derives a live tokens/sec figure from token-count and elapsed time once a full second has passed", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.tokenCount = 100;
  el.startedAt = Date.now() - 2000;
  el.status = "running";
  await el.updateComplete;

  const text = throughputText(el);
  expect(text).to.match(/^\d+(\.\d+)? tok\/s$/);
  const value = Number(text!.replace(" tok/s", ""));
  // ~100 tokens / ~2s == ~50 tok/s, generous tolerance for real-clock jitter.
  expect(value).to.be.closeTo(50, 10);
});

it("omits both optional segments when neither token-count nor tokens-per-second is set", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(tokensText(el)).to.be.null;
  expect(throughputText(el)).to.be.null;
});

it("clears the ticker on disconnect so it cannot keep updating a detached element", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(ownedTimerPending(el, "tickTimer")).to.equal(true);
  el.remove();
  // Nothing is externally observable on a detached, un-rendered element except its timer.
  expect(ownedTimerPending(el, "tickTimer"), "disconnect retires the ticker").to.equal(false);
  expect(el.isConnected).to.be.false;
});

it("resumes the ticker after being disconnected and reconnected while still running", async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement(
    "lr-generation-metrics"
  ) as LyraGenerationMetrics;
  el.status = "running";
  container.append(el);
  await el.updateComplete;

  // Re-parent: a virtualized/reordering list would do exactly this --
  // remove then immediately re-append the same element, with `status`
  // never changing in between.
  el.remove();
  expect(el.isConnected).to.be.false;
  container.append(el);
  expect(el.isConnected).to.be.true;
  await el.updateComplete;

  const before = parseElapsedSeconds(elapsedText(el));
  await waitUntil(() => parseElapsedSeconds(elapsedText(el)) > before + 0.5, "ticker never advanced after reconnect", { timeout: 5000 });
  const after = parseElapsedSeconds(elapsedText(el));
  expect(
    after,
    "the ticker must keep advancing after a reconnect, not stay frozen at its pre-disconnect reading"
  ).to.be.greaterThan(before + 0.5);
});

it("schedules and clears its ticker through the exact owner window across adoption", async () => {
  type GenerationMetricsInternals = {
    elapsedMs: number;
    fallbackStartMs?: number;
  };
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  await el.updateComplete;
  el.remove();
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const originalMainSet = window.setInterval;
  const originalMainClear = window.clearInterval;
  const originalFrameSet = frameWindow.setInterval;
  const originalFrameClear = frameWindow.clearInterval;
  const mainCallbacks = new Map<number, VoidFunction>();
  const frameCallbacks = new Map<number, VoidFunction>();
  const frameCancellations: number[] = [];
  let mainHandle = 6300;
  let frameHandle = 7300;

  window.setInterval = ((handler: TimerHandler) => {
    if (typeof handler !== "function")
      throw new TypeError("Expected an interval callback.");
    const handle = ++mainHandle;
    mainCallbacks.set(handle, handler as VoidFunction);
    return handle;
  }) as typeof window.setInterval;
  window.clearInterval = ((handle?: number) => {
    if (handle !== undefined) mainCallbacks.delete(handle);
  }) as typeof window.clearInterval;
  frameWindow.setInterval = ((handler: TimerHandler) => {
    if (typeof handler !== "function")
      throw new TypeError("Expected an interval callback.");
    const handle = ++frameHandle;
    frameCallbacks.set(handle, handler as VoidFunction);
    return handle;
  }) as typeof frameWindow.setInterval;
  frameWindow.clearInterval = ((handle?: number) => {
    if (handle !== undefined) {
      frameCancellations.push(handle);
      frameCallbacks.delete(handle);
    }
  }) as typeof frameWindow.clearInterval;

  try {
    frameDocument.adoptNode(el);
    expect(
      frameCallbacks.size,
      "detached adoption must not start a ticker"
    ).to.equal(0);

    frameDocument.body.append(el);
    el.status = "running";
    await el.updateComplete;
    expect(
      mainCallbacks.size,
      "the parent window must not own an iframe ticker"
    ).to.equal(0);
    expect(
      frameCallbacks.size,
      "only the current iframe interval stays armed"
    ).to.equal(1);
    const [oldHandle, staleTick] = Array.from(frameCallbacks.entries())[0]!;

    document.adoptNode(el);
    expect(
      frameCancellations,
      "adoption clears through the retained iframe owner"
    ).to.include(oldHandle);
    expect(
      mainCallbacks.size,
      "detached adoption must not arm the destination ticker"
    ).to.equal(0);
    const internals = el as unknown as GenerationMetricsInternals;
    internals.elapsedMs = 321;
    internals.fallbackStartMs = Date.now() - 5000;
    staleTick();
    expect(
      internals.elapsedMs,
      "a canceled source-realm tick cannot update adopted state"
    ).to.equal(321);

    document.body.append(el);
    expect(
      mainCallbacks.size,
      "reconnect resumes the ticker in the destination window"
    ).to.equal(1);
    const currentTick = Array.from(mainCallbacks.values())[0]!;
    internals.elapsedMs = 123;
    internals.fallbackStartMs = Date.now() - 5000;
    currentTick();
    expect(internals.elapsedMs).to.be.greaterThan(4000);
  } finally {
    el.remove();
    window.setInterval = originalMainSet;
    window.clearInterval = originalMainClear;
    frameWindow.setInterval = originalFrameSet;
    frameWindow.clearInterval = originalFrameClear;
    iframe.remove();
  }
});

it('carries no role="status"/aria-live of its own -- see the class doc for why a per-second tick must not be announced', async () => {
  const el = (await fixture(
    html`<lr-generation-metrics status="running"></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  expect(el.getAttribute("role")).to.be.null;
  expect(el.getAttribute("aria-live")).to.be.null;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute("role")).to.be.null;
  expect(base.getAttribute("aria-live")).to.be.null;
});

it("is accessible in the default idle state", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  await expect(el).to.be.accessible();
});

it("is accessible while running with tokens, throughput, and the stop button all showing", async () => {
  const el = (await fixture(html`
    <lr-generation-metrics
      .status=${"running"}
      token-count="340"
      tokens-per-second="27"
      .startedAt=${Date.now() - 12300}
    ></lr-generation-metrics>
  `)) as LyraGenerationMetrics;
  expect(tokensText(el)).to.equal("340 tokens");
  expect(throughputText(el)).to.equal("27 tok/s");
  await expect(el).to.be.accessible();
});

it("preserves elapsed time and keeps ticking when a running valid startedAt becomes invalid", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics
      .status=${"running"}
      .startedAt=${Date.now() - 2000}
    ></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  const before = parseElapsedSeconds(elapsedText(el));

  el.startedAt = undefined;
  await el.updateComplete;
  const afterClear = parseElapsedSeconds(elapsedText(el));
  expect(afterClear).to.be.closeTo(before, 0.3);

  await waitUntil(() => parseElapsedSeconds(elapsedText(el)) > afterClear + 0.5, "ticker never resumed", { timeout: 5000 });
  expect(parseElapsedSeconds(elapsedText(el))).to.be.greaterThan(
    afterClear + 0.5
  );
});

it("wraps long localized metrics inside a 320px allocation while keeping Stop reachable", async () => {
  const container = document.createElement("div");
  container.style.inlineSize = "320px";
  const el = (await fixture(
    html`<lr-generation-metrics
      style="inline-size:100%"
      .status=${"running"}
      .startedAt=${Date.now() - 65000}
      token-count="999999999999"
      tokens-per-second="999999.9"
      .strings=${{
        generationStatusTokens: {
          one: "AnExtremelyLongLocalizedTokenDescriptionWithoutNaturalBreaks {count}",
          other: "AnExtremelyLongLocalizedTokenDescriptionWithoutNaturalBreaks {count}",
        },
        generationStatusThroughput:
          "AnExtremelyLongLocalizedThroughputDescriptionWithoutNaturalBreaks {rate}",
      }}
    ></lr-generation-metrics>`,
    { parentNode: container }
  )) as LyraGenerationMetrics;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const stop = el.shadowRoot!.querySelector(
    '[part="stop-button"]'
  ) as HTMLElement;
  expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  expect(stop.getBoundingClientRect().right).to.be.at.most(
    container.getBoundingClientRect().right + 1
  );
});

it("derives throughput from the live elapsed time between ticks, not the last whole-second tick", async () => {
  const el = (await fixture(html`
    <lr-generation-metrics
      status="running"
      token-count="100"
      .startedAt=${Date.now() - 900}
    ></lr-generation-metrics>
  `)) as LyraGenerationMetrics;
  expect(throughputText(el), "under one second: no derived rate yet").to.equal(null);
  await waitUntil(() => Date.now() - (el.startedAt as number) > 1050);
  el.requestUpdate();
  await el.updateComplete;
  expect(throughputText(el), "past one live second, before the next tick").to.not.equal(null);
});

it("captures the final elapsed reading at the instant the run completes", async () => {
  const el = (await fixture(
    html`<lr-generation-metrics></lr-generation-metrics>`
  )) as LyraGenerationMetrics;
  el.startedAt = Date.now() - 5000;
  el.status = "running";
  await el.updateComplete;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.within(4.9, 5.5);
  // Move the clock forward without a tick: completion must still read the real elapsed time.
  el.startedAt = Date.now() - 8000;
  el.status = "complete";
  await el.updateComplete;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.within(7.9, 8.5);
});

it('applies the shared icon action border to its buttons', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`
    <lr-generation-metrics status="running" style="--lr-icon-button-size: 43px; --lr-icon-button-border: 3px dashed rgb(12, 34, 56)"></lr-generation-metrics>
  `);
  for (const part of ['stop-button']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`)!;
    const style = getComputedStyle(button);
    expect([style.minInlineSize, style.minBlockSize]).to.deep.equal(['43px', '43px']);
    expect([style.borderTopWidth, style.borderTopStyle, style.borderTopColor]).to.deep.equal(['3px', 'dashed', 'rgb(12, 34, 56)']);
  }
});

it('keeps the decorative separator with the preceding metric on a wrapped line', async () => {
  const el = await fixture(html`<lr-generation-metrics token-count="10" style="width:45px"></lr-generation-metrics>`);
  const first = el.shadowRoot!.querySelector('[part="elapsed"]')!;
  const second = el.shadowRoot!.querySelector('[part="tokens"]')!;
  expect(second.getBoundingClientRect().top).to.be.greaterThan(first.getBoundingClientRect().top);
  expect(getComputedStyle(first, '::after').content).to.include('·');
  expect(getComputedStyle(second, '::before').content).to.equal('none');
  expect(getComputedStyle(second, '::after').content).to.equal('none');
});

it('re-reflects normalized status attribute even when the normalized property value is unchanged', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`<lr-generation-metrics></lr-generation-metrics>`);
  expect(el.status).to.equal('idle');
  el.setAttribute('status', 'bogus');
  await el.updateComplete;
  expect(el.status).to.equal('idle');
  expect(el.getAttribute('status')).to.equal('idle');

  el.status = 'complete';
  await el.updateComplete;
  el.setAttribute('status', 'done');
  await el.updateComplete;
  expect(el.status).to.equal('complete');
  expect(el.getAttribute('status')).to.equal('complete');
});

it('chains hover background and border tokens into the pressed Stop button state', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`
    <lr-generation-metrics data-lr-theme-scope
      status="running"
      style="--lr-icon-button-hover-bg: rgb(10, 120, 220); --lr-icon-button-hover-border: 2px dashed rgb(200, 30, 40); --lr-transition-fast: 0s; --lr-transition-interactive: none"
    ></lr-generation-metrics>
  `);
  const baseline = await fixture<LyraGenerationMetrics>(html`<lr-generation-metrics data-lr-theme-scope
    status="running"
    style="--lr-transition-fast: 0s; --lr-transition-interactive: none"
  ></lr-generation-metrics>`);
  const press = async (host: LyraGenerationMetrics) => {
    const btn = host.shadowRoot!.querySelector<HTMLButtonElement>('[part="stop-button"]')!;
    await hoverUntilMatched(btn, 'stop button hovered');
    await sendMouse({ type: 'down' });
    await waitUntil(() => btn.matches(':active'), 'stop button pressed');
    const style = getComputedStyle(btn);
    const snapshot = {
      bg: style.backgroundColor,
      borderWidth: style.borderTopWidth,
      borderStyle: style.borderTopStyle,
      borderColor: style.borderTopColor,
    };
    await sendMouse({ type: 'up' });
    return snapshot;
  };
  try {
    const custom = await press(el);
    const base = await press(baseline);
    expect(custom.bg).to.not.equal(base.bg);
    expect(custom.bg).to.not.equal('rgb(10, 120, 220)');
    expect([custom.borderWidth, custom.borderStyle, custom.borderColor]).to.deep.equal([
      '2px',
      'dashed',
      'rgb(200, 30, 40)',
    ]);
  } finally {
    await resetMouse();
  }
});

it('renders the themed focus ring on [part="base"] when focus falls back after Stop unmounts', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`
    <lr-generation-metrics
      status="running"
      data-lr-theme-scope
      style="--lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(11, 22, 33)"
    ></lr-generation-metrics>
  `);
  const stop = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="stop-button"]')!;
  await focusByKeyboard(stop);
  expect(el.shadowRoot!.activeElement === stop).to.equal(true);
  el.status = 'complete';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(el.shadowRoot!.activeElement === base).to.equal(true);
  const style = getComputedStyle(base);
  expect(style.outlineStyle).to.equal('solid');
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineColor).to.equal('rgb(11, 22, 33)');
});

it('preserves elapsed reading when status becomes complete and startedAt clears in the same update', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`<lr-generation-metrics></lr-generation-metrics>`);
  el.startedAt = Date.now() - 4000;
  el.status = 'running';
  await el.updateComplete;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(4.0, 0.5);

  el.status = 'complete';
  el.startedAt = undefined;
  await el.updateComplete;
  expect(elapsedText(el)).to.not.equal('0.0s');
  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(4.0, 0.5);
});

it('clears the prior run fallback clock so a subsequent startedAt run does not leak it on completion', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`<lr-generation-metrics></lr-generation-metrics>`);
  // Run 1 without startedAt seeds the fallback clock near now.
  el.status = 'running';
  await el.updateComplete;
  el.status = 'complete';
  await el.updateComplete;

  // Run 2 starts with an explicit earlier startedAt, then clears startedAt alongside completion.
  el.startedAt = Date.now() - 5000;
  el.status = 'running';
  await el.updateComplete;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(5.0, 0.5);

  el.status = 'complete';
  el.startedAt = undefined;
  await el.updateComplete;
  expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(5.0, 0.5);
});

it('localizes sub-minute and minute-plus elapsed templates via literal catalog keys without unrelated default strings', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`
    <lr-generation-metrics
      .strings=${{
        generationStatusElapsedSeconds: '{seconds} sec',
        elapsedMinutesSecondsTemplate: '{minutes} min {seconds} sec',
      }}
    ></lr-generation-metrics>
  `);
  const defaults = (el.constructor as unknown as { defaultStrings: Record<string, unknown> }).defaultStrings;
  expect(Object.hasOwn(defaults, 'map')).to.equal(false);
  expect(defaults['generationStatusElapsedSeconds']).to.equal('{seconds}s');
  expect(defaults['elapsedMinutesSecondsTemplate']).to.equal('{minutes}m {seconds}s');

  el.startedAt = Date.now() - 4200;
  el.status = 'running';
  await el.updateComplete;
  expect(elapsedText(el)).to.match(/^4\.[0-5] sec$/);

  el.startedAt = Date.now() - 65_000;
  await el.updateComplete;
  expect(elapsedText(el)).to.equal('1 min 5 sec');
});

it('isolates elapsed, token, and throughput readouts in <bdi dir="auto"> with unicode-bidi: isolate under RTL', async () => {
  const el = await fixture<LyraGenerationMetrics>(html`
    <lr-generation-metrics
      dir="rtl"
      status="complete"
      token-count="340"
      tokens-per-second="42.5"
      .startedAt=${Date.now() - 83_000}
    ></lr-generation-metrics>
  `);
  await el.updateComplete;

  for (const part of ['elapsed', 'tokens', 'throughput']) {
    const seg = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    expect(getComputedStyle(seg).unicodeBidi, part).to.equal('isolate');
  }
  expect(el.shadowRoot!.querySelector('[part="elapsed"] bdi')?.getAttribute('dir')).to.equal('auto');
  expect(el.shadowRoot!.querySelector('[part="throughput"] bdi')?.getAttribute('dir')).to.equal('auto');
});

for (const [title, offset, expected] of [['a past', -5000, 5.9], ['a future', 60_000, 0]] as const) {
  it(`keeps counting from ${title} start when startedAt is removed between two ticks`, async () => {
    const el = await fixture<LyraGenerationMetrics>(html`<lr-generation-metrics></lr-generation-metrics>`);
    el.startedAt = Date.now() + offset;
    el.status = 'running';
    await el.updateComplete;
    // wait-reason: time has to pass, but less than one tick
    await new Promise((resolve) => setTimeout(resolve, 900));
    el.startedAt = undefined;
    await el.updateComplete;
    el.status = 'complete';
    await el.updateComplete;
    expect(parseElapsedSeconds(elapsedText(el))).to.be.closeTo(expected, 0.4);
  });
}
