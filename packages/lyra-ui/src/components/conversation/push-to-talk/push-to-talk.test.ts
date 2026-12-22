import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, aTimeout, html, waitUntil } from '@open-wc/testing';
import '../../lr-push-to-talk.js';
import '../../lr-live-region.js';
import type { LyraPushToTalk } from '../../lr-push-to-talk.js';
import { MAX_TIMEOUT_MS } from '../../../internal/numbers.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import {
  FakeStream,
  FakeMediaRecorder,
  FakeAudioContext,
  stubSuccessfulCapture,
  stubDeferredCapture,
  stubControlledCaptures,
  trigger,
} from '../../../../test/push-to-talk-fixtures.js';

function stubDeniedCapture(): () => void {
  const original = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  navigator.mediaDevices.getUserMedia = (async () => {
    throw new DOMException("denied", "NotAllowedError");
  }) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  return () => {
    navigator.mediaDevices.getUserMedia = original;
    window.MediaRecorder = originalMediaRecorder;
  };
}

function stubErroringCapture(): () => void {
  const original = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  navigator.mediaDevices.getUserMedia = (async () => {
    throw new Error("device busy");
  }) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  return () => {
    navigator.mediaDevices.getUserMedia = original;
    window.MediaRecorder = originalMediaRecorder;
  };
}

function status(el: LyraPushToTalk): string {
  return (
    el.shadowRoot!.querySelector('[part="status"]')?.textContent?.trim() ?? ""
  );
}

async function mountServerRenderedPushToTalk(): Promise<LyraPushToTalk> {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement & {
    setHTMLUnsafe(value: string): void;
  };
  container.setHTMLUnsafe(
    '<lr-push-to-talk><template shadowrootmode="open"></template></lr-push-to-talk>'
  );
  return container.firstElementChild as LyraPushToTalk;
}

// -- Defaults ----------------------------------------------------------

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('fa-u-nu-arab', ['pushToTalkHold', 'pushToTalkUnsupported']);

it("defaults to mode=hold, state=idle, and every capture prop at its documented default", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk></lr-push-to-talk>`
  )) as LyraPushToTalk;
  expect(el.mode).to.equal("hold");
  expect(el.state).to.equal("idle");
  expect(el.getAttribute("data-state")).to.equal("idle");
  expect(el.timesliceMs).to.equal(0);
  expect(el.mimeType).to.equal("");
  expect(el.deviceId).to.equal("");
  expect(el.levelEvents).to.be.false;
  expect(el.maxDurationMs).to.equal(0);
  expect(el.withoutTimer).to.be.false;
  expect(el.disabled).to.be.false;
  expect(el.stream).to.be.null;
});

it("leaving without-timer unset keeps the timer on by default", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk></lr-push-to-talk>`
  )) as LyraPushToTalk;
  expect(el.withoutTimer).to.be.false;
  expect(el.hasAttribute("without-timer")).to.be.false;
});

it("formats the elapsed timer with the effective locale’s digits and zero-padding", async () => {
  const locale = "fa-u-nu-arab";
  const el = (await fixture(
    html`<lr-push-to-talk locale=${locale}></lr-push-to-talk>`
  )) as LyraPushToTalk;
  const runtime = el as unknown as { _state: "recording"; elapsedMs: number };
  runtime._state = "recording";
  runtime.elapsedMs = 65_000;
  el.requestUpdate();
  await el.updateComplete;

  const expected = `${new Intl.NumberFormat(locale, {
    useGrouping: false,
  }).format(1)}:${new Intl.NumberFormat(locale, {
    minimumIntegerDigits: 2,
    useGrouping: false,
  }).format(5)}`;
  expect(el.shadowRoot!.querySelector('[part="timer"]')?.textContent).to.equal(
    expected
  );
});

it('formats elapsed time with an hour field when the recording exceeds an hour', async () => {
  const el = (await fixture(html`<lr-push-to-talk></lr-push-to-talk>`)) as LyraPushToTalk;
  const runtime = el as unknown as { _state: 'recording'; elapsedMs: number };
  runtime._state = 'recording';
  runtime.elapsedMs = 3_661_000;
  el.requestUpdate();
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="timer"]')?.textContent).to.equal('1:01:01');
});

it("forwards focus/blur to the trigger and exposes state as a true getter-only property", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk></lr-push-to-talk>`
  )) as LyraPushToTalk;
  const button = trigger(el);
  const originalFocus = button.focus;
  const originalBlur = button.blur;
  let focusOptions: FocusOptions | undefined;
  let blurCalls = 0;
  button.focus = (options?: FocusOptions) => {
    focusOptions = options;
  };
  button.blur = () => {
    blurCalls++;
  };
  try {
    el.focus({ preventScroll: true });
    el.blur();
    expect(focusOptions?.preventScroll).to.be.true;
    expect(blurCalls).to.equal(1);
  } finally {
    button.focus = originalFocus;
    button.blur = originalBlur;
  }

  const descriptor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    "state"
  );
  expect(descriptor?.get).to.be.a("function");
  expect(descriptor?.set).to.equal(undefined);
  expect(Reflect.set(el, "state", "recording")).to.be.false;
  expect(el.state).to.equal("idle");
  expect(el.getAttribute("data-state")).to.equal("idle");
});

it("normalizes invalid mode values consistently for attributes and direct property writes", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk mode="invalid"></lr-push-to-talk>`
  )) as LyraPushToTalk;
  expect(el.mode).to.equal("hold");
  expect(el.getAttribute("mode")).to.equal("hold");

  (el as unknown as { mode: string }).mode = "also-invalid";
  await el.updateComplete;
  expect(el.mode).to.equal("hold");
  expect(el.getAttribute("mode")).to.equal("hold");
});

it("emits the recording-specific state event once for each actual lifecycle transition", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const states: string[] = [];
    el.addEventListener("lr-record-state-change", (event) => {
      states.push((event as CustomEvent<{ state: string }>).detail.state);
    });

    await el.start();
    el.stop();
    expect(states).to.deep.equal(["requesting", "recording", "idle"]);
  } finally {
    restore();
  }
});

it("renders the enabled trigger hover state and accepts a consumer ::part(trigger) override", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`
      <lr-push-to-talk style="--lr-color-brand-quiet: rgb(4, 5, 6)"></lr-push-to-talk>
    `);
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    expect(trigger.disabled).to.equal(false);
    expect(
      getComputedStyle(trigger).getPropertyValue("--lr-color-brand-quiet").trim()
    ).to.equal("rgb(4, 5, 6)");
    trigger.scrollIntoView({ block: "center" });
    const rect = trigger.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(trigger).backgroundColor === "rgb(4, 5, 6)",
        "the enabled trigger hover background never appeared",
      );
    } finally {
      await resetMouse();
    }

    const style = document.createElement("style");
    style.textContent = `lr-push-to-talk::part(trigger):hover { background: rgb(1, 2, 3); }`;
    document.head.append(style);
    try {
      await sendMouse({
        type: "move",
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(trigger).backgroundColor === "rgb(1, 2, 3)",
        "the consumer trigger hover override never reached the rendered trigger",
      );
    } finally {
      await resetMouse();
      style.remove();
    }
  } finally {
    restore();
  }
});

// -- Unsupported environment ---------------------------------------------

it("keeps the server unsupported branch for the first hydration update before enabling capture", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await mountServerRenderedPushToTalk();

    await el.updateComplete;
    expect(trigger(el).disabled).to.be.true;
    expect(status(el)).to.equal("Recording is not supported in this browser");

    // The deferred seed is intentionally queued from the first update's settled promise, so
    // re-reading updateComplete can still return that already-settled promise before Firefox has
    // exposed the corrective update. Wait for the rendered contract instead of a fixed tick count.
    await waitUntil(
      () => !trigger(el).disabled && status(el) === "",
      "capture should become available after the hydration update"
    );
    expect(trigger(el).disabled).to.be.false;
    expect(status(el)).to.equal("");
  } finally {
    restore();
  }
});

it("renders the trigger disabled and shows the unsupported status when MediaRecorder is unavailable", async () => {
  const original = window.MediaRecorder;
  // @ts-expect-error deliberately undefining a browser global for the test
  delete window.MediaRecorder;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    expect(trigger(el).disabled).to.be.true;
    expect(status(el)).to.equal("Recording is not supported in this browser");
    expect(await el.start()).to.be.false;
  } finally {
    window.MediaRecorder = original;
  }
});

// -- Escape cancels in both modes ------------------------------------------

it("Escape cancels an in-progress take, firing lr-record-cancel (never lr-record-stop)", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const btn = trigger(el);
    const startPromise = oneEvent(el, "lr-record-start");
    btn.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })
    );
    await startPromise;

    let stopped = false;
    el.addEventListener("lr-record-stop", () => (stopped = true));
    const cancelPromise = oneEvent(el, "lr-record-cancel");
    btn.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await cancelPromise;
    expect(stopped).to.be.false;
    expect(el.state).to.equal("idle");
  } finally {
    restore();
  }
});

it("the public cancel() method works identically to the Escape key", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await el.start();
    expect(el.state).to.equal("recording");
    const cancelPromise = oneEvent(el, "lr-record-cancel");
    el.cancel();
    await cancelPromise;
    expect(el.state).to.equal("idle");
  } finally {
    restore();
  }
});

// -- Permission / error paths -----------------------------------------------

it("resolves start() false and transitions to denied on NotAllowedError, emitting lr-record-error", async () => {
  const restore = stubDeniedCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const errorPromise = oneEvent(el, "lr-record-error");
    const started = await el.start();
    const errorEvent = await errorPromise;
    expect(started).to.be.false;
    expect(el.state).to.equal("denied");
    expect(el.getAttribute("data-state")).to.equal("denied");
    expect((errorEvent.detail.error as DOMException).name).to.equal(
      "NotAllowedError"
    );
    expect(status(el)).to.equal("Microphone access denied");
  } finally {
    restore();
  }
});

it("transitions to the generic error state for a non-permission failure", async () => {
  const restore = stubErroringCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await el.start();
    expect(el.state).to.equal("error");
    expect(status(el)).to.equal("Recording failed");
  } finally {
    restore();
  }
});

it("disabled suppresses start() entirely", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk disabled></lr-push-to-talk>`
    )) as LyraPushToTalk;
    expect(await el.start()).to.be.false;
    expect(el.state).to.equal("idle");
  } finally {
    restore();
  }
});

it("host click forwards to the configured recording control", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk mode="toggle"></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const started = oneEvent(el, "lr-record-start");
    el.click();
    await started;
    expect(el.state).to.equal("recording");

    const stopped = oneEvent(el, "lr-record-stop");
    el.click();
    await stopped;
    expect(el.state).to.equal("idle");
  } finally {
    restore();
  }
});

it("host click starts and stops directly in hold mode", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const started = oneEvent(el, "lr-record-start");
    el.click();
    await started;
    expect(el.state).to.equal("recording");

    const stopped = oneEvent(el, "lr-record-stop");
    el.click();
    await stopped;
    expect(el.state).to.equal("idle");
  } finally {
    restore();
  }
});

it("disabling an active recording cancels it and stops the granted track", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await el.start();
    const stream = el.stream as unknown as FakeStream;
    const cancelled = oneEvent(el, "lr-record-cancel");
    el.disabled = true;
    await el.updateComplete;
    await cancelled;
    expect(el.state).to.equal("idle");
    expect(stream.getTracks()[0]?.stopped).to.be.true;
  } finally {
    restore();
  }
});

it('disabling an actively held pointer take cancels it once instead of turning the release into a stop', async () => {
  const capture = stubControlledCaptures();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    let starts = 0;
    let stops = 0;
    let cancels = 0;
    let errors = 0;
    el.addEventListener('lr-record-start', () => starts++);
    el.addEventListener('lr-record-stop', () => stops++);
    el.addEventListener('lr-record-cancel', () => cancels++);
    el.addEventListener('lr-record-error', () => errors++);

    const started = oneEvent(el, 'lr-record-start');
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 171 }));
    await el.updateComplete;
    capture.resolve(0);
    await started;

    el.disabled = true;
    await el.updateComplete;
    expect(el.state).to.equal('idle');
    expect(starts).to.equal(1);
    expect(stops).to.equal(0);
    expect(cancels).to.equal(1);
    expect(errors).to.equal(0);
    expect(capture.streamAt(0).getTracks()[0]?.stopCalls).to.equal(1);
  } finally {
    capture.restore();
  }
});

it("rechecks disabled after pending permission resolves and stops the newly granted track", async () => {
  const deferred = stubDeferredCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const started = el.start();
    await el.updateComplete;
    expect(el.state).to.equal("requesting");
    el.disabled = true;
    await el.updateComplete;
    const cancelled = oneEvent(el, "lr-record-cancel");
    deferred.resolve();
    expect(await started).to.be.false;
    await cancelled;
    expect(el.state).to.equal("idle");
    expect(deferred.stream.getTracks()[0]?.stopped).to.be.true;
  } finally {
    deferred.restore();
  }
});

it('treats a disabled pending permission rejection as one cancellation, never an error', async () => {
  const capture = stubControlledCaptures();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    let starts = 0;
    let cancels = 0;
    let errors = 0;
    el.addEventListener('lr-record-start', () => starts++);
    el.addEventListener('lr-record-cancel', () => cancels++);
    el.addEventListener('lr-record-error', () => errors++);

    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 181 }));
    await el.updateComplete;
    el.disabled = true;
    await el.updateComplete;
    capture.reject(0, new Error('permission rejected after disablement'));
    // wait-reason: asserts a late rejection after disablement causes no further event
    await aTimeout(20);

    expect(el.state).to.equal('idle');
    expect(starts).to.equal(0);
    expect(cancels).to.equal(1);
    expect(errors).to.equal(0);
  } finally {
    capture.restore();
  }
});

it('stops a detached pending stream without delivering a stale terminal event', async () => {
  const capture = stubControlledCaptures();
  let el: LyraPushToTalk | undefined;
  try {
    el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    let starts = 0;
    let stops = 0;
    let cancels = 0;
    let errors = 0;
    el.addEventListener('lr-record-start', () => starts++);
    el.addEventListener('lr-record-stop', () => stops++);
    el.addEventListener('lr-record-cancel', () => cancels++);
    el.addEventListener('lr-record-error', () => errors++);

    trigger(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 191 }));
    await el.updateComplete;
    el.remove();
    capture.resolve(0);
    // wait-reason: asserts a late resolution after removal causes no further event
    await aTimeout(20);

    expect(el.state).to.equal('idle');
    expect(starts).to.equal(0);
    expect(stops).to.equal(0);
    expect(cancels).to.equal(0);
    expect(errors).to.equal(0);
    expect(capture.streamAt(0).getTracks()[0]?.stopCalls).to.equal(1);
  } finally {
    el?.remove();
    capture.restore();
  }
});

it("stops the granted stream when MediaRecorder construction fails", async () => {
  const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  const stream = new FakeStream();
  navigator.mediaDevices.getUserMedia = (async () =>
    stream as unknown as MediaStream) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = class {
    static isTypeSupported(): boolean {
      return true;
    }
    constructor() {
      throw new Error("recorder construction failed");
    }
  } as unknown as typeof MediaRecorder;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    expect(await el.start()).to.be.false;
    expect(el.state).to.equal("error");
    expect(stream.getTracks()[0]?.stopped).to.be.true;
    expect(el.stream === null).to.equal(true);
  } finally {
    navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    window.MediaRecorder = originalMediaRecorder;
  }
});

it("stops the granted stream and reports an error when MediaRecorder.start fails", async () => {
  const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  const stream = new FakeStream();
  let errors = 0;
  let starts = 0;
  let stops = 0;
  let receivedError: Error | undefined;
  const startError = new Error("recorder start failed");
  navigator.mediaDevices.getUserMedia = (async () =>
    stream as unknown as MediaStream) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = class extends FakeMediaRecorder {
    override start(): void {
      throw startError;
    }
  } as unknown as typeof MediaRecorder;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    el.addEventListener("lr-record-error", (event) => {
      errors++;
      receivedError = (event as CustomEvent<{ error: Error }>).detail.error;
    });
    el.addEventListener("lr-record-start", () => starts++);
    el.addEventListener("lr-record-stop", () => stops++);

    expect(await el.start()).to.equal(false);
    expect(el.state).to.equal("error");
    expect(el.stream).to.be.null;
    expect(stream.getTracks()[0]?.stopped).to.be.true;
    expect(errors).to.equal(1);
    expect(receivedError).to.equal(startError);
    expect(starts).to.equal(0);
    expect(stops).to.equal(0);
  } finally {
    navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    window.MediaRecorder = originalMediaRecorder;
  }
});

it("handles an asynchronous MediaRecorder failure exactly once and ignores late terminal callbacks", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    let errors = 0;
    let stops = 0;
    let cancels = 0;
    el.addEventListener("lr-record-error", () => errors++);
    el.addEventListener("lr-record-stop", () => stops++);
    el.addEventListener("lr-record-cancel", () => cancels++);
    await el.start();

    const stream = el.stream as unknown as FakeStream;
    const recorder = (el as unknown as { recorder: FakeMediaRecorder })
      .recorder;
    const lateStop = recorder.onstop!;
    const lateData = recorder.ondataavailable!;
    const recorderError = new DOMException("encoder failed", "EncodingError");
    recorder.onerror?.(
      Object.assign(new Event("error"), { error: recorderError })
    );
    recorder.onerror?.(
      Object.assign(new Event("error"), { error: recorderError })
    );
    lateData({ data: new Blob(["late"]) });
    lateStop();
    await el.updateComplete;

    expect(errors).to.equal(1);
    expect(stops).to.equal(0);
    expect(cancels).to.equal(0);
    expect(el.state).to.equal("error");
    expect(el.stream).to.be.null;
    expect(stream.getTracks()[0]?.stopped).to.be.true;
  } finally {
    restore();
  }
});

it("keeps deviceId as the sole microphone-device authority", async () => {
  const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  let requested: MediaStreamConstraints | undefined;
  navigator.mediaDevices.getUserMedia = (async (constraints) => {
    requested = constraints;
    return new FakeStream() as unknown as MediaStream;
  }) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk device-id="canonical"></lr-push-to-talk>`
    )) as LyraPushToTalk;
    (
      el as unknown as { audioConstraints: MediaTrackConstraints }
    ).audioConstraints = {
      echoCancellation: true,
      deviceId: { exact: "nested-must-not-win" },
    };
    await el.start();

    expect(requested?.audio).to.deep.equal({
      echoCancellation: true,
      deviceId: { exact: "canonical" },
    });
    el.cancel();
  } finally {
    navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    window.MediaRecorder = originalMediaRecorder;
  }
});

it('uses an explicit recording MIME type without probing alternatives and preserves it in the completed blob', async () => {
  const restore = stubSuccessfulCapture();
  const recorders: FakeMediaRecorder[] = [];
  let probes = 0;
  window.MediaRecorder = class extends FakeMediaRecorder {
    static override isTypeSupported(): boolean { probes++; return false; }
    constructor(stream: FakeStream, options?: { mimeType?: string }) {
      super(stream, options); recorders.push(this);
    }
  } as unknown as typeof MediaRecorder;
  let el: LyraPushToTalk | undefined;
  try {
    el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk mime-type="audio/ogg;codecs=opus"></lr-push-to-talk>`);
    expect(await el.start()).to.equal(true);
    expect(probes).to.equal(0);
    expect(recorders.length).to.equal(1);
    expect(recorders[0]!.mimeType).to.equal('audio/ogg;codecs=opus');
    const stopped = oneEvent(el, 'lr-record-stop');
    el.stop();
    const blob = (await stopped).detail.blob as Blob;
    expect(blob.type).to.equal('audio/ogg;codecs=opus');
    expect(await blob.text()).to.equal('x');
    expect(recorders[0]!.stream.getTracks()[0]!.stopCalls).to.equal(1);
    expect(el.state).to.equal('idle');
    expect(el.stream === null).to.equal(true);
  } finally { el?.remove(); restore(); }
});

it('ignores empty recorder chunks while preserving nonempty chunk order and the final recording', async () => {
  const restore = stubSuccessfulCapture();
  let recorder: FakeMediaRecorder | undefined;
  window.MediaRecorder = class extends FakeMediaRecorder {
    constructor(stream: FakeStream, options?: { mimeType?: string }) { super(stream, options); recorder = this; }
  } as unknown as typeof MediaRecorder;
  let el: LyraPushToTalk | undefined;
  try {
    el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk timeslice-ms="250"></lr-push-to-talk>`);
    const chunks: Blob[] = [];
    el.addEventListener('lr-record-chunk', event => { chunks.push(event.detail.blob); });
    expect(await el.start()).to.equal(true);
    recorder!.ondataavailable!({ data: new Blob([]) });
    expect(chunks.length).to.equal(0);
    for (const text of ['first', '', 'second', '']) recorder!.ondataavailable!({ data: new Blob([text]) });
    expect(chunks.length).to.equal(2);
    const stopped = oneEvent(el, 'lr-record-stop');
    el.stop();
    const blob = (await stopped).detail.blob as Blob;
    expect(await Promise.all(chunks.map(chunk => chunk.text()))).to.deep.equal(['first', 'second', 'x']);
    expect(await blob.text()).to.equal('firstsecondx');
    expect(el.state).to.equal('idle');
    expect(recorder!.stream.getTracks()[0]!.stopCalls).to.equal(1);
  } finally { el?.remove(); restore(); }
});

it('localizes an unannotated recorder error and allows a new take without accepting stale callbacks', async () => {
  const restore = stubSuccessfulCapture();
  const recorders: FakeMediaRecorder[] = [];
  window.MediaRecorder = class extends FakeMediaRecorder {
    constructor(stream: FakeStream, options?: { mimeType?: string }) { super(stream, options); recorders.push(this); }
  } as unknown as typeof MediaRecorder;
  let el: LyraPushToTalk | undefined;
  try {
    el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk .strings=${{ pushToTalkError: 'Capture could not continue.' }}></lr-push-to-talk>`);
    const errors: Error[] = [];
    let stops = 0, cancellations = 0;
    el.addEventListener('lr-record-error', event => { errors.push(event.detail.error); });
    el.addEventListener('lr-record-stop', () => { stops++; });
    el.addEventListener('lr-record-cancel', () => { cancellations++; });
    expect(await el.start()).to.equal(true);
    const obsolete = recorders[0]!;
    const lateError = obsolete.onerror!, lateData = obsolete.ondataavailable!, lateStop = obsolete.onstop!;
    lateError(new Event('error'));
    await el.updateComplete;
    expect(el.state).to.equal('error');
    expect(el.stream === null).to.equal(true);
    expect(errors.map(error => error.message)).to.deep.equal(['MediaRecorder failed']);
    expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal('Capture could not continue.');
    expect(el.shadowRoot!.textContent).not.to.include('MediaRecorder failed');
    expect(obsolete.stream.getTracks()[0]!.stopCalls).to.equal(1);
    expect(stops).to.equal(0);
    expect(cancellations).to.equal(0);
    expect(await el.start()).to.equal(true);
    lateError(new Event('error')); lateData({ data: new Blob(['obsolete']) }); lateStop();
    expect(el.state).to.equal('recording');
    expect(errors.length).to.equal(1);
    expect(recorders[1]!.stream.getTracks()[0]!.stopCalls).to.equal(0);
    const stopped = oneEvent(el, 'lr-record-stop');
    el.stop();
    expect(await ((await stopped).detail.blob as Blob).text()).to.equal('x');
    expect(stops).to.equal(1);
    expect(cancellations).to.equal(0);
    expect(recorders[1]!.stream.getTracks()[0]!.stopCalls).to.equal(1);
  } finally { el?.remove(); restore(); }
});

for (const fallback of ['legacy', 'absent'] as const) {
  it(`keeps recording functional with a ${fallback} optional audio-analysis constructor`, async () => {
    const restore = stubSuccessfulCapture();
    const legacy = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext');
    let contexts = 0, closed = 0;
    class LegacyAudioContext extends FakeAudioContext {
      constructor() { super(); contexts++; }
      override close(): Promise<void> { closed++; return Promise.resolve(); }
    }
    Reflect.set(window, 'AudioContext', undefined);
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, writable: true,
      value: fallback === 'legacy' ? LegacyAudioContext : undefined });
    let el: LyraPushToTalk | undefined;
    try {
      el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk level-events></lr-push-to-talk>`);
      let errors = 0;
      const levels: number[] = [];
      el.addEventListener('lr-record-error', () => { errors++; });
      el.addEventListener('lr-level', event => { levels.push(event.detail.level); });
      expect(await el.start()).to.equal(true);
      expect(el.state).to.equal('recording');
      expect(contexts).to.equal(fallback === 'legacy' ? 1 : 0);
      if (fallback === 'legacy') {
        expect(levels.length).to.be.greaterThan(0);
        expect(levels[0]).to.be.within(0, 1);
      } else expect(levels.length).to.equal(0);
      const stream = el.stream as unknown as FakeStream;
      const stopped = oneEvent(el, 'lr-record-stop');
      el.stop();
      expect(await ((await stopped).detail.blob as Blob).text()).to.equal('x');
      expect(stream.getTracks()[0]!.stopCalls).to.equal(1);
      expect(el.state).to.equal('idle');
      expect(closed).to.equal(contexts);
      expect(errors).to.equal(0);
    } finally {
      el?.remove();
      if (legacy) Object.defineProperty(window, 'webkitAudioContext', legacy);
      else Reflect.deleteProperty(window, 'webkitAudioContext');
      restore();
    }
  });
}

// -- Chunked streaming -------------------------------------------------------

it("snapshots chunk emission from the sanitized timeslice at the start of each take", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk timeslice-ms="250"></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const chunks: Blob[] = [];
    el.addEventListener("lr-record-chunk", (e) =>
      chunks.push((e as CustomEvent<{ blob: Blob }>).detail.blob)
    );
    await el.start();
    const recorder = (el as unknown as { recorder: FakeMediaRecorder })
      .recorder;
    el.timesliceMs = 0;
    recorder.ondataavailable!({ data: new Blob(["a"]) });
    recorder.ondataavailable!({ data: new Blob(["b"]) });
    expect(chunks.length).to.equal(2);

    const noSlice = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    let fired = false;
    noSlice.addEventListener("lr-record-chunk", () => (fired = true));
    await noSlice.start();
    noSlice.timesliceMs = 250;
    (noSlice as unknown as { recorder: FakeMediaRecorder }).recorder
      .ondataavailable!({ data: new Blob(["c"]) });
    expect(fired).to.be.false;
    el.cancel();
    noSlice.cancel();
  } finally {
    restore();
  }
});

// -- Level meter -------------------------------------------------------------

it("emits lr-level while recording when level-events is set", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk level-events></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const levelPromise = oneEvent(el, "lr-level");
    await el.start();
    const levelEvent = await levelPromise;
    expect(levelEvent.detail.level).to.be.within(0, 1);
    expect(levelEvent.detail.level).to.be.greaterThan(0); // FakeAnalyserNode emits a loud signal
  } finally {
    restore();
  }
});

it("emits no lr-level when level-events is unset (the default)", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    let fired = false;
    el.addEventListener("lr-level", () => (fired = true));
    await el.start();
    // wait-reason: asserts no lr-level event fires without an analyser
    await aTimeout(50);
    expect(fired).to.be.false;
  } finally {
    restore();
  }
});

it("continues recording when the optional level meter cannot create an AudioContext", async () => {
  const restore = stubSuccessfulCapture();
  window.AudioContext = class {
    constructor() {
      throw new Error("audio analysis is unavailable");
    }
  } as unknown as typeof AudioContext;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk level-events></lr-push-to-talk>`
    )) as LyraPushToTalk;
    let starts = 0;
    let errors = 0;
    el.addEventListener("lr-record-start", () => starts++);
    el.addEventListener("lr-record-error", () => errors++);

    expect(await el.start()).to.equal(true);
    expect(el.state).to.equal("recording");
    expect(el.stream).to.not.be.null;
    expect(starts).to.equal(1);
    expect(errors).to.equal(0);
    const stream = el.stream as unknown as FakeStream;
    const stopped = oneEvent(el, "lr-record-stop");
    el.stop();
    await stopped;
    expect(el.state).to.equal("idle");
    expect(stream.getTracks()[0]?.stopped).to.be.true;
  } finally {
    restore();
  }
});

it("keeps capture active and closes a partially initialized level meter when its source fails", async () => {
  const restore = stubSuccessfulCapture();
  let contextsClosed = 0;
  window.AudioContext = class extends FakeAudioContext {
    override createMediaStreamSource(): never {
      throw new Error("audio source is unavailable");
    }
    override close(): Promise<void> {
      contextsClosed++;
      return Promise.resolve();
    }
  } as unknown as typeof AudioContext;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk level-events></lr-push-to-talk>`
    )) as LyraPushToTalk;
    let errors = 0;
    el.addEventListener("lr-record-error", () => errors++);

    expect(await el.start()).to.equal(true);
    expect(el.state).to.equal("recording");
    expect(el.stream).to.not.be.null;
    expect(contextsClosed).to.equal(1);
    expect(errors).to.equal(0);

    const stream = el.stream as unknown as FakeStream;
    const stopped = oneEvent(el, "lr-record-stop");
    el.stop();
    await stopped;
    expect(el.state).to.equal("idle");
    expect(stream.getTracks()[0]?.stopped).to.be.true;
  } finally {
    restore();
  }
});

it("keeps an active capture usable when enabling the level meter fails during update", async () => {
  const restore = stubSuccessfulCapture();
  window.AudioContext = class {
    constructor() {
      throw new Error("audio analysis is unavailable");
    }
  } as unknown as typeof AudioContext;
  let el: LyraPushToTalk | undefined;
  try {
    el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    let errors = 0;
    el.addEventListener("lr-record-error", () => errors++);
    expect(await el.start()).to.equal(true);
    await el.updateComplete;
    const stream = el.stream as unknown as FakeStream;

    el.levelEvents = true;
    let updateError: unknown;
    try {
      await el.updateComplete;
    } catch (error) {
      updateError = error;
    }

    expect(updateError).to.equal(undefined);
    expect(el.state).to.equal("recording");
    expect(el.stream).to.not.be.null;
    expect(stream.getTracks()[0]?.stopped).to.be.false;
    expect(errors).to.equal(0);
    const stopped = oneEvent(el, "lr-record-stop");
    el.stop();
    await stopped;
    expect(el.state).to.equal("idle");
    expect(stream.getTracks()[0]?.stopped).to.be.true;
  } finally {
    el?.cancel();
    restore();
  }
});

it("starts and stops the elapsed timer when without-timer changes during recording", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk without-timer></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const runtime = el as unknown as {
      tickTimer: { pending: boolean };
    };
    await el.start();
    expect(runtime.tickTimer.pending).to.equal(false);

    el.withoutTimer = false;
    await el.updateComplete;
    expect(runtime.tickTimer.pending).to.equal(true);

    el.withoutTimer = true;
    await el.updateComplete;
    expect(runtime.tickTimer.pending).to.equal(false);
    el.cancel();
  } finally {
    restore();
  }
});

it("starts and stops level sampling when level-events changes during recording", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const runtime = el as unknown as {
      audioCtx?: AudioContext;
      levelFrame: { pending: boolean };
    };
    await el.start();
    expect(runtime.audioCtx === undefined).to.equal(true);

    el.levelEvents = true;
    await el.updateComplete;
    expect(runtime.audioCtx !== undefined).to.equal(true);
    expect(runtime.levelFrame.pending).to.equal(true);

    el.levelEvents = false;
    await el.updateComplete;
    expect(runtime.audioCtx === undefined).to.equal(true);
    expect(runtime.levelFrame.pending).to.equal(false);
    el.cancel();
  } finally {
    restore();
  }
});

it("starts, reschedules, and disables the recording-start deadline when max-duration-ms changes", async () => {
  const restore = stubSuccessfulCapture();
  const originalSetTimeout = window.setTimeout;
  const originalClearTimeout = window.clearTimeout;
  const scheduledDelays: number[] = [];
  const clearedHandles: number[] = [];
  let nextHandle = 500;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk without-timer></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const runtime = el as unknown as {
      maxDurationTimer: { pending: boolean; handle?: number };
    };
    await el.start();
    expect(runtime.maxDurationTimer.pending).to.equal(false);
    window.setTimeout = ((_handler: TimerHandler, delay?: number) => {
      scheduledDelays.push(delay ?? 0);
      return nextHandle++;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((handle?: number) => {
      if (handle !== undefined) clearedHandles.push(handle);
    }) as typeof window.clearTimeout;

    el.maxDurationMs = 10_000;
    await el.updateComplete;
    const firstHandle = runtime.maxDurationTimer?.handle;
    expect(firstHandle).to.equal(500);
    expect(scheduledDelays[0]).to.be.greaterThan(0);
    expect(scheduledDelays[0]).to.be.at.most(10_000);

    el.maxDurationMs = 20_000;
    await el.updateComplete;
    expect(clearedHandles).to.include(firstHandle);
    expect(runtime.maxDurationTimer.handle).to.equal(501);
    expect(scheduledDelays[1]).to.be.greaterThan(scheduledDelays[0] ?? 0);

    el.maxDurationMs = 0;
    await el.updateComplete;
    expect(runtime.maxDurationTimer.pending).to.equal(false);
    expect(clearedHandles).to.include(501);
    el.cancel();
  } finally {
    window.setTimeout = originalSetTimeout;
    window.clearTimeout = originalClearTimeout;
    restore();
  }
});

// -- max-duration-ms auto-stop -----------------------------------------------

it("auto-stops at max-duration-ms", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk max-duration-ms="40"></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const stopPromise = oneEvent(el, "lr-record-stop");
    await el.start();
    await stopPromise;
    expect(el.state).to.equal("idle");
  } finally {
    restore();
  }
});

// -- Numeric safety (finiteDuration clamping) --------------------------------

it("clamps a NaN/oversized timeslice-ms before it reaches MediaRecorder.start() instead of an unsanitized value reaching that native API (regression)", async () => {
  const restore = stubSuccessfulCapture();
  const originalStart = FakeMediaRecorder.prototype.start;
  const startArgs: (number | undefined)[] = [];
  FakeMediaRecorder.prototype.start = function (
    this: FakeMediaRecorder,
    timeslice?: number
  ) {
    startArgs.push(timeslice);
    return originalStart.call(this, timeslice);
  };
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    el.timesliceMs = Number.MAX_SAFE_INTEGER;
    await el.start();
    expect(startArgs).to.have.lengthOf(1);
    expect(Number.isFinite(startArgs[0])).to.be.true;
    expect(startArgs[0]).to.be.at.most(MAX_TIMEOUT_MS);
  } finally {
    FakeMediaRecorder.prototype.start = originalStart;
    restore();
  }
});

it("clamps an oversized max-duration-ms to the browser timer ceiling instead of overflowing setTimeout's 32-bit delay (regression)", async () => {
  const restore = stubSuccessfulCapture();
  const originalSetTimeout = window.setTimeout;
  const delays: number[] = [];
  window.setTimeout = ((
    handler: TimerHandler,
    delay?: number,
    ...args: unknown[]
  ) => {
    delays.push(delay ?? 0);
    return originalSetTimeout(handler, delay, ...args);
  }) as typeof window.setTimeout;
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    el.maxDurationMs = Number.MAX_SAFE_INTEGER;
    await el.start();
    expect(delays.length).to.be.greaterThan(0);
    expect(Math.max(...delays)).to.be.at.most(MAX_TIMEOUT_MS);
    el.cancel();
  } finally {
    window.setTimeout = originalSetTimeout;
    restore();
  }
});

it("never schedules a max-duration-ms auto-stop for a NaN value", async () => {
  const restore = stubSuccessfulCapture();
  const originalSetTimeout = window.setTimeout;
  const delays: number[] = [];
  window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
    delays.push(delay ?? 0);
    return originalSetTimeout(handler, delay, ...args);
  }) as typeof window.setTimeout;
  try {
    const nan = (await fixture(
      html`<lr-push-to-talk max-duration-ms="not a number"></lr-push-to-talk>`
    )) as LyraPushToTalk;
    expect(Number.isNaN(nan.maxDurationMs)).to.equal(true);
    await nan.start();
    // wait-reason: asserts a NaN max duration never auto-stops
    await aTimeout(30);
    expect(nan.state).to.equal("recording"); // never auto-stopped
    expect(delays.includes(MAX_TIMEOUT_MS), "no clamped auto-stop deadline was armed").to.equal(false);
    nan.cancel();
  } finally {
    window.setTimeout = originalSetTimeout;
    restore();
  }
});

it("never schedules a max-duration-ms auto-stop for a negative value", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const negative = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    negative.maxDurationMs = -100;
    await negative.start();
    // wait-reason: asserts a negative max duration never auto-stops
    await aTimeout(30);
    expect(negative.state).to.equal("recording");
    negative.cancel();
  } finally {
    restore();
  }
});

// -- Announcements -----------------------------------------------------------

function liveRegionText(el: LyraPushToTalk): string {
  const region = el.shadowRoot!.querySelector("lr-live-region")!;
  return region.shadowRoot!.querySelector('[part="region"]')!.textContent ?? "";
}

it("announces start/stop/cancel via the internal live region", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await el.start();
    await waitUntil(() => liveRegionText(el) === "Recording started", "the start announcement never appeared");
    expect(liveRegionText(el)).to.equal("Recording started");
    await el.stop();
    await waitUntil(() => liveRegionText(el) === "Recording stopped", "the stop announcement never appeared");
    expect(liveRegionText(el)).to.equal("Recording stopped");
  } finally {
    restore();
  }
});

it("announces permission and generic recording failures via the internal live region", async () => {
  const deniedRestore = stubDeniedCapture();
  try {
    const denied = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await denied.start();
    await waitUntil(() => liveRegionText(denied) === "Microphone access denied", "the denial announcement never appeared");
    expect(liveRegionText(denied)).to.equal("Microphone access denied");
  } finally {
    deniedRestore();
  }

  const errorRestore = stubErroringCapture();
  try {
    const failed = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await failed.start();
    await waitUntil(() => liveRegionText(failed) === "Recording failed", "the failure announcement never appeared");
    expect(liveRegionText(failed)).to.equal("Recording failed");
  } finally {
    errorRestore();
  }
});

// -- Slots --------------------------------------------------------------

it("uses only the purpose-specific microphone-icon slot and falls back live", async () => {
  const el = (await fixture(html`
    <lr-push-to-talk>
      <span id="legacy-icon" slot="icon">legacy</span>
      <span id="microphone-icon" slot="microphone-icon">microphone</span>
    </lr-push-to-talk>
  `)) as LyraPushToTalk;
  const microphoneSlot = el.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="microphone-icon"]'
  )!;
  const canonical = el.querySelector<HTMLElement>("#microphone-icon")!;
  const legacy = el.querySelector<HTMLElement>("#legacy-icon")!;

  expect(
    microphoneSlot.assignedElements().map((item) => item.id)
  ).to.deep.equal(["microphone-icon"]);
  expect(el.shadowRoot!.querySelector('slot[name="icon"]') === null).to.be.true;
  expect(canonical.getClientRects().length).to.be.greaterThan(0);
  expect(legacy.getClientRects().length).to.equal(0);

  const changed = oneEvent(microphoneSlot, "slotchange");
  canonical.remove();
  await changed;
  await el.updateComplete;
  expect(legacy.getClientRects().length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="icon"] svg').length).to.equal(
    1
  );
});

it("keeps an undersized public size override above the shared icon-button hit floor", async () => {
  const el = (await fixture(html`
    <lr-push-to-talk
      style="--lr-push-to-talk-size:8px;--lr-theme-icon-button-size:44px"
    ></lr-push-to-talk>
  `)) as LyraPushToTalk;
  const rect = trigger(el).getBoundingClientRect();
  expect(rect.width).to.be.at.least(44);
  expect(rect.height).to.be.at.least(44);
});

it('inherits a 20px host font onto the live native trigger and its default 1em glyph', async () => {
  const el = await fixture<LyraPushToTalk>(html`
    <lr-push-to-talk style="font-size: 20px"></lr-push-to-talk>
  `);
  const button = trigger(el);
  const glyph = button.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(el).fontSize).to.equal('20px');
  expect(getComputedStyle(button).fontSize).to.equal('20px');
  expect(glyph.getAttribute('width')).to.equal('1em');
  expect(glyph.getAttribute('height')).to.equal('1em');
  expect(getComputedStyle(glyph).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it("makes interactive icon-slot content decorative and unfocusable inside the trigger", async () => {
  const el = (await fixture(html`
    <lr-push-to-talk
      ><button id="nested-icon" slot="microphone-icon">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3a2 2 0 0 1 4 0v5a2 2 0 0 1-4 0zM3 8a5 5 0 0 0 10 0M8 13v3" /></svg>
      </button></lr-push-to-talk
    >
  `)) as LyraPushToTalk;
  const nested = el.querySelector<HTMLElement>("#nested-icon")!;
  nested.focus();

  expect(el.ownerDocument.activeElement?.id).to.not.equal("nested-icon");
  expect(el.shadowRoot!.querySelector('[part="icon"]')?.hasAttribute("inert"))
    .to.be.true;
  await expect(el).to.be.accessible();
});

// -- Accessibility -------------------------------------------------------

it("is accessible in hold mode", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk></lr-push-to-talk>`
  )) as LyraPushToTalk;
  await expect(el).to.be.accessible();
});

it("is accessible in toggle mode while recording", async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = (await fixture(
      html`<lr-push-to-talk mode="toggle"></lr-push-to-talk>`
    )) as LyraPushToTalk;
    await el.start();
    await expect(el).to.be.accessible();
  } finally {
    restore();
  }
});

// -- Localization ------------------------------------------------------------

it("localizes trigger labels and status text via this.localize()", async () => {
  const el = (await fixture(html`
    <lr-push-to-talk
      .strings=${{
        pushToTalkHold: "Maintenir pour parler",
        pushToTalkDenied: "Accès micro refusé",
      }}
    ></lr-push-to-talk>
  `)) as LyraPushToTalk;
  expect(trigger(el).getAttribute("aria-label")).to.equal(
    "Maintenir pour parler"
  );
});

// -- ARIA-name forwarding ------------------------------------------------------

it("a host-level aria-label overrides the computed trigger label", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk aria-label="Talk to the assistant"></lr-push-to-talk>`
  )) as LyraPushToTalk;
  expect(trigger(el).getAttribute("aria-label")).to.equal(
    "Talk to the assistant"
  );
});

it("preserves an explicitly empty host aria-label by attribute presence", async () => {
  const el = (await fixture(
    html`<lr-push-to-talk aria-label=""></lr-push-to-talk>`
  )) as LyraPushToTalk;
  expect(trigger(el).getAttribute("aria-label")).to.equal("");
});

it('retires a held permission request when the interaction mode changes', async () => {
  const capture = stubDeferredCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    let starts = 0;
    el.addEventListener('lr-record-start', () => { starts += 1; });
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 812 }));
    await el.updateComplete;
    expect(el.state).to.equal('requesting');
    el.mode = 'toggle';
    await el.updateComplete;
    expect(el.state).to.equal('idle');
    const cancelled = oneEvent(el, 'lr-record-cancel');
    capture.resolve();
    await cancelled;
    expect(starts).to.equal(0);
    expect(capture.stream.getTracks()[0]!.stopped).to.equal(true);
  } finally { capture.restore(); }
});

it('uses the recorder default format when none of the preferred MIME types are supported', async () => {
  const restore = stubSuccessfulCapture();
  const originalSupport = FakeMediaRecorder.isTypeSupported;
  FakeMediaRecorder.isTypeSupported = () => false;
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    expect(await el.start()).to.equal(true);
    const stopped = oneEvent(el, 'lr-record-stop');
    el.stop();
    expect((await stopped).detail.blob.type).to.equal('audio/webm');
    expect(el.state).to.equal('idle');
  } finally {
    FakeMediaRecorder.isTypeSupported = originalSupport;
    restore();
  }
});

it("leaves an idle Escape to an enclosing dialog", async () => {
  const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true });
  trigger(el).dispatchEvent(escape);
  expect(escape.defaultPrevented).to.be.false;
});

it("resumes a level-meter AudioContext created suspended", async () => {
  const restore = stubSuccessfulCapture();
  class SuspendedAudioContext extends FakeAudioContext {
    override state = "suspended";
  }
  (window as unknown as { AudioContext: unknown }).AudioContext = SuspendedAudioContext;
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk level-events></lr-push-to-talk>`);
    expect(await el.start()).to.be.true;
    const audioCtx = (el as unknown as { audioCtx?: { state: string } }).audioCtx;
    expect(audioCtx?.state).to.equal("running");
    el.cancel();
  } finally {
    restore();
  }
});

it("projects a host aria-describedby onto the trigger", async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <p id="ptt-help">Hold Space to talk</p>
    <lr-push-to-talk aria-describedby="ptt-help"></lr-push-to-talk>
  </div>`);
  const el = wrapper.querySelector<LyraPushToTalk>("lr-push-to-talk")!;
  await el.updateComplete;
  const described = (trigger(el) as HTMLElement & { ariaDescribedByElements: Element[] | null }).ariaDescribedByElements;
  expect(described?.map((node) => node.id)).to.deep.equal(["ptt-help"]);
});

it('yields modified shortcuts and rejects secondary pointer buttons in hold mode', async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
      const key = new KeyboardEvent('keydown', { key: ' ', cancelable: true, ...modifier });
      button.dispatchEvent(key);
      expect(key.defaultPrevented).to.equal(false);
      expect(el.state).to.equal('idle');
    }
    for (const mouseButton of [1, 2]) {
      const event = new PointerEvent('pointerdown', { button: mouseButton, pointerId: 7, cancelable: true });
      button.dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
      expect(el.state).to.equal('idle');
    }
  } finally { restore(); }
});

it('ends an uncaptured hold when the owning pointer releases outside the trigger', async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const started = oneEvent(el, 'lr-record-start');
    trigger(el).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 33 }));
    await started;
    document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 34 }));
    expect(el.state).to.equal('recording');
    document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 33 }));
    await waitUntil(() => el.state === 'idle');
  } finally { restore(); }
});

it('accepts click-only hold activation and centers the recording glyph', async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    button.click();
    await waitUntil(() => el.state === 'recording');
    await el.updateComplete;
    const pulse = el.shadowRoot!.querySelector('[part="pulse"]')!;
    const glyph = pulse.querySelector('svg')!;
    const center = (rect: DOMRect) => [rect.x + rect.width / 2, rect.y + rect.height / 2];
    const [x, y] = center(pulse.getBoundingClientRect());
    const [gx, gy] = center(glyph.getBoundingClientRect());
    expect(gx!).to.be.closeTo(x!, 1);
    expect(gy!).to.be.closeTo(y!, 1);
    button.click();
    await waitUntil(() => el.state === 'idle');
  } finally { restore(); }
});

it('centers a slotted recording icon within the pulse', async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk>
      <span slot="recording-icon" style="width: 9px; height: 7px"></span></lr-push-to-talk>`);
    await el.start();
    await el.updateComplete;
    const pulse = el.shadowRoot!.querySelector('[part="pulse"]')!.getBoundingClientRect();
    const icon = el.querySelector('[slot="recording-icon"]')!.getBoundingClientRect();
    expect(icon.x + icon.width / 2).to.be.closeTo(pulse.x + pulse.width / 2, 1);
    expect(icon.y + icon.height / 2).to.be.closeTo(pulse.y + pulse.height / 2, 1);
    el.stop();
  } finally { restore(); }
});

it('releases a captured hold on loss of capture and ignores the following pointer click', async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    let captured = false;
    button.setPointerCapture = () => { captured = true; };
    button.hasPointerCapture = () => captured;
    button.releasePointerCapture = () => { captured = false; };
    const started = oneEvent(el, 'lr-record-start');
    button.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 82 }));
    await started;
    button.click();
    expect(el.state).to.equal('recording');
    const stopped = oneEvent(el, 'lr-record-stop');
    button.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 82 }));
    await stopped;
    expect(captured).to.equal(false);
    button.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    button.dispatchEvent(new MouseEvent('click', { ctrlKey: true }));
    expect(el.state).to.equal('idle');
  } finally { restore(); }
});

it('supports click-only recording from the realtime session capture control', async () => {
  await import('../../lr-realtime-session.js');
  const restore = stubSuccessfulCapture();
  try {
    const session = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`<lr-realtime-session state="connected"></lr-realtime-session>`);
    const capture = session.shadowRoot!.querySelector('lr-push-to-talk')!;
    await capture.updateComplete;
    trigger(capture).click();
    await waitUntil(() => capture.state === 'recording');
    trigger(capture).click();
    await waitUntil(() => capture.state === 'idle');
  } finally { restore(); }
});

it('leaves the first toggle activation to the button and consumes repeated Enter', async () => {
  const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk mode="toggle"></lr-push-to-talk>`);
  const button = trigger(el);
  const first = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });
  button.dispatchEvent(first);
  button.dispatchEvent(repeat);
  expect(first.defaultPrevented).to.equal(false);
  expect(repeat.defaultPrevented).to.equal(true);
});

it('themes the hover and pressed backgrounds independently', async () => {
  const restore = stubSuccessfulCapture();
  const el = await fixture<HTMLElementTagNameMap['lr-push-to-talk']>(html`<lr-push-to-talk data-lr-theme-scope mode="toggle"
    style="--lr-transition-fast:0s; --lr-push-to-talk-trigger-hover-bg:rgb(11, 22, 33); --lr-push-to-talk-trigger-active-bg:rgb(33, 22, 11)"></lr-push-to-talk>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  try {
    await hoverUntilMatched(button, 'the trigger receives hover');
    await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(11, 22, 33)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(33, 22, 11)');
  } finally {
    el.remove();
    await resetMouse();
    restore();
  }
});

it('streams chunks without retaining the take when stream-only is enabled', async () => {
  const restore = stubSuccessfulCapture();
  let recorder: FakeMediaRecorder | undefined;
  const intervals: (number | undefined)[] = [];
  window.MediaRecorder = class extends FakeMediaRecorder {
    constructor(stream: FakeStream, options?: { mimeType?: string }) { super(stream, options); recorder = this; }
    override start(timeslice?: number): void { intervals.push(timeslice); super.start(timeslice); }
  } as unknown as typeof MediaRecorder;
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk stream-only></lr-push-to-talk>`);
    const chunks: Blob[] = [];
    el.addEventListener('lr-record-chunk', event => chunks.push(event.detail.blob));
    expect(await el.start()).to.equal(true);
    el.removeAttribute('stream-only');
    recorder!.ondataavailable!({ data: new Blob(['first']) });
    const stopped = oneEvent(el, 'lr-record-stop');
    el.stop();
    const blob = (await stopped).detail.blob as Blob;
    expect(await Promise.all(chunks.map(chunk => chunk.text()))).to.deep.equal(['first', 'x']);
    expect(blob.size).to.equal(0);
    el.timesliceMs = 100;
    expect(await el.start()).to.equal(true);
    const secondStop = oneEvent(el, 'lr-record-stop');
    el.stop();
    expect(await ((await secondStop).detail.blob as Blob).text()).to.equal('x');
    expect(intervals).to.deep.equal([1000, 100]);
  } finally { restore(); }
});

it('does not arm elapsed or max-duration timers when an lr-level listener stops the take during start', async () => {
  const restore = stubSuccessfulCapture();
  let finishStop: (() => void) | undefined;
  window.MediaRecorder = class extends FakeMediaRecorder {
    override stop(): void {
      this.state = 'inactive';
      finishStop = () => {
        this.ondataavailable?.({ data: new Blob(['x'], { type: this.mimeType }) });
        this.onstop?.();
      };
    }
  } as unknown as typeof MediaRecorder;
  let el: LyraPushToTalk | undefined;
  try {
    el = await fixture<LyraPushToTalk>(
      html`<lr-push-to-talk level-events max-duration-ms="5000"></lr-push-to-talk>`,
    );
    const host = el;
    const runtime = host as unknown as {
      tickTimer: { pending: boolean };
      maxDurationTimer: { pending: boolean };
      levelFrame: { pending: boolean };
    };
    let levelCount = 0;
    host.addEventListener('lr-level', () => {
      levelCount += 1;
      host.stop();
    }, { once: true });

    expect(await host.start()).to.equal(true);
    expect(levelCount).to.equal(1);
    expect(host.state).to.equal('recording');
    expect(runtime.tickTimer.pending).to.equal(false);
    expect(runtime.maxDurationTimer.pending).to.equal(false);
    expect(runtime.levelFrame.pending).to.equal(false);

    const stopped = oneEvent(host, 'lr-record-stop');
    finishStop?.();
    await stopped;
    expect(host.state).to.equal('idle');
  } finally {
    finishStop?.();
    el?.remove();
    restore();
  }
});

it('does not re-arm timers or level sampling when options change while recorder stop is pending', async () => {
  const restore = stubSuccessfulCapture();
  let finishStop: (() => void) | undefined;
  let audioContextConstructions = 0;
  window.MediaRecorder = class extends FakeMediaRecorder {
    override stop(): void {
      this.state = 'inactive';
      finishStop = () => {
        this.ondataavailable?.({ data: new Blob(['x'], { type: this.mimeType }) });
        this.onstop?.();
      };
    }
  } as unknown as typeof MediaRecorder;
  (window as unknown as { AudioContext: unknown }).AudioContext = class extends FakeAudioContext {
    constructor() {
      super();
      audioContextConstructions += 1;
    }
  };
  let el: LyraPushToTalk | undefined;
  try {
    el = await fixture<LyraPushToTalk>(
      html`<lr-push-to-talk without-timer></lr-push-to-talk>`,
    );
    const runtime = el as unknown as {
      tickTimer: { pending: boolean };
      maxDurationTimer: { pending: boolean };
      levelFrame: { pending: boolean };
    };
    let levelEvents = 0;
    el.addEventListener('lr-level', () => {
      levelEvents += 1;
    });

    expect(await el.start()).to.equal(true);
    expect(audioContextConstructions).to.equal(0);
    el.stop();
    expect(el.state).to.equal('recording');

    el.levelEvents = true;
    el.withoutTimer = false;
    el.maxDurationMs = 50;
    await el.updateComplete;

    expect(audioContextConstructions).to.equal(0);
    expect(levelEvents).to.equal(0);
    expect(runtime.tickTimer.pending).to.equal(false);
    expect(runtime.maxDurationTimer.pending).to.equal(false);
    expect(runtime.levelFrame.pending).to.equal(false);

    const stopped = oneEvent(el, 'lr-record-stop');
    finishStop?.();
    await stopped;
    expect(el.state).to.equal('idle');
  } finally {
    finishStop?.();
    el?.remove();
    restore();
  }
});

it('projects host ariaDescribedByElements, resolves late-inserted descriptions, and re-resolves after adoption', async () => {
  type Described = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <p id="direct-hint">Direct hint</p>
      <lr-push-to-talk></lr-push-to-talk>
    </div>
  `);
  const el = wrapper.querySelector<LyraPushToTalk>('lr-push-to-talk')! as LyraPushToTalk & Described;
  const directHint = wrapper.querySelector<HTMLParagraphElement>('#direct-hint')!;
  await el.updateComplete;
  const button = trigger(el) as HTMLButtonElement & Described;
  if (!('ariaDescribedByElements' in button)) return;

  el.ariaDescribedByElements = [directHint];
  await waitUntil(
    () => (button.ariaDescribedByElements ?? []).includes(directHint),
    'ariaDescribedByElements reaches the internal trigger',
  );
  expect(button.ariaDescribedByElements?.[0] === directHint).to.equal(true);

  el.setAttribute('aria-describedby', 'late-hint');
  await el.updateComplete;
  expect((button.ariaDescribedByElements ?? []).length).to.equal(0);

  const lateHint = document.createElement('p');
  lateHint.id = 'late-hint';
  lateHint.textContent = 'Inserted later';
  wrapper.append(lateHint);
  await waitUntil(
    () => (button.ariaDescribedByElements ?? []).includes(lateHint),
    'late-inserted description resolves without a property write',
  );
  expect(button.ariaDescribedByElements?.[0] === lateHint).to.equal(true);

  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const frameDoc = iframe.contentDocument!;
    const frameHint = frameDoc.createElement('p');
    frameHint.id = 'late-hint';
    frameHint.textContent = 'Adopted document hint';
    frameDoc.body.append(frameHint);

    frameDoc.body.append(frameDoc.adoptNode(el));
    await waitUntil(
      () => (button.ariaDescribedByElements ?? []).includes(frameHint),
      'description re-resolves against the destination document after adoption',
    );
    expect(button.ariaDescribedByElements?.[0] === frameHint).to.equal(true);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('hides the visible status part when without-status is set while preserving default status rendering', async () => {
  const capture = stubDeferredCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    void el.start();
    await el.updateComplete;
    expect(el.state).to.equal('requesting');
    expect(el.shadowRoot!.querySelectorAll('[part="status"]').length).to.equal(1);

    el.setAttribute('without-status', '');
    await el.updateComplete;
    expect(el.withoutStatus).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="status"]').length).to.equal(0);

    el.removeAttribute('without-status');
    await el.updateComplete;
    expect(el.withoutStatus).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="status"]').length).to.equal(1);

    el.cancel();
    capture.resolve();
  } finally {
    capture.restore();
  }
});
