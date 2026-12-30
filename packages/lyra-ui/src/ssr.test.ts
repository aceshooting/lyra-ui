import { expect } from '@open-wc/testing';
import './components/lr-divider.js';
import { SERVER_TEXTAREA_TEXT } from './internal/server-textarea.js';
import {
  buildLyraSsrStaticSafety,
  deriveLyraSsrStaticSafety,
  diagnoseLyraHydration,
  getLyraSsrMode,
  getLyraSsrStaticSafety,
  LYRA_SSR_CLIENT_RENDER_TAGS,
  LYRA_SSR_RENDER_AND_HYDRATE_TAGS,
  LYRA_SSR_STATIC_SAFETY,
  LYRA_SSR_SUPPORT_MATRIX,
  LYRA_SSR_TAG_CAPABILITIES,
  LyraSsrFallbackRenderer,
  lyraSsrElementRenderers,
  type LyraLitElementRendererConstructor,
} from './ssr.js';

describe('deriveLyraSsrStaticSafety', () => {
  it('classifies a tag with an after-hydration layoutMeasurement capability as hydration-required', () => {
    expect(deriveLyraSsrStaticSafety({ layoutMeasurement: 'after-hydration' })).to.equal(
      'hydration-required',
    );
  });

  it('classifies a tag with a client-only capability as hydration-required', () => {
    expect(deriveLyraSsrStaticSafety({ remoteContent: 'client-only' })).to.equal('hydration-required');
  });

  it('classifies an empty capabilities record as static-safe', () => {
    expect(deriveLyraSsrStaticSafety({})).to.equal('static-safe');
  });
});

describe('buildLyraSsrStaticSafety', () => {
  it('fails a tag with an empty capabilities record and no explicit staticSafety entry', () => {
    const result = buildLyraSsrStaticSafety(['lr-fixture-unaudited'], {}, []);
    expect(result.unaudited).to.deep.equal(['lr-fixture-unaudited']);
    expect(result.classification['lr-fixture-unaudited']).to.equal(undefined);
  });

  it('does not silently default an unaudited tag to static-safe', () => {
    // A tag simply absent from both sources (not even present as `{}` in tagCapabilities) must
    // fail the same way -- there is no implicit default in either shape of "nothing recorded".
    const result = buildLyraSsrStaticSafety(['lr-fixture-unaudited'], { 'lr-fixture-other': {} }, []);
    expect(result.unaudited).to.deep.equal(['lr-fixture-unaudited']);
  });

  it('classifies a tag via its non-empty capabilities record without needing the audited list', () => {
    const result = buildLyraSsrStaticSafety(
      ['lr-fixture-canvas'],
      { 'lr-fixture-canvas': { canvas: 'after-hydration' } },
      [],
    );
    expect(result.unaudited).to.deep.equal([]);
    expect(result.classification['lr-fixture-canvas']).to.equal('hydration-required');
  });

  it('classifies a tag on the audited static-safe list as static-safe', () => {
    const result = buildLyraSsrStaticSafety(['lr-fixture-reviewed'], {}, ['lr-fixture-reviewed']);
    expect(result.unaudited).to.deep.equal([]);
    expect(result.classification['lr-fixture-reviewed']).to.equal('static-safe');
  });

  it('ignores inherited prototype capabilities and safely stores own entries for prototype property names', () => {
    const inheritedCapabilities = Object.create({
      'lr-fixture-inherited': { canvas: 'after-hydration' },
    }) as Readonly<Record<string, { canvas?: 'after-hydration' }>>;
    const inherited = buildLyraSsrStaticSafety(
      ['lr-fixture-inherited', 'toString', 'constructor', '__proto__'],
      inheritedCapabilities,
      [],
    );
    expect(inherited.unaudited).to.deep.equal(['lr-fixture-inherited', 'toString', 'constructor', '__proto__']);
    expect(inherited.classification['toString']).to.equal(undefined);
    expect(inherited.classification['constructor']).to.equal(undefined);
    expect(inherited.classification['__proto__']).to.equal(undefined);

    const ownProto = buildLyraSsrStaticSafety(['__proto__'], {}, ['__proto__']);
    expect(ownProto.unaudited).to.deep.equal([]);
    expect(Object.hasOwn(ownProto.classification, '__proto__')).to.equal(true);
    expect(ownProto.classification['__proto__']).to.equal('static-safe');
  });
});

describe('LYRA_SSR_STATIC_SAFETY', () => {
  it('classifies every render-and-hydrate tag with no gap', () => {
    const missing = LYRA_SSR_RENDER_AND_HYDRATE_TAGS.filter(
      (tagName) => LYRA_SSR_STATIC_SAFETY[tagName] === undefined,
    );
    expect(missing).to.deep.equal([]);
  });

  it('records the full static-safe / hydration-required split', () => {
    // A change to this split is expected as components are reviewed; update the two counts
    // together with the LYRA_SSR_TAG_CAPABILITIES / LYRA_SSR_AUDITED_STATIC_SAFE_TAGS edit that
    // caused it, never in isolation.
    const values = Object.values(LYRA_SSR_STATIC_SAFETY);
    const staticSafeCount = values.filter((value) => value === 'static-safe').length;
    const hydrationRequiredCount = values.filter((value) => value === 'hydration-required').length;
    expect(staticSafeCount).to.equal(237);
    expect(hydrationRequiredCount).to.equal(128);
    expect(staticSafeCount + hydrationRequiredCount).to.equal(LYRA_SSR_RENDER_AND_HYDRATE_TAGS.length);
  });

  it('renders the data view shell before its chart layout settles and server-renders the 5 promoted tags', () => {
    expect(getLyraSsrMode('lr-data-view')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-data-view')).to.equal('hydration-required');
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-data-view']).to.deep.equal({
      layoutMeasurement: 'after-hydration',
      observers: 'after-hydration',
    });
    for (const tagName of ['lr-export-button', 'lr-source-picker']) {
      expect(getLyraSsrMode(tagName), tagName).to.equal('render-and-hydrate');
      expect(getLyraSsrStaticSafety(tagName), tagName).to.equal('static-safe');
    }
    for (const tagName of ['lr-page-rail', 'lr-video', 'lr-word-cloud']) {
      expect(getLyraSsrMode(tagName), tagName).to.equal('render-and-hydrate');
      expect(getLyraSsrStaticSafety(tagName), tagName).to.equal('hydration-required');
    }
  });

  it('classifies document loading and slot or section discovery separately from computed markup', () => {
    for (const name of ['lr-openapi-viewer', 'lr-description-list', 'lr-section-nav']) {
      expect(getLyraSsrMode(name), name).to.equal('render-and-hydrate');
      expect(getLyraSsrStaticSafety(name), name).to.equal('hydration-required');
    }
    for (const name of ['lr-format-duration', 'lr-duration-input', 'lr-recurrence-input', 'lr-notification-list', 'lr-tile-map']) {
      expect(getLyraSsrMode(name), name).to.equal('render-and-hydrate');
      expect(getLyraSsrStaticSafety(name), name).to.equal('static-safe');
    }
  });

  it('renders the image editor controls on the server and paints its canvas after hydration', () => {
    expect(getLyraSsrMode('lr-image-editor')).to.equal('render-and-hydrate');
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-image-editor']).to.deep.equal({ canvas: 'after-hydration' });
    expect(getLyraSsrStaticSafety('lr-image-editor')).to.equal('hydration-required');
  });

  it('classifies the step, counter, lightbox item and number ticker additions', () => {
    for (const tagName of ['lr-counter', 'lr-lightbox-item']) {
      expect(getLyraSsrStaticSafety(tagName)).to.equal('static-safe');
    }
    for (const tagName of ['lr-step', 'lr-number-ticker']) {
      expect(getLyraSsrStaticSafety(tagName)).to.equal('hydration-required');
    }
  });

  it('classifies the currency picker as static-safe server-rendered form content', () => {
    expect(getLyraSsrMode('lr-currency-picker')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-currency-picker')).to.equal('static-safe');
  });

  it('classifies the country, time-zone and unit pickers as static-safe server content', () => {
    for (const tagName of ['lr-country-picker', 'lr-time-zone-picker', 'lr-unit-picker']) {
      expect(getLyraSsrMode(tagName)).to.equal('render-and-hydrate');
      expect(getLyraSsrStaticSafety(tagName)).to.equal('static-safe');
      expect(new Set<string>(LYRA_SSR_CLIENT_RENDER_TAGS).has(tagName)).to.equal(false);
    }
  });

  it('retains the canonical GeoJSON remote-content contract without the retired tag', () => {
    expect('lr-geojson-view' in LYRA_SSR_TAG_CAPABILITIES).to.equal(false);
    expect(new Set<string>(LYRA_SSR_RENDER_AND_HYDRATE_TAGS).has('lr-geojson-view')).to.equal(false);
    expect(getLyraSsrMode('lr-geojson-view')).to.equal(undefined);
    expect(getLyraSsrStaticSafety('lr-geojson-view')).to.equal(undefined);
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-geojson-viewer']).to.deep.equal({
      remoteContent: 'client-only',
    });
    expect(getLyraSsrMode('lr-geojson-viewer')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-geojson-viewer')).to.equal('hydration-required');
  });

  it('classifies the model viewer as hydration-required for its WebGL canvas and fetched model', () => {
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-model-viewer']).to.deep.equal({
      canvas: 'after-hydration',
      remoteContent: 'client-only',
    });
    expect(getLyraSsrMode('lr-model-viewer')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-model-viewer')).to.equal('hydration-required');
  });

  it('classifies host-owned agent state with complete server-rendered content as static-safe', () => {
    for (const name of [
      'lr-agent-question', 'lr-background-runs', 'lr-budget-meter',
      'lr-connector-manager', 'lr-permission-grant', 'lr-permission-rules', 'lr-research-progress',
    ]) {
      expect(getLyraSsrStaticSafety(name), name).to.equal('static-safe');
    }
    expect(getLyraSsrStaticSafety('lr-change-review')).to.equal('hydration-required');
  });

  it('classifies the disclosure component lr-details as static-safe', () => {
    expect(getLyraSsrStaticSafety('lr-details')).to.equal('static-safe');
  });

  it('classifies the proportional time strip and its native data disclosure as static-safe', () => {
    expect(getLyraSsrMode('lr-time-strip')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-time-strip')).to.equal('static-safe');
  });

  it('classifies the host-supplied pivot grid as static-safe server content', () => {
    expect(getLyraSsrMode('lr-pivot-table')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-pivot-table')).to.equal('static-safe');
  });

  it('classifies the period picker as static-safe server-rendered navigation', () => {
    expect(getLyraSsrMode('lr-period-picker')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-period-picker')).to.equal('static-safe');
  });

  it('classifies the inactive element picker as static-safe server-rendered markup', () => {
    expect(getLyraSsrMode('lr-element-picker')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-element-picker')).to.equal('static-safe');
  });

  it('classifies a canvas-painted chart as hydration-required', () => {
    expect(getLyraSsrStaticSafety('lr-chart')).to.equal('hydration-required');
  });

  it('keeps map anchors server-renderable while requiring hydrated map placement', () => {
    expect(getLyraSsrMode('lr-map-anchor')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-map-anchor')).to.equal('hydration-required');
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-map-anchor']).to.deep.equal({
      layoutMeasurement: 'after-hydration',
    });
  });

  it('classifies the WebGL-backed lr-chart-3d as hydration-required while its data table stays server-rendered', () => {
    expect(getLyraSsrMode('lr-chart-3d')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-chart-3d')).to.equal('hydration-required');
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-chart-3d']).to.deep.equal({ canvas: 'after-hydration' });
  });

  it('classifies the SVG fit-layout chart lr-lite-chart as hydration-required for its ResizeObserver-measured geometry, not canvas', () => {
    expect(getLyraSsrStaticSafety('lr-lite-chart')).to.equal('hydration-required');
    expect(LYRA_SSR_TAG_CAPABILITIES['lr-lite-chart']).to.deep.equal({
      layoutMeasurement: 'after-hydration',
      observers: 'after-hydration',
    });
  });

  it('returns undefined for a client-render tag, which carries no separate classification', () => {
    expect(LYRA_SSR_CLIENT_RENDER_TAGS).to.include('lr-tree');
    expect(getLyraSsrStaticSafety('lr-tree')).to.equal(undefined);
  });

  it('classifies the promoted combined date and time field as render-and-hydrate static-safe', () => {
    expect(getLyraSsrMode('lr-date-time-input')).to.equal('render-and-hydrate');
    expect(getLyraSsrStaticSafety('lr-date-time-input')).to.equal('static-safe');
  });

  it('returns undefined for a name that is not a Lyra tag at all', () => {
    expect(getLyraSsrStaticSafety('div')).to.equal(undefined);
    for (const key of ['toString', 'constructor', 'valueOf', '__proto__', 'hasOwnProperty']) {
      expect(getLyraSsrStaticSafety(key), key).to.equal(undefined);
    }
  });

  it('is exposed on LYRA_SSR_SUPPORT_MATRIX.declarativeShadowDom.staticSafety', () => {
    expect(LYRA_SSR_SUPPORT_MATRIX.declarativeShadowDom.staticSafety).to.equal(LYRA_SSR_STATIC_SAFETY);
  });
});

describe('diagnoseLyraHydration', () => {
  it('includes a foreign element root and consults its owner custom-element registry', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const foreignWindow = iframe.contentWindow!;
      const foreignDocument = iframe.contentDocument!;
      const ForeignHTMLElement = (
        foreignWindow as unknown as { HTMLElement: typeof HTMLElement }
      ).HTMLElement;
      class ForeignLyraButton extends ForeignHTMLElement {
        readonly updateComplete = Promise.resolve();

        constructor() {
          super();
          this.attachShadow({ mode: 'open' });
        }
      }
      foreignWindow.customElements.define('lr-button', ForeignLyraButton);
      const root = foreignDocument.createElement('lr-button');
      foreignDocument.body.append(root);

      const diagnostics = await diagnoseLyraHydration(root);

      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-button');
      expect(diagnostics[0]?.status).to.equal('ready');
      expect(diagnostics[0]?.element === root).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('reports no element of another namespace', async () => {
    const root = document.createElement('div');
    root.append(document.createElementNS('http://www.w3.org/2000/svg', 'lr-button'));
    expect(await diagnoseLyraHydration(root)).to.deep.equal([]);
  });

  it('reads a form whose controls are named querySelectorAll and shadowRoot', async () => {
    const form = document.createElement('form');
    form.innerHTML = '<input name="querySelectorAll"><input name="shadowRoot"><input name="shadowRoot"><lr-button>Save</lr-button>';
    document.body.append(form);
    try {
      expect((await diagnoseLyraHydration(form)).map(({ tag }) => tag)).to.deep.equal(['lr-button']);
    } finally {
      form.remove();
    }
  });

  it('does not borrow the ambient registry for an inert foreign owner document', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const inertDocument = iframe.contentDocument!.implementation.createHTMLDocument('inert');
    const root = inertDocument.createElement('lr-button');
    const descriptor = Object.getOwnPropertyDescriptor(customElements, 'get');
    const nativeGet = customElements.get;
    Object.defineProperty(customElements, 'get', {
      configurable: true,
      value(name: string) {
        if (name === 'lr-button') return class AmbientOnlyDefinition extends HTMLElement {};
        return nativeGet.call(customElements, name);
      },
    });

    try {
      const diagnostics = await diagnoseLyraHydration(root);
      expect(inertDocument.defaultView).to.equal(null);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.status).to.equal('unregistered');
    } finally {
      if (descriptor) Object.defineProperty(customElements, 'get', descriptor);
      else Reflect.deleteProperty(customElements, 'get');
      iframe.remove();
    }
  });

  it('does not await the first connection of a detached Lyra host', async () => {
    const fragment = document.createDocumentFragment();
    fragment.append(document.createElement('lr-divider'));
    expect((await diagnoseLyraHydration(fragment)).map(entry => entry.status)).to.deep.equal(['missing-shadow-root']);
  });

  it('reports an unavailable first update when a detached host already has server markup', async () => {
    const divider = document.createElement('lr-divider');
    divider.attachShadow({ mode: 'open' }).textContent = 'Served';
    const [diagnostic] = await diagnoseLyraHydration(divider);
    expect(diagnostic?.status).to.equal('update-failed');
    expect((diagnostic?.error as DOMException).name).to.equal('InvalidStateError');
    expect(divider.shadowRoot?.textContent).to.equal('Served');
  });

  it('reports an unavailable first update for an un-upgraded detached Declarative Shadow DOM host', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      const iframeWin = iframe.contentWindow! as Window & typeof globalThis;
      const container = iframeDoc.createElement('div');
      if (typeof container.setHTMLUnsafe === 'function') {
        container.setHTMLUnsafe('<lr-badge><template shadowrootmode="open">Served DSD</template></lr-badge>');
      } else {
        container.innerHTML = '<lr-badge></lr-badge>';
        container.firstElementChild!.attachShadow({ mode: 'open' }).textContent = 'Served DSD';
      }
      const host = container.firstElementChild!;
      iframeWin.customElements.define('lr-badge', class extends iframeWin.HTMLElement {});
      expect(host instanceof iframeWin.customElements.get('lr-badge')!).to.equal(false);
      expect(host.shadowRoot?.textContent).to.equal('Served DSD');
      const [diagnostic] = await diagnoseLyraHydration(container);
      expect(diagnostic?.tag).to.equal('lr-badge');
      expect(diagnostic?.status).to.equal('update-failed');
      expect((diagnostic?.error as DOMException).name).to.equal('InvalidStateError');
    } finally {
      iframe.remove();
    }
  });

  it('keeps a globally created host registered in an empty scope', async () => {
    const { container, cleanup } = withContainer();
    try {
      const shadow = container.attachShadow({ mode: 'open' });
      Object.defineProperty(shadow, 'customElementRegistry', { value: { get: () => undefined } });
      const divider = document.createElement('lr-divider');
      Object.defineProperty(divider, 'customElementRegistry', { value: customElements });
      shadow.append(divider);
      expect((await diagnoseLyraHydration(shadow)).map(entry => entry.status)).to.deep.equal(['ready']);
    } finally { cleanup(); }
  });

  it('consults a shadow root scoped customElementRegistry when diagnosing upgraded hosts', async () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const scopedElement = document.createElement('lr-chart');
    // Simulate an engine that only exposes the registry on the root.
    Object.defineProperty(scopedElement, 'customElementRegistry', { value: undefined });
    scopedElement.attachShadow({ mode: 'open' });
    let updateAwaited = false;
    Object.defineProperty(scopedElement, 'updateComplete', {
      configurable: true,
      value: Promise.resolve().then(() => {
        updateAwaited = true;
      }),
    });
    shadow.append(scopedElement);
    const scopedCtor = class extends HTMLElement {};
    const scopedRegistry = {
      get: (name: string) => (name === 'lr-chart' ? scopedCtor : undefined),
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: scopedRegistry,
    });
    document.body.append(host);
    try {
      expect(customElements.get('lr-chart')).to.equal(undefined);
      const diagnostics = await diagnoseLyraHydration(host);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-chart');
      expect(diagnostics[0]?.status).to.equal('ready');
      expect(updateAwaited).to.equal(true);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      host.remove();
    }
  });

  // --- Fixture custom elements for the status-branch tests below. Each tag is registered exactly
  // once at module scope (a `CustomElementRegistry` rejects a second `define()` for the same
  // name); every test that needs an instance creates a fresh element from the already-registered
  // constructor rather than redefining the tag.

  // Render-and-hydrate tag (not in LYRA_SSR_CLIENT_RENDER_REASONS), shadow root attached, resolved
  // updateComplete -> exercises the neutral 'ready' status.
  customElements.define(
    'lr-badge',
    class extends HTMLElement {
      readonly updateComplete = Promise.resolve();

      constructor() {
        super();
        this.attachShadow({ mode: 'open' });
      }
    },
  );

  // Client-render tag (present in LYRA_SSR_CLIENT_RENDER_REASONS), shadow root attached, resolved
  // updateComplete -> exercises the same neutral 'ready' status; `mode` distinguishes the tier.
  customElements.define(
    'lr-tree',
    class extends HTMLElement {
      readonly updateComplete = Promise.resolve();

      constructor() {
        super();
        this.attachShadow({ mode: 'open' });
      }
    },
  );

  // Registered, resolved updateComplete, but no shadow root -> 'missing-shadow-root'.
  customElements.define(
    'lr-chip',
    class extends HTMLElement {
      readonly updateComplete = Promise.resolve();
    },
  );

  // Registered, shadow root attached, updateComplete rejects -> 'update-failed' (async branch).
  customElements.define(
    'lr-card',
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' });
      }

      get updateComplete(): Promise<unknown> {
        return Promise.reject(new Error('synthetic card update failure'));
      }
    },
  );

  // Registered, shadow root attached, accessing updateComplete throws synchronously ->
  // 'update-failed' (synchronous-throw branch).
  customElements.define(
    'lr-callout',
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' });
      }

      get updateComplete(): Promise<unknown> {
        throw new Error('synthetic callout synchronous failure');
      }
    },
  );

  function withContainer(): { container: HTMLDivElement; cleanup: () => void } {
    const container = document.createElement('div');
    document.body.append(container);
    return { container, cleanup: () => container.remove() };
  }

  it('reports unregistered for a candidate tag with no custom element definition', async () => {
    expect(customElements.get('lr-avatar')).to.equal(undefined);
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-avatar'));
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-avatar');
      expect(diagnostics[0]?.mode).to.equal(getLyraSsrMode('lr-avatar'));
      expect(diagnostics[0]?.status).to.equal('unregistered');
      expect(diagnostics[0]?.error).to.equal(undefined);
    } finally {
      cleanup();
    }
  });

  it('reports ready, not observed hydration, for a fresh render-and-hydrate client instance', async () => {
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-badge'));
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-badge');
      expect(diagnostics[0]?.mode).to.equal('render-and-hydrate');
      expect(diagnostics[0]?.status).to.equal('ready');
    } finally {
      cleanup();
    }
  });

  it('reports ready for a registered client-render tag and keeps its mode separate', async () => {
    expect(LYRA_SSR_CLIENT_RENDER_TAGS).to.include('lr-tree');
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-tree'));
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-tree');
      expect(diagnostics[0]?.mode).to.equal('client-render');
      expect(diagnostics[0]?.status).to.equal('ready');
    } finally {
      cleanup();
    }
  });

  it('reports missing-shadow-root for a registered element with no shadow root', async () => {
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-chip'));
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-chip');
      expect(diagnostics[0]?.status).to.equal('missing-shadow-root');
    } finally {
      cleanup();
    }
  });

  it('reports update-failed with the rejection reason when updateComplete rejects', async () => {
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-card'));
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-card');
      expect(diagnostics[0]?.status).to.equal('update-failed');
      expect(diagnostics[0]?.error).to.be.an('error');
      expect((diagnostics[0]?.error as Error).message).to.equal('synthetic card update failure');
    } finally {
      cleanup();
    }
  });

  it('reports update-failed when reading updateComplete throws synchronously', async () => {
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-callout'));
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-callout');
      expect(diagnostics[0]?.status).to.equal('update-failed');
      expect(diagnostics[0]?.error).to.be.an('error');
      expect((diagnostics[0]?.error as Error).message).to.equal('synthetic callout synchronous failure');
    } finally {
      cleanup();
    }
  });

  it('does not read a rejecting updateComplete on a detached host whose first update is blocked', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent): void => {
      event.preventDefault();
      unhandled.push(event.reason);
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    try {
      const detached = document.createElement('lr-card') as HTMLElement & { hasUpdated?: boolean };
      detached.hasUpdated = false;
      const diagnostics = await diagnoseLyraHydration(detached);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-card');
      expect(diagnostics[0]?.status).to.equal('update-failed');
      expect(diagnostics[0]?.error).to.be.instanceOf(DOMException);
      expect((diagnostics[0]?.error as DOMException).name).to.equal('InvalidStateError');
      expect(unhandled).to.deep.equal([]);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });

  it('limits candidates to descendants when the root itself is not a matching element', async () => {
    const { container, cleanup } = withContainer();
    try {
      container.append(document.createElement('lr-badge'));
      // The container is a plain <div>: it has a localName (so it is a structural candidate
      // before filtering) but is not itself a Lyra tag, so only its descendant is reported.
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.equal(1);
      expect(diagnostics[0]?.tag).to.equal('lr-badge');
      expect(diagnostics.some((d) => d.element === container)).to.equal(false);
    } finally {
      cleanup();
    }
  });

  it('discovers Lyra hosts recursively through nested open shadow roots without duplicates', async () => {
    const { container, cleanup } = withContainer();
    try {
      const shell = document.createElement('div');
      const shellRoot = shell.attachShadow({ mode: 'open' });
      const badge = document.createElement('lr-badge');
      const radio = document.createElement('lr-tree');
      badge.shadowRoot!.append(radio);
      shellRoot.append(badge);
      container.append(shell);

      const diagnostics = await diagnoseLyraHydration(container);

      expect(diagnostics.map(({ tag }) => tag)).to.deep.equal(['lr-badge', 'lr-tree']);
      expect(new Set(diagnostics.map(({ element }) => element)).size).to.equal(diagnostics.length);
    } finally {
      cleanup();
    }
  });

  it('visits a redundantly exposed open root once', async () => {
    const { container, cleanup } = withContainer();
    const sharedRoot = document.createDocumentFragment();
    sharedRoot.append(document.createElement('lr-badge'));
    const first = document.createElement('div');
    const second = document.createElement('div');
    Object.defineProperty(first, 'shadowRoot', { configurable: true, value: sharedRoot });
    Object.defineProperty(second, 'shadowRoot', { configurable: true, value: sharedRoot });
    container.append(first, second);

    try {
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.map(({ tag }) => tag)).to.deep.equal(['lr-badge']);
    } finally {
      cleanup();
    }
  });

  it('accepts a detached DocumentFragment root, which has no localName of its own', async () => {
    const fragment = document.createDocumentFragment();
    fragment.append(document.createElement('lr-badge'));

    const diagnostics = await diagnoseLyraHydration(fragment);

    expect(diagnostics.length).to.equal(1);
    expect(diagnostics[0]?.tag).to.equal('lr-badge');
    expect(diagnostics[0]?.status).to.equal('ready');
  });

  it('defaults to the ambient document when no root argument is given', async () => {
    const element = document.createElement('lr-badge');
    document.body.append(element);
    try {
      const diagnostics = await diagnoseLyraHydration();
      const own = diagnostics.find((d) => d.element === element);
      expect(own).to.not.equal(undefined);
      expect(own?.tag).to.equal('lr-badge');
      expect(own?.status).to.equal('ready');
    } finally {
      element.remove();
    }
  });
});

describe('LyraSsrFallbackRenderer', () => {
  it('matches only tags declared in the client-render tier', () => {
    const clientRenderTag = LYRA_SSR_CLIENT_RENDER_TAGS[0];
    expect(clientRenderTag).to.be.a('string');
    expect(
      LyraSsrFallbackRenderer.matchesClass(
        class {} as unknown as CustomElementConstructor,
        clientRenderTag!,
        new Map(),
      ),
    ).to.equal(true);
    expect(
      LyraSsrFallbackRenderer.matchesClass(class {} as unknown as CustomElementConstructor, 'lr-badge', new Map()),
    ).to.equal(false);
  });

  it('has no-op connectedCallback, attributeChangedCallback, and setProperty hooks', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    expect(renderer.connectedCallback()).to.equal(undefined);
    expect(renderer.attributeChangedCallback('checked', null, 'true')).to.equal(undefined);
    expect(renderer.setProperty('checked', true)).to.equal(undefined);
  });

  it('opens a shadow root and renders nothing for either shadow or light DOM', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    expect(renderer.shadowRootOptions).to.deep.equal({ mode: 'open' });
    expect(renderer.renderShadow({})).to.equal(undefined);
    expect(renderer.renderLight({})).to.equal(undefined);
  });

  it('stores attribute names lowercased and renders a bare name for an empty-string value', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    renderer.setAttribute('CHECKED', '');
    expect(renderer.renderAttributes()).to.deep.equal([' checked']);
  });

  it('escapes &, ", <, and > when rendering a non-empty attribute value', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    renderer.setAttribute('data-label', `a&b"c<d>e`);
    expect(renderer.renderAttributes()).to.deep.equal([' data-label="a&amp;b&quot;c&lt;d&gt;e"']);
  });

  it('escapes a single quote so the value is safe in either attribute quoting', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    renderer.setAttribute('data-label', `it's`);
    expect(renderer.renderAttributes()).to.deep.equal([' data-label="it&#39;s"']);
  });

  it('renders every set attribute, in insertion order', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    renderer.setAttribute('Value', 'a');
    renderer.setAttribute('Disabled', '');
    expect(renderer.renderAttributes()).to.deep.equal([' value="a"', ' disabled']);
  });

  it('exposes an inert per-instance element placeholder for event-target stack balancing', () => {
    const first = new LyraSsrFallbackRenderer('lr-tree');
    const second = new LyraSsrFallbackRenderer('lr-tree');
    expect(typeof first.element.getRootNode).to.equal('function');
    expect(first.element.getRootNode() === undefined).to.equal(true);
    expect(first.element === second.element).to.equal(false);
  });

  it('delegates the server event path through its placeholder when no DOM shim is installed', () => {
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    const placeholder = renderer.element as unknown as {
      __eventTargetParent?: unknown;
      __captureEventListeners: Map<string, unknown>;
      __eventListeners: Map<string, unknown>;
      __resolveFullEventPath(): unknown[];
    };
    const parent = { __resolveFullEventPath: (): unknown[] => [parent, 'root'] };
    expect(placeholder.__resolveFullEventPath().length).to.equal(1);
    placeholder.__eventTargetParent = parent;
    const path = placeholder.__resolveFullEventPath();
    expect(path.length).to.equal(3);
    expect(path[0] === placeholder && path[1] === parent && path[2] === 'root').to.equal(true);
    expect(placeholder.__eventListeners.size + placeholder.__captureEventListeners.size).to.equal(0);
  });

  it('pops itself from customElementHostStack in renderShadow without disturbing unrelated hosts', () => {
    const outer = { tagName: 'lr-outer' };
    const renderer = new LyraSsrFallbackRenderer('lr-tree');
    const hostStack: unknown[] = [outer, renderer];

    expect(renderer.renderShadow({ customElementHostStack: hostStack })).to.equal(undefined);
    expect(hostStack.length).to.equal(1);
    expect(hostStack[0] === outer).to.equal(true);

    // Calling renderShadow again when another host is on top leaves that host intact.
    expect(renderer.renderShadow({ customElementHostStack: hostStack })).to.equal(undefined);
    expect(hostStack.length).to.equal(1);
    expect(hostStack[0] === outer).to.equal(true);
  });
});

describe('lyraSsrElementRenderers', () => {
  class FakeLitElementRenderer {
    readonly tagName: string;
    connectedCallCount = 0;
    element?: unknown;

    constructor(tagName: string) {
      this.tagName = tagName;
    }

    connectedCallback(): void {
      this.connectedCallCount += 1;
    }

    static matchesClass(): boolean {
      return true;
    }
  }

  function buildRenderers(): readonly [
    typeof LyraSsrFallbackRenderer,
    new (tagName: string) => FakeLitElementRenderer,
  ] {
    const [FallbackRenderer, RenderAndHydrateRenderer] = lyraSsrElementRenderers(
      FakeLitElementRenderer as unknown as LyraLitElementRendererConstructor,
    );
    return [FallbackRenderer, RenderAndHydrateRenderer as unknown as new (tagName: string) => FakeLitElementRenderer];
  }

  it('returns the shared fallback renderer unchanged', () => {
    const [FallbackRenderer] = buildRenderers();
    expect(FallbackRenderer).to.equal(LyraSsrFallbackRenderer);
  });

  it('fills in missing children/childNodes/query methods/closest/style before delegating to the parent', () => {
    const [, RenderAndHydrateRenderer] = buildRenderers();
    const instance = new RenderAndHydrateRenderer('lr-badge');
    const element: Record<string, unknown> = {};
    instance.element = element;

    instance.connectedCallback();

    expect(instance.connectedCallCount).to.equal(1);
    expect(element['children']).to.deep.equal([]);
    expect(element['childNodes']).to.deep.equal([]);
    expect((element['querySelector'] as () => unknown)()).to.equal(null);
    expect((element['querySelectorAll'] as () => unknown)()).to.deep.equal([]);
    expect((element['closest'] as () => unknown)()).to.equal(null);
    const style = element['style'] as {
      getPropertyValue(): string;
      removeProperty(): string;
      setProperty(): unknown;
    };
    expect(style.getPropertyValue()).to.equal('');
    expect(style.removeProperty()).to.equal('');
    expect(style.setProperty()).to.equal(undefined);
  });

  it('still invokes the parent connectedCallback and skips prep entirely when there is no element', () => {
    const [, RenderAndHydrateRenderer] = buildRenderers();
    const instance = new RenderAndHydrateRenderer('lr-badge');

    instance.connectedCallback();

    expect(instance.connectedCallCount).to.equal(1);
    expect(instance.element).to.equal(undefined);
  });

  it('does not overwrite existing children, methods, or style already present on the element', () => {
    const [, RenderAndHydrateRenderer] = buildRenderers();
    const instance = new RenderAndHydrateRenderer('lr-badge');
    const realChildren = [1, 2, 3];
    const realQuerySelector = () => 'real';
    const realStyle = { getPropertyValue: () => 'real-value' };
    instance.element = {
      children: realChildren,
      querySelector: realQuerySelector,
      style: realStyle,
    };

    instance.connectedCallback();

    const element = instance.element as Record<string, unknown>;
    expect(element['children']).to.equal(realChildren);
    expect(element['querySelector']).to.equal(realQuerySelector);
    expect(element['style']).to.equal(realStyle);
    // Properties that were absent are still filled in alongside the preserved ones.
    expect(element['childNodes']).to.deep.equal([]);
    expect((element['closest'] as () => unknown)()).to.equal(null);
  });

  it('populates multiple textareas when SERVER_TEXTAREA_TEXT returns an array', () => {
    class ShadowLitRenderer extends FakeLitElementRenderer {
      renderShadow(): Iterable<string> {
        return ['<textarea id="a"></textarea><textarea id="b"></textarea><textarea id="c"></textarea>'];
      }
    }
    const [, RenderAndHydrateRenderer] = lyraSsrElementRenderers(
      ShadowLitRenderer as unknown as LyraLitElementRendererConstructor,
    );
    const instance = new (RenderAndHydrateRenderer as unknown as new (tag: string) => ShadowLitRenderer)('lr-prompt-studio');
    instance.element = {
      [SERVER_TEXTAREA_TEXT]: () => ['\nFirst', '', 'Third & <tag>'],
    };
    const rendered = [...(instance.renderShadow() as Iterable<string>)].join('');
    expect(rendered).to.equal(
      '<textarea id="a">\n\nFirst</textarea><textarea id="b"></textarea><textarea id="c">Third &amp; &lt;tag&gt;</textarea>',
    );
  });
});

it('answers the event protocol from its placeholder without a DOM shim', () => {
  const placeholder = new LyraSsrFallbackRenderer('lr-tree').element as unknown as {
    __host?: { __shadowRoot?: unknown };
    dispatchEvent(event: Event): boolean;
    getRootNode(): unknown;
  };
  placeholder.__host = { __shadowRoot: 'root' };
  expect(placeholder.dispatchEvent(new Event('ping'))).to.equal(true);
  expect(placeholder.getRootNode() === 'root').to.equal(true);
});
