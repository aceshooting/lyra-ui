import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { expectDeprecatedUsage } from '../../../../test/expected-deprecations.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import {
  createMermaidDiagramRenderer,
  detectDiagramFormat,
  DiagramLimitError,
  DiagramSyntaxError,
  getDiagramRenderer,
  registerDiagramRenderer,
  unregisterDiagramRenderer,
  type LyraDiagramRenderContext,
} from './diagram-renderer.js';
import type { LyraDiagramViewer } from './diagram-viewer.class.js';
import '../../lr-diagram-viewer.js';

// `showToolbar` is the deprecated inverse of `withoutToolbar`.
expectDeprecatedUsage('lr-diagram-viewer', 'property', 'showToolbar');

const SAMPLE_FLOWCHART = `%% Sample workflow
flowchart TD
  A[Start] --> B{Ready?}
  B -->|Yes| C(Run Task)
  B -.->|Wait| D["Queued (Later)"]
  C ==> E[Done]
  D --- E
  E -- Retry --> A
  A --> A`;

const SAMPLE_SEQUENCE = `%% Sample sequence
sequenceDiagram
  participant C as Client
  actor S as Server
  C->>S: Request
  S-->>C: Response
  C->S: Ping
  S-->C: Pong
  C->>C: Refresh`;

async function waitLoaded(el: LyraDiagramViewer): Promise<void> {
  await waitUntil(() => el.getSanitizedSvg() !== null, 'diagram should render sanitized SVG');
  await el.updateComplete;
}

async function waitError(el: LyraDiagramViewer): Promise<void> {
  await waitUntil(
    () => el.shadowRoot?.querySelector('[part="error"]') !== null,
    'diagram should enter error state',
  );
  await el.updateComplete;
}

describe('<lr-diagram-viewer>', () => {
  afterEach(() => {
    unregisterDiagramRenderer('mermaid');
    unregisterDiagramRenderer('flowchart');
    unregisterDiagramRenderer('sequence');
    __setDompurifyImporterForTesting(undefined);
  });

  it('renders an accessible empty state with disabled toolbar actions by default', async () => {
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
    await el.updateComplete;

    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]');
    const zoomIn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]');
    const sourceToggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-toggle"]');
    const copyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]');

    expect(empty?.textContent?.trim()).to.equal('No diagram to display.');
    expect(base?.getAttribute('role')).to.equal('region');
    expect(base?.getAttribute('aria-label')).to.equal('Diagram viewer');
    expect(el.getSanitizedSvg()).to.equal(null);
    expect(zoomIn?.disabled).to.equal(true);
    expect(sourceToggle?.disabled).to.equal(true);
    expect(copyBtn?.disabled).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('renders built-in peer-free flowcharts across directions, shapes, edge kinds, and cycles', async () => {
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
    const loadPromise = oneEvent(el, 'lr-load');
    el.code = SAMPLE_FLOWCHART;
    const loadEvent = (await loadPromise) as CustomEvent<{ readonly format: string }>;
    await el.updateComplete;

    expect(loadEvent.detail.format).to.equal('flowchart');
    expect(Object.isFrozen(loadEvent.detail)).to.equal(true);

    const svgText = el.getSanitizedSvg() ?? '';
    const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"] svg');
    expect(svgEl?.tagName.toLowerCase()).to.equal('svg');
    expect(svgText).to.include('Start');
    expect(svgText).to.include('Ready?');
    expect(svgText).to.include('Run Task');
    expect(svgText).to.include('Queued (Later)');
    expect(svgText).to.include('Yes');
    expect(svgText).to.include('Retry');
    expect(svgEl?.querySelectorAll('polygon').length).to.be.greaterThan(0);
    await expect(el).to.be.accessible();

    // Horizontal (LR), reversed (BT / RL), chained edges, semicolons, quoted edges inside labels, standalone node, and long label
    const longLabel = 'Very long node label '.repeat(8);
    for (const code of [
      `flowchart LR\n  A["One --> (a; b)"] --> B('Two') -->|Next| C{Three}; D["${longLabel}"]\n  C -. label .-> A\n  B == fast  ==> C`,
      'graph RL\n  First[First] --> Second[Second]\n  Second --> First',
      'flowchart BT\n  Bottom[Bottom] --> Top[Top]',
    ]) {
      const nextLoad = oneEvent(el, 'lr-load');
      el.code = code;
      await nextLoad;
      expect(el.getSanitizedSvg()?.includes('<svg')).to.equal(true);
    }

    for (const badCode of [
      'flowchart LR\n  A -->| B',
      'flowchart LR\n  A -->|| C',
      'flowchart LR\n  A -- > B',
      'flowchart LR\n  A -- bad-label',
      'flowchart LR\n  A -- unclosed',
    ]) {
      const errEvent = oneEvent(el, 'lr-render-error');
      el.code = badCode;
      await errEvent;
    }

    // Explicit format="flowchart" without header and pure cycle
    el.format = 'flowchart';
    const cycleLoad = oneEvent(el, 'lr-load');
    el.code = 'A[Alpha] --> B[Beta]\nB --> A\nC[Gamma] --> D[Delta]\nD --> C';
    await cycleLoad;
    expect(el.getSanitizedSvg()?.includes('Alpha')).to.equal(true);
  });

  it('renders built-in peer-free sequence diagrams including participants, arrows, and self-calls', async () => {
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
    const loadPromise = oneEvent(el, 'lr-load');
    el.code = SAMPLE_SEQUENCE;
    const loadEvent = (await loadPromise) as CustomEvent<{ readonly format: string }>;
    await el.updateComplete;

    expect(loadEvent.detail.format).to.equal('sequence');
    const svgText = el.getSanitizedSvg() ?? '';
    expect(svgText).to.include('Client');
    expect(svgText).to.include('Server');
    expect(svgText).to.include('Request');
    expect(svgText).to.include('Response');
    expect(svgText).to.include('Refresh');
    await expect(el).to.be.accessible();

    // Participant-only sequence diagram (no messages -> no footer boxes) + empty labels + explicit format without header
    el.format = 'sequence';
    const pLoad = oneEvent(el, 'lr-load');
    el.code = 'participant A as Alpha\nparticipant A as Alpha Renamed';
    await pLoad;
    expect(el.getSanitizedSvg()?.includes('Alpha Renamed')).to.equal(true);

    const blankMsgLoad = oneEvent(el, 'lr-load');
    el.code = 'A->>B: \nA->>A: ';
    await blankMsgLoad;
    expect(el.getSanitizedSvg()?.includes('<svg')).to.equal(true);
  });

  it('reads fallback source from a slotted <script type="text/plain"> or light-DOM text', async () => {
    const scriptEl = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer>
        <script type="text/plain">
          flowchart LR
            S[Script] --> T(Target)
        </script>
      </lr-diagram-viewer>
    `);
    await waitLoaded(scriptEl);
    expect(scriptEl.getSanitizedSvg()?.includes('Script')).to.equal(true);

    const textEl = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer>flowchart TD
        U[Text Slot] --> V[Done]</lr-diagram-viewer>
    `);
    await waitLoaded(textEl);
    expect(textEl.getSanitizedSvg()?.includes('Text Slot')).to.equal(true);

    // Setting `code` overrides slotted fallback
    const overrideLoad = oneEvent(textEl, 'lr-load');
    textEl.code = 'flowchart TD\n  P[Property Wins] --> Q[End]';
    await overrideLoad;
    expect(textEl.getSanitizedSvg()?.includes('Property Wins')).to.equal(true);

    // Updating slot dynamically triggers slotchange
    textEl.code = '';
    textEl.textContent = 'flowchart TD\n  M[Mutated Slot] --> N[End]';
    await waitUntil(() => textEl.getSanitizedSvg()?.includes('Mutated Slot') === true);
    expect(textEl.getSanitizedSvg()?.includes('Mutated Slot')).to.equal(true);
  });

  it('follows edits inside the fallback only while it is the source', async () => {
    const chart = (name: string) => `flowchart TD\n  X[${name}] --> Y[End]`;
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
    const shows = (name: string) => waitUntil(() => el.getSanitizedSvg()?.includes(name) === true, `shows ${name}`);
    const script = document.createElement('script');
    script.type = 'text/plain';
    script.textContent = chart('First');
    el.append(script);
    await shows('First');
    script.textContent = chart('Second');
    await shows('Second');
    script.remove();
    const text = document.createTextNode(chart('Third'));
    el.append(text);
    await shows('Third');
    text.data = chart('Fourth');
    await shows('Fourth');

    el.code = chart('Property');
    await shows('Property');
    let loads = 0;
    el.addEventListener('lr-load', () => { loads += 1; });
    text.data = chart('Hidden');
    // wait-reason: negative assertion, a render would load within these frames
    await aTimeout(100);
    expect(loads).to.equal(0);
    el.code = '';
    await shows('Hidden');

    const parent = el.parentElement!;
    el.remove();
    text.data = chart('Detached');
    parent.append(el);
    await shows('Detached');
  });

  it('sanitizes hostile XSS SVG output unconditionally via DOMPurify and post-pass', async () => {
    registerDiagramRenderer('mermaid', () => `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" onload="alert(1)">
        <defs>
          <marker id="ok-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#111111"/>
          </marker>
        </defs>
        <script>window.__xss = true;</script>
        <foreignObject width="100" height="50"><div>injected</div></foreignObject>
        <style>rect { fill: red; }</style>
        <a href="javascript:alert(1)" xlink:href="javascript:alert(2)">
          <rect x="10" y="10" width="80" height="40"/>
        </a>
        <animate attributeName="x" from="0" to="100" dur="1s"/>
        <rect x="10" y="10" width="80" height="40"
          onclick="alert(1)" onerror="alert(2)" onmouseover="alert(3)"
          href="javascript:alert(4)" xlink:href="javascript:alert(5)"
          style="background:url(https://evil.example/bg)"
          fill="url(https://evil.example/paint)"
          color-profile="url(https://evil.example/icc.xml)"
          stroke="#222222"/>
        <use href="#ok-arrow"/>
        <image href="https://evil.example/img.png" width="10" height="10"/>
        <path d="M 10 60 L 180 60" stroke="#222222" marker-end="url(#ok-arrow)"/>
        <lr-custom-bad></lr-custom-bad>
        <text x="20" y="35">Safe Label</text>
        <iframe src="https://evil.example/x"></iframe>
        <object data="https://evil.example/y"></object>
        <embed src="https://evil.example/z"/>
      </svg>
    `);

    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer format="mermaid" .code=${'graph custom'}></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const svgRoot = el.shadowRoot!.querySelector('[part="svg"]')!;
    const serialized = el.getSanitizedSvg() ?? '';

    expect(svgRoot.querySelector('script') === null).to.equal(true);
    expect(svgRoot.querySelector('foreignObject, foreignobject') === null).to.equal(true);
    expect(svgRoot.querySelector('iframe') === null).to.equal(true);
    expect(svgRoot.querySelector('object') === null).to.equal(true);
    expect(svgRoot.querySelector('embed') === null).to.equal(true);
    expect(svgRoot.querySelector('style') === null).to.equal(true);
    expect(svgRoot.querySelector('a') === null).to.equal(true);
    expect(svgRoot.querySelector('animate') === null).to.equal(true);
    expect(svgRoot.querySelector('use') === null).to.equal(true);
    expect(svgRoot.querySelector('image') === null).to.equal(true);
    expect(svgRoot.querySelector('lr-custom-bad') === null).to.equal(true);

    expect(serialized).to.not.include('onload');
    expect(serialized).to.not.include('onclick');
    expect(serialized).to.not.include('onerror');
    expect(serialized).to.not.include('onmouseover');
    expect(serialized).to.not.include('javascript:');
    expect(serialized).to.not.include('evil.example');
    expect(serialized).to.not.include('color-profile');
    expect(serialized).to.not.include('style=');
    expect(serialized).to.include('Safe Label');
    expect(serialized).to.include('url(#ok-arrow)');
    expect((window as unknown as { __xss?: boolean }).__xss).to.equal(undefined);

    // Defense-in-depth post-pass strips forbidden tags, attrs, custom elements, HTML, and external url() even with a pass-through sanitizer
    __setDompurifyImporterForTesting(async () => ({
      sanitize: (markup: string) => markup,
    }));
    const postPassLoad = oneEvent(el, 'lr-load');
    el.code = 'graph post-pass';
    await postPassLoad;
    const postSerialized = el.getSanitizedSvg() ?? '';
    expect(postSerialized).to.not.include('<script');
    expect(postSerialized).to.not.include('foreignObject');
    expect(postSerialized).to.not.include('<use');
    expect(postSerialized).to.not.include('<image');
    expect(postSerialized).to.not.include('onload');
    expect(postSerialized).to.not.include('style=');
    expect(postSerialized).to.not.include('color-profile');
    expect(postSerialized).to.not.include('evil.example');
    expect(postSerialized).to.not.include('lr-custom-bad');
    expect(postSerialized).to.include('Safe Label');
    expect(postSerialized).to.include('url(#ok-arrow)');
  });

  it('fails closed with a localized error and raw source fallback when dompurify is unavailable', async () => {
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('dompurify not installed')));

    const warnings = await captureDevWarnings(async () => {
      const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
      const errPromise = oneEvent(el, 'lr-render-error');
      el.code = 'flowchart TD\n  A[One] --> B[Two]';
      const errEvent = (await errPromise) as CustomEvent<{ readonly error: unknown }>;
      await el.updateComplete;

      const banner = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]');
      const source = el.shadowRoot!.querySelector<HTMLElement>('[part="source"]');
      expect(banner?.textContent?.trim()).to.include('dompurify');
      expect(source?.textContent).to.include('A[One] --> B[Two]');
      expect(el.getSanitizedSvg()).to.equal(null);
      expect(errEvent.detail.error instanceof Error).to.equal(true);
      await expect(el).to.be.accessible();
    }, ['lyra-dompurify-unavailable']);
    expect(warnings.length).to.equal(1);
  });

  it('fails closed on invalid syntax, renderer errors, and size/complexity limits without leaking raw error messages', async () => {
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);

    // Invalid syntax in auto / flowchart / sequence
    const invalidCases: Array<{ format: 'auto' | 'flowchart' | 'sequence' | 'mermaid'; code: string }> = [
      { format: 'auto', code: 'not a real diagram $$$' },
      { format: 'flowchart', code: '%% only comment' },
      { format: 'flowchart', code: 'flowchart TD\n  %% only comment' },
      { format: 'flowchart', code: 'flowchart TD\n  bareWordOnly' },
      { format: 'flowchart', code: 'flowchart TD\n  bad node! --> B[Ok]' },
      { format: 'flowchart', code: 'flowchart TD\n  --> B[Ok]' },
      { format: 'flowchart', code: 'flowchart TD\n  A[unclosed' },
      { format: 'flowchart', code: 'flowchart TD\n  A[] --> B[Ok]' },
      { format: 'sequence', code: '%% only comment' },
      { format: 'sequence', code: 'sequenceDiagram\n  %% only comment' },
      { format: 'sequence', code: 'sequenceDiagram\n  invalid line without arrow' },
      { format: 'mermaid', code: 'gantt\n  title Unsupported' },
    ];

    for (const testCase of invalidCases) {
      el.format = testCase.format;
      const errPromise = oneEvent(el, 'lr-render-error');
      el.code = testCase.code;
      await errPromise;
      await el.updateComplete;
      const bannerText = el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim() ?? '';
      expect(bannerText).to.equal('Diagram syntax could not be parsed.');
      expect(el.shadowRoot!.querySelector('[part="source"]')?.textContent).to.equal(testCase.code);
      expect(el.getSanitizedSvg()).to.equal(null);
    }

    // Custom renderer returning non-SVG markup fails closed
    registerDiagramRenderer('mermaid', () => '<p>not svg</p>');
    el.format = 'mermaid';
    let errPromise = oneEvent(el, 'lr-render-error');
    el.code = 'custom diagram';
    await errPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal(
      'Diagram syntax could not be parsed.',
    );

    // Custom renderer throwing secret message never leaks error.message
    registerDiagramRenderer('mermaid', () => {
      throw new Error('SECRET_INTERNAL_STACK_PATH_999');
    });
    errPromise = oneEvent(el, 'lr-render-error');
    el.code = 'custom diagram 2';
    await errPromise;
    await el.updateComplete;
    const renderErrorText = el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim() ?? '';
    expect(renderErrorText).to.equal('Unable to render this diagram.');
    expect(renderErrorText).to.not.include('SECRET_INTERNAL_STACK_PATH_999');

    // Source length limit
    unregisterDiagramRenderer('mermaid');
    el.format = 'flowchart';
    errPromise = oneEvent(el, 'lr-render-error');
    el.code = 'A'.repeat(100_001);
    await errPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal(
      'This diagram is too large to render.',
    );

    // Flowchart node limit (>200)
    const manyNodes = Array.from({ length: 205 }, (_, i) => `N${i}[Node ${i}]`).join('\n');
    errPromise = oneEvent(el, 'lr-render-error');
    el.code = `flowchart TD\n${manyNodes}`;
    await errPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal(
      'This diagram is too large to render.',
    );

    // Flowchart edge limit (>400)
    const manyEdges = Array.from({ length: 405 }, () => 'A[A] --> B[B]').join('\n');
    errPromise = oneEvent(el, 'lr-render-error');
    el.code = `flowchart TD\n${manyEdges}`;
    await errPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal(
      'This diagram is too large to render.',
    );

    // Sequence participant & message limits
    el.format = 'sequence';
    const manyParticipants = Array.from({ length: 66 }, (_, i) => `participant P${i}`).join('\n');
    errPromise = oneEvent(el, 'lr-render-error');
    el.code = `sequenceDiagram\n${manyParticipants}`;
    await errPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal(
      'This diagram is too large to render.',
    );

    const manyMessages = Array.from({ length: 305 }, (_, i) => `A->>B: msg ${i}`).join('\n');
    errPromise = oneEvent(el, 'lr-render-error');
    el.code = `sequenceDiagram\n${manyMessages}`;
    await errPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal(
      'This diagram is too large to render.',
    );

    // Verify error classes directly
    expect(new DiagramSyntaxError().name).to.equal('DiagramSyntaxError');
    expect(new DiagramLimitError().name).to.equal('DiagramLimitError');
  });

  it('supports registerDiagramRenderer(), createMermaidDiagramRenderer(), and built-in fallbacks', async () => {
    expect(() =>
      registerDiagramRenderer('invalid' as 'mermaid', () => '<svg></svg>'),
    ).to.throw(TypeError);
    expect(() =>
      registerDiagramRenderer('mermaid', null as unknown as () => string),
    ).to.throw(TypeError);
    expect(() => createMermaidDiagramRenderer({})).to.throw(TypeError);

    // Unregister invalid/mismatched is a safe no-op
    unregisterDiagramRenderer('invalid' as 'mermaid');
    const r1 = () => '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40"/></svg>';
    const r2 = () => '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40"><circle cx="20" cy="20" r="10"/></svg>';
    const dispose = registerDiagramRenderer('flowchart', r1);
    expect(getDiagramRenderer('flowchart')).to.equal(r1);
    unregisterDiagramRenderer('flowchart', r2);
    expect(getDiagramRenderer('flowchart')).to.equal(r1);
    dispose();
    expect(getDiagramRenderer('flowchart')).to.equal(undefined);

    // Registering a renderer while mounted re-renders live
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer .code=${'flowchart TD\n  A[BuiltIn] --> B[End]'}></lr-diagram-viewer>
    `);
    await waitLoaded(el);
    expect(el.getSanitizedSvg()?.includes('BuiltIn')).to.equal(true);

    let capturedContext: LyraDiagramRenderContext | undefined;
    const disposeMermaid = registerDiagramRenderer('mermaid', (_code, ctx) => {
      capturedContext = ctx;
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><text x="10" y="30">CustomMermaid</text></svg>';
    });
    await waitUntil(() => el.getSanitizedSvg()?.includes('CustomMermaid') === true);
    expect(capturedContext?.format).to.equal('mermaid');
    expect(capturedContext?.theme.surface.length).to.be.greaterThan(0);

    // Unregistering falls back to built-in peer-free renderer live
    disposeMermaid();
    await waitUntil(() => el.getSanitizedSvg()?.includes('BuiltIn') === true);

    // createMermaidDiagramRenderer with both object { svg } and string returns + initialize()
    let initConfig: Record<string, unknown> | undefined;
    const mockMermaid = {
      default: {
        initialize(cfg: Record<string, unknown>) {
          initConfig = cfg;
        },
        async render(_id: string, text: string) {
          if (text.includes('STRING_MODE')) {
            return '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><text>StringSvg</text></svg>';
          }
          if (text.includes('EMPTY_MODE')) {
            return { svg: '' };
          }
          if (text.includes('NULL_MODE')) {
            return null as unknown as string;
          }
          return {
            svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><text>ObjectSvg</text></svg>',
          };
        },
      },
    };
    const adapted = createMermaidDiagramRenderer(mockMermaid);
    registerDiagramRenderer('mermaid', adapted);
    el.format = 'mermaid';
    let loadEv = oneEvent(el, 'lr-load');
    el.code = 'erDiagram\n  USER ||--o{ ORDER : places';
    await loadEv;
    expect(el.getSanitizedSvg()?.includes('ObjectSvg')).to.equal(true);
    expect(initConfig?.['securityLevel']).to.equal('strict');

    loadEv = oneEvent(el, 'lr-load');
    el.code = 'STRING_MODE';
    await loadEv;
    expect(el.getSanitizedSvg()?.includes('StringSvg')).to.equal(true);

    let emptyErr = oneEvent(el, 'lr-render-error');
    el.code = 'EMPTY_MODE';
    await emptyErr;
    await waitError(el);

    emptyErr = oneEvent(el, 'lr-render-error');
    el.code = 'NULL_MODE';
    await emptyErr;
    await waitError(el);

    // Custom renderer returning dimensionless SVG and non-string value
    registerDiagramRenderer('mermaid', (code) =>
      code === 'BAD_RETURN'
        ? (123 as unknown as string)
        : '<svg xmlns="http://www.w3.org/2000/svg"><rect width="20" height="20"/></svg>',
    );
    loadEv = oneEvent(el, 'lr-load');
    el.code = 'DIMENSIONLESS';
    await loadEv;
    expect(el.getSanitizedSvg()?.includes('<rect')).to.equal(true);

    emptyErr = oneEvent(el, 'lr-render-error');
    el.code = 'BAD_RETURN';
    await emptyErr;
    await waitError(el);

    // Built-in fallback when format="mermaid" has flowchart/sequence header and no custom renderer registered
    unregisterDiagramRenderer('mermaid');
    loadEv = oneEvent(el, 'lr-load');
    el.code = 'flowchart TD\n  M1[FallbackFlow] --> M2[Ok]';
    await loadEv;
    expect(el.getSanitizedSvg()?.includes('FallbackFlow')).to.equal(true);

    loadEv = oneEvent(el, 'lr-load');
    el.code = 'sequenceDiagram\n  A->>B: FallbackSeq';
    await loadEv;
    expect(el.getSanitizedSvg()?.includes('FallbackSeq')).to.equal(true);
    expect(detectDiagramFormat('flowchart TD\nA-->B', 'auto')).to.equal('flowchart');
  });

  it('guards superseded async renders with generation tokens and ignores stale completions/errors', async () => {
    const pending: Array<{
      code: string;
      resolve: (svg: string) => void;
      reject: (err: Error) => void;
      signal?: AbortSignal;
    }> = [];

    registerDiagramRenderer('mermaid', (code, ctx) =>
      new Promise<string>((resolve, reject) => {
        pending.push({ code, resolve, reject, signal: ctx.signal });
      }),
    );

    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer format="mermaid" .code=${'first'}></lr-diagram-viewer>
    `);
    await waitUntil(() => pending.length === 1);
    const spinner = el.shadowRoot!.querySelector('[part="spinner"]');
    expect(spinner !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy')).to.equal('true');

    // Supersede first render with second
    const loads: string[] = [];
    const errors: unknown[] = [];
    el.addEventListener('lr-load', () => loads.push(el.getSanitizedSvg() ?? ''));
    el.addEventListener('lr-render-error', (e) => errors.push((e as CustomEvent).detail.error));

    el.code = 'second';
    await waitUntil(() => pending.length === 2);
    expect(pending[0]!.signal?.aborted).to.equal(true);

    // Resolve second first, then resolve stale first
    pending[1]!.resolve('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><text>SecondWins</text></svg>');
    await waitUntil(() => el.getSanitizedSvg()?.includes('SecondWins') === true);

    pending[0]!.resolve('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><text>StaleFirst</text></svg>');
    await el.updateComplete;
    expect(el.getSanitizedSvg()?.includes('SecondWins')).to.equal(true);
    expect(el.getSanitizedSvg()?.includes('StaleFirst')).to.equal(false);
    expect(loads.length).to.equal(1);

    // Supersede with a third render and reject the stale third after fourth succeeds
    el.code = 'third';
    await waitUntil(() => pending.length === 3);
    el.code = 'fourth';
    await waitUntil(() => pending.length === 4);
    pending[2]!.reject(new Error('stale rejection'));
    pending[3]!.resolve('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><text>FourthWins</text></svg>');
    await waitUntil(() => el.getSanitizedSvg()?.includes('FourthWins') === true);
    expect(errors.length).to.equal(0);

    // Disconnect while in-flight cancels and prevents commit
    el.code = 'fifth';
    await waitUntil(() => pending.length === 5);
    el.remove();
    pending[4]!.resolve('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><text>DetachedCommit</text></svg>');
    await el.updateComplete;
    expect(el.getSanitizedSvg()).to.equal(null);
  });

  it('handles hostile inputs, prototype-key node IDs, and removeAttribute() on every string attribute', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer
        code="flowchart TD&#10;  __proto__[Proto] --> constructor(Ctor)&#10;  constructor --> toString{Str}"
        format="flowchart"
        label="Custom Diagram"
        zoom="1.5"
        with-source
        show-toolbar="false"
      ></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    expect(el.getSanitizedSvg()?.includes('Proto')).to.equal(true);
    expect(el.getSanitizedSvg()?.includes('Ctor')).to.equal(true);
    expect(el.getSanitizedSvg()?.includes('Str')).to.equal(true);
    expect(({} as Record<string, unknown>)['Ctor']).to.equal(undefined);

    // Sequence diagram with prototype-key participants
    el.format = 'sequence';
    const seqLoad = oneEvent(el, 'lr-load');
    el.code = 'sequenceDiagram\n  __proto__->>constructor: safe';
    await seqLoad;
    expect(el.getSanitizedSvg()?.includes('safe')).to.equal(true);

    // Invalid closed-set format attribute repairs to 'auto'
    el.setAttribute('format', 'bogus-format');
    await el.updateComplete;
    expect(el.format).to.equal('auto');
    expect(el.getAttribute('format')).to.equal('auto');

    // Non-string property writes never throw
    el.code = null as unknown as string;
    el.label = 42 as unknown as string;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);

    // removeAttribute() on EVERY string / reflected / numeric / boolean attribute
    el.setAttribute('code', 'flowchart TD\n  A[Ok] --> B[End]');
    el.setAttribute('label', 'Named');
    el.setAttribute('format', 'sequence');
    el.setAttribute('zoom', '2');
    el.setAttribute('with-source', '');
    el.setAttribute('show-toolbar', 'false');
    await el.updateComplete;

    el.removeAttribute('code');
    el.removeAttribute('label');
    el.removeAttribute('format');
    el.removeAttribute('zoom');
    el.removeAttribute('with-source');
    el.removeAttribute('show-toolbar');
    await el.updateComplete;

    expect(el.format).to.equal('auto');
    expect(el.zoom).to.equal(1);
    expect(el.withSource).to.equal(false);
    expect(el.showToolbar).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Diagram viewer');
  });

  it('configures Mermaid peer with htmlLabels disabled so labels survive passive-SVG sanitization', async () => {
    const initConfigs: Record<string, unknown>[] = [];
    const renderer = createMermaidDiagramRenderer({
      initialize(config: Record<string, unknown>) {
        initConfigs.push(config);
      },
      render(_id: string, _text: string) {
        return { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><text>NativeLabel</text></svg>' };
      },
    });
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer format="mermaid" .code=${'flowchart TD\n  A[NativeLabel]'}></lr-diagram-viewer>
    `);
    registerDiagramRenderer('mermaid', renderer);
    try {
      await waitUntil(() => el.getSanitizedSvg()?.includes('NativeLabel') === true);
      expect(initConfigs.length).to.be.greaterThan(0);
      const last = initConfigs.at(-1)!;
      expect(last['htmlLabels']).to.equal(false);
      expect(last['flowchart']).to.deep.equal({ htmlLabels: false });
    } finally {
      unregisterDiagramRenderer('mermaid');
    }
  });

  it('re-renders the diagram when host or ancestor dir or locale changes after mount', async () => {
    const seen: Array<{ readonly direction: string; readonly locale: string }> = [];
    registerDiagramRenderer('mermaid', (_code, ctx) => {
      seen.push({ direction: ctx.direction, locale: ctx.locale });
      return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60"><text>${ctx.direction}:${ctx.locale}</text></svg>`;
    });
    try {
      const hostWrap = await fixture<HTMLDivElement>(html`
        <div dir="ltr" lang="en">
          <lr-diagram-viewer without-toolbar format="mermaid" .code=${'x'}></lr-diagram-viewer>
        </div>
      `);
      const el = hostWrap.querySelector<LyraDiagramViewer>('lr-diagram-viewer')!;
      await waitUntil(() => el.getSanitizedSvg()?.includes('ltr:en') === true);

      // Changing ancestor dir triggers SVG re-render with updated direction.
      const rtlLoad = oneEvent(el, 'lr-load');
      hostWrap.dir = 'rtl';
      await rtlLoad;
      expect(el.getSanitizedSvg()?.includes('rtl:en')).to.equal(true);

      // Changing host locale triggers SVG re-render with updated locale.
      const localeLoad = oneEvent(el, 'lr-load');
      el.locale = 'en-GB';
      await localeLoad;
      expect(el.getSanitizedSvg()?.includes('rtl:en-GB')).to.equal(true);
      expect(seen.map((entry) => `${entry.direction}:${entry.locale}`)).to.include.members(['ltr:en', 'rtl:en', 'rtl:en-GB']);
    } finally {
      unregisterDiagramRenderer('mermaid');
    }
  });

  it('keeps sequence self-loop labels anchored right of the loop under RTL with plaintext text bidi', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer
        dir="rtl"
        without-toolbar
        .code=${'sequenceDiagram\n  A->>A: SelfCheck\n  A->>A: فحص ذاتي'}
      ></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"] svg')!;
    expect(getComputedStyle(svgEl).direction).to.equal('ltr');

    const loopPaths = [...svgEl.querySelectorAll<SVGPathElement>('g[data-layer="messages"] path')];
    const loopLabels = [...svgEl.querySelectorAll<SVGTextElement>('g[data-layer="messages"] text')];
    expect(loopPaths.length).to.equal(2);
    expect(loopLabels.length).to.equal(2);

    for (let i = 0; i < loopLabels.length; i += 1) {
      const label = loopLabels[i]!;
      const path = loopPaths[i]!;
      expect(getComputedStyle(label).unicodeBidi).to.equal('plaintext');
      expect(label.getBoundingClientRect().left).to.be.at.least(path.getBoundingClientRect().right - 1);
    }
  });
});
