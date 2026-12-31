import { expect, fixture, html } from '@open-wc/testing';
import {
  appendOf,
  attributeOf,
  clientLeftOf,
  closestOf,
  containsOf,
  elementsByTagNameOf,
  getRootNodeOf,
  hasAttributeOf,
  htmlStyleOf,
  matchesOf,
  ownerDocumentOf,
  parentNodeOf,
  querySelectorAllOf,
  querySelectorOf,
  requestFormSubmit,
  resetForm,
  safeNodeType,
  scrollElementTo,
  textContentOf,
  toggleAttributeOf,
} from './safe-dom-read.js';
import { slotContentKindOf } from './slot-content.js';

describe('SSR / missing-prototype fallbacks before first native resolution', () => {
  it('falls back cleanly when DOM prototypes or descriptors are unavailable and recovers once restored', () => {
    const htmlFormDesc = Object.getOwnPropertyDescriptor(globalThis, 'HTMLFormElement');
    const htmlElementDesc = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement');
    const scrollToDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');
    const toggleAttrDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'toggleAttribute');
    const clientLeftDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'clientLeft');
    try {
      if (htmlElementDesc?.configurable) {
        Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, writable: true, value: undefined });
        expect(htmlStyleOf({} as unknown as HTMLElement)).to.equal(undefined);
        const marker = { color: 'red' } as unknown as CSSStyleDeclaration;
        expect(htmlStyleOf({ style: marker } as unknown as HTMLElement) === marker).to.equal(true);
      }
      if (htmlFormDesc?.configurable) {
        Object.defineProperty(globalThis, 'HTMLFormElement', { configurable: true, writable: true, value: undefined });
        let resetCalls = 0;
        resetForm({ reset() { resetCalls += 1; } } as unknown as HTMLFormElement);
        expect(resetCalls).to.equal(1);
        expect(resetForm({} as unknown as HTMLFormElement)).to.equal(undefined);
      }
      if (scrollToDesc?.configurable) {
        Object.defineProperty(Element.prototype, 'scrollTo', { configurable: true, writable: true, value: undefined });
        let scrolled: ScrollToOptions | undefined;
        scrollElementTo({ scrollTo(opts: ScrollToOptions) { scrolled = opts; } } as unknown as Element, { top: 12 });
        expect(scrolled).to.deep.equal({ top: 12 });
        expect(scrollElementTo({} as unknown as Element, { top: 1 })).to.equal(undefined);
      }
      if (toggleAttrDesc?.configurable) {
        Object.defineProperty(Element.prototype, 'toggleAttribute', { configurable: true, writable: true, value: undefined });
        const seen: unknown[][] = [];
        const fake = {
          toggleAttribute(...args: unknown[]) {
            seen.push(args);
            return args.length === 2 ? Boolean(args[1]) : true;
          },
        } as unknown as Element;
        expect(toggleAttributeOf(fake, 'data-a')).to.equal(true);
        expect(toggleAttributeOf(fake, 'data-b', false)).to.equal(false);
        expect(seen).to.deep.equal([['data-a'], ['data-b', false]]);
        expect(toggleAttributeOf({} as unknown as Element, 'data-c')).to.equal(undefined);
      }
      if (clientLeftDesc?.configurable) {
        Object.defineProperty(Element.prototype, 'clientLeft', { configurable: true, writable: true, value: undefined });
        expect(clientLeftOf({ clientLeft: 7 } as unknown as Element)).to.equal(7);
        expect(clientLeftOf({} as unknown as Element)).to.equal(undefined);
      }
    } finally {
      if (htmlElementDesc?.configurable) Object.defineProperty(globalThis, 'HTMLElement', htmlElementDesc);
      if (htmlFormDesc?.configurable) Object.defineProperty(globalThis, 'HTMLFormElement', htmlFormDesc);
      if (scrollToDesc?.configurable) Object.defineProperty(Element.prototype, 'scrollTo', scrollToDesc);
      if (toggleAttrDesc?.configurable) Object.defineProperty(Element.prototype, 'toggleAttribute', toggleAttrDesc);
      if (clientLeftDesc?.configurable) Object.defineProperty(Element.prototype, 'clientLeft', clientLeftDesc);
    }
    const div = document.createElement('div');
    expect(toggleAttributeOf(div, 'data-live')).to.equal(true);
    expect(toggleAttributeOf(div, 'data-live', false)).to.equal(false);
    expect(clientLeftOf(div)).to.equal(0);
    scrollElementTo(div, { top: 0 });
  });
});

describe('safeNodeType', () => {
  it('reads the type of a node, also of a form that hides it with a control', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><input name="nodeType" /></form>`);
    expect(typeof form.nodeType).to.equal('object');
    expect(safeNodeType(form)).to.equal(1);
    expect(safeNodeType(document.createTextNode('a'))).to.equal(3);
    expect(safeNodeType(document.createDocumentFragment())).to.equal(11);
  });

  it('answers undefined for lists, fakes and other values', () => {
    const throwing = Object.defineProperty({}, 'nodeType', { get: () => { throw new Error('no'); } });
    for (const value of [[], [document.body], document.body.childNodes, new Set(), { nodeType: 1 }, throwing, null, undefined, 'a', () => 1]) {
      expect(safeNodeType(value)).to.equal(undefined);
    }
  });

  it('runs no code of the value and still knows a node that hides its type', () => {
    const calls: string[] = [];
    const watch = <T extends object>(target: T): T =>
      new Proxy(target, { get: (object, key, receiver) => (calls.push(String(key)), Reflect.get(object, key, receiver)) });
    for (const value of [watch([document.body]), watch({}), watch(document.createElement('div'))]) {
      expect(safeNodeType(value)).to.equal(undefined);
    }
    expect(calls).to.deep.equal([]);
    const hidden = Object.defineProperty(document.createElement('div'), 'nodeType', { value: undefined });
    expect(safeNodeType(hidden)).to.equal(1);
    expect(safeNodeType(Object.setPrototypeOf(document.createElement('div'), Array.prototype))).to.equal(1);
  });
});

it('reads the text of elements and text nodes past members of their own', () => {
  const span = Object.assign(document.createElement('span'), { textContent: 'Shown' });
  for (const [node, name] of [[span.firstChild!, 'data'], [span, 'textContent']] as const) {
    Object.defineProperty(node, name, { get: () => { throw new Error('no'); } });
    expect(textContentOf(node)).to.equal('Shown');
    expect(slotContentKindOf([node])).to.equal(1);
  }
});

describe('fixed-arity safe DOM methods across named form controls, foreign realms, and post-import patches', () => {
  it('uses fixed-arity wrappers without rest-array allocation', () => {
    expect(resetForm.length).to.equal(1);
    expect(attributeOf.length).to.equal(2);
    expect(hasAttributeOf.length).to.equal(2);
    expect(containsOf.length).to.equal(2);
    expect(getRootNodeOf.length).to.equal(2);
    expect(closestOf.length).to.equal(2);
    expect(matchesOf.length).to.equal(2);
    expect(querySelectorOf.length).to.equal(2);
    expect(querySelectorAllOf.length).to.equal(2);
    expect(elementsByTagNameOf.length).to.equal(2);
    expect(scrollElementTo.length).to.equal(2);
    expect(appendOf.length).to.equal(2);
    expect(toggleAttributeOf.length).to.equal(3);
  });

  it('bypasses named form controls shadowing DOM getters and methods', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form data-kind="shadowed" class="target-form">
        <input name="getAttribute" value="initial" />
        <input name="hasAttribute" />
        <input name="parentNode" />
        <input name="contains" />
        <input name="getRootNode" />
        <input name="closest" />
        <input name="matches" />
        <input name="querySelector" />
        <input name="querySelectorAll" />
        <input name="getElementsByTagName" />
        <input name="toggleAttribute" />
        <input name="append" />
        <input name="reset" />
        <input name="requestSubmit" />
        <input name="scrollTo" />
      </form>
    `);
    const firstInput = querySelectorOf(form, 'input') as HTMLInputElement;
    expect(typeof (form as unknown as Record<string, unknown>)['getAttribute']).to.equal('object');
    expect(typeof (form as unknown as Record<string, unknown>)['parentNode']).to.equal('object');
    expect(attributeOf(form, 'data-kind')).to.equal('shadowed');
    expect(hasAttributeOf(form, 'data-kind')).to.equal(true);
    expect(hasAttributeOf(form, 'data-missing')).to.equal(false);
    expect(parentNodeOf(form) !== null).to.equal(true);
    expect(containsOf(form, firstInput)).to.equal(true);
    expect(getRootNodeOf(form) === document).to.equal(true);
    expect(closestOf(form, '.target-form') === form).to.equal(true);
    expect(matchesOf(form, 'form.target-form')).to.equal(true);
    expect(querySelectorOf(form, 'input[name="reset"]') !== null).to.equal(true);
    expect(querySelectorAllOf(form, 'input').length).to.equal(15);
    expect(elementsByTagNameOf(form, 'input').length).to.equal(15);
    expect(toggleAttributeOf(form, 'data-toggled')).to.equal(true);
    expect(hasAttributeOf(form, 'data-toggled')).to.equal(true);
    expect(toggleAttributeOf(form, 'data-toggled', false)).to.equal(false);
    expect(hasAttributeOf(form, 'data-toggled')).to.equal(false);

    const added = document.createElement('span');
    appendOf(form, added);
    expect(containsOf(form, added)).to.equal(true);

    firstInput.value = 'changed';
    resetForm(form);
    expect(firstInput.value).to.equal('initial');

    let submitted = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitted += 1;
    });
    requestFormSubmit(form);
    expect(submitted).to.equal(1);

    scrollElementTo(form, { top: 0 });
  });

  it('reads and operates on nodes belonging to another document / iframe realm', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      const form = frameDoc.createElement('form');
      form.setAttribute('data-realm', 'iframe');
      const shadowInput = frameDoc.createElement('input');
      shadowInput.name = 'getAttribute';
      shadowInput.defaultValue = 'from-frame';
      shadowInput.value = 'edited';
      form.append(shadowInput);
      frameDoc.body.append(form);

      expect(ownerDocumentOf(form) === frameDoc).to.equal(true);
      expect(parentNodeOf(form) === frameDoc.body).to.equal(true);
      expect(getRootNodeOf(form) === frameDoc).to.equal(true);
      expect(attributeOf(form, 'data-realm')).to.equal('iframe');
      expect(hasAttributeOf(form, 'data-realm')).to.equal(true);
      expect(containsOf(form, shadowInput)).to.equal(true);
      expect(closestOf(shadowInput, 'form') === form).to.equal(true);
      expect(matchesOf(form, '[data-realm="iframe"]')).to.equal(true);
      expect(querySelectorOf(form, 'input') === shadowInput).to.equal(true);
      expect(querySelectorAllOf(form, 'input').length).to.equal(1);
      expect(elementsByTagNameOf(form, 'input').length).to.equal(1);
      expect(toggleAttributeOf(form, 'data-marked', true)).to.equal(true);
      expect(hasAttributeOf(form, 'data-marked')).to.equal(true);
      const marker = frameDoc.createElement('em');
      appendOf(form, marker);
      expect(containsOf(form, marker)).to.equal(true);
      resetForm(form);
      expect(shadowInput.value).to.equal('from-frame');
    } finally {
      iframe.remove();
    }
  });

  it('preserves lazy-on-first-use prototype resolution for patches installed after module import', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      const view = iframe.contentWindow!;
      const url = new URL('./safe-dom-read.ts', import.meta.url).href;
      const result = new Promise<{ hits: number; value: string | null }>((resolve, reject) => {
        view.addEventListener('message', (event) => resolve(event.data), { once: true });
        setTimeout(() => reject(new Error('safe-dom-read iframe timed out')), 5000);
      });
      const script = doc.createElement('script');
      script.type = 'module';
      script.textContent = `
        import { attributeOf } from ${JSON.stringify(url)};
        let hits = 0;
        const nativeGetAttribute = Element.prototype.getAttribute;
        Element.prototype.getAttribute = function (name) {
          hits += 1;
          return nativeGetAttribute.call(this, name);
        };
        const el = document.createElement('div');
        el.setAttribute('data-probe', 'patched');
        const value = attributeOf(el, 'data-probe');
        attributeOf(el, 'data-probe');
        Element.prototype.getAttribute = nativeGetAttribute;
        window.postMessage({ hits, value });
      `;
      doc.head.append(script);
      expect(await result).to.deep.equal({ hits: 2, value: 'patched' });
    } finally {
      iframe.remove();
    }
  });
});
