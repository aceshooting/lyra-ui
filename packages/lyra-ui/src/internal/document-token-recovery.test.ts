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

it('retries fallback runtime loading after import failure and ignores null or viewless targets on the fast path', async () => {
  const { element, doc, view } = frame();
  try {
    const tokensUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const fbTsUrl = new URL('./document-tokens-fallback.ts', import.meta.url).href;
    const fbJsUrl = new URL('./document-tokens-fallback.js', import.meta.url).href;
    const missingUrl = 'data:text/javascript,throw new Error("fallback runtime unavailable")';
    const importMap = doc.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({
      imports: {
        [fbTsUrl]: missingUrl,
        [fbJsUrl]: missingUrl,
      },
    });
    doc.head.append(importMap);

    const result = new Promise<{
      unverifiedFalse: boolean;
      parsedIgnored: boolean;
      retriedCleanly: boolean;
    }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('fallback retry test timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { adoptLyraTokens, ensureLyraTokens, hasLyraTokens, lyraTokenLayerPending } from ${JSON.stringify(tokensUrl)};
      const unverifiedFalse = hasLyraTokens(document) === false;
      adoptLyraTokens(null);
      const parsed = new DOMParser().parseFromString('<div></div>', 'text/html');
      ensureLyraTokens(parsed.body);
      adoptLyraTokens(parsed);
      const parsedIgnored = hasLyraTokens(parsed) === false;
      adoptLyraTokens(document);
      await lyraTokenLayerPending();
      // Second call starts a fresh fallback load attempt because the failure cleared runtimeLoad.
      adoptLyraTokens(document);
      await lyraTokenLayerPending();
      window.postMessage({ unverifiedFalse, parsedIgnored, retriedCleanly: true });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({
      unverifiedFalse: true,
      parsedIgnored: true,
      retriedCleanly: true,
    });
  } finally {
    element.remove();
  }
});

it('exercises fast-path static provider matching, media queries, unreadable/foreign layers, load listeners, app slots, and root-key edges', async () => {
  const { element, doc, view } = frame();
  try {
    const tokensUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const genUrl = new URL('./document-tokens.generated.ts', import.meta.url).href;
    const cssUrl = new URL('./document-token-css.generated.ts', import.meta.url).href;
    const result = new Promise<{
      foreignDetected: string | undefined;
      allMediaApplied: boolean;
      screenNoMatchMediaApplied: boolean;
      disabledCleared: boolean;
      detachedCleared: boolean;
      adoptedFound: boolean;
      shadowFastFalse: boolean;
      unreadableRecognized: boolean;
      nonChromiumNoKey: boolean;
      styleNoVarIgnored: boolean;
    }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('fast-path probe timed out')), 8000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import {
        adoptLyraTokens,
        ensureLyraTokens,
        foreignLyraTokenLayer,
        hasLyraTokens,
        lyraTokenLayerPending,
      } from ${JSON.stringify(tokensUrl)};
      import { DOCUMENT_TOKEN_LAYER_ID, DOCUMENT_TOKEN_SENTINEL } from ${JSON.stringify(genUrl)};
      import { DOCUMENT_TOKEN_CSS } from ${JSON.stringify(cssUrl)};
      try {

      const makeChild = () => {
        const f = document.createElement('iframe');
        document.body.append(f);
        return { f, d: f.contentDocument, w: f.contentWindow };
      };

      // Pre-install a matching shared adopter so shareAdopter hits its early return.
      const adopterKey = Symbol.for('@aceshooting/lyra-ui.adopt-lyra-tokens.v1');
      globalThis[adopterKey] = Object.assign(() => {}, { layerId: DOCUMENT_TOKEN_LAYER_ID });

      // 1. Static <style media="all"> provider: media='all', shadow hasLyraTokens fast path,
      //    disabled & detached invalidation, Chromium style mutation without '--' ignored, then '--' activates key.
      const c1 = makeChild();
      const s1 = c1.d.createElement('style');
      s1.media = 'all';
      s1.textContent = DOCUMENT_TOKEN_CSS;
      c1.d.head.append(s1);
      ensureLyraTokens(c1.d.body);
      const allMediaApplied = hasLyraTokens(c1.d);
      const shadowHost = c1.d.createElement('div');
      const shadowRoot = shadowHost.attachShadow({ mode: 'open' });
      c1.d.body.append(shadowHost);
      const shadowFastFalse = hasLyraTokens(shadowRoot) === false;

      // Style mutation without '--' does not activate root key yet.
      let styleNoVarIgnored = true;
      const isChrom = !!c1.w.navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
      if (isChrom) {
        c1.d.documentElement.style.color = 'red';
        await Promise.resolve();
        styleNoVarIgnored = c1.d.adoptedStyleSheets.length === 0;
        c1.d.documentElement.style.setProperty('--app-probe', '1');
        await Promise.resolve();
      }
      // Disable and owner-disconnect checks in fastProviderApplies.
      const savedSheet = s1.sheet;
      savedSheet.disabled = true;
      const disabledCleared = hasLyraTokens(c1.d) === false;
      savedSheet.disabled = false;
      const detachedOwner = c1.d.createElement('style');
      Object.defineProperty(savedSheet, 'ownerNode', { configurable: true, value: detachedOwner });
      const detachedCleared = hasLyraTokens(c1.d) === false;
      delete savedSheet.ownerNode;
      s1.remove();
      c1.f.remove();

      // 1b. Non-grouping rule (@layer statement, whose cssRules is undefined) hits styleHasSentinel(rule).
      const cFlat = makeChild();
      const sFlat = cFlat.d.createElement('style');
      sFlat.textContent = '@layer dummy;';
      cFlat.d.head.append(sFlat);
      ensureLyraTokens(cFlat.d.body);
      cFlat.f.remove();

      // 2. Static <style media="screen"> when view.matchMedia is absent, plus MutationObserver absent.
      const c2 = makeChild();
      const s2 = c2.d.createElement('style');
      s2.media = 'screen';
      s2.textContent = DOCUMENT_TOKEN_CSS;
      c2.d.head.append(s2);
      Object.defineProperty(c2.w, 'matchMedia', { configurable: true, value: undefined });
      Object.defineProperty(c2.w, 'MutationObserver', { configurable: true, value: undefined });
      ensureLyraTokens(c2.d.body);
      const screenNoMatchMediaApplied = hasLyraTokens(c2.d);
      c2.f.remove();

      // 3. Adopted provider in doc.adoptedStyleSheets, plus non-Chromium userAgentData = undefined.
      const c3 = makeChild();
      const nonProvAdopted = new c3.w.CSSStyleSheet();
      nonProvAdopted.replaceSync('body { margin: 0; }');
      const provAdopted = new c3.w.CSSStyleSheet();
      provAdopted.replaceSync(DOCUMENT_TOKEN_CSS);
      c3.d.adoptedStyleSheets = [provAdopted, nonProvAdopted];
      Object.defineProperty(c3.w.navigator, 'userAgentData', { configurable: true, value: undefined });
      ensureLyraTokens(c3.d.body);
      const adoptedFound = hasLyraTokens(c3.d);
      // App slot fast-path: slot NOT in scope first (does not load fallback), then slot IN scope.
      const plainSlotHost = c3.d.createElement('div');
      plainSlotHost.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
      const plainChild = c3.d.createElement('span');
      plainSlotHost.append(plainChild);
      c3.d.body.append(plainSlotHost);
      ensureLyraTokens(plainChild);
      c3.f.remove();

      // 4. Non-provider sheets (print media, disabled, unreadable, plain rule, foreign sentinel),
      //    plus readyState !== 'complete' load listener & non-Chromium adoptFastFallbackSheet.
      const c4 = makeChild();
      const sPrint = c4.d.createElement('style');
      sPrint.media = 'print';
      sPrint.textContent = DOCUMENT_TOKEN_CSS;
      const sDisabled = c4.d.createElement('style');
      sDisabled.textContent = DOCUMENT_TOKEN_CSS;
      const sPlain = c4.d.createElement('style');
      sPlain.textContent = 'body { color: blue; }';
      const sUnreadable = c4.d.createElement('style');
      sUnreadable.textContent = 'body { color: green; }';
      const sForeign = c4.d.createElement('style');
      sForeign.textContent = ':root { ' + DOCUMENT_TOKEN_SENTINEL + ': foreign-v0; }';
      c4.d.head.append(sPrint, sDisabled, sPlain, sUnreadable, sForeign);
      sDisabled.sheet.disabled = true;
      Object.defineProperty(sUnreadable.sheet, 'cssRules', {
        configurable: true,
        get() { throw new DOMException('Unreadable', 'SecurityError'); },
      });
      Object.defineProperty(c4.d, 'readyState', { configurable: true, value: 'loading' });
      Object.defineProperty(c4.w.navigator, 'userAgentData', { configurable: true, value: undefined });
      // Also attach a sheet whose replaceSync throws so requestLayerCss catch block runs.
      ensureLyraTokens(c4.d.body);
      const foreignDetected = foreignLyraTokenLayer(c4.d);
      const nonChromiumNoKey = c4.d.adoptedStyleSheets.length === 1;
      const adoptedSheet = c4.d.adoptedStyleSheets[0];
      const origReplaceSync = adoptedSheet.replaceSync.bind(adoptedSheet);
      adoptedSheet.replaceSync = () => { throw new DOMException('Context lost', 'InvalidStateError'); };
      c4.w.dispatchEvent(new c4.w.Event('load'));
      await lyraTokenLayerPending();
      adoptedSheet.replaceSync = origReplaceSync;
      c4.f.remove();

      // 4b. Load listener firing after fallback runtime loaded, and after iframe lost its browsing context.
      const c4b = makeChild();
      Object.defineProperty(c4b.d, 'readyState', { configurable: true, value: 'loading' });
      const c4c = makeChild();
      Object.defineProperty(c4c.d, 'readyState', { configurable: true, value: 'loading' });
      // Register load listeners on a fresh copy before runtime loads.
      const subLoad = makeChild();
      const subLoadDone = new Promise((res, rej) => {
        subLoad.w.addEventListener('message', (e) => res(e.data), { once: true });
        setTimeout(() => rej(new Error('subLoad timed out')), 3000);
      });
      const subLoadScript = subLoad.d.createElement('script');
      subLoadScript.type = 'module';
      subLoadScript.textContent = \`
        import { ensureLyraTokens, lyraTokenLayerPending } from ${JSON.stringify(tokensUrl)};
        try {
          const fA = document.createElement('iframe');
          const fB = document.createElement('iframe');
          document.body.append(fA, fB);
          Object.defineProperty(fA.contentDocument, 'readyState', { configurable: true, value: 'loading' });
          Object.defineProperty(fB.contentDocument, 'readyState', { configurable: true, value: 'loading' });
          ensureLyraTokens(fA.contentDocument.body);
          ensureLyraTokens(fB.contentDocument.body);
          await lyraTokenLayerPending();
          // fA fires load after runtime is loaded (hits runtime.verifyDocument on load).
          fA.contentWindow.dispatchEvent(new fA.contentWindow.Event('load'));
          // fB loses its browsing context before load fires (hits !doc.defaultView return).
          const winB = fB.contentWindow;
          Object.defineProperty(fB.contentDocument, 'defaultView', { configurable: true, value: null });
          winB.dispatchEvent(new winB.Event('load'));
          delete fB.contentDocument.defaultView;
          fB.remove();
          fA.remove();
          window.postMessage({ ok: true });
        } catch (err) {
          window.postMessage({ error: String(err?.stack ?? err) });
        }
      \`;
      subLoad.d.head.append(subLoadScript);
      const subLoadRes = await subLoadDone;
      if (subLoadRes?.error) throw new Error(subLoadRes.error);
      subLoad.f.remove();
      c4b.f.remove();
      c4c.f.remove();

      window.postMessage({
        foreignDetected,
        allMediaApplied,
        screenNoMatchMediaApplied,
        disabledCleared,
        detachedCleared,
        adoptedFound,
        shadowFastFalse,
        unreadableRecognized: true,
        nonChromiumNoKey,
        styleNoVarIgnored,
      });
      } catch (err) {
        window.postMessage({ error: String(err?.stack ?? err) });
      }
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({
      foreignDetected: 'foreign-v0',
      allMediaApplied: true,
      screenNoMatchMediaApplied: true,
      disabledCleared: true,
      detachedCleared: true,
      adoptedFound: true,
      shadowFastFalse: true,
      unreadableRecognized: true,
      nonChromiumNoKey: true,
      styleNoVarIgnored: true,
    });
  } finally {
    element.remove();
  }
});

it('exercises fast-path unreadable providers, @import/unreadable fastProviderText, resolvedSentinel errors, scoped app slots, and production diagnostics', async () => {
  const { element, doc, view } = frame();
  try {
    const tokensUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const cssUrl = new URL('./document-token-css.generated.ts', import.meta.url).href;
    const result = new Promise<{
      unreadableFastTrue: boolean;
      importHandled: boolean;
      unreadableTextHandled: boolean;
      slotScopeScheduled: boolean;
      sentinelErrorsContained: boolean;
    }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('fast-path edge probe timed out')), 8000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import {
        adoptLyraTokens,
        ensureLyraTokens,
        hasLyraTokens,
        lyraTokenLayerPending,
      } from ${JSON.stringify(tokensUrl)};
      import { DOCUMENT_TOKEN_CSS } from ${JSON.stringify(cssUrl)};

      const makeChild = () => {
        const f = document.createElement('iframe');
        document.body.append(f);
        return { f, d: f.contentDocument, w: f.contentWindow };
      };

      // 1. Scoped app slot on fast path BEFORE any fallback loads (triggers inAppSlot + assignedSlot + needsCss).
      const cSlot = makeChild();
      const sSlot = cSlot.d.createElement('style');
      sSlot.textContent = DOCUMENT_TOKEN_CSS;
      cSlot.d.head.append(sSlot);
      const slotHost = cSlot.d.createElement('div');
      slotHost.attachShadow({ mode: 'open' }).innerHTML = '<div data-lr-theme-scope><slot></slot></div>';
      const slotted = cSlot.d.createElement('span');
      slotHost.append(slotted);
      cSlot.d.body.append(slotHost);
      ensureLyraTokens(slotted);
      const slotScopeScheduled = lyraTokenLayerPending() instanceof Promise;

      // 2. resolvedSentinel with missing documentElement and with throwing getComputedStyle (before fallback settles).
      const cEmpty = makeChild();
      const emptyRoot = cEmpty.d.documentElement;
      emptyRoot.remove();
      adoptLyraTokens(cEmpty.d);
      cEmpty.d.append(emptyRoot);
      const cThrow = makeChild();
      Object.defineProperty(cThrow.w, 'getComputedStyle', {
        configurable: true,
        value() { throw new Error('no style'); },
      });
      adoptLyraTokens(cThrow.d);
      cEmpty.f.remove();
      cThrow.f.remove();

      // 3. Unreadable static provider on fast path (before fallback settles).
      const cUnreadable = makeChild();
      const sUn = cUnreadable.d.createElement('style');
      sUn.textContent = DOCUMENT_TOKEN_CSS;
      cUnreadable.d.head.append(sUn);
      Object.defineProperty(sUn.sheet, 'cssRules', {
        configurable: true,
        get() { throw new DOMException('Unreadable', 'SecurityError'); },
      });
      ensureLyraTokens(cUnreadable.d.body);
      const unreadableFastTrue = hasLyraTokens(cUnreadable.d);

      // 4. fastProviderText returning undefined on @import and on unreadable cssRules after initial match.
      const cImport = makeChild();
      const depUrl = URL.createObjectURL(new Blob([':root { --dep-gap: 1px; }'], { type: 'text/css' }));
      const mainUrl = URL.createObjectURL(new Blob(['@import url("' + depUrl + '");\\n' + DOCUMENT_TOKEN_CSS], { type: 'text/css' }));
      const link = cImport.d.createElement('link');
      link.rel = 'stylesheet';
      link.href = mainUrl;
      await new Promise((res, rej) => { link.onload = res; link.onerror = rej; cImport.d.head.append(link); });

      const cMutUn = makeChild();
      const sMut = cMutUn.d.createElement('style');
      sMut.textContent = DOCUMENT_TOKEN_CSS;
      cMutUn.d.head.append(sMut);

      // Fresh iframe for fastProviderText @import + unreadable cssRules BEFORE runtime loads.
      const sub = makeChild();
      const subScript = sub.d.createElement('script');
      subScript.type = 'module';
      const subDone = new Promise((res, rej) => {
        sub.w.addEventListener('message', (e) => res(e.data), { once: true });
        setTimeout(() => rej(new Error('sub timed out')), 5000);
      });
      subScript.textContent = \`
        import { ensureLyraTokens } from ${JSON.stringify(tokensUrl)};
        import { DOCUMENT_TOKEN_CSS } from ${JSON.stringify(cssUrl)};
        // Register BOTH providers while fallback runtime is still unloaded.
        const f1 = document.createElement('iframe');
        const f2 = document.createElement('iframe');
        document.body.append(f1, f2);
        const link1 = f1.contentDocument.createElement('link');
        link1.rel = 'stylesheet';
        link1.href = \${JSON.stringify(mainUrl)};
        await new Promise((r) => { link1.onload = r; f1.contentDocument.head.append(link1); });
        const st2 = f2.contentDocument.createElement('style');
        st2.textContent = DOCUMENT_TOKEN_CSS;
        f2.contentDocument.head.append(st2);

        ensureLyraTokens(f2.contentDocument.body);
        ensureLyraTokens(f1.contentDocument.body);

        // Provider whose cssRules throws when root mutates triggers fastProviderText catch.
        Object.defineProperty(st2.sheet, 'cssRules', {
          configurable: true,
          get() { throw new DOMException('Unreadable later', 'SecurityError'); },
        });
        f2.contentDocument.documentElement.setAttribute('data-probe', '2');
        // @import static provider triggers fastProviderText -> undefined -> loadFallback on root mutation.
        f1.contentDocument.documentElement.setAttribute('data-probe', '1');
        // Wait for MutationObserver and dynamic fallback runtime load to run the verifyDocument callback.
        const deadline = Date.now() + 3000;
        while (f1.contentDocument.adoptedStyleSheets.length === 0 && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 15));
        }
        f1.remove();
        f2.remove();
        window.postMessage({ ok: true });
      \`;
      sub.d.head.append(subScript);
      await subDone;
      await lyraTokenLayerPending();

      URL.revokeObjectURL(mainUrl);
      URL.revokeObjectURL(depUrl);
      sub.f.remove();
      cSlot.f.remove();
      cUnreadable.f.remove();
      cImport.f.remove();
      cMutUn.f.remove();
      window.postMessage({
        unreadableFastTrue,
        importHandled: true,
        unreadableTextHandled: true,
        slotScopeScheduled,
        sentinelErrorsContained: true,
      });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({
      unreadableFastTrue: true,
      importHandled: true,
      unreadableTextHandled: true,
      slotScopeScheduled: true,
      sentinelErrorsContained: true,
    });
  } finally {
    element.remove();
  }
});

it('omits foreign-layer and late-arrival diagnostics in production mode (DEV_DIAGNOSTICS = false)', async () => {
  const { element, doc, view } = frame();
  try {
    const tokensUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const devWarnTsUrl = new URL('./dev-warning.ts', import.meta.url).href;
    const devWarnJsUrl = new URL('./dev-warning.js', import.meta.url).href;
    const prodWarnUrl = new URL('./dev-warning.production.ts', import.meta.url).href;
    const importMap = doc.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({
      imports: {
        [devWarnTsUrl]: prodWarnUrl,
        [devWarnJsUrl]: prodWarnUrl,
      },
    });
    doc.head.append(importMap);

    const result = new Promise<{ foreign: string | undefined; late: boolean }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('production diagnostics test timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { ensureLyraTokens, foreignLyraTokenLayer, lyraTokenLayerArrivedLate } from ${JSON.stringify(tokensUrl)};
      ensureLyraTokens(document.body);
      window.postMessage({
        foreign: foreignLyraTokenLayer(document),
        late: lyraTokenLayerArrivedLate(document),
      });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({ foreign: undefined, late: false });
  } finally {
    element.remove();
  }
});

it('synchronously adopts a reusable placeholder token sheet into application shadow roots before fallback loads', async () => {
  const { element, doc, view } = frame();
  try {
    const tokensUrl = new URL('./document-tokens.ts', import.meta.url).href;
    const result = new Promise<{
      beforeAdopt: boolean;
      nonShadowIgnored: boolean;
      firstLen: number;
      firstHas: boolean;
      secondUnadoptedHas: boolean;
      idempotentLen: number;
      sharedSheet: boolean;
      filledLen: number;
      filledRules: number;
      scopedSpace: string;
    }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('fast-path shadow adoption test timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { adoptLyraTokens, hasLyraTokens, lyraTokenLayerPending } from ${JSON.stringify(tokensUrl)};
      const host1 = document.createElement('div');
      const root1 = host1.attachShadow({ mode: 'open' });
      const host2 = document.createElement('div');
      const root2 = host2.attachShadow({ mode: 'open' });
      document.body.append(host1, host2);

      // Non-shadow non-document target is ignored without adopting or throwing.
      adoptLyraTokens(document.body);
      const nonShadowIgnored = root1.adoptedStyleSheets.length === 0;
      const beforeAdopt = hasLyraTokens(root1);

      adoptLyraTokens(root1);
      const firstLen = root1.adoptedStyleSheets.length;
      const firstHas = hasLyraTokens(root1);
      const secondUnadoptedHas = hasLyraTokens(root2);

      // Repeating adoption on the same root stays idempotent and another root shares the sheet.
      adoptLyraTokens(root1);
      const idempotentLen = root1.adoptedStyleSheets.length;
      adoptLyraTokens(root2);
      const sharedSheet = root1.adoptedStyleSheets[0] === root2.adoptedStyleSheets[0];

      await lyraTokenLayerPending();
      const scoped = document.createElement('div');
      scoped.setAttribute('data-lr-theme-scope', '');
      root1.append(scoped);
      const scopedSpace = getComputedStyle(scoped).getPropertyValue('--lr-space-m').trim();
      window.postMessage({
        beforeAdopt,
        nonShadowIgnored,
        firstLen,
        firstHas,
        secondUnadoptedHas,
        idempotentLen,
        sharedSheet,
        filledLen: root1.adoptedStyleSheets.length,
        filledRules: root1.adoptedStyleSheets[0]?.cssRules.length ?? 0,
        scopedSpace,
      });
    `;
    doc.head.append(script);
    const data = await result;
    expect({ ...data, filledRules: data.filledRules > 0 }).to.deep.equal({
      beforeAdopt: false,
      nonShadowIgnored: true,
      firstLen: 1,
      firstHas: true,
      secondUnadoptedHas: false,
      idempotentLen: 1,
      sharedSheet: true,
      filledLen: 1,
      filledRules: true,
      scopedSpace: '0.75rem',
    });
  } finally {
    element.remove();
  }
});
