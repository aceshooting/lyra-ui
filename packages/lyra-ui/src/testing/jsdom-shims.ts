/**
 * Opt-in shims for a downstream consumer's own jsdom test suite (Vitest or Jest with the jsdom
 * environment). Not used by this package's own tests, which run in real browsers.
 *
 * jsdom implements no `adoptedStyleSheets`, so Lit falls back to rendering one `<style>` element
 * per component shadow root. jsdom then registers every one of those sheets on the owner document
 * (it does not scope them to the shadow root), and each `getComputedStyle()` call matches the
 * element against every rule of every sheet. A page with a few hundred Lyra elements therefore
 * makes each computed-style read cost tens to hundreds of milliseconds, and a test that renders
 * many components spends most of its time there. Those sheets also never applied correctly: jsdom
 * cascades them globally instead of per shadow root.
 *
 * Install the shims once, in a `setupFiles` entry, before anything imports Lit or a Lyra
 * component: Lit decides at module evaluation whether it can adopt stylesheets. Importing
 * `@aceshooting/lyra-ui/testing` itself does not load Lit.
 */

/** Overridable environment for {@link installJsdomAdoptedStyleSheetsShim}; each entry defaults to the global. */
export interface JsdomAdoptedStyleSheetsTargets {
  /** Defaults to `Document.prototype`. */
  documentPrototype?: object;
  /** Defaults to `ShadowRoot.prototype`. */
  shadowRootPrototype?: object;
  /** Defaults to `CSSStyleSheet.prototype`. */
  styleSheetPrototype?: object;
  /** Defaults to a check for jsdom's `navigator.userAgent` signature (`jsdom/<version>`). */
  isJsdom?: () => boolean;
}

interface SheetTextMethods {
  replaceSync?: (text: string) => void;
  replace?: (text: string) => Promise<unknown>;
}

const INSTALLED = Symbol.for('lyra-ui.testing.jsdom-adopted-style-sheets');
const SHEET_TEXT = Symbol.for('lyra-ui.testing.jsdom-adopted-style-sheets.text');

function runningUnderJsdom(): boolean {
  try {
    return /\bjsdom\//.test(globalThis.navigator?.userAgent ?? '');
  } catch {
    return false;
  }
}

/**
 * Gives jsdom an inert `adoptedStyleSheets` on `Document` and `ShadowRoot`, so Lit adopts each
 * component's constructed stylesheet instead of appending a `<style>` element per shadow root.
 * Adopted sheets are stored and returned (the same array instance until it is reassigned, so
 * `push()` persists) but never applied: `getComputedStyle()` sees only the document's own sheets
 * and inline styles, which is all jsdom could cascade correctly in the first place. Assert
 * behaviour and DOM, not component styling, under jsdom.
 *
 * jsdom releases without `CSSStyleSheet.prototype.replace()`/`replaceSync()` (which Lit also
 * requires) get inert versions that record the text and leave the sheet's rules untouched.
 *
 * Installs only under jsdom (detected from its `navigator.userAgent` signature) and only while
 * `adoptedStyleSheets` is missing, so it is a no-op in every browser, under Happy DOM and in a
 * plain Node project that shares the setup file. Installs once and returns a function that
 * removes everything it added.
 */
export function installJsdomAdoptedStyleSheetsShim(targets: JsdomAdoptedStyleSheetsTargets = {}): () => void {
  const documentPrototype = targets.documentPrototype ?? globalThis.Document?.prototype;
  const shadowRootPrototype = targets.shadowRootPrototype ?? globalThis.ShadowRoot?.prototype;
  const sheetPrototype = (targets.styleSheetPrototype ?? globalThis.CSSStyleSheet?.prototype) as
    (SheetTextMethods & { [INSTALLED]?: symbol }) | undefined;
  const isJsdom = targets.isJsdom ?? runningUnderJsdom;
  if (!documentPrototype || !shadowRootPrototype || !sheetPrototype) return () => {};
  if (sheetPrototype[INSTALLED] || 'adoptedStyleSheets' in documentPrototype || !isJsdom()) return () => {};

  const adopted = new WeakMap<object, unknown[]>();
  const descriptor: PropertyDescriptor = {
    configurable: true,
    enumerable: true,
    get(this: object): unknown[] {
      let sheets = adopted.get(this);
      if (!sheets) adopted.set(this, (sheets = []));
      return sheets;
    },
    set(this: object, value: Iterable<unknown> | ArrayLike<unknown>): void {
      if (value == null || typeof value !== 'object') {
        throw new TypeError('adoptedStyleSheets must be set to an array of CSSStyleSheet objects.');
      }
      adopted.set(this, Array.from(value));
    },
  };
  const patched: object[] = [];
  for (const proto of [documentPrototype, shadowRootPrototype]) {
    if (Object.hasOwn(proto, 'adoptedStyleSheets')) continue;
    Object.defineProperty(proto, 'adoptedStyleSheets', descriptor);
    patched.push(proto);
  }

  const added: Array<readonly [keyof SheetTextMethods, unknown]> = [];
  if (typeof sheetPrototype.replaceSync !== 'function') {
    const replaceSync = function (this: Record<symbol, unknown>, text: string): void {
      this[SHEET_TEXT] = String(text);
    };
    sheetPrototype.replaceSync = replaceSync;
    added.push(['replaceSync', replaceSync]);
  }
  if (typeof sheetPrototype.replace !== 'function') {
    const replace = function (this: Record<symbol, unknown> & SheetTextMethods, text: string): Promise<unknown> {
      try {
        this.replaceSync!(text);
      } catch (error) {
        return Promise.reject(error);
      }
      return Promise.resolve(this);
    };
    sheetPrototype.replace = replace;
    added.push(['replace', replace]);
  }
  const token = Symbol();
  sheetPrototype[INSTALLED] = token;

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    for (const proto of patched) {
      if (Object.getOwnPropertyDescriptor(proto, 'adoptedStyleSheets')?.get === descriptor.get) {
        delete (proto as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
      }
    }
    for (const [name, fn] of added) {
      if (sheetPrototype[name] === fn) delete sheetPrototype[name];
    }
    if (sheetPrototype[INSTALLED] === token) delete sheetPrototype[INSTALLED];
  };
}

/** Overridable environment for {@link installJsdomFormAssociatedShim}; each entry defaults to the global. */
export interface JsdomFormAssociatedTargets {
  /** Defaults to `ElementInternals.prototype`. */
  internalsPrototype?: object;
  /** Defaults to `HTMLElement.prototype` (its `attachInternals()` records each internals' host). */
  elementPrototype?: object;
  /** Defaults to a check for jsdom's `navigator.userAgent` signature (`jsdom/<version>`). */
  isJsdom?: () => boolean;
}

const FORM_INSTALLED = Symbol.for('lyra-ui.testing.jsdom-form-associated');
const VALIDITY_FLAGS = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow',
  'rangeOverflow', 'stepMismatch', 'badInput', 'customError'] as const;

interface InternalsRecord {
  host?: Element;
  flags: Partial<Record<(typeof VALIDITY_FLAGS)[number], boolean>>;
  message: string;
  states?: Set<string>;
}

/**
 * Completes jsdom's `ElementInternals` for form-associated custom elements. jsdom implements
 * `attachInternals()` with ARIA reflection, `shadowRoot` and `labels` only, so every Lyra form
 * control (`lr-button`, `lr-input`, `lr-checkbox`, …) throws in its constructor on `setFormValue()`
 * or `setValidity()`. The shim adds, only where missing, inert versions of the form-association
 * members: `setFormValue()` records nothing, `setValidity()` keeps the flags and message so
 * `validity`, `validationMessage`, `checkValidity()` and `reportValidity()` answer consistently,
 * `willValidate` is `true`, `form` is the host's closest `<form>`, and `states` is a `Set`. Nothing is
 * submitted and no `invalid` event fires: assert behaviour and DOM, not native form submission.
 *
 * Installs only under jsdom, once, and returns a function that removes everything it added.
 */
export function installJsdomFormAssociatedShim(targets: JsdomFormAssociatedTargets = {}): () => void {
  const internalsPrototype = (targets.internalsPrototype ?? globalThis.ElementInternals?.prototype) as
    (Record<PropertyKey, unknown> & { [FORM_INSTALLED]?: symbol }) | undefined;
  const elementPrototype = (targets.elementPrototype ?? globalThis.HTMLElement?.prototype) as
    { attachInternals?: (this: Element) => object } | undefined;
  const isJsdom = targets.isJsdom ?? runningUnderJsdom;
  if (!internalsPrototype || !elementPrototype || typeof elementPrototype.attachInternals !== 'function') return () => {};
  if (internalsPrototype[FORM_INSTALLED] || !isJsdom()) return () => {};

  const records = new WeakMap<object, InternalsRecord>();
  const record = (internals: object): InternalsRecord => {
    let known = records.get(internals);
    if (!known) records.set(internals, (known = { flags: {}, message: '' }));
    return known;
  };
  const isValid = (internals: object) => !VALIDITY_FLAGS.some((flag) => record(internals).flags[flag]);
  const members: Record<string, PropertyDescriptor> = {
    setFormValue: { value(): void {} },
    setValidity: {
      value(this: object, flags: InternalsRecord['flags'] = {}, message = ''): void {
        const known = record(this);
        known.flags = { ...flags };
        known.message = isValid(this) ? '' : String(message);
      },
    },
    validity: {
      get(this: object) {
        const { flags } = record(this);
        return Object.freeze(Object.fromEntries([...VALIDITY_FLAGS.map((flag) => [flag, !!flags[flag]]), ['valid', isValid(this)]]));
      },
    },
    validationMessage: { get(this: object): string { return record(this).message; } },
    willValidate: { get(): boolean { return true; } },
    checkValidity: { value(this: object): boolean { return isValid(this); } },
    reportValidity: { value(this: object): boolean { return isValid(this); } },
    form: { get(this: object): Element | null { return record(this).host?.closest('form') ?? null; } },
    states: { get(this: object): Set<string> { const known = record(this); return (known.states ??= new Set()); } },
  };
  const added: Array<readonly [string, PropertyDescriptor]> = [];
  for (const [name, descriptor] of Object.entries(members)) {
    if (name in internalsPrototype) continue;
    Object.defineProperty(internalsPrototype, name, { configurable: true, ...descriptor });
    added.push([name, descriptor]);
  }
  const attachInternals = elementPrototype.attachInternals;
  const wrappedAttachInternals = function (this: Element): object {
    const internals = attachInternals.call(this);
    record(internals).host = this;
    return internals;
  };
  elementPrototype.attachInternals = wrappedAttachInternals;
  const token = Symbol();
  internalsPrototype[FORM_INSTALLED] = token;

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    for (const [name, descriptor] of added) {
      const current = Object.getOwnPropertyDescriptor(internalsPrototype, name);
      if (current && current.value === descriptor.value && current.get === descriptor.get) {
        delete internalsPrototype[name];
      }
    }
    if (elementPrototype.attachInternals === wrappedAttachInternals) {
      elementPrototype.attachInternals = attachInternals;
    }
    if (internalsPrototype[FORM_INSTALLED] === token) delete internalsPrototype[FORM_INSTALLED];
  };
}

type BrowserApiWindow = Partial<Window & typeof globalThis>;

function jsdomWindow(window: BrowserApiWindow): boolean {
  try {
    return /\bjsdom\//.test(window.navigator?.userAgent ?? '');
  } catch {
    return false;
  }
}

/**
 * Installs inert browser APIs on a jsdom window where they are missing. Media queries never
 * match, observers deliver no entries, animations settle immediately without painting or
 * dispatching animation events, and `HTMLDialogElement.prototype.{show, showModal, close}` toggle
 * `open`/`returnValue` and dispatch `close` when absent. A missing canvas `getContext` or jsdom's
 * warning-logging unimplemented `getContext` stub is replaced with a quiet `() => null`, while a
 * real canvas backend (such as `@napi-rs/canvas`) or custom silent mock is preserved.
 *
 * Pass a jsdom window explicitly when it is separate from the test globals. Installs only once
 * per missing or warning-logging method and returns an idempotent function that restores the prior
 * descriptors.
 */
/** @internal Installs browser API shims on `window` and mirrors them to a distinct `hostGlobal` when `hostGlobal.window === window`. */
export function installJsdomBrowserApiShimsWithHost(
  window: object | undefined,
  hostGlobal: object = globalThis,
): () => void {
  if (!window || !jsdomWindow(window as BrowserApiWindow)) return () => {};
  const view = window as BrowserApiWindow;
  const host = hostGlobal as BrowserApiWindow;
  const OwnerEventTarget = view.EventTarget;
  if (!OwnerEventTarget) return () => {};
  const restore: Array<() => void> = [];
  const install = (target: object | undefined, name: string, value: unknown): void => {
    if (!target || typeof value !== 'function' || typeof Reflect.get(target, name) === 'function') return;
    const previous = Object.getOwnPropertyDescriptor(target, name);
    if (previous?.configurable === false) return;
    Object.defineProperty(target, name, { configurable: true, writable: true, value });
    restore.push(() => {
      if (Object.getOwnPropertyDescriptor(target, name)?.value !== value) return;
      if (previous) Object.defineProperty(target, name, previous);
      else Reflect.deleteProperty(target, name);
    });
  };

  const matchMedia = (query: string): MediaQueryList =>
    Object.assign(new OwnerEventTarget(), {
      matches: false,
      media: String(query),
      onchange: null,
      addListener(): void {},
      removeListener(): void {},
    });
  class InertResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  class InertIntersectionObserver extends InertResizeObserver {
    readonly root: Element | Document | null;
    readonly rootMargin: string;
    readonly scrollMargin: string;
    readonly thresholds: number[];

    constructor(_callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
      super();
      this.root = options.root ?? null;
      this.rootMargin = options.rootMargin ?? '0px';
      this.scrollMargin = options.scrollMargin ?? '0px';
      this.thresholds = Array.isArray(options.threshold) ? [...options.threshold] : [options.threshold ?? 0];
    }
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }

  install(view, 'matchMedia', matchMedia);
  install(view, 'ResizeObserver', InertResizeObserver);
  install(view, 'IntersectionObserver', InertIntersectionObserver);
  if (host.window === window && host !== window) {
    install(host, 'matchMedia', view.matchMedia?.bind(view));
    install(host, 'ResizeObserver', view.ResizeObserver);
    install(host, 'IntersectionObserver', view.IntersectionObserver);
  }
  install(view.Element?.prototype, 'animate', () => {
    const animation = new OwnerEventTarget();
    return Object.assign(animation, {
      id: '',
      currentTime: 0,
      effect: null,
      playState: 'finished',
      ready: Promise.resolve(animation),
      finished: Promise.resolve(animation),
      cancel(): void {},
      finish(): void {},
      pause(): void {},
      play(): void {},
      reverse(): void {},
      updatePlaybackRate(): void {},
    });
  });
  install(view.Element?.prototype, 'getAnimations', () => []);

  interface DialogLike {
    open?: boolean;
    returnValue?: string;
    hasAttribute?: (name: string) => boolean;
    setAttribute?: (name: string, value: string) => void;
    removeAttribute?: (name: string) => void;
    dispatchEvent?: (event: Event) => boolean;
  }
  const openDialog = function (this: DialogLike): void {
    if (this.open || this.hasAttribute?.('open')) return;
    if (typeof this.setAttribute === 'function') this.setAttribute('open', '');
    if (!this.open) this.open = true;
  };
  const showDialog = function (this: DialogLike): void {
    openDialog.call(this);
  };
  const showModalDialog = function (this: DialogLike): void {
    openDialog.call(this);
  };
  const closeDialog = function (this: DialogLike, returnValue?: string): void {
    if (!this.open && !this.hasAttribute?.('open')) return;
    if (typeof this.removeAttribute === 'function') this.removeAttribute('open');
    if (this.open) this.open = false;
    if (returnValue !== undefined) this.returnValue = String(returnValue);
    if (typeof this.dispatchEvent === 'function') {
      const OwnerEvent = view.Event ?? host.Event;
      if (typeof OwnerEvent === 'function') this.dispatchEvent(new OwnerEvent('close'));
    }
  };
  const dialogPrototype = view.HTMLDialogElement?.prototype;
  install(dialogPrototype, 'show', showDialog);
  install(dialogPrototype, 'showModal', showModalDialog);
  install(dialogPrototype, 'close', closeDialog);

  const canvasPrototype = view.HTMLCanvasElement?.prototype;
  const existingGetContext = canvasPrototype ? Reflect.get(canvasPrototype, 'getContext') : undefined;
  if (canvasPrototype && typeof existingGetContext !== 'function') {
    install(canvasPrototype, 'getContext', () => null);
  } else if (canvasPrototype && typeof existingGetContext === 'function') {
    const probeCanvas = typeof view.document?.createElement === 'function'
      ? view.document.createElement('canvas')
      : undefined;
    if (probeCanvas && typeof probeCanvas.getContext === 'function') {
      let loggedNotImplemented = false;
      const consoles = new Set<Console>();
      if (view.console) consoles.add(view.console);
      if (globalThis.console) consoles.add(globalThis.console);
      const originalErrors: Array<readonly [Console, PropertyDescriptor | undefined]> = [];
      for (const targetConsole of consoles) {
        const orig = targetConsole.error;
        if (typeof orig !== 'function') continue;
        const prevDesc = Object.getOwnPropertyDescriptor(targetConsole, 'error');
        try {
          targetConsole.error = (...args: unknown[]): void => {
            const message = args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ');
            if (/not implemented/i.test(message)) {
              loggedNotImplemented = true;
              return;
            }
            orig.apply(targetConsole, args);
          };
          originalErrors.push([targetConsole, prevDesc]);
        } catch {
          // Ignore read-only console bindings.
        }
      }
      let context: unknown;
      try {
        context = probeCanvas.getContext('2d');
      } catch {
        context = undefined;
      } finally {
        for (const [targetConsole, prevDesc] of originalErrors) {
          if (prevDesc) Object.defineProperty(targetConsole, 'error', prevDesc);
          else Reflect.deleteProperty(targetConsole, 'error');
        }
      }
      const looksLikeJsdomStub = /\$requireImpl\b|implForWrapper\b|implSymbol\b|notImplemented/i.test(
        Function.prototype.toString.call(existingGetContext),
      );
      if (context === null && (loggedNotImplemented || looksLikeJsdomStub)) {
        const previous = Object.getOwnPropertyDescriptor(canvasPrototype, 'getContext');
        if (previous?.configurable !== false) {
          const quietGetContext = (): null => null;
          Object.defineProperty(canvasPrototype, 'getContext', {
            configurable: true,
            writable: true,
            value: quietGetContext,
          });
          restore.push(() => {
            if (Object.getOwnPropertyDescriptor(canvasPrototype, 'getContext')?.value !== quietGetContext) return;
            if (previous) Object.defineProperty(canvasPrototype, 'getContext', previous);
            else Reflect.deleteProperty(canvasPrototype, 'getContext');
          });
        }
      }
    }
  }

  return () => {
    for (const reset of restore.splice(0).reverse()) reset();
  };
}

/**
 * Installs inert browser APIs on a jsdom window where they are missing. Media queries never
 * match, observers deliver no entries, animations settle immediately without painting or
 * dispatching animation events, and `HTMLDialogElement.prototype.{show, showModal, close}` toggle
 * `open`/`returnValue` and dispatch `close` when absent. A missing canvas `getContext` or jsdom's
 * warning-logging unimplemented `getContext` stub is replaced with a quiet `() => null`, while a
 * real canvas backend (such as `@napi-rs/canvas`) or custom silent mock is preserved.
 *
 * Pass a jsdom window explicitly when it is separate from the test globals. Installs only once
 * per missing or warning-logging method and returns an idempotent function that restores the prior
 * descriptors.
 */
export function installJsdomBrowserApiShims(window: object | undefined = globalThis.window): () => void {
  return installJsdomBrowserApiShimsWithHost(window, globalThis);
}

/** Options for {@link installJsdomShims}. */
export interface JsdomShimOptions {
  /** Install the optional inert shims for media queries, observers, animations, dialogs, and canvas. */
  browserApis?: boolean | undefined;
}

/**
 * Installs jsdom stylesheet and form-association shims, and optionally inert browser APIs.
 * A no-op outside jsdom. Call it from a `setupFiles` entry before importing Lit.
 * Returns a function that restores the original environment.
 */
export function installJsdomShims(options: JsdomShimOptions = {}): () => void {
  const restoreSheets = installJsdomAdoptedStyleSheetsShim();
  const restoreForms = installJsdomFormAssociatedShim();
  const restoreBrowser = options.browserApis ? installJsdomBrowserApiShims() : () => {};
  let installed = true;
  return () => {
    if (!installed) return;
    installed = false;
    restoreBrowser();
    restoreForms();
    restoreSheets();
  };
}
