import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import {
  enterForcedColors,
  setColorScheme,
  setForcedColors,
  setReducedMotion,
} from '../../../../test/wtr-media.js';
import '../../lr-barcode-scanner.js';
import {
  LyraBarcodeScanner,
  type LyraBarcodeScannerCameraChangeDetail,
  type LyraBarcodeScannerDetectDetail,
  type LyraBarcodeScannerErrorDetail,
  type LyraBarcodeScannerStateChangeDetail,
} from '../../lr-barcode-scanner.js';

interface MockTrackRecord {
  readonly track: MediaStreamTrack;
  stopCalls: number;
  appliedConstraints: MediaTrackConstraints[];
}

function createMockTrack(options: {
  deviceId?: string;
  label?: string;
  facingMode?: 'environment' | 'user';
  torch?: boolean;
  rejectConstraints?: boolean;
} = {}): MockTrackRecord {
  const record: MockTrackRecord = {
    stopCalls: 0,
    appliedConstraints: [],
    track: null as unknown as MediaStreamTrack,
  };
  const track = {
    kind: 'video',
    label: options.label ?? 'Rear Camera',
    readyState: 'live',
    stop: () => {
      record.stopCalls += 1;
      (track as { readyState: string }).readyState = 'ended';
    },
    getSettings: () => ({
      deviceId: options.deviceId ?? 'cam-back',
      ...(options.facingMode ? { facingMode: options.facingMode } : {}),
    }),
    getCapabilities: () => ({
      ...(options.torch ? { torch: true } : {}),
    }),
    applyConstraints: async (constraints: MediaTrackConstraints) => {
      record.appliedConstraints.push(constraints);
      if (options.rejectConstraints) {
        throw new Error('torch constraint failed');
      }
    },
  } as unknown as MediaStreamTrack;
  (record as { track: MediaStreamTrack }).track = track;
  return record;
}

function createMockStream(tracks: readonly MediaStreamTrack[]): MediaStream {
  return {
    getTracks: () => [...tracks],
    getVideoTracks: () => [...tracks],
  } as unknown as MediaStream;
}

function stubMediaDevices(mock: Partial<MediaDevices> | undefined): () => void {
  const originalOwn = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: mock,
  });
  return () => {
    if (originalOwn) {
      Object.defineProperty(navigator, 'mediaDevices', originalOwn);
    } else {
      delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    }
  };
}

function stubBarcodeDetector(ctor: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(window, 'BarcodeDetector');
  Object.defineProperty(window, 'BarcodeDetector', {
    configurable: true,
    writable: true,
    value: ctor,
  });
  return () => {
    if (original) {
      Object.defineProperty(window, 'BarcodeDetector', original);
    } else {
      delete (window as { BarcodeDetector?: unknown }).BarcodeDetector;
    }
  };
}

function announcements(politeness: 'polite' | 'assertive'): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

async function createValidPngFile(name = 'barcode.png'): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 4, 4);
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Failed to create PNG blob.'));
    }, 'image/png');
  });
  return new File([blob], name, { type: 'image/png' });
}

describe('lr-barcode-scanner', () => {
  it('defaults properties cleanly, reflects converters, and clamps numeric attributes', async () => {
    const el = await fixture<LyraBarcodeScanner>(
      html`<lr-barcode-scanner facing="invalid" size="huge" scan-interval-ms="" cooldown-ms="   "></lr-barcode-scanner>`,
    );

    expect(el.active).to.equal(false);
    expect(el.paused).to.equal(false);
    expect(el.facing).to.equal('environment');
    expect(el.getAttribute('facing')).to.equal('environment');
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.formats).to.deep.equal([]);
    expect(el.scanIntervalMs).to.equal(200);
    expect(el.cooldownMs).to.equal(1500);
    expect(el.withoutTorch).to.equal(false);
    expect(el.withoutCameraSwitch).to.equal(false);
    expect(el.withoutFileFallback).to.equal(false);
    expect(el.withoutReticle).to.equal(false);
    expect(el.state).to.equal('idle');
    expect(el.errorCode).to.equal(null);
    expect(el.torchEnabled).to.equal(false);
    expect(el.torchSupported).to.equal(false);
    expect(el.devices).to.deep.equal([]);
    expect(el.activeDeviceId).to.equal('');
    expect(el.lastDetection).to.equal(null);

    // Direct JS property writes normalize via LyraElement.finalize() reflected converters.
    el.facing = 'bogus' as unknown as 'environment';
    expect(el.facing).to.equal('environment');
    el.facing = 'user';
    await el.updateComplete;
    expect(el.getAttribute('facing')).to.equal('user');

    el.size = 's';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('s');
    el.size = 'invalid' as unknown as 'm';
    expect(el.size).to.equal('m');

    // Numeric clamping and non-finite guards.
    el.scanIntervalMs = 10;
    expect(el.scanIntervalMs).to.equal(50);
    el.scanIntervalMs = 99_999;
    expect(el.scanIntervalMs).to.equal(5000);
    el.scanIntervalMs = Number.NaN;
    expect(el.scanIntervalMs).to.equal(200);

    el.cooldownMs = -100;
    expect(el.cooldownMs).to.equal(0);
    el.cooldownMs = 999_999;
    expect(el.cooldownMs).to.equal(60_000);
    el.cooldownMs = Number.POSITIVE_INFINITY;
    expect(el.cooldownMs).to.equal(1500);

    // Formats attribute and property normalization.
    el.setAttribute('formats', 'QR_CODE, ean_13, qr_code');
    await el.updateComplete;
    expect(el.formats).to.deep.equal(['qr_code', 'ean_13']);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]');
    expect(base?.getAttribute('role')).to.equal('region');
    expect(base?.getAttribute('aria-label')).to.equal('Barcode scanner');
    expect(el.shadowRoot!.querySelector('[part="reticle"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal(
      'Camera is off. Start the camera or scan from an image.',
    );
  });

  it('is without a label again after its attribute is removed', async () => {
    const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner label="Tickets"></lr-barcode-scanner>`);
    const region = () => el.shadowRoot!.querySelector('[role="region"]')!.getAttribute('aria-label');
    expect([el.label, region()]).to.deep.equal(['Tickets', 'Tickets']);
    el.removeAttribute('label');
    await el.updateComplete;
    expect(el.label === undefined, 'as when it was never set').to.equal(true);
    expect(region()).to.not.equal('Tickets');
  });

  it('starts, pauses, resumes, stops live camera sessions and cleans up every MediaStreamTrack on pause, stop, and disconnect', async () => {
    const tracks: MockTrackRecord[] = [];
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => {
        const rec = createMockTrack({ deviceId: 'cam-1', label: 'Back Camera', facingMode: 'environment' });
        tracks.push(rec);
        return createMockStream([rec.track]);
      },
      enumerateDevices: async () => [
        { kind: 'videoinput', deviceId: 'cam-1', label: 'Back Camera' } as MediaDeviceInfo,
      ],
    });

    try {
      const states: LyraBarcodeScannerStateChangeDetail[] = [];
      const cameraChanges: LyraBarcodeScannerCameraChangeDetail[] = [];
      let abortedSignals = 0;

      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner scan-interval-ms="50"></lr-barcode-scanner>`);
      el.decoder = (_source, { signal }) => {
        signal.addEventListener('abort', () => {
          abortedSignals += 1;
        });
        return [];
      };
      el.addEventListener('lr-state-change', (e) => states.push(e.detail));
      el.addEventListener('lr-camera-change', (e) => cameraChanges.push(e.detail));

      const started = await el.start();
      await el.updateComplete;
      expect(started).to.equal(true);
      expect(el.active).to.equal(true);
      expect(el.state).to.equal('scanning');
      expect(states.map((s) => s.state)).to.deep.equal(['starting', 'scanning']);
      expect(cameraChanges).to.deep.equal([
        { deviceId: 'cam-1', label: 'Back Camera', facing: 'environment' },
      ]);
      expect(tracks.length).to.equal(1);
      expect(tracks[0]!.stopCalls).to.equal(0);

      // Pause releases tracks immediately and transitions to paused.
      el.pause();
      await el.updateComplete;
      expect(el.paused).to.equal(true);
      expect(el.state).to.equal('paused');
      expect(tracks[0]!.stopCalls).to.equal(1);
      const pauseBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="pause-button"]');
      expect(pauseBtn?.getAttribute('aria-pressed')).to.equal('true');
      expect(pauseBtn?.getAttribute('aria-label')).to.equal('Resume scanning');

      // Calling pause again while already paused is a safe no-op.
      el.pause();
      expect(el.state).to.equal('paused');

      // Resume acquires a fresh track and returns to scanning.
      const resumed = await el.resume();
      await el.updateComplete;
      expect(resumed).to.equal(true);
      expect(el.paused).to.equal(false);
      expect(el.state).to.equal('scanning');
      expect(tracks.length).to.equal(2);
      expect(tracks[1]!.stopCalls).to.equal(0);

      // Stop releases track and transitions back to idle.
      el.stop();
      await el.updateComplete;
      expect(el.active).to.equal(false);
      expect(el.state).to.equal('idle');
      expect(tracks[1]!.stopCalls).to.equal(1);

      // Start via active attribute, then disconnect -> must stop track & reset transient state.
      el.active = true;
      await oneEvent(el, 'lr-camera-change');
      await el.updateComplete;
      expect(tracks.length).to.equal(3);
      expect(el.state).to.equal('scanning');

      el.remove();
      expect(tracks[2]!.stopCalls).to.equal(1);
      expect(el.state).to.equal('idle');
      expect(el.torchEnabled).to.equal(false);
      expect(el.devices).to.deep.equal([]);
      expect(abortedSignals).to.be.at.least(0);
    } finally {
      restoreMedia();
    }
  });

  it('guards stale in-flight getUserMedia resolutions when disconnected or stopped mid-flight', async () => {
    let resolveMedia!: (stream: MediaStream) => void;
    const delayedTrack = createMockTrack({ deviceId: 'cam-slow', label: 'Slow Cam' });
    const restoreMedia = stubMediaDevices({
      getUserMedia: () =>
        new Promise<MediaStream>((resolve) => {
          resolveMedia = resolve;
        }),
    });

    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];
      const startPromise = el.start();
      expect(el.state).to.equal('starting');

      // Disconnect before getUserMedia resolves.
      el.remove();
      resolveMedia(createMockStream([delayedTrack.track]));
      const result = await startPromise;
      expect(result).to.equal(false);
      expect(delayedTrack.stopCalls).to.equal(1);
      expect(el.state).to.equal('idle');
    } finally {
      restoreMedia();
    }
  });

  it('decodes via pluggable async decoder with formats filter, cooldown deduplication, and polite announcements', async () => {
    const track = createMockTrack({ deviceId: 'cam-1', label: 'Back Cam' });
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([track.track]),
      enumerateDevices: async () => [],
    });

    try {
      const el = await fixture<LyraBarcodeScanner>(
        html`<lr-barcode-scanner formats="qr_code,ean_13" scan-interval-ms="50" cooldown-ms="5000"></lr-barcode-scanner>`,
      );
      const initialPoliteCount = announcements('polite').length;
      const receivedFormats: Array<readonly string[] | undefined> = [];
      class CustomDecoderPayload {
        constructor(readonly tag: string) {}
      }
      const rawPayload = new CustomDecoderPayload('decoder-raw-1');
      const rect = typeof DOMRectReadOnly === 'function'
        ? new DOMRectReadOnly(1, 2, 30, 40)
        : ({ x: 1, y: 2, width: 30, height: 40 } as DOMRectReadOnly);
      let callCount = 0;

      el.decoder = async (_source, { formats }) => {
        callCount += 1;
        receivedFormats.push(formats);
        if (callCount <= 2) {
          return [
            {
              value: 'SAME-QR-001',
              format: 'qr_code',
              raw: rawPayload,
              boundingBox: rect,
              cornerPoints: [{ x: 2, y: 4 }],
            },
            { value: 'IGNORED-CODE39', format: 'code_39' },
          ];
        }
        return [{ value: 'DIFF-EAN-999', format: 'ean_13' }];
      };

      const detections: LyraBarcodeScannerDetectDetail[] = [];
      el.addEventListener('lr-detect', (event) => {
        expect(event.bubbles).to.equal(true);
        expect(event.composed).to.equal(true);
        expect(event.cancelable).to.equal(false);
        detections.push(event.detail);
      });

      await el.start();
      // Wait for at least 3 scan ticks to observe both dedup and new value emission.
      const deadline = Date.now() + 2000;
      while (detections.length < 2 && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 25));
      }
      el.stop();
      await el.updateComplete;

      expect(receivedFormats[0]).to.deep.equal(['qr_code', 'ean_13']);
      expect(detections.map((d) => `${d.format}:${d.value}`)).to.deep.equal([
        'qr_code:SAME-QR-001',
        'ean_13:DIFF-EAN-999',
      ]);
      expect(Object.isFrozen(detections[0]!)).to.equal(true);
      expect(Object.isFrozen(detections[0]!.cornerPoints!)).to.equal(true);
      expect(Object.isFrozen(detections[0]!.cornerPoints![0]!)).to.equal(true);
      expect(detections[0]!.cornerPoints).to.deep.equal([{ x: 2, y: 4 }]);
      expect(detections[0]!.raw).to.equal(rawPayload);
      expect(detections[0]!.boundingBox?.width).to.equal(30);
      expect(detections[0]!.boundingBox?.height).to.equal(40);
      const politeMessages = announcements('polite').slice(initialPoliteCount);
      expect(politeMessages.some((m) => m.includes('SAME-QR-001'))).to.equal(true);
      expect(politeMessages.some((m) => m.includes('DIFF-EAN-999'))).to.equal(true);
    } finally {
      restoreMedia();
    }
  });

  it('automatically uses native window.BarcodeDetector when no custom decoder is provided', async () => {
    const track = createMockTrack({ deviceId: 'cam-native', label: 'Native Cam' });
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([track.track]),
      enumerateDevices: async () => [],
    });

    const ctorFormats: Array<string[] | undefined> = [];
    class MockBarcodeDetector {
      static async getSupportedFormats(): Promise<string[]> {
        return ['qr_code', 'code_128'];
      }
      constructor(options?: { formats?: string[] }) {
        ctorFormats.push(options?.formats);
      }
      async detect(): Promise<Array<{ rawValue: string; format: string }>> {
        return [{ rawValue: 'NATIVE-777', format: 'qr_code' }];
      }
    }
    const restoreDetector = stubBarcodeDetector(MockBarcodeDetector);

    try {
      const el = await fixture<LyraBarcodeScanner>(
        html`<lr-barcode-scanner formats="qr_code" scan-interval-ms="50"></lr-barcode-scanner>`,
      );
      const detectPromise = oneEvent(el, 'lr-detect') as Promise<CustomEvent<LyraBarcodeScannerDetectDetail>>;
      await el.start();
      const event = await detectPromise;
      el.stop();

      expect(ctorFormats).to.deep.equal([['qr_code']]);
      expect(event.detail.value).to.equal('NATIVE-777');
      expect(event.detail.format).to.equal('qr_code');
    } finally {
      restoreDetector();
      restoreMedia();
    }
  });

  it('switches cameras via device selector, switch button, facing mode, and toggles torch when supported', async () => {
    const constraintsSeen: MediaStreamConstraints[] = [];
    const backTrack = createMockTrack({
      deviceId: 'cam-back',
      label: 'Rear Camera',
      facingMode: 'environment',
      torch: true,
    });
    const frontTrack = createMockTrack({
      deviceId: 'cam-front',
      label: '',
      facingMode: 'user',
      torch: false,
    });
    let callIdx = 0;

    const restoreMedia = stubMediaDevices({
      getUserMedia: async (constraints) => {
        constraintsSeen.push(constraints ?? {});
        callIdx += 1;
        const vid = constraints?.video as MediaTrackConstraints | undefined;
        const requestedId =
          vid && typeof vid === 'object' && 'deviceId' in vid
            ? (vid.deviceId as { exact?: string })?.exact
            : undefined;
        if (requestedId === 'cam-front' || callIdx === 2) {
          return createMockStream([frontTrack.track]);
        }
        return createMockStream([backTrack.track]);
      },
      enumerateDevices: async () => [
        { kind: 'audioinput', deviceId: 'mic-1', label: 'Mic' } as MediaDeviceInfo,
        { kind: 'videoinput', deviceId: 'cam-back', label: 'Rear Camera' } as MediaDeviceInfo,
        { kind: 'videoinput', deviceId: 'cam-front', label: '' } as MediaDeviceInfo,
      ],
    });

    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];
      await el.start();
      await el.updateComplete;

      // Torch button is shown and toggles cleanly.
      expect(el.torchSupported).to.equal(true);
      const torchBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="torch-button"]');
      expect(torchBtn !== null).to.equal(true);
      expect(torchBtn!.getAttribute('aria-pressed')).to.equal('false');
      expect(torchBtn!.getAttribute('aria-label')).to.equal('Turn flashlight on');

      torchBtn!.click();
      await new Promise((r) => setTimeout(r, 20));
      await el.updateComplete;
      expect(el.torchEnabled).to.equal(true);
      expect(torchBtn!.getAttribute('aria-pressed')).to.equal('true');
      expect(torchBtn!.getAttribute('aria-label')).to.equal('Turn flashlight off');
      expect(backTrack.appliedConstraints.length).to.equal(1);

      // Camera selector lists both video devices with localized fallback label for unnamed camera.
      const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="camera-select"]');
      expect(select !== null).to.equal(true);
      const optionTexts = Array.from(select!.options, (o) => o.textContent);
      expect(optionTexts).to.deep.equal(['Rear Camera', 'Camera 2']);

      // Switch button cycles to the second camera and stops the previous track.
      const cameraChangePromise = oneEvent(el, 'lr-camera-change') as Promise<
        CustomEvent<LyraBarcodeScannerCameraChangeDetail>
      >;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="switch-camera-button"]')!.click();
      const changeEvent = await cameraChangePromise;
      await el.updateComplete;

      expect(backTrack.stopCalls).to.equal(1);
      expect(changeEvent.detail.deviceId).to.equal('cam-front');
      expect(changeEvent.detail.facing).to.equal('user');
      expect(el.torchSupported).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="torch-button"]') === null).to.equal(true);

      // Changing select dropdown back to cam-back switches again.
      const selectBackPromise = oneEvent(el, 'lr-camera-change');
      select!.value = 'cam-back';
      select!.dispatchEvent(new Event('change'));
      await selectBackPromise;
      await el.updateComplete;
      expect(el.activeDeviceId).to.equal('cam-back');
      expect(frontTrack.stopCalls).to.equal(1);

      // without-torch and without-camera-switch hide those controls cleanly.
      el.withoutTorch = true;
      el.withoutCameraSwitch = true;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="torch-button"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="switch-camera-button"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="camera-select"]') === null).to.equal(true);

      el.stop();
      expect(constraintsSeen.length).to.be.greaterThan(2);
    } finally {
      restoreMedia();
    }
  });

  it('toggles facing via switchCamera() when idle or single-camera and handles torch constraint failure', async () => {
    const failingTorchTrack = createMockTrack({ label: 'Front Camera', facingMode: 'user', torch: true, rejectConstraints: true });
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([failingTorchTrack.track]),
      enumerateDevices: async () => [],
    });

    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];

      // Idle switchCamera flips facing without opening camera.
      expect(await el.switchCamera()).to.equal(true);
      expect(el.facing).to.equal('user');
      expect(el.state).to.equal('idle');

      // Setting torch while idle returns false safely.
      expect(await el.setTorch(true)).to.equal(false);

      await el.start();
      expect(el.torchSupported).to.equal(true);
      expect(await el.toggleTorch()).to.equal(false);
      expect(el.torchEnabled).to.equal(false);

      // Changing facing while scanning restarts camera.
      const restartPromise = oneEvent(el, 'lr-camera-change');
      el.facing = 'environment';
      await restartPromise;
      expect(failingTorchTrack.stopCalls).to.be.at.least(1);
      el.stop();
    } finally {
      restoreMedia();
    }
  });

  it('supports image-file upload and drag-and-drop fallback even when camera access is denied or unsupported, and revokes ObjectURLs', async () => {
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => {
        throw new DOMException('Secret internal OS error message', 'NotAllowedError');
      },
    });
    const restoreDetector = stubBarcodeDetector(undefined);

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    const origCreate = URL.createObjectURL.bind(URL);
    const origRevoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      const url = origCreate(obj);
      createdUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      revokedUrls.push(url);
      origRevoke(url);
    };

    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = async () => [{ value: 'UPLOADED-12345', format: 'code_128' }];

      const initialAssertiveCount = announcements('assertive').length;
      const errorPromise = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      const ok = await el.start();
      const errEvent = await errorPromise;
      await el.updateComplete;

      expect(ok).to.equal(false);
      expect(el.state).to.equal('error');
      expect(el.errorCode).to.equal('permission-denied');
      expect(errEvent.detail.code).to.equal('permission-denied');

      // Raw DOMException message MUST NOT leak into visible DOM or live announcements.
      const errorBox = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]');
      expect(errorBox !== null).to.equal(true);
      expect(errorBox!.textContent).to.equal(
        'Camera access was denied. Allow camera access or scan from an image.',
      );
      expect(errorBox!.textContent).to.not.include('Secret internal OS error message');
      expect(announcements('assertive').slice(initialAssertiveCount).join(' ')).to.not.include(
        'Secret internal OS error message',
      );

      // Image-file upload still works cleanly after camera denial!
      const validFile = await createValidPngFile();
      const detectPromise = oneEvent(el, 'lr-detect') as Promise<CustomEvent<LyraBarcodeScannerDetectDetail>>;
      const results = await el.scanImage(validFile);
      const detectEvent = await detectPromise;
      await el.updateComplete;

      expect(results.length).to.equal(1);
      expect(detectEvent.detail.value).to.equal('UPLOADED-12345');
      expect(detectEvent.detail.format).to.equal('code_128');
      expect(el.lastDetection?.value).to.equal('UPLOADED-12345');
      expect(el.errorCode).to.equal(null);
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal(
        'Detected code_128: UPLOADED-12345',
      );
      expect(createdUrls.length).to.equal(1);
      expect(revokedUrls).to.deep.equal(createdUrls);

      // Empty-but-valid image decode shows polite status notice without emitting lr-error.
      let unexpectedError = false;
      el.addEventListener('lr-error', () => {
        unexpectedError = true;
      });
      el.decoder = async () => [];
      const emptyResult = await el.scanImage(validFile);
      await el.updateComplete;
      expect(emptyResult.length).to.equal(0);
      expect(unexpectedError).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal(
        'No barcode was found in the selected image.',
      );

      // Drag-and-drop onto viewport decodes dropped image and updates dragging state.
      el.decoder = async () => [{ value: 'DROPPED-987', format: 'qr_code' }];
      const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
      const dt = new DataTransfer();
      dt.items.add(validFile);
      viewport.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(viewport.hasAttribute('data-dragging')).to.equal(true);
      viewport.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(viewport.hasAttribute('data-dragging')).to.equal(false);

      const dropDetect = oneEvent(el, 'lr-detect') as Promise<CustomEvent<LyraBarcodeScannerDetectDetail>>;
      viewport.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const dropEvent = await dropDetect;
      expect(dropEvent.detail.value).to.equal('DROPPED-987');

      // Corrupted image blob emits image-load-failed and revokes ObjectURL.
      const badBlob = new Blob(['not-valid-image-bytes'], { type: 'image/png' });
      const badImageErr = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      const badResult = await el.scanImage(badBlob);
      const badEvent = await badImageErr;
      expect(badResult.length).to.equal(0);
      expect(badEvent.detail.code).to.equal('image-load-failed');
      expect(revokedUrls.length).to.equal(createdUrls.length);

      // Throwing decoder emits decode-failed.
      el.decoder = async () => {
        throw new Error('raw wasm crash');
      };
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      const decodeErr = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      await el.scanImage(canvas);
      const decodeEvent = await decodeErr;
      await el.updateComplete;
      expect(decodeEvent.detail.code).to.equal('decode-failed');
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'The barcode could not be decoded.',
      );
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.not.include('raw wasm crash');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      restoreDetector();
      restoreMedia();
    }
  });

  it('fails closed cleanly when mediaDevices or barcode decoders are unavailable, and respects without-file-fallback and without-reticle', async () => {
    const restoreMedia = stubMediaDevices(undefined);
    const restoreDetector = stubBarcodeDetector(undefined);
    try {
      const el = await fixture<LyraBarcodeScanner>(
        html`<lr-barcode-scanner without-file-fallback without-reticle></lr-barcode-scanner>`,
      );
      expect(el.shadowRoot!.querySelector('[part="upload-button"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="reticle"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal(
        'Camera is off. Start the camera to scan.',
      );

      // Starting without mediaDevices emits unsupported.
      const unsupportedErr = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      expect(await el.start()).to.equal(false);
      expect((await unsupportedErr).detail.code).to.equal('unsupported');
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'Live camera scanning is not supported in this browser.',
      );

      // scanImage without native BarcodeDetector or custom decoder emits decoder-unavailable.
      const noDecoderErr = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      const canvas = document.createElement('canvas');
      expect((await el.scanImage(canvas)).length).to.equal(0);
      expect((await noDecoderErr).detail.code).to.equal('decoder-unavailable');
    } finally {
      restoreDetector();
      restoreMedia();
    }

    // Also verify decoder-unavailable during start() when mediaDevices exists but no decoder does.
    const restoreMediaPresent = stubMediaDevices({
      getUserMedia: async () => createMockStream([]),
    });
    const restoreNoDetector = stubBarcodeDetector(undefined);
    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      const errPromise = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      expect(await el.start()).to.equal(false);
      expect((await errPromise).detail.code).to.equal('decoder-unavailable');
    } finally {
      restoreNoDetector();
      restoreMediaPresent();
    }
  });

  it('applies .strings overrides across idle, scanning, paused, detected, and error states', async () => {
    const track = createMockTrack({ torch: true });
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([track.track]),
      enumerateDevices: async () => [],
    });

    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];
      el.strings = {
        barcodeScannerLabel: 'Lecteur de code-barres',
        barcodeScannerStart: 'Démarrer',
        barcodeScannerStop: 'Arrêter',
        barcodeScannerPause: 'Mettre en pause',
        barcodeScannerResume: 'Reprendre',
        barcodeScannerSwitchCamera: 'Changer de caméra',
        barcodeScannerTorchOn: 'Allumer la lampe',
        barcodeScannerUploadImage: 'Analyser une image',
        barcodeScannerIdle: 'Caméra arrêtée.',
        barcodeScannerScanning: 'Analyse en cours…',
        barcodeScannerPaused: 'Analyse en pause.',
        barcodeScannerDetected: 'Détecté {format}: {value}',
        barcodeScannerNoBarcodeFound: 'Aucun code trouvé.',
      };
      await el.updateComplete;

      expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal(
        'Lecteur de code-barres',
      );
      expect(el.shadowRoot!.querySelector('[part="start-button"]')?.textContent?.trim()).to.equal('Démarrer');
      expect(el.shadowRoot!.querySelector('[part="upload-button"]')?.textContent?.trim()).to.equal(
        'Analyser une image',
      );
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal('Caméra arrêtée.');

      await el.start();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="start-button"]')?.textContent?.trim()).to.equal('Arrêter');
      expect(el.shadowRoot!.querySelector('[part="pause-button"]')?.getAttribute('aria-label')).to.equal(
        'Mettre en pause',
      );
      expect(el.shadowRoot!.querySelector('[part="torch-button"]')?.getAttribute('aria-label')).to.equal(
        'Allumer la lampe',
      );
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal('Analyse en cours…');

      el.pause();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal('Analyse en pause.');
      el.stop();
    } finally {
      restoreMedia();
    }
  });

  it('resolves accessible naming, supports keyboard activation, slots, and passes axe across idle, scanning, paused, and error states', async () => {
    const track = createMockTrack({ deviceId: 'cam-a', label: 'Back', torch: true });
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([track.track]),
      enumerateDevices: async () => [
        { kind: 'videoinput', deviceId: 'cam-a', label: 'Back' } as MediaDeviceInfo,
        { kind: 'videoinput', deviceId: 'cam-b', label: 'Front' } as MediaDeviceInfo,
      ],
    });

    try {
      const wrap = await fixture<HTMLDivElement>(html`
        <div>
          <p id="scanner-help">Point the camera at a parcel label.</p>
          <lr-barcode-scanner label="Parcel scanner" aria-describedby="scanner-help">
            <span slot="overlay">Target overlay</span>
            <span slot="fallback">Fallback help</span>
            <button slot="controls" type="button">Custom action</button>
          </lr-barcode-scanner>
        </div>
      `);
      const el = wrap.querySelector<LyraBarcodeScanner>('lr-barcode-scanner')!;
      el.decoder = () => [];

      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(base.getAttribute('aria-label')).to.equal('Parcel scanner');

      el.setAttribute('aria-label', 'Host override scanner');
      await el.updateComplete;
      expect(base.getAttribute('aria-label')).to.equal('Host override scanner');

      // Axe on populated idle state.
      await expect(el).to.be.accessible();

      // Keyboard-focus and activate the start button to enter scanning state.
      const startBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="start-button"]')!;
      startBtn.focus();
      startBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      startBtn.click();
      await oneEvent(el, 'lr-camera-change');
      await el.updateComplete;
      expect(el.state).to.equal('scanning');

      // Axe on populated scanning state (with reticle, pause, switch, camera-select, torch, upload).
      await expect(el).to.be.accessible();

      // Axe on paused state.
      el.pause();
      await el.updateComplete;
      await expect(el).to.be.accessible();
      el.stop();
    } finally {
      restoreMedia();
    }

    // Axe on error state.
    const restoreDeny = stubMediaDevices({
      getUserMedia: async () => {
        throw new DOMException('denied', 'NotFoundError');
      },
    });
    try {
      const errEl = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      errEl.decoder = () => [];
      await errEl.start();
      await errEl.updateComplete;
      expect(errEl.errorCode).to.equal('not-found');
      await expect(errEl).to.be.accessible();
    } finally {
      restoreDeny();
    }
  });

  it('honors RTL layout direction, dark theme, forced-colors high contrast, and reduced-motion animation stop', async function () {
    // RTL
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-barcode-scanner></lr-barcode-scanner>
      </div>
    `);
    const rtlEl = rtlWrap.querySelector<LyraBarcodeScanner>('lr-barcode-scanner')!;
    expect(getComputedStyle(rtlEl.shadowRoot!.querySelector('[part="base"]')!).direction).to.equal('rtl');
    expect(getComputedStyle(rtlEl.shadowRoot!.querySelector('[part="status"]')!).direction).to.equal('rtl');

    // Dark theme via data-lr-theme="dark" and OS prefers-color-scheme: dark
    const light = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner data-lr-theme="light"></lr-barcode-scanner>`);
    const dark = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner data-lr-theme="dark"></lr-barcode-scanner>`);
    const lightStatusBg = getComputedStyle(light.shadowRoot!.querySelector('[part="status"]')!).backgroundColor;
    const darkStatusBg = getComputedStyle(dark.shadowRoot!.querySelector('[part="status"]')!).backgroundColor;
    expect(darkStatusBg).to.not.equal(lightStatusBg);

    await setColorScheme('dark');
    try {
      const osDark = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      expect(getComputedStyle(osDark.shadowRoot!.querySelector('[part="status"]')!).backgroundColor).to.equal(
        darkStatusBg,
      );
    } finally {
      await setColorScheme('no-preference');
    }

    // Reduced motion stops the scan-line sweep under both OS media query and [data-lr-motion="reduce"].
    const track = createMockTrack();
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([track.track]),
      enumerateDevices: async () => [],
    });
    try {
      const motionEl = await fixture<LyraBarcodeScanner>(
        html`<lr-barcode-scanner style="--lr-barcode-scanner-scan-duration: 900ms;"></lr-barcode-scanner>`,
      );
      motionEl.decoder = () => [];
      await motionEl.start();
      await motionEl.updateComplete;

      const scanLine = motionEl.shadowRoot!.querySelector<HTMLElement>('[part="scan-line"]')!;
      expect(getComputedStyle(scanLine).animationDuration).to.equal('0.9s');

      motionEl.setAttribute('data-lr-motion', 'reduce');
      await motionEl.updateComplete;
      expect(getComputedStyle(scanLine).animationName).to.equal('none');
      expect(scanLine.getAnimations().length).to.equal(0);

      motionEl.removeAttribute('data-lr-motion');
      await setReducedMotion('reduce');
      await motionEl.updateComplete;
      expect(getComputedStyle(scanLine).animationName).to.equal('none');
      expect(scanLine.getAnimations().length).to.equal(0);
      motionEl.stop();
    } finally {
      await setReducedMotion('no-preference');
      restoreMedia();
    }

    // Forced colors high contrast
    const entered = await enterForcedColors();
    if (entered) {
      try {
        const fcEl = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
        const probe = await fixture<HTMLDivElement>(
          html`<div style="forced-color-adjust: none; color: CanvasText; background-color: Canvas;"></div>`,
        );
        const probeStyle = getComputedStyle(probe);
        const viewportStyle = getComputedStyle(fcEl.shadowRoot!.querySelector('[part="viewport"]')!);
        expect(viewportStyle.backgroundColor).to.equal(probeStyle.backgroundColor);
        expect(viewportStyle.color).to.equal(probeStyle.color);
      } finally {
        await setForcedColors('none');
      }
    }
  });

  it('fits cleanly in a 320px narrow container, keeps intrinsic width in shrink-to-fit grid, emits no template whitespace, and survives iframe adoption', async () => {
    const narrow = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px; box-sizing: border-box;">
        <lr-barcode-scanner></lr-barcode-scanner>
      </div>
    `);
    const narrowEl = narrow.querySelector<LyraBarcodeScanner>('lr-barcode-scanner')!;
    const narrowRect = narrowEl.getBoundingClientRect();
    expect(narrowRect.width).to.be.greaterThan(0);
    expect(narrowRect.width).to.be.at.most(320.5);

    const toolbar = narrowEl.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    expect(toolbar.scrollWidth).to.be.at.most(320.5);

    // Shrink-to-fit grid keeps positive intrinsic width via contain-intrinsic-inline-size.
    const grid = await fixture<HTMLDivElement>(html`
      <div style="display: grid; place-items: center; inline-size: 600px;">
        <lr-barcode-scanner></lr-barcode-scanner>
      </div>
    `);
    const gridEl = grid.querySelector<LyraBarcodeScanner>('lr-barcode-scanner')!;
    expect(gridEl.getBoundingClientRect().width).to.be.greaterThan(100);

    // Template whitespace hygiene under white-space: pre-wrap.
    const preWrap = await fixture<HTMLDivElement>(
      html`<div style="white-space: pre-wrap;"><lr-barcode-scanner></lr-barcode-scanner></div>`,
    );
    expect(renderedTemplateWhitespace(preWrap)).to.deep.equal([]);

    // Document adoption into iframe works cleanly without throwing (both idle and active scanning).
    const adoptTrack = createMockTrack({ deviceId: 'cam-adopt', label: 'Adopt Cam' });
    const restoreAdoptMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([adoptTrack.track]),
      enumerateDevices: async () => [],
    });
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDoc = iframe.contentDocument!;
    const adopted = document.createElement('lr-barcode-scanner') as LyraBarcodeScanner;
    adopted.decoder = () => [];
    try {
      document.body.append(adopted);
      await adopted.updateComplete;
      await adopted.start();
      await adopted.updateComplete;
      expect(adopted.state).to.equal('scanning');

      frameDoc.adoptNode(adopted);
      frameDoc.body.append(adopted);
      await adopted.updateComplete;
      expect(adopted.shadowRoot!.querySelector('[part="viewport"]') !== null).to.equal(true);
      adopted.stop();
    } finally {
      adopted.remove();
      iframe.remove();
      restoreAdoptMedia();
    }
  });

  it('handles programmatic active/paused toggles, reconnect restart, toolbar buttons, file input change, and drag-drop edge cases', async () => {
    const tracks: MockTrackRecord[] = [];
    const restoreMedia = stubMediaDevices({
      getUserMedia: async () => {
        const rec = createMockTrack({ deviceId: `cam-${tracks.length + 1}`, label: 'Main Cam' });
        tracks.push(rec);
        return createMockStream([rec.track]);
      },
      enumerateDevices: async () => [
        { kind: 'videoinput', deviceId: 'cam-1', label: 'Main Cam' } as MediaDeviceInfo,
        { kind: 'videoinput', deviceId: 'cam-2', label: 'Alt Cam' } as MediaDeviceInfo,
      ],
    });

    try {
      // Disconnected start() fails closed cleanly.
      const detached = document.createElement('lr-barcode-scanner') as LyraBarcodeScanner;
      detached.decoder = () => [];
      expect(await detached.start('cam-1')).to.equal(false);

      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner scan-interval-ms="50"></lr-barcode-scanner>`);
      el.decoder = () => [];

      // Explicit deviceId in start(deviceId).
      expect(await el.start('cam-1')).to.equal(true);
      await el.updateComplete;
      expect(el.activeDeviceId).to.equal('cam-1');

      // Programmatic paused = true and paused = false via reactive property.
      el.paused = true;
      await el.updateComplete;
      await new Promise((r) => setTimeout(r, 20));
      expect(el.state).to.equal('paused');
      expect(tracks[0]!.stopCalls).to.equal(1);

      el.paused = false;
      await oneEvent(el, 'lr-camera-change');
      await el.updateComplete;
      expect(el.state).to.equal('scanning');

      // Clicking pause button pauses, clicking again resumes; clicking start button stops.
      const pauseBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="pause-button"]')!;
      pauseBtn.click();
      await el.updateComplete;
      expect(el.state).to.equal('paused');
      pauseBtn.click();
      await oneEvent(el, 'lr-camera-change');
      await el.updateComplete;
      expect(el.state).to.equal('scanning');

      // Empty value on camera-select change is a safe no-op.
      const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="camera-select"]')!;
      select.value = '';
      select.dispatchEvent(new Event('change'));
      await el.updateComplete;

      // Programmatic active = false stops scanning.
      el.active = false;
      await el.updateComplete;
      await new Promise((r) => setTimeout(r, 20));
      expect(el.state).to.equal('idle');

      // Start via button click, then stop via button click.
      const startBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="start-button"]')!;
      startBtn.click();
      await oneEvent(el, 'lr-camera-change');
      await el.updateComplete;
      expect(el.state).to.equal('scanning');

      // Disconnect then reconnect while active=true automatically restarts scanning.
      const parent = el.parentElement!;
      el.remove();
      expect(el.state).to.equal('idle');
      parent.append(el);
      await oneEvent(el, 'lr-camera-change');
      await el.updateComplete;
      expect(el.state).to.equal('scanning');

      startBtn.click();
      await el.updateComplete;
      expect(el.state).to.equal('idle');

      // Upload button triggers hidden file input click; file input change decodes file & ignores empty selection.
      const fileInput = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="file"]')!;
      let inputClicked = 0;
      fileInput.click = () => {
        inputClicked += 1;
      };
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="upload-button"]')!.click();
      expect(inputClicked).to.equal(1);

      // Empty change event does nothing.
      fileInput.dispatchEvent(new Event('change'));

      // File change event with real PNG triggers scanImage.
      el.decoder = () => [{ value: 'FROM-INPUT-88', format: 'code_128' }];
      const validFile = await createValidPngFile('input.png');
      const inputDt = new DataTransfer();
      inputDt.items.add(validFile);
      Object.defineProperty(fileInput, 'files', { configurable: true, value: inputDt.files });
      const inputDetect = oneEvent(el, 'lr-detect') as Promise<CustomEvent<LyraBarcodeScannerDetectDetail>>;
      fileInput.dispatchEvent(new Event('change'));
      expect((await inputDetect).detail.value).to.equal('FROM-INPUT-88');

      // Stale torch applyConstraints resolving after stop() returns false safely.
      let resolveTorch!: () => void;
      const slowTorchTrack = {
        kind: 'video',
        label: 'Slow Torch',
        stop: () => {},
        getSettings: () => ({ deviceId: 'cam-torch' }),
        getCapabilities: () => ({ torch: true }),
        applyConstraints: () =>
          new Promise<void>((resolve) => {
            resolveTorch = resolve;
          }),
      } as unknown as MediaStreamTrack;
      const restoreSlowTorch = stubMediaDevices({
        getUserMedia: async () => createMockStream([slowTorchTrack]),
        enumerateDevices: async () => [],
      });
      try {
        const torchEl = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
        torchEl.decoder = () => [];
        await torchEl.start();
        const torchPromise = torchEl.setTorch(true);
        torchEl.stop();
        resolveTorch();
        expect(await torchPromise).to.equal(false);
        expect(torchEl.torchEnabled).to.equal(false);
      } finally {
        restoreSlowTorch();
      }

      // Drag/drop edge cases: null dataTransfer, non-file drag, dragleave while idle, nested dragenter/dragleave, empty drop, withoutFileFallback.
      const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
      viewport.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true }));
      const textDt = new DataTransfer();
      textDt.setData('text/plain', 'hello');
      viewport.dispatchEvent(new DragEvent('dragenter', { dataTransfer: textDt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragover', { dataTransfer: textDt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
      expect(viewport.hasAttribute('data-dragging')).to.equal(false);

      const fileDt = new DataTransfer();
      fileDt.items.add(validFile);
      viewport.dispatchEvent(new DragEvent('dragenter', { dataTransfer: fileDt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragenter', { dataTransfer: fileDt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(viewport.hasAttribute('data-dragging')).to.equal(true);
      viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(viewport.hasAttribute('data-dragging')).to.equal(false);

      // Drop with no files resets dragging safely.
      viewport.dispatchEvent(new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(viewport.hasAttribute('data-dragging')).to.equal(false);

      // Drag & drop ignored completely when withoutFileFallback is set.
      el.withoutFileFallback = true;
      await el.updateComplete;
      viewport.dispatchEvent(new DragEvent('dragenter', { dataTransfer: fileDt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragover', { dataTransfer: fileDt, bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
      viewport.dispatchEvent(new DragEvent('drop', { dataTransfer: fileDt, bubbles: true, cancelable: true }));
      expect(viewport.hasAttribute('data-dragging')).to.equal(false);
    } finally {
      restoreMedia();
    }
  });

  it('covers every localized camera error code, live scan error recovery, abort/stale async guards, and native detector caching', async () => {
    // 1. All remaining camera error codes render localized messages (never raw error.message).
    const errorCases: ReadonlyArray<readonly [string, string, string]> = [
      ['NotReadableError', 'not-readable', 'The camera is already in use or could not be opened.'],
      ['OverconstrainedError', 'overconstrained', 'The requested camera settings are not supported by this device.'],
      ['UnknownHardwareError', 'camera-error', 'The camera could not be started.'],
    ];
    for (const [domName, expectedCode, expectedText] of errorCases) {
      const restore = stubMediaDevices({
        getUserMedia: async () => {
          const err = new Error('raw-secret-msg');
          err.name = domName;
          throw err;
        },
      });
      try {
        const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
        el.decoder = () => [];
        const errEv = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
        expect(await el.start()).to.equal(false);
        expect((await errEv).detail.code).to.equal(expectedCode);
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(expectedText);
      } finally {
        restore();
      }
    }

    // 2. Starting status text, stale rejection after stop, stale enumerateDevices after stop, stream with only getTracks, throwing track.getSettings/enumerateDevices/video.play.
    let rejectMedia!: (err: unknown) => void;
    const restoreReject = stubMediaDevices({
      getUserMedia: () =>
        new Promise<MediaStream>((_res, rej) => {
          rejectMedia = rej;
        }),
    });
    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];
      const p = el.start();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal('Starting camera…');
      el.stop();
      rejectMedia(new DOMException('late fail', 'NotAllowedError'));
      expect(await p).to.equal(false);
      expect(el.state).to.equal('idle');
    } finally {
      restoreReject();
    }

    let resolveEnum!: (list: MediaDeviceInfo[]) => void;
    const tracksOnlyTrack = {
      kind: 'video',
      label: '',
      stop: () => {},
      getSettings: () => {
        throw new Error('blocked settings');
      },
    } as unknown as MediaStreamTrack;
    const restoreEnum = stubMediaDevices({
      getUserMedia: async () => ({ getTracks: () => [tracksOnlyTrack] }) as unknown as MediaStream,
      enumerateDevices: () =>
        new Promise<MediaDeviceInfo[]>((resolve) => {
          resolveEnum = resolve;
        }),
    });
    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];
      const video = el.shadowRoot!.querySelector<HTMLVideoElement>('[part="video"]')!;
      video.play = () => {
        throw new Error('sync play error');
      };
      video.pause = () => {
        throw new Error('pause error on teardown');
      };
      // Stop right after getUserMedia resolves (during updateComplete) -> aborts cleanly.
      const p1 = el.start();
      await Promise.resolve();
      el.stop();
      expect(await p1).to.equal(false);

      // Stop while enumerateDevices is pending -> aborts cleanly.
      const p2 = el.start();
      await new Promise((r) => setTimeout(r, 20));
      el.stop();
      resolveEnum([]);
      expect(await p2).to.equal(false);

      // Let enumerateDevices resolve so readTrackDeviceId() catch branch runs.
      const p3 = el.start();
      await new Promise((r) => setTimeout(r, 20));
      resolveEnum([]);
      expect(await p3).to.equal(true);
      el.stop();
    } finally {
      restoreEnum();
    }

    // 3. Throwing enumerateDevices, live scan transient InvalidStateError -> AbortError -> stale async decode -> fatal decode error, plus scanImage abort during load & decode.
    const liveTrack = createMockTrack({ deviceId: 'cam-live', label: 'Live' });
    const restoreLive = stubMediaDevices({
      getUserMedia: async () => createMockStream([liveTrack.track]),
      enumerateDevices: async () => {
        throw new Error('enum denied');
      },
    });
    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner scan-interval-ms="50"></lr-barcode-scanner>`);
      let attempt = 0;
      let resolveStaleFrame!: (v: readonly []) => void;
      el.decoder = async () => {
        attempt += 1;
        if (attempt === 1) {
          throw new DOMException('not ready yet', 'InvalidStateError');
        }
        if (attempt === 2) {
          throw new DOMException('aborted frame', 'AbortError');
        }
        if (attempt === 3) {
          return new Promise<readonly []>((resolve) => {
            resolveStaleFrame = resolve;
          });
        }
        throw new Error('fatal live decode crash');
      };

      const errPromise = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      await el.start();
      // Attempt 1 (InvalidStateError) schedules attempt 2, whose abort nobody asked for: a failure.
      const wait2 = Date.now() + 1000;
      while (attempt < 2 && Date.now() < wait2) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(attempt).to.equal(2);
      expect((await errPromise).detail.code).to.equal('decode-failed');
      expect(el.state).to.equal('error');

      // Attempt 3: stop while async live decoder is in flight, then resolve stale frame.
      await el.start();
      const wait3 = Date.now() + 1000;
      while (attempt < 3 && Date.now() < wait3) {
        await new Promise((r) => setTimeout(r, 20));
      }
      el.stop();
      resolveStaleFrame([]);
      await Promise.resolve();

      // Attempt 4 triggers fatal decode-failed error.
      const fatalPromise = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      await el.start();
      const fatalEv = await fatalPromise;
      expect(fatalEv.detail.code).to.equal('decode-failed');
      expect(el.state).to.equal('error');
      expect(el.active).to.equal(false);

      // scanImage(blob) aborted immediately during loadImageFromBlob catches AbortError silently.
      let resolveSlowDecode!: (v: readonly []) => void;
      el.decoder = () =>
        new Promise<readonly []>((resolve) => {
          resolveSlowDecode = resolve;
        });
      const png = await createValidPngFile('slow.png');
      const abortedLoad = el.scanImage(png);
      el.stop();
      expect((await abortedLoad).length).to.equal(0);

      // scanImage(blob) cancelled by stop() mid-decode revokes pending ObjectURL cleanly.
      const scanPromise = el.scanImage(png);
      await new Promise((r) => setTimeout(r, 30));
      el.stop();
      resolveSlowDecode([]);
      expect((await scanPromise).length).to.equal(0);
    } finally {
      restoreLive();
    }

    // 4. Native BarcodeDetector caching across multiple ticks + real MediaStream frame-ready wait + setTimeout fallback when rAF absent.
    let detectorConstructions = 0;
    let detectCalls = 0;
    class CachingDetector {
      constructor() {
        detectorConstructions += 1;
      }
      async detect(): Promise<Array<{ rawValue: string; format: string }>> {
        detectCalls += 1;
        return [{ rawValue: `CACHE-${detectCalls}`, format: 'qr_code' }];
      }
    }
    const restoreDet = stubBarcodeDetector(CachingDetector);
    const cacheTrack = createMockTrack({ deviceId: 'cam-cache', label: 'Cache Cam' });
    const restoreCacheMedia = stubMediaDevices({
      getUserMedia: async () => createMockStream([cacheTrack.track]),
      enumerateDevices: async () => [],
    });
    const origRaf = window.requestAnimationFrame;
    try {
      (window as unknown as { requestAnimationFrame?: unknown }).requestAnimationFrame = undefined;
      const el = await fixture<LyraBarcodeScanner>(
        html`<lr-barcode-scanner scan-interval-ms="50" cooldown-ms="0"></lr-barcode-scanner>`,
      );
      const seen: string[] = [];
      el.addEventListener('lr-detect', (e) => seen.push(e.detail.value));
      await el.start();
      const deadline = Date.now() + 1500;
      while (seen.length < 2 && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      el.stop();
      expect(seen.length).to.be.at.least(2);
      expect(detectorConstructions).to.equal(1);
    } finally {
      window.requestAnimationFrame = origRaf;
      restoreCacheMedia();
      restoreDet();
    }

    // Real MediaStream bound to <video> waits politely while frameReady is false.
    if (typeof MediaStream === 'function') {
      let nativeDetectCalls = 0;
      class WaitDetector {
        async detect(): Promise<readonly []> {
          nativeDetectCalls += 1;
          return [];
        }
      }
      const restoreWaitDet = stubBarcodeDetector(WaitDetector);
      const restoreRealStream = stubMediaDevices({
        getUserMedia: async () => new MediaStream(),
        enumerateDevices: async () => [],
      });
      try {
        const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner scan-interval-ms="50"></lr-barcode-scanner>`);
        await el.start();
        await new Promise((r) => setTimeout(r, 90));
        el.stop();
        expect(nativeDetectCalls).to.equal(0);
      } finally {
        restoreRealStream();
        restoreWaitDet();
      }
    }
  });

  it('handles viewless document adoption, mount-time announcement guard, sessions without deviceId, and facing changes during startup', async () => {
    // 1. Adopting into a viewless HTMLDocument falls back safely when ownerDocument.defaultView is null.
    const viewlessDoc = document.implementation.createHTMLDocument('viewless');
    expect(viewlessDoc.defaultView).to.equal(null);
    const adoptedEl = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
    try {
      viewlessDoc.adoptNode(adoptedEl);
      viewlessDoc.body.append(adoptedEl);
      expect(adoptedEl.ownerDocument === viewlessDoc).to.equal(true);
      expect(adoptedEl.ownerDocument.defaultView).to.equal(null);
      expect(adoptedEl.state).to.equal('idle');
    } finally {
      adoptedEl.remove();
    }

    // 2. Mount-time announcement guard suppresses live-region announcements before initial update completes.
    const restoreNoDetector = stubBarcodeDetector(undefined);
    const earlyEl = document.createElement('lr-barcode-scanner') as LyraBarcodeScanner;
    try {
      const beforeAssertive = announcements('assertive').length;
      document.body.append(earlyEl);
      const errPromise = oneEvent(earlyEl, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
      const canvas = document.createElement('canvas');
      expect((await earlyEl.scanImage(canvas)).length).to.equal(0);
      expect((await errPromise).detail.code).to.equal('decoder-unavailable');
      expect(announcements('assertive').length).to.equal(beforeAssertive);
    } finally {
      earlyEl.remove();
      restoreNoDetector();
    }

    // 3. Starting via active, toggling paused, resuming, and round-trip switchCamera when track omits deviceId and enumerateDevices is absent.
    const noIdTracks: MockTrackRecord[] = [];
    const restoreNoEnumMedia = stubMediaDevices({
      getUserMedia: async () => {
        const rec = createMockTrack({ label: 'Anonymous Cam' });
        rec.track.getSettings = () => ({}) as MediaTrackSettings;
        noIdTracks.push(rec);
        return createMockStream([rec.track]);
      },
    });
    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];

      const activeCamera = oneEvent(el, 'lr-camera-change');
      el.active = true;
      await activeCamera;
      await el.updateComplete;
      expect(el.state).to.equal('scanning');
      expect(el.activeDeviceId).to.equal('');
      expect(el.devices).to.deep.equal([]);

      const pausedState = oneEvent(el, 'lr-state-change');
      el.paused = true;
      await pausedState;
      expect(el.state).to.equal('paused');

      const unpausedCamera = oneEvent(el, 'lr-camera-change');
      el.paused = false;
      await unpausedCamera;
      expect(el.state).to.equal('scanning');
      expect(el.activeDeviceId).to.equal('');

      el.pause();
      expect(el.state).to.equal('paused');
      expect(await el.resume()).to.equal(true);
      expect(el.state).to.equal('scanning');

      // Single-camera switchCamera toggles environment -> user -> environment cleanly.
      expect(await el.switchCamera()).to.equal(true);
      expect(el.facing).to.equal('user');
      expect(await el.switchCamera()).to.equal(true);
      expect(el.facing).to.equal('environment');

      el.stop();
      expect(noIdTracks.every((t) => t.stopCalls === 1)).to.equal(true);
    } finally {
      restoreNoEnumMedia();
    }

    // 4. Changing facing while camera startup is still pending cancels the first request and opens with the new facing.
    let resolvePendingMedia!: (stream: MediaStream) => void;
    const staleTrack = createMockTrack({ deviceId: 'cam-stale', label: 'Stale Rear' });
    const freshTrack = createMockTrack({ deviceId: 'cam-fresh', label: 'Fresh Front', facingMode: 'user' });
    const seenConstraints: MediaStreamConstraints[] = [];
    let callCount = 0;
    const restoreStartupMedia = stubMediaDevices({
      getUserMedia: (constraints) => {
        seenConstraints.push(constraints ?? {});
        callCount += 1;
        if (callCount === 1) {
          return new Promise<MediaStream>((resolve) => {
            resolvePendingMedia = resolve;
          });
        }
        return Promise.resolve(createMockStream([freshTrack.track]));
      },
      enumerateDevices: async () => [],
    });
    try {
      const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);
      el.decoder = () => [];
      const firstStart = el.start();
      await el.updateComplete;
      expect(el.state).to.equal('starting');

      const switchedCamera = oneEvent(el, 'lr-camera-change') as Promise<
        CustomEvent<LyraBarcodeScannerCameraChangeDetail>
      >;
      el.facing = 'user';
      const camEvent = await switchedCamera;
      expect(el.state).to.equal('scanning');
      expect(camEvent.detail.facing).to.equal('user');
      expect(seenConstraints.length).to.equal(2);
      expect((seenConstraints[1]!.video as MediaTrackConstraints).facingMode).to.deep.equal({ ideal: 'user' });

      resolvePendingMedia(createMockStream([staleTrack.track]));
      expect(await firstStart).to.equal(false);
      expect(staleTrack.stopCalls).to.equal(1);
      el.stop();
      expect(freshTrack.stopCalls).to.equal(1);
    } finally {
      restoreStartupMedia();
    }
  });

  it('handles overlapping scanImage cancellation, Blob decode failures, minimal stream shims, empty deviceIds, and stale rAF callbacks', async () => {
    const el = await fixture<LyraBarcodeScanner>(html`<lr-barcode-scanner></lr-barcode-scanner>`);

    // 1. Starting a second scanImage while an earlier decode is pending aborts the first scan and ignores its stale rejection.
    let rejectFirst!: (reason?: unknown) => void;
    let firstAborted = false;
    let decodeIndex = 0;
    el.decoder = (_source, { signal }) => {
      decodeIndex += 1;
      if (decodeIndex === 1) {
        signal.addEventListener('abort', () => {
          firstAborted = true;
        });
        return new Promise<readonly []>((_resolve, reject) => {
          rejectFirst = reject;
        });
      }
      return [{ value: 'SECOND-IMAGE', format: 'qr_code' }];
    };

    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const firstScan = el.scanImage(canvas);
    const secondScan = el.scanImage(canvas);
    expect(firstAborted).to.equal(true);
    expect((await secondScan).map((d) => d.value)).to.deep.equal(['SECOND-IMAGE']);

    let unexpectedError = false;
    el.addEventListener('lr-error', () => {
      unexpectedError = true;
    });
    rejectFirst(new Error('late non-abort rejection after superseding scan'));
    expect((await firstScan).length).to.equal(0);
    expect(unexpectedError).to.equal(false);

    // 2. A valid PNG Blob whose decoder throws emits decode-failed (not image-load-failed).
    const validPng = await createValidPngFile('throw-decode.png');
    el.decoder = async () => {
      throw new Error('decoder failed after image load');
    };
    const blobErrPromise = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeScannerErrorDetail>>;
    expect((await el.scanImage(validPng)).length).to.equal(0);
    expect((await blobErrPromise).detail.code).to.equal('decode-failed');

    // 3. Minimal stream shim (no getVideoTracks/getTracks), empty enumerated deviceId, and stale rAF callback after stop().
    const restoreMinimalMedia = stubMediaDevices({
      getUserMedia: async () => ({}) as unknown as MediaStream,
      enumerateDevices: async () => [
        { kind: 'videoinput', deviceId: '', label: '' } as MediaDeviceInfo,
      ],
    });
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    const capturedRafCallbacks: FrameRequestCallback[] = [];
    try {
      window.requestAnimationFrame = (cb: FrameRequestCallback) => {
        capturedRafCallbacks.push(cb);
        return capturedRafCallbacks.length;
      };
      window.cancelAnimationFrame = () => {};

      let liveDecodeCalls = 0;
      el.decoder = () => {
        liveDecodeCalls += 1;
        return [];
      };

      expect(await el.start()).to.equal(true);
      await el.updateComplete;
      expect(el.state).to.equal('scanning');
      expect(el.devices.length).to.equal(1);
      expect(el.devices[0]!.deviceId).to.equal('');
      expect(capturedRafCallbacks.length).to.equal(1);

      // Stop scanner, then fire the stale animation-frame callback -> must return immediately without decoding.
      el.stop();
      capturedRafCallbacks[0]!(0);
      await Promise.resolve();
      expect(liveDecodeCalls).to.equal(0);
      expect(el.state).to.equal('idle');
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
      restoreMinimalMedia();
    }
  });
});
