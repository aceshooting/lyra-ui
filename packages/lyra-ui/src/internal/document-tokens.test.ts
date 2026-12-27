import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { css } from 'lit';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';
import { hasLyraTokens, lyraTokenLayerPending } from './document-tokens.js';
import { createDocumentTokenRuntime, type TokenSharedStore } from './document-tokens-fallback.js';
import { DOCUMENT_TOKEN_CSS } from './document-token-css.generated.js';
import {
  DOCUMENT_TOKEN_LAYER_ID,
  DOCUMENT_TOKEN_SCOPE_ATTRIBUTES,
  DOCUMENT_TOKEN_SCOPE_SELECTOR,
  DOCUMENT_TOKEN_SENTINEL,
} from './document-tokens.generated.js';
import { isHostPreferenceSheet } from './host-preference-tokens.js';
import { hostTokens } from './host-tokens.styles.js';
import { chartTokens, graphTokens, terminalTokens } from './specialist-host-tokens.styles.js';
import { THEME_ATTRIBUTES } from './theme-observation.js';
import { adoptLyraTokens } from '../utilities/tokens.js';
import { findUnscopedThemeInputs } from '../utilities/theme-scopes.js';
import { applyLyraStyleScope } from '../theme/theme.js';
import { setColorScheme, setForcedColors, setReducedMotion } from '../../test/wtr-media.js';
import { captureDevWarnings, expectDevWarning } from '../../test/expected-dev-warnings.js';
import { toRgba } from '../../test/color-contrast.js';
import '../components/lr-card.js';
// Mode-attribute fixtures without theme.css exercise the missing-resolver diagnostic on purpose.
expectDevWarning('lyra-style:resolver');
// Registration below requested the layer text; these cases cover the loaded layer, filled
// synchronously (document-token-fallback.test.ts covers the wait).
before(() => lyraTokenLayerPending());

// A library-shaped probe: registered through customElements.define, so like a consumer subclass of
// the public LyraElement it is NOT a registered library component, and its shadow root is an
// application root. `lr-card` (imported above) is the real library component.
class LayerProbe extends LyraElement {
  static override styles = [LyraElement.styles, chartTokens, graphTokens, terminalTokens, css`:host { display: block; }`];
  override render() {
    return html`<slot></slot>`;
  }
}
customElements.define(tag('layer-probe'), LayerProbe);

/** An application component (Lit/Stencil style) whose shadow root holds Lyra elements. */
class AppShell extends HTMLElement {
  set markup(value: string) {
    (this.shadowRoot ?? this.attachShadow({ mode: 'open' })).innerHTML = value;
  }
}
customElements.define('app-token-shell', AppShell);

/** An application component that renders its shadow content in a microtask after connecting, as Lit does. */
class LatePanel extends HTMLElement {
  connectedCallback() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    queueMicrotask(() => { root.innerHTML = '<aside class="lr-dark"><slot></slot></aside>'; });
  }
}
customElements.define('app-token-late-panel', LatePanel);

const read = (element: Element, name: string) => getComputedStyle(element).getPropertyValue(name).trim();
const surfaceOf = (element: Element) => toRgba(read(element, '--lr-color-surface'));
const LIGHT_SURFACE = [255, 255, 255, 255];
const DARK_SURFACE = [10, 10, 10, 255];

function layerSheet(root: Document | ShadowRoot = document): CSSStyleSheet | undefined {
  return root.adoptedStyleSheets.find((sheet) =>
    Array.from(sheet.cssRules).some((rule) => rule.cssText.includes(DOCUMENT_TOKEN_SENTINEL)));
}

async function probeIn(container: ParentNode, selector = tag('layer-probe')): Promise<LayerProbe> {
  const probe = container.querySelector(selector) as LayerProbe;
  await probe.updateComplete;
  return probe;
}

async function shell(markup: string): Promise<{ host: AppShell; root: ShadowRoot }> {
  const host = (await fixture(html`<app-token-shell></app-token-shell>`)) as AppShell;
  host.markup = markup;
  const root = host.shadowRoot!;
  await Promise.all(Array.from(root.querySelectorAll(tag('layer-probe')), (probe) => (probe as LayerProbe).updateComplete));
  return { host, root };
}

describe('document token layer: adoption', () => {
  it('adopts one constructed layer per document on the first connect, before the first update', async () => {
    const before = document.adoptedStyleSheets.length;
    const first = document.createElement(tag('layer-probe')) as LayerProbe;
    document.body.append(first);
    // Synchronously, inside connectedCallback: no update has run yet.
    expect(hasLyraTokens(document)).to.equal(true);
    expect(read(first, '--lr-space-m')).to.equal('0.75rem');
    const second = (await fixture(html`<lr-layer-probe></lr-layer-probe>`)) as LayerProbe;
    await Promise.all([first.updateComplete, second.updateComplete]);
    const sheets = document.adoptedStyleSheets.filter((sheet) => sheet === layerSheet());
    expect(sheets.length).to.equal(1);
    expect(document.adoptedStyleSheets.length - before).to.be.at.most(1);
    first.remove();
  });

  it('declares the layer once at :root and nothing shared on the component host', async () => {
    const probe = (await fixture(html`<lr-layer-probe></lr-layer-probe>`)) as LayerProbe;
    expect(read(document.documentElement, '--lr-color-brand')).to.not.equal('');
    expect(read(document.documentElement, DOCUMENT_TOKEN_SENTINEL)).to.equal(DOCUMENT_TOKEN_LAYER_ID);
    // The host carries only the host-local remainder; the shared names are inherited.
    // (Only the base block: the forced-colors arm deliberately restates system colors per host.)
    expect(hostTokens.cssText.split('@media')[0]).to.not.match(/:host\{[^}]*--lr-color-surface:/);
    expect(read(probe, '--lr-color-brand')).to.equal(read(document.documentElement, '--lr-color-brand'));
    const derivedScopeAttrs = Array.from(
      new Set(Array.from(DOCUMENT_TOKEN_SCOPE_SELECTOR.matchAll(/\[(data-[a-z-]+)\]/g), (match) => match[1]!)),
    );
    expect(DOCUMENT_TOKEN_SCOPE_ATTRIBUTES).to.deep.equal(derivedScopeAttrs);
  });

  it('re-adopts the layer after an application replaces adoptedStyleSheets wholesale', async () => {
    await fixture(html`<lr-layer-probe></lr-layer-probe>`);
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [];
    try {
      expect(hasLyraTokens(document)).to.equal(false);
      // The next connect anywhere in the document restores it.
      await fixture(html`<lr-card>Again</lr-card>`);
      expect(hasLyraTokens(document)).to.equal(true);
    } finally {
      document.adoptedStyleSheets = [...new Set([...previous, ...document.adoptedStyleSheets])];
    }
  });

  it('constructs a separate layer in the realm of a document an element moves into', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      frameDocument.body.append(frameDocument.adoptNode(probe));
      await probe.updateComplete;
      const sheet = layerSheet(frameDocument);
      expect(sheet !== undefined, 'the iframe document adopts its own copy').to.equal(true);
      expect(sheet === layerSheet(document)).to.equal(false);
      expect(sheet instanceof (frame.contentWindow as unknown as { CSSStyleSheet: typeof CSSStyleSheet }).CSSStyleSheet).to.equal(true);
      expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });

  it('skips a document without a browsing context until the element connects to a real one', async () => {
    const detached = document.implementation.createHTMLDocument('detached');
    const probe = detached.createElement(tag('layer-probe'));
    expect(() => detached.body.append(probe)).to.not.throw();
    expect(detached.adoptedStyleSheets.length).to.equal(0);
    document.body.append(document.adoptNode(probe));
    try {
      expect(hasLyraTokens(document)).to.equal(true);
    } finally {
      probe.remove();
    }
  });

  it('keeps the static copy when tokens-root.css is linked, and adopts no constructed one', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      const link = frameDocument.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('../styles/tokens-root.css', import.meta.url).href;
      const loaded = new Promise((resolve, reject) => {
        link.addEventListener('load', resolve, { once: true });
        link.addEventListener('error', reject, { once: true });
      });
      frameDocument.head.append(link);
      await loaded;
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      frameDocument.body.append(frameDocument.adoptNode(probe));
      await probe.updateComplete;
      expect(layerSheet(frameDocument) === undefined, 'no constructed copy beside the linked file').to.equal(true);
      expect(hasLyraTokens(frameDocument)).to.equal(true);
      expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });

  it('keeps the copy theme.css carries, and adopts no constructed one', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      const link = frameDocument.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('../theme.css', import.meta.url).href;
      const loaded = new Promise((resolve, reject) => {
        link.addEventListener('load', resolve, { once: true });
        link.addEventListener('error', reject, { once: true });
      });
      frameDocument.head.append(link);
      await loaded;
      expect(frame.contentWindow!.getComputedStyle(frameDocument.documentElement).getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim()).to.equal(DOCUMENT_TOKEN_LAYER_ID);
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      frameDocument.body.append(frameDocument.adoptNode(probe));
      await probe.updateComplete;
      expect(layerSheet(frameDocument) === undefined, 'no constructed copy beside theme.css').to.equal(true);
      expect(hasLyraTokens(frameDocument)).to.equal(true);
      expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });

  it('has the layer in the document once a Lyra class is registered, before any of its elements connects', async () => {
    class PrimeProbe extends LyraElement {}
    customElements.define(tag('layer-prime-probe'), PrimeProbe);
    expect(document.querySelector(tag('layer-prime-probe')) === null).to.equal(true);
    expect(hasLyraTokens(document)).to.equal(true);
  });

  it('checks the document once per microtask checkpoint, not once per connecting element', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets')!;
    let reads = 0;
    Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
      ...descriptor,
      get(this: Document) {
        reads++;
        return descriptor.get!.call(this);
      },
    });
    const container = document.createElement('div');
    try {
      await Promise.resolve();
      reads = 0;
      container.innerHTML = Array.from({ length: 50 }, () => '<lr-layer-probe></lr-layer-probe>').join('');
      document.body.append(container);
      // One read for adoption, and one for the development diagnostic's layer check.
      expect(reads, 'one verification for the whole batch').to.be.at.most(2);
    } finally {
      Object.defineProperty(Document.prototype, 'adoptedStyleSheets', descriptor);
      container.remove();
    }
    // A later checkpoint verifies again, so a wholesale replacement is still repaired.
    await new Promise((resolve) => setTimeout(resolve));
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = previous.filter((sheet) => sheet !== layerSheet());
    try {
      await fixture(html`<lr-layer-probe></lr-layer-probe>`);
      expect(hasLyraTokens(document)).to.equal(true);
    } finally {
      document.adoptedStyleSheets = [...new Set([...previous, ...document.adoptedStyleSheets])];
    }
  });

  it('adopts its own layer, and reports it in development, when a different layer is already present', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      const style = frameDocument.createElement('style');
      style.textContent = `:root { ${DOCUMENT_TOKEN_SENTINEL}: lr000000000000; }`;
      frameDocument.head.append(style);
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      const warnings = await captureDevWarnings(async () => {
        frameDocument.body.append(frameDocument.adoptNode(probe));
        await probe.updateComplete;
      }, ['lyra-theme-scope:foreign-layer']);
      expect(layerSheet(frameDocument) !== undefined, 'the later copy appends its own layer').to.equal(true);
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.include('A different Lyra token layer');
    } finally {
      frame.remove();
    }
  });

  it('reports a glass dark share on the root that is not a percentage, in development', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      frameDocument.documentElement.style.setProperty('--lr-theme-surface-glass-dark-share', 'banana');
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      const warnings = await captureDevWarnings(async () => {
        frameDocument.body.append(frameDocument.adoptNode(probe));
        await probe.updateComplete;
      }, ['lyra-style:glass-dark-share']);
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.include('--lr-theme-surface-glass-dark-share');
    } finally {
      frame.remove();
    }
  });

  it('adopts the layer text that tokens-root.css publishes, byte for byte', async () => {
    const response = await fetch(new URL('../styles/tokens-root.css', import.meta.url));
    const text = await response.text();
    expect(text.endsWith(DOCUMENT_TOKEN_CSS)).to.equal(true);
  });
});

describe('document token layer: provider identity', () => {
  async function frameWith(setup?: (doc: Document) => Promise<void> | void): Promise<{ frame: HTMLIFrameElement; doc: Document }> {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument!;
    await setup?.(doc);
    return { frame, doc };
  }
  async function link(doc: Document | ShadowRoot, path: string): Promise<HTMLLinkElement> {
    const owner = 'createElement' in doc ? doc : doc.ownerDocument;
    const element = owner.createElement('link');
    element.rel = 'stylesheet';
    element.href = new URL(path, import.meta.url).href;
    const loaded = new Promise((resolve, reject) => {
      element.addEventListener('load', resolve, { once: true });
      element.addEventListener('error', reject, { once: true });
    });
    ('head' in doc ? doc.head : doc).append(element);
    await loaded;
    return element;
  }
  async function connectProbe(doc: Document, parent: ParentNode = doc.body): Promise<LayerProbe> {
    const probe = document.createElement(tag('layer-probe')) as LayerProbe;
    parent.append(doc.adoptNode(probe));
    await probe.updateComplete;
    return probe;
  }
  const constructedCopies = (root: Document | ShadowRoot) =>
    root.adoptedStyleSheets.filter((sheet) => Array.from(sheet.cssRules).some((rule) => rule.cssText.includes(DOCUMENT_TOKEN_SENTINEL))).length;

  it('repairs the document when the static provider is removed', async () => {
    const { frame, doc } = await frameWith(async (d) => { await link(d, '../styles/tokens-root.css'); });
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(0);
      doc.querySelector('link')!.remove();
      await new Promise((resolve) => setTimeout(resolve));
      const probe = await connectProbe(doc);
      expect(constructedCopies(doc), 'the next connect adopts the constructed copy').to.equal(1);
      expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });

  it('withdraws its own copy when a static provider arrives later, on explicit adoption', async () => {
    const { frame, doc } = await frameWith();
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(1);
      await link(doc, '../theme.css');
      adoptLyraTokens(doc);
      expect(constructedCopies(doc), 'no duplicate layer').to.equal(0);
      expect(hasLyraTokens(doc)).to.equal(true);
      const warnings = await captureDevWarnings(async () => { await connectProbe(doc); }, ['lyra-theme-scope:late-static-layer']);
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.include('applied after Lyra registered');
    } finally {
      frame.remove();
    }
  });

  it('reuses another copy\'s adopted sheet with the same layer instead of adding a second one', async () => {
    const { frame, doc } = await frameWith((d) => {
      const other = new (d.defaultView as unknown as { CSSStyleSheet: typeof CSSStyleSheet }).CSSStyleSheet();
      other.replaceSync(DOCUMENT_TOKEN_CSS);
      d.adoptedStyleSheets = [other];
    });
    try {
      await connectProbe(doc);
      // Besides the other copy's layer, at most Chromium's root key (see the key tests below).
      expect(doc.adoptedStyleSheets.filter((sheet) => !Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('--_lr-root-inputs'))).length).to.equal(1);
      // When that copy's sheet goes away, this copy provides its own.
      doc.adoptedStyleSheets = [];
      await new Promise((resolve) => setTimeout(resolve));
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(1);
    } finally {
      frame.remove();
    }
  });

  it('adopts nothing into an application root that links its own static provider', async () => {
    const host = (await fixture(html`<app-token-shell></app-token-shell>`)) as AppShell;
    host.markup = '';
    const root = host.shadowRoot!;
    await link(root, '../styles/tokens-root.css');
    const scope = document.createElement('div');
    scope.setAttribute('data-lr-theme-scope', '');
    root.append(scope);
    const probe = document.createElement(tag('layer-probe')) as LayerProbe;
    scope.append(probe);
    await probe.updateComplete;
    expect(constructedCopies(root)).to.equal(0);
    expect(hasLyraTokens(root)).to.equal(true);
    root.querySelector('link')!.remove();
    adoptLyraTokens(root);
    expect(constructedCopies(root), 'explicit adoption repairs the root').to.equal(1);
  });

  it('restores scoped tokens when an application stylesheet stops matching and a new component connects', async () => {
    const host = (await fixture(html`<app-token-shell></app-token-shell>`)) as AppShell;
    host.markup = '<section class="lr-dark"><lr-layer-probe></lr-layer-probe></section>';
    const root = host.shadowRoot!;
    const provider = document.createElement('style');
    provider.media = 'screen';
    provider.textContent = DOCUMENT_TOKEN_CSS;
    root.prepend(provider);
    adoptLyraTokens(root);
    const first = await probeIn(root);
    expect(constructedCopies(root)).to.equal(0);
    expect(surfaceOf(first)).to.deep.equal(DARK_SURFACE);

    provider.media = 'print';
    const next = document.createElement(tag('layer-probe')) as LayerProbe;
    root.querySelector('section')!.append(next);
    await next.updateComplete;
    expect(constructedCopies(root)).to.equal(1);
    expect(surfaceOf(first)).to.deep.equal(DARK_SURFACE);
    expect(surfaceOf(next)).to.deep.equal(DARK_SURFACE);
  });

  /**
   * A stylesheet that inlined theme.css mid-file, as Vite, Sass and postcss-import do with `@import`:
   * more application rules follow the layer than the tail look reads.
   */
  const inlinedTheme = () => [
    '.app-header { color: red; }',
    DOCUMENT_TOKEN_CSS,
    '.app-nav { color: green; }',
    '.app-main { color: gray; }',
    '.app-footer { color: blue; }',
    '@media print { .app-footer { color: black; } }',
  ].join('\n');
  function styleWith(doc: Document, text: string, media?: string): HTMLStyleElement {
    const style = doc.createElement('style');
    if (media) style.media = media;
    style.textContent = text;
    doc.head.append(style);
    return style;
  }

  for (const { prefix, media } of ['', '@layer application;'].flatMap(prefix => ['all', 'print'].map(media => ({ prefix, media })))) {
    it(`uses an imported token layer only when its ${media} media applies${prefix ? ' after a layer-order statement' : ''}`, async () => {
      const { frame, doc } = await frameWith();
      try {
        const style = doc.createElement('style');
        const loaded = new Promise<void>((resolve, reject) => {
          style.addEventListener('load', () => resolve(), { once: true });
          style.addEventListener('error', () => reject(new Error('token stylesheet did not load')), { once: true });
        });
        const url = new URL('../styles/tokens-root.css', import.meta.url).href;
        style.textContent = `${prefix} @import url("${url}") ${media}; .app { color: red; }`;
        doc.head.append(style);
        await loaded;
        const probe = await connectProbe(doc);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        expect(constructedCopies(doc), 'only an active import can supply the tokens').to.equal(media === 'all' ? 0 : 1);
        const imported = Array.from(style.sheet!.cssRules).find(rule => rule.type === 3) as CSSImportRule;
        imported.media.mediaText = media === 'all' ? 'print' : 'all';
        adoptLyraTokens(doc);
        expect(constructedCopies(doc), 'media changes invalidate the previous provider').to.equal(media === 'all' ? 1 : 0);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        imported.media.mediaText = media;
        adoptLyraTokens(doc);
        expect(constructedCopies(doc), 'the restored media is evaluated again').to.equal(media === 'all' ? 0 : 1);
        style.remove();
        const warnings = await captureDevWarnings(async () => {
          const restored = await connectProbe(doc);
          expect(frame.contentWindow!.getComputedStyle(restored).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        }, ['lyra-theme-scope:late-static-layer']);
        expect(warnings).to.have.length(1);
        expect(warnings[0]).to.include('applied after Lyra registered');
        adoptLyraTokens(doc);
        expect(constructedCopies(doc), 'removing the import restores the fallback').to.equal(1);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
      } finally {
        frame.remove();
      }
    });
  }

  for (const { condition, applies } of [
    { condition: 'display: grid', applies: true },
    { condition: 'display: lyra-unsupported-display', applies: false },
    { condition: '(display: grid) and (position: absolute)', applies: true },
    { condition: 'not (display: grid)', applies: false },
  ]) {
    it(`uses a feature-conditional token import only when supports(${condition}) matches`, async () => {
      const { frame, doc } = await frameWith();
      try {
        const style = doc.createElement('style');
        const loaded = new Promise<void>((resolve, reject) => {
          style.addEventListener('load', () => resolve(), { once: true });
          style.addEventListener('error', () => reject(new Error('conditional token stylesheet did not load')), { once: true });
        });
        const url = new URL('../styles/tokens-root.css', import.meta.url).href;
        style.textContent = `@import url("${url}") supports(${condition});`;
        doc.head.append(style); await loaded;
        const probe = await connectProbe(doc);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        expect(constructedCopies(doc), 'only an applicable import replaces the fallback').to.equal(applies ? 0 : 1);
        adoptLyraTokens(doc); adoptLyraTokens(doc);
        expect(constructedCopies(doc), 'rechecking does not introduce duplicate layers').to.equal(applies ? 0 : 1);
        style.remove(); adoptLyraTokens(doc);
        expect(constructedCopies(doc), 'removing the conditional import restores exactly one fallback').to.equal(1);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
      } finally {
        frame.remove();
      }
    });
  }

  for (const provider of ['static', 'adopted'] as const) {
    for (const disabledInitially of [false, true]) {
      it(`repairs the ${provider} token provider disabled ${disabledInitially ? 'before' : 'after'} connecting`, async () => {
        const { frame, doc } = await frameWith();
        try {
          let sheet: CSSStyleSheet;
          if (provider === 'static') sheet = styleWith(doc, DOCUMENT_TOKEN_CSS).sheet!;
          else {
            sheet = new (doc.defaultView as unknown as { CSSStyleSheet: typeof CSSStyleSheet }).CSSStyleSheet();
            sheet.replaceSync(DOCUMENT_TOKEN_CSS);
            doc.adoptedStyleSheets = [sheet];
          }
          sheet.disabled = disabledInitially;
          const probe = await connectProbe(doc);
          if (!disabledInitially) {
            expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
            sheet.disabled = true;
            adoptLyraTokens(doc);
          }
          expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
          expect(doc.adoptedStyleSheets.filter((entry) => entry !== sheet && !entry.disabled &&
            Array.from(entry.cssRules).some((rule) => rule.cssText.includes(DOCUMENT_TOKEN_SENTINEL))).length).to.equal(1);
          sheet.disabled = false;
          adoptLyraTokens(doc);
          expect(constructedCopies(doc), 'the restored provider takes over without duplication').to.equal(provider === 'static' ? 0 : 1);
          expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        } finally {
          frame.remove();
        }
      });
    }
  }

  it('uses an adopted token sheet only while its media applies', async () => {
    const { frame, doc } = await frameWith();
    try {
      const view = frame.contentWindow as unknown as typeof globalThis & Window;
      const sheet = new view.CSSStyleSheet({ media: 'print' });
      sheet.replaceSync(DOCUMENT_TOKEN_CSS);
      doc.adoptedStyleSheets = [sheet];
      const space = (el: Element): string => view.getComputedStyle(el).getPropertyValue('--lr-space-m').trim();
      const probe = await connectProbe(doc);
      expect(space(probe), 'a print sheet supplies nothing on screen').to.equal('0.75rem');
      sheet.media.mediaText = 'all';
      adoptLyraTokens(doc);
      expect(constructedCopies(doc), 'the active sheet replaces the copy').to.equal(1);
      sheet.media.mediaText = 'print';
      adoptLyraTokens(doc);
      expect(space(probe), 'the copy returns with the inactive sheet').to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });

  for (const disabledInitially of [false, true]) {
    it(`keeps tokens available for an import disabled ${disabledInitially ? 'before' : 'after'} connection and reuses it after recovery`, async () => {
      const { frame, doc } = await frameWith();
      try {
        const style = doc.createElement('style');
        const loaded = new Promise<void>((resolve, reject) => {
          style.addEventListener('load', () => resolve(), { once: true });
          style.addEventListener('error', () => reject(new Error('token stylesheet did not load')), { once: true });
        });
        style.textContent = `@import url("${new URL('../styles/tokens-root.css', import.meta.url).href}");`;
        doc.head.append(style); await loaded;
        const imported = (style.sheet!.cssRules[0] as CSSImportRule).styleSheet!;
        imported.disabled = disabledInitially;
        // Some engines keep applying an imported sheet despite its disabled flag. Observe the
        // native cascade before Lyra connects so a still-active provider needs no duplicate.
        const nativeProvider = frame.contentWindow!.getComputedStyle(doc.documentElement)
          .getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() === DOCUMENT_TOKEN_LAYER_ID;
        const probe = await connectProbe(doc);
        if (!disabledInitially) {
          expect(constructedCopies(doc)).to.equal(0);
          imported.disabled = true;
          expect(hasLyraTokens(doc)).to.equal(false);
          adoptLyraTokens(doc);
        }
        expect(constructedCopies(doc)).to.equal(disabledInitially && nativeProvider ? 0 : 1);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        imported.disabled = false; adoptLyraTokens(doc);
        expect(constructedCopies(doc)).to.equal(0);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
      } finally { frame.remove(); }
    });
  }

  it('finds a static copy inlined mid-file when the stylesheet loads before Lyra registers', async () => {
    const { frame, doc } = await frameWith((d) => { styleWith(d, inlinedTheme()); });
    try {
      const probe = await connectProbe(doc);
      expect(constructedCopies(doc), 'the inlined copy is the provider').to.equal(0);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
      // It is a known provider, not an unreadable one: removing it is repaired.
      doc.querySelector('style')!.remove();
      await new Promise((resolve) => setTimeout(resolve));
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(1);
    } finally {
      frame.remove();
    }
  });

  it('withdraws its own copy when a mid-file static copy is injected after Lyra registered (Vite development)', async () => {
    const { frame, doc } = await frameWith();
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(1);
      // Vite injects the CSS module's <style> when it evaluates, after the components registered.
      styleWith(doc, inlinedTheme());
      adoptLyraTokens(doc);
      expect(constructedCopies(doc), 'no duplicate layer for the page lifetime').to.equal(0);
      const warnings = await captureDevWarnings(async () => { await connectProbe(doc); }, ['lyra-theme-scope:late-static-layer']);
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.include('applied after Lyra registered');
    } finally {
      frame.remove();
    }
  });

  it('finds a mid-file static copy on the load check, for components imported before the CSS', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      const view = frame.contentWindow!;
      // A document that is still loading: the runtime registers a single load check for it.
      doc.open();
      doc.write('<!doctype html><html><head></head><body></body></html>');
      expect(doc.readyState).to.equal('loading');
      await connectProbe(doc);
      expect(constructedCopies(doc), 'nothing static yet: the constructed copy goes in').to.equal(1);
      styleWith(doc, inlinedTheme());
      const loaded = new Promise((resolve) => view.addEventListener('load', resolve, { once: true }));
      doc.close();
      await loaded;
      expect(constructedCopies(doc), 'the load check reads every rule').to.equal(0);
      expect(hasLyraTokens(doc)).to.equal(true);
    } finally {
      frame.remove();
    }
  });

  it('finds the sentinel mid-block when a minifier merged the layer blocks, as in the built theme.css', async () => {
    // The built theme.css has one merged @layer lr-theme block (sentinel in its middle) followed by
    // the lr-theme-preset.* blocks.
    const merged = `${DOCUMENT_TOKEN_CSS.replace('@layer lr-theme{', '@layer lr-theme{:root{--lr-merged-before:1}')}
      @layer lr-theme-preset.look{:root{--lr-merged-look:1}}@layer lr-theme-preset.surface{:root{--lr-merged-surface:1}}
      @layer lr-theme-preset.accent{:root{--lr-merged-accent:1}}@layer lr-theme-preset.mode{:root{--lr-merged-mode:1}}`;
    const { frame, doc } = await frameWith((d) => { styleWith(d, merged); });
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(0);
      // A known provider, not an unreadable one: removing it is repaired.
      doc.querySelector('style')!.remove();
      await new Promise((resolve) => setTimeout(resolve));
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(1);
    } finally {
      frame.remove();
    }
  });

  it('finds a static copy nested in another cascade layer, as an inlined @import … layer() puts it', async () => {
    const { frame, doc } = await frameWith((d) => { styleWith(d, `@layer vendor { ${DOCUMENT_TOKEN_CSS} } .app { color: red; }`); });
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(0);
    } finally {
      frame.remove();
    }
  });

  it('recognises a media-qualified static provider while its media matches, and not otherwise', async () => {
    const matching = await frameWith((d) => { styleWith(d, DOCUMENT_TOKEN_CSS, '(min-width: 1px)'); });
    try {
      await connectProbe(matching.doc);
      expect(constructedCopies(matching.doc), 'a matching media query provides the layer').to.equal(0);
    } finally {
      matching.frame.remove();
    }
    const print = await frameWith((d) => { styleWith(d, DOCUMENT_TOKEN_CSS, 'print'); });
    try {
      const probe = await connectProbe(print.doc);
      expect(constructedCopies(print.doc), 'a print-only copy does not apply on screen').to.equal(1);
      expect(print.frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
    } finally {
      print.frame.remove();
    }
  });

  it('notices when a <style> provider is rewritten without the layer (CSS hot replacement)', async () => {
    const { frame, doc } = await frameWith((d) => { styleWith(d, DOCUMENT_TOKEN_CSS); });
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(0);
      // Hot replacement rewrites the same element in place: it stays connected, with a new sheet.
      doc.querySelector('style')!.textContent = '.app { color: red; }';
      await new Promise((resolve) => setTimeout(resolve));
      const probe = await connectProbe(doc);
      expect(constructedCopies(doc), 'the old sheet object is no longer the provider').to.equal(1);
      expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });

  for (const provider of ['static', 'adopted'] as const) for (const scope of ['document', 'shadow'] as const) {
    it(`rechecks an in-place ${provider} stylesheet edit on explicit ${scope} token adoption`, async () => {
      const { frame, doc } = await frameWith();
      try {
        const constructor = (doc.defaultView as unknown as { CSSStyleSheet: typeof CSSStyleSheet }).CSSStyleSheet;
        const template = new constructor(); template.replaceSync(DOCUMENT_TOKEN_CSS);
        const host = doc.createElement('div'); doc.body.append(host);
        const root = scope === 'document' ? doc : host.attachShadow({ mode: 'open' });
        const parent = doc.createElement('div'); parent.setAttribute('data-lr-theme-scope', '');
        (root === doc ? doc.body : root).append(parent);
        let sheet: CSSStyleSheet;
        if (provider === 'static') {
          const style = doc.createElement('style'); style.textContent = DOCUMENT_TOKEN_CSS;
          (root === doc ? doc.head : root).append(style); sheet = style.sheet!;
        } else { sheet = new constructor(); sheet.replaceSync(DOCUMENT_TOKEN_CSS); root.adoptedStyleSheets = [sheet]; }
        const probe = await connectProbe(doc, parent);
        const ownCopies = () => root.adoptedStyleSheets.filter(entry => entry !== sheet &&
          Array.from(entry.cssRules).some(rule => rule.cssText.includes(DOCUMENT_TOKEN_SENTINEL))).length;
        expect(ownCopies()).to.equal(0);
        while (sheet.cssRules.length) sheet.deleteRule(0);
        adoptLyraTokens(root);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
        expect(ownCopies(), 'editing an existing provider restores the fallback').to.equal(1);
        for (const rule of Array.from(template.cssRules)) sheet.insertRule(rule.cssText, sheet.cssRules.length);
        adoptLyraTokens(root);
        expect(ownCopies(), 'editing the same sheet back withdraws the duplicate').to.equal(0);
        expect(frame.contentWindow!.getComputedStyle(probe).getPropertyValue('--lr-space-m').trim()).to.equal('0.75rem');
      } finally {
        frame.remove();
      }
    });
  }

  it('keeps trusting an unreadable provider when an application shadow root needs the constructed copy', async () => {
    // A provider known only through the resolved sentinel (theme.css served cross-origin without
    // CORS): no stylesheet the runtime can read carries the layer, but the root resolves it.
    const { frame, doc } = await frameWith((d) => {
      d.documentElement.style.setProperty(DOCUMENT_TOKEN_SENTINEL, DOCUMENT_TOKEN_LAYER_ID);
    });
    try {
      await connectProbe(doc);
      expect(constructedCopies(doc)).to.equal(0);
      expect(hasLyraTokens(doc)).to.equal(true);
      const host = doc.createElement('div');
      doc.body.append(host);
      const root = host.attachShadow({ mode: 'open' });
      const region = doc.createElement('div');
      region.className = 'lr-dark';
      root.append(region);
      await connectProbe(doc, region);
      expect(constructedCopies(root), 'the root needs its own copy').to.equal(1);
      await new Promise((resolve) => setTimeout(resolve));
      await connectProbe(doc);
      expect(constructedCopies(doc), 'the document never adopts a redundant copy').to.equal(0);
      expect(hasLyraTokens(doc)).to.equal(true);
      // Explicit adoption re-reads the sentinel: still resolved, still trusted ...
      adoptLyraTokens(doc);
      expect(constructedCopies(doc)).to.equal(0);
      // ... and once the provider is gone, it adopts the constructed copy.
      doc.documentElement.style.removeProperty(DOCUMENT_TOKEN_SENTINEL);
      adoptLyraTokens(doc);
      expect(constructedCopies(doc)).to.equal(1);
    } finally {
      frame.remove();
    }
  });

  it('hands the shared adopter to a copy with a different layer, and keeps it for the same layer', async () => {
    const key = Symbol.for('@aceshooting/lyra-ui.adopt-lyra-tokens.v1');
    const published = (globalThis as unknown as Record<symbol, { layerId?: string }>)[key];
    expect(typeof published).to.equal('function');
    expect(published!.layerId).to.equal(DOCUMENT_TOKEN_LAYER_ID);
  });
});

describe('document token layer: application shadow roots', () => {
  it('does not adopt into an application root without a theme scope', async () => {
    const { root } = await shell(`<lr-layer-probe></lr-layer-probe>`);
    expect(layerSheet(root) === undefined).to.equal(true);
  });

  it('adopts on demand into an application root where a scope needs it', async () => {
    const { root } = await shell(`<div class="lr-dark"><lr-layer-probe></lr-layer-probe></div>`);
    expect(layerSheet(root) !== undefined).to.equal(true);
    expect(surfaceOf(await probeIn(root))).to.deep.equal(DARK_SURFACE);
  });

  it('adopts when a Lyra host inside an application root becomes a scope itself', async () => {
    const { root } = await shell(`<lr-layer-probe></lr-layer-probe>`);
    const probe = await probeIn(root);
    expect(layerSheet(root) === undefined).to.equal(true);
    probe.setAttribute('data-lr-theme', 'dark');
    expect(layerSheet(root) !== undefined).to.equal(true);
    expect(surfaceOf(probe)).to.deep.equal(DARK_SURFACE);
  });

  it('adopts into the shadow root of a consumer LyraElement subclass, never into a library root', async () => {
    const outer = (await fixture(html`<lr-layer-probe></lr-layer-probe>`)) as LayerProbe;
    outer.shadowRoot!.innerHTML = '<div data-lr-theme-scope><lr-card>Inside</lr-card></div>';
    const card = outer.shadowRoot!.querySelector('lr-card') as HTMLElement & { updateComplete: Promise<unknown> };
    await card.updateComplete;
    expect(layerSheet(outer.shadowRoot!) !== undefined, 'a consumer subclass is an application component').to.equal(true);
    expect(layerSheet(card.shadowRoot!) === undefined, 'library roots never receive the layer').to.equal(true);
  });

  it('adopts an unlayered, zero-specificity copy into application roots, where application rules still win', async () => {
    const { host } = await shell('');
    const root = host.shadowRoot!;
    const appSheet = new CSSStyleSheet();
    appSheet.replaceSync('.app-surface { --lr-color-surface: rgb(1, 2, 3); }');
    root.adoptedStyleSheets = [appSheet];
    root.innerHTML = '<div class="lr-dark" id="plain"><lr-layer-probe></lr-layer-probe></div><div class="lr-dark app-surface" id="styled"></div>';
    const probe = await probeIn(root);
    const sheet = layerSheet(root)!;
    expect(sheet !== undefined && sheet !== layerSheet(document), 'a root copy, not the document sheet').to.equal(true);
    const rules = Array.from(sheet.cssRules);
    // Cascade layers repeated in many shadow roots are costly to resolve; the root copy has none.
    expect(rules.some((rule) => rule.cssText.trimStart().startsWith('@layer')), 'no @layer rules').to.equal(false);
    const selectors = rules.flatMap((rule) => (rule as CSSGroupingRule).cssRules ? Array.from((rule as CSSGroupingRule).cssRules) : [rule])
      .map((rule) => (rule as CSSStyleRule).selectorText);
    expect(selectors.every((selector) => selector.startsWith(':where(')), 'zero specificity').to.equal(true);
    expect(surfaceOf(probe)).to.deep.equal(DARK_SURFACE);
    expect(read(root.querySelector('#styled')!, '--lr-color-surface')).to.equal('rgb(1, 2, 3)');
    // Another copy with the same layer reuses the root copy instead of adding a second one.
    adoptLyraTokens(root);
    expect(root.adoptedStyleSheets.filter((entry) => entry === sheet).length).to.equal(1);
    expect(hasLyraTokens(root)).to.equal(true);
  });

  it('adopts into an application root when slotted Lyra content sits below a scope around the slot', async () => {
    const { host, root } = await shell(`<aside class="lr-dark"><slot></slot></aside>`);
    const probe = document.createElement(tag('layer-probe')) as LayerProbe;
    host.append(probe);
    await probe.updateComplete;
    expect(layerSheet(root) !== undefined, 'the flat tree reaches the scope').to.equal(true);
    expect(surfaceOf(probe)).to.deep.equal(DARK_SURFACE);
  });

  it('follows the slot of a host that renders after its slotted content connects (Lit-style)', async () => {
    const panel = (await fixture(html`<app-token-late-panel><lr-layer-probe></lr-layer-probe></app-token-late-panel>`)) as HTMLElement;
    const probe = panel.querySelector(tag('layer-probe')) as LayerProbe;
    await probe.updateComplete;
    await waitUntil(() => panel.shadowRoot!.querySelector('slot') !== null);
    await Promise.resolve();
    expect(layerSheet(panel.shadowRoot!) !== undefined).to.equal(true);
    expect(surfaceOf(probe)).to.deep.equal(DARK_SURFACE);
  });

  it('follows forwarded slots through nested application roots', async () => {
    const { host, root } = await shell(`<app-token-shell id="inner"><slot></slot></app-token-shell>`);
    const inner = root.querySelector('#inner') as AppShell;
    inner.markup = `<section data-lr-theme="dark"><slot></slot></section>`;
    const probe = document.createElement(tag('layer-probe')) as LayerProbe;
    host.append(probe);
    await probe.updateComplete;
    expect(layerSheet(inner.shadowRoot!) !== undefined, 'the scope two slots away').to.equal(true);
    expect(layerSheet(root) === undefined, 'no scope in the outer root').to.equal(true);
    expect(surfaceOf(probe)).to.deep.equal(DARK_SURFACE);
  });

  it('needs adoptLyraTokens() for a scope added after the root\'s Lyra elements connected', async () => {
    const { root } = await shell(`<div id="region"><lr-layer-probe></lr-layer-probe></div>`);
    const region = root.querySelector('#region')!;
    region.classList.add('lr-dark');
    expect(layerSheet(root) === undefined, 'documented: no observer watches application roots').to.equal(true);
    adoptLyraTokens(root);
    adoptLyraTokens(root);
    expect(root.adoptedStyleSheets.filter((sheet) => sheet === layerSheet(root)).length, 'idempotent').to.equal(1);
    expect(surfaceOf(await probeIn(root))).to.deep.equal(DARK_SURFACE);
  });

  it('lets applyLyraStyleScope() turn an element inside an application root into a working scope', async () => {
    await fixture(html`<lr-layer-probe></lr-layer-probe>`);
    const { root } = await shell(`<section id="region"><lr-layer-probe></lr-layer-probe></section>`);
    applyLyraStyleScope(root.querySelector('#region')!, { overrides: { '--lr-theme-font-family-body': 'serif' } });
    expect(root.querySelector('#region')!.hasAttribute('data-lr-theme-scope')).to.equal(true);
    expect(layerSheet(root) !== undefined).to.equal(true);
    expect(read(await probeIn(root), '--lr-font')).to.equal('serif');
  });
});

describe('document token layer: theme scopes and mode', () => {
  it('re-derives an input set on a marked scope, and not one set on a plain wrapper', async () => {
    expectDevWarning('lyra-theme-scope:unscoped-input');
    const plain = await fixture<HTMLElement>(html`<div data-lr-not-a-scope style="--lr-theme-space-m: 2rem"><lr-layer-probe></lr-layer-probe></div>`);
    expect(read(await probeIn(plain), '--lr-space-m')).to.equal('0.75rem');
    const marked = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="--lr-theme-space-m: 2rem"><lr-layer-probe></lr-layer-probe></div>`);
    expect(read(await probeIn(marked), '--lr-space-m')).to.equal('2rem');
    const markedHost = await fixture<HTMLElement>(html`<lr-layer-probe data-lr-theme-scope style="--lr-theme-space-m: 2rem"></lr-layer-probe>`);
    expect(read(markedHost, '--lr-space-m')).to.equal('2rem');
  });

  it('treats data-lr-theme-scope="false" as a scope (HTML presence semantics) and warns in development', async () => {
    let probe!: LayerProbe;
    const warnings = await captureDevWarnings(async () => {
      probe = (await fixture(html`<lr-layer-probe data-lr-theme-scope="false" style="--lr-theme-space-m: 2rem"></lr-layer-probe>`)) as LayerProbe;
    }, ['lyra-theme-scope:false-marker']);
    expect(read(probe, '--lr-space-m')).to.equal('2rem');
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('data-lr-theme-scope="false"');
  });

  it('warns once in development about an inline layer input on an element that is not a scope', async () => {
    const warnings = await captureDevWarnings(async () => {
      await fixture(html`<div data-lr-not-a-scope style="--lr-theme-color-brand-fill-loud: red"><lr-layer-probe></lr-layer-probe></div>`);
      await fixture(html`<div data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: red"><lr-layer-probe></lr-layer-probe></div>`);
      // Host-read inputs (the specialist palettes) work on any element and are not reported.
      await fixture(html`<div style="--lr-theme-color-chart-1: red"><lr-layer-probe></lr-layer-probe></div>`);
    }, ['lyra-theme-scope:unscoped-input']);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('is not a theme scope');
  });

  it('reports an inline layer input on a shadow wrapper around the slot a Lyra element is assigned to', async () => {
    const { host } = await shell(`<div data-lr-not-a-scope class="wrapper" style="--lr-theme-color-brand-fill-loud: red"><slot></slot></div>`);
    const warnings = await captureDevWarnings(async () => {
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      host.append(probe);
      await probe.updateComplete;
    }, ['lyra-theme-scope:unscoped-input']);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('<div> sets --lr-theme-color-brand-fill-loud');
  });

  it('keeps a mode-neutral scope in its ancestor mode, and a light island light, without theme.css', async () => {
    const tree = await fixture<HTMLElement>(html`
      <div>
        <section class="lr-dark"><div data-lr-theme-scope id="neutral"><lr-layer-probe></lr-layer-probe></div></section>
        <section class="lr-dark"><section class="lr-light" id="island"><lr-layer-probe></lr-layer-probe></section></section>
        <section data-lr-theme="dark" id="attr"><lr-layer-probe></lr-layer-probe></section>
      </div>
    `);
    expect(surfaceOf(await probeIn(tree.querySelector('#neutral')!))).to.deep.equal(DARK_SURFACE);
    expect(surfaceOf(await probeIn(tree.querySelector('#island')!))).to.deep.equal(LIGHT_SURFACE);
    expect(surfaceOf(await probeIn(tree.querySelector('#attr')!))).to.deep.equal(DARK_SURFACE);
  });

  it('follows the OS preference at the root, and an explicit .lr-light scope under it', async () => {
    const tree = await fixture<HTMLElement>(html`
      <div><div id="free"><lr-layer-probe></lr-layer-probe></div><div class="lr-light" id="pinned"><lr-layer-probe></lr-layer-probe></div></div>
    `);
    await setColorScheme('dark');
    try {
      expect(surfaceOf(await probeIn(tree.querySelector('#free')!))).to.deep.equal(DARK_SURFACE);
      expect(surfaceOf(await probeIn(tree.querySelector('#pinned')!))).to.deep.equal(LIGHT_SURFACE);
    } finally {
      await setColorScheme('no-preference');
    }
  });

  it('moves the specialist palettes with the nearest mode scope', async () => {
    const tree = await fixture<HTMLElement>(html`
      <div><div id="light"><lr-layer-probe></lr-layer-probe></div><div class="lr-dark" id="dark"><lr-layer-probe></lr-layer-probe></div></div>
    `);
    const light = read(await probeIn(tree.querySelector('#light')!), '--lr-color-chart-1');
    const dark = read(await probeIn(tree.querySelector('#dark')!), '--lr-color-chart-1');
    expect(light).to.not.equal('');
    expect(dark).to.not.equal(light);
  });

  it('keeps the same nearest-scope mode with theme.css installed', async () => {
    const response = await fetch(new URL('../theme.css', import.meta.url));
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previous, sheet];
    try {
      const tree = await fixture<HTMLElement>(html`
        <div>
          <section class="lr-dark"><div data-lr-theme-scope id="neutral"><lr-layer-probe></lr-layer-probe></div></section>
          <section class="lr-dark"><section class="lr-light" id="island"><lr-layer-probe></lr-layer-probe></section></section>
        </div>
      `);
      expect(surfaceOf(await probeIn(tree.querySelector('#neutral')!))).to.deep.equal(DARK_SURFACE);
      expect(surfaceOf(await probeIn(tree.querySelector('#island')!))).to.deep.equal(LIGHT_SURFACE);
    } finally {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
    }
  });

  for (const order of ['theme.css first', 'design-tokens.css first'] as const) for (const os of ['light', 'dark'] as const) {
    it(`gives design-token fixture scopes their mode over the OS preference (${order}, OS ${os})`, async () => {
      const [theme, fixtureSheet] = await Promise.all(['../theme.css', '../styles/design-tokens.css'].map(async (path) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(await (await fetch(new URL(path, import.meta.url))).text());
        return sheet;
      }));
      const sheets: CSSStyleSheet[] = order === 'theme.css first' ? [theme!, fixtureSheet!] : [fixtureSheet!, theme!];
      const previous = document.adoptedStyleSheets;
      document.adoptedStyleSheets = [...previous, ...sheets];
      const root = document.documentElement;
      const fixtureMode = os === 'light' ? 'dark' : 'light';
      await setColorScheme(os);
      try {
        const tree = await fixture<HTMLElement>(html`
          <div>
            <section class="lr-dark" id="ref-dark"><lr-layer-probe></lr-layer-probe></section>
            <section class="lr-light" id="ref-light"><lr-layer-probe></lr-layer-probe></section>
            <section data-lr-design-token-mode=${fixtureMode} id="nested"><div data-lr-theme-scope><lr-layer-probe></lr-layer-probe></div></section>
            <section class="lr-token-${fixtureMode}" data-lr-theme=${os} id="explicit"><lr-layer-probe></lr-layer-probe></section>
            <div id="at-root"><lr-layer-probe></lr-layer-probe></div>
          </div>
        `);
        const graph = async (id: string) => read(await probeIn(tree.querySelector(`#${id}`)!), '--lr-graph-cat-1');
        const want = await graph(`ref-${fixtureMode}`);
        const osValue = await graph(`ref-${os}`);
        expect(want).to.not.equal(osValue);
        // A nested fixture and a neutral scope below it follow the fixture, not the OS.
        expect(await graph('nested')).to.equal(want);
        // An explicit Lyra mode on the same element wins over the fixture.
        expect(await graph('explicit')).to.equal(osValue);
        // A fixture on <html> beats the root's OS-following default, in either stylesheet order.
        root.classList.add(`lr-token-${fixtureMode}`);
        expect(await graph('at-root')).to.equal(want);
      } finally {
        root.classList.remove(`lr-token-${fixtureMode}`);
        document.adoptedStyleSheets = previous;
        await setColorScheme('no-preference');
      }
    });
  }

  it('lets a brand input written on :root reach a marked scope, and keeps a mode island on its own slots', async () => {
    // The neutral marker is an output scope only: it re-derives the layer from the inputs it
    // inherits, so a :root input reaches a marked region exactly as it reaches an unmarked one.
    // A mode island is an input boundary (theme.css re-resolves every input there from the slots).
    // Followers (Shadcn's neutral loud roles) read brand on the same boundary, so they agree with
    // brand everywhere; they were once resolved at :root and leaked :root's brand into every
    // boundary below it.
    const response = await fetch(new URL('../theme.css', import.meta.url));
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previous, sheet];
    const root = document.documentElement;
    try {
      const tree = await fixture<HTMLElement>(html`<div>
        <div data-lr-theme-scope id="marked"><lr-layer-probe></lr-layer-probe></div>
        <div class="lr-light" id="island"><lr-layer-probe></lr-layer-probe></div>
      </div>`);
      const marked = await probeIn(tree.querySelector('#marked')!);
      const island = await probeIn(tree.querySelector('#island')!);
      const names = ['--lr-theme-color-brand-fill-loud', '--lr-theme-color-neutral-fill-loud', '--lr-color-neutral-fill-loud', '--lr-color-brand-fill-loud'];
      const islandBefore = names.map((name) => read(island, name));
      root.style.setProperty('--lr-theme-color-brand-fill-loud', '#8b008b');
      for (const name of names) expect(toRgba(read(marked, name)), name).to.deep.equal([139, 0, 139, 255]);
      expect(toRgba(read(root, '--lr-theme-color-neutral-fill-loud'))).to.deep.equal([139, 0, 139, 255]);
      expect(names.map((name) => read(island, name))).to.deep.equal(islandBefore);
      expect(read(island, '--lr-theme-color-neutral-fill-loud')).to.equal(read(island, '--lr-theme-color-brand-fill-loud'));
    } finally {
      root.style.removeProperty('--lr-theme-color-brand-fill-loud');
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
    }
  });

  it('lets an ancestor output reach components until the next scope (a v28 widening)', async () => {
    const tree = await fixture<HTMLElement>(html`
      <div style="--lr-space-m: 9px">
        <lr-layer-probe id="reached"></lr-layer-probe>
        <div data-lr-theme-scope><lr-layer-probe id="stopped"></lr-layer-probe></div>
      </div>
    `);
    expect(read(await probeIn(tree, '#reached'), '--lr-space-m')).to.equal('9px');
    expect(read(await probeIn(tree, '#stopped'), '--lr-space-m')).to.equal('0.75rem');
  });

  it('re-derives non-color theme inputs on mode, accent, contrast, and elevation scopes', async () => {
    const cases: ReadonlyArray<[string, string]> = [
      ['.lr-dark', '<section class="lr-dark" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
      ['.lr-light', '<section class="lr-light" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
      ['data-lr-mode', '<section data-lr-mode="dark" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
      ['data-lr-theme', '<section data-lr-theme="dark" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
      ['data-lr-accent', '<section data-lr-accent="emerald" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
      ['data-lr-contrast', '<section data-lr-contrast="more" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
      ['data-lr-elevation', '<section data-lr-elevation="flat" style="--lr-theme-space-m: 2rem; --lr-theme-font-family-body: serif; --lr-theme-border-radius-m: 14px"><lr-layer-probe></lr-layer-probe></section>'],
    ];
    for (const [label, markup] of cases) {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      host.innerHTML = markup;
      const probe = await probeIn(host);
      expect(read(probe, '--lr-space-m'), `${label}: --lr-space-m`).to.equal('2rem');
      expect(read(probe, '--lr-font'), `${label}: --lr-font`).to.equal('serif');
      expect(read(probe, '--lr-radius'), `${label}: --lr-radius`).to.equal('14px');
    }
  });

  for (const sheetPath of [null, '../theme-core.css', '../theme.css'] as const) {
    it(`lets explicit data-lr-mode override .lr-dark and .lr-light consistently (${sheetPath ?? 'zero-CSS'})`, async () => {
      const previous = document.adoptedStyleSheets;
      let added: CSSStyleSheet | undefined;
      if (sheetPath) {
        added = new CSSStyleSheet();
        added.replaceSync(await (await fetch(new URL(sheetPath, import.meta.url))).text());
        document.adoptedStyleSheets = [...previous, added];
      }
      try {
        const tree = await fixture<HTMLElement>(html`
          <div>
            <section class="lr-dark" data-lr-mode="light" id="dark-class-light-mode"><lr-layer-probe></lr-layer-probe></section>
            <section class="lr-light" data-lr-mode="dark" id="light-class-dark-mode"><lr-layer-probe></lr-layer-probe></section>
            <section class="lr-dark" data-lr-theme="light" id="dark-class-light-theme"><lr-layer-probe></lr-layer-probe></section>
            <section data-lr-theme="dark" data-lr-mode="light" id="dark-theme-light-mode"><lr-layer-probe></lr-layer-probe></section>
          </div>
        `);
        const expectedDark = sheetPath === '../theme-core.css' ? [26, 26, 26, 255] : DARK_SURFACE;
        expect(surfaceOf(await probeIn(tree.querySelector('#dark-class-light-mode')!)), '.lr-dark + data-lr-mode="light"').to.deep.equal(LIGHT_SURFACE);
        expect(surfaceOf(await probeIn(tree.querySelector('#light-class-dark-mode')!)), '.lr-light + data-lr-mode="dark"').to.deep.equal(expectedDark);
        expect(surfaceOf(await probeIn(tree.querySelector('#dark-class-light-theme')!)), '.lr-dark + data-lr-theme="light"').to.deep.equal(LIGHT_SURFACE);
        expect(surfaceOf(await probeIn(tree.querySelector('#dark-theme-light-mode')!)), 'data-lr-theme="dark" + data-lr-mode="light"').to.deep.equal(LIGHT_SURFACE);
      } finally {
        if (added) document.adoptedStyleSheets = previous;
      }
    });
  }
});

describe('document token layer: preference arms on every host', () => {
  it('keeps reduced motion inside a component against an unlayered application override', async () => {
    const override = document.createElement('style');
    override.textContent = ':root { --lr-transition-fast: 400ms ease; --lr-duration-fast: 400ms; }';
    document.head.append(override);
    try {
      await setReducedMotion('reduce');
      await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches, 'reduced motion never matched');
      const probe = (await fixture(html`<lr-layer-probe></lr-layer-probe>`)) as LayerProbe;
      // Firefox and WebKit tell existing media query lists about a change with the next rendering
      // update, and the preference rules arrive with it.
      await waitUntil(
        () => probe.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet),
        'the preference rules were never adopted',
      );
      // WebKit can keep a shared sheet's old answer to a media query after the preference changes.
      // This test is about the cascade, so the probe gets sheets no other tree has used.
      probe.shadowRoot!.adoptedStyleSheets = probe.shadowRoot!.adoptedStyleSheets.map((shared) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync([...shared.cssRules].map((rule) => rule.cssText).join('\n'));
        return sheet;
      });
      expect(read(probe, '--lr-duration-fast')).to.equal('0.001ms');
      expect(read(probe, '--lr-transition-fast').replace(/\s+/g, ' ')).to.equal('0.001ms linear');
      expect(read(probe, '--lr-transition-interactive')).to.contain('0.001ms');
      // Application elements see the application's override: the host arm is per component.
      expect(read(document.documentElement, '--lr-duration-fast')).to.equal('400ms');
    } finally {
      await setReducedMotion('no-preference');
      override.remove();
    }
  });

  it('keeps forced colours inside a component against an unlayered application override', async function () {
    const override = document.createElement('style');
    override.textContent = ':root { --lr-color-surface: #fafafa; --lr-color-text: #333333; }';
    document.head.append(override);
    const probe = (await fixture(html`<lr-layer-probe data-lr-theme="dark"></lr-layer-probe>`)) as LayerProbe;
    try {
      try {
        await setForcedColors('active');
      } catch {
        this.skip();
      }
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      expect(read(probe, '--lr-color-surface')).to.equal('Canvas');
      expect(read(probe, '--lr-color-text')).to.equal('CanvasText');
      expect(read(probe, '--lr-focus-ring-color')).to.equal('Highlight');
      expect(read(probe, '--lr-focus-ring')).to.contain('Highlight');
    } finally {
      await setForcedColors('none').catch(() => undefined);
      override.remove();
    }
  });
});

describe('document token layer: inventory and observation', () => {
  it('finds inline layer inputs on elements that are not scopes, through open shadow roots', async () => {
    expectDevWarning('lyra-theme-scope:unscoped-input');
    const tree = await fixture<HTMLElement>(html`
      <div>
        <div data-lr-not-a-scope id="unscoped" style="--lr-theme-space-m: 1px"></div>
        <div id="scoped" data-lr-theme-scope style="--lr-theme-space-m: 1px"></div>
        <div id="host-read" style="--lr-theme-color-chart-1: red"></div>
        <app-token-shell id="app"></app-token-shell>
      </div>
    `);
    (tree.querySelector('#app') as AppShell).markup = '<p data-lr-not-a-scope id="inside" style="--lr-theme-color-surface-default: red"></p>';
    tree.append(document.createElementNS('urn:example', 'unstyled'));
    const found = findUnscopedThemeInputs(tree).map((element) => element.id);
    expect(found).to.deep.equal(['unscoped', 'inside']);
    expect(findUnscopedThemeInputs().some((element) => element.id === 'unscoped')).to.equal(true);
  });

  it('observes every attribute that can make an element a scope', () => {
    for (const attribute of ['data-lr-theme', 'data-lr-theme-scope', 'data-lr-design-token-mode', 'data-lr-mode', 'class']) {
      expect(THEME_ATTRIBUTES).to.include(attribute);
    }
  });
});

describe('document token layer: root re-derivation key (Chromium)', () => {
  const KEY = '--_lr-root-inputs';
  const brands = (navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } }).userAgentData?.brands;
  const chromium = !!brands?.some((entry) => entry.brand === 'Chromium');

  it('declares the key on the root in Chromium only and keeps it bounded to live layer inputs', async () => {
    await fixture(html`<lr-layer-probe></lr-layer-probe>`);
    expect(read(document.documentElement, KEY) !== '').to.equal(chromium);
    if (chromium) {
      const keySheet = document.adoptedStyleSheets.find((sheet) =>
        Array.from(sheet.cssRules).some((rule) => rule.cssText.includes(KEY)));
      const cssText = keySheet ? Array.from(keySheet.cssRules).map((rule) => rule.cssText).join('') : '';
      expect(cssText).to.not.include('--_lr-ll-');
      expect(cssText).to.not.include('--lr-theme-size-');
      expect(cssText).to.not.include('--lr-theme-terminal-');
    }
  });

  it('adopts the root key immediately beside a static provider when mutation observation is unavailable', function () {
    if (!chromium) this.skip();
    const frame = document.createElement('iframe'); document.body.append(frame);
    const doc = frame.contentDocument!, view = frame.contentWindow!;
    const observer = Object.getOwnPropertyDescriptor(view, 'MutationObserver');
    try {
      const style = doc.createElement('style'); style.textContent = DOCUMENT_TOKEN_CSS; doc.head.append(style);
      Object.defineProperty(view, 'MutationObserver', { configurable: true, value: undefined });
      adoptLyraTokens(doc);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(view.getComputedStyle(doc.documentElement).getPropertyValue(KEY).trim()).not.to.equal('');
      const initial = view.getComputedStyle(doc.documentElement).getPropertyValue(KEY).trim();
      doc.documentElement.style.setProperty('--lr-theme-space-m', '9px');
      expect(view.getComputedStyle(doc.documentElement).getPropertyValue(KEY).trim()).not.to.equal(initial);
      expect(view.getComputedStyle(doc.body).getPropertyValue('--lr-space-m').trim()).to.equal('9px');
      expect(doc.adoptedStyleSheets.filter(sheet => Array.from(sheet.cssRules)
        .some(rule => rule.cssText.includes(DOCUMENT_TOKEN_SENTINEL))).length).to.equal(0);
    } finally {
      if (observer) Object.defineProperty(view, 'MutationObserver', observer);
      else Reflect.deleteProperty(view, 'MutationObserver');
      frame.remove();
    }
  });

  it('does not allocate a root-change observer when adopting the layer immediately', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const view = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const NativeMutationObserver = view.MutationObserver;
    let constructions = 0;
    class TrackingMutationObserver extends NativeMutationObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        constructions++;
      }
    }
    view.MutationObserver = TrackingMutationObserver;
    try {
      adoptLyraTokens(doc);
      expect(hasLyraTokens(doc)).to.equal(true);
      expect(view.getComputedStyle(doc.documentElement).getPropertyValue(KEY).trim() !== '').to.equal(chromium);
      expect(constructions, 'an immediately adopted key has no deferred work').to.equal(0);
    } finally {
      view.MutationObserver = NativeMutationObserver;
      frame.remove();
    }
  });

  it('changes the key with an input written on the root, and every element inherits it', async () => {
    if (!chromium) return;
    const island = (await fixture(html`<div class="lr-dark"><lr-layer-probe></lr-layer-probe></div>`)) as HTMLElement;
    const probe = await probeIn(island);
    const root = document.documentElement;
    const before = read(root, KEY);
    const islandBefore = read(probe, '--lr-color-brand');
    root.style.setProperty('--lr-theme-color-brand-fill-loud', '#8b008b');
    try {
      expect(read(root, KEY)).to.not.equal(before);
      // Inside the island the outputs keep their own slots; only the key follows the root.
      expect(read(probe, '--lr-color-brand')).to.equal(islandBefore);
      expect(read(probe, KEY)).to.equal(read(root, KEY));
    } finally {
      root.style.removeProperty('--lr-theme-color-brand-fill-loud');
    }
    expect(read(root, KEY)).to.equal(before);
  });

  it('follows a mode switch on the root', async () => {
    if (!chromium) return;
    await fixture(html`<lr-layer-probe></lr-layer-probe>`);
    const root = document.documentElement;
    const before = read(root, KEY);
    root.setAttribute('data-lr-mode', 'dark');
    try {
      expect(read(root, KEY)).to.not.equal(before);
    } finally {
      root.removeAttribute('data-lr-mode');
    }
  });

  for (const [change, write] of [
    ['an input written inline', (root: HTMLElement) => root.style.setProperty('--lr-theme-space-m', '1px')],
    ['a mode switch', (root: HTMLElement) => root.setAttribute('data-lr-mode', 'dark')],
  ] as const) {
    it(`waits for the first change on the root (${change}) before adopting the key beside a static provider`, async () => {
      const frame = document.createElement('iframe');
      document.body.append(frame);
      try {
        const frameDocument = frame.contentDocument!;
        const style = frameDocument.createElement('style');
        style.textContent = DOCUMENT_TOKEN_CSS;
        frameDocument.head.append(style);
        const probe = document.createElement(tag('layer-probe')) as LayerProbe;
        frameDocument.body.append(frameDocument.adoptNode(probe));
        await probe.updateComplete;
        const key = () => frame.contentWindow!.getComputedStyle(frameDocument.documentElement).getPropertyValue(KEY).trim();
        // A late first look on a large page would otherwise restyle every element for the key alone.
        expect(key(), 'no key on the first look').to.equal('');
        expect(frameDocument.adoptedStyleSheets.length, 'nothing adopted beside the static provider').to.equal(0);
        write(frameDocument.documentElement);
        await new Promise((resolve) => setTimeout(resolve));
        expect(key() !== '', 'the key once the root re-derives').to.equal(chromium);
      } finally {
        frame.remove();
      }
    });
  }

  it('ignores non-theming inline style mutations on the root beside a static provider until a custom property is written', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      const style = frameDocument.createElement('style');
      style.textContent = DOCUMENT_TOKEN_CSS;
      frameDocument.head.append(style);
      const probe = document.createElement(tag('layer-probe')) as LayerProbe;
      frameDocument.body.append(frameDocument.adoptNode(probe));
      await probe.updateComplete;
      const key = () => frame.contentWindow!.getComputedStyle(frameDocument.documentElement).getPropertyValue(KEY).trim();
      expect(frameDocument.adoptedStyleSheets.length).to.equal(0);

      // Scroll-lock style writes do not introduce any CSS custom property and must not adopt the key sheet.
      frameDocument.documentElement.style.overflow = 'hidden';
      frameDocument.documentElement.style.paddingInlineEnd = '15px';
      await new Promise((resolve) => setTimeout(resolve));
      expect(frameDocument.adoptedStyleSheets.length, 'non-token style writes keep zero adopted sheets').to.equal(0);
      expect(key()).to.equal('');

      // Writing a theme custom property still activates the key sheet on demand.
      frameDocument.documentElement.style.setProperty('--lr-theme-space-m', '1px');
      await new Promise((resolve) => setTimeout(resolve));
      expect(key() !== '', 'custom property write adopts the key').to.equal(chromium);
    } finally {
      frame.remove();
    }
  });

  it('restores the key after an application replaces adoptedStyleSheets wholesale', async () => {
    if (!chromium) return;
    await fixture(html`<lr-layer-probe></lr-layer-probe>`);
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [];
    try {
      expect(read(document.documentElement, KEY)).to.equal('');
      await fixture(html`<lr-card>Again</lr-card>`);
      expect(read(document.documentElement, KEY)).to.not.equal('');
    } finally {
      document.adoptedStyleSheets = [...new Set([...previous, ...document.adoptedStyleSheets])];
    }
  });
});

describe('document token layer: a removed browsing context', () => {
  it('skips a removed iframe document whose layer arrived through a media-qualified import', async () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const frameDocument = frame.contentDocument!;
    const style = frameDocument.createElement('style');
    const loaded = new Promise<void>((resolve, reject) => {
      style.addEventListener('load', () => resolve(), { once: true });
      style.addEventListener('error', () => reject(new Error('token stylesheet did not load')), { once: true });
    });
    const url = new URL('../styles/tokens-root.css', import.meta.url).href;
    style.textContent = `@import url("${url}") screen;`;
    frameDocument.head.append(style);
    await loaded;
    const probe = frameDocument.createElement(tag('layer-probe')) as LayerProbe;
    frameDocument.body.append(probe);
    await probe.updateComplete;
    adoptLyraTokens(frameDocument);
    expect(hasLyraTokens(frameDocument), 'the import provides the layer').to.equal(true);
    frame.remove();
    expect(frameDocument.defaultView).to.equal(null);
    expect(() => {
      hasLyraTokens(frameDocument);
      adoptLyraTokens(frameDocument);
      probe.setAttribute('data-lr-mode', 'dark');
    }).not.to.throw();
  });

  it('ignores load listeners and pending assigned-slot microtasks after an iframe detaches', async () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const frameDocument = frame.contentDocument!;
    const frameView = frame.contentWindow!;
    const listeners: Array<() => void> = [];
    const originalAdd = frameView.addEventListener.bind(frameView);
    frameView.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'load' && typeof listener === 'function') listeners.push(listener as () => void);
      return originalAdd(type, listener, options);
    }) as typeof frameView.addEventListener;
    Object.defineProperty(frameDocument, 'readyState', { configurable: true, value: 'loading' });

    const host = frameDocument.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    frameDocument.body.append(host);
    const probe = document.createElement(tag('layer-probe')) as LayerProbe;
    host.append(frameDocument.adoptNode(probe));
    // Attach a slot synchronously so assignedSlot resolves if the microtask does not check defaultView.
    shadow.innerHTML = '<section data-lr-theme="dark"><slot></slot></section>';
    frame.remove();
    expect(frameDocument.defaultView).to.equal(null);
    expect(listeners.length).to.equal(1);

    expect(() => {
      for (const listener of listeners) listener();
    }).not.to.throw();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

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
    const rt = createDocumentTokenRuntime(store);
    expect(() => rt.adoptLyraTokens(null as unknown as Document)).not.to.throw();
    expect(() => rt.ensureAlongTrees(document.createElement('div'), { nodeType: 9, defaultView: null } as unknown as Document, { unreadableProvider: false, arrivedLate: false })).not.to.throw();
    const badDoc = mkDoc({ cr: false, fail: true });
    expect(() => rt.adoptLyraTokens(badDoc)).not.to.throw();
    expect(store.documentStates.get(badDoc)?.rootKey).to.equal(null);

    let reqs = 0;
    const pStore = mkStore(DOCUMENT_TOKEN_CSS, () => { reqs += 1; });
    pStore.layerCss = undefined;
    const pRt = createDocumentTokenRuntime(pStore);
    const pHost = hostIn(mkDoc({ cr: false }));
    pRt.ensureLyraTokens(pHost);
    pRt.ensureLyraTokens(pHost);
    expect(reqs).to.be.at.least(2);
  });

  it('evaluates static-sheet ownership, media fallback without matchMedia, carrier cache, and deep/unreadable imports', () => {
    const sent = { style: { getPropertyValue: (n: string) => (n === DOCUMENT_TOKEN_SENTINEL ? DOCUMENT_TOKEN_LAYER_ID : '') }, cssText: ':root{--lr-x:var(--lr-theme-x,1)}' };
    const badImp = { get cssRules(): never { throw new Error('xo'); } };
    const imp = { cssRules: [{ styleSheet: { cssRules: [{ styleSheet: { cssRules: [{ styleSheet: { cssRules: [{ cssText: ':root{--lr-y:var(--lr-theme-y,1)}' }] } }] } }] } }, { styleSheet: badImp }] };
    const oDoc = { defaultView: { matchMedia: undefined } };
    const miss = { disabled: false, ownerNode: { isConnected: true, ownerDocument: oDoc }, media: { mediaText: 'screen' }, cssRules: [{ style: { getPropertyValue: () => '' }, cssText: '' }] };
    const prov = { disabled: false, ownerNode: { isConnected: true, ownerDocument: oDoc }, media: { mediaText: 'screen' }, cssRules: [{ styleSheet: imp }, sent] };
    const store = mkStore();
    const rt = createDocumentTokenRuntime(store);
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
