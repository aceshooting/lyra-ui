import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import {
  fixture,
  expect,
  oneEvent,
  aTimeout,
  html,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-push-to-talk.js";
import "../../lr-live-region.js";
import type { LyraPushToTalk } from "../../lr-push-to-talk.js";
import { MAX_TIMEOUT_MS } from "../../../internal/numbers.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";

// -- Fakes for getUserMedia / MediaRecorder / AudioContext -----------------
// No `sinon` in this repo -- plain manual monkey-patching (save the real
// global, assign a fake, restore in `finally`) is the established pattern,
// see src/internal/motion.test.ts's window.matchMedia stub.

class FakeTrack {
  stopped = false;
  stopCalls = 0;
  stop(): void {
    this.stopCalls++;
    this.stopped = true;
  }
}
class FakeStream {
  private tracks = [new FakeTrack()];
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
}
class FakeMediaRecorder extends EventTarget {
  static isTypeSupported(type: string): boolean {
    return type === "audio/webm;codecs=opus";
  }
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((e: Event & { error?: DOMException }) => void) | null = null;
  mimeType: string;
  constructor(public stream: FakeStream, options?: { mimeType?: string }) {
    super();
    this.mimeType = options?.mimeType ?? "audio/webm";
  }
  start(_timeslice?: number): void {
    this.state = "recording";
  }
  stop(): void {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["x"], { type: this.mimeType }) });
    this.onstop?.();
  }
}
class DelayedStopMediaRecorder extends FakeMediaRecorder {
  static last: DelayedStopMediaRecorder | undefined;
  stopCalls = 0;

  constructor(stream: FakeStream, options?: { mimeType?: string }) {
    super(stream, options);
    DelayedStopMediaRecorder.last = this;
  }

  override stop(): void {
    if (this.state === "inactive")
      throw new DOMException("already inactive", "InvalidStateError");
    this.stopCalls++;
    this.state = "inactive";
    queueMicrotask(() => {
      this.ondataavailable?.({
        data: new Blob(["x"], { type: this.mimeType }),
      });
      this.onstop?.();
    });
  }
}
class FakeAnalyserNode {
  fftSize = 256;
  frequencyBinCount = 128;
  getByteTimeDomainData(arr: Uint8Array): void {
    arr.fill(220); // a loud, non-silent signal
  }
}
class FakeAudioContext {
  state = "running";
  createMediaStreamSource(_stream: unknown): { connect: () => void } {
    return { connect: () => {} };
  }
  createAnalyser(): FakeAnalyserNode {
    return new FakeAnalyserNode();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
  resume(): Promise<void> {
    this.state = "running";
    return Promise.resolve();
  }
}

function stubSuccessfulCapture(): () => void {
  const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  const originalAudioContext = window.AudioContext;
  navigator.mediaDevices.getUserMedia = (async () =>
    new FakeStream() as unknown as MediaStream) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  (window as unknown as { AudioContext: unknown }).AudioContext =
    FakeAudioContext;
  return () => {
    navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    window.MediaRecorder = originalMediaRecorder;
    (window as unknown as { AudioContext: unknown }).AudioContext =
      originalAudioContext;
  };
}

/** Stubs getUserMedia with a promise the test controls, to simulate a still-pending permission
 *  prompt (state === 'requesting') and exercise release-while-requesting handling. */
function stubDeferredCapture(): {
  restore: () => void;
  resolve: () => void;
  stream: FakeStream;
} {
  const original = navigator.mediaDevices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  const stream = new FakeStream();
  let resolveFn: () => void = () => {};
  navigator.mediaDevices.getUserMedia = (() =>
    new Promise<MediaStream>((resolve) => {
      resolveFn = () => resolve(stream as unknown as MediaStream);
    })) as typeof navigator.mediaDevices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  return {
    restore: () => {
      navigator.mediaDevices.getUserMedia = original;
      window.MediaRecorder = originalMediaRecorder;
    },
    resolve: () => resolveFn(),
    stream,
  };
}

/** A queue of browser-owned permission promises. Keeping every stream visible lets the lifecycle
 * tests prove that a stale settlement is stopped, rather than merely observing a state change. */
function stubControlledCaptures(owner: Window = window): {
  restore: () => void;
  requestCount: () => number;
  resolve: (index: number) => void;
  reject: (index: number, error: Error) => void;
  streamAt: (index: number) => FakeStream;
} {
  const originalGetUserMedia = owner.navigator.mediaDevices.getUserMedia;
  const runtime = owner as unknown as { MediaRecorder: typeof MediaRecorder };
  const originalMediaRecorder = runtime.MediaRecorder;
  const requests: Array<{
    stream: FakeStream;
    resolve: (stream: MediaStream) => void;
    reject: (error: Error) => void;
  }> = [];
  owner.navigator.mediaDevices.getUserMedia = (() =>
    new Promise<MediaStream>((resolve, reject) => {
      const stream = new FakeStream();
      requests.push({ stream, resolve, reject });
    })) as typeof navigator.mediaDevices.getUserMedia;
  runtime.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  return {
    restore: () => {
      owner.navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      runtime.MediaRecorder = originalMediaRecorder;
    },
    requestCount: () => requests.length,
    resolve: (index: number) => requests[index]!.resolve(requests[index]!.stream as unknown as MediaStream),
    reject: (index: number, error: Error) => requests[index]!.reject(error),
    streamAt: (index: number) => requests[index]!.stream,
  };
}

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

function trigger(el: LyraPushToTalk): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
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

describe("recording-state cssprop escape hatches", () => {
  it("keeps the aggregate recording-color hook as the fallback for every recording longhand", async () => {
    const restore = stubSuccessfulCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      el.style.setProperty(
        "--lr-push-to-talk-recording-color",
        "rgb(10, 20, 30)"
      );
      const startPromise = oneEvent(el, "lr-record-start");
      void el.start();
      await startPromise;
      await el.updateComplete;

      const btn = trigger(el);
      const glyph = btn.querySelector("svg") as SVGElement;
      expect(getComputedStyle(btn).borderTopColor).to.equal("rgb(10, 20, 30)");
      expect(getComputedStyle(btn).color).to.equal("rgb(10, 20, 30)");
      expect(getComputedStyle(glyph).stroke).to.equal("rgb(10, 20, 30)");

      const pulse = el.shadowRoot!.querySelector(
        '[part="pulse"]'
      ) as HTMLElement;
      expect(
        el.shadowRoot!.querySelectorAll('[part="pulse"]').length,
        "pulse must actually render while recording"
      ).to.equal(1);
      expect(getComputedStyle(pulse).borderTopColor).to.equal(
        "rgb(10, 20, 30)"
      );
    } finally {
      restore();
    }
  });

  it("independently retints the recording trigger border, glyph, and pulse border from an ancestor", async () => {
    const restore = stubSuccessfulCapture();
    try {
      const wrapper = (await fixture(html`
        <div
          style="
            --lr-push-to-talk-recording-color: rgb(8, 9, 10);
            --lr-push-to-talk-trigger-recording-border-color: rgb(1, 2, 3);
            --lr-push-to-talk-trigger-recording-color: rgb(4, 5, 6);
            --lr-push-to-talk-pulse-recording-border-color: rgb(7, 8, 9);
          "
        >
          <lr-push-to-talk></lr-push-to-talk>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector("lr-push-to-talk") as LyraPushToTalk;
      const startPromise = oneEvent(el, "lr-record-start");
      void el.start();
      await startPromise;
      await el.updateComplete;

      const pulse = el.shadowRoot!.querySelector(
        '[part="pulse"]'
      ) as HTMLElement;
      const glyph = trigger(el).querySelector("svg") as SVGElement;
      expect(el.shadowRoot!.querySelectorAll('[part="pulse"]').length).to.equal(
        1
      );
      await waitUntil(
        () => getComputedStyle(trigger(el)).borderTopColor === "rgb(1, 2, 3)"
      );
      await waitUntil(
        () => getComputedStyle(trigger(el)).color === "rgb(4, 5, 6)"
      );
      expect(getComputedStyle(glyph).stroke).to.equal("rgb(4, 5, 6)");
      expect(getComputedStyle(pulse).borderTopColor).to.equal("rgb(7, 8, 9)");
    } finally {
      restore();
    }
  });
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

describe("owner-window capture runtime", () => {
  it("uses the adopted owner for capture, recorder, clock, timers, Blob, AudioContext, typed data, and animation frames", async () => {
    const el = (await fixture(
      html`<lr-push-to-talk
        level-events
        max-duration-ms="500"
      ></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const runtime = frameWindow as unknown as Window & {
      MediaRecorder: typeof MediaRecorder;
      AudioContext: typeof AudioContext;
      Blob: typeof Blob;
    };

    const originalGetUserMedia =
      frameWindow.navigator.mediaDevices.getUserMedia;
    const originalMediaRecorder = runtime.MediaRecorder;
    const originalAudioContext = runtime.AudioContext;
    const originalSetTimeout = frameWindow.setTimeout;
    const originalClearTimeout = frameWindow.clearTimeout;
    const originalSetInterval = frameWindow.setInterval;
    const originalClearInterval = frameWindow.clearInterval;
    const originalRequestAnimationFrame = frameWindow.requestAnimationFrame;
    const originalCancelAnimationFrame = frameWindow.cancelAnimationFrame;
    const ownNowDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow.performance,
      "now"
    );

    const stream = new FakeStream();
    let getUserMediaCalls = 0;
    let recorderCreations = 0;
    let audioContextCreations = 0;
    let audioContextCloses = 0;
    let nowMs = 0;
    let nextHandle = 10;
    const timeoutHandles = new Map<number, TimerHandler>();
    const intervalHandles = new Map<number, TimerHandler>();
    const frameHandles = new Map<number, FrameRequestCallback>();
    const clearedTimeouts: number[] = [];
    const clearedIntervals: number[] = [];
    const canceledFrames: number[] = [];

    class OwnerMediaRecorder extends EventTarget {
      static isTypeSupported(type: string): boolean {
        return type === "audio/webm;codecs=opus";
      }
      state: RecordingState = "inactive";
      mimeType: string;
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(_stream: MediaStream, options?: MediaRecorderOptions) {
        super();
        recorderCreations++;
        this.mimeType = options?.mimeType ?? "audio/webm";
      }
      start(): void {
        this.state = "recording";
      }
      stop(): void {
        this.state = "inactive";
        const data = new runtime.Blob(["owner"], { type: this.mimeType });
        this.ondataavailable?.({ data } as BlobEvent);
        this.onstop?.();
      }
    }

    class OwnerAudioContext {
      constructor() {
        audioContextCreations++;
      }
      createMediaStreamSource(): { connect: () => void } {
        return { connect: () => {} };
      }
      createAnalyser(): FakeAnalyserNode {
        return new FakeAnalyserNode();
      }
      resume(): Promise<void> {
        return Promise.resolve();
      }
      close(): Promise<void> {
        audioContextCloses++;
        return Promise.resolve();
      }
    }

    try {
      frameWindow.navigator.mediaDevices.getUserMedia = (async () => {
        getUserMediaCalls++;
        return stream as unknown as MediaStream;
      }) as typeof frameWindow.navigator.mediaDevices.getUserMedia;
      runtime.MediaRecorder =
        OwnerMediaRecorder as unknown as typeof MediaRecorder;
      runtime.AudioContext =
        OwnerAudioContext as unknown as typeof AudioContext;
      frameWindow.setTimeout = ((handler: TimerHandler, _delay?: number) => {
        const handle = nextHandle++;
        timeoutHandles.set(handle, handler);
        return handle;
      }) as typeof frameWindow.setTimeout;
      frameWindow.clearTimeout = ((handle?: number) => {
        if (handle !== undefined) {
          clearedTimeouts.push(handle);
          timeoutHandles.delete(handle);
        }
      }) as typeof frameWindow.clearTimeout;
      frameWindow.setInterval = ((handler: TimerHandler, _delay?: number) => {
        const handle = nextHandle++;
        intervalHandles.set(handle, handler);
        return handle;
      }) as typeof frameWindow.setInterval;
      frameWindow.clearInterval = ((handle?: number) => {
        if (handle !== undefined) {
          clearedIntervals.push(handle);
          intervalHandles.delete(handle);
        }
      }) as typeof frameWindow.clearInterval;
      frameWindow.requestAnimationFrame = ((
        callback: FrameRequestCallback
      ) => {
        const handle = nextHandle++;
        frameHandles.set(handle, callback);
        return handle;
      }) as typeof frameWindow.requestAnimationFrame;
      frameWindow.cancelAnimationFrame = ((handle: number) => {
        canceledFrames.push(handle);
        frameHandles.delete(handle);
      }) as typeof frameWindow.cancelAnimationFrame;
      Object.defineProperty(frameWindow.performance, "now", {
        configurable: true,
        value: () => (nowMs += 125),
      });

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;

      const levelEvent = oneEvent(el, "lr-level");
      expect(await el.start()).to.be.true;
      expect((await levelEvent).detail.level).to.be.greaterThan(0);
      expect(getUserMediaCalls).to.equal(1);
      expect(recorderCreations).to.equal(1);
      expect(audioContextCreations).to.equal(1);
      const ownedWork = el as unknown as {
        maxDurationTimer?: { owner: Window; handle: number };
        tickTimer?: { owner: Window; handle: number };
        levelFrame?: { owner: Window; handle: number };
      };
      const maxDurationTimer = ownedWork.maxDurationTimer!;
      const tickTimer = ownedWork.tickTimer!;
      const initialLevelFrame = ownedWork.levelFrame!;
      const maxDurationHandle = maxDurationTimer.handle;
      const tickHandle = tickTimer.handle;
      const initialLevelHandle = initialLevelFrame.handle;
      expect(maxDurationTimer.owner === frameWindow).to.equal(true);
      expect(tickTimer.owner === frameWindow).to.equal(true);
      expect(initialLevelFrame.owner === frameWindow).to.equal(true);
      expect(timeoutHandles.has(maxDurationHandle)).to.be.true;
      expect(intervalHandles.has(tickHandle)).to.be.true;
      expect(frameHandles.has(initialLevelHandle)).to.be.true;

      const tickCallback = intervalHandles.get(tickHandle)!;
      if (typeof tickCallback === 'function') tickCallback();
      expect((el as unknown as { elapsedMs: number }).elapsedMs).to.be.greaterThan(0);

      const nextLevel = oneEvent(el, 'lr-level');
      const initialLevelCallback = frameHandles.get(initialLevelHandle)!;
      frameHandles.delete(initialLevelHandle);
      initialLevelCallback(0);
      await nextLevel;
      const levelFrame = ownedWork.levelFrame!;
      const levelHandle = levelFrame.handle;
      const staleLevelCallback = frameHandles.get(levelHandle)!;
      expect(levelFrame.owner === frameWindow).to.equal(true);

      const stopped = oneEvent(el, "lr-record-stop");
      el.stop();
      const stopEvent = await stopped;
      expect(stopEvent.detail.blob instanceof runtime.Blob).to.be.true;
      expect(stopEvent.detail.durationMs).to.equal(250);
      expect(clearedTimeouts).to.include(maxDurationHandle);
      expect(clearedIntervals).to.include(tickHandle);
      expect(canceledFrames).to.include(levelHandle);
      expect(audioContextCloses).to.equal(1);
      expect(timeoutHandles.has(maxDurationHandle)).to.be.false;
      expect(intervalHandles.has(tickHandle)).to.be.false;
      expect(frameHandles.has(levelHandle)).to.be.false;
      expect(() => {
        if (typeof tickCallback === 'function') tickCallback();
        staleLevelCallback(0);
        (el as unknown as { sampleLevel(owner: Window): void }).sampleLevel(frameWindow);
      }).to.not.throw();
    } finally {
      el.remove();
      frameWindow.navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      runtime.MediaRecorder = originalMediaRecorder;
      runtime.AudioContext = originalAudioContext;
      frameWindow.setTimeout = originalSetTimeout;
      frameWindow.clearTimeout = originalClearTimeout;
      frameWindow.setInterval = originalSetInterval;
      frameWindow.clearInterval = originalClearInterval;
      frameWindow.requestAnimationFrame = originalRequestAnimationFrame;
      frameWindow.cancelAnimationFrame = originalCancelAnimationFrame;
      if (ownNowDescriptor)
        Object.defineProperty(frameWindow.performance, "now", ownNowDescriptor);
      else delete (frameWindow.performance as unknown as { now?: unknown }).now;
      iframe.remove();
    }
  });

  it("discards a stale permission result when adoption changes owners before getUserMedia resolves", async () => {
    const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
    const originalMediaRecorder = window.MediaRecorder;
    const stream = new FakeStream();
    let resolvePermission!: (stream: MediaStream) => void;
    navigator.mediaDevices.getUserMedia = (() =>
      new Promise<MediaStream>((resolve) => {
        resolvePermission = resolve;
      })) as typeof navigator.mediaDevices.getUserMedia;
    window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;

    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const frameRuntime = frameWindow as unknown as Window & {
      MediaRecorder: typeof MediaRecorder;
    };
    const originalFrameRecorder = frameRuntime.MediaRecorder;
    let frameRecorderCreations = 0;
    frameRuntime.MediaRecorder = class extends FakeMediaRecorder {
      constructor(value: FakeStream, options?: { mimeType?: string }) {
        super(value, options);
        frameRecorderCreations++;
      }
    } as unknown as typeof MediaRecorder;

    let el: LyraPushToTalk | undefined;
    try {
      el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const startPromise = el.start();
      await el.updateComplete;
      expect(el.state).to.equal("requesting");

      let cancellations = 0;
      el.addEventListener("lr-record-cancel", () => cancellations++);
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      resolvePermission(stream as unknown as MediaStream);

      expect(await startPromise).to.be.false;
      // wait-reason: asserts a stale-realm permission resolution causes no state change
      await aTimeout(20);
      expect(el.state).to.equal("idle");
      expect(stream.getTracks()[0]?.stopped).to.be.true;
      expect(frameRecorderCreations).to.equal(0);
      expect(cancellations).to.equal(0);
    } finally {
      el?.remove();
      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      window.MediaRecorder = originalMediaRecorder;
      frameRuntime.MediaRecorder = originalFrameRecorder;
      iframe.remove();
    }
  });

  it('keeps a new adopted-owner B request authoritative while stale A settles or rejects', async () => {
    const mainCapture = stubControlledCaptures();
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const frameCapture = stubControlledCaptures(frameWindow);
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

      trigger(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 151 }));
      await el.updateComplete;
      expect(mainCapture.requestCount()).to.equal(1);

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      const adoptedTrigger = trigger(el);
      adoptedTrigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 152 }));
      await el.updateComplete;

      expect(frameCapture.requestCount()).to.equal(1);
      expect(el.state).to.equal('requesting');

      mainCapture.resolve(0);
      // wait-reason: asserts a stale-realm resolution causes no state change
      await aTimeout(20);
      expect(mainCapture.streamAt(0).getTracks()[0]?.stopped).to.equal(true);
      expect(el.state).to.equal('requesting');
      expect(starts).to.equal(0);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);

      const started = oneEvent(el, 'lr-record-start');
      frameCapture.resolve(0);
      await started;
      expect(el.state).to.equal('recording');
      expect(starts).to.equal(1);

      const stopped = oneEvent(el, 'lr-record-stop');
      adoptedTrigger.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 152 }));
      await stopped;
      expect(el.state).to.equal('idle');
      expect(stops).to.equal(1);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);
      expect(frameCapture.streamAt(0).getTracks()[0]?.stopped).to.equal(true);
    } finally {
      el?.remove();
      mainCapture.restore();
      frameCapture.restore();
      iframe.remove();
    }
  });

  it('ignores a stale adopted-owner A rejection while B remains pending', async () => {
    const mainCapture = stubControlledCaptures();
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const frameCapture = stubControlledCaptures(frameWindow);
    let el: LyraPushToTalk | undefined;
    try {
      el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
      let cancels = 0;
      let errors = 0;
      el.addEventListener('lr-record-cancel', () => cancels++);
      el.addEventListener('lr-record-error', () => errors++);

      trigger(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 161 }));
      await el.updateComplete;
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      const adoptedTrigger = trigger(el);
      adoptedTrigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 162 }));
      await el.updateComplete;

      mainCapture.reject(0, new Error('old realm rejection'));
      // wait-reason: asserts a stale-realm rejection causes no state change
      await aTimeout(20);
      expect(el.state).to.equal('requesting');
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);

      const started = oneEvent(el, 'lr-record-start');
      frameCapture.resolve(0);
      await started;
      expect(el.state).to.equal('recording');

      const stopped = oneEvent(el, 'lr-record-stop');
      adoptedTrigger.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 162 }));
      await stopped;
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);
      expect(frameCapture.streamAt(0).getTracks()[0]?.stopped).to.equal(true);
    } finally {
      el?.remove();
      mainCapture.restore();
      frameCapture.restore();
      iframe.remove();
    }
  });

  it('retires an active adopted-owner A before B starts, without an old terminal event', async () => {
    const mainCapture = stubControlledCaptures();
    window.MediaRecorder = DelayedStopMediaRecorder as unknown as typeof MediaRecorder;
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const frameCapture = stubControlledCaptures(frameWindow);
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

      const firstStarted = oneEvent(el, 'lr-record-start');
      trigger(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 201 }));
      await el.updateComplete;
      mainCapture.resolve(0);
      await firstStarted;

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      const adoptedTrigger = trigger(el);
      adoptedTrigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 202 }));
      await waitUntil(
        () => frameCapture.requestCount() === 1 && el!.state === 'requesting',
        'the held B press did not wait for old-realm recorder cleanup'
      );

      expect(mainCapture.streamAt(0).getTracks()[0]?.stopCalls).to.equal(1);
      expect(starts).to.equal(1);
      expect(stops).to.equal(0);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);

      const secondStarted = oneEvent(el, 'lr-record-start');
      frameCapture.resolve(0);
      await secondStarted;
      expect(el.state).to.equal('recording');
      expect(starts).to.equal(2);

      const secondStopped = oneEvent(el, 'lr-record-stop');
      adoptedTrigger.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 202 }));
      await secondStopped;
      expect(el.state).to.equal('idle');
      expect(stops).to.equal(1);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);
      expect(frameCapture.streamAt(0).getTracks()[0]?.stopCalls).to.equal(1);
    } finally {
      el?.remove();
      DelayedStopMediaRecorder.last = undefined;
      mainCapture.restore();
      frameCapture.restore();
      iframe.remove();
    }
  });

  it("recognizes a cross-realm NotAllowedError without relying on instanceof", async () => {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const runtime = frameWindow as unknown as Window & {
      MediaRecorder: typeof MediaRecorder;
    };
    const originalGetUserMedia =
      frameWindow.navigator.mediaDevices.getUserMedia;
    const originalMediaRecorder = runtime.MediaRecorder;
    runtime.MediaRecorder =
      FakeMediaRecorder as unknown as typeof MediaRecorder;
    frameWindow.navigator.mediaDevices.getUserMedia = (async () => {
      throw new frameWindow.DOMException("denied", "NotAllowedError");
    }) as typeof frameWindow.navigator.mediaDevices.getUserMedia;
    try {
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(await el.start()).to.be.false;
      expect(el.state).to.equal("denied");
    } finally {
      el.remove();
      frameWindow.navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      runtime.MediaRecorder = originalMediaRecorder;
      iframe.remove();
    }
  });
});

// -- Hold mode: full lifecycle --------------------------------------------

describe("hold mode", () => {
  it("pointerdown starts a take (emitting lr-record-start with the stream) and pointerup stops it (emitting lr-record-stop with a blob and durationMs)", async () => {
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
      const startEvent = await startPromise;
      expect(startEvent.detail.stream).to.exist;
      expect(el.state).to.equal("recording");
      expect(el.getAttribute("data-state")).to.equal("recording");
      expect(el.stream === startEvent.detail.stream).to.equal(true);

      const stopPromise = oneEvent(el, "lr-record-stop");
      btn.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })
      );
      const stopEvent = await stopPromise;
      expect(stopEvent.detail.blob).to.be.instanceOf(Blob);
      expect(stopEvent.detail.durationMs).to.be.a("number");
      expect(el.state).to.equal("idle");
      expect(el.stream).to.be.null;
    } finally {
      restore();
    }
  });

  it("renders no aria-pressed in hold mode (it is not a toggle button)", async () => {
    const el = (await fixture(
      html`<lr-push-to-talk></lr-push-to-talk>`
    )) as LyraPushToTalk;
    expect(trigger(el).hasAttribute("aria-pressed")).to.be.false;
  });

  it("ignores a repeated (auto-repeat) Enter keydown -- only the first keydown starts a take", async () => {
    const restore = stubSuccessfulCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      let starts = 0;
      el.addEventListener("lr-record-start", () => starts++);

      btn.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          repeat: false,
        })
      );
      // wait-reason: asserts a first Enter does not start twice before the repeat
      await aTimeout(20);
      btn.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          repeat: true,
        })
      );
      // wait-reason: asserts a repeated Enter does not restart
      await aTimeout(20);
      expect(starts).to.equal(1);

      btn.dispatchEvent(
        new KeyboardEvent("keyup", { key: "Enter", bubbles: true })
      );
      await waitUntil(() => el.state === "idle", "keyup never ended the recording");
      expect(el.state).to.equal("idle");
    } finally {
      restore();
    }
  });

  it("stops an in-progress take on blur", async () => {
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

      const stopPromise = oneEvent(el, "lr-record-stop");
      btn.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
      await stopPromise;
      expect(el.state).to.equal("idle");
    } finally {
      restore();
    }
  });

  it("releasing (pointerup) while a permission request is still pending cancels it instead of letting recording start (regression)", async () => {
    const { restore, resolve } = stubDeferredCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      btn.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })
      );
      await el.updateComplete;
      expect(el.state).to.equal("requesting");

      btn.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })
      );

      const cancelPromise = oneEvent(el, "lr-record-cancel");
      resolve();
      await cancelPromise;
      expect(el.state).to.equal("idle");
    } finally {
      restore();
    }
  });

  it('adopts one pending pointer permission request from released A to held B, then stops exactly B’s take', async () => {
    const capture = stubControlledCaptures();
    try {
      const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
      const button = trigger(el);
      const states: string[] = [];
      let starts = 0;
      let stops = 0;
      let cancels = 0;
      let errors = 0;
      el.addEventListener('lr-record-state-change', event =>
        states.push((event as CustomEvent<{ state: string }>).detail.state)
      );
      el.addEventListener('lr-record-start', () => starts++);
      el.addEventListener('lr-record-stop', () => stops++);
      el.addEventListener('lr-record-cancel', () => cancels++);
      el.addEventListener('lr-record-error', () => errors++);

      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 101 }));
      await el.updateComplete;
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 101 }));
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 102 }));

      expect(capture.requestCount()).to.equal(1);
      expect(el.state).to.equal('requesting');
      const started = oneEvent(el, 'lr-record-start');
      capture.resolve(0);
      await started;

      expect(el.state).to.equal('recording');
      expect(starts).to.equal(1);
      expect(stops).to.equal(0);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);
      expect(capture.streamAt(0).getTracks()[0]?.stopped).to.equal(false);

      const stopped = oneEvent(el, 'lr-record-stop');
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 102 }));
      await stopped;

      expect(el.state).to.equal('idle');
      expect(starts).to.equal(1);
      expect(stops).to.equal(1);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(0);
      expect(states).to.deep.equal(['requesting', 'recording', 'idle']);
      expect(capture.streamAt(0).getTracks()[0]?.stopped).to.equal(true);
    } finally {
      capture.restore();
    }
  });

  it('adopts one pending keyboard permission request from released A to held B', async () => {
    const capture = stubControlledCaptures();
    try {
      const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
      const button = trigger(el);
      let starts = 0;
      let stops = 0;
      let cancels = 0;
      el.addEventListener('lr-record-start', () => starts++);
      el.addEventListener('lr-record-stop', () => stops++);
      el.addEventListener('lr-record-cancel', () => cancels++);

      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await el.updateComplete;
      button.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
      button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

      expect(capture.requestCount()).to.equal(1);
      const started = oneEvent(el, 'lr-record-start');
      capture.resolve(0);
      await started;
      expect(el.state).to.equal('recording');
      expect(starts).to.equal(1);
      expect(cancels).to.equal(0);

      const stopped = oneEvent(el, 'lr-record-stop');
      button.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      await stopped;
      expect(el.state).to.equal('idle');
      expect(stops).to.equal(1);
      expect(cancels).to.equal(0);
      expect(capture.streamAt(0).getTracks()[0]?.stopped).to.equal(true);
    } finally {
      capture.restore();
    }
  });

  it('stops an adopted pending stream when B releases before permission resolves', async () => {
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

      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 111 }));
      await el.updateComplete;
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 111 }));
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 112 }));
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 112 }));

      const cancelled = oneEvent(el, 'lr-record-cancel');
      capture.resolve(0);
      await cancelled;

      expect(el.state).to.equal('idle');
      expect(starts).to.equal(0);
      expect(stops).to.equal(0);
      expect(cancels).to.equal(1);
      expect(errors).to.equal(0);
      expect(capture.streamAt(0).getTracks()[0]?.stopped).to.equal(true);
    } finally {
      capture.restore();
    }
  });

  it('lets a re-pressed C hold adopt the same pending request after B released first', async () => {
    const capture = stubControlledCaptures();
    try {
      const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
      const button = trigger(el);
      let starts = 0;
      let stops = 0;
      let cancels = 0;
      el.addEventListener('lr-record-start', () => starts++);
      el.addEventListener('lr-record-stop', () => stops++);
      el.addEventListener('lr-record-cancel', () => cancels++);

      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 141 }));
      await el.updateComplete;
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 141 }));
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 142 }));
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 142 }));
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 143 }));

      expect(capture.requestCount()).to.equal(1);
      const started = oneEvent(el, 'lr-record-start');
      capture.resolve(0);
      await started;
      expect(el.state).to.equal('recording');
      expect(starts).to.equal(1);
      expect(cancels).to.equal(0);

      const stopped = oneEvent(el, 'lr-record-stop');
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 143 }));
      await stopped;
      expect(stops).to.equal(1);
      expect(cancels).to.equal(0);
      expect(capture.streamAt(0).getTracks()[0]?.stopCalls).to.equal(1);
    } finally {
      capture.restore();
    }
  });

  it('reports a rejected adopted pending permission request for the current B intent', async () => {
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

      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 121 }));
      await el.updateComplete;
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 121 }));
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 122 }));
      capture.reject(0, new Error('permission prompt failed'));
      await waitUntil(() => el.state === 'error', 'the current B intent did not receive the rejection');

      expect(capture.requestCount()).to.equal(1);
      expect(starts).to.equal(0);
      expect(cancels).to.equal(0);
      expect(errors).to.equal(1);
    } finally {
      capture.restore();
    }
  });

  it("releases the initiating hold when mode changes before pending permission resolves", async () => {
    const { restore, resolve, stream } = stubDeferredCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      btn.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerId: 41 })
      );
      await el.updateComplete;
      expect(el.state).to.equal("requesting");

      // Exercise the same-dispatch race: release arrives before Lit can process the mode update.
      el.mode = "toggle";
      btn.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerId: 41 })
      );
      const canceled = oneEvent(el, "lr-record-cancel");
      resolve();
      await canceled;

      expect(el.state).to.equal("idle");
      expect(el.stream).to.be.null;
      expect(stream.getTracks()[0]?.stopped).to.be.true;
    } finally {
      restore();
    }
  });

  it("pointercancel stops an active hold-mode take", async () => {
    const restore = stubSuccessfulCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      const started = oneEvent(el, "lr-record-start");
      btn.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })
      );
      await started;

      const stopped = oneEvent(el, "lr-record-stop");
      btn.dispatchEvent(
        new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 })
      );
      await stopped;
      expect(el.state).to.equal("idle");
    } finally {
      restore();
    }
  });

  it("pointercancel suppresses a later rejected permission request as cancellation, not an error", async () => {
    const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
    const originalMediaRecorder = window.MediaRecorder;
    let rejectPermission!: (error: unknown) => void;
    navigator.mediaDevices.getUserMedia = (() =>
      new Promise<MediaStream>((_resolve, reject) => {
        rejectPermission = reject;
      })) as typeof navigator.mediaDevices.getUserMedia;
    window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      btn.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })
      );
      await el.updateComplete;
      expect(el.state).to.equal("requesting");

      btn.dispatchEvent(
        new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 })
      );
      const canceled = oneEvent(el, "lr-record-cancel");
      rejectPermission(new Error("permission prompt dismissed"));
      await canceled;
      expect(el.state).to.equal("idle");
    } finally {
      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      window.MediaRecorder = originalMediaRecorder;
    }
  });

  it("coalesces repeated releases while the recorder stop event is still pending", async () => {
    const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
    const originalMediaRecorder = window.MediaRecorder;
    navigator.mediaDevices.getUserMedia = (async () =>
      new FakeStream() as unknown as MediaStream) as typeof navigator.mediaDevices.getUserMedia;
    window.MediaRecorder =
      DelayedStopMediaRecorder as unknown as typeof MediaRecorder;
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      await el.start();
      const stopped = oneEvent(el, "lr-record-stop");

      expect(() => {
        el.stop();
        el.stop();
      }).not.to.throw();

      await stopped;
      expect(DelayedStopMediaRecorder.last?.stopCalls).to.equal(1);
      expect(el.state).to.equal("idle");
    } finally {
      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      window.MediaRecorder = originalMediaRecorder;
      DelayedStopMediaRecorder.last = undefined;
    }
  });

  it('queues a held B pointer press until A’s asynchronous recorder stop has completed', async () => {
    const capture = stubControlledCaptures();
    window.MediaRecorder = DelayedStopMediaRecorder as unknown as typeof MediaRecorder;
    try {
      const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
      const button = trigger(el);
      let starts = 0;
      let stops = 0;
      let cancels = 0;
      el.addEventListener('lr-record-start', () => starts++);
      el.addEventListener('lr-record-stop', () => stops++);
      el.addEventListener('lr-record-cancel', () => cancels++);

      const firstStarted = oneEvent(el, 'lr-record-start');
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 131 }));
      await el.updateComplete;
      capture.resolve(0);
      await firstStarted;

      const firstStopped = oneEvent(el, 'lr-record-stop');
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 131 }));
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 132 }));
      await firstStopped;
      await waitUntil(
        () => capture.requestCount() === 2 && el.state === 'requesting',
        'the held B press was not queued after A requested recorder stop'
      );

      const secondStarted = oneEvent(el, 'lr-record-start');
      capture.resolve(1);
      await secondStarted;
      expect(starts).to.equal(2);
      expect(stops).to.equal(1);
      expect(cancels).to.equal(0);
      expect(capture.streamAt(0).getTracks()[0]?.stopCalls).to.equal(1);

      const secondStopped = oneEvent(el, 'lr-record-stop');
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 132 }));
      await secondStopped;
      expect(el.state).to.equal('idle');
      expect(stops).to.equal(2);
      expect(cancels).to.equal(0);
      expect(capture.streamAt(1).getTracks()[0]?.stopCalls).to.equal(1);
    } finally {
      DelayedStopMediaRecorder.last = undefined;
      capture.restore();
    }
  });

  it("releasing (Enter keyup) while a permission request is still pending cancels it instead of letting recording start (regression)", async () => {
    const { restore, resolve } = stubDeferredCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      btn.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
      );
      await el.updateComplete;
      expect(el.state).to.equal("requesting");

      btn.dispatchEvent(
        new KeyboardEvent("keyup", { key: "Enter", bubbles: true })
      );

      const cancelPromise = oneEvent(el, "lr-record-cancel");
      resolve();
      await cancelPromise;
      expect(el.state).to.equal("idle");
    } finally {
      restore();
    }
  });

  it("a Space keyup in hold mode cancels the default and ignores the synthesized click instead of starting a second take", async () => {
    const { restore, resolve } = stubDeferredCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      let starts = 0;
      el.addEventListener("lr-record-start", () => starts++);
      btn.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
      );
      await el.updateComplete;
      expect(el.state).to.equal("requesting");

      const keyup = new KeyboardEvent("keyup", { key: " ", bubbles: true, cancelable: true });
      btn.dispatchEvent(keyup);
      expect(keyup.defaultPrevented).to.equal(true);
      // Engines that synthesize the click on Space keyup deliver it with detail 0 in the same task.
      btn.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));

      const cancelPromise = oneEvent(el, "lr-record-cancel");
      resolve();
      await cancelPromise;
      expect(el.state).to.equal("idle");
      expect(starts).to.equal(0);
    } finally {
      restore();
    }
  });

  it("stubDeferredCapture.restore() fully restores window.MediaRecorder, not just getUserMedia (regression)", () => {
    const originalMediaRecorder = window.MediaRecorder;
    const { restore } = stubDeferredCapture();
    expect(
      window.MediaRecorder ===
        (FakeMediaRecorder as unknown as typeof MediaRecorder)
    ).to.equal(true);
    restore();
    // Pre-fix, restore() only reset navigator.mediaDevices.getUserMedia -- window.MediaRecorder
    // stayed pointed at FakeMediaRecorder for the rest of the file's run.
    expect(window.MediaRecorder === originalMediaRecorder).to.equal(true);
  });
});

// -- Toggle mode -----------------------------------------------------------

describe("toggle mode", () => {
  it("click starts and a second click stops, naming the next action without aria-pressed", async () => {
    const restore = stubSuccessfulCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk mode="toggle"></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      expect(btn.hasAttribute("aria-pressed")).to.be.false;
      expect(btn.getAttribute("aria-label")).to.equal("Start recording");

      const startPromise = oneEvent(el, "lr-record-start");
      btn.click();
      await startPromise;
      await el.updateComplete;
      expect(btn.hasAttribute("aria-pressed")).to.be.false;
      expect(btn.getAttribute("aria-label")).to.equal("Stop recording");
      expect(el.state).to.equal("recording");

      const stopPromise = oneEvent(el, "lr-record-stop");
      btn.click();
      await stopPromise;
      await el.updateComplete;
      expect(btn.getAttribute("aria-label")).to.equal("Start recording");
      expect(el.state).to.equal("idle");
    } finally {
      restore();
    }
  });

  it("a pointerdown/pointerup pair does nothing in toggle mode", async () => {
    const restore = stubSuccessfulCapture();
    try {
      const el = (await fixture(
        html`<lr-push-to-talk mode="toggle"></lr-push-to-talk>`
      )) as LyraPushToTalk;
      const btn = trigger(el);
      let fired = false;
      el.addEventListener("lr-record-start", () => (fired = true));
      btn.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })
      );
      btn.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })
      );
      // wait-reason: asserts a pointer tap does not fire the gated event
      await aTimeout(20);
      expect(fired).to.be.false;
    } finally {
      restore();
    }
  });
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

describe("recording-state cssprop escape hatch", () => {

  // The recording tint keys purely on the `data-state` attribute, so setting it directly is enough
  // to activate the `[part='trigger']` treatment under test (the internal lifecycle sets the same
  // attribute when a real take begins).
  async function recording(style = ""): Promise<LyraPushToTalk> {
    const wrapper = (await fixture(html`
      <div style=${style}>
        <lr-push-to-talk data-state="recording"></lr-push-to-talk>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-push-to-talk") as LyraPushToTalk;
    await el.updateComplete;
    return el;
  }

  it("recolors the recording trigger border+text from an ancestor via --lr-push-to-talk-recording-color", async () => {
    const el = await recording(
      "--lr-push-to-talk-recording-color: rgb(0, 51, 102)"
    );
    const t = trigger(el);
    expect(getComputedStyle(t).borderTopColor).to.equal("rgb(0, 51, 102)");
    expect(getComputedStyle(t).color).to.equal("rgb(0, 51, 102)");
  });

  it("renders byte-identical to the danger token when unset", async () => {
    const el = await recording();
    const t = trigger(el);
    const danger = resolvedInShadow(
      el,
      "color: var(--lr-color-danger)",
      "color"
    );
    expect(getComputedStyle(t).borderTopColor).to.equal(danger);
    expect(getComputedStyle(t).color).to.equal(danger);
  });

  it("is accessible with the recording-state prop themed", async () => {
    const el = await recording(
      "--lr-push-to-talk-recording-color: rgb(0, 51, 102)"
    );
    await expect(el).to.be.accessible();
  });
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

describe('keyboard hold release suppression after early end', () => {
  for (const interruption of ['escape', 'max-duration', 'mode-switch'] as const) {
    it(`does not start a second take on Space release after ${interruption}`, async () => {
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
      const originalMediaRecorder = window.MediaRecorder;
      let getUserMediaCalls = 0;
      navigator.mediaDevices.getUserMedia = (async () => {
        getUserMediaCalls += 1;
        return new FakeStream() as unknown as MediaStream;
      }) as typeof navigator.mediaDevices.getUserMedia;
      window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
      let el: LyraPushToTalk | undefined;
      try {
        el = await fixture<LyraPushToTalk>(
          html`<lr-push-to-talk
            mode="hold"
            max-duration-ms=${interruption === 'max-duration' ? 30 : 0}
          ></lr-push-to-talk>`,
        );
        const button = trigger(el);
        const started = oneEvent(el, 'lr-record-start');
        const keyDown = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
        button.dispatchEvent(keyDown);
        expect(keyDown.defaultPrevented).to.equal(true);
        await started;
        expect(getUserMediaCalls).to.equal(1);
        expect(el.state).to.equal('recording');

        if (interruption === 'escape') {
          const cancelled = oneEvent(el, 'lr-record-cancel');
          button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          await cancelled;
        } else if (interruption === 'max-duration') {
          const stopped = oneEvent(el, 'lr-record-stop');
          await stopped;
        } else {
          const stopped = oneEvent(el, 'lr-record-stop');
          el.mode = 'toggle';
          await el.updateComplete;
          await stopped;
        }
        expect(el.state).to.equal('idle');

        const keyUp = new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true });
        button.dispatchEvent(keyUp);
        expect(keyUp.defaultPrevented).to.equal(true);
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
        await aTimeout(0);

        expect(getUserMediaCalls).to.equal(1);
        expect(el.state).to.equal('idle');
      } finally {
        el?.remove();
        navigator.mediaDevices.getUserMedia = originalGetUserMedia;
        window.MediaRecorder = originalMediaRecorder;
      }
    });
  }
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
