import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-qr-code.js';
import { LyraQrCode, type LyraQrCodeErrorCorrection } from '../../lr-qr-code.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

function visibilityGate(el: LyraQrCode): { current: boolean; visible: boolean; known: boolean } {
  return (el as unknown as { visibility: { current: boolean; visible: boolean; known: boolean } }).visibility;
}

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

function politeAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

interface FakeModules {
  size: number;
  get(row: number, col: number): number;
}

interface FakeQrCodeApi {
  create: (value: string, options: { errorCorrectionLevel: string }) => unknown;
}

const RED_IMAGE_DATA =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="10" height="10"%3E%3Crect width="10" height="10" fill="%23ff0000"/%3E%3C/svg%3E';

/** A trivial 1×1-module symbol whose single dark module spans the full rendered canvas. */
function fakeModules(dark: boolean): FakeModules {
  return { size: 1, get: () => (dark ? 1 : 0) };
}

function mixedModules(): FakeModules {
  return {
    size: 2,
    get: (row, col) => (row === 1 && col === 1 ? 1 : 0),
  };
}

function fakeApi(create: FakeQrCodeApi['create']): FakeQrCodeApi {
  return { create };
}

function installFakeLoader(el: LyraQrCode, api: FakeQrCodeApi | null): void {
  (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => Promise.resolve(api);
}

function restoreOwnProperty(
  target: object,
  name: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

async function waitForPart(el: LyraQrCode, part: string): Promise<void> {
  const selector = part === 'canvas' ? 'canvas:not([hidden])' : `[part="${part}"]`;
  await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null);
  await el.updateComplete;
}

// A ready canvas can still be waiting for its first visibility entry. All paint fixtures use
// ordinary sizes below the allocation cap, so wait for their CSS and fixed-2x backing dimensions.
async function waitForInitialPaint(el: LyraQrCode): Promise<void> {
  await waitForPart(el, 'canvas');
  await waitUntil(
    () => el.canvas.style.width === `${el.size}px` &&
      el.canvas.style.height === `${el.size}px` &&
      el.canvas.width === el.size * 2 && el.canvas.height === el.size * 2,
    'the QR canvas did not paint',
  );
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

  it('supports the permanent upstream fill/background properties', async () => {
    const el = (await fixture(html`
      <lr-qr-code size="90" fill="#ff0000" background="#00ff00"></lr-qr-code>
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
    expect(getComputedStyle(el).color).to.not.equal('rgb(255, 0, 0)');
    expect(getComputedStyle(el).backgroundColor).to.not.equal('rgb(0, 255, 0)');
  });

  it('restores the themed paint after removing fill and background', async () => {
    const el = await fixture<LyraQrCode>(html`
      <lr-qr-code size="90" fill="#ff0000" background="#00ff00"
        style="color: rgb(0, 0, 255); background-color: rgb(255, 255, 255)"></lr-qr-code>
    `);
    installFakeLoader(el, fakeApi(() => ({ modules: mixedModules() })));
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.canvas;
    const ctx = canvas.getContext('2d')!;
    const darkCenter = Math.round(canvas.width * 0.75);
    const lightCenter = Math.round(canvas.width * 0.25);
    const pixel = (center: number) => [...ctx.getImageData(center, center, 1, 1).data.slice(0, 3)];
    expect(pixel(darkCenter)).to.deep.equal([255, 0, 0]);
    expect(pixel(lightCenter)).to.deep.equal([0, 255, 0]);

    el.removeAttribute('fill');
    await el.updateComplete;
    expect(el.fill).to.equal('');
    await waitUntil(() => pixel(darkCenter)[2] === 255);
    expect(pixel(darkCenter)).to.deep.equal([0, 0, 255]);
    expect(pixel(lightCenter)).to.deep.equal([0, 255, 0]);

    el.removeAttribute('background');
    await el.updateComplete;
    expect(el.background).to.equal('');
    await waitUntil(() => pixel(lightCenter)[0] === 255);
    expect(pixel(lightCenter)).to.deep.equal([255, 255, 255]);
    expect(pixel(darkCenter)).to.deep.equal([0, 0, 255]);
  });

  it('safely draws a centered embedded image with background, coverage, and padding', async () => {
    let correction = '';
    const el = (await fixture(html`
      <lr-qr-code
        size="100"
        image=${RED_IMAGE_DATA}
        image-background="#0000ff"
        image-coverage="0.5"
        image-padding="5"
        error-correction="L"
        style="--lr-qr-code-fill:#000; --lr-qr-code-bg:#fff"
      ></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi((_value, options) => {
        correction = options.errorCorrectionLevel;
        return { modules: fakeModules(true) };
      }),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    await waitUntil(
      () => Boolean((el as unknown as { loadState?: { image?: HTMLImageElement } }).loadState?.image),
    );
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const backingScale = canvas.width / el.size;
    const center = Math.round(50 * backingScale);
    const padded = Math.round(27 * backingScale);
    expect([...ctx.getImageData(center, center, 1, 1).data.slice(0, 3)]).to.deep.equal([255, 0, 0]);
    expect([...ctx.getImageData(padded, center, 1, 1).data.slice(0, 3)]).to.deep.equal([0, 0, 255]);
    expect(correction).to.equal('H');
  });

  it('draws an embedded image at the default half coverage with no padding when geometry is unset', async () => {
    const el = (await fixture(html`
      <lr-qr-code
        size="100"
        image=${RED_IMAGE_DATA}
        error-correction="L"
        style="--lr-qr-code-fill:#000; --lr-qr-code-bg:#fff"
      ></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(false) })));
    el.value = 'hello';
    await waitForInitialPaint(el);
    await waitUntil(
      () => Boolean((el as unknown as { loadState?: { image?: HTMLImageElement } }).loadState?.image),
    );
    await el.updateComplete;
    expect(el.imageCoverage).to.equal(null);
    expect(el.imagePadding).to.equal(null);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const at = (x: number): number[] => {
      const scale = canvas.width / el.size;
      return [...ctx.getImageData(Math.round(x * scale), Math.round(50 * scale), 1, 1).data.slice(0, 3)];
    };
    // A 50% box centered on a 100px symbol spans 25..75 and, without padding, the square image fills it.
    expect(at(50)).to.deep.equal([255, 0, 0]);
    expect(at(27)).to.deep.equal([255, 0, 0]);
    expect(at(20)).to.not.deep.equal([255, 0, 0]);
  });

  it('rejects an unsafe embedded-image URL without preventing the QR symbol from rendering', async () => {
    const el = (await fixture(html`
      <lr-qr-code image="javascript:alert(1)"></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'hello';
    await waitForPart(el, 'canvas');
    // wait-reason: asserting the unsafe image never loads after the symbol rendered
    await aTimeout(20);
    expect((el.shadowRoot!.querySelector('canvas')) != null).to.equal(true);
    expect(((el as unknown as { loadState: { image?: HTMLImageElement } }).loadState.image) === (undefined)).to.equal(true);
  });

  it('normalizes non-finite/out-of-range embedded-image geometry before drawing', async () => {
    const el = (await fixture(html`<lr-qr-code image=${RED_IMAGE_DATA}></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.imageCoverage = Number.POSITIVE_INFINITY;
    el.imagePadding = -100;
    el.value = 'hello';
    await waitForInitialPaint(el);
    await waitUntil(
      () => Boolean((el as unknown as { loadState?: { image?: HTMLImageElement } }).loadState?.image),
    );
    expect(() => (el as unknown as { draw(): void }).draw()).to.not.throw();
  });

  it('falls back to black fill and a transparent background when computed host colors are empty', async () => {
    const el = (await fixture(html`<lr-qr-code size="40"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: mixedModules() })),
    );
    const originalGetComputedStyle = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (target === el) return { getPropertyValue: () => '' } as unknown as CSSStyleDeclaration;
      return originalGetComputedStyle(target, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      el.value = 'hello';
      await waitForInitialPaint(el);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      const darkCenter = Math.round(canvas.width * 0.75);
      const darkPixel = ctx.getImageData(darkCenter, darkCenter, 1, 1).data;
      expect([...darkPixel.slice(0, 3)]).to.deep.equal([0, 0, 0]);
      const lightCenter = Math.round(canvas.width * 0.25);
      const bgPixel = ctx.getImageData(lightCenter, lightCenter, 1, 1).data;
      expect(bgPixel[3]).to.equal(0);
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
    }
  });

  it('is accessible in the ready state', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'https://example.test';
    await waitForPart(el, 'canvas');
    await expect(el).to.be.accessible();
  });

  it('is accessible in the error state', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, null);
    el.value = 'hello';
    await waitForPart(el, 'error');
    await expect(el).to.be.accessible();
  });

  it('renders the built-in English fallback strings with no locale registered', async () => {
    const empty = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    await empty.updateComplete;
    expect(empty.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('No data');

    const missing = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(missing, null);
    missing.value = 'hello';
    await waitForPart(missing, 'error');
    expect(missing.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'This component needs the optional "qrcode" package installed to render QR codes.',
    );
  });

  it('reaches the rendered error text through a `.strings` override', async () => {
    const el = (await fixture(
      html`<lr-qr-code .strings=${{ qrCodeMissingLibrary: 'Bibliothèque manquante.' }}></lr-qr-code>`,
    )) as LyraQrCode;
    installFakeLoader(el, null);
    el.value = 'hello';
    await waitForPart(el, 'error');
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Bibliothèque manquante.');
  });

  it('chains updated() to super.updated() so a mixin layered under LyraElement would still run', async () => {
    // No shared mixin actually overrides updated() today, so the only way to prove the chain is
    // live (rather than grepping source text for the call) is to patch the base-class hook itself
    // -- the exact hook a future mixin would extend -- and confirm it actually fires.
    const hadOwn = Object.prototype.hasOwnProperty.call(LitElement.prototype, 'updated');
    const original = (LitElement.prototype as unknown as { updated?: (changed: PropertyValues) => void })
      .updated;
    let called = false;
    (LitElement.prototype as unknown as { updated: (changed: PropertyValues) => void }).updated = function (
      this: LitElement,
      changed: PropertyValues,
    ) {
      called = true;
      original?.call(this, changed);
    };
    try {
      const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
      await el.updateComplete;
      expect(called).to.be.true;
    } finally {
      if (hadOwn) {
        (LitElement.prototype as unknown as { updated: unknown }).updated = original;
      } else {
        delete (LitElement.prototype as unknown as { updated?: unknown }).updated;
      }
    }
  });

  it('skips the canvas redraw while scrolled off-screen and catches up once visible again', async () => {
    const el = (await fixture(html`<lr-qr-code size="90"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(parseInt(canvas.style.width, 10)).to.equal(90);

    visibilityGate(el).current = false;
    el.size = 150;
    await el.updateComplete;
    // The canvas geometry-changing redraw was skipped entirely while off-screen.
    expect(parseInt(canvas.style.width, 10)).to.equal(90);

    visibilityGate(el).current = true;
    (el as unknown as { draw(): void }).draw();
    await el.updateComplete;
    expect(parseInt(canvas.style.width, 10)).to.equal(150);
  });

  it('loads and generates while observer visibility is unknown, then paints only after a valid true entry', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    let callback: IntersectionObserverCallback | undefined;
    let observedTarget: Element | undefined;
    class ControlledIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        callback = next;
      }
      observe(target: Element): void {
        observedTarget = target;
      }
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: ControlledIntersectionObserver,
    });

    let el: LyraQrCode | undefined;
    try {
      el = (await fixture(html`<lr-qr-code size="40"></lr-qr-code>`)) as LyraQrCode;
      let loads = 0;
      installFakeLoader(
        el,
        fakeApi(() => {
          loads++;
          return { modules: fakeModules(true) };
        }),
      );
      el.value = 'deferred paint';
      await waitForPart(el, 'canvas');
      const gate = visibilityGate(el);
      const state = {
        get visible() { return gate.visible; },
        get visibilityKnown() { return gate.known; },
      };
      expect(observedTarget === el).to.be.true;
      expect(loads).to.equal(1);
      expect(state.visible).to.be.false;
      expect(state.visibilityKnown).to.be.false;
      expect(el.canvas.width).to.equal(300);

      callback!([], {} as IntersectionObserver);
      callback!([{} as IntersectionObserverEntry], {} as IntersectionObserver);
      const hostileEntry = Object.defineProperty({}, 'target', {
        get: () => { throw new Error('malformed observer entry'); },
      });
      callback!(
        [null, hostileEntry] as unknown as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      );
      const { proxy: revokedEntries, revoke } = Proxy.revocable([], {});
      revoke();
      callback!(revokedEntries as unknown as IntersectionObserverEntry[], {} as IntersectionObserver);
      const throwingEntries = new Proxy([], {
        get(target, key, receiver) {
          if (key === Symbol.iterator) throw new Error('throwing observer entries container');
          return Reflect.get(target, key, receiver);
        },
      });
      callback!(throwingEntries as unknown as IntersectionObserverEntry[], {} as IntersectionObserver);
      expect(el.canvas.width).to.equal(300);
      callback!(
        [{ target: el, isIntersecting: false } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      el.size = 50;
      await el.updateComplete;
      expect(el.canvas.width).to.equal(300);

      callback!(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(el.canvas.width).to.equal(100);
      el.size = 60;
      await el.updateComplete;
      expect(el.canvas.width).to.equal(120);
    } finally {
      el?.remove();
      restoreOwnProperty(window, 'IntersectionObserver', descriptor);
    }
  });

  const eagerVisibilityFallbackCases: ReadonlyArray<readonly [string, () => void]> = [
    [
      'the capability lookup throws',
      () => Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        get: () => { throw new Error('unavailable observer capability'); },
      }),
    ],
    [
      'the constructor throws',
      () => Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: class {
          constructor() { throw new Error('observer constructor failed'); }
        },
      }),
    ],
    [
      'observe throws',
      () => Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: class {
          constructor(_callback: IntersectionObserverCallback) {}
          observe(): void { throw new Error('observer rejected target'); }
          unobserve(): void {}
          disconnect(): void {}
          takeRecords(): IntersectionObserverEntry[] { return []; }
        },
      }),
    ],
  ];

  for (const [name, install] of eagerVisibilityFallbackCases) {
    it(`falls back to eager painting when ${name}`, async () => {
      const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
      install();
      let el: LyraQrCode | undefined;
      try {
        el = (await fixture(html`<lr-qr-code size="40"></lr-qr-code>`)) as LyraQrCode;
        installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
        el.value = 'eager fallback';
        await waitForPart(el, 'canvas');
        const gate = visibilityGate(el);
      const state = {
        get visible() { return gate.visible; },
        get visibilityKnown() { return gate.known; },
      };
        expect(state.visible).to.be.true;
        expect(state.visibilityKnown).to.be.true;
        expect(el.canvas.width).to.equal(80);
      } finally {
        el?.remove();
        restoreOwnProperty(window, 'IntersectionObserver', descriptor);
      }
    });
  }

  it('retires stale observer callbacks across disconnect, reconnect, and owner adoption', async () => {
    interface ObserverRecord {
      callback: IntersectionObserverCallback;
      target?: Element;
      disconnects: number;
    }

    const mainDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    const mainRecords: ObserverRecord[] = [];
    class MainIntersectionObserver {
      readonly record: ObserverRecord;
      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, disconnects: 0 };
        mainRecords.push(this.record);
      }
      observe(target: Element): void {
        this.record.target = target;
      }
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnects++;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: MainIntersectionObserver,
    });

    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;
    const frameDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'IntersectionObserver');
    const frameRecords: ObserverRecord[] = [];
    class FrameIntersectionObserver {
      readonly record: ObserverRecord;
      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, disconnects: 0 };
        frameRecords.push(this.record);
      }
      observe(target: Element): void {
        this.record.target = target;
      }
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnects++;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(frameWindow, 'IntersectionObserver', {
      configurable: true,
      value: FrameIntersectionObserver,
    });

    let el: LyraQrCode | undefined;
    try {
      el = document.createElement('lr-qr-code') as LyraQrCode;
      el.size = 40;
      installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
      document.body.append(el);
      el.value = 'owner generation';
      await waitForPart(el, 'canvas');
      const canvas = el.canvas;
      const gate = visibilityGate(el);
      const state = {
        get visible() { return gate.visible; },
        get visibilityKnown() { return gate.known; },
      };
      expect(mainRecords).to.have.length(1);
      const firstMain = mainRecords[0]!;
      expect(firstMain.target === el).to.be.true;
      firstMain.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(canvas.width).to.equal(80);

      el.remove();
      expect(firstMain.disconnects).to.equal(1);
      document.body.append(el);
      await el.updateComplete;
      expect(mainRecords).to.have.length(2);
      const activeMain = mainRecords[1]!;
      expect(activeMain.target === el).to.be.true;
      el.size = 50;
      await el.updateComplete;
      expect(state.visible).to.be.false;
      expect(state.visibilityKnown).to.be.false;
      expect(canvas.width).to.equal(80);
      firstMain.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(canvas.width).to.equal(80);
      expect(state.visibilityKnown).to.be.false;
      activeMain.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(canvas.width).to.equal(100);

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(activeMain.disconnects).to.equal(1);
      expect(frameRecords).to.have.length(1);
      const activeFrame = frameRecords[0]!;
      expect(activeFrame.target === el).to.be.true;
      el.size = 60;
      await el.updateComplete;
      expect(state.visible).to.be.false;
      expect(state.visibilityKnown).to.be.false;
      expect(canvas.width).to.equal(100);
      activeMain.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(canvas.width).to.equal(100);
      expect(state.visibilityKnown).to.be.false;
      activeFrame.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(canvas.width).to.equal(120);

      el.remove();
      expect(activeFrame.disconnects).to.equal(1);
    } finally {
      el?.remove();
      restoreOwnProperty(window, 'IntersectionObserver', mainDescriptor);
      restoreOwnProperty(frameWindow, 'IntersectionObserver', frameDescriptor);
      iframe.remove();
    }
  });

  it('no-ops draw() while the load state is not ready', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    await el.updateComplete;
    expect(() => (el as unknown as { draw(): void }).draw()).to.not.throw();
    expect(el.canvas.hidden).to.equal(true);
  });

  it('reads the public canvas without throwing before the first render, then resolves to the shadow canvas', async () => {
    const el = document.createElement('lr-qr-code') as LyraQrCode;
    expect(() => el.canvas).to.not.throw();
    expect(el.canvas == null, 'no canvas exists before the element renders').to.equal(true);
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.canvas === el.shadowRoot!.querySelector('canvas')).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('keeps the public canvas identity stable across loading, ready, empty, and reconnect', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    await el.updateComplete;
    const canvas = el.canvas;
    let resolveLoad!: (api: FakeQrCodeApi | null) => void;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () =>
      new Promise((resolve) => { resolveLoad = resolve; });
    el.value = 'stable';
    await waitForPart(el, 'loading');
    expect(el.canvas === canvas).to.equal(true);
    resolveLoad(fakeApi(() => ({ modules: fakeModules(true) })));
    await waitForPart(el, 'canvas');
    expect(el.canvas === canvas).to.equal(true);
    el.value = '';
    await waitForPart(el, 'empty');
    expect(el.canvas === canvas).to.equal(true);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(el.canvas === canvas).to.equal(true);
  });

  it('uses exact fixed-2x allocation ordinarily and caps extreme total pixels uniformly', () => {
    const allocate = (
      LyraQrCode as unknown as {
        canvasAllocation(size: number): {
          cssWidth: number;
          cssHeight: number;
          pixelWidth: number;
          pixelHeight: number;
          scale: number;
          scaleX: number;
          scaleY: number;
        };
      }
    ).canvasAllocation;
    expect(allocate(127)).to.deep.equal({
      cssWidth: 127,
      cssHeight: 127,
      pixelWidth: 254,
      pixelHeight: 254,
      scale: 2,
      scaleX: 2,
      scaleY: 2,
    });
    expect(allocate(127.5).pixelWidth).to.equal(255);
    expect(allocate(127.5).pixelHeight).to.equal(255);
    const capped = allocate(2048);
    expect(capped.pixelWidth).to.be.at.most(4096);
    expect(capped.pixelHeight).to.be.at.most(4096);
    expect(capped.pixelWidth * capped.pixelHeight).to.be.at.most(8_388_608);
    expect(capped.scaleX).to.equal(capped.pixelWidth / 2048);
    expect(capped.scaleY).to.equal(capped.pixelHeight / 2048);
    const hostile = allocate(Number.POSITIVE_INFINITY);
    expect(Number.isFinite(hostile.scale)).to.equal(true);
    expect(hostile.pixelWidth).to.equal(2);
    expect(hostile.pixelHeight).to.equal(2);
  });

  it('no-ops without throwing when the rendering canvas cannot produce a 2D context', async () => {
    const el = (await fixture(html`<lr-qr-code size="40"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as unknown as { getContext: () => null }).getContext = () => null;
    try {
      el.value = 'hello';
      await waitForInitialPaint(el);
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.width).to.be.greaterThan(0);
    // Sanity: the real context works again now that the stub is restored.
    expect(canvas.getContext('2d') !== null).to.equal(true);
  });

  it('rejects a zero-size peer matrix through the localized error state', async () => {
    const el = (await fixture(html`<lr-qr-code size="40"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: { size: 0, get: () => 0 } })),
    );
    el.value = 'hello';
    await waitForPart(el, 'error');
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'This value could not be encoded as a QR code.',
    );
    expect(el.canvas.hidden).to.equal(true);
  });

  it('draws rounded modules via roundRect and skips light modules when radius > 0 on a mixed symbol', async () => {
    const el = (await fixture(html`
      <lr-qr-code size="40" radius="0.5" style="--lr-qr-code-fill: #000; --lr-qr-code-bg: #fff;"></lr-qr-code>
    `)) as LyraQrCode;
    installFakeLoader(
      el,
      fakeApi(() => ({
        modules: { size: 2, get: (row: number, col: number) => (row === 1 && col === 1 ? 1 : 0) },
      })),
    );
    el.value = 'hello';
    await waitForInitialPaint(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const backingScale = canvas.width / el.size;
    // The full canvas is the 2x2 matrix: module (1,1) centers at CSS (30,30), while the light
    // module (0,0) centers at CSS (10,10).
    const darkCenter = Math.round(30 * backingScale);
    const darkPixel = ctx.getImageData(darkCenter, darkCenter, 1, 1).data;
    expect([...darkPixel.slice(0, 3)]).to.deep.equal([0, 0, 0]);
    const lightCenter = Math.round(10 * backingScale);
    const lightPixel = ctx.getImageData(lightCenter, lightCenter, 1, 1).data;
    expect([...lightPixel.slice(0, 3)]).to.deep.equal([255, 255, 255]);
  });

  it('falls back to canvas semantics when attachInternals is unavailable', async () => {
    const prototype = LyraQrCode.prototype as unknown as {
      attachInternals(): ElementInternals;
    };
    const ownDescriptor = Object.getOwnPropertyDescriptor(prototype, 'attachInternals');
    Object.defineProperty(prototype, 'attachInternals', {
      configurable: true,
      value: () => {
        throw new Error('ElementInternals unavailable');
      },
    });
    let el: LyraQrCode;
    try {
      el = document.createElement('lr-qr-code') as LyraQrCode;
    } finally {
      if (ownDescriptor) Object.defineProperty(prototype, 'attachInternals', ownDescriptor);
      else delete (prototype as { attachInternals?: unknown }).attachInternals;
    }

    installFakeLoader(el!, fakeApi(() => ({ modules: fakeModules(true) })));
    el!.label = 'Property fallback';
    el!.setAttribute('aria-label', 'Author label');
    document.body.append(el!);
    try {
      el!.value = 'encoded value';
      await waitForPart(el!, 'canvas');
      expect(el!.canvas.getAttribute('role')).to.equal('img');
      expect(el!.canvas.getAttribute('aria-label')).to.equal('Author label');
      expect(el!.canvas.hasAttribute('aria-hidden')).to.be.false;
    } finally {
      el!.remove();
    }
  });

  it('bounds cloned matrix reads outside the validated module square', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: mixedModules() })));
    el.value = 'bounds';
    await waitForPart(el, 'canvas');
    const modules = (el as unknown as {
      loadState: { modules: { get(row: number, col: number): number } };
    }).loadState.modules;
    expect(modules.get(1.5, 0)).to.equal(0);
    expect(modules.get(-1, 0)).to.equal(0);
    expect(modules.get(0, 2)).to.equal(0);
    expect(modules.get(1, 1)).to.equal(1);
  });

  it('shares pending and decoded logo loads and settles cancelled work on disconnect', async () => {
    const el = document.createElement('lr-qr-code') as LyraQrCode;
    const descriptor = Object.getOwnPropertyDescriptor(window, 'Image');
    const images: FakeImage[] = [];
    class FakeImage extends EventTarget {
      decoding = '';
      naturalWidth = 10;
      naturalHeight = 10;
      src = '';
      constructor() {
        super();
        images.push(this);
      }
      removeAttribute(name: string): void {
        if (name === 'src') this.src = '';
      }
    }
    const load = (src: string) => (el as unknown as {
      loadEmbeddedImage(value: string): Promise<HTMLImageElement | undefined>;
    }).loadEmbeddedImage(src);
    try {
      Object.defineProperty(window, 'Image', { configurable: true, value: FakeImage });
      const first = load('first');
      const shared = load('first');
      expect(images.length).to.equal(1);
      images[0]!.dispatchEvent(new Event('load'));
      expect((await first) === (await shared)).to.be.true;
      expect((await load('first')) === (await first)).to.be.true;
      expect(images.length).to.equal(1);
      let cancelled = false;
      const pending = load('second').then((image) => { cancelled = image === undefined; });
      el.disconnectedCallback();
      await Promise.resolve();
      await Promise.resolve();
      expect(cancelled).to.be.true;
      await pending;
      expect(images[1]!.src).to.equal('');
      images[1]!.dispatchEvent(new Event('load'));
      const restarted = load('second');
      expect(images.length).to.equal(3);
      images[2]!.dispatchEvent(new Event('load'));
      await restarted;
      for (const boundary of ['source', 'empty', 'adoption'] as const) {
        const image = images.length;
        let settled = false;
        const waiting = load(boundary).then((result) => { settled = result === undefined; });
        if (boundary === 'source') {
          const replacement = load('replacement');
          images[image + 1]!.dispatchEvent(new Event('load'));
          await replacement;
        } else if (boundary === 'empty') {
          el.value = '';
          el.generate();
        } else {
          el.adoptedCallback();
        }
        await Promise.resolve();
        await Promise.resolve();
        expect(settled, boundary).to.be.true;
        await waiting;
        expect(images[image]!.src, boundary).to.equal('');
      }
    } finally {
      el.disconnectedCallback();
      if (descriptor) Object.defineProperty(window, 'Image', descriptor);
    }
  });

  it('fails closed when the owner realm has no Image constructor or an image load fails', async () => {
    const el = document.createElement('lr-qr-code') as LyraQrCode;
    const imageDescriptor = Object.getOwnPropertyDescriptor(window, 'Image');
    const loadImage = (src: string) => (
      el as unknown as {
        loadEmbeddedImage(value: string): Promise<HTMLImageElement | undefined>;
      }
    ).loadEmbeddedImage(src);
    try {
      Object.defineProperty(window, 'Image', { configurable: true, value: undefined });
      expect((await loadImage('missing-constructor')) === undefined).to.be.true;

      class FakeImage extends EventTarget {
        decoding = '';
        naturalWidth = 10;
        naturalHeight = 10;

        set src(value: string) {
          if (value === 'zero-width') this.naturalWidth = 0;
          queueMicrotask(() => this.dispatchEvent(new Event(value === 'error' ? 'error' : 'load')));
        }
      }
      Object.defineProperty(window, 'Image', { configurable: true, value: FakeImage });
      expect((await loadImage('error')) === undefined).to.be.true;
      expect((await loadImage('zero-width')) === undefined).to.be.true;
      expect(await loadImage('success')).to.be.instanceOf(FakeImage);
    } finally {
      if (imageDescriptor) Object.defineProperty(window, 'Image', imageDescriptor);
      else delete (window as unknown as { Image?: typeof Image }).Image;
    }
  });

  it('returns before drawing an absent canvas or zero-area embedded image', async () => {
    const el = (await fixture(html`<lr-qr-code size="100"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'draw guards';
    await waitForInitialPaint(el);

    const canvas = el.canvas;
    const context = canvas.getContext('2d')!;
    const fakeImage = { naturalWidth: 10, naturalHeight: 10 } as HTMLImageElement;
    el.imageCoverage = 0;
    expect(() => (
      el as unknown as {
        drawEmbeddedImage(
          ctx: CanvasRenderingContext2D,
          image: HTMLImageElement,
          size: number,
        ): void;
      }
    ).drawEmbeddedImage(context, fakeImage, 100)).to.not.throw();

    el.imageCoverage = 0.5;
    el.imagePadding = 25;
    expect(() => (
      el as unknown as {
        drawEmbeddedImage(
          ctx: CanvasRenderingContext2D,
          image: HTMLImageElement,
          size: number,
        ): void;
      }
    ).drawEmbeddedImage(context, fakeImage, 100)).to.not.throw();

    canvas.remove();
    expect(() => (el as unknown as { draw(): void }).draw()).to.not.throw();
  });

  it('fits comfortably inside a 320px-narrow container at the default size', async () => {
    const wrapper = await fixture(html`<div style="inline-size: 320px"><lr-qr-code></lr-qr-code></div>`);
    const el = wrapper.querySelector('lr-qr-code') as LyraQrCode;
    await el.updateComplete;
    installFakeLoader(
      el,
      fakeApi(() => ({ modules: fakeModules(true) })),
    );
    el.value = 'hello';
    await waitForPart(el, 'canvas');
    const rect = el.getBoundingClientRect();
    expect(rect.width).to.be.lessThan(320);
  });
  it('mounts its announcement regions only once it has a value to encode', async () => {
    const assertive = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;
    const polite = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-qr-code></lr-qr-code></div>`);
    const el = wrapper.querySelector('lr-qr-code') as LyraQrCode;
    await el.updateComplete;
    await twoFrames();
    expect(document.querySelector(assertive) === null && document.querySelector(polite) === null, 'an empty code never announces').to.be.true;
    el.value = 'https://example.test/x';
    await waitUntil(() => document.querySelector(assertive) !== null && document.querySelector(polite) !== null, 'both regions mount when encoding starts');
    el.remove();
  });
});


it('keeps eager QR painting usable when observer setup and cleanup both fail', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  let disconnects = 0;
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: class {
    observe(): void { throw new Error('Observer setup unavailable'); }
    disconnect(): void { disconnects++; throw new Error('Observer cleanup unavailable'); }
  } });
  let el: LyraQrCode | undefined;
  try {
    el = await fixture<LyraQrCode>(html`<lr-qr-code size="40"></lr-qr-code>`);
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'eager fallback';
    await waitForInitialPaint(el);
    expect(disconnects).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    el.size = 60;
    await waitForInitialPaint(el);
  } finally { el?.remove(); restoreOwnProperty(window, 'IntersectionObserver', descriptor); }
});

it('retires observer callbacks despite cleanup failure and paints after reconnect', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const NativeObserver = window.IntersectionObserver;
  const observers: FailingCleanupObserver[] = [];
  class FailingCleanupObserver extends NativeObserver {
    constructor(private readonly callback: IntersectionObserverCallback) { super(callback); observers.push(this); }
    override observe(target: Element): void { this.deliver(target, true); }
    deliver(target: Element, isIntersecting: boolean): void {
      const rect = new DOMRectReadOnly(0, 0, 40, 40);
      const entry: IntersectionObserverEntry = { target, isIntersecting, boundingClientRect: rect,
        intersectionRect: rect, rootBounds: rect, intersectionRatio: isIntersecting ? 1 : 0, time: performance.now() };
      this.callback([entry], this);
    }
    override disconnect(): void { throw new Error('Observer cleanup unavailable'); }
  }
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: FailingCleanupObserver });
  let el: LyraQrCode | undefined;
  try {
    el = await fixture<LyraQrCode>(html`<lr-qr-code size="40"></lr-qr-code>`);
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'reconnected code';
    await waitForInitialPaint(el);
    const first = observers[0]!;
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    expect(observers.length).to.equal(2);
    first.deliver(el, false);
    el.size = 60;
    await waitForInitialPaint(el);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  } finally { el?.remove(); restoreOwnProperty(window, 'IntersectionObserver', descriptor); }
});

it('paints an adopted QR code without a browsing context and resumes in its original document', async () => {
  const el = await fixture<LyraQrCode>(html`<lr-qr-code size="40" fill="#000000" background="#ffffff"></lr-qr-code>`);
  installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
  const parent = el.parentElement!;
  const detachedDocument = document.implementation.createHTMLDocument('QR preview');
  try {
    // A document without a view deliberately uses concrete color fallbacks.
    expectDevWarning('lyra-qr-code-invalid-color');
    detachedDocument.body.append(detachedDocument.adoptNode(el));
    el.value = 'standalone document';
    await waitForInitialPaint(el);
    expect(Array.from(el.canvas.getContext('2d')?.getImageData(40, 40, 1, 1).data ?? [])).to.deep.equal([0, 0, 0, 255]);
    expect(el.ownerDocument.defaultView === null).to.equal(true);
    expect(el.isConnected).to.equal(true);
    parent.append(document.adoptNode(el));
    el.size = 60;
    await waitForInitialPaint(el);
  } finally { el.remove(); }
});

it('keeps the QR symbol usable when a platform image source setter rejects its logo', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'Image');
  let attempts = 0;
  class RejectedImage extends EventTarget {
    naturalWidth = 0;
    naturalHeight = 0;
    set src(_value: string) { attempts++; throw new Error('Image assignment unavailable'); }
    removeAttribute(_name: string): void {}
  }
  Object.defineProperty(window, 'Image', { configurable: true, value: RejectedImage });
  let el: LyraQrCode | undefined;
  try {
    el = await fixture<LyraQrCode>(html`<lr-qr-code size="40"></lr-qr-code>`);
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.image = RED_IMAGE_DATA;
    el.value = 'logo fallback';
    await waitForInitialPaint(el);
    expect(attempts).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(el.canvas.getContext('2d')!.getImageData(40, 40, 1, 1).data[3]).to.equal(255);
  } finally { el?.remove(); restoreOwnProperty(window, 'Image', descriptor); }
});

describe('lr-qr-code paint batching', () => {
  it('fills every dark module with one path fill', async () => {
    const fills = { count: 0 };
    const original = CanvasRenderingContext2D.prototype.fill;
    CanvasRenderingContext2D.prototype.fill = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      fills.count += 1;
      return (original as (...a: unknown[]) => void).apply(this, args);
    } as typeof original;
    try {
      const el = (await fixture(html`<lr-qr-code radius="0.4"></lr-qr-code>`)) as LyraQrCode;
      installFakeLoader(el, fakeApi(() => ({ modules: { size: 4, get: () => 1 } })));
      el.value = 'hello';
      await waitForInitialPaint(el);
      fills.count = 0;
      el.size = 120;
      await el.updateComplete;
      await aTimeout(0);
      expect(fills.count).to.be.lessThan(2);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const centre = Math.round(canvas.width / 2);
      expect([...canvas.getContext('2d')!.getImageData(centre, centre, 1, 1).data.slice(0, 3)]).to.deep.equal([0, 0, 0]);
    } finally {
      CanvasRenderingContext2D.prototype.fill = original;
    }
  });
});

it('uses the value as the name when label is whitespace-only', () => {
  // Not connected, so the optional peer is never requested (its load diagnostic would leak).
  const el = document.createElement('lr-qr-code') as LyraQrCode;
  el.value = 'https://example.com/x';
  el.label = '   ';
  expect((el as unknown as { accessibleName(): string }).accessibleName()).to.equal('https://example.com/x');
});

it('ignores a whitespace-only host aria-label in the canvas fallback name', () => {
  const el = document.createElement('lr-qr-code') as LyraQrCode;
  el.value = 'https://example.com/y';
  el.setAttribute('aria-label', '   ');
  expect((el as unknown as { accessibleName(): string }).accessibleName()).to.equal('https://example.com/y');
});

it('falls back to the default error correction for a non-string assignment', () => {
  const el = document.createElement('lr-qr-code') as LyraQrCode;
  const fallback = el.errorCorrection;
  el.errorCorrection = 'q' as LyraQrCodeErrorCorrection;
  expect(el.errorCorrection).to.equal('Q');
  expect(() => { el.errorCorrection = null as unknown as LyraQrCodeErrorCorrection; }).to.not.throw();
  expect(el.errorCorrection).to.equal(fallback);
});

it('does not announce loading once the work it described has ended before the next render', async () => {
  const el = (await fixture(html`<lr-qr-code .strings=${{ loading: 'QR loading probe' }}></lr-qr-code>`)) as LyraQrCode;
  (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () =>
    Promise.resolve(fakeApi(() => ({ modules: fakeModules(true) })));
  el.value = 'first';
  await waitForPart(el, 'canvas');
  const announced = () => politeAnnouncements().filter((text) => text === 'QR loading probe').length;
  const before = announced();
  el.generate();
  el.value = '';
  await el.updateComplete;
  await waitForPart(el, 'empty');
  await aTimeout(0);
  expect(announced()).to.equal(before);
});

it('keeps long state text inside the code box', async () => {
  const el = (await fixture(html`<lr-qr-code size="128" .strings=${{ noData: 'Nothing-to-encode-'.repeat(6) }}></lr-qr-code>`)) as LyraQrCode;
  const box = el.shadowRoot!.querySelector<HTMLElement>('[part="qr-code"]')!.getBoundingClientRect();
  const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!;
  expect(empty.getBoundingClientRect().width <= box.width + 0.5).to.equal(true);
  expect(empty.scrollWidth <= empty.clientWidth).to.equal(true);
});

it('does not re-encode on reconnect when the embedded image is blank or unsafe', async () => {
  for (const image of ['   ', 'javascript:alert(1)']) {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    let loads = 0;
    (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => {
      loads++;
      return Promise.resolve(fakeApi(() => ({ modules: fakeModules(true) })));
    };
    el.image = image;
    el.value = 'reconnect';
    await waitForPart(el, 'canvas');
    const settled = loads;
    const parent = el.parentElement!;
    el.remove();
    // wait-reason: let the deferred disconnect teardown run before reconnecting
    await aTimeout(0);
    parent.append(el);
    await el.updateComplete;
    await aTimeout(0);
    expect(loads, image).to.equal(settled);
    expect(el.shadowRoot!.querySelector('canvas:not([hidden])') !== null, image).to.equal(true);
  }
});

describe('lr-qr-code input normalization', () => {
  it('draws with fallback colors after nullish or non-string fill, background, and imageBackground writes', async () => {
    const el = (await fixture(html`<lr-qr-code size="20" style="color: rgb(0, 128, 0)"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.value = 'hello';
    el.image = RED_IMAGE_DATA;
    await waitForInitialPaint(el);
    for (const hostile of [null, undefined, 42, {}] as unknown[]) {
      el.fill = hostile as string;
      el.background = hostile as string;
      el.imageBackground = hostile as string;
      await el.updateComplete;
    }
    const pixel = el.canvas.getContext('2d')!.getImageData(1, 1, 1, 1).data;
    expect([pixel[0], pixel[1], pixel[2]]).to.deep.equal([0, 128, 0]);
  });

  it('reads value and label back as strings after attribute removal and non-string writes', async () => {
    const el = (await fixture(html`<lr-qr-code value="abc" label="Code"></lr-qr-code>`)) as LyraQrCode;
    installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
    el.removeAttribute('value');
    el.removeAttribute('label');
    expect(el.value).to.equal('');
    expect(el.label).to.equal('');
    el.value = 12345 as unknown as string;
    expect(el.value).to.equal('12345');
    el.value = ['segment'] as unknown as string;
    el.label = { text: 'x' } as unknown as string;
    expect(el.value).to.equal('');
    expect(el.label).to.equal('');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')).to.not.equal(null);
  });

  it('fails a value longer than any QR symbol can hold without invoking the peer encoder', async () => {
    const el = (await fixture(html`<lr-qr-code></lr-qr-code>`)) as LyraQrCode;
    const lengths: number[] = [];
    installFakeLoader(el, fakeApi((value) => {
      lengths.push(value.length);
      return { modules: fakeModules(true) };
    }));
    el.value = '1'.repeat(7_089);
    await waitForPart(el, 'canvas');
    expect(lengths).to.deep.equal([7_089]);
    el.value = '1'.repeat(7_090);
    await waitForPart(el, 'error');
    expect(lengths).to.deep.equal([7_089]);
    expect(el.getAttribute('aria-busy')).to.equal('false');
  });

  it('validates the embedded-image URL with the owner document realm', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameWindow = iframe.contentWindow! as unknown as typeof globalThis;
      const frameDocument = iframe.contentDocument!;
      const OwnerURL = frameWindow.URL;
      let ownerUrlConstructions = 0;
      Object.defineProperty(frameWindow, 'URL', {
        configurable: true,
        value: new Proxy(OwnerURL, {
          construct(target, args) {
            ownerUrlConstructions += 1;
            return Reflect.construct(target, args) as object;
          },
        }),
      });
      const el = document.createElement('lr-qr-code') as LyraQrCode;
      installFakeLoader(el, fakeApi(() => ({ modules: fakeModules(true) })));
      el.value = 'hello';
      el.image = 'https://example.test/logo.png';
      frameDocument.body.append(el);
      await el.updateComplete;
      await waitUntil(() => ownerUrlConstructions > 0);
      el.remove();
    } finally {
      iframe.remove();
    }
  });
});
