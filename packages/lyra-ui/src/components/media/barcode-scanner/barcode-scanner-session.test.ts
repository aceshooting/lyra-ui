import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../localization.js';
import '../../lr-barcode-scanner.js';
import type { LyraBarcodeScanner } from '../../lr-barcode-scanner.js';

type Facing = 'environment' | 'user';

/** A camera track that can end on its own, as a real one does when it is unplugged. */
class FakeTrack extends EventTarget {
  readonly kind = 'video';
  readonly label = '';
  readyState = 'live';
  constructor(readonly deviceId: string, readonly facingMode: Facing) { super(); }
  stop(): void { this.readyState = 'ended'; }
  getSettings(): MediaTrackSettings { return { deviceId: this.deviceId, facingMode: this.facingMode }; }
  getCapabilities(): MediaTrackCapabilities { return {}; }
}

interface Cameras {
  readonly tracks: FakeTrack[];
  readonly requests: MediaTrackConstraints[];
  enumerate: () => Promise<MediaDeviceInfo[]>;
}

const device = (deviceId: string): MediaDeviceInfo => ({ kind: 'videoinput', deviceId, label: '' }) as MediaDeviceInfo;

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

function installCameras(deny = false): Cameras {
  const cameras: Cameras = { tracks: [], requests: [], enumerate: async () => [device('back'), device('front')] };
  const own = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () => cameras.enumerate(),
      getUserMedia: async (constraints: MediaStreamConstraints) => {
        const video = constraints.video as MediaTrackConstraints;
        cameras.requests.push(video);
        if (deny) throw new DOMException('denied', 'NotAllowedError');
        const id = (video.deviceId as { exact?: string } | undefined)?.exact;
        const user = id ? id === 'front' : JSON.stringify(video.facingMode).includes('user');
        const track = new FakeTrack(user ? 'front' : 'back', user ? 'user' : 'environment');
        cameras.tracks.push(track);
        return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
      },
    },
  });
  restore = () => {
    if (own) Object.defineProperty(navigator, 'mediaDevices', own);
    else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  };
  return cameras;
}

async function mount(): Promise<LyraBarcodeScanner> {
  const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
  el.decoder = () => [];
  return el;
}

describe('lr-barcode-scanner camera sessions', () => {
  it('ends the session with a camera error when the camera stops, and forgets that camera', async () => {
    const cameras = installCameras();
    const el = await mount();
    expect(await el.start('front')).to.equal(true);
    const codes: string[] = [];
    el.addEventListener('lr-error', (event) => codes.push(event.detail.code));
    cameras.tracks[0]!.dispatchEvent(new Event('ended'));
    expect(codes).to.deep.equal(['camera-error']);
    expect([el.state, el.active, el.activeDeviceId]).to.deep.equal(['error', false, '']);
    await el.updateComplete;
    expect(el.state).to.equal('error');

    expect(await el.start()).to.equal(true);
    expect(cameras.requests.at(-1)!.deviceId).to.equal(undefined);
    el.stop();
    // A track that was released on purpose reports nothing.
    cameras.tracks.at(-1)!.dispatchEvent(new Event('ended'));
    expect(codes).to.have.length(1);
    expect(el.state).to.equal('idle');
  });

  for (const mode of ['stopped', 'paused'] as const) {
    it(`opens the camera of a facing set while ${mode}`, async () => {
      const cameras = installCameras();
      const el = await mount();
      await el.start();
      expect(el.activeDeviceId).to.equal('back');
      if (mode === 'stopped') el.stop();
      else el.pause();
      await el.updateComplete;
      el.facing = 'user';
      if (mode === 'stopped') await el.start();
      else {
        await el.updateComplete;
        await el.resume();
      }
      expect(cameras.requests.at(-1)!.deviceId).to.equal(undefined);
      expect(JSON.stringify(cameras.requests.at(-1)!.facingMode)).to.include('user');
      expect([el.facing, el.activeDeviceId]).to.deep.equal(['user', 'front']);

      // Without a new facing, the same camera is opened again.
      el.stop();
      await el.start();
      expect(cameras.requests.at(-1)!.deviceId).to.deep.equal({ exact: 'front' });
      el.stop();
    });
  }

  it('leaves the error state when an image is decoded after the camera was refused', async () => {
    installCameras(true);
    const el = await mount();
    await el.start();
    expect(el.state).to.equal('error');
    el.decoder = () => [{ value: 'A1', format: 'code_128' }];
    const states: string[] = [];
    el.addEventListener('lr-state-change', (event) => states.push(event.detail.state));
    await el.scanImage(document.createElement('canvas'));
    expect([el.state, el.errorCode]).to.deep.equal(['idle', null]);
    expect(states).to.deep.equal(['idle']);
    expect(el.matches(':state(error)')).to.equal(false);
  });

  it('clears an image error with the next live detection', async () => {
    installCameras();
    const el = await mount();
    el.scanIntervalMs = 50;
    await el.start();
    el.decoder = () => { throw new Error('unreadable image'); };
    // The image is decoded in this task, before the next live frame.
    const failed = el.scanImage(document.createElement('canvas'));
    el.decoder = () => [];
    await failed;
    expect([el.state, el.errorCode]).to.deep.equal(['scanning', 'decode-failed']);
    el.decoder = () => [{ value: 'B2', format: 'qr_code' }];
    await waitUntil(() => el.lastDetection?.value === 'B2', 'live detection');
    expect(el.errorCode).to.equal(null);
    el.stop();
  });

  it('keeps the newer camera when an older start finishes late', async () => {
    const cameras = installCameras();
    const el = await mount();
    let release!: () => void;
    const devices = cameras.enumerate;
    cameras.enumerate = () => new Promise((resolve) => { release = () => resolve([device('back')]); });
    const first = el.start('back');
    await waitUntil(() => release !== undefined, 'first start lists the cameras');
    cameras.enumerate = devices;
    expect(await el.start('front')).to.equal(true);
    release();
    expect(await first).to.equal(false);
    expect(cameras.tracks.map((track) => [track.deviceId, track.readyState])).to.deep.equal([['back', 'ended'], ['front', 'live']]);
    expect(el.state).to.equal('scanning');
    el.stop();
  });

  it('stops the camera when it is paused in the same task as its start', async () => {
    const cameras = installCameras();
    const el = await mount();
    const started = el.start();
    el.paused = true;
    await started;
    await waitUntil(() => el.state === 'paused', 'paused');
    expect(cameras.tracks.every((track) => track.readyState === 'ended')).to.equal(true);
  });

  it('waits for the first camera frame before it calls a custom decoder', async () => {
    const cameras = installCameras();
    const el = await mount();
    let calls = 0;
    el.decoder = async () => { calls += 1; return []; };
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
    await el.start();
    expect(el.state).to.equal('scanning');
    await new Promise((resolve) => setTimeout(resolve, 90));
    expect([calls, el.state, cameras.tracks.length]).to.deep.equal([0, 'scanning', 0]);
    el.stop();
  });

  it('reads a file of another window, and ends an earlier failure when an image holds no barcode', async () => {
    const el = await mount();
    const canvas = document.createElement('canvas');
    el.decoder = async () => { throw new Error('broken'); };
    await el.scanImage(canvas);
    expect([el.state, el.errorCode]).to.deep.equal(['error', 'decode-failed']);
    let decoded: unknown;
    el.decoder = async (source) => { decoded = source; return []; };
    await el.scanImage(canvas);
    expect([el.state, el.errorCode]).to.deep.equal(['idle', null]);
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Other window"></iframe>`);
    const png = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)));
    const { Blob: OtherBlob } = frame.contentWindow as unknown as typeof globalThis;
    await el.scanImage(new OtherBlob([await png.arrayBuffer()], { type: 'image/png' }));
    expect((decoded as Element | undefined)?.localName).to.equal('img');
  });

  it('does not run a pending detector of the window it left', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Other window"></iframe>`);
    const used: string[] = [];
    let release = (): void => {};
    const install = (view: object, name: string, supported: () => Promise<string[]>): (() => void) => {
      const own = Object.getOwnPropertyDescriptor(view, 'BarcodeDetector');
      class Detector {
        static getSupportedFormats = supported;
        async detect(): Promise<unknown[]> { used.push(name); return []; }
      }
      Object.defineProperty(view, 'BarcodeDetector', { configurable: true, value: Detector });
      return () => { if (own) Object.defineProperty(view, 'BarcodeDetector', own); else Reflect.deleteProperty(view, 'BarcodeDetector'); };
    };
    const undo = [
      install(window, 'old', () => new Promise((resolve) => { release = () => resolve(['qr_code']); })),
      install(frame.contentWindow!, 'new', async () => ['qr_code']),
    ];
    const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
    try {
      el.formats = ['qr_code'];
      const first = el.scanImage(document.createElement('canvas'));
      frame.contentDocument!.body.append(el);
      release();
      expect(await first).to.have.length(0);
      expect(used).to.deep.equal([]);
      await el.scanImage(document.createElement('canvas'));
      expect(used).to.deep.equal(['new']);
    } finally {
      el.remove();
      for (const restoreDetector of undo) restoreDetector();
    }
  });

  it('makes a new detector in the window it moved to after a scan', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Other window"></iframe>`);
    const used: string[] = [];
    const undo = ([[window, 'old'], [frame.contentWindow!, 'new']] as const).map(([view, name]) => {
      const own = Object.getOwnPropertyDescriptor(view, 'BarcodeDetector');
      class Detector {
        static getSupportedFormats = async (): Promise<string[]> => ['qr_code'];
        async detect(): Promise<unknown[]> { used.push(name); return []; }
      }
      Object.defineProperty(view, 'BarcodeDetector', { configurable: true, value: Detector });
      return () => { if (own) Object.defineProperty(view, 'BarcodeDetector', own); else Reflect.deleteProperty(view, 'BarcodeDetector'); };
    });
    const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
    try {
      el.formats = ['qr_code'];
      await el.scanImage(document.createElement('canvas'));
      frame.contentDocument!.body.append(el);
      await el.scanImage(document.createElement('canvas'));
      expect(used).to.deep.equal(['old', 'new']);
    } finally {
      el.remove();
      for (const restoreDetector of undo) restoreDetector();
    }
  });

  it('starts once it has a window when it was started without one', async () => {
    const cameras = installCameras();
    const el = await mount();
    const parent = el.parentElement!;
    document.implementation.createHTMLDocument('').body.append(el);
    expect(await el.start()).to.equal(false);
    expect([el.active, el.paused, el.state, cameras.requests.length]).to.deep.equal([true, false, 'idle', 0]);
    parent.append(el);
    await waitUntil(() => el.state === 'scanning', 'the session starts in the new window');
    el.stop();
  });

  it('keeps a name for its region when the label is blank', async () => {
    const el = await mount();
    el.label = '  ';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(LYRA_DEFAULT_STRINGS.barcodeScannerLabel);
  });

  it('ends a drag that started before the file fallback was switched off', async () => {
    const el = await mount();
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
    const drag = (type: string): void => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['x'], 'x.png'));
      viewport.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    };
    drag('dragenter');
    await el.updateComplete;
    expect(viewport.hasAttribute('data-dragging')).to.equal(true);
    expect(el.matches(':state(dragging)')).to.equal(true);
    el.withoutFileFallback = true;
    await el.updateComplete;
    expect(viewport.hasAttribute('data-dragging')).to.equal(false);
    expect(el.matches(':state(dragging)')).to.equal(false);
    el.withoutFileFallback = false;
    await el.updateComplete;
    drag('dragenter');
    drag('dragleave');
    await el.updateComplete;
    expect(viewport.hasAttribute('data-dragging')).to.equal(false);
  });

  it('groups its controls and numbers unnamed cameras in the reader\'s digits', async () => {
    installCameras();
    const el = await mount();
    registerLyraLocale('ar-EG', { ...LYRA_DEFAULT_STRINGS });
    el.lang = 'ar-EG';
    await el.start();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="toolbar"]')!.getAttribute('role')).to.equal('group');
    const names = [...el.shadowRoot!.querySelectorAll('[part="camera-select"] option')].map((option) => option.textContent);
    expect(names.map((name) => name!.match(/\p{Nd}+/u)?.[0])).to.deep.equal(['\u0661', '\u0662']);
    await expect(el).to.be.accessible();
    el.stop();
  });
});

describe('lr-barcode-scanner listeners that end the scan', () => {
  const CODES = [{ value: 'first', format: 'qr_code' }, { value: 'second', format: 'qr_code' }];
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
  const canvas = (): HTMLCanvasElement => document.createElement('canvas');

  async function mountWithCodes(onFirst?: (el: LyraBarcodeScanner) => void): Promise<{ el: LyraBarcodeScanner; seen: string[] }> {
    const el = await mount();
    el.scanIntervalMs = 50;
    el.decoder = () => CODES;
    const seen: string[] = [];
    el.addEventListener('lr-detect', (event) => {
      seen.push(event.detail.value);
      if (seen.length === 1) onFirst?.(el);
    });
    return { el, seen };
  }

  it('reports every code of an image and of a frame when no listener interferes', async () => {
    installCameras();
    const { el, seen } = await mountWithCodes();
    expect((await el.scanImage(canvas())).map((code) => code.value)).to.deep.equal(['first', 'second']);
    seen.length = 0;
    await el.start();
    await waitUntil(() => seen.length === 2);
    expect(el.lastDetection?.value).to.equal('second');
    el.stop();
  });

  for (const [name, end] of [
    ['stop()', (el: LyraBarcodeScanner) => el.stop()],
    ['removal', (el: LyraBarcodeScanner) => el.remove()],
  ] as const) {
    it(`reports no further code of an image after ${name} from lr-detect`, async () => {
      const { el, seen } = await mountWithCodes(end);
      expect((await el.scanImage(canvas())).length).to.equal(0);
      expect(seen).to.deep.equal(['first']);
      expect(el.lastDetection).to.equal(null);
    });
  }

  it('reports no further code of an image that a listener replaced', async () => {
    let replacement: Promise<readonly unknown[]> | undefined;
    const { el, seen } = await mountWithCodes((scanner) => {
      scanner.decoder = () => [{ value: 'other', format: 'qr_code' }];
      replacement = scanner.scanImage(canvas());
    });
    expect((await el.scanImage(canvas())).length).to.equal(0);
    expect((await replacement!).length).to.equal(1);
    expect(seen).to.deep.equal(['first', 'other']);
  });

  it('drops an image result when the listener of the recovery from an error stops the scanner', async () => {
    const { el, seen } = await mountWithCodes();
    el.decoder = () => { throw new Error('unreadable'); };
    await el.scanImage(canvas());
    expect(el.state).to.equal('error');
    el.decoder = () => CODES;
    el.addEventListener('lr-state-change', () => el.stop(), { once: true });
    expect((await el.scanImage(canvas())).length).to.equal(0);
    expect(seen).to.deep.equal([]);
  });

  for (const [name, end, state] of [
    ['stop()', (el: LyraBarcodeScanner) => el.stop(), 'idle'],
    ['removal', (el: LyraBarcodeScanner) => el.remove(), 'idle'],
    ['active = false', (el: LyraBarcodeScanner) => { el.active = false; }, 'idle'],
    ['pause()', (el: LyraBarcodeScanner) => el.pause(), 'paused'],
    ['paused = true', (el: LyraBarcodeScanner) => { el.paused = true; }, 'paused'],
  ] as const) {
    it(`ends a live frame after ${name} from lr-detect`, async () => {
      const cameras = installCameras();
      const { el, seen } = await mountWithCodes(end);
      await el.start();
      await waitUntil(() => seen.length > 0);
      // wait-reason: an ended session must read no further frame, and frames arrive on a timer.
      await pause(150);
      expect(seen).to.deep.equal(['first']);
      expect(el.state).to.equal(state);
      expect(el.lastDetection?.value ?? null).to.equal(state === 'paused' ? 'first' : null);
      expect(cameras.tracks.map((track) => track.readyState)).to.deep.equal(['ended']);
    });

    it(`opens no camera after ${name} from the starting event`, async () => {
      const cameras = installCameras();
      const { el } = await mountWithCodes();
      el.addEventListener('lr-state-change', () => end(el), { once: true });
      expect(await el.start()).to.equal(false);
      expect(el.state).to.equal(state);
      await pause(50);
      expect(cameras.requests.length).to.equal(0);
    });
  }

  for (const type of ['lr-state-change', 'lr-camera-change'] as const) {
    it(`announces and scans nothing after stop() from ${type} of a camera that opened`, async () => {
      const cameras = installCameras();
      const { el, seen } = await mountWithCodes();
      const events: string[] = [];
      el.addEventListener('lr-camera-change', () => events.push('camera'));
      el.addEventListener(type, () => { if (el.state === 'scanning') el.stop(); });
      expect(await el.start()).to.equal(false);
      // wait-reason: a stopped session must stay silent after the camera opened.
      await pause(100);
      expect(events.length).to.equal(type === 'lr-camera-change' ? 1 : 0);
      expect([el.state, seen.length, cameras.tracks[0]!.readyState]).to.deep.equal(['idle', 0, 'ended']);
    });
  }

  it('reports an abort that nobody asked for as a failed decode', async () => {
    const cameras = installCameras();
    const { el } = await mountWithCodes();
    const signals: AbortSignal[] = [];
    el.decoder = (_source, options) => {
      signals.push(options.signal);
      throw new DOMException('aborted frame', 'AbortError');
    };
    const codes: string[] = [];
    el.addEventListener('lr-error', (event) => codes.push(event.detail.code));
    await el.start();
    await waitUntil(() => codes.length > 0);
    expect([el.state, el.active, signals[0]!.aborted]).to.deep.equal(['error', false, true]);
    expect(cameras.tracks[0]!.readyState).to.equal('ended');

    expect((await el.scanImage(canvas())).length).to.equal(0);
    expect(codes).to.deep.equal(['decode-failed', 'decode-failed']);
  });

  it('shows a live detection after an image without a barcode', async () => {
    installCameras();
    const el = await mount();
    let found = false;
    el.decoder = () => (found ? [{ value: '42', format: 'qr_code' }] : []);
    el.scanIntervalMs = 50;
    await el.start();
    await el.scanImage(canvas());
    await el.updateComplete;
    const status = (): string => el.shadowRoot!.querySelector('[part="status"]')!.textContent!;
    expect(status()).to.equal(LYRA_DEFAULT_STRINGS.barcodeScannerNoBarcodeFound);
    found = true;
    await waitUntil(() => el.lastDetection !== null, 'live detection');
    await el.updateComplete;
    expect(status()).to.contain('42');
    el.stop();
  });

  it('turns the torch state off with a failed decode, also for a pending toggle, and reports no active camera', async () => {
    const cameras = installCameras();
    const el = await mount();
    let fail = false;
    el.decoder = () => {
      if (fail) throw new Error('broken');
      return [];
    };
    const constraints: (() => void)[] = [];
    const proto = FakeTrack.prototype as unknown as { getCapabilities: () => unknown; applyConstraints?: () => Promise<void> };
    const own = proto.getCapabilities;
    proto.getCapabilities = () => ({ torch: true });
    proto.applyConstraints = () => new Promise((resolve) => constraints.push(resolve));
    try {
      await el.start();
      const first = el.setTorch(true);
      constraints[0]!();
      expect(await first).to.equal(true);
      expect([el.torchEnabled, el.torchSupported, el.activeDeviceId]).to.deep.equal([true, true, 'back']);
      const pending = el.setTorch(true);
      fail = true;
      await waitUntil(() => el.state === 'error', 'decode failure');
      constraints[1]!();
      expect(await pending).to.equal(false);
      await el.updateComplete;
      expect([el.torchEnabled, el.torchSupported, el.activeDeviceId]).to.deep.equal([false, false, '']);
      expect(el.matches(':state(torch)')).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="torch-button"]') === null).to.equal(true);

      fail = false;
      await el.start('front');
      expect(el.activeDeviceId).to.equal('front');
      el.stop();
      expect(el.activeDeviceId).to.equal('');
      await el.start();
      expect(cameras.requests.at(-1)!.deviceId, 'the camera is still remembered').to.deep.equal({ exact: 'front' });
      el.stop();
    } finally {
      proto.getCapabilities = own;
      delete proto.applyConstraints;
    }
  });

  for (const [name, state, change] of [
    ['switched off', 'idle', el => { el.active = false; }],
    ['paused', 'paused', el => { el.paused = true; }],
  ] as [string, string, (el: LyraBarcodeScanner) => void][]) {
    for (const answer of ['granted', 'refused'] as const) {
      it(`shows no picture and no error for a camera ${answer} as the scanner is ${name}`, async () => {
        installCameras();
        const track = new FakeTrack('back', 'environment');
        let answered!: () => void;
        navigator.mediaDevices.getUserMedia = () => new Promise((resolve, reject) => {
          answered = () => {
            if (answer === 'granted') resolve({ getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream);
            else reject(new DOMException('denied', 'NotAllowedError'));
          };
        });
        const el = await mount();
        const seen: string[] = [];
        el.addEventListener('lr-state-change', () => seen.push(el.state));
        el.addEventListener('lr-error', () => seen.push('lr-error'));
        const started = el.start();
        await el.updateComplete;
        answered();
        change(el);
        expect(await started).to.equal(false);
        await el.updateComplete;
        expect(seen).to.deep.equal(['starting', state]);
        expect(el.shadowRoot!.querySelector('video')?.srcObject ?? null).to.equal(null);
        if (answer === 'granted') expect(track.readyState).to.equal('ended');
      });
    }
  }

  it('keeps the torch state of the last request when an earlier one finishes after it', async () => {
    installCameras();
    const el = await mount();
    const applied: (() => void)[] = [];
    const proto = FakeTrack.prototype as unknown as { getCapabilities: () => unknown; applyConstraints?: () => Promise<void> };
    const own = proto.getCapabilities;
    proto.getCapabilities = () => ({ torch: true });
    proto.applyConstraints = () => new Promise((resolve) => applied.push(resolve));
    try {
      await el.start();
      const on = el.setTorch(true), off = el.setTorch(false);
      applied[1]!();
      expect(await off).to.equal(true);
      applied[0]!();
      expect(await on).to.equal(false);
      expect(el.torchEnabled).to.equal(false);
      el.stop();
    } finally {
      proto.getCapabilities = own;
      delete proto.applyConstraints;
    }
  });
});
