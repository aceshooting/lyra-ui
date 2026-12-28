import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, aTimeout, html, waitUntil } from '@open-wc/testing';
import '../../lr-push-to-talk.js';
import '../../lr-live-region.js';
import type { LyraPushToTalk } from '../../lr-push-to-talk.js';
import {
  FakeStream,
  FakeMediaRecorder,
  DelayedStopMediaRecorder,
  stubSuccessfulCapture,
  stubDeferredCapture,
  stubControlledCaptures,
  trigger,
} from '../../../../test/push-to-talk-fixtures.js';

// -- Defaults ----------------------------------------------------------

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('fa-u-nu-arab', ['pushToTalkHold', 'pushToTalkUnsupported']);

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

it('routes Escape from a pointer hold started with focus in another field', async () => {
  const capture = stubControlledCaptures();
  try {
    const wrapper = await fixture(html`<div><input><lr-push-to-talk></lr-push-to-talk></div>`);
    const el = wrapper.querySelector('lr-push-to-talk')!;
    await el.updateComplete;
    const events: string[] = [];
    for (const name of ['lr-record-cancel', 'lr-record-stop']) el.addEventListener(name, () => events.push(name));
    const field = wrapper.querySelector('input')!;
    const button = trigger(el);
    await focusByKeyboard(field);
    await hoverUntilMatched(button, 'The recording trigger did not receive the pointer');
    expect(document.activeElement === field).to.equal(true);
    const pressed = oneEvent(button, 'pointerdown');
    await sendMouse({ type: 'down' });
    await pressed;
    expect(el.shadowRoot!.activeElement === button).to.equal(true);
    expect(capture.requestCount()).to.equal(1);
    expect(el.state).to.equal('requesting');
    const started = oneEvent(el, 'lr-record-start');
    capture.resolve(0);
    await started;
    expect(el.state).to.equal('recording');
    await sendKeys({ press: 'Escape' });
    await sendMouse({ type: 'up' });
    await waitUntil(() => el.state === 'idle');
    expect(events).to.deep.equal(['lr-record-cancel']);
  } finally {
    await resetMouse();
    capture.restore();
  }
});

it('does not start a hold when a focus listener disables the trigger', async () => {
  const restore = stubSuccessfulCapture();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    const button = trigger(el);
    button.addEventListener('focus', () => { el.disabled = true; }, { once: true });
    button.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1 }));
    expect(el.disabled).to.equal(true);
    expect(el.state).to.equal('idle');
  } finally {
    restore();
  }
});

it('starts no recording when the trigger loses focus right after the permission was granted', async () => {
  const capture = stubControlledCaptures();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    let starts = 0;
    el.addEventListener('lr-record-start', () => starts++);
    trigger(el).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1 }));
    await el.updateComplete;
    capture.resolve(0);
    el.blur();
    await waitUntil(() => el.state === 'idle');
    expect(starts).to.equal(0);
    expect(el.stream).to.equal(null);
  } finally {
    capture.restore();
  }
});

it('hands a pending permission to a press that follows a blur in the same task', async () => {
  const capture = stubControlledCaptures();
  try {
    const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
    trigger(el).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1 }));
    await el.updateComplete;
    el.blur();
    trigger(el).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2 }));
    const started = oneEvent(el, 'lr-record-start');
    capture.resolve(0);
    await started;
    expect(capture.requestCount()).to.equal(1);
    const stopped = oneEvent(el, 'lr-record-stop');
    trigger(el).dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 }));
    await stopped;
    expect(el.state).to.equal('idle');
  } finally {
    capture.restore();
  }
});
