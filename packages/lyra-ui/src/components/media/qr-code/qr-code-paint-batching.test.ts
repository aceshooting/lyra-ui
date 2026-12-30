import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-qr-code.js';
import { LyraQrCode, type LyraQrCodeErrorCorrection } from '../../lr-qr-code.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import {
  politeAnnouncements,
  type FakeQrCodeApi,
  RED_IMAGE_DATA,
  fakeModules,
  fakeApi,
  installFakeLoader,
  restoreOwnProperty,
  waitForPart,
  waitForInitialPaint,
} from '../../../../test/qr-code-fixtures.js';

// The optional qrcode peer is not served to the browser here, so its one-time warning is expected.
expectDevWarning('lyra-qr-code-peer-unavailable');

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
    let loads = 0;
    (el as unknown as { loadLibrary: () => Promise<null> }).loadLibrary = () => { loads += 1; return Promise.resolve(null); };
    el.value = '1'.repeat(7_090);
    await waitForPart(el, 'error');
    expect(loads, 'the peer is not even loaded').to.equal(0);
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

  for (const [next, encoded] of [['', []], ['second', ['second']]] as const) {
    it(`encodes nothing for a value that ${next ? 'another one replaces' : 'is cleared'} while the encoder loads`, async () => {
      const el = await fixture<LyraQrCode>(html`<lr-qr-code></lr-qr-code>`);
      const created: string[] = [];
      let loaded!: () => void;
      const library = new Promise<FakeQrCodeApi>((resolve) => {
        loaded = () => resolve(fakeApi((value) => {
          created.push(value);
          if (!value) throw new Error('No input text');
          return { modules: fakeModules(true) };
        }));
      });
      let loads = 0;
      (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi> }).loadLibrary = () => { loads += 1; return library; };
      el.value = 'first';
      await waitUntil(() => loads === 1, 'the encoder loads');
      loaded();
      el.value = next;
      await el.updateComplete;
      await aTimeout(0);
      await el.updateComplete;
      expect(created).to.deep.equal(encoded);
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    });
  }
});

it('draws the loading and the empty state once per new value', async () => {
  const el = await fixture<LyraQrCode>(html`<lr-qr-code size="40"></lr-qr-code>`);
  Object.assign(el, { loadLibrary: () => new Promise(() => undefined) });
  let draws = 0;
  const render = el.render.bind(el);
  el.render = () => { draws += 1; return render(); };
  for (const [value, busy] of [['first', 'true'], ['second', 'true'], ['', 'false'], ['third', 'true']] as const) {
    draws = 0;
    el.value = value;
    await el.updateComplete;
    await aTimeout(0);
    await el.updateComplete;
    expect(draws, `draws for "${value}"`).to.equal(1);
    expect(el.getAttribute('aria-busy')).to.equal(busy);
  }
});
