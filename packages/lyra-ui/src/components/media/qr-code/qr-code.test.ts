import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-qr-code.js';
import { LyraQrCode, type LyraQrCodeErrorCorrection } from '../../lr-qr-code.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import {
  visibilityGate,
  politeAnnouncements,
  type FakeModules,
  type FakeQrCodeApi,
  RED_IMAGE_DATA,
  fakeModules,
  mixedModules,
  fakeApi,
  installFakeLoader,
  waitForPart,
  waitForInitialPaint,
} from '../../../../test/qr-code-fixtures.js';

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

function semanticInternals(el: LyraQrCode): ElementInternals {
  const internals = (el as unknown as { accessibilityInternals?: ElementInternals })
    .accessibilityInternals;
  expect(internals !== undefined).to.equal(true);
  return internals!;
}

describe('lr-qr-code', () => {
  it('preloads the optional QR peer without generating a code', async () => {
    // `preload()` always goes through the real, non-injectable module-level `loadQrCodeCached()`
    // (unlike every other test here, which overrides the per-instance `loadLibrary` seam) --
    // by design, since its whole purpose is priming the actual peer for a real application.
    // `qrcode` is a genuine multi-file CommonJS package with no single-file browser bundle
    // (qr-code-peer.docs.test.mjs pins the real module under Node), so this test browser cannot
    // resolve it. Its fixed development-only
    // diagnostic is expected; stub `console.warn` locally so it does not trip strict-console mode.
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => { warnings.push(args); };
    try {
      const preloadResult: Promise<boolean> = LyraQrCode.preload();
      const loaded = await preloadResult;
      // The peer cannot be resolved by this runner, so preload must report failure and the fixed
      // diagnostic fires; a resolving peer would flip both and need this expectation revisited.
      expect(loaded).to.equal(false);
      expect(warnings.length).to.be.at.most(1);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('exposes generate() as a synchronous void trigger', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    const result: void = el.generate();
    expect(result).to.equal(undefined);
  });

  it('defaults value/label/size/radius/errorCorrection to their documented values', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    expect(el.value).to.equal('');
    expect(el.label).to.equal('');
    expect(el.size).to.equal(128);
    expect(el.radius).to.equal(0);
    expect(el.errorCorrection).to.equal('H');
    expect(el.fill).to.equal('');
    expect(el.background).to.equal('');
    expect(el.image).to.equal(null);
    expect(el.imageBackground).to.equal(null);
    expect(el.imageCoverage).to.equal(null);
    expect(el.imagePadding).to.equal(null);
  });

  it('renders the empty state and never loads the optional peer when value is empty', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    let calls = 0;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => {
      calls++;
      return Promise.resolve(null);
    };
    await el.updateComplete;
    // wait-reason: asserting no peer load / no state change happens after the empty render
    await aTimeout(20);
    const empty = el.shadowRoot!.querySelector('[part="empty"]');
    expect((empty) != null).to.equal(true);
    expect(empty!.textContent).to.equal('No data');
    expect(el.canvas.hidden).to.equal(true);
    expect(el.canvas === el.shadowRoot!.querySelector('canvas')).to.equal(true);
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelector('[role="img"]') == null).to.be.true;
    expect(calls).to.equal(0);
  });

  it('no longer exposes the removed base part alias on the wrapper', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[part~="qr-code"]') as HTMLElement;
    expect(wrapper.part.contains('qr-code')).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part~="base"]').length).to.equal(0);
  });

  it('shows the loading state while the optional peer is first loading', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => new Promise(() => {});
    el.value = 'hello';
    await waitForPart(el, 'loading');
    expect(el.shadowRoot!.querySelector('[part="loading"]')!.textContent).to.equal('Loading…');
    expect(el.canvas.hidden).to.equal(true);
    expect(el.getAttribute('aria-busy')).to.equal('true');
  });

  it('publishes honest initial busy semantics without announcing a mount', async () => {
    const el = document.createElement('lr-qr-code') as LyraQrCode;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () =>
      new Promise(() => {});
    el.value = 'declarative pending';
    await fixture(el);
    await waitForPart(el, 'loading');
    expect(el.getAttribute('aria-busy')).to.equal('true');
    expect(semanticInternals(el).role).to.equal('img');
    expect(semanticInternals(el).ariaLabel).to.equal('declarative pending');
    expect(politeAnnouncements()).to.deep.equal([]);
  });

  it('announces only a post-mount loading transition and publishes true/false busy on the host', async () => {
    const el = document.createElement('lr-qr-code') as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'ready first';
    await fixture(el);
    await waitForPart(el, 'canvas');
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(politeAnnouncements()).to.deep.equal([]);

    let resolveLoad!: (api: FakeQrCodeApi | null) => void;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () =>
      new Promise((resolve) => { resolveLoad = resolve; });
    el.value = 'next value';
    await waitForPart(el, 'loading');
    expect(el.getAttribute('aria-busy')).to.equal('true');
    expect(politeAnnouncements()).to.deep.equal(['Loading…']);
    resolveLoad(fakeApi(() => ({ modules: fakeModules(true) })));
    await waitForPart(el, 'canvas');
    expect(el.getAttribute('aria-busy')).to.equal('false');
  });

  it('shows the missing-library error when the optional peer fails to load', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, null);
    el.value = 'hello';
    await waitForPart(el, 'error');
    const error = el.shadowRoot!.querySelector('[part="error"]')!;
    expect(error.getAttribute('role')).to.equal(null);
    expect(error.textContent).to.equal('This component needs the optional "qrcode" package installed to render QR codes.');
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(assertiveAnnouncements()).to.deep.equal([
      'This component needs the optional "qrcode" package installed to render QR codes.',
    ]);
  });

  it('re-localizes a visible error when the strings change after it was shown', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, null);
    el.value = 'hello';
    await waitForPart(el, 'error');
    el.strings = { qrCodeMissingLibrary: 'Bibliothèque manquante' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Bibliothèque manquante');
  });

  it('shows the generation-failed error when encoding throws', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => {
        throw new Error('boom');
      }),
    );
    el.value = 'hello';
    await waitForPart(el, 'error');
    const error = el.shadowRoot!.querySelector('[part="error"]')!;
    expect(error.getAttribute('role')).to.equal(null);
    expect(error.textContent).to.equal('This value could not be encoded as a QR code.');
    el.value = 'hello again';
    await el.updateComplete;
    await waitUntil(() => assertiveAnnouncements().length === 2);
    expect(assertiveAnnouncements()).to.deep.equal([
      'This value could not be encoded as a QR code.',
      'This value could not be encoded as a QR code.',
    ]);
  });

  const malformedMatrixCases: ReadonlyArray<readonly [string, () => unknown]> = [
    ['a null create result', () => null],
    ['a missing modules object', () => ({})],
    ['a zero size', () => ({ modules: { size: 0, get: () => 0 } })],
    ['a fractional size', () => ({ modules: { size: 1.5, get: () => 0 } })],
    ['a non-finite size', () => ({ modules: { size: Number.NaN, get: () => 0 } })],
    ['more than the QR version-40 maximum', () => ({ modules: { size: 178, get: () => 0 } })],
    ['a missing module reader', () => ({ modules: { size: 1 } })],
    ['a non-bit module value', () => ({ modules: { size: 1, get: () => '1' } })],
    ['a throwing module reader', () => ({ modules: { size: 1, get: () => { throw new Error('hostile'); } } })],
    ['a hostile size getter', () => ({ modules: Object.defineProperty({}, 'size', { get(): never { throw new Error('hostile'); } }) })],
  ];

  for (const [name, result] of malformedMatrixCases) {
    it(`fails closed through the localized error state for ${name}`, async () => {
      const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
      installFakeLoader(el, fakeApi(result));
      el.value = 'malformed peer result';
      await waitForPart(el, 'error');
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'This value could not be encoded as a QR code.',
      );
      expect(el.getAttribute('aria-busy')).to.equal('false');
      expect(el.canvas.hidden).to.equal(true);
    });
  }

  it('clones the validated matrix once so peer mutation and hostile later reads cannot alter redraws', async () => {
    const bits = [0, 0, 0, 1];
    let reads = 0;
    const peerModules: FakeModules = {
      size: 2,
      get(row, col) {
        reads++;
        return bits[row * 2 + col]!;
      },
    };
    const el = (await fixture(html`
      <lr-qr-code size="40" style="color: #000; background-color: #fff"></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: peerModules })));
    el.value = 'owned snapshot';
    await waitForInitialPaint(el);
    expect(reads).to.equal(4);
    bits.fill(1);
    peerModules.get = () => { throw new Error('must not be read after normalization'); };
    expect(() => el.refreshTheme()).to.not.throw();
    expect(reads).to.equal(4);
    const lightCenter = Math.round(el.canvas.width * 0.25);
    expect([
      ...el.canvas.getContext('2d')!.getImageData(lightCenter, lightCenter, 1, 1).data.slice(0, 3),
    ]).to.deep.equal([255, 255, 255]);
  });

  it('ignores a pending peer-load result if the element is disconnected before it resolves', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    let resolveLoad!: (api: FakeQrCodeApi | null) => void;
    const pending = new Promise<FakeQrCodeApi | null>((resolve) => {
      resolveLoad = resolve;
    });
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => pending;
    el.value = 'hello';
    await waitForPart(el, 'loading');
    el.remove();
    resolveLoad(fakeApi(() => ({ modules: fakeModules(true) })));
    // wait-reason: asserting a detached element ignores the late load result (nothing to await)
    await aTimeout(20);
    expect(el.isConnected).to.be.false;
    expect(el.canvas.hidden).to.equal(true);
  });

  it('ignores a stale generate() call if the generation advances while the peer loader is still pending', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    let createCalls = 0;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => {
      // Simulates a second generate() call (e.g. a rapid `value` change) winning the race and
      // advancing the generation counter before this call's own peer load resolves.
      (el as unknown as { generation: number }).generation++;
      return Promise.resolve(
        fakeApi(() => {
          createCalls++;
          return { modules: fakeModules(true) };
        }),
      );
    };
    el.value = 'hello';
    await el.updateComplete;
    // wait-reason: asserting create() is never called while the loader is pending
    await aTimeout(20);
    expect(createCalls).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="loading"]')).to.exist;
  });

  it('discards a successful create() result if the generation advances synchronously while create() runs', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => {
        // The injectable `create()` seam is the only thing that runs between the two
        // post-await generation checks (there's no `await` in between), so a stale
        // generation there has to come from `create()` itself mutating it.
        (el as unknown as { generation: number }).generation++;
        return { modules: fakeModules(true) };
      }),
    );
    el.value = 'hello';
    await el.updateComplete;
    // wait-reason: asserting a stale-generation result is discarded (nothing observable to await)
    await aTimeout(20);
    expect(el.canvas.hidden).to.equal(true);
  });

  it('discards an error result if the generation advances synchronously while create() throws', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => {
        (el as unknown as { generation: number }).generation++;
        throw new Error('boom');
      }),
    );
    el.value = 'hello';
    await el.updateComplete;
    // wait-reason: asserting a discarded error result never renders
    await aTimeout(20);
    expect(el.shadowRoot!.querySelector('[part="error"]') == null).to.be.true;
  });

  it('restarts generation on reconnect when a pending result was discarded while detached', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    let resolveLoad!: (api: FakeQrCodeApi | null) => void;
    const pending = new Promise<FakeQrCodeApi | null>((resolve) => {
      resolveLoad = resolve;
    });
    let loads = 0;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => {
      loads++;
      return pending;
    };
    el.value = 'reconnect';
    await waitForPart(el, 'loading');
    const parent = el.parentElement!;

    el.remove();
    resolveLoad(fakeApi(() => ({ modules: fakeModules(true) })));
    // wait-reason: asserting a detached element ignores the late load result (nothing to await)
    await aTimeout(20);
    expect(el.canvas.hidden).to.equal(true);

    parent.append(el);
    await waitForPart(el, 'canvas');
    expect(loads).to.equal(2);
  });

  it('renders a canvas sized to `size` CSS px with the pinned fixed-2x backing store', async () => {
    const el = (await fixture(html`
      <lr-qr-code
        size="90"
        style="--lr-qr-code-fill: #000; --lr-qr-code-bg: #fff;"
      ></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(parseInt(canvas.style.width, 10)).to.equal(90);
    expect(parseInt(canvas.style.height, 10)).to.equal(90);
    expect(canvas.width).to.equal(180);
    expect(canvas.height).to.equal(180);
  });

  it('normalizes error-correction: lowercase valid letters upper-case, invalid values fall back to H', async () => {
    const lower = (await fixture(html`<lr-qr-code error-correction="l"></lr-qr-code>`)) as LyraQrCode;
    expect(lower.errorCorrection).to.equal('L');

    const bogus = (await fixture(html`<lr-qr-code error-correction="bogus"></lr-qr-code>`)) as LyraQrCode;
    expect(bogus.errorCorrection).to.equal('H');

    lower.errorCorrection = 'q' as LyraQrCodeErrorCorrection;
    expect(lower.errorCorrection).to.equal('Q');
  });

  it('falls back to the default error-correction level when the attribute is removed', async () => {
    const el = (await fixture(html`<lr-qr-code error-correction="l"></lr-qr-code>`)) as LyraQrCode;
    expect(el.errorCorrection).to.equal('L');
    el.removeAttribute('error-correction');
    await el.updateComplete;
    expect(el.errorCorrection).to.equal('H');
  });

  it('clamps radius and size to their documented ranges', async () => {
    const el = (await fixture(html`<lr-qr-code radius="-1" size="0"></lr-qr-code>`)) as LyraQrCode;
    expect(el.radius).to.equal(0);
    expect(el.size).to.equal(1);

    el.radius = 5;
    expect(el.radius).to.equal(0.5);
    el.size = 99999;
    expect(el.size).to.equal(2048);
    el.size = Number.NaN;
    expect(el.size).to.equal(128);
  });

  it('uses the host as the single semantic owner and resolves its default name from `value`', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'https://example.test';
    await waitForPart(el, 'canvas');
    expect(semanticInternals(el).role).to.equal('img');
    expect(semanticInternals(el).ariaLabel).to.equal('https://example.test');
    expect(el.canvas.getAttribute('role')).to.equal(null);
    expect(el.canvas.getAttribute('aria-label')).to.equal(null);
    expect(el.canvas.getAttribute('aria-hidden')).to.equal('true');
    expect(() => (
      el as unknown as { announcements: { adopted(): void } }
    ).announcements.adopted()).to.not.throw();
  });

  it('`label` overrides `value` for the accessible name', async () => {
    const el = (await fixture(html`<lr-qr-code label="My QR code"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'https://example.test';
    await waitForPart(el, 'canvas');
    expect(semanticInternals(el).ariaLabel).to.equal('My QR code');
  });

  it('preserves an author host `aria-label` without duplicating it onto the canvas', async () => {
    const el = (await fixture(html`<lr-qr-code aria-label="Host label"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'https://example.test';
    await waitForPart(el, 'canvas');
    expect(el.getAttribute('aria-label')).to.equal('Host label');
    expect(semanticInternals(el).ariaLabel).to.equal('https://example.test');
    expect(el.canvas.getAttribute('aria-label')).to.equal(null);
  });

  it('keeps host `aria-label` authoritative over the internals label fallback', async () => {
    const el = (await fixture(
      html`<lr-qr-code label="Label fallback" aria-label="Host label"></lr-qr-code>`,
    )) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'https://example.test';
    await waitForPart(el, 'canvas');
    expect(el.getAttribute('aria-label')).to.equal('Host label');
    expect(semanticInternals(el).ariaLabel).to.equal('Label fallback');
    expect(el.canvas.getAttribute('aria-label')).to.equal(null);
  });

  it('preserves an explicit empty host aria-label, updates it live, and keeps internals as the fallback', async () => {
    const el = (await fixture(
      html`<lr-qr-code label="Label fallback" aria-label=""></lr-qr-code>`,
    )) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'https://example.test';
    await waitForPart(el, 'canvas');
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(semanticInternals(el).ariaLabel).to.equal('Label fallback');

    el.setAttribute('aria-label', 'Live QR label');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Live QR label');
    expect(el.canvas.getAttribute('aria-label')).to.equal(null);

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal(null);
    expect(semanticInternals(el).ariaLabel).to.equal('Label fallback');
  });

  it('refreshTheme() redraws from the cached matrix without recalling loadLibrary/create', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    let loadCalls = 0;
    let createCalls = 0;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => {
      loadCalls++;
      return Promise.resolve(
        fakeApi(() => {
          createCalls++;
          return { modules: fakeModules(true) };
        }),
      );
    };
    el.value = 'hello';
    await waitForInitialPaint(el);
    expect(loadCalls).to.equal(1);
    expect(createCalls).to.equal(1);

    el.refreshTheme();
    await el.updateComplete;
    expect(loadCalls).to.equal(1);
    expect(createCalls).to.equal(1);
  });

  it('keeps a fixed 2x backing for size 127 independently of live DPR', async () => {
    const el = (await fixture(html`<lr-qr-code size="127"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.canvas;
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    try {
      for (const dpr of [1, 1.25, 2.625, 4]) {
        Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });
        (el as unknown as { draw(): void }).draw();
        expect(canvas.width).to.equal(254);
        expect(canvas.height).to.equal(254);
      }
    } finally {
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('uses the adopted owner realm for observers, styles, images, and cleanup', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalIntersectionObserver = Object.getOwnPropertyDescriptor(
      frameWindow,
      'IntersectionObserver',
    );
    const originalImage = Object.getOwnPropertyDescriptor(frameWindow, 'Image');
    let observerConstructions = 0;
    let observerDisconnects = 0;
    let observedInOwnerRealm = false;
    let ownerObserverCallback: IntersectionObserverCallback | undefined;
    class OwnerIntersectionObserver {
      constructor(callback: IntersectionObserverCallback) {
        observerConstructions += 1;
        ownerObserverCallback = callback;
      }
      observe(target: Element): void {
        observedInOwnerRealm = target.ownerDocument === frameDocument;
      }
      unobserve(): void {}
      disconnect(): void {
        observerDisconnects += 1;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(frameWindow, 'IntersectionObserver', {
      configurable: true,
      value: OwnerIntersectionObserver,
    });

    const NativeOwnerImage = frameWindow.Image;
    let ownerImageConstructions = 0;
    const OwnerImage = new Proxy(NativeOwnerImage, {
      construct(target, argumentsList) {
        ownerImageConstructions += 1;
        return Reflect.construct(target, argumentsList);
      },
    });
    Object.defineProperty(frameWindow, 'Image', { configurable: true, value: OwnerImage });

    const el = document.createElement('lr-qr-code') as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.size = 40;
    try {
      document.body.append(el);
      await el.updateComplete;
      const initialCanvas = el.canvas;
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      el.value = 'owner realm';
      await waitForPart(el, 'canvas');
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      expect(canvas === initialCanvas).to.equal(true);
      expect(observerConstructions).to.equal(1);
      expect(observedInOwnerRealm).to.be.true;
      ownerObserverCallback!(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(canvas.width).to.equal(80);
      expect(canvas.height).to.equal(80);

      const originalGetComputedStyleDescriptor = Object.getOwnPropertyDescriptor(
        frameWindow,
        'getComputedStyle',
      );
      const originalGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);
      let ownerStyleReads = 0;
      Object.defineProperty(frameWindow, 'getComputedStyle', {
        configurable: true,
        value: (element: Element, pseudo?: string | null) => {
          ownerStyleReads += 1;
          return originalGetComputedStyle(element, pseudo);
        },
      });
      try {
        el.refreshTheme();
        expect(ownerStyleReads).to.be.greaterThan(0);
      } finally {
        if (originalGetComputedStyleDescriptor) {
          Object.defineProperty(frameWindow, 'getComputedStyle', originalGetComputedStyleDescriptor);
        } else {
          delete (frameWindow as unknown as { getComputedStyle?: typeof getComputedStyle })
            .getComputedStyle;
        }
      }

      const embedded = await (
        el as unknown as {
          loadEmbeddedImage(src: string): Promise<HTMLImageElement | undefined>;
        }
      ).loadEmbeddedImage(RED_IMAGE_DATA);
      expect(ownerImageConstructions).to.equal(1);
      expect(embedded?.ownerDocument === frameDocument).to.be.true;
    } finally {
      el.remove();
      if (originalIntersectionObserver) {
        Object.defineProperty(frameWindow, 'IntersectionObserver', originalIntersectionObserver);
      } else {
        delete (frameWindow as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
      if (originalImage) Object.defineProperty(frameWindow, 'Image', originalImage);
      else delete (frameWindow as unknown as { Image?: typeof Image }).Image;
      iframe.remove();
      expect(observerDisconnects).to.equal(1);
    }
  });

  it('restores visibility and redraws after reconnecting into a realm without IntersectionObserver', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalIntersectionObserver = Object.getOwnPropertyDescriptor(
      frameWindow,
      'IntersectionObserver',
    );
    Object.defineProperty(frameWindow, 'IntersectionObserver', {
      configurable: true,
      value: undefined,
    });

    const el = document.createElement('lr-qr-code') as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.size = 90;
    try {
      document.body.append(el);
      el.value = 'reconnect without observer';
      await waitForInitialPaint(el);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      expect(parseInt(canvas.style.width, 10)).to.equal(90);

      visibilityGate(el).current = false;
      el.size = 150;
      await el.updateComplete;
      expect(parseInt(canvas.style.width, 10)).to.equal(90);

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(parseInt(canvas.style.width, 10)).to.equal(150);
    } finally {
      el.remove();
      if (originalIntersectionObserver) {
        Object.defineProperty(frameWindow, 'IntersectionObserver', originalIntersectionObserver);
      } else {
        delete (frameWindow as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
      iframe.remove();
    }
  });

  it('redraws (coalesced) when an ancestor theme attribute mutates, via the shared ThemeWatcher', async () => {
    const el = (await fixture(html`<lr-qr-code size="90"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    let refreshCalls = 0;
    const originalRefreshTheme = el.refreshTheme.bind(el);
    el.refreshTheme = () => {
      refreshCalls++;
      originalRefreshTheme();
    };
    // A burst of watched-attribute writes must coalesce to a single refresh.
    el.setAttribute('data-theme', 'a');
    el.setAttribute('data-color-scheme', 'b');
    // wait-reason: asserting a burst of attribute writes coalesces to one refresh (no further refresh arrives)
    await aTimeout(20);
    expect(refreshCalls).to.equal(1);
  });

  it('warns once and falls back to #000000 for an invalid fill property', async () => {
    const el = (await fixture(
      html`<lr-qr-code fill="not-a-color"></lr-qr-code>`,
    )) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    const originalWarn = console.warn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    runtime.litIssuedWarnings = new Set();
    try {
      el.value = 'hello';
      await waitForInitialPaint(el);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      const center = Math.round(canvas.width / 2);
      const pixel = ctx.getImageData(center, center, 1, 1).data;
      expect(pixel[0]).to.equal(0);
      expect(pixel[1]).to.equal(0);
      expect(pixel[2]).to.equal(0);
      expect(calls).to.have.length(1);
      const diagnostic = calls.flat().map(String).join(' ');
      expect(diagnostic).to.equal('<lr-qr-code> received an invalid color and used its fallback color.');
      expect(diagnostic).to.not.contain('not-a-color');

      // A second draw with the same bad value must not warn again.
      el.refreshTheme();
      expect(calls).to.have.length(1);
    } finally {
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }
  });

  it('keeps invalid-color diagnostics silent when Lit development diagnostics are unavailable', async () => {
    const el = (await fixture(html`<lr-qr-code fill="not-a-color"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    const originalWarn = console.warn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    delete runtime.litIssuedWarnings;
    try {
      el.value = 'production diagnostic';
      await waitForInitialPaint(el);
      expect(calls).to.have.length(0);
    } finally {
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }
  });

  for (const color of ['#010203', 'rgb(1 2 3)']) {
    it(`accepts the valid color ${color} when it collides with the first validation sentinel`, async () => {
      const el = (await fixture(html`<lr-qr-code size="90" .fill=${color}></lr-qr-code>`)) as LyraQrCode;
      installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
      el.value = 'hello';
      await waitForInitialPaint(el);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const center = Math.round(canvas.width / 2);
      expect([...canvas.getContext('2d')!.getImageData(center, center, 1, 1).data.slice(0, 3)])
        .to.deep.equal([1, 2, 3]);
    });
  }

  it('resolves token-valued fill and background colors in the live theme scope', async () => {
    const el = (await fixture(html`
      <lr-qr-code
        size="90"
        fill="var(--qr-test-fill)"
        background="var(--qr-test-background)"
        style="--qr-test-fill: rgb(255, 0, 0); --qr-test-background: rgb(0, 0, 255)"
      ></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: mixedModules() })));
    el.value = 'hello';
    await waitForInitialPaint(el);
    const ctx = el.canvas.getContext('2d')!;
    const pixel = (x: number, y: number): number[] => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
    expect(pixel(Math.round(el.canvas.width * 0.75), Math.round(el.canvas.height * 0.75))).to.deep.equal([255, 0, 0]);
    expect(pixel(Math.round(el.canvas.width * 0.25), Math.round(el.canvas.height * 0.25))).to.deep.equal([0, 0, 255]);
  });

  it('paints a one-module symbol to every full-canvas edge without injecting a quiet zone', async () => {
    const el = (await fixture(html`
      <lr-qr-code size="40" style="color: #000; background-color: #fff"></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'full canvas';
    await waitForInitialPaint(el);
    const ctx = el.canvas.getContext('2d')!;
    for (const [x, y] of [
      [0, 0],
      [el.canvas.width - 1, 0],
      [0, el.canvas.height - 1],
      [el.canvas.width - 1, el.canvas.height - 1],
    ]) {
      expect([...ctx.getImageData(x!, y!, 1, 1).data.slice(0, 3)]).to.deep.equal([0, 0, 0]);
    }
  });

  it('paints the resolved fill/background colors correctly when both are valid', async () => {
    const el = (await fixture(html`
      <lr-qr-code
        size="90"
        style="--lr-qr-code-fill: #000; --lr-qr-code-bg: #fff;"
      ></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: mixedModules() })),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const darkCenter = Math.round(canvas.width * 0.75);
    const darkPixel = ctx.getImageData(darkCenter, darkCenter, 1, 1).data;
    expect([...darkPixel.slice(0, 3)]).to.deep.equal([0, 0, 0]);
    const bgCenter = Math.round(canvas.width * 0.25);
    const bgPixel = ctx.getImageData(bgCenter, bgCenter, 1, 1).data;
    expect([...bgPixel.slice(0, 3)]).to.deep.equal([255, 255, 255]);
  });

  it('ignores the retired background token while canonical bg paints the canvas', async () => {
    const paintedBackground = async (style: string): Promise<number[]> => {
      const el = (await fixture(html`<lr-qr-code size="90" style=${style}></lr-qr-code>`)) as LyraQrCode;
      installFakeLoader(el, fakeApi(() => ({ modules: mixedModules() })));
      el.value = 'hello';
      await waitForInitialPaint(el);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const lightCenter = Math.round(canvas.width * 0.25);
      return [...canvas.getContext('2d')!.getImageData(lightCenter, lightCenter, 1, 1).data.slice(0, 3)];
    };
    expect(await paintedBackground('--lr-qr-code-fill: #000; --lr-qr-code-background: rgb(0, 0, 255)')).to.deep.equal(await paintedBackground('--lr-qr-code-fill: #000'));
    expect(
      await paintedBackground('--lr-qr-code-fill: #000; --lr-qr-code-background: rgb(0, 0, 255); --lr-qr-code-bg: rgb(0, 255, 0)'),
    ).to.deep.equal([0, 255, 0]);
  });

  it('uses standard host color/background-color for canvas paint', async () => {
    const el = (await fixture(html`
      <lr-qr-code size="90" style="color: rgb(255, 0, 0); background-color: rgb(0, 255, 0)"></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: mixedModules() })));
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const darkCenter = Math.round(canvas.width * 0.75);
    const lightCenter = Math.round(canvas.width * 0.25);
    expect([...ctx.getImageData(darkCenter, darkCenter, 1, 1).data.slice(0, 3)]).to.deep.equal([255, 0, 0]);
    expect([...ctx.getImageData(lightCenter, lightCenter, 1, 1).data.slice(0, 3)]).to.deep.equal([0, 255, 0]);
  });
});
