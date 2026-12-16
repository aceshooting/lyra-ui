import { expect } from '@open-wc/testing';
import {
  createAriaControlsElementsDescriptor,
  flattenCascadeLayers,
  guardShadowActiveElement,
  installHappyDomAriaControlsShim,
  installHappyDomCascadeLayerShim,
  installHappyDomFormAssociatedShims,
  installHappyDomResponseBytesShim,
  installHappyDomShadowFocusShim,
  installHappyDomShims,
  installStubInternalsForTest,
} from './happy-dom-shims.js';

describe('installHappyDomFormAssociatedShims', () => {
  it('is a no-op in a real browser (attachInternals already exists natively)', () => {
    const original = HTMLElement.prototype.attachInternals;
    installHappyDomFormAssociatedShims();
    expect(HTMLElement.prototype.attachInternals).to.equal(original);
  });

  it('does not throw when HTMLElement is not a global at all (a plain-Node test project sharing one setupFiles entry with a DOM project)', () => {
    // Can't literally delete HTMLElement in a real browser test-runner env; simulate the
    // ReferenceError-throwing lookup the function must guard against instead.
    const globalWithHtmlElement = globalThis as unknown as { HTMLElement?: unknown };
    const original = globalWithHtmlElement.HTMLElement;
    delete globalWithHtmlElement.HTMLElement;
    try {
      expect(() => installHappyDomFormAssociatedShims()).to.not.throw();
    } finally {
      globalWithHtmlElement.HTMLElement = original;
    }
  });

  it('installs a stub whose setFormValue accepts every call shape used across the library without throwing', () => {
    // Force-install the stub even though attachInternals exists natively here, purely to verify
    // the stub object's own shape in isolation (the real guard is exercised by the test above).
    const div = document.createElement('div');
    const stub = installStubInternalsForTest(div);
    expect(() => stub.setFormValue('')).to.not.throw();
    expect(() => stub.setFormValue(null, 'unchecked')).to.not.throw();
    expect(() => stub.setFormValue(new FormData(), '[]')).to.not.throw();
    expect(stub.validity.valid).to.be.true;
    expect(() => stub.checkValidity()).to.not.throw();
    expect(() => stub.reportValidity()).to.not.throw();
    expect(stub.form === null).to.equal(true);
    expect(stub.labels.length).to.equal(0);
    expect(stub.validationMessage).to.equal('');
    expect(stub.willValidate).to.be.true;
  });

  it('resolves `form` to the host\'s owning <form>, live -- not snapshotted at attach time', () => {
    // A form-associated component calls attachInternals() from its own constructor, which the
    // platform always runs BEFORE the element is inserted anywhere -- host.closest('form') at
    // that instant can only ever see null, even when the element is later appended into a real
    // <form>. A `form` value captured once at stub-creation time would therefore always be null,
    // exactly like a plain `<lr-button>` resolving its submit target through `this.internals.form`
    // instead of `closest('form')`: it would silently find no form owner under this shim,
    // regardless of the real DOM. Reading `form` must re-resolve against the host's current
    // position every time, the same way the platform's own ElementInternals.form getter does.
    const host = document.createElement('div');
    const stub = installStubInternalsForTest(host); // "attachInternals()", host not yet inserted
    expect(stub.form === null, 'not yet inserted anywhere').to.equal(true);

    const form = document.createElement('form');
    form.appendChild(host);
    document.body.appendChild(form);
    try {
      // Never chai-compare DOM nodes directly (hangs the whole file) -- compare identity as a
      // plain boolean instead.
      expect(stub.form === form, 'now a descendant of a real <form>').to.be.true;
    } finally {
      form.remove();
    }

    host.remove();
    expect(stub.form === null, 'removed from the form again').to.equal(true);
  });

  it('installs a stub whose setValidity accepts every call shape AnchoredValidityController uses without throwing', () => {
    const div = document.createElement('div');
    const stub = installStubInternalsForTest(div);
    expect(() => stub.setValidity({})).to.not.throw();
    expect(() => stub.setValidity({ customError: true }, 'message')).to.not.throw();
    expect(() => stub.setValidity({ customError: true }, 'message', div)).to.not.throw();
  });

  it('installs a stub whose states supports the CustomStateSet calls form-associated components make', () => {
    const div = document.createElement('div');
    const stub = installStubInternalsForTest(div);
    expect(() => stub.states.add('blank')).to.not.throw();
    expect(stub.states.has('blank')).to.be.true;
    expect(() => stub.states.delete('blank')).to.not.throw();
    expect(stub.states.has('blank')).to.be.false;
  });
});

describe('installHappyDomShadowFocusShim', () => {
  // Fake of Happy DOM's getter: own and nested focus resolve, a sibling root dereferences a
  // missing host and throws a TypeError.
  function fakeRoots() {
    const focused = { id: 'focused' };
    const proto = {
      get activeElement(): unknown {
        const self = this as unknown as { owns: boolean };
        if (!self.owns) throw new TypeError("Cannot read properties of null (reading 'getRootNode')");
        return focused;
      },
    };
    const own = Object.create(proto, { owns: { value: true } }) as { activeElement: { id: string } | null };
    const nested = Object.create(proto, { owns: { value: true } }) as { activeElement: { id: string } | null };
    const sibling = Object.create(proto, { owns: { value: false } }) as { activeElement: { id: string } | null };
    return { proto, own, nested, sibling };
  }

  it('returns null for a sibling shadow root and keeps own and nested focus', () => {
    const { proto, own, nested, sibling } = fakeRoots();
    expect(() => sibling.activeElement).to.throw(TypeError);
    const restore = guardShadowActiveElement(proto, () => true);
    expect(typeof restore).to.equal('function');
    expect(sibling.activeElement === null).to.be.true;
    expect(own.activeElement?.id).to.equal('focused');
    expect(nested.activeElement?.id).to.equal('focused');
    restore?.();
    expect(() => sibling.activeElement).to.throw(TypeError);
  });

  it('rethrows errors that are not the detached/sibling TypeError', () => {
    const proto = {
      get activeElement(): never {
        throw new RangeError('boom');
      },
    };
    guardShadowActiveElement(proto, () => true);
    expect(() => (proto as { activeElement: unknown }).activeElement).to.throw(RangeError);
  });

  it('leaves a correctly behaving getter untouched', () => {
    const { proto, sibling } = fakeRoots();
    const before = Object.getOwnPropertyDescriptor(proto, 'activeElement')?.get;
    expect(guardShadowActiveElement(proto, () => false)).to.equal(undefined);
    expect(Object.getOwnPropertyDescriptor(proto, 'activeElement')?.get === before).to.be.true;
    expect(() => sibling.activeElement).to.throw(TypeError);
  });

  it('is a no-op in a real browser, reports own focus natively, and does not disrupt active shadow focus', () => {
    const before = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'activeElement')?.get;
    const hosts = [document.createElement('div'), document.createElement('div')];
    const roots = hosts.map((host) => host.attachShadow({ mode: 'open' }));
    const button = document.createElement('button');
    roots[0]?.appendChild(button);
    hosts.forEach((host) => document.body.appendChild(host));
    let blurs = 0;
    button.addEventListener('blur', () => { blurs += 1; });
    try {
      button.focus();
      installHappyDomShadowFocusShim();
      expect(Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'activeElement')?.get === before).to.be.true;
      expect(blurs).to.equal(0);
      expect(roots[0]?.activeElement === button).to.be.true;
      expect(roots[1]?.activeElement === null).to.be.true;
    } finally {
      button.blur();
      hosts.forEach((host) => host.remove());
    }
  });

  it('guardShadowActiveElement restore is idempotent and does not clobber a later install', () => {
    const { proto, sibling } = fakeRoots();
    const firstRestore = guardShadowActiveElement(proto, () => true);
    expect(sibling.activeElement === null).to.be.true;
    firstRestore?.();
    expect(() => sibling.activeElement).to.throw(TypeError);

    const secondRestore = guardShadowActiveElement(proto, () => true);
    firstRestore?.();
    expect(sibling.activeElement === null, 'stale first restore must leave second install intact').to.be.true;

    const customGetter = () => ({ id: 'custom' });
    Object.defineProperty(proto, 'activeElement', { configurable: true, get: customGetter });
    secondRestore?.();
    expect(Object.getOwnPropertyDescriptor(proto, 'activeElement')?.get === customGetter).to.be.true;
  });
});

describe('ariaControlsElements shim', () => {
  function mount(): { outer: HTMLElement; rootA: ShadowRoot; rootB: ShadowRoot; cleanup: () => void } {
    const outer = document.createElement('div');
    const hostA = document.createElement('div');
    const hostB = document.createElement('div');
    const rootA = hostA.attachShadow({ mode: 'open' });
    const rootB = hostB.attachShadow({ mode: 'open' });
    outer.append(hostA, hostB);
    document.body.appendChild(outer);
    return { outer, rootA, rootB, cleanup: () => outer.remove() };
  }
  function shimmed(...elements: Element[]): void {
    const descriptor = createAriaControlsElementsDescriptor();
    elements.forEach((element) => Object.defineProperty(element, 'ariaControlsElements', descriptor));
  }
  const read = (el: Element): Element[] | null =>
    (el as unknown as { ariaControlsElements: Element[] | null }).ariaControlsElements;
  const write = (el: Element, value: Element[] | null): void => {
    (el as unknown as { ariaControlsElements: Element[] | null }).ariaControlsElements = value;
  };

  it('returns same-scope and ancestor-scope references and rejects sibling and descendant shadow targets', () => {
    const { outer, rootA, rootB, cleanup } = mount();
    try {
      const trigger = document.createElement('button');
      const sameScope = document.createElement('div');
      const ancestorScope = document.createElement('div');
      const sibling = document.createElement('div');
      rootA.append(trigger, sameScope);
      outer.appendChild(ancestorScope);
      rootB.appendChild(sibling);
      const hostTrigger = document.createElement('button');
      outer.appendChild(hostTrigger);
      shimmed(trigger, hostTrigger);
      write(trigger, [sameScope, ancestorScope, sibling]);
      const got = read(trigger) ?? [];
      expect(got.length).to.equal(2);
      expect(got[0] === sameScope && got[1] === ancestorScope).to.be.true;
      write(hostTrigger, [ancestorScope, sameScope]);
      const outerGot = read(hostTrigger) ?? [];
      expect(outerGot.length).to.equal(1);
      expect(outerGot[0] === ancestorScope).to.be.true;
    } finally {
      cleanup();
    }
  });

  it('clears the reference and the aria-controls attribute when set to null', () => {
    const { outer, cleanup } = mount();
    try {
      const trigger = document.createElement('button');
      const target = document.createElement('div');
      outer.append(trigger, target);
      shimmed(trigger);
      write(trigger, [target]);
      expect(trigger.hasAttribute('aria-controls')).to.be.true;
      expect(read(trigger)?.length).to.equal(1);
      write(trigger, null);
      expect(trigger.hasAttribute('aria-controls')).to.be.false;
      expect(read(trigger) === null).to.be.true;
    } finally {
      cleanup();
    }
  });

  it('falls back to id resolution within the same root and ignores dangling ids', () => {
    const { rootA, rootB, cleanup } = mount();
    try {
      const trigger = document.createElement('button');
      const target = document.createElement('div');
      target.id = 'panel';
      const foreign = document.createElement('div');
      foreign.id = 'foreign';
      rootA.append(trigger, target);
      rootB.appendChild(foreign);
      shimmed(trigger);
      trigger.setAttribute('aria-controls', 'panel foreign missing');
      const got = read(trigger) ?? [];
      expect(got.length).to.equal(1);
      expect(got[0] === target).to.be.true;
    } finally {
      cleanup();
    }
  });

  it('prefers a changed attribute over a stale explicit reference', () => {
    const { outer, cleanup } = mount();
    try {
      const trigger = document.createElement('button');
      const explicit = document.createElement('div');
      const byId = document.createElement('div');
      byId.id = 'by-id';
      outer.append(trigger, explicit, byId);
      shimmed(trigger);
      write(trigger, [explicit]);
      trigger.setAttribute('aria-controls', 'by-id');
      const got = read(trigger) ?? [];
      expect(got.length).to.equal(1);
      expect(got[0] === byId).to.be.true;
    } finally {
      cleanup();
    }
  });

  it('installs only when the property is absent', () => {
    const native = {};
    Object.defineProperty(native, 'ariaControlsElements', { value: 'native', configurable: true });
    installHappyDomAriaControlsShim(native);
    expect((native as { ariaControlsElements: string }).ariaControlsElements).to.equal('native');
    const absent = {};
    installHappyDomAriaControlsShim(absent);
    expect('ariaControlsElements' in absent).to.be.true;
  });

  it('installHappyDomShims is a no-op on a real browser', () => {
    const before = Object.getOwnPropertyDescriptor(Element.prototype, 'ariaControlsElements');
    const beforeInternals = HTMLElement.prototype.attachInternals;
    const beforeReplaceSync = CSSStyleSheet.prototype.replaceSync;
    const beforeReplace = CSSStyleSheet.prototype.replace;
    const beforeStyleSheets = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'styleSheets');
    const beforeHeadNodes = document.head.childNodes.length;
    installHappyDomShims();
    expect(Object.getOwnPropertyDescriptor(Element.prototype, 'ariaControlsElements')?.get === before?.get).to.be.true;
    expect(HTMLElement.prototype.attachInternals).to.equal(beforeInternals);
    expect(CSSStyleSheet.prototype.replaceSync === beforeReplaceSync).to.be.true;
    expect(CSSStyleSheet.prototype.replace === beforeReplace).to.be.true;
    expect(Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'styleSheets')?.get === beforeStyleSheets?.get).to.be.true;
    expect(document.head.childNodes.length).to.equal(beforeHeadNodes);
  });
});

describe('flattenCascadeLayers', () => {
  it('drops layer order statements and unwraps named and anonymous layer blocks in place', () => {
    const css = '@layer a, b.c;\n@layer a{:root{--x:1}}\n:root{--y:2}\n@layer{.k{color:red}}';
    expect(flattenCascadeLayers(css)).to.equal('\n:root{--x:1}\n:root{--y:2}\n.k{color:red}');
  });

  it('unwraps nested layers and layers inside conditional groups without moving rules out of them', () => {
    const css = '@layer lr-theme{@layer inner{a{b:c}} @media (min-width: 1px){@layer x.y{d{e:f}}}}';
    expect(flattenCascadeLayers(css)).to.equal('a{b:c} @media (min-width: 1px){d{e:f}}');
  });

  it('leaves braces and @layer text inside strings, comments and urls untouched', () => {
    const css = '/* @layer a{ */ q::before{content:"@layer b{"} r{background:url(x@layer{.png)} @layer c{s{t:u}}';
    expect(flattenCascadeLayers(css)).to.equal('/* @layer a{ */ q::before{content:"@layer b{"} r{background:url(x@layer{.png)} s{t:u}');
  });

  it('returns text without cascade layers unchanged, and is idempotent', () => {
    const css = '@media screen{:root{--lr-a:1}} .layer-name{--layered:2} @import url("a.css") layer(x);';
    expect(flattenCascadeLayers(css)).to.equal(css);
    const flat = flattenCascadeLayers('@layer a{b{c:d}}');
    expect(flattenCascadeLayers(flat)).to.equal(flat);
  });

  it('keeps an unterminated block instead of dropping the rest of the sheet', () => {
    expect(flattenCascadeLayers('@layer a{b{c:d}')).to.equal('b{c:d}');
  });

  it('keeps enclosing closing braces when a layer statement omits a semicolon before }', () => {
    expect(flattenCascadeLayers('@media screen{@layer a, b}.after{color:red}')).to.equal('@media screen{}.after{color:red}');
    expect(flattenCascadeLayers('@supports (display:grid){a{color:red}@layer x, y}')).to.equal('@supports (display:grid){a{color:red}}');
  });
});

describe('installHappyDomCascadeLayerShim', () => {
  function fakeSheetPrototype(): { proto: { replaceSync(text: string): void; replace(text: string): Promise<unknown> }; seen: string[] } {
    const seen: string[] = [];
    const proto = {
      replaceSync(text: string): void {
        seen.push(text);
      },
      replace(text: string): Promise<unknown> {
        seen.push(`async:${text}`);
        return Promise.resolve(this);
      },
    };
    return { proto, seen };
  }

  it('flattens the text replaceSync() and replace() parse when the engine drops layer rules', async () => {
    const { proto, seen } = fakeSheetPrototype();
    const restore = installHappyDomCascadeLayerShim(proto, () => true);
    proto.replaceSync('@layer lr-theme{:root{--_lr-style-resolver:1}}');
    await proto.replace('@layer a, b;@layer b{x{y:z}}');
    expect(seen).to.deep.equal([':root{--_lr-style-resolver:1}', 'async:x{y:z}']);
    restore();
    proto.replaceSync('@layer a{b{c:d}}');
    expect(seen[2]).to.equal('@layer a{b{c:d}}');
  });

  it('hands non-string sheet text to the engine unchanged so its own coercion and errors apply', async () => {
    const received: unknown[] = [];
    const proto = {
      replaceSync(text: unknown): void { received.push(text); },
      replace(text: unknown): Promise<unknown> { received.push(text); return Promise.resolve(this); },
    };
    const restore = installHappyDomCascadeLayerShim(proto as never, () => true);
    try {
      const value = { toString: () => '@layer a{b{c:d}}' };
      (proto.replaceSync as (text: unknown) => void)(value);
      await (proto.replace as (text: unknown) => Promise<unknown>)(undefined);
      expect(received.length).to.equal(2);
      expect(received[0] === value).to.equal(true);
      expect(received[1]).to.equal(undefined);
    } finally {
      restore();
    }
  });

  it('installs once: a second call neither re-wraps nor breaks the first restore', () => {
    const { proto } = fakeSheetPrototype();
    const original = proto.replaceSync;
    const restore = installHappyDomCascadeLayerShim(proto, () => true);
    const wrapped = proto.replaceSync;
    installHappyDomCascadeLayerShim(proto, () => true)();
    expect(proto.replaceSync === wrapped).to.be.true;
    restore();
    expect(proto.replaceSync === original).to.be.true;

    const secondRestore = installHappyDomCascadeLayerShim(proto, () => true);
    const secondWrapped = proto.replaceSync;
    restore();
    expect(proto.replaceSync === secondWrapped, 'stale restore must not clobber subsequent install').to.be.true;
    const replacement = (): void => {};
    proto.replaceSync = replacement;
    secondRestore();
    expect(proto.replaceSync === replacement, 'restore must not overwrite a third-party wrapper').to.be.true;
  });

  it('is a no-op in a real browser, whose CSSOM keeps layer rules', () => {
    const replaceSync = CSSStyleSheet.prototype.replaceSync;
    const replace = CSSStyleSheet.prototype.replace;
    const restore = installHappyDomCascadeLayerShim();
    try {
      expect(CSSStyleSheet.prototype.replaceSync === replaceSync).to.be.true;
      expect(CSSStyleSheet.prototype.replace === replace).to.be.true;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('@layer probe{:root{--probe:1}}');
      expect(sheet.cssRules.length).to.equal(1);
    } finally {
      restore();
    }
  });

  it('does not throw without a CSSStyleSheet global (a plain-Node project sharing the setup file)', () => {
    const holder = globalThis as unknown as { CSSStyleSheet?: unknown };
    const original = holder.CSSStyleSheet;
    delete holder.CSSStyleSheet;
    try {
      expect(() => installHappyDomCascadeLayerShim()()).to.not.throw();
    } finally {
      holder.CSSStyleSheet = original;
    }
  });
});

/** Runs `body` with `owner[key]` replaced by `descriptor` (or removed), then restores the original. */
function withOverridden(owner: object, key: string, descriptor: PropertyDescriptor | undefined, body: () => void): void {
  const original = Object.getOwnPropertyDescriptor(owner, key);
  if (descriptor) Object.defineProperty(owner, key, { configurable: true, ...descriptor });
  else delete (owner as Record<string, unknown>)[key];
  try {
    body();
  } finally {
    if (original) Object.defineProperty(owner, key, original);
    else delete (owner as Record<string, unknown>)[key];
  }
}

describe('Happy DOM shims installed over missing native APIs', () => {
  it('installs a working attachInternals stub when the engine has none', () => {
    withOverridden(HTMLElement.prototype, 'attachInternals', undefined, () => {
      installHappyDomFormAssociatedShims();
      const internals = document.createElement('div').attachInternals();
      expect(internals.checkValidity()).to.equal(true);
      expect(internals.willValidate).to.equal(true);
    });
  });

  it('turns the TypeError of a sibling or detached shadow root into null, with the real ShadowRoot', () => {
    const getter = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'activeElement')!;
    withOverridden(ShadowRoot.prototype, 'activeElement', {
      get(this: ShadowRoot) {
        if (this.host.isConnected) return getter.get!.call(this);
        throw new TypeError('detached');
      },
    }, () => {
      const restore = installHappyDomShadowFocusShim();
      try {
        const detached = document.createElement('div').attachShadow({ mode: 'open' });
        expect(detached.activeElement === null).to.equal(true);
      } finally {
        restore();
      }
    });
  });

  it('supplies a live styleSheets collection on shadow roots that lack one', () => {
    withOverridden(ShadowRoot.prototype, 'styleSheets', undefined, () => {
      installHappyDomShims();
      const host = document.createElement('div');
      const root = host.attachShadow({ mode: 'open' });
      document.body.append(host);
      try {
        expect(root.styleSheets.length).to.equal(0);
        root.innerHTML = '<style>a{color:red}</style><style>b{color:blue}</style>';
        expect(root.styleSheets).to.equal(root.styleSheets);
        expect(root.styleSheets.length).to.equal(2);
        expect(root.styleSheets[1]).to.equal(root.styleSheets.item(1));
        expect([...root.styleSheets].length).to.equal(2);

        root.innerHTML = '<style>a{color:red}</style><style>b{color:blue}</style><style>i{color:green}</style>';
        const query = root.querySelectorAll.bind(root);
        let queries = 0;
        Object.defineProperty(root, 'querySelectorAll', {
          configurable: true,
          value: (selector: string) => { queries += 1; return query(selector); },
        });
        const selectors: string[] = [];
        for (const sheet of root.styleSheets) {
          if (selectors.length === 0) root.querySelector('style')!.remove();
          selectors.push((sheet.cssRules[0] as CSSStyleRule | undefined)?.selectorText ?? 'detached');
        }
        expect(selectors.slice(1), 'removing a visited style skips no later sheet').to.deep.equal(['b', 'i']);
        expect(queries, 'one query per iteration').to.equal(1);
      } finally {
        host.remove();
      }
    });
  });

  it('prepends case-insensitive dir hints once before existing head styles when the engine lacks them', () => {
    const view = document.defaultView!;
    const nativeComputed = view.getComputedStyle;
    const existing = document.createElement('style');
    existing.textContent = '.existing-author-style{direction:ltr}';
    document.head.append(existing);
    const before = new Set(document.head.querySelectorAll('style'));
    try {
      withOverridden(navigator, 'userAgent', { get: () => 'Mozilla/5.0 HappyDOM/20' }, () => {
        view.getComputedStyle = (() => ({ direction: 'ltr' })) as unknown as typeof view.getComputedStyle;
        try {
          installHappyDomShims();
          installHappyDomShims();
        } finally {
          view.getComputedStyle = nativeComputed;
        }
      });
      const added = [...document.head.querySelectorAll('style')].filter(style => !before.has(style));
      try {
        expect(added.length).to.equal(1);
        expect(document.head.firstElementChild === added[0]).to.equal(true);
        expect(added[0]!.textContent).to.include('[dir="RtL"]').and.to.include('direction:rtl');
      } finally {
        added.forEach(style => style.remove());
      }
    } finally {
      existing.remove();
    }
  });

  it('skips the cascade-layer shim when the layer probe itself throws', () => {
    const holder = globalThis as unknown as { CSSStyleSheet: unknown };
    const original = holder.CSSStyleSheet;
    const probeProto = { replaceSync(): void {} };
    const Throwing = function () { throw new Error('unsupported'); } as unknown as { prototype: object };
    Throwing.prototype = probeProto;
    holder.CSSStyleSheet = Throwing;
    try {
      const before = probeProto.replaceSync;
      installHappyDomCascadeLayerShim()();
      expect(probeProto.replaceSync).to.equal(before);
    } finally {
      holder.CSSStyleSheet = original;
    }
  });

  it('keeps layer-like text inside strings and comments within a layer block', () => {
    expect(flattenCascadeLayers('@layer a{q{content:"}"} /* } */ r{s:t}}')).to.equal('q{content:"}"} /* } */ r{s:t}');
  });
});

describe('installHappyDomResponseBytesShim', () => {
  it('adds bytes() from arrayBuffer() where the Response prototype lacks it, and restores it', async () => {
    class FakeResponse {
      constructor(private readonly payload: Uint8Array) {}
      arrayBuffer(): Promise<ArrayBuffer> {
        return Promise.resolve(this.payload.slice().buffer);
      }
    }
    const proto = FakeResponse.prototype as FakeResponse & { bytes?: () => Promise<Uint8Array> };
    const restore = installHappyDomResponseBytesShim(proto);
    const bytes = await (new FakeResponse(new Uint8Array([1, 2, 3])) as typeof proto).bytes!();
    expect(bytes).to.be.instanceOf(Uint8Array);
    expect([...bytes]).to.deep.equal([1, 2, 3]);
    expect(Object.getOwnPropertyDescriptor(proto, 'bytes')?.enumerable).to.equal(false);
    restore();
    expect('bytes' in proto).to.equal(false);
  });

  it('leaves a native bytes() untouched and is a no-op without a Response prototype', () => {
    const native = Response.prototype.bytes;
    const restore = installHappyDomResponseBytesShim();
    expect(Response.prototype.bytes).to.equal(native);
    restore();
    expect(Response.prototype.bytes).to.equal(native);
    expect(() => installHappyDomResponseBytesShim(undefined)()).to.not.throw();
  });

  it('restore is idempotent and preserves subsequent installs or third-party replacements', () => {
    class FakeResponse {
      arrayBuffer(): Promise<ArrayBuffer> { return Promise.resolve(new ArrayBuffer(0)); }
    }
    const proto = FakeResponse.prototype as FakeResponse & { bytes?: () => Promise<Uint8Array> };
    const firstRestore = installHappyDomResponseBytesShim(proto);
    firstRestore();
    expect('bytes' in proto).to.equal(false);

    const secondRestore = installHappyDomResponseBytesShim(proto);
    const installed = proto.bytes;
    firstRestore();
    expect(proto.bytes === installed).to.equal(true);

    const customBytes = async (): Promise<Uint8Array> => new Uint8Array([9]);
    proto.bytes = customBytes;
    secondRestore();
    expect(proto.bytes === customBytes).to.equal(true);
  });
});
