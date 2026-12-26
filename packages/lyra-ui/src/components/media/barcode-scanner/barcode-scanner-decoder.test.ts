import { expect } from '@open-wc/testing';
import {
  BARCODE_SCANNER_FACINGS,
  BARCODE_SCANNER_STATES,
  buildMediaConstraints,
  classifyCameraError,
  createNativeBarcodeDetector,
  EMPTY_FORMATS,
  formatsAttributeConverter,
  getNativeBarcodeDetectorCtor,
  inferFacingFromTrackOrLabel,
  isAbortError,
  isNativeBarcodeDetectorSupported,
  isVideoFrameReady,
  loadImageFromBlob,
  normalizeDetections,
  normalizeFormatsInput,
  shouldEmitDetection,
  stopMediaStream,
  trackSupportsTorch,
  type NativeBarcodeDetectorConstructorLike,
} from './barcode-scanner-decoder.js';

describe('barcode-scanner-decoder helpers', () => {
  it('exports canonical facing and state tuples', () => {
    expect(BARCODE_SCANNER_FACINGS).to.deep.equal(['environment', 'user']);
    expect(BARCODE_SCANNER_STATES).to.deep.equal(['idle', 'starting', 'scanning', 'paused', 'error']);
  });

  it('normalizes formats from strings, arrays, and invalid inputs cleanly', () => {
    expect(normalizeFormatsInput(null)).to.equal(EMPTY_FORMATS);
    expect(normalizeFormatsInput(undefined)).to.equal(EMPTY_FORMATS);
    expect(normalizeFormatsInput('')).to.equal(EMPTY_FORMATS);
    expect(normalizeFormatsInput('  ,  ')).to.equal(EMPTY_FORMATS);
    expect(normalizeFormatsInput(42)).to.equal(EMPTY_FORMATS);
    expect(normalizeFormatsInput(' QR_CODE, ean_13  qr_code , ')).to.deep.equal(['qr_code', 'ean_13']);
    expect(normalizeFormatsInput(['Code_128', 123 as unknown as string, '', 'code_128', 'upc_a'])).to.deep.equal([
      'code_128',
      'upc_a',
    ]);

    const revoked = Proxy.revocable(['qr_code'], {});
    revoked.revoke();
    expect(normalizeFormatsInput(revoked.proxy)).to.equal(EMPTY_FORMATS);
    expect(normalizeFormatsInput(['qr_code', ...new Array<string>(3)])).to.deep.equal(['qr_code']);

    expect(formatsAttributeConverter.fromAttribute!('qr_code, ean_13')).to.deep.equal(['qr_code', 'ean_13']);
    expect(formatsAttributeConverter.fromAttribute!(null)).to.equal(EMPTY_FORMATS);
    expect(formatsAttributeConverter.toAttribute!([])).to.equal(null);
    expect(formatsAttributeConverter.toAttribute!(['QR_CODE', 'ean_13'])).to.equal('qr_code,ean_13');
  });

  it('detects and constructs native BarcodeDetector with and without getSupportedFormats', async () => {
    expect(getNativeBarcodeDetectorCtor(null)).to.equal(null);
    expect(isNativeBarcodeDetectorSupported(null)).to.equal(false);
    expect(isNativeBarcodeDetectorSupported({} as unknown as Window)).to.equal(false);
    expect(await createNativeBarcodeDetector(['qr_code'], null)).to.equal(null);

    const receivedOptions: Array<{ formats?: string[] } | undefined> = [];
    class FakeDetector {
      static async getSupportedFormats(): Promise<string[]> {
        return ['qr_code', 'ean_13'];
      }
      constructor(options?: { formats?: string[] }) {
        receivedOptions.push(options);
      }
      async detect(): Promise<readonly []> {
        return [];
      }
    }
    const fakeWin = { BarcodeDetector: FakeDetector } as unknown as Window;
    expect(isNativeBarcodeDetectorSupported(fakeWin)).to.equal(true);
    expect(await createNativeBarcodeDetector([], fakeWin)).to.be.instanceOf(FakeDetector);
    expect(receivedOptions.at(-1)).to.equal(undefined);

    await createNativeBarcodeDetector(['qr_code', 'unsupported_fmt'], fakeWin);
    expect(receivedOptions.at(-1)).to.deep.equal({ formats: ['qr_code'] });

    // When no requested format intersects supported formats, falls back to requested list.
    await createNativeBarcodeDetector(['custom_fmt'], fakeWin);
    expect(receivedOptions.at(-1)).to.deep.equal({ formats: ['custom_fmt'] });

    // Throwing getSupportedFormats falls through gracefully.
    class ThrowingSupportedDetector {
      static async getSupportedFormats(): Promise<string[]> {
        throw new Error('boom');
      }
      constructor(options?: { formats?: string[] }) {
        receivedOptions.push(options);
      }
      async detect(): Promise<readonly []> {
        return [];
      }
    }
    await createNativeBarcodeDetector(
      ['ean_8'],
      { BarcodeDetector: ThrowingSupportedDetector } as unknown as Window,
    );
    expect(receivedOptions.at(-1)).to.deep.equal({ formats: ['ean_8'] });

    // Detector without getSupportedFormats static helper constructs directly.
    const NoStaticCtor = class {
      constructor(options?: { formats?: string[] }) {
        receivedOptions.push(options);
      }
      async detect(): Promise<readonly []> {
        return [];
      }
    } as unknown as NativeBarcodeDetectorConstructorLike;
    await createNativeBarcodeDetector(['code_39'], { BarcodeDetector: NoStaticCtor } as unknown as Window);
    expect(receivedOptions.at(-1)).to.deep.equal({ formats: ['code_39'] });
  });

  it('normalizes detections from custom decoders and native BarcodeDetector results', () => {
    expect(normalizeDetections(null, [])).to.deep.equal([]);
    expect(normalizeDetections([], [])).to.deep.equal([]);

    // All-invalid cornerPoints array normalizes to undefined.
    const invalidPts = normalizeDetections(
      [{ value: 'NO-PTS', format: 'qr_code', cornerPoints: [{ x: Number.NaN, y: 1 }] }],
      [],
    );
    expect(invalidPts[0]!.cornerPoints).to.equal(undefined);

    const box = new DOMRectReadOnly(1, 2, 30, 40);
    const items = normalizeDetections(
      [
        null,
        { value: '' },
        { rawValue: 123 },
        {
          rawValue: '4006381333931',
          format: 'EAN_13',
          boundingBox: box,
          cornerPoints: [
            { x: 1, y: 2 },
            { x: Number.NaN, y: 5 },
            null,
            { x: 31, y: 42 },
          ],
        },
        {
          value: 'CUSTOM-1',
          format: '  ',
          raw: { source: 'wasm' },
          boundingBox: { x: 1, y: 2, width: Number.POSITIVE_INFINITY, height: 10 },
          cornerPoints: [],
        },
      ],
      [],
    );

    expect(items.length).to.equal(2);
    expect(items[0]!.value).to.equal('4006381333931');
    expect(items[0]!.format).to.equal('ean_13');
    expect(items[0]!.boundingBox).to.equal(box);
    expect(items[0]!.cornerPoints).to.deep.equal([
      { x: 1, y: 2 },
      { x: 31, y: 42 },
    ]);
    expect(items[1]!.value).to.equal('CUSTOM-1');
    expect(items[1]!.format).to.equal('unknown');
    expect(items[1]!.raw).to.deep.equal({ source: 'wasm' });
    expect(items[1]!.boundingBox).to.equal(undefined);
    expect(items[1]!.cornerPoints).to.equal(undefined);

    // Format filtering keeps only matching formats.
    const filtered = normalizeDetections(
      [
        { value: 'A', format: 'qr_code' },
        { value: 'B', format: 'ean_13' },
      ],
      ['qr_code'],
    );
    expect(filtered.map((d) => d.value)).to.deep.equal(['A']);
  });

  it('classifies camera errors, abort errors, facing inference, torch capabilities, and stream teardown', () => {
    expect(classifyCameraError({ name: 'NotAllowedError' })).to.equal('permission-denied');
    expect(classifyCameraError({ name: 'PermissionDeniedError' })).to.equal('permission-denied');
    expect(classifyCameraError({ name: 'SecurityError' })).to.equal('permission-denied');
    expect(classifyCameraError({ name: 'NotFoundError' })).to.equal('not-found');
    expect(classifyCameraError({ name: 'DevicesNotFoundError' })).to.equal('not-found');
    expect(classifyCameraError({ name: 'NotReadableError' })).to.equal('not-readable');
    expect(classifyCameraError({ name: 'TrackStartError' })).to.equal('not-readable');
    expect(classifyCameraError({ name: 'AbortError' })).to.equal('not-readable');
    expect(classifyCameraError({ name: 'OverconstrainedError' })).to.equal('overconstrained');
    expect(classifyCameraError({ name: 'ConstraintNotSatisfiedError' })).to.equal('overconstrained');
    expect(classifyCameraError(new Error('other'))).to.equal('camera-error');
    expect(classifyCameraError({ name: undefined })).to.equal('camera-error');
    expect(classifyCameraError(null)).to.equal('camera-error');

    expect(isAbortError(new DOMException('aborted', 'AbortError'))).to.equal(true);
    expect(isAbortError(new Error('nope'))).to.equal(false);
    expect(isAbortError(null)).to.equal(false);

    const userTrack = { getSettings: () => ({ facingMode: 'user' }) } as unknown as MediaStreamTrack;
    const envTrack = { getSettings: () => ({ facingMode: 'environment' }) } as unknown as MediaStreamTrack;
    const brokenTrack = {
      getSettings: () => {
        throw new Error('restricted');
      },
    } as unknown as MediaStreamTrack;
    expect(inferFacingFromTrackOrLabel(userTrack, 'Back Camera', 'environment')).to.equal('user');
    expect(inferFacingFromTrackOrLabel(envTrack, 'Front Camera', 'user')).to.equal('environment');
    expect(inferFacingFromTrackOrLabel(brokenTrack, 'FaceTime HD Camera', 'environment')).to.equal('user');
    expect(inferFacingFromTrackOrLabel(null, 'Rear Wide Camera', 'user')).to.equal('environment');
    expect(inferFacingFromTrackOrLabel(null, 'USB Webcam', 'user')).to.equal('user');

    expect(trackSupportsTorch(null)).to.equal(false);
    expect(trackSupportsTorch({} as MediaStreamTrack)).to.equal(false);
    expect(
      trackSupportsTorch({ getCapabilities: () => ({ torch: true }) } as unknown as MediaStreamTrack),
    ).to.equal(true);
    expect(
      trackSupportsTorch({ getCapabilities: () => ({ torch: false }) } as unknown as MediaStreamTrack),
    ).to.equal(false);
    expect(
      trackSupportsTorch({
        getCapabilities: () => {
          throw new Error('unsupported');
        },
      } as unknown as MediaStreamTrack),
    ).to.equal(false);

    let stopped = 0;
    stopMediaStream(null);
    stopMediaStream({
      getTracks: () => [
        null as unknown as MediaStreamTrack,
        {
          stop: () => {
            throw new Error('already stopped');
          },
        } as unknown as MediaStreamTrack,
        {
          stop: () => {
            stopped += 1;
          },
        } as unknown as MediaStreamTrack,
      ],
    } as unknown as MediaStream);
    expect(stopped).to.equal(1);

    expect(buildMediaConstraints('user')).to.deep.equal({
      audio: false,
      video: { facingMode: { ideal: 'user' } },
    });
    expect(buildMediaConstraints('environment', 'cam-2')).to.deep.equal({
      audio: false,
      video: { deviceId: { exact: 'cam-2' } },
    });

    expect(isVideoFrameReady(null)).to.equal(false);
    expect(isVideoFrameReady({ readyState: 1, videoWidth: 640, videoHeight: 480 } as HTMLVideoElement)).to.equal(
      false,
    );
    expect(isVideoFrameReady({ readyState: 2, videoWidth: 0, videoHeight: 480 } as HTMLVideoElement)).to.equal(false);
    expect(isVideoFrameReady({ readyState: 2, videoWidth: 640, videoHeight: 480 } as HTMLVideoElement)).to.equal(true);
  });

  it('deduplicates detections within cooldown and caps tracking map size', () => {
    const map = new Map<string, number>();
    const det = { value: 'ABC', format: 'code_128' };
    expect(shouldEmitDetection(map, det, 1000, 0)).to.equal(true);
    expect(shouldEmitDetection(map, det, 1000, 1500)).to.equal(true);
    expect(shouldEmitDetection(map, det, 2000, 1500)).to.equal(false);
    expect(shouldEmitDetection(map, det, 2500, 1500)).to.equal(true);

    // Exceeding 128 distinct values evicts the oldest entries cleanly.
    for (let i = 0; i < 140; i += 1) {
      expect(shouldEmitDetection(map, { value: `CODE-${i}`, format: 'qr_code' }, 3000 + i, 5000)).to.equal(true);
    }
    expect(map.size).to.equal(128);
  });

  it('handles loadImageFromBlob abort, zero dimensions, idempotent/throwing revoke, and missing URL/Image APIs cleanly', async () => {
    const preAborted = new AbortController();
    preAborted.abort();
    let preAbortedErr: unknown = null;
    try {
      await loadImageFromBlob(new Blob(['x'], { type: 'image/png' }), document, preAborted.signal);
    } catch (err) {
      preAbortedErr = err;
    }
    expect(isAbortError(preAbortedErr)).to.equal(true);

    // Zero-dimension loaded image rejects and revokes object URL cleanly.
    let revokedCount = 0;
    class ZeroDimImage extends EventTarget {
      naturalWidth = 0;
      naturalHeight = 0;
      decoding = '';
      set src(_v: string) {
        queueMicrotask(() => this.dispatchEvent(new Event('load')));
      }
      removeAttribute(): void {}
    }
    const zeroDoc = {
      defaultView: {
        URL: {
          createObjectURL: () => 'blob:zero',
          revokeObjectURL: () => {
            revokedCount += 1;
            throw new Error('ignore revoke error');
          },
        },
        Image: ZeroDimImage,
      },
    } as unknown as Document;
    let zeroErr: unknown = null;
    try {
      await loadImageFromBlob(new Blob(['x']), zeroDoc);
    } catch (err) {
      zeroErr = err;
    }
    expect(zeroErr instanceof Error).to.equal(true);
    expect(revokedCount).to.equal(1);

    // Mid-flight abort revokes URL, clears src, and rejects with AbortError.
    let clearedSrc = false;
    class HangingImage extends EventTarget {
      naturalWidth = 10;
      naturalHeight = 10;
      decoding = '';
      src = '';
      removeAttribute(): void {
        clearedSrc = true;
      }
    }
    let abortRevoked = 0;
    const hangingDoc = {
      defaultView: {
        URL: {
          createObjectURL: () => 'blob:hang',
          revokeObjectURL: () => {
            abortRevoked += 1;
          },
        },
        Image: HangingImage,
      },
    } as unknown as Document;
    const midAbort = new AbortController();
    const pending = loadImageFromBlob(new Blob(['x']), hangingDoc, midAbort.signal);
    midAbort.abort();
    let midErr: unknown = null;
    try {
      await pending;
    } catch (err) {
      midErr = err;
    }
    expect(isAbortError(midErr)).to.equal(true);
    expect(clearedSrc).to.equal(true);
    expect(abortRevoked).to.equal(1);

    // Idempotent revoke() only calls revokeObjectURL once.
    let goodRevoked = 0;
    class GoodImage extends EventTarget {
      naturalWidth = 4;
      naturalHeight = 4;
      decoding = '';
      set src(_v: string) {
        queueMicrotask(() => this.dispatchEvent(new Event('load')));
      }
    }
    const goodDoc = {
      defaultView: {
        URL: {
          createObjectURL: () => 'blob:good',
          revokeObjectURL: () => {
            goodRevoked += 1;
          },
        },
        Image: GoodImage,
      },
    } as unknown as Document;
    const loaded = await loadImageFromBlob(new Blob(['x']), goodDoc);
    loaded.revoke();
    loaded.revoke();
    expect(goodRevoked).to.equal(1);

    // Missing URL/Image globals rejects cleanly without throwing synchronously.
    const fakeDoc = { defaultView: { URL: null, Image: null } } as unknown as Document;
    let missingErr: unknown = null;
    try {
      await loadImageFromBlob(new Blob(['x'], { type: 'image/png' }), fakeDoc);
    } catch (err) {
      missingErr = err;
    }
    expect(missingErr instanceof Error).to.equal(true);

    // Default global helpers work with omitted win argument.
    expect(typeof isNativeBarcodeDetectorSupported()).to.equal('boolean');
    expect(getNativeBarcodeDetectorCtor() === null || typeof getNativeBarcodeDetectorCtor() === 'function').to.equal(true);
  });
});
