import { expect } from '@open-wc/testing';
import { captureDevWarnings } from '../../test/expected-dev-warnings.js';
import { warnThemeScopeUsage } from './dev-mode-attribute-warning.js';
import { adoptLyraTokens, ensureLyraTokens, hasLyraTokens, lyraTokenLayerPending } from './document-tokens.js';
import { DOCUMENT_TOKEN_CSS } from './document-token-css.generated.js';

function frame() {
  const element = document.createElement('iframe');
  document.body.append(element);
  return { element, doc: element.contentDocument!, view: element.contentWindow! };
}
function restore(target: object, key: PropertyKey, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(target, key, descriptor);
  else Reflect.deleteProperty(target, key);
}
function space(doc: Document): string {
  return doc.defaultView!.getComputedStyle(doc.body).getPropertyValue('--lr-space-m').trim();
}

describe('document token capability recovery', () => {
  // The first constructed copy loads the layer text; once loaded, later copies fill synchronously.
  before(() => {
    adoptLyraTokens(document);
    return lyraTokenLayerPending();
  });

  it('leaves a parsed document untouched and provides tokens when its content moves into a browsing context', () => {
    const parsed = new DOMParser().parseFromString('<main>Content</main>', 'text/html');
    expect(hasLyraTokens(parsed)).to.equal(false);
    adoptLyraTokens(parsed);
    expect(hasLyraTokens(parsed)).to.equal(false);
    expect(parsed.body.textContent).to.equal('Content');
    const { element, doc } = frame();
    try {
      doc.body.append(doc.adoptNode(parsed.querySelector('main')!));
      adoptLyraTokens(doc);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(doc.querySelector('main')!.textContent).to.equal('Content');
      expect(space(doc)).to.equal('0.75rem');
    } finally { element.remove(); }
  });

  it('rechecks stylesheet construction capability after an unavailable first adoption', () => {
    const { element, doc, view } = frame();
    const descriptor = Object.getOwnPropertyDescriptor(view, 'CSSStyleSheet');
    try {
      Object.defineProperty(view, 'CSSStyleSheet', { configurable: true, value: undefined });
      adoptLyraTokens(doc);
      expect(hasLyraTokens(doc)).to.equal(false);
      expect(doc.adoptedStyleSheets.length).to.equal(0);
      restore(view, 'CSSStyleSheet', descriptor);
      adoptLyraTokens(doc);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(space(doc)).to.equal('0.75rem');
      const count = doc.adoptedStyleSheets.length;
      adoptLyraTokens(doc);
      expect(doc.adoptedStyleSheets.length).to.equal(count);
    } finally { restore(view, 'CSSStyleSheet', descriptor); element.remove(); }
  });

  for (const initiallyApplies of [false, true]) {
    it(`recovers a temporarily unreadable stylesheet that ${initiallyApplies ? 'already provides tokens' : 'later provides tokens'}`, () => {
      const { element, doc } = frame();
      const style = doc.createElement('style');
      style.textContent = initiallyApplies ? DOCUMENT_TOKEN_CSS : 'body { color: rgb(1, 2, 3); }';
      doc.head.append(style);
      const sheet = style.sheet!;
      const descriptor = Object.getOwnPropertyDescriptor(sheet, 'cssRules');
      let attempts = 0;
      try {
        Object.defineProperty(sheet, 'cssRules', { configurable: true, get() {
          attempts++; throw new DOMException('Stylesheet is not readable', 'SecurityError');
        } });
        adoptLyraTokens(doc);
        expect(attempts).to.be.greaterThan(0);
        expect(hasLyraTokens(doc)).to.equal(true);
        expect(space(doc)).to.equal('0.75rem');
        if (!initiallyApplies) {
          const own = [...doc.adoptedStyleSheets];
          expect(own.length).to.be.greaterThan(0);
          restore(sheet, 'cssRules', descriptor);
          const template = new doc.defaultView!.CSSStyleSheet();
          template.replaceSync(DOCUMENT_TOKEN_CSS);
          for (const rule of Array.from(template.cssRules)) sheet.insertRule(rule.cssText, sheet.cssRules.length);
          adoptLyraTokens(doc);
          expect(own.filter(value => !doc.adoptedStyleSheets.includes(value)).length).to.equal(1);
          expect(space(doc)).to.equal('0.75rem');
        }
        style.remove();
        adoptLyraTokens(doc);
        expect(hasLyraTokens(doc)).to.equal(true);
        expect(doc.adoptedStyleSheets.length).to.be.greaterThan(0);
        expect(space(doc)).to.equal('0.75rem');
      } finally { restore(sheet, 'cssRules', descriptor); element.remove(); }
    });
  }

  it('provides usable tokens after the initial computed-style probe is unavailable', () => {
    const { element, doc, view } = frame();
    const descriptor = Object.getOwnPropertyDescriptor(view, 'getComputedStyle');
    let attempts = 0;
    try {
      Object.defineProperty(view, 'getComputedStyle', { configurable: true, value: () => {
        attempts++; throw new DOMException('Style probe unavailable', 'InvalidStateError');
      } });
      adoptLyraTokens(doc);
      expect(attempts).to.be.greaterThan(0);
      restore(view, 'getComputedStyle', descriptor);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(space(doc)).to.equal('0.75rem');
      const count = doc.adoptedStyleSheets.length;
      adoptLyraTokens(doc);
      expect(doc.adoptedStyleSheets.length).to.equal(count);
    } finally { restore(view, 'getComputedStyle', descriptor); element.remove(); }
  });
});

it('keeps the document themed when a static provider disappears before its pending root change', async () => {
  const { element, doc } = frame();
  try {
    const provider = doc.createElement('style');
    provider.textContent = DOCUMENT_TOKEN_CSS;
    doc.head.append(provider);
    adoptLyraTokens(doc);
    expect(space(doc)).to.equal('0.75rem');
    doc.documentElement.classList.add('app');
    provider.remove();
    adoptLyraTokens(doc);
    const count = doc.adoptedStyleSheets.length;
    expect(count).to.be.greaterThan(0);
    await lyraTokenLayerPending();
    expect(space(doc)).to.equal('0.75rem');
    expect(doc.adoptedStyleSheets.length).to.equal(count);
  } finally { element.remove(); }
});

it('uses imported application rules with static tokens and restores tokens after stylesheet removal', async () => {
  const { element, doc } = frame();
  const dependency = URL.createObjectURL(new Blob([':root { --app-gap: var(--lr-space-m); }'], { type: 'text/css' }));
  const main = URL.createObjectURL(new Blob([`@import url("${dependency}");\n${DOCUMENT_TOKEN_CSS}`], { type: 'text/css' }));
  try {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = main;
    const loaded = new Promise<void>((resolve, reject) => {
      link.onload = () => resolve();
      link.onerror = () => reject(new Error('Theme stylesheet did not load'));
    });
    doc.head.append(link);
    await loaded;
    adoptLyraTokens(doc);
    doc.documentElement.setAttribute('data-lr-mode', 'dark');
    await Promise.resolve();
    expect(doc.defaultView!.getComputedStyle(doc.body).getPropertyValue('--app-gap').trim()).to.equal('0.75rem');
    expect(space(doc)).to.equal('0.75rem');
    link.remove();
    adoptLyraTokens(doc);
    await lyraTokenLayerPending();
    expect(space(doc)).to.equal('0.75rem');
    expect(doc.defaultView!.getComputedStyle(doc.body).getPropertyValue('--app-gap').trim()).to.equal('');
  } finally { element.remove(); URL.revokeObjectURL(main); URL.revokeObjectURL(dependency); }
});

it('reports a missing token layer once and recognizes adoption on the next checkpoint', async () => {
  const { element, doc } = frame();
  try {
    const host = doc.createElement('section');
    doc.body.append(host);
    const missing = await captureDevWarnings(() => {
      warnThemeScopeUsage(host);
      warnThemeScopeUsage(host);
    }, ['lyra-theme-scope:layer-missing']);
    expect(missing).to.have.length(1);
    expect(missing[0]).to.include('document token layer is not adopted');
    adoptLyraTokens(doc);
    await lyraTokenLayerPending();
    const restored = await captureDevWarnings(() => warnThemeScopeUsage(host));
    expect(restored).to.deep.equal([]);
    expect(space(doc)).to.equal('0.75rem');
  } finally { element.remove(); }
});

it('retains the active theme when its provider becomes unreadable between adoption and a root change', async () => {
  const { element, doc } = frame();
  try {
    const provider = doc.createElement('style');
    provider.textContent = DOCUMENT_TOKEN_CSS;
    doc.head.append(provider);
    adoptLyraTokens(doc);
    expect(space(doc)).to.equal('0.75rem');
    const sheet = provider.sheet!;
    Object.defineProperty(sheet, 'cssRules', { configurable: true, get() {
      throw new DOMException('Stylesheet no longer readable', 'SecurityError');
    } });
    try {
      doc.documentElement.setAttribute('data-lr-mode', 'dark');
      await Promise.resolve();
      await lyraTokenLayerPending();
      adoptLyraTokens(doc);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(space(doc)).to.equal('0.75rem');
      provider.remove();
      adoptLyraTokens(doc);
      await lyraTokenLayerPending();
      expect(space(doc)).to.equal('0.75rem');
    } finally { Reflect.deleteProperty(sheet, 'cssRules'); }
  } finally { element.remove(); }
});

it('adopts tokens when the document element arrives after initial setup', async () => {
  const { element, doc } = frame();
  try {
    const root = doc.documentElement;
    root.remove();
    adoptLyraTokens(doc);
    doc.append(root);
    await lyraTokenLayerPending();
    expect(hasLyraTokens(doc)).to.equal(true);
    expect(space(doc)).to.equal('0.75rem');
  } finally { element.remove(); }
});

it('does not adopt a late slot for an element moved into another document before the assignment settles', async () => {
  const { element, doc } = frame();
  const child = doc.createElement('div');
  try {
    const host = doc.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    host.append(child);
    doc.body.append(host);
    ensureLyraTokens(child);
    document.body.append(child);
    const slot = doc.createElement('slot');
    slot.setAttribute('data-lr-theme-scope', '');
    root.append(slot);
    await Promise.resolve();
    expect(hasLyraTokens(root)).to.equal(false);
    host.append(child);
    ensureLyraTokens(child);
    await lyraTokenLayerPending();
    expect(child.assignedSlot === slot).to.equal(true);
    expect(hasLyraTokens(root)).to.equal(true);
  } finally { child.remove(); element.remove(); }
});

it('keeps explicit token adoption working alongside a non-replaceable adopter from another copy', async () => {
  const { element, doc, view } = frame();
  try {
    const moduleUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const script = doc.createElement('script');
    script.type = 'module';
    const result = new Promise<{ retained: boolean; tokens: boolean }>((resolve, reject) => {
      view.addEventListener('message', event => resolve(event.data), { once: true });
      script.onerror = () => reject(new Error('Could not load token adopter'));
    });
    script.textContent = `
      import { ensureLyraTokens, adoptLyraTokens, hasLyraTokens, lyraTokenLayerPending } from ${JSON.stringify(moduleUrl)};
      const key = Symbol.for('@aceshooting/lyra-ui.adopt-lyra-tokens.v1');
      const earlier = Object.assign(() => {}, { layerId: 'earlier' });
      Object.defineProperty(globalThis, key, { configurable: false, value: earlier });
      ensureLyraTokens(document.body);
      const root = document.body.attachShadow({ mode: 'open' });
      adoptLyraTokens(root);
      await lyraTokenLayerPending();
      globalThis.postMessage({ retained: globalThis[key] === earlier, tokens: hasLyraTokens(root) });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({ retained: true, tokens: true });
    expect(space(doc)).to.equal('0.75rem');
  } finally { element.remove(); }
});

it('retries loading unfilled token layer text when adoptLyraTokens is called after a failed fetch', async () => {
  const { element, doc, view } = frame();
  try {
    const tokensUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const cssTsUrl = new URL('./document-token-css.generated.ts', import.meta.url).href;
    const cssJsUrl = new URL('./document-token-css.generated.js', import.meta.url).href;
    const missingUrl = 'data:text/javascript,throw new Error("layer css unavailable")';
    const importMap = doc.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({
      imports: {
        [cssTsUrl]: missingUrl,
        [cssJsUrl]: missingUrl,
      },
    });
    doc.head.append(importMap);

    const result = new Promise<{
      firstWasPromise: boolean;
      clearedAfterFailure: boolean;
      retryWasPromise: boolean;
      distinctPromise: boolean;
    }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('token retry test timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { adoptLyraTokens, lyraTokenLayerPending } from ${JSON.stringify(tokensUrl)};
      adoptLyraTokens(document);
      const first = lyraTokenLayerPending();
      await first;
      const afterFailure = lyraTokenLayerPending();
      adoptLyraTokens(document);
      const retry = lyraTokenLayerPending();
      await retry;
      window.postMessage({
        firstWasPromise: first instanceof Promise,
        clearedAfterFailure: afterFailure === undefined,
        retryWasPromise: retry instanceof Promise,
        distinctPromise: retry !== first,
      });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({
      firstWasPromise: true,
      clearedAfterFailure: true,
      retryWasPromise: true,
      distinctPromise: true,
    });
  } finally {
    element.remove();
  }
});
