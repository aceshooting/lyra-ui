import type { LyraPushToTalk } from '../src/components/lr-push-to-talk.js';

// -- Fakes for getUserMedia / MediaRecorder / AudioContext -----------------
// No `sinon` in this repo -- plain manual monkey-patching (save the real
// global, assign a fake, restore in `finally`) is the established pattern,
// see src/internal/motion.test.ts's window.matchMedia stub.

export class FakeTrack {
  stopped = false;
  stopCalls = 0;
  stop(): void {
    this.stopCalls++;
    this.stopped = true;
  }
}

export class FakeStream {
  private tracks = [new FakeTrack()];
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
}

export class FakeMediaRecorder extends EventTarget {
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

export class DelayedStopMediaRecorder extends FakeMediaRecorder {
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

export class FakeAnalyserNode {
  fftSize = 256;
  frequencyBinCount = 128;
  getByteTimeDomainData(arr: Uint8Array): void {
    arr.fill(220); // a loud, non-silent signal
  }
}

export class FakeAudioContext {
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

export function stubSuccessfulCapture(): () => void {
  // Retain the same MediaDevices wrapper through teardown. Losing it between
  // pointer commands can leave WebKit calling the native method instead.
  const devices = navigator.mediaDevices;
  const originalGetUserMedia = devices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  const originalAudioContext = window.AudioContext;
  devices.getUserMedia = (async () =>
    new FakeStream() as unknown as MediaStream) as typeof devices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  (window as unknown as { AudioContext: unknown }).AudioContext =
    FakeAudioContext;
  return () => {
    devices.getUserMedia = originalGetUserMedia;
    window.MediaRecorder = originalMediaRecorder;
    (window as unknown as { AudioContext: unknown }).AudioContext =
      originalAudioContext;
  };
}

/** Stubs getUserMedia with a promise the test controls, to simulate a still-pending permission
 *  prompt (state === 'requesting') and exercise release-while-requesting handling. */
export function stubDeferredCapture(): {
  restore: () => void;
  resolve: () => void;
  stream: FakeStream;
} {
  const devices = navigator.mediaDevices;
  const original = devices.getUserMedia;
  const originalMediaRecorder = window.MediaRecorder;
  const stream = new FakeStream();
  let resolveFn: () => void = () => {};
  devices.getUserMedia = (() =>
    new Promise<MediaStream>((resolve) => {
      resolveFn = () => resolve(stream as unknown as MediaStream);
    })) as typeof devices.getUserMedia;
  window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  return {
    restore: () => {
      devices.getUserMedia = original;
      window.MediaRecorder = originalMediaRecorder;
    },
    resolve: () => resolveFn(),
    stream,
  };
}

/** A queue of browser-owned permission promises. Keeping every stream visible lets the lifecycle
 * tests prove that a stale settlement is stopped, rather than merely observing a state change. */
export function stubControlledCaptures(owner: Window = window): {
  restore: () => void;
  requestCount: () => number;
  resolve: (index: number) => void;
  reject: (index: number, error: Error) => void;
  streamAt: (index: number) => FakeStream;
} {
  const devices = owner.navigator.mediaDevices;
  const originalGetUserMedia = devices.getUserMedia;
  const runtime = owner as unknown as { MediaRecorder: typeof MediaRecorder };
  const originalMediaRecorder = runtime.MediaRecorder;
  const requests: Array<{
    stream: FakeStream;
    resolve: (stream: MediaStream) => void;
    reject: (error: Error) => void;
  }> = [];
  devices.getUserMedia = (() =>
    new Promise<MediaStream>((resolve, reject) => {
      const stream = new FakeStream();
      requests.push({ stream, resolve, reject });
    })) as typeof devices.getUserMedia;
  runtime.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
  return {
    restore: () => {
      devices.getUserMedia = originalGetUserMedia;
      runtime.MediaRecorder = originalMediaRecorder;
    },
    requestCount: () => requests.length,
    resolve: (index: number) => requests[index]!.resolve(requests[index]!.stream as unknown as MediaStream),
    reject: (index: number, error: Error) => requests[index]!.reject(error),
    streamAt: (index: number) => requests[index]!.stream,
  };
}

export function trigger(el: LyraPushToTalk): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}
