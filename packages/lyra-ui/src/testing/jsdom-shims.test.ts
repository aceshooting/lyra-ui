import { expect } from '@open-wc/testing';
import { installJsdomAdoptedStyleSheetsShim, installJsdomBrowserApiShims, installJsdomFormAssociatedShim, installJsdomShims } from './jsdom-shims.js';

interface FakeSheetPrototype {
  replaceSync?: (text: string) => void;
  replace?: (text: string) => Promise<unknown>;
}

/** Prototypes shaped like jsdom 30: constructable sheets with replace()/replaceSync(), no adoptedStyleSheets. */
function jsdomLikeTargets(sheetMethods = true): {
  documentPrototype: object;
  shadowRootPrototype: object;
  styleSheetPrototype: FakeSheetPrototype;
  isJsdom: () => boolean;
} {
  const styleSheetPrototype: FakeSheetPrototype = sheetMethods
    ? { replaceSync(): void {}, replace(): Promise<unknown> { return Promise.resolve(this); } }
    : {};
  return { documentPrototype: {}, shadowRootPrototype: {}, styleSheetPrototype, isJsdom: () => true };
}

type Adopting = { adoptedStyleSheets: unknown[] };

describe('installJsdomAdoptedStyleSheetsShim', () => {
  it('adds an inert adoptedStyleSheets to Document and ShadowRoot, satisfying Lit\'s adoption check', () => {
    const targets = jsdomLikeTargets();
    const restore = installJsdomAdoptedStyleSheetsShim(targets);
    try {
      expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(true);
      expect('adoptedStyleSheets' in targets.shadowRootPrototype).to.equal(true);
      expect('replace' in targets.styleSheetPrototype).to.equal(true);

      const root = Object.create(targets.shadowRootPrototype) as Adopting;
      const other = Object.create(targets.shadowRootPrototype) as Adopting;
      expect(root.adoptedStyleSheets).to.deep.equal([]);
      expect(root.adoptedStyleSheets === root.adoptedStyleSheets, 'one live array per root').to.equal(true);
      const first = { name: 'first' };
      const second = { name: 'second' };
      root.adoptedStyleSheets = [first];
      root.adoptedStyleSheets.push(second);
      expect(root.adoptedStyleSheets).to.deep.equal([first, second]);
      expect(other.adoptedStyleSheets, 'roots do not share sheets').to.deep.equal([]);

      const source = [first];
      root.adoptedStyleSheets = source;
      source.push(second);
      expect(root.adoptedStyleSheets, 'assignment copies, like the platform').to.deep.equal([first]);
      expect(() => { (root as { adoptedStyleSheets: unknown }).adoptedStyleSheets = null; }).to.throw(TypeError);
    } finally {
      restore();
    }
    expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(false);
    expect('adoptedStyleSheets' in targets.shadowRootPrototype).to.equal(false);
  });

  it('keeps a jsdom release\'s own replace()/replaceSync() and adds inert ones only where missing', async () => {
    const native = jsdomLikeTargets();
    const { replaceSync, replace } = native.styleSheetPrototype;
    const restoreNative = installJsdomAdoptedStyleSheetsShim(native);
    expect(native.styleSheetPrototype.replaceSync === replaceSync).to.equal(true);
    expect(native.styleSheetPrototype.replace === replace).to.equal(true);
    restoreNative();
    expect(native.styleSheetPrototype.replaceSync === replaceSync).to.equal(true);

    const older = jsdomLikeTargets(false);
    const restore = installJsdomAdoptedStyleSheetsShim(older);
    try {
      const sheet = Object.create(older.styleSheetPrototype) as Required<FakeSheetPrototype>;
      expect(() => sheet.replaceSync(':host{display:block}')).to.not.throw();
      expect(await sheet.replace(':host{color:red}')).to.equal(sheet);
    } finally {
      restore();
    }
    expect('replace' in older.styleSheetPrototype).to.equal(false);
    expect('replaceSync' in older.styleSheetPrototype).to.equal(false);
  });

  it('installs once: a second call neither re-patches nor breaks the first restore', () => {
    const targets = jsdomLikeTargets(false);
    const restore = installJsdomAdoptedStyleSheetsShim(targets);
    const descriptor = Object.getOwnPropertyDescriptor(targets.documentPrototype, 'adoptedStyleSheets');
    installJsdomAdoptedStyleSheetsShim(targets)();
    expect(Object.getOwnPropertyDescriptor(targets.documentPrototype, 'adoptedStyleSheets')).to.deep.equal(descriptor);
    restore();
    expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(false);

    const secondRestore = installJsdomAdoptedStyleSheetsShim(targets);
    restore();
    expect('adoptedStyleSheets' in targets.documentPrototype, 'stale restore must not clobber subsequent install').to.equal(true);
    expect('replaceSync' in targets.styleSheetPrototype).to.equal(true);

    const customReplaceSync = (): void => {};
    targets.styleSheetPrototype.replaceSync = customReplaceSync;
    secondRestore();
    expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(false);
    expect(targets.styleSheetPrototype.replaceSync === customReplaceSync).to.equal(true);
  });

  it('is a no-op outside jsdom, and wherever adoptedStyleSheets already exists', () => {
    const notJsdom = { ...jsdomLikeTargets(), isJsdom: () => false };
    installJsdomAdoptedStyleSheetsShim(notJsdom)();
    expect('adoptedStyleSheets' in notJsdom.documentPrototype).to.equal(false);

    const supported = jsdomLikeTargets();
    const own = Object.defineProperty({}, 'adoptedStyleSheets', { configurable: true, get: () => [] });
    const restore = installJsdomAdoptedStyleSheetsShim({ ...supported, documentPrototype: own });
    expect('adoptedStyleSheets' in supported.shadowRootPrototype).to.equal(false);
    restore();
    expect('adoptedStyleSheets' in own, 'restore never removes a native property').to.equal(true);
  });

  it('leaves a real browser untouched, including through installJsdomShims()', () => {
    const documentDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets');
    const shadowDescriptor = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets');
    const { replace, replaceSync } = CSSStyleSheet.prototype;
    const restore = installJsdomShims();
    try {
      expect(Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets')).to.deep.equal(documentDescriptor);
      expect(Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets')).to.deep.equal(shadowDescriptor);
      expect(CSSStyleSheet.prototype.replace === replace && CSSStyleSheet.prototype.replaceSync === replaceSync).to.equal(true);
    } finally {
      restore();
    }
    expect(Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets')).to.deep.equal(documentDescriptor);
  });
});

describe('installJsdomFormAssociatedShim', () => {
  /** Prototypes shaped like jsdom 30: attachInternals() with ARIA and labels, no form association. */
  function jsdomLikeInternals() {
    const internalsPrototype: Record<string, unknown> = { get labels() { return []; } };
    const elementPrototype = { attachInternals(this: object): object { return Object.create(internalsPrototype); } };
    return { internalsPrototype, elementPrototype, isJsdom: () => true };
  }
  type Internals = {
    setFormValue(value: unknown): void;
    setValidity(flags?: Record<string, boolean>, message?: string): void;
    validity: { valid: boolean; valueMissing: boolean };
    validationMessage: string;
    willValidate: boolean;
    checkValidity(): boolean;
    reportValidity(): boolean;
    form: Element | null;
    states: Set<string>;
  };

  it('adds inert form-association members where jsdom lacks them, keeping validity consistent', () => {
    const targets = jsdomLikeInternals();
    const restore = installJsdomFormAssociatedShim(targets);
    try {
      const form = document.createElement('form');
      const host = document.createElement('div');
      form.append(host);
      const internals = targets.elementPrototype.attachInternals.call(host) as Internals;
      expect(() => internals.setFormValue('x')).to.not.throw();
      expect(internals.validity.valid).to.equal(true);
      expect(internals.willValidate).to.equal(true);
      expect(internals.form === form).to.equal(true);
      internals.setValidity({ valueMissing: true }, 'Fill this in');
      expect(internals.validity.valueMissing && !internals.validity.valid).to.equal(true);
      expect(internals.validationMessage).to.equal('Fill this in');
      expect(internals.checkValidity() || internals.reportValidity()).to.equal(false);
      internals.setValidity({});
      expect(internals.checkValidity() && internals.validationMessage === '').to.equal(true);
      internals.states.add('blank');
      expect(internals.states.has('blank')).to.equal(true);
      expect('labels' in targets.internalsPrototype, 'existing members stay').to.equal(true);
    } finally {
      restore();
    }
    expect('setFormValue' in targets.internalsPrototype).to.equal(false);
    expect('validity' in targets.internalsPrototype).to.equal(false);
  });

  it('is a no-op outside jsdom', () => {
    const targets = { ...jsdomLikeInternals(), isJsdom: () => false };
    installJsdomFormAssociatedShim(targets)();
    expect('setFormValue' in targets.internalsPrototype).to.equal(false);
  });

  it('leaves a real browser\'s ElementInternals and attachInternals untouched', () => {
    const { attachInternals } = HTMLElement.prototype;
    const setFormValue = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'setFormValue');
    const restore = installJsdomShims();
    try {
      expect(HTMLElement.prototype.attachInternals === attachInternals).to.equal(true);
      expect(Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'setFormValue')).to.deep.equal(setFormValue);
    } finally {
      restore();
    }
  });

  it('restore is idempotent and preserves subsequent installs or third-party replacements', () => {
    const targets = jsdomLikeInternals();
    const firstRestore = installJsdomFormAssociatedShim(targets);
    firstRestore();
    expect('setFormValue' in targets.internalsPrototype).to.equal(false);

    const secondRestore = installJsdomFormAssociatedShim(targets);
    firstRestore();
    expect('setFormValue' in targets.internalsPrototype).to.equal(true);

    const customAttach = function (this: object): object { return Object.create(targets.internalsPrototype); };
    targets.elementPrototype.attachInternals = customAttach;
    secondRestore();
    expect('setFormValue' in targets.internalsPrototype).to.equal(false);
    expect(targets.elementPrototype.attachInternals === customAttach).to.equal(true);
  });
});

describe('jsdom shim environment detection and partial targets', () => {
  /** Replaces `window.navigator` for the duration of `body`, restoring the original afterwards. */
  function withNavigator<T>(navigatorLike: () => unknown, body: () => T): T {
    const original = Object.getOwnPropertyDescriptor(window, 'navigator');
    Object.defineProperty(window, 'navigator', { configurable: true, get: navigatorLike });
    try {
      return body();
    } finally {
      if (original) Object.defineProperty(window, 'navigator', original);
      else Reflect.deleteProperty(window, 'navigator');
    }
  }
  const emptyTargets = () => ({ documentPrototype: {}, shadowRootPrototype: {}, styleSheetPrototype: {} });

  it('detects jsdom from the navigator user agent by default, and only then installs', () => {
    const outside = emptyTargets();
    installJsdomAdoptedStyleSheetsShim(outside)();
    expect('adoptedStyleSheets' in outside.documentPrototype, 'a real browser user agent is not jsdom').to.equal(false);

    const inside = emptyTargets();
    const restore = withNavigator(
      () => ({ userAgent: 'Mozilla/5.0 (linux) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/27.0.0' }),
      () => installJsdomAdoptedStyleSheetsShim(inside),
    );
    expect('adoptedStyleSheets' in inside.documentPrototype).to.equal(true);
    restore();
    expect('adoptedStyleSheets' in inside.documentPrototype).to.equal(false);
  });

  it('treats an unreadable or user-agent-less navigator as not jsdom', () => {
    for (const navigatorLike of [() => { throw new Error('navigator unavailable'); }, () => undefined, () => ({})]) {
      const targets = emptyTargets();
      withNavigator(navigatorLike, () => installJsdomAdoptedStyleSheetsShim(targets)());
      expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(false);
    }
  });

  it('returns a no-op without touching the platform when a prototype to patch is unavailable', () => {
    const documentDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets');
    const sheetDescriptor = Object.getOwnPropertyDescriptor(window, 'CSSStyleSheet');
    Object.defineProperty(window, 'CSSStyleSheet', { configurable: true, writable: true, value: undefined });
    try {
      installJsdomAdoptedStyleSheetsShim({ isJsdom: () => true })();
    } finally {
      if (sheetDescriptor) Object.defineProperty(window, 'CSSStyleSheet', sheetDescriptor);
      else Reflect.deleteProperty(window, 'CSSStyleSheet');
    }
    expect(Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets')).to.deep.equal(documentDescriptor);

    const bare = { internalsPrototype: {}, elementPrototype: {}, isJsdom: () => true };
    installJsdomFormAssociatedShim(bare)();
    expect('setFormValue' in bare.internalsPrototype).to.equal(false);
  });

  it('patches only the prototype that lacks adoptedStyleSheets and restores only what it added', () => {
    const native = [] as unknown[];
    const shadowRootPrototype = Object.defineProperty({}, 'adoptedStyleSheets', { configurable: true, value: native });
    const targets = { ...jsdomLikeTargets(), shadowRootPrototype };
    const restore = installJsdomAdoptedStyleSheetsShim(targets);
    expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(true);
    expect(Object.getOwnPropertyDescriptor(shadowRootPrototype, 'adoptedStyleSheets')?.value === native).to.equal(true);
    restore();
    expect('adoptedStyleSheets' in targets.documentPrototype).to.equal(false);
    expect(Object.getOwnPropertyDescriptor(shadowRootPrototype, 'adoptedStyleSheets')?.value === native, 'a native property is never removed').to.equal(true);
  });

  it('rejects the inert replace() when the platform replaceSync() throws', async () => {
    const failure = new SyntaxError('invalid stylesheet text');
    const styleSheetPrototype: { replaceSync(text: string): void; replace?: (text: string) => Promise<unknown> } = {
      replaceSync(): void { throw failure; },
    };
    const restore = installJsdomAdoptedStyleSheetsShim({ ...jsdomLikeTargets(), styleSheetPrototype });
    try {
      const sheet = Object.create(styleSheetPrototype) as Required<typeof styleSheetPrototype>;
      let rejection: unknown;
      try {
        await sheet.replace(':host{');
      } catch (error) {
        rejection = error;
      }
      expect(rejection === failure).to.equal(true);
    } finally {
      restore();
    }
    expect('replace' in styleSheetPrototype).to.equal(false);
    expect('replaceSync' in styleSheetPrototype).to.equal(true);
  });

  it('keeps form-association members the platform already provides', () => {
    const setFormValue = (): void => {};
    const internalsPrototype: Record<string, unknown> = { setFormValue, get labels() { return []; } };
    const elementPrototype = { attachInternals(this: object): object { return Object.create(internalsPrototype); } };
    const restore = installJsdomFormAssociatedShim({ internalsPrototype, elementPrototype, isJsdom: () => true });
    try {
      expect(internalsPrototype['setFormValue'] === setFormValue, 'an existing member is not replaced').to.equal(true);
      expect('validity' in internalsPrototype, 'a missing member is added').to.equal(true);
    } finally {
      restore();
    }
    expect(internalsPrototype['setFormValue'] === setFormValue, 'restore leaves the platform member alone').to.equal(true);
    expect('validity' in internalsPrototype).to.equal(false);
  });
});


describe('installJsdomBrowserApiShims', () => {
  it('fills only missing APIs and restores descriptors once', async () => {
    class Element {}
    class HTMLCanvasElement {
      getContext(): object { return {}; }
    }
    const view = { navigator: { userAgent: 'jsdom/31.0.1' }, EventTarget, Element, HTMLCanvasElement };
    const installed = view as unknown as Window & typeof globalThis;
    const context = HTMLCanvasElement.prototype.getContext;
    const restore = installJsdomBrowserApiShims(view);
    try {
      const repeat = installJsdomBrowserApiShims(view);
      const media = installed.matchMedia('(forced-colors: active)');
      repeat();
      expect(media.matches).to.equal(false);
      expect(media.media).to.equal('(forced-colors: active)');
      expect(typeof installed.matchMedia).to.equal('function');
      const element = new Element() as unknown as HTMLElement;
      const animation = element.animate([]);
      await animation.finished;
      expect(animation.playState).to.equal('finished');
      expect(element.getAnimations()).to.deep.equal([]);
      const observer = new installed.IntersectionObserver(() => { throw new Error('No layout reports expected'); });
      expect(observer.takeRecords()).to.deep.equal([]);
      observer.disconnect();
      new installed.ResizeObserver(() => { throw new Error('No layout reports expected'); }).disconnect();
      expect(HTMLCanvasElement.prototype.getContext === context).to.equal(true);
    } finally {
      restore();
    }
    expect('matchMedia' in view).to.equal(false);
    expect('animate' in Element.prototype).to.equal(false);
    expect('getAnimations' in Element.prototype).to.equal(false);
    expect('ResizeObserver' in view).to.equal(false);
    expect('IntersectionObserver' in view).to.equal(false);

    const restoreAgain = installJsdomBrowserApiShims(view);
    try {
      restore();
      expect('matchMedia' in view).to.equal(true);
    } finally {
      restoreAgain();
    }
  });

  it('restores previous descriptors without replacing a later test double', () => {
    class Element {}
    const view = { EventTarget, Element, navigator: { userAgent: 'jsdom/31.0.1' } };
    Object.defineProperty(view, 'ResizeObserver', { value: undefined, configurable: false });
    const previous = { value: undefined, configurable: true, enumerable: true, writable: true };
    Object.defineProperty(Element.prototype, 'animate', previous);
    const restore = installJsdomBrowserApiShims(view);
    try {
      expect(typeof Reflect.get(Element.prototype, 'animate')).to.equal('function');
      expect(Reflect.get(view, 'ResizeObserver')).to.equal(undefined);
      const replacement = () => ({ matches: true });
      Reflect.set(view, 'matchMedia', replacement);
      restore();
      expect(Object.getOwnPropertyDescriptor(Element.prototype, 'animate')).to.deep.equal(previous);
      expect(Reflect.get(view, 'matchMedia') === replacement).to.equal(true);
    } finally {
      restore();
    }
  });

  it('uses null for a missing canvas method and ignores a real browser', () => {
    class FakeCanvas {}
    const view = { EventTarget, HTMLCanvasElement: FakeCanvas, navigator: { userAgent: 'jsdom/31.0.1' } };
    const browserMedia = window.matchMedia;
    const restoreBrowser = installJsdomBrowserApiShims(window);
    const restore = installJsdomBrowserApiShims(view);
    try {
      expect(window.matchMedia === browserMedia).to.equal(true);
      const canvas = new FakeCanvas() as unknown as HTMLCanvasElement;
      expect(canvas.getContext('2d')).to.equal(null);
    } finally {
      restore();
      restoreBrowser();
    }
    expect('getContext' in FakeCanvas.prototype).to.equal(false);
  });

  it('keeps observer options without sharing the supplied threshold array', () => {
    const view = { navigator: { userAgent: 'jsdom/31.0.1' }, EventTarget };
    const restore = installJsdomBrowserApiShims(view);
    try {
      const { IntersectionObserver: Observer } = view as unknown as typeof globalThis;
      const root = document.createElement('section');
      const thresholds = [0, 0.5];
      const observer = new Observer(() => { throw new Error('No layout reports expected'); }, {
        root, rootMargin: '8px', scrollMargin: '4px', threshold: thresholds,
      });
      thresholds.push(1);
      expect(observer.root === root).to.equal(true);
      expect(observer.rootMargin).to.equal('8px');
      expect(observer.scrollMargin).to.equal('4px');
      expect(observer.thresholds).to.deep.equal([0, 0.5]);
      expect(new Observer(() => {}, { threshold: 1 }).thresholds).to.deep.equal([1]);
    } finally {
      restore();
    }
  });

  it('ignores a window without a readable navigator or a usable EventTarget', () => {
    const withoutNavigator = { EventTarget };
    const inaccessibleNavigator = {
      EventTarget,
      get navigator(): never { throw new DOMException('Access denied', 'SecurityError'); },
    };
    const withoutEventTarget = { navigator: { userAgent: 'jsdom/31.0.1' } };
    for (const view of [withoutNavigator, inaccessibleNavigator, withoutEventTarget]) {
      installJsdomBrowserApiShims(view)();
      expect('matchMedia' in view).to.equal(false);
      expect('IntersectionObserver' in view).to.equal(false);
    }
  });
});
