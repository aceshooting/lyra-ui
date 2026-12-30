import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { FakeAudioContext } from '../../../../test/push-to-talk-fixtures.js';
import '../../lr-push-to-talk.js';
import type { LyraPushToTalk } from '../../lr-push-to-talk.js';

class CaptureTrack {
  stopCalls = 0;
  stop(): void { this.stopCalls++; }
}

class CaptureStream {
  readonly track = new CaptureTrack();
  getTracks(): MediaStreamTrack[] { return [this.track as unknown as MediaStreamTrack]; }
}

function stubCapture() {
  const mediaDevices = navigator.mediaDevices;
  const permissionDescriptor = Object.getOwnPropertyDescriptor(mediaDevices, 'getUserMedia');
  const recorderDescriptor = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
  const streams: CaptureStream[] = [];
  const recorders: CaptureRecorder[] = [];

  class CaptureRecorder {
    static isTypeSupported(type: string): boolean { return type === 'audio/webm;codecs=opus'; }
    readonly mimeType = 'audio/webm;codecs=opus';
    state: RecordingState = 'inactive';
    ondataavailable: ((event: BlobEvent) => void) | null = null;
    onstop: ((event: Event) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    stopCalls = 0;

    constructor(_stream: MediaStream, _options?: MediaRecorderOptions) { recorders.push(this); }
    start(_timeslice?: number): void { this.state = 'recording'; }
    stop(): void {
      if (this.state === 'inactive') throw new DOMException('Recorder is already stopped', 'InvalidStateError');
      this.stopCalls++;
      this.state = 'inactive';
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) } as BlobEvent);
        this.onstop?.(new Event('stop'));
      });
    }
  }

  Object.defineProperty(mediaDevices, 'getUserMedia', {
    configurable: true,
    writable: true,
    value: async (): Promise<MediaStream> => {
      const stream = new CaptureStream();
      streams.push(stream);
      return stream as unknown as MediaStream;
    },
  });
  Object.defineProperty(window, 'MediaRecorder', { configurable: true, writable: true, value: CaptureRecorder });
  return {
    streams,
    recorders,
    restore(): void {
      if (permissionDescriptor) Object.defineProperty(mediaDevices, 'getUserMedia', permissionDescriptor);
      else Reflect.deleteProperty(mediaDevices, 'getUserMedia');
      if (recorderDescriptor) Object.defineProperty(window, 'MediaRecorder', recorderDescriptor);
      else Reflect.deleteProperty(window, 'MediaRecorder');
    },
  };
}

async function expectFreshTake(element: LyraPushToTalk, capture: ReturnType<typeof stubCapture>): Promise<void> {
  const previousRequests = capture.streams.length;
  const previousRecorders = capture.recorders.length;
  const started = oneEvent(element, 'lr-record-start');
  expect(await element.start()).to.equal(true);
  await started;
  expect(element.state).to.equal('recording');
  expect(capture.streams.length).to.equal(previousRequests + 1);
  expect(capture.recorders.length).to.equal(previousRecorders + 1);
  expect(element.stream === (capture.streams.at(-1) as unknown as MediaStream)).to.equal(true);
  expect(capture.streams.at(-1)!.track.stopCalls).to.equal(0);
  const stopped = oneEvent(element, 'lr-record-stop');
  element.stop();
  const event = await stopped;
  expect((event.detail.blob as Blob).size).to.be.greaterThan(0);
  expect(element.state).to.equal('idle');
  expect(element.stream === null).to.equal(true);
  expect(capture.streams.at(-1)!.track.stopCalls).to.equal(1);
  expect(capture.recorders.at(-1)!.stopCalls).to.equal(1);
}

describe('push-to-talk lifecycle changes during state notifications', () => {
  for (const retirement of ['cancel', 'remove'] as const) {
    it(`does not begin a permission request after ${retirement} during the requesting notification`, async () => {
      const capture = stubCapture();
      let element: LyraPushToTalk | undefined;
      try {
        const wrapper = await fixture<HTMLDivElement>(html`<div><lr-push-to-talk></lr-push-to-talk></div>`);
        element = wrapper.querySelector<LyraPushToTalk>('lr-push-to-talk')!;
        await element.updateComplete;
        const host = element;
        let retired = 0;
        let starts = 0;
        let stops = 0;
        let errors = 0;
        host.addEventListener('lr-record-start', () => { starts++; });
        host.addEventListener('lr-record-stop', () => { stops++; });
        host.addEventListener('lr-record-error', () => { errors++; });
        host.addEventListener('lr-record-state-change', event => {
          if (event.detail.state !== 'requesting') return;
          retired++;
          if (retirement === 'cancel') host.cancel();
          else host.remove();
        }, { once: true });

        expect(await host.start()).to.equal(false);
        expect(retired).to.equal(1);
        expect(host.state).to.equal('idle');
        expect(host.stream === null).to.equal(true);
        expect(capture.streams.length, 'retirement precedes the first permission request').to.equal(0);
        expect(capture.recorders.length).to.equal(0);
        expect({ starts, stops, errors }).to.deep.equal({ starts: 0, stops: 0, errors: 0 });

        if (!host.isConnected) wrapper.append(host);
        await host.updateComplete;
        await expectFreshTake(host, capture);
        expect({ starts, stops, errors }).to.deep.equal({ starts: 1, stops: 1, errors: 0 });
      } finally {
        element?.remove();
        await Promise.resolve();
        capture.restore();
      }
    });
  }

  it('does not publish an obsolete record-start after removal during the recording notification', async () => {
    const capture = stubCapture();
    let element: LyraPushToTalk | undefined;
    try {
      const wrapper = await fixture<HTMLDivElement>(html`<div><lr-push-to-talk></lr-push-to-talk></div>`);
      element = wrapper.querySelector<LyraPushToTalk>('lr-push-to-talk')!;
      await element.updateComplete;
      const host = element;
      let retired = 0;
      let starts = 0;
      let obsoleteStarts = 0;
      let stops = 0;
      let errors = 0;
      host.addEventListener('lr-record-start', () => {
        starts++;
        if (!host.isConnected) obsoleteStarts++;
      });
      host.addEventListener('lr-record-stop', () => { stops++; });
      host.addEventListener('lr-record-error', () => { errors++; });
      const retire = (event: CustomEvent<{ state: string }>): void => {
        if (event.detail.state !== 'recording') return;
        host.removeEventListener('lr-record-state-change', retire);
        retired++;
        host.remove();
      };
      host.addEventListener('lr-record-state-change', retire);

      await host.start();
      expect(retired).to.equal(1);
      expect(host.isConnected).to.equal(false);
      expect(capture.streams.length).to.equal(1);
      expect(capture.recorders.length).to.equal(1);
      await waitUntil(() => host.state === 'idle' && capture.streams[0]!.track.stopCalls === 1,
        'the disconnected take releases its stream after the recorder stops');
      expect(capture.recorders[0]!.stopCalls).to.equal(1);
      expect(host.stream === null).to.equal(true);
      expect({ starts, obsoleteStarts, stops, errors }).to.deep.equal({ starts: 0, obsoleteStarts: 0, stops: 0, errors: 0 });

      wrapper.append(host);
      await host.updateComplete;
      await expectFreshTake(host, capture);
      expect({ starts, obsoleteStarts, stops, errors }).to.deep.equal({ starts: 1, obsoleteStarts: 0, stops: 1, errors: 0 });
      expect(capture.streams[0]!.track.stopCalls).to.equal(1);
    } finally {
      element?.remove();
      await Promise.resolve();
      capture.restore();
    }
  });

  for (const terminalAction of ['cancel', 'stop', 'disable', 'brief disable'] as const) {
    it(`does not publish an obsolete record-start after ${terminalAction} during the recording notification`, async () => {
      const capture = stubCapture();
      let element: LyraPushToTalk | undefined;
      try {
        element = await fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);
        await element.updateComplete;
        const host = element;
        let retired = 0;
        let starts = 0;
        let stops = 0;
        let cancellations = 0;
        let errors = 0;
        host.addEventListener('lr-record-start', () => { starts++; });
        host.addEventListener('lr-record-stop', () => { stops++; });
        host.addEventListener('lr-record-cancel', () => { cancellations++; });
        host.addEventListener('lr-record-error', () => { errors++; });
        const retire = (event: CustomEvent<{ state: string }>): void => {
          if (event.detail.state !== 'recording') return;
          host.removeEventListener('lr-record-state-change', retire);
          retired++;
          if (terminalAction === 'cancel' || terminalAction === 'stop') {
            host[terminalAction]();
          } else {
            if (terminalAction === 'brief disable') queueMicrotask(() => { host.disabled = false; });
            host.disabled = true;
          }
        };
        host.addEventListener('lr-record-state-change', retire);
        const terminal = oneEvent(host, terminalAction === 'stop' ? 'lr-record-stop' : 'lr-record-cancel');

        await host.start();
        await host.updateComplete;
        if (terminalAction === 'brief disable') {
          expect(host.disabled).to.equal(false);
          expect(capture.recorders[0]!.stopCalls).to.equal(1);
        }
        const event = await terminal;
        expect(retired).to.equal(1);
        expect(host.isConnected).to.equal(true);
        expect(host.state).to.equal('idle');
        expect(host.stream === null).to.equal(true);
        expect(capture.streams.length).to.equal(1);
        expect(capture.recorders.length).to.equal(1);
        expect(capture.streams[0]!.track.stopCalls).to.equal(1);
        expect(capture.recorders[0]!.stopCalls).to.equal(1);
        expect({ starts, stops, cancellations, errors }).to.deep.equal({
          starts: 0,
          stops: terminalAction === 'stop' ? 1 : 0,
          cancellations: terminalAction === 'stop' ? 0 : 1,
          errors: 0,
        });
        if (terminalAction !== 'stop') {
          expect(event.detail).to.equal(null);
        } else {
          expect(await (event.detail.blob as Blob).text()).to.equal('voice');
          expect(event.detail.durationMs).to.be.at.least(0);
        }

        host.disabled = false;
        await host.updateComplete;
        await expectFreshTake(host, capture);
        expect({ starts, stops, cancellations, errors }).to.deep.equal({
          starts: 1,
          stops: terminalAction === 'stop' ? 2 : 1,
          cancellations: terminalAction === 'stop' ? 0 : 1,
          errors: 0,
        });
        expect(capture.streams[0]!.track.stopCalls).to.equal(1);
        expect(capture.recorders[0]!.stopCalls).to.equal(1);
      } finally {
        element?.remove();
        await Promise.resolve();
        capture.restore();
      }
    });
  }
});

it('keeps a keyboard hold recording until the same activation key is released', async () => {
  const capture = stubCapture();
  let element: LyraPushToTalk | undefined;
  try {
    element = await fixture<LyraPushToTalk>(html`<lr-push-to-talk mode="hold"></lr-push-to-talk>`);
    const host = element;
    const trigger = host.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    const key = (type: 'keydown' | 'keyup', value: string) => {
      const event = new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true });
      trigger.dispatchEvent(event);
      return event;
    };
    const started = oneEvent(host, 'lr-record-start');
    expect(key('keydown', ' ').defaultPrevented).to.equal(true);
    await started;
    expect(key('keyup', 'Enter').defaultPrevented).to.equal(false);
    expect(host.state).to.equal('recording');
    expect(capture.recorders[0]!.stopCalls).to.equal(0);
    const stopped = oneEvent(host, 'lr-record-stop');
    expect(key('keyup', ' ').defaultPrevented).to.equal(true);
    await stopped;
    host.stop();
    expect(capture.recorders[0]!.stopCalls).to.equal(1);
    expect(capture.streams[0]!.track.stopCalls).to.equal(1);
  } finally {
    element?.remove();
    capture.restore();
  }
});

describe('push-to-talk level sampling guards', () => {
  it('emits finite level 0 when the analyser reports zero frequency bins', async () => {
    const capture = stubCapture();
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    let element: LyraPushToTalk | undefined;
    try {
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        writable: true,
        value: class {
          resume(): Promise<void> { return Promise.resolve(); }
          close(): Promise<void> { return Promise.resolve(); }
          createMediaStreamSource(): { connect(): void } { return { connect(): void {} }; }
          createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData(): void } {
            return { fftSize: 256, frequencyBinCount: 0, getByteTimeDomainData(): void {} };
          }
        },
      });
      element = await fixture<LyraPushToTalk>(html`<lr-push-to-talk level-events></lr-push-to-talk>`);
      const levels: number[] = [];
      element.addEventListener('lr-level', (event) => levels.push(event.detail.level));
      expect(await element.start()).to.equal(true);
      expect(levels.length).to.be.greaterThan(0);
      expect(levels[0]).to.equal(0);
      element.stop();
    } finally {
      element?.remove();
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
      else Reflect.deleteProperty(window, 'AudioContext');
      capture.restore();
    }
  });

  it('cancels a settled recording when a level listener briefly disables capture', async () => {
    const capture = stubCapture();
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    let element: LyraPushToTalk | undefined;
    try {
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        writable: true,
        value: FakeAudioContext,
      });
      const host = await fixture<LyraPushToTalk>(html`<lr-push-to-talk level-events></lr-push-to-talk>`);
      element = host;
      const cancellations: boolean[] = [];
      const stops: boolean[] = [];
      let levels = 0;
      host.addEventListener('lr-record-cancel', () => cancellations.push(true));
      host.addEventListener('lr-record-stop', () => stops.push(true));
      host.addEventListener('lr-level', () => {
        if (++levels !== 2) return;
        queueMicrotask(() => { host.disabled = false; });
        host.disabled = true;
      });

      expect(await host.start()).to.equal(true);
      await host.updateComplete;
      expect(host.state).to.equal('recording');
      await waitUntil(() => levels >= 2, 'the settled take samples a second audio level');
      await host.updateComplete;

      expect(host.disabled).to.equal(false);
      expect(capture.recorders[0]!.stopCalls).to.equal(1);
      expect(capture.streams[0]!.track.stopCalls).to.equal(1);
      expect(host.state).to.equal('idle');
      expect(levels).to.equal(2);
      expect(cancellations).to.deep.equal([true]);
      expect(stops).to.deep.equal([]);

      await expectFreshTake(host, capture);
    } finally {
      element?.remove();
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
      else Reflect.deleteProperty(window, 'AudioContext');
      capture.restore();
    }
  });

  for (const action of ['stop', 'remove', 'disable'] as const) {
    it(`does not schedule another animation frame after an lr-level listener requests ${action}`, async () => {
      const capture = stubCapture();
      const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
      const originalRaf = window.requestAnimationFrame;
      let element: LyraPushToTalk | undefined;
      let rafCalls = 0;
      try {
        Object.defineProperty(window, 'AudioContext', {
          configurable: true,
          writable: true,
          value: class {
            resume(): Promise<void> { return Promise.resolve(); }
            close(): Promise<void> { return Promise.resolve(); }
            createMediaStreamSource(): { connect(): void } { return { connect(): void {} }; }
            createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData(data: Uint8Array): void } {
              return {
                fftSize: 256,
                frequencyBinCount: 4,
                getByteTimeDomainData(data: Uint8Array): void { data.fill(200); },
              };
            }
          },
        });
        element = await fixture<LyraPushToTalk>(html`<lr-push-to-talk level-events></lr-push-to-talk>`);
        const host = element;
        let levels = 0;
        host.addEventListener('lr-level', () => {
          levels += 1;
          if (action === 'stop') host.stop();
          else if (action === 'remove') host.remove();
          else host.disabled = true;
        }, { once: true });
        window.requestAnimationFrame = ((cb: FrameRequestCallback): number => {
          rafCalls += 1;
          return originalRaf.call(window, cb);
        }) as typeof window.requestAnimationFrame;
        expect(await host.start()).to.equal(true);
        expect(levels).to.equal(1);
        expect(rafCalls).to.equal(0);
      } finally {
        window.requestAnimationFrame = originalRaf;
        element?.remove();
        if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
        else Reflect.deleteProperty(window, 'AudioContext');
        capture.restore();
      }
    });
  }
});
