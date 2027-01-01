import { expect, fixture, html } from '@open-wc/testing';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { toRgba } from '../../test/color-contrast.js';
import { inNewPage } from '../../test/new-page.js';

// A page without theme.css or tokens-root.css. This file must not import a Lyra module statically:
// the first registration, in `before`, is what starts loading the layer text.
// Mode-attribute fixtures without theme.css exercise the missing-resolver diagnostic on purpose.
expectDevWarning('lyra-style:resolver');

const LAYER_TEXT = /\/document-token-css\.generated\.[jt]s$/;
const read = (element: Element, name: string) => getComputedStyle(element).getPropertyValue(name).trim();
const surfaceOf = (element: Element) => toRgba(read(element, '--lr-color-surface'));
const layerFetches = () => performance.getEntriesByType('resource').filter((entry) => LAYER_TEXT.test(new URL(entry.name).pathname)).length;

type Updating = HTMLElement & { hasUpdated: boolean; updateComplete: Promise<boolean> };

let tokens: typeof import('./document-tokens.js');
let SENTINEL: string;
let pendingAtRegistration: Promise<void> | undefined;
/** No probe had updated a few microtasks after connecting, while the text was still on its way. */
let heldWhileLoading = false;
/** The resolved spacing token each probe saw in its first update. */
const firstPaintSpacing: string[] = [];

function ownLayerSheets(root: Document | ShadowRoot): CSSStyleSheet[] {
  return root.adoptedStyleSheets.filter((sheet) => Array.from(sheet.cssRules).some((rule) => rule.cssText.includes(SENTINEL)));
}

describe('document token layer: fallback without a stylesheet', () => {
  let probes: Updating[] = [];

  before(async () => {
    tokens = await import('./document-tokens.js');
    ({ DOCUMENT_TOKEN_SENTINEL: SENTINEL } = await import('./document-tokens.generated.js'));
    const { LyraElement } = await import('./lyra-element.js');
    const { tag } = await import('./prefix.js');
    class PaintProbe extends LyraElement {
      protected override firstUpdated(): void {
        firstPaintSpacing.push(read(document.documentElement, '--lr-space-m'));
      }
    }
    customElements.define(tag('fallback-paint-probe'), PaintProbe);
    // Registration primes the document: the text is requested now, and is still on its way.
    pendingAtRegistration = tokens.lyraTokenLayerPending();
    const name = tag('fallback-paint-probe');
    probes = [1, 2, 3].map(() => document.createElement(name) as Updating);
    document.body.append(...probes);
    let settled = false;
    void pendingAtRegistration?.then(() => { settled = true; });
    // Lit would have run each first update by now; the text needs a network round trip.
    for (let turn = 0; turn < 3; turn++) await Promise.resolve();
    heldWhileLoading = !settled && probes.every((probe) => !probe.hasUpdated);
  });

  after(() => {
    for (const probe of probes) probe.remove();
  });

  it('adopts one empty copy at registration and holds every first update until the text arrives', async () => {
    expect(pendingAtRegistration, 'registration requested the layer text').to.be.instanceOf(Promise);
    expect(heldWhileLoading).to.equal(true);
    expect(document.adoptedStyleSheets.length).to.be.at.least(1);
    await pendingAtRegistration;
    await Promise.all(probes.map((probe) => probe.updateComplete));
    expect(firstPaintSpacing).to.deep.equal(['0.75rem', '0.75rem', '0.75rem']);
    expect(ownLayerSheets(document).length).to.equal(1);
    expect(tokens.hasLyraTokens(document)).to.equal(true);
  });

  it('loads the text once for many components and fills later copies synchronously', async () => {
    await import('../components/lr-switch.js');
    await import('../components/lr-card.js');
    await fixture(html`<div><lr-switch>A</lr-switch><lr-switch>B</lr-switch><lr-card>C</lr-card></div>`);
    expect(tokens.lyraTokenLayerPending()).to.equal(undefined);
    expect(ownLayerSheets(document).length).to.equal(1);
    expect(layerFetches()).to.equal(1);
    // A document an element moves into (an iframe) gets its own copy, filled synchronously.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const inner = document.createElement('lr-switch');
      frame.contentDocument!.body.append(inner);
      expect(tokens.lyraTokenLayerPending()).to.equal(undefined);
      expect(ownLayerSheets(frame.contentDocument!).length).to.equal(1);
      expect(read(frame.contentDocument!.documentElement, '--lr-space-m')).to.equal('0.75rem');
    } finally {
      frame.remove();
    }
    expect(layerFetches()).to.equal(1);
  });

  it('switches mode through the adopted copy', async () => {
    const wrapper = await fixture(html`<div><lr-switch>Dark</lr-switch></div>`);
    const element = wrapper.querySelector('lr-switch')!;
    expect(surfaceOf(element)).to.deep.equal([255, 255, 255, 255]);
    wrapper.setAttribute('data-lr-mode', 'dark');
    expect(surfaceOf(element)).to.deep.equal([10, 10, 10, 255]);
  });

  it('withdraws its copy when a stylesheet provides the layer later', async () => {
    const { DOCUMENT_TOKEN_CSS } = await import('./document-token-css.generated.js');
    const style = document.createElement('style');
    style.textContent = DOCUMENT_TOKEN_CSS;
    document.head.append(style);
    try {
      tokens.adoptLyraTokens(document);
      expect(ownLayerSheets(document).length).to.equal(0);
      expect(tokens.hasLyraTokens(document)).to.equal(true);
    } finally {
      style.remove();
      tokens.adoptLyraTokens(document);
    }
    expect(ownLayerSheets(document).length).to.equal(1);
  });

  it('holds the first paint for a scope in an application root around the element\'s own', async () => {
    const tokens = new URL('../styles/tokens-root.css', import.meta.url).href;
    const adoptedAtFirstUpdate = await inNewPage<boolean>(`
      const { LyraElement } = await load('internal/lyra-element.ts');
      const outer = document.createElement('div');
      outer.attachShadow({ mode: 'open' }).innerHTML = '<section data-lr-theme="dark"><div></div></section>';
      const inner = outer.shadowRoot.querySelector('div').attachShadow({ mode: 'open' });
      document.body.append(outer);
      let adopted;
      class First extends LyraElement {
        firstUpdated() { adopted = outer.shadowRoot.adoptedStyleSheets.some((sheet) => sheet.cssRules.length > 0); }
      }
      customElements.define('first-paint-probe', First);
      const probe = document.createElement('first-paint-probe');
      inner.append(probe);
      await settle(probe);
      return adopted;
    `, { head: `<style>@import url("${tokens}");</style>` });
    expect(adoptedAtFirstUpdate).to.equal(true);
  });

  it('does not hold static-backed roots while an unrelated application shadow root waits for the fallback layer', async () => {
    const { DOCUMENT_TOKEN_CSS } = await import('./document-token-css.generated.js');
    const result = await inNewPage<{
      shadowPending: boolean;
      docPending: boolean;
      unscopedPending: boolean;
      staticShadowPending: boolean;
      docUpdatedWhileHeld: boolean;
      unscopedUpdatedWhileHeld: boolean;
      staticShadowUpdatedWhileHeld: boolean;
      shadowHeldWhileInFlight: boolean;
      shadowUpdatedAfterRelease: boolean;
      shadowFirstPaintDark: boolean;
      docTargetPending: boolean;
      unbackedRootTargetPending: boolean;
      staticRootTargetPending: boolean;
      slottedPending: boolean;
      slottedHeldWhileInFlight: boolean;
      slottedUpdatedAfterRelease: boolean;
    }>(`
      const { LyraElement } = await load('internal/lyra-element.ts');
      const { lyraTokenLayerPending } = await load('internal/document-tokens.ts');
      const css = ${JSON.stringify(DOCUMENT_TOKEN_CSS)};
      const firstSurface = new WeakMap();
      class ScopeProbe extends LyraElement {
        firstUpdated() {
          firstSurface.set(this, getComputedStyle(this).getPropertyValue('--lr-color-surface').trim());
        }
      }
      customElements.define('lr-scope-probe', ScopeProbe);

      const unbackedHost = document.createElement('div');
      const unbackedRoot = unbackedHost.attachShadow({ mode: 'open' });
      unbackedRoot.innerHTML = '<section data-lr-look="dark"></section>';
      document.body.append(unbackedHost);
      const shadowProbe = document.createElement('lr-scope-probe');
      unbackedRoot.querySelector('section').append(shadowProbe);
      const shadowPending = lyraTokenLayerPending(shadowProbe) instanceof Promise;

      const docProbe = document.createElement('lr-scope-probe');
      document.body.append(docProbe);
      const docPending = lyraTokenLayerPending(docProbe) !== undefined;

      const unscopedHost = document.createElement('div');
      const unscopedRoot = unscopedHost.attachShadow({ mode: 'open' });
      document.body.append(unscopedHost);
      const unscopedProbe = document.createElement('lr-scope-probe');
      unscopedRoot.append(unscopedProbe);
      const unscopedPending = lyraTokenLayerPending(unscopedProbe) !== undefined;

      const staticHost = document.createElement('div');
      const staticRoot = staticHost.attachShadow({ mode: 'open' });
      const staticStyle = document.createElement('style');
      staticStyle.textContent = css;
      staticRoot.append(staticStyle);
      const staticSection = document.createElement('section');
      staticSection.setAttribute('data-lr-look', 'dark');
      staticRoot.append(staticSection);
      document.body.append(staticHost);
      const staticShadowProbe = document.createElement('lr-scope-probe');
      staticSection.append(staticShadowProbe);
      const staticShadowPending = lyraTokenLayerPending(staticShadowProbe) !== undefined;

      await Promise.all([docProbe.updateComplete, unscopedProbe.updateComplete, staticShadowProbe.updateComplete]);
      const docUpdatedWhileHeld = docProbe.hasUpdated;
      const unscopedUpdatedWhileHeld = unscopedProbe.hasUpdated;
      const staticShadowUpdatedWhileHeld = staticShadowProbe.hasUpdated;
      const shadowHeldWhileInFlight = !shadowProbe.hasUpdated;

      // Also verify Document/ShadowRoot targets and slotted elements into an unbacked app scope.
      const docTargetPending = lyraTokenLayerPending(document) !== undefined;
      const unbackedRootTargetPending = lyraTokenLayerPending(unbackedRoot) instanceof Promise;
      const staticRootTargetPending = lyraTokenLayerPending(staticRoot) !== undefined;
      const slottedHost = document.createElement('div');
      const slottedRoot = slottedHost.attachShadow({ mode: 'open' });
      slottedRoot.innerHTML = '<div data-lr-look="dark"><slot></slot></div>';
      const slottedProbe = document.createElement('lr-scope-probe');
      slottedHost.append(slottedProbe);
      document.body.append(slottedHost);
      const slottedPending = lyraTokenLayerPending(slottedProbe) instanceof Promise;
      for (let turn = 0; turn < 3; turn += 1) await Promise.resolve();
      const slottedHeldWhileInFlight = !slottedProbe.hasUpdated;

      releaseChunk();
      await Promise.all([settle(shadowProbe), settle(slottedProbe)]);
      return {
        shadowPending,
        docPending,
        unscopedPending,
        staticShadowPending,
        docUpdatedWhileHeld,
        unscopedUpdatedWhileHeld,
        staticShadowUpdatedWhileHeld,
        shadowHeldWhileInFlight,
        shadowUpdatedAfterRelease: shadowProbe.hasUpdated,
        shadowFirstPaintDark: firstSurface.get(shadowProbe) !== '',
        docTargetPending,
        unbackedRootTargetPending,
        staticRootTargetPending,
        slottedPending,
        slottedHeldWhileInFlight,
        slottedUpdatedAfterRelease: slottedProbe.hasUpdated,
      };
    `, {
      head: `<style>${DOCUMENT_TOKEN_CSS}</style>`,
      held: { path: 'internal/document-token-css.generated', fails: false },
    });
    expect(result).to.deep.equal({
      shadowPending: true,
      docPending: false,
      unscopedPending: false,
      staticShadowPending: false,
      docUpdatedWhileHeld: true,
      unscopedUpdatedWhileHeld: true,
      staticShadowUpdatedWhileHeld: true,
      shadowHeldWhileInFlight: true,
      shadowUpdatedAfterRelease: true,
      shadowFirstPaintDark: true,
      docTargetPending: false,
      unbackedRootTargetPending: true,
      staticRootTargetPending: false,
      slottedPending: true,
      slottedHeldWhileInFlight: true,
      slottedUpdatedAfterRelease: true,
    });
  });

  it('scopes pending token loads independently across primary and iframe documents in both directions', async () => {
    const { DOCUMENT_TOKEN_CSS } = await import('./document-token-css.generated.js');
    // Direction 1: primary document has no static tokens (held); iframe document has static tokens.
    const primaryUnbacked = await inNewPage<{
      doc1Pending: boolean;
      doc2Pending: boolean;
      doc2UpdatedWhileHeld: boolean;
      doc1HeldWhileInFlight: boolean;
      doc1FirstPaintSpace: string;
    }>(`
      const { LyraElement } = await load('internal/lyra-element.ts');
      const { lyraTokenLayerPending } = await load('internal/document-tokens.ts');
      const css = ${JSON.stringify(DOCUMENT_TOKEN_CSS)};
      let doc1Space = '';
      class DocProbe extends LyraElement {
        firstUpdated() {
          if (this.ownerDocument === document) {
            doc1Space = getComputedStyle(document.documentElement).getPropertyValue('--lr-space-m').trim();
          }
        }
      }
      customElements.define('lr-doc-probe-a', DocProbe);
      const doc1Probe = document.createElement('lr-doc-probe-a');
      document.body.append(doc1Probe);
      const doc1Pending = lyraTokenLayerPending(doc1Probe) instanceof Promise;

      const iframe = document.createElement('iframe');
      document.body.append(iframe);
      const doc2 = iframe.contentDocument;
      const style = doc2.createElement('style');
      style.textContent = css;
      doc2.head.append(style);
      const doc2Probe = document.createElement('lr-doc-probe-a');
      doc2.body.append(doc2Probe);
      const doc2Pending = lyraTokenLayerPending(doc2Probe) !== undefined;

      await doc2Probe.updateComplete;
      const doc2UpdatedWhileHeld = doc2Probe.hasUpdated;
      const doc1HeldWhileInFlight = !doc1Probe.hasUpdated;
      releaseChunk();
      await settle(doc1Probe);
      return { doc1Pending, doc2Pending, doc2UpdatedWhileHeld, doc1HeldWhileInFlight, doc1FirstPaintSpace: doc1Space };
    `, { held: { path: 'internal/document-token-css.generated', fails: false } });
    expect(primaryUnbacked).to.deep.equal({
      doc1Pending: true,
      doc2Pending: false,
      doc2UpdatedWhileHeld: true,
      doc1HeldWhileInFlight: true,
      doc1FirstPaintSpace: '0.75rem',
    });

    // Direction 2: primary document has static tokens; iframe document has no static tokens (held).
    const iframeUnbacked = await inNewPage<{
      doc2Pending: boolean;
      doc1Pending: boolean;
      doc1UpdatedWhileHeld: boolean;
      doc2HeldWhileInFlight: boolean;
      doc2FirstPaintSpace: string;
    }>(`
      const { LyraElement } = await load('internal/lyra-element.ts');
      const { lyraTokenLayerPending } = await load('internal/document-tokens.ts');
      let doc2Space = '';
      class DocProbe extends LyraElement {
        firstUpdated() {
          if (this.ownerDocument !== document) {
            doc2Space = this.ownerDocument.defaultView.getComputedStyle(this.ownerDocument.documentElement).getPropertyValue('--lr-space-m').trim();
          }
        }
      }
      customElements.define('lr-doc-probe-b', DocProbe);

      const iframe = document.createElement('iframe');
      document.body.append(iframe);
      const doc2 = iframe.contentDocument;
      const doc2Probe = document.createElement('lr-doc-probe-b');
      doc2.body.append(doc2Probe);
      const doc2Pending = lyraTokenLayerPending(doc2Probe) instanceof Promise;

      const doc1Probe = document.createElement('lr-doc-probe-b');
      document.body.append(doc1Probe);
      const doc1Pending = lyraTokenLayerPending(doc1Probe) !== undefined;

      await doc1Probe.updateComplete;
      const doc1UpdatedWhileHeld = doc1Probe.hasUpdated;
      for (let turn = 0; turn < 3; turn += 1) await Promise.resolve();
      const doc2HeldWhileInFlight = !doc2Probe.hasUpdated;
      releaseChunk();
      await settle(doc2Probe);
      return { doc2Pending, doc1Pending, doc1UpdatedWhileHeld, doc2HeldWhileInFlight, doc2FirstPaintSpace: doc2Space };
    `, {
      head: `<style>${DOCUMENT_TOKEN_CSS}</style>`,
      held: { path: 'internal/document-token-css.generated', fails: false },
    });
    expect(iframeUnbacked).to.deep.equal({
      doc2Pending: true,
      doc1Pending: false,
      doc1UpdatedWhileHeld: true,
      doc2HeldWhileInFlight: true,
      doc2FirstPaintSpace: '0.75rem',
    });
  });

  it('holds nested shadow roots below an unbacked scope while letting a static-backed outer shadow root update', async () => {
    const { DOCUMENT_TOKEN_CSS } = await import('./document-token-css.generated.js');
    const result = await inNewPage<{
      nestedUnderUnbackedPending: boolean;
      innerUnbackedPending: boolean;
      outerStaticPending: boolean;
      outerStaticUpdatedWhileHeld: boolean;
      nestedUnderUnbackedHeld: boolean;
      innerUnbackedHeld: boolean;
      bothAdoptedAtFirstPaint: boolean;
    }>(`
      const { LyraElement } = await load('internal/lyra-element.ts');
      const { lyraTokenLayerPending } = await load('internal/document-tokens.ts');
      const css = ${JSON.stringify(DOCUMENT_TOKEN_CSS)};
      const adoptedAtPaint = new WeakMap();
      class NestedProbe extends LyraElement {
        firstUpdated() {
          const root = this.getRootNode();
          const outer = root instanceof ShadowRoot && root.host.getRootNode() instanceof ShadowRoot ? root.host.getRootNode() : root;
          adoptedAtPaint.set(this, outer instanceof ShadowRoot && outer.adoptedStyleSheets.some((sheet) => sheet.cssRules.length > 0));
        }
      }
      customElements.define('lr-nested-probe', NestedProbe);

      // 1. Nested shadow root inside an unbacked scoped outer shadow root.
      const unbackedOuter = document.createElement('div');
      const unbackedOuterRoot = unbackedOuter.attachShadow({ mode: 'open' });
      unbackedOuterRoot.innerHTML = '<section data-lr-look="dark"><div></div></section>';
      const nestedInnerRoot = unbackedOuterRoot.querySelector('div').attachShadow({ mode: 'open' });
      document.body.append(unbackedOuter);
      const nestedProbe = document.createElement('lr-nested-probe');
      nestedInnerRoot.append(nestedProbe);
      const nestedUnderUnbackedPending = lyraTokenLayerPending(nestedProbe) instanceof Promise;

      // 2. Static-backed outer shadow root containing both an outer probe and an unbacked scoped inner shadow root.
      const staticOuter = document.createElement('div');
      const staticOuterRoot = staticOuter.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = css;
      staticOuterRoot.append(style);
      const outerScope = document.createElement('section');
      outerScope.setAttribute('data-lr-look', 'dark');
      const innerHost = document.createElement('div');
      const innerRoot = innerHost.attachShadow({ mode: 'open' });
      innerRoot.innerHTML = '<div data-lr-look="light"></div>';
      outerScope.append(innerHost);
      staticOuterRoot.append(outerScope);
      document.body.append(staticOuter);

      const innerUnbackedProbe = document.createElement('lr-nested-probe');
      innerRoot.querySelector('div').append(innerUnbackedProbe);
      const innerUnbackedPending = lyraTokenLayerPending(innerUnbackedProbe) instanceof Promise;

      const outerStaticProbe = document.createElement('lr-nested-probe');
      outerScope.append(outerStaticProbe);
      const outerStaticPending = lyraTokenLayerPending(outerStaticProbe) !== undefined;

      await outerStaticProbe.updateComplete;
      const outerStaticUpdatedWhileHeld = outerStaticProbe.hasUpdated;
      const nestedUnderUnbackedHeld = !nestedProbe.hasUpdated;
      const innerUnbackedHeld = !innerUnbackedProbe.hasUpdated;

      releaseChunk();
      await Promise.all([settle(nestedProbe), settle(innerUnbackedProbe)]);
      return {
        nestedUnderUnbackedPending,
        innerUnbackedPending,
        outerStaticPending,
        outerStaticUpdatedWhileHeld,
        nestedUnderUnbackedHeld,
        innerUnbackedHeld,
        bothAdoptedAtFirstPaint:
          adoptedAtPaint.get(nestedProbe) === true &&
          innerRoot.adoptedStyleSheets.some((sheet) => sheet.cssRules.length > 0),
      };
    `, {
      head: `<style>${DOCUMENT_TOKEN_CSS}</style>`,
      held: { path: 'internal/document-token-css.generated', fails: false },
    });
    expect(result).to.deep.equal({
      nestedUnderUnbackedPending: true,
      innerUnbackedPending: true,
      outerStaticPending: false,
      outerStaticUpdatedWhileHeld: true,
      nestedUnderUnbackedHeld: true,
      innerUnbackedHeld: true,
      bothAdoptedAtFirstPaint: true,
    });
  });

  it('upgrades a pre-assigned lr-select in a static-backed document immediately while an unrelated shadow root fetch is held', async () => {
    const { DOCUMENT_TOKEN_CSS } = await import('./document-token-css.generated.js');
    const result = await inNewPage<{
      selectPending: boolean;
      selectUpdatedWhileHeld: boolean;
      selectValueWhileHeld: unknown;
      shadowHeldWhileInFlight: boolean;
      shadowUpdatedAfterRelease: boolean;
    }>(`
      const { LyraElement } = await load('internal/lyra-element.ts');
      const { lyraTokenLayerPending } = await load('internal/document-tokens.ts');
      class ShadowProbe extends LyraElement {}
      customElements.define('lr-held-shadow-probe', ShadowProbe);

      const unbackedHost = document.createElement('div');
      const unbackedRoot = unbackedHost.attachShadow({ mode: 'open' });
      unbackedRoot.innerHTML = '<section data-lr-look="dark"></section>';
      document.body.append(unbackedHost);
      const shadowProbe = document.createElement('lr-held-shadow-probe');
      unbackedRoot.querySelector('section').append(shadowProbe);

      const select = document.createElement('lr-select');
      select.innerHTML = '<lr-option value="round">Round</lr-option><lr-option value="square">Square</lr-option>';
      select.value = 'square';
      document.body.append(select);

      await load('components/lr-select.ts');
      const selectPending = lyraTokenLayerPending(select) !== undefined;
      await select.updateComplete;
      const selectUpdatedWhileHeld = select.hasUpdated;
      const selectValueWhileHeld = select.value;
      const shadowHeldWhileInFlight = !shadowProbe.hasUpdated;

      releaseChunk();
      await settle(shadowProbe);
      return {
        selectPending,
        selectUpdatedWhileHeld,
        selectValueWhileHeld,
        shadowHeldWhileInFlight,
        shadowUpdatedAfterRelease: shadowProbe.hasUpdated,
      };
    `, {
      head: `<style>${DOCUMENT_TOKEN_CSS}</style>`,
      held: { path: 'internal/document-token-css.generated', fails: false },
    });
    expect(result).to.deep.equal({
      selectPending: false,
      selectUpdatedWhileHeld: true,
      selectValueWhileHeld: 'square',
      shadowHeldWhileInFlight: true,
      shadowUpdatedAfterRelease: true,
    });
  });
});
