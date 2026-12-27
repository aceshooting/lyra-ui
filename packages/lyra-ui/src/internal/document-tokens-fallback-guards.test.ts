import { expect } from '@open-wc/testing';
import { createDocumentTokenRuntime, type TokenSharedStore } from './document-tokens-fallback.js';
import { tokenReaders } from './document-tokens.js';
import { DOCUMENT_TOKEN_CSS } from './document-token-css.generated.js';
import { DOCUMENT_TOKEN_LAYER_ID, DOCUMENT_TOKEN_SENTINEL } from './document-tokens.generated.js';

describe('document token fallback runtime edge guards', () => {
  const mkStore = (layerCss: string | undefined = DOCUMENT_TOKEN_CSS, onReq?: () => void): TokenSharedStore => {
    const s: TokenSharedStore = {
      documentStates: new WeakMap(), rootStates: new WeakMap(), verifiedSinceCheckpoint: new WeakSet(),
      unfilled: [], layerCss, layerCssLoad: undefined,
      requestLayerCss: () => { onReq?.(); return Promise.resolve(); },
      onceSinceCheckpoint: (k) => (s.verifiedSinceCheckpoint.has(k) ? false : (s.verifiedSinceCheckpoint.add(k), true)),
    };
    return s;
  };
  const mkDoc = (o: { cr?: boolean; mm?: boolean; fail?: boolean; ss?: unknown[]; cb?: (c: MutationCallback) => void } = {}) => {
    class S {
      disabled = false; media = { mediaText: '' }; ownerNode = null; parentStyleSheet = null; cssRules: unknown[] = [];
      replaceSync(t: string): void { if (o.fail) throw new Error('x'); this.cssRules = [{ cssText: t }]; }
    }
    class MO {
      constructor(c: MutationCallback) { o.cb?.(c); }
      observe(): void { /* noop */ }
      disconnect(): void { /* noop */ }
    }
    const view: Record<string, unknown> = {
      CSSStyleSheet: S, MutationObserver: MO,
      navigator: { userAgentData: { brands: [{ brand: o.cr === false ? 'Firefox' : 'Chromium' }] } },
      getComputedStyle: () => ({ getPropertyValue: () => '' }), addEventListener: () => { /* noop */ },
    };
    if (o.mm !== false) view['matchMedia'] = (q: string) => ({ matches: q.includes('screen') });
    return { nodeType: 9, readyState: 'complete', defaultView: view, documentElement: { getAttribute: () => null }, styleSheets: o.ss ?? [], adoptedStyleSheets: [] as unknown[] } as unknown as Document;
  };
  const hostIn = (d: Document) => ({ ownerDocument: d, getRootNode: () => d, parentElement: null }) as unknown as Element;

  it('handles throwing replaceSync, null roots, viewless ensureAlongTrees, non-Chromium UA, and pending re-requests', () => {
    const store = mkStore();
    const rt = createDocumentTokenRuntime(store, tokenReaders);
    expect(() => rt.adoptLyraTokens(null as unknown as Document)).not.to.throw();
    expect(() => rt.ensureAlongTrees(document.createElement('div'), { nodeType: 9, defaultView: null } as unknown as Document, { unreadableProvider: false, arrivedLate: false })).not.to.throw();
    const badDoc = mkDoc({ cr: false, fail: true });
    expect(() => rt.adoptLyraTokens(badDoc)).not.to.throw();
    expect(store.documentStates.get(badDoc)?.rootKey).to.equal(null);

    let reqs = 0;
    const pStore = mkStore(DOCUMENT_TOKEN_CSS, () => { reqs += 1; });
    pStore.layerCss = undefined;
    const pRt = createDocumentTokenRuntime(pStore, tokenReaders);
    const pHost = hostIn(mkDoc({ cr: false }));
    pRt.ensureLyraTokens(pHost);
    pRt.ensureLyraTokens(pHost);
    expect(reqs).to.be.at.least(2);
  });

  it('evaluates static-sheet ownership, media fallback without matchMedia, carrier cache, and deep/unreadable imports', () => {
    const sent = { type: 1, selectorText: ':root', style: { getPropertyValue: (n: string) => (n === DOCUMENT_TOKEN_SENTINEL ? DOCUMENT_TOKEN_LAYER_ID : '') }, cssText: ':root{--lr-x:var(--lr-theme-x,1)}' };
    const badImp = { get cssRules(): never { throw new Error('xo'); } };
    const imp = { cssRules: [{ styleSheet: { cssRules: [{ styleSheet: { cssRules: [{ styleSheet: { cssRules: [{ cssText: ':root{--lr-y:var(--lr-theme-y,1)}' }] } }] } }] } }, { styleSheet: badImp }] };
    const oDoc = { defaultView: { matchMedia: undefined } };
    const miss = { disabled: false, ownerNode: { isConnected: true, ownerDocument: oDoc }, media: { mediaText: 'screen' }, cssRules: [{ type: 1, selectorText: ':root', style: { getPropertyValue: () => '' }, cssText: '' }] };
    const prov = { disabled: false, ownerNode: { isConnected: true, ownerDocument: oDoc }, media: { mediaText: 'screen' }, cssRules: [{ styleSheet: imp }, sent] };
    const store = mkStore();
    const rt = createDocumentTokenRuntime(store, tokenReaders);
    const d1 = mkDoc({ mm: false, ss: [
      { disabled: false, ownerNode: null, media: { mediaText: '' }, cssRules: [] },
      { disabled: false, ownerNode: { isConnected: false }, media: { mediaText: '' }, cssRules: [] },
      { disabled: false, ownerNode: { isConnected: true, sheet: {} }, media: { mediaText: '' }, cssRules: [] },
      { disabled: false, ownerNode: { isConnected: true, ownerDocument: oDoc }, media: { mediaText: 'print' }, cssRules: [sent] },
      miss,
    ] });
    rt.ensureLyraTokens(hostIn(d1));
    rt.ensureLyraTokens(hostIn(mkDoc({ mm: false, ss: [miss] })));
    const s1 = store.documentStates.get(d1)!;
    rt.verifyDocument(d1, s1, 'load');
    rt.verifyDocument(d1, s1, 'load');
    expect(s1.provider).to.equal(undefined);

    let cb: MutationCallback | undefined;
    const d2 = mkDoc({ cr: true, mm: false, ss: [prov], cb: (fn) => { cb = fn; } });
    const h2 = hostIn(d2);
    rt.ensureLyraTokens(h2);
    const d3 = mkDoc({ cr: false, mm: false, ss: [prov] });
    rt.ensureLyraTokens(hostIn(d3));
    expect(store.documentStates.get(d3)?.provider).to.equal(prov);
    const s2 = store.documentStates.get(d2)!;
    rt.ensureAlongTrees(h2, d2, s2);
    s2.rootKeyLive = true;
    cb?.([{ attributeName: 'data-lr-mode' } as unknown as MutationRecord], {} as MutationObserver);
    rt.verifyDocument(d2, s2, 'load');
    expect(d2.adoptedStyleSheets.length).to.equal(1);
  });
});
