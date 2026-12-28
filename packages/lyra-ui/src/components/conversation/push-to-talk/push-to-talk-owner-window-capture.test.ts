import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, aTimeout, html, waitUntil } from '@open-wc/testing';
import '../../lr-push-to-talk.js';
import '../../lr-live-region.js';
import type { LyraPushToTalk } from '../../lr-push-to-talk.js';
import {
  FakeStream,
  FakeMediaRecorder,
  DelayedStopMediaRecorder,
  FakeAnalyserNode,
  stubSuccessfulCapture,
  stubControlledCaptures,
  trigger,
} from '../../../../test/push-to-talk-fixtures.js';

// -- Defaults ----------------------------------------------------------

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('fa-u-nu-arab', ['pushToTalkHold', 'pushToTalkUnsupported']);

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

    // Held until the restore: WebKit drops an unreferenced MediaDevices wrapper and the stub with it.
    const devices = frameWindow.navigator.mediaDevices;
    const originalGetUserMedia = devices.getUserMedia;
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
      devices.getUserMedia = (async () => {
        getUserMediaCalls++;
        return stream as unknown as MediaStream;
      }) as typeof devices.getUserMedia;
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
      devices.getUserMedia = originalGetUserMedia;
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
    // Held until the restore: WebKit drops an unreferenced MediaDevices wrapper and the stub with it.
    const devices = navigator.mediaDevices;
    const originalGetUserMedia = devices.getUserMedia;
    const originalMediaRecorder = window.MediaRecorder;
    const stream = new FakeStream();
    let resolvePermission!: (stream: MediaStream) => void;
    devices.getUserMedia = (() =>
      new Promise<MediaStream>((resolve) => {
        resolvePermission = resolve;
      })) as typeof devices.getUserMedia;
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
      devices.getUserMedia = originalGetUserMedia;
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
    // Held until the restore: WebKit drops an unreferenced MediaDevices wrapper and the stub with it.
    const devices = frameWindow.navigator.mediaDevices;
    const originalGetUserMedia = devices.getUserMedia;
    const originalMediaRecorder = runtime.MediaRecorder;
    runtime.MediaRecorder =
      FakeMediaRecorder as unknown as typeof MediaRecorder;
    devices.getUserMedia = (async () => {
      throw new frameWindow.DOMException("denied", "NotAllowedError");
    }) as typeof devices.getUserMedia;
    try {
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(await el.start()).to.be.false;
      expect(el.state).to.equal("denied");
    } finally {
      el.remove();
      devices.getUserMedia = originalGetUserMedia;
      runtime.MediaRecorder = originalMediaRecorder;
      iframe.remove();
    }
  });
});
