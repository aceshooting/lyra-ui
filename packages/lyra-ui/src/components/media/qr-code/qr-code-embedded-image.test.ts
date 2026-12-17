import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-qr-code.js';
import { LyraQrCode } from '../../lr-qr-code.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import {
  visibilityGate,
  type FakeQrCodeApi,
  RED_IMAGE_DATA,
  fakeModules,
  mixedModules,
  fakeApi,
  installFakeLoader,
  restoreOwnProperty,
  waitForPart,
  waitForInitialPaint,
} from '../../../../test/qr-code-fixtures.js';

// The optional qrcode peer is not served to the browser here, so its one-time warning is expected.
expectDevWarning('lyra-qr-code-peer-unavailable');

describe('lr-qr-code: image, embedded', () => {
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
