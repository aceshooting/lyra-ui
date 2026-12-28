import { expect, fixture, html } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import '../../../translations/fr.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { nextFrame } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type {
  LyraFlameFrameDetail,
  LyraFlameGraph,
  LyraFlameHoverDetail,
  LyraFlameNode,
  LyraFlameZoomDetail,
} from './flame-graph.class.js';
import { FLAME_ROW_PITCH, buildFlameTree, buildFlameZoomView } from './flame-graph-model.js';
import { paintFlameGraph } from './flame-graph-painter.js';
import '../../lr-flame-graph.js';

const PROFILE: LyraFlameNode = {
  id: 'root',
  name: 'handleRequest',
  value: 100,
  baselineValue: 100,
  category: 'http',
  detail: 'Gateway span',
  children: [
    {
      id: 'auth',
      name: 'verifyToken',
      value: 30,
      baselineValue: 50,
      category: 'security',
      children: [
        { id: 'sig', name: 'verifySig', value: 20, baselineValue: 40, category: 'crypto' },
      ],
    },
    {
      id: 'query',
      name: 'queryDatabase',
      value: 60,
      baselineValue: 30,
      category: 'db',
      detail: 'SQL read',
      children: [
        { id: 'plan', name: 'planSql', value: 20, baselineValue: 20, category: 'db' },
        { id: 'scan', name: 'scanIndex', value: 35, baselineValue: 15, category: 'db' },
      ],
    },
  ],
};

function makeLargeProfile(leafCount: number): LyraFlameNode {
  const groups: LyraFlameNode[] = [];
  const groupCount = 10;
  const perGroup = Math.ceil(leafCount / groupCount);
  let idx = 0;
  for (let g = 0; g < groupCount; g += 1) {
    const children: LyraFlameNode[] = [];
    for (let i = 0; i < perGroup && idx < leafCount; i += 1, idx += 1) {
      children.push({
        id: `leaf-${idx}`,
        name: `fn_${idx}`,
        value: i === 0 ? 500 : 1,
        category: i % 2 === 0 ? 'hot' : 'cold',
      });
    }
    groups.push({
      id: `group-${g}`,
      name: `worker_${g}`,
      value: 0,
      children,
    });
  }
  return {
    id: 'big-root',
    name: 'benchmarkRoot',
    value: 0,
    children: groups,
  };
}

function readPoliteAnnouncements(): string[] {
  const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
  if (!sink) return [];
  return Array.from(sink.children, (child) => child.textContent ?? '');
}

describe('<lr-flame-graph>', () => {
  it('respects profile and focus writes or removal during selection without a stale zoom', async () => {
    for (const action of ['replace', 'redirect', 'clear', 'remove']) {
      const graph = await fixture<LyraFlameGraph>(html`
        <lr-flame-graph with-data-table .data=${PROFILE}></lr-flame-graph>
      `);
      const zooms: LyraFlameZoomDetail[] = [];
      graph.addEventListener('lr-frame-zoom', e => zooms.push(e.detail));
      graph.addEventListener('lr-frame-select', () => {
        if (action === 'replace') graph.data = { name: 'new', value: 1 };
        if (action === 'redirect') graph.focusedId = 'auth';
        if (action === 'clear') graph.focusedId = undefined;
        if (action === 'remove') graph.remove();
      });
      graph.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="table-row-button"]')[1]!.click();
      await graph.updateComplete;
      expect(zooms.length, action).to.equal(0);
      expect(graph.focusedId, action).to.equal(action === 'redirect' ? 'auth' : undefined);
    }
  });

  it('retires a hovered sibling when focus changes without a pointer move', async () => {
    const graph = await fixture<LyraFlameGraph>(html`<lr-flame-graph .data=${PROFILE}></lr-flame-graph>`);
    const canvas = graph.shadowRoot!.querySelector('canvas')!;
    const rect = canvas.getBoundingClientRect();
    const hovers: LyraFlameHoverDetail[] = [];
    graph.addEventListener('lr-frame-hover', e => hovers.push(e.detail));
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: rect.left + rect.width * 0.6, clientY: rect.top + FLAME_ROW_PITCH + 8,
    }));
    await graph.updateComplete;
    expect(hovers[0]?.frame?.id).to.equal('query');
    graph.focusedId = 'auth';
    await graph.updateComplete;
    expect(hovers.map(event => event.frame?.id ?? null)).to.deep.equal(['query', null]);
    expect(graph.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(0);
    expect(graph.shadowRoot!.querySelector('[part="details"]')!.textContent).not.to.include('queryDatabase');
  });

  it('renders an accessible empty state with default copy and custom empty slot', async () => {
    const el = await fixture<LyraFlameGraph>(html`<lr-flame-graph></lr-flame-graph>`);
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty !== null).to.equal(true);
    expect(empty!.textContent?.trim()).to.equal('No data');
    expect(el.paintStats).to.equal(null);
    await expect(el).to.be.accessible();

    const slotted = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph><span slot="empty">Upload a trace</span></lr-flame-graph>
    `);
    const slot = slotted.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="empty"]');
    expect(slot !== null).to.equal(true);
    expect(slot!.assignedElements()[0]?.textContent?.trim()).to.equal('Upload a trace');
    await expect(slotted).to.be.accessible();
  });

  it('paints frames onto a DPR-aware canvas in flame and icicle modes and stays accessible', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph label="CPU trace" unit="ms" .data=${PROFILE}></lr-flame-graph>
    `);
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]');
    expect(canvas !== null).to.equal(true);
    expect(canvas!.width > 0).to.equal(true);
    expect(canvas!.height > 0).to.equal(true);
    expect(el.paintStats !== null).to.equal(true);
    expect(el.paintStats!.drawnFrames).to.equal(6);
    expect(el.paintStats!.culledFrames).to.equal(0);

    const ctx = canvas!.getContext('2d');
    const pixel = ctx!.getImageData(Math.floor(canvas!.width / 2), Math.floor(canvas!.height / 2), 1, 1).data;
    expect(pixel[3]).to.equal(255);
    await expect(el).to.be.accessible();

    el.mode = 'icicle';
    await el.updateComplete;
    expect(el.getAttribute('mode')).to.equal('icicle');
    expect(el.paintStats!.drawnFrames).to.equal(6);

    // Invalid closed-set mode normalizes and repairs attribute reflection
    el.setAttribute('mode', 'bogus');
    await el.updateComplete;
    expect(el.mode).to.equal('flame');
    expect(el.getAttribute('mode')).to.equal('flame');
  });

  it('supports differential coloring, search match readout, and no-matches fallback', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph
        label="Diff trace"
        differential
        query="db"
        unit="ms"
        .data=${PROFILE}
      ></lr-flame-graph>
    `);
    await el.updateComplete;
    expect(el.hasAttribute('differential')).to.equal(true);

    const matchBadge = el.shadowRoot!.querySelector<HTMLElement>('[part="match-summary"]');
    expect(matchBadge !== null).to.equal(true);
    expect(matchBadge!.textContent?.trim()).to.include('60%');
    expect(matchBadge!.textContent?.trim()).to.include('(3)');

    el.query = 'does-not-match';
    await el.updateComplete;
    const noMatchBadge = el.shadowRoot!.querySelector<HTMLElement>('[part="match-summary"]');
    expect(noMatchBadge!.textContent?.trim()).to.equal('No matches');
    await expect(el).to.be.accessible();
  });

  it('handles pointer hover, click zoom-in, breadcrumbs, Reset zoom, and frozen events', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <div style="width: 600px">
        <lr-flame-graph mode="icicle" label="Interactive trace" .data=${PROFILE}></lr-flame-graph>
      </div>
    `);
    const graph = el.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;

    const hovers: LyraFlameHoverDetail[] = [];
    const selects: LyraFlameFrameDetail[] = [];
    const zooms: LyraFlameZoomDetail[] = [];
    graph.addEventListener('lr-frame-hover', (event) => hovers.push(event.detail));
    graph.addEventListener('lr-frame-select', (event) => selects.push(event.detail));
    graph.addEventListener('lr-frame-zoom', (event) => zooms.push(event.detail));

    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();

    // Hover over depth 1 queryDatabase (starts at 30%, ends at 90%)
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.6,
        clientY: rect.top + FLAME_ROW_PITCH + 8,
      }),
    );
    await graph.updateComplete;
    expect(hovers.length).to.equal(1);
    expect(hovers[0]!.frame?.id).to.equal('query');
    expect(Object.isFrozen(hovers[0])).to.equal(true);
    expect(Object.isFrozen(hovers[0]!.frame)).to.equal(true);

    const tooltip = graph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]');
    expect(tooltip !== null).to.equal(true);
    expect(tooltip!.textContent).to.include('queryDatabase');

    // Moving within the same frame does not emit duplicate hover events
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.62,
        clientY: rect.top + FLAME_ROW_PITCH + 10,
      }),
    );
    expect(hovers.length).to.equal(1);

    // Click to select & zoom into queryDatabase
    canvas.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.6,
        clientY: rect.top + FLAME_ROW_PITCH + 8,
      }),
    );
    await graph.updateComplete;
    expect(selects.length).to.equal(1);
    expect(selects[0]!.id).to.equal('query');
    expect(Object.isFrozen(selects[0])).to.equal(true);
    expect(zooms.length).to.equal(1);
    expect(zooms[0]!.id).to.equal('query');
    expect(graph.focusedId).to.equal('query');

    const crumbs = graph.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="breadcrumb-item"]');
    expect(crumbs.length).to.equal(2);
    expect(crumbs[0]!.textContent?.trim()).to.equal('handleRequest');
    expect(crumbs[1]!.textContent?.trim()).to.equal('queryDatabase');
    expect(crumbs[1]!.getAttribute('aria-current')).to.equal('location');

    // Clicking the already-current breadcrumb is a no-op
    crumbs[1]!.click();
    await graph.updateComplete;
    expect(zooms.length).to.equal(1);

    // Clicking an ancestor row on canvas zooms back to root
    canvas.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + 8,
      }),
    );
    await graph.updateComplete;
    expect(zooms.length).to.equal(2);
    expect(zooms[1]!.id).to.equal(null);
    expect(graph.focusedId).to.equal(undefined);

    // Zoom via focusedId property then middle breadcrumb, root breadcrumb, and Reset zoom button
    graph.focusedId = 'scan';
    await graph.updateComplete;
    const midCrumb = graph.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="breadcrumb-item"]')[1]!;
    midCrumb.click();
    await graph.updateComplete;
    expect(graph.focusedId).to.equal('query');

    const rootCrumb = graph.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="breadcrumb-item"]')[0]!;
    rootCrumb.click();
    await graph.updateComplete;
    expect(graph.focusedId).to.equal(undefined);

    graph.focusedId = 'query';
    await graph.updateComplete;
    const resetBtn = graph.shadowRoot!.querySelector<HTMLButtonElement>('[part="reset-button"]')!;
    expect(resetBtn !== null).to.equal(true);
    resetBtn.click();
    await graph.updateComplete;
    expect(graph.focusedId).to.equal(undefined);
    expect(zooms.at(-1)!.id).to.equal(null);

    // Pointer leave clears hover
    canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    await graph.updateComplete;
    expect(hovers.at(-1)!.frame).to.equal(null);
    // Second pointerleave is a no-op
    const hoverCount = hovers.length;
    canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    expect(hovers.length).to.equal(hoverCount);
  });

  it('supports keyboard tree navigation, RTL arrow reversal, Escape reset, and live announcements', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph label="Keyboard trace" differential .data=${PROFILE}></lr-flame-graph>
    `);
    await el.updateComplete;

    // Silent on initial mount
    const beforeFocusCount = readPoliteAnnouncements().length;

    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    canvas.focus();
    await el.updateComplete;
    expect(readPoliteAnnouncements().length).to.be.greaterThan(beforeFocusCount);
    expect(readPoliteAnnouncements().at(-1)).to.include('handleRequest');

    // Flame mode: ArrowUp moves into first child (verifyToken), ArrowRight moves to queryDatabase
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(readPoliteAnnouncements().at(-1)).to.include('verifyToken');

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(readPoliteAnnouncements().at(-1)).to.include('queryDatabase');

    // Enter zooms into queryDatabase
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.focusedId).to.equal('query');
    expect(readPoliteAnnouncements().at(-1)).to.include('Zoomed into queryDatabase');

    // Modified key is ignored
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', ctrlKey: true, bubbles: true }));
    expect(el.focusedId).to.equal('query');

    // Escape resets zoom
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.focusedId).to.equal(undefined);
    expect(readPoliteAnnouncements().at(-1)).to.include('Zoom reset');

    // Escape when not zoomed does not throw or emit
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    // Unhandled key is ignored
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));

    canvas.blur();
    await el.updateComplete;

    // RTL arrow reversal: ArrowLeft moves from first sibling (verifyToken) to second (queryDatabase)
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-flame-graph label="RTL trace" .data=${PROFILE}></lr-flame-graph>
      </div>
    `);
    const rtlGraph = rtlWrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await rtlGraph.updateComplete;
    const rtlCanvas = rtlGraph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    rtlCanvas.focus();
    rtlCanvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    await rtlGraph.updateComplete;
    rtlCanvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await rtlGraph.updateComplete;
    expect(rtlGraph.shadowRoot!.querySelector('.details-name')?.textContent?.trim()).to.equal('queryDatabase');
  });

  it('toggles the accessible summary table and allows zooming from table rows', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph label="Table trace" differential .data=${PROFILE}></lr-flame-graph>
    `);
    await el.updateComplete;

    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="table-toggle"]')!;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(el.shadowRoot!.querySelector('[part="table"]') === null).to.equal(true);

    toggle.click();
    await el.updateComplete;
    expect(el.withDataTable).to.equal(true);
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    const rows = el.shadowRoot!.querySelectorAll('[part="table"] tbody tr');
    expect(rows.length).to.equal(6);
    await expect(el).to.be.accessible();

    const rowButtons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="table-row-button"]');
    rowButtons[1]!.click();
    await el.updateComplete;
    expect(el.focusedId).to.equal('query');
  });

  it('renders 10,000+ frames with sub-pixel culling (< 0.75px) smoothly and caps summary table rows', async () => {
    const bigData = makeLargeProfile(10_500);
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 640px">
        <lr-flame-graph label="Large trace" with-data-table .data=${bigData}></lr-flame-graph>
      </div>
    `);
    const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    const start = performance.now();
    await graph.updateComplete;
    const elapsed = performance.now() - start;

    expect(elapsed).to.be.lessThan(2000);
    const stats = graph.paintStats!;
    expect(stats !== null).to.equal(true);
    expect(stats.culledFrames).to.be.greaterThan(9_000);
    expect(stats.drawnFrames).to.be.lessThan(200);

    const limitNote = graph.shadowRoot!.querySelector<HTMLElement>('[part="table-limit"]');
    expect(limitNote !== null).to.equal(true);
    expect(limitNote!.textContent).to.include('200');
  });

  it('handles removeAttribute on every string attribute and applies .strings localization overrides', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph
        mode="icicle"
        unit="tokens"
        query="query"
        focused-id="query"
        label="Custom label"
        with-data-table
        .data=${PROFILE}
      ></lr-flame-graph>
    `);
    await el.updateComplete;

    for (const attr of ['mode', 'unit', 'query', 'focused-id', 'label'] as const) {
      el.removeAttribute(attr);
      await el.updateComplete;
      await nextFrame();
      expect(el.isConnected).to.equal(true);
    }
    expect(el.mode).to.equal('flame');
    expect(el.unit).to.equal('ms');

    // .strings overrides for both DEFAULT_STRINGS keys and component keys reach the DOM
    el.focusedId = 'query';
    el.query = 'nomatch';
    el.strings = {
      resetZoom: 'Custom Reset',
      noMatches: 'Custom Zero',
      chartTableName: 'Frame Name',
      chartTableValue: 'Total Cost',
      chartData: 'Frame Summary',
      flameGraphHideTable: 'Close table',
      flameGraphBreadcrumb: 'Call stack',
    } as Record<string, string>;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="reset-button"]')?.textContent?.trim()).to.equal('Custom Reset');
    expect(el.shadowRoot!.querySelector('[part="match-summary"]')?.textContent?.trim()).to.equal('Custom Zero');
    expect(el.shadowRoot!.querySelector('[part="table-toggle"]')?.textContent?.trim()).to.equal('Close table');
    expect(el.shadowRoot!.querySelector('[part="breadcrumb"]')?.getAttribute('aria-label')).to.equal('Call stack');
    expect(el.shadowRoot!.querySelector('[part="table"]')?.getAttribute('aria-label')).to.equal('Frame Summary');
    const headers = Array.from(el.shadowRoot!.querySelectorAll('[part="table"] th'), (th) => th.textContent?.trim());
    expect(headers).to.include('Frame Name');
    expect(headers).to.include('Total Cost');

    // Empty and invalid overrides
    el.data = undefined;
    el.strings = { noData: 'Custom Empty' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('Custom Empty');

    el.data = { name: 'bad', value: -10 } as unknown as LyraFlameNode;
    el.strings = { valueInvalid: 'Custom Invalid' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('Custom Invalid');
  });

  it('handles hostile inputs, forced-colors palette, dark theme, reduced motion, 320px layout, and reconnect', async () => {
    // Forced-colors mode paint path (mock matchMedia for forced-colors: active)
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = ((query: string) => {
      const result = originalMatchMedia(query);
      if (query === '(forced-colors: active)') {
        return {
          matches: true,
          media: query,
          onchange: null,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          addListener: () => undefined,
          removeListener: () => undefined,
          dispatchEvent: () => false,
        } as unknown as MediaQueryList;
      }
      return result;
    }) as typeof window.matchMedia;

    try {
      const forced = await fixture<LyraFlameGraph>(html`
        <lr-flame-graph
          label="Forced colors trace"
          differential
          focused-id="query"
          query="scan"
          .data=${PROFILE}
        ></lr-flame-graph>
      `);
      await forced.updateComplete;
      expect(forced.paintStats!.drawnFrames).to.be.greaterThan(0);

      forced.query = '';
      await forced.updateComplete;
      expect(forced.paintStats!.drawnFrames).to.be.greaterThan(0);

      forced.differential = false;
      await forced.updateComplete;
      expect(forced.paintStats!.drawnFrames).to.be.greaterThan(0);
    } finally {
      window.matchMedia = originalMatchMedia;
    }

    // Dark theme + reduced motion + 320px narrow container (zero horizontal overflow)
    const narrow = await fixture<HTMLDivElement>(html`
      <div style="width: 320px" data-lr-theme="dark">
        <lr-flame-graph
          data-lr-theme="dark"
          data-lr-motion="reduce"
          label="Narrow dark trace"
          focused-id="scan"
          query="db"
          with-data-table
          .data=${PROFILE}
        ></lr-flame-graph>
      </div>
    `);
    const graph = narrow.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;
    const base = graph.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    const toggleStyle = getComputedStyle(graph.shadowRoot!.querySelector('[part="table-toggle"]')!);
    expect(toggleStyle.transitionDuration).to.equal('0s');
    await expect(graph).to.be.accessible();

    // Hostile cyclic input renders valid root + invalid notice
    const cyclic: Record<string, unknown> = { id: 'c', name: 'cyclic', value: 42 };
    cyclic['children'] = [cyclic];
    graph.data = cyclic as unknown as LyraFlameNode;
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="notice"]') !== null).to.equal(true);

    // Disconnect & reconnect cleanly resets transient state
    graph.remove();
    document.body.append(graph);
    await graph.updateComplete;
    await nextFrame();
    expect(graph.isConnected).to.equal(true);
    graph.resetZoom();
    graph.remove();
  });

  it('covers edge rendering paths: translucent fills, thin slivers, ellipsized labels, resize, Space zoom, empty unit, and null 2d context', async () => {
    const detailedProfile: LyraFlameNode = {
      id: 'root',
      name: 'rootSpan',
      value: 600,
      baselineValue: 600,
      children: [
        {
          id: 'long',
          name: 'veryLongFunctionIdentifierThatWillDefinitelyEllipsizeInsideNarrowFlameBar',
          value: 60,
          baselineValue: 30,
        },
        {
          id: 'tiny-label',
          name: 'WWWWWWWWWWWWWWWWWWWW',
          value: 30,
        },
        {
          id: 'sliver',
          name: 'sliver',
          value: 1,
          baselineValue: 2,
        },
        {
          id: 'culled',
          name: 'culled',
          value: 0.1,
        },
        {
          id: 'gap-neighbor',
          name: 'neighbor',
          value: 400,
          baselineValue: 500,
        },
      ],
    };

    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 600px">
        <lr-flame-graph
          style="--lr-flame-graph-match-color: rgba(217, 119, 6, 0.5)"
          mode="icicle"
          unit=""
          differential
          with-data-table
          .data=${detailedProfile}
        ></lr-flame-graph>
      </div>
    `);
    const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;

    // Missing baseline renders em-dash in differential table and empty unit omits suffix
    const cells = Array.from(graph.shadowRoot!.querySelectorAll('[part="table"] td'), (td) => td.textContent?.trim());
    expect(cells).to.include('—');
    expect(cells).to.include('600');

    // Setting mode to same value is a no-op
    graph.mode = 'icicle';
    await graph.updateComplete;

    // Search with translucent --lr-flame-graph-match-color exercises alpha blending in label contrast
    graph.query = 'long';
    await graph.updateComplete;
    expect(graph.paintStats!.drawnFrames).to.be.greaterThan(0);

    // Clear search and test non-differential announcement + Space zoom + clicking root unzoomed + clicking gap
    graph.query = '';
    graph.differential = false;
    await graph.updateComplete;

    const selects: LyraFlameFrameDetail[] = [];
    const zooms: LyraFlameZoomDetail[] = [];
    const hovers: LyraFlameHoverDetail[] = [];
    graph.addEventListener('lr-frame-select', (e) => selects.push(e.detail));
    graph.addEventListener('lr-frame-zoom', (e) => zooms.push(e.detail));
    graph.addEventListener('lr-frame-hover', (e) => hovers.push(e.detail));

    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();

    // Hover a frame then hover empty gap on depth 1 (x = 580 where children end around 491/600)
    canvas.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + 30, clientY: rect.top + FLAME_ROW_PITCH + 8 }),
    );
    await graph.updateComplete;
    expect(hovers.at(-1)!.frame?.id).to.equal('long');

    canvas.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + rect.width - 5, clientY: rect.top + FLAME_ROW_PITCH + 8 }),
    );
    await graph.updateComplete;
    expect(hovers.at(-1)!.frame).to.equal(null);

    // Click empty gap (no-op)
    canvas.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: rect.left + rect.width - 5, clientY: rect.top + FLAME_ROW_PITCH + 8 }),
    );
    expect(selects.length).to.equal(0);

    // Click root while already unzoomed: emits select, no zoom event
    canvas.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: rect.left + 50, clientY: rect.top + 8 }),
    );
    await graph.updateComplete;
    expect(selects.length).to.equal(1);
    expect(zooms.length).to.equal(0);

    // Keyboard: ArrowUp at root in icicle mode stays at root (no-op), ArrowDown enters first child, Space zooms
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await graph.updateComplete;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    await graph.updateComplete;
    expect(graph.focusedId).to.equal('long');
    expect(zooms.length).to.equal(1);

    // Clicking already-focused frame emits select but does not re-emit zoom
    const zoomedRect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: zoomedRect.left + 50, clientY: zoomedRect.top + FLAME_ROW_PITCH + 8 }),
    );
    await graph.updateComplete;
    expect(selects.length).to.equal(3);
    expect(zooms.length).to.equal(1);

    // Custom strings with an unmatched placeholder token + null unit coercion guard
    graph.strings = { flameGraphMatchedSummary: 'Hit {percent} ({missing})' } as Record<string, string>;
    graph.query = 'long';
    (graph as unknown as { unit: unknown }).unit = null;
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="match-summary"]')?.textContent).to.include('{missing}');
    graph.unit = 'ms';
    graph.query = '';
    // Trigger container resize + theme mutation to exercise AllocationObserver & ThemeWatcher scheduleDraw
    wrap.style.width = '480px';
    graph.setAttribute('data-lr-theme', 'dark');
    await nextFrame();
    await nextFrame();

    // Truncated input renders [part="limit"]
    const sparse = new Array<unknown>(10_000_000);
    sparse[0] = { id: 'only', name: 'onlyChild', value: 10 };
    graph.data = { id: 'r', name: 'sparseRoot', value: 20, children: sparse as LyraFlameNode[] };
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);

    // resetZoom on empty data is safe
    graph.data = undefined;
    await graph.updateComplete;
    graph.resetZoom();

    // Direct painter guard when getContext('2d') returns null
    const parsedTree = buildFlameTree(detailedProfile).tree!;
    const stubCanvas = document.createElement('canvas');
    stubCanvas.getContext = (() => null) as unknown as typeof stubCanvas.getContext;
    const nullCtxStats = paintFlameGraph({
      host: graph,
      canvas: stubCanvas,
      tree: parsedTree,
      view: buildFlameZoomView(parsedTree, undefined, ''),
      mode: 'flame',
      differential: false,
      rtl: false,
      cssWidth: 400,
      activeIndex: 0,
      hoverIndex: 1,
      canvasFocused: true,
    });
    expect(nullCtxStats.drawnFrames).to.equal(0);

    // Direct painter with hoverIndex on a culled frame, then a thin sliver, and activeIndex with focus ring
    const realCanvas = document.createElement('canvas');
    const culledIdx = parsedTree.byId.get('culled')!;
    const sliverIdx = parsedTree.byId.get('sliver')!;
    const focusedStats = paintFlameGraph({
      host: graph,
      canvas: realCanvas,
      tree: parsedTree,
      view: buildFlameZoomView(parsedTree, undefined, ''),
      mode: 'flame',
      differential: true,
      rtl: false,
      cssWidth: 300,
      activeIndex: 0,
      hoverIndex: culledIdx,
      canvasFocused: true,
    });
    expect(focusedStats.culledFrames).to.be.greaterThan(0);

    const sliverStats = paintFlameGraph({
      host: graph,
      canvas: realCanvas,
      tree: parsedTree,
      view: buildFlameZoomView(parsedTree, undefined, ''),
      mode: 'flame',
      differential: false,
      rtl: false,
      cssWidth: 600,
      activeIndex: 0,
      hoverIndex: sliverIdx,
      canvasFocused: false,
    });
    expect(sliverStats.drawnFrames).to.be.greaterThan(0);
  });

  it('updates tooltip via CSSOM without repainting canvas or re-rendering on same-frame pointermove', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 600px">
        <lr-flame-graph with-data-table .data=${PROFILE}></lr-flame-graph>
      </div>
    `);
    const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const stage = graph.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!;
    const rect = canvas.getBoundingClientRect();

    // Enter the root frame on the bottom row once.
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + 40,
        clientY: rect.top + 2 * FLAME_ROW_PITCH + 10,
      }),
    );
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="tooltip"]') !== null).to.equal(true);
    const initialX = stage.style.getPropertyValue('--_lr-flame-tooltip-x');

    const ctx = canvas.getContext('2d')!;
    let fillRectCalls = 0;
    const originalFillRect = ctx.fillRect.bind(ctx);
    ctx.fillRect = (...args: Parameters<typeof ctx.fillRect>) => {
      fillRectCalls += 1;
      return originalFillRect(...args);
    };
    let updateCalls = 0;
    const originalRequestUpdate = graph.requestUpdate.bind(graph);
    graph.requestUpdate = ((...args: Parameters<typeof graph.requestUpdate>) => {
      updateCalls += 1;
      return originalRequestUpdate(...args);
    }) as typeof graph.requestUpdate;

    try {
      for (let dx = 1; dx <= 10; dx += 1) {
        canvas.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            clientX: rect.left + 40 + dx * 4,
            clientY: rect.top + 2 * FLAME_ROW_PITCH + 10,
          }),
        );
      }
      await graph.updateComplete;
      expect(fillRectCalls).to.equal(0);
      expect(updateCalls).to.equal(0);
      expect(stage.style.getPropertyValue('--_lr-flame-tooltip-x')).to.not.equal(initialX);

      // Toggling the summary table must not trigger an unnecessary canvas repaint either.
      graph.withDataTable = false;
      await graph.updateComplete;
      expect(fillRectCalls).to.equal(0);
    } finally {
      ctx.fillRect = originalFillRect;
      graph.requestUpdate = originalRequestUpdate;
    }
  });

  it('flips bottom-row tooltips inside stage bounds and tracks RTL pointer coordinates without inverting', async () => {
    const ltrWrap = await fixture<HTMLDivElement>(html`
      <div style="width: 600px">
        <lr-flame-graph .data=${PROFILE}></lr-flame-graph>
      </div>
    `);
    const ltrGraph = ltrWrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await ltrGraph.updateComplete;
    const ltrCanvas = ltrGraph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const ltrStage = ltrGraph.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!;
    const ltrRect = ltrCanvas.getBoundingClientRect();

    // Hover bottom root row: tooltip must flip/clamp inside the stage instead of clipping below it.
    ltrCanvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: ltrRect.left + 80,
        clientY: ltrRect.bottom - 6,
      }),
    );
    await ltrGraph.updateComplete;
    const ltrTooltip = ltrGraph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const ltrStageRect = ltrStage.getBoundingClientRect();
    const ltrTooltipRect = ltrTooltip.getBoundingClientRect();
    expect(ltrTooltipRect.height).to.be.greaterThan(0);
    expect(ltrTooltipRect.top).to.be.at.least(ltrStageRect.top - 1);
    expect(ltrTooltipRect.bottom).to.be.at.most(ltrStageRect.bottom + 1);

    // RTL: hovering near physical right places tooltip in right half; hovering near physical left places it in left half.
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div style="width: 600px" dir="rtl">
        <lr-flame-graph .data=${PROFILE}></lr-flame-graph>
      </div>
    `);
    const rtlGraph = rtlWrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await rtlGraph.updateComplete;
    const rtlCanvas = rtlGraph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rtlStage = rtlGraph.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!;
    const rtlRect = rtlCanvas.getBoundingClientRect();
    const rtlStageRect = rtlStage.getBoundingClientRect();
    const rtlMidX = (rtlStageRect.left + rtlStageRect.right) / 2;

    rtlCanvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rtlRect.right - 20,
        clientY: rtlRect.bottom - 8,
      }),
    );
    await rtlGraph.updateComplete;
    const rtlTooltip = rtlGraph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const rightHoverRect = rtlTooltip.getBoundingClientRect();
    expect(rightHoverRect.left).to.be.at.least(rtlStageRect.left - 1);
    expect(rightHoverRect.right).to.be.at.most(rtlStageRect.right + 1);
    expect(rightHoverRect.top).to.be.at.least(rtlStageRect.top - 1);
    expect(rightHoverRect.bottom).to.be.at.most(rtlStageRect.bottom + 1);
    expect((rightHoverRect.left + rightHoverRect.right) / 2).to.be.greaterThan(rtlMidX - 40);

    rtlCanvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rtlRect.left + 20,
        clientY: rtlRect.bottom - 8,
      }),
    );
    await rtlGraph.updateComplete;
    const leftHoverRect = rtlGraph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!.getBoundingClientRect();
    expect(leftHoverRect.left).to.be.at.least(rtlStageRect.left - 1);
    expect(leftHoverRect.right).to.be.at.most(rtlStageRect.right + 1);
    expect(leftHoverRect.top).to.be.at.least(rtlStageRect.top - 1);
    expect(leftHoverRect.bottom).to.be.at.most(rtlStageRect.bottom + 1);
    expect((leftHoverRect.left + leftHoverRect.right) / 2).to.be.lessThan(rtlMidX + 40);
  });

  it('repairs keyboard focus on zoom reset and table-row zoom instead of dropping focus to document.body', async () => {
    const graph = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph with-data-table focused-id="auth" .data=${PROFILE}></lr-flame-graph>
    `);
    await graph.updateComplete;

    // 1. Activate [part="reset-button"] which unmounts when returning to root.
    const resetBtn = graph.shadowRoot!.querySelector<HTMLButtonElement>('[part="reset-button"]')!;
    resetBtn.focus();
    expect(graph.shadowRoot!.activeElement === resetBtn).to.equal(true);
    resetBtn.click();
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="reset-button"]') === null).to.equal(true);
    expect(document.activeElement === graph).to.equal(true);
    expect(graph.shadowRoot!.activeElement !== null).to.equal(true);
    expect(graph.shadowRoot!.activeElement?.isConnected).to.equal(true);

    // 2. Focus the last table-row button (a leaf) and activate it so the table shrinks to 1 row.
    const rowButtons = [...graph.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="table-row-button"]')];
    expect(rowButtons.length).to.be.greaterThan(2);
    const lastButton = rowButtons.at(-1)!;
    lastButton.focus();
    expect(graph.shadowRoot!.activeElement === lastButton).to.equal(true);
    lastButton.click();
    await graph.updateComplete;
    expect(lastButton.isConnected).to.equal(false);
    expect(document.activeElement === graph).to.equal(true);
    expect(graph.shadowRoot!.activeElement !== null).to.equal(true);
    expect(graph.shadowRoot!.activeElement?.isConnected).to.equal(true);
  });

  it('aligns 1-row canvas backing height and lower-half pointer hit testing with CSS min-block-size', async () => {
    const singleNode: LyraFlameNode = { id: 'solo', name: 'soloRoot', value: 42 };
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 480px">
        <lr-flame-graph .data=${singleNode}></lr-flame-graph>
      </div>
    `);
    const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;

    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    expect(rect.height).to.be.at.least(36);
    expect(graph.paintStats!.cssHeight).to.be.closeTo(rect.height, 1);

    const hovers: Array<LyraFlameHoverDetail> = [];
    const selects: Array<LyraFlameFrameDetail> = [];
    graph.addEventListener('lr-frame-hover', (e) => hovers.push(e.detail));
    graph.addEventListener('lr-frame-select', (e) => selects.push(e.detail));

    // Pointer in the lower half (past the default 24px row pitch) must still hit the 1-row frame.
    const lowerY = rect.top + rect.height - 4;
    canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + 80, clientY: lowerY }));
    await graph.updateComplete;
    expect(hovers.at(-1)?.frame?.id).to.equal('solo');

    canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + 80, clientY: lowerY }));
    await graph.updateComplete;
    expect(selects.at(-1)?.id).to.equal('solo');
  });

  it('emits an empty lr-frame-hover leave event when a data update clears active hover', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 480px">
        <lr-flame-graph .data=${PROFILE}></lr-flame-graph>
      </div>
    `);
    const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();

    const hovers: Array<LyraFlameHoverDetail> = [];
    graph.addEventListener('lr-frame-hover', (e) => hovers.push(e.detail));

    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + 80,
        clientY: rect.top + 2 * FLAME_ROW_PITCH + 8,
      }),
    );
    await graph.updateComplete;
    expect(hovers.at(-1)?.frame?.id).to.equal('root');

    graph.data = { id: 'next-root', name: 'nextRoot', value: 50 };
    await graph.updateComplete;
    expect(hovers.at(-1)?.frame).to.equal(null);
  });

  it('isolates code symbols, differential deltas, and numeric table cells under RTL', async () => {
    const rtlProfile: LyraFlameNode = {
      id: 'root',
      name: 'http.server::handleRequest',
      value: 200,
      baselineValue: 150,
      detail: 'handler.ts:42',
      children: [
        {
          id: 'child',
          name: 'db.pool::query',
          value: 120,
          baselineValue: 180,
          detail: 'pool.ts:19',
        },
      ],
    };
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 560px" dir="rtl">
        <lr-flame-graph
          dir="rtl"
          differential
          focused-id="child"
          with-data-table
          .data=${rtlProfile}
        ></lr-flame-graph>
      </div>
    `);
    const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
    await graph.updateComplete;

    // Hover child row to render tooltip and inspect the focused child frame.
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + 80,
        clientY: rect.bottom - FLAME_ROW_PITCH - 8,
      }),
    );
    await graph.updateComplete;

    const ltrIsolatedSelectors = [
      '[part~="breadcrumb-item"]',
      '.details-name',
      '[part="tooltip"] strong',
      '[part="table-row-button"]',
    ];
    for (const selector of ltrIsolatedSelectors) {
      const nodes = [...graph.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
      expect(nodes.length, selector).to.be.greaterThan(0);
      for (const node of nodes) {
        const style = getComputedStyle(node);
        expect(style.direction, selector).to.equal('ltr');
        expect(style.unicodeBidi, selector).to.equal('isolate');
      }
    }

    const detailsMetrics = graph.shadowRoot!.querySelector<HTMLElement>('.details-metrics')!;
    const tooltip = graph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect(getComputedStyle(detailsMetrics).unicodeBidi).to.equal('isolate');
    expect(getComputedStyle(tooltip).unicodeBidi).to.equal('isolate');
    expect(detailsMetrics.querySelectorAll('bdi[dir="ltr"]').length).to.be.at.least(4);
    expect(detailsMetrics.querySelector('bdi[dir="auto"]')?.textContent).to.equal('pool.ts:19');

    const tableCells = [...graph.shadowRoot!.querySelectorAll<HTMLTableCellElement>('[part="table"] tbody td:not(:first-child)')];
    expect(tableCells.length).to.equal(5);
    for (const cell of tableCells) {
      expect(cell.querySelector('bdi')?.getAttribute('dir')).to.equal('ltr');
    }
  });

  it('formats metrics and tooltip separator through localized chartValueLabel, accessibleLabelSeparator, and Intl.ListFormat', async () => {
    const graph = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph
        lang="fr-FR"
        differential
        .data=${{
          id: 'root',
          name: 'request',
          value: 100,
          baselineValue: 80,
          detail: 'handler.ts:4',
        }}
        .strings=${{
          flameGraphColumnSelf: 'Propre',
          flameGraphColumnDiff: 'Écart',
          chartValueLabel: '{label} : {value}',
          accessibleLabelSeparator: ' | ',
        }}
      ></lr-flame-graph>
    `);
    await graph.updateComplete;

    const detailsText = graph.shadowRoot!.querySelector<HTMLElement>('.details-metrics')!.textContent!;
    expect(detailsText).to.include('Propre : ');
    expect(detailsText).to.include('Écart : ');
    expect(detailsText).to.not.include(' · ');

    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + 40,
      clientY: rect.bottom - 8,
    }));
    await graph.updateComplete;
    const tooltipText = graph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!.textContent!;
    expect(tooltipText).to.include(' | ');
    expect(tooltipText).to.not.include(' — ');
  });

  it('localizes displayed depth and all counts via effectiveLocale while preserving pluralCount', async () => {
    const children: LyraFlameNode[] = Array.from({ length: 1_200 }, (_, index) => ({
      id: `leaf-${index}`,
      name: `workerTask-${index}`,
      value: 1,
    }));
    const arFmt = new Intl.NumberFormat('ar-EG');
    const graph = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph
        lang="ar-EG"
        query="workerTask"
        with-data-table
        .data=${{ id: 'root', name: 'root', value: 1_200, children }}
        .strings=${{
          ...LYRA_DEFAULT_STRINGS,
          flameGraphMatchedSummary: {
            one: 'one:{percent}:{count}',
            other: 'other:{percent}:{count}',
          },
          flameGraphTableLimit: {
            one: 'one:{shown}/{total}',
            other: 'other:{shown}/{total}',
          },
          flameGraphFrameAnnouncement: '{name}|depth={depth}',
        }}
      ></lr-flame-graph>
    `);
    await graph.updateComplete;

    const matchSummary = graph.shadowRoot!.querySelector<HTMLElement>('[part="match-summary"]')!.textContent!.trim();
    expect(matchSummary).to.include(`:${arFmt.format(1_200)}`);
    expect(matchSummary).to.not.include('1200');

    const tableLimit = graph.shadowRoot!.querySelector<HTMLElement>('[part="table-limit"]')!.textContent!.trim();
    expect(tableLimit).to.include(`/${arFmt.format(1_201)}`);
    expect(tableLimit).to.not.include('1201');

    const depthCells = [...graph.shadowRoot!.querySelectorAll<HTMLTableCellElement>('[part="table"] tbody tr td:nth-child(2)')]
      .map((cell) => cell.textContent!.trim());
    expect(depthCells).to.include(arFmt.format(0));
    expect(depthCells).to.include(arFmt.format(1));

    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    canvas.focus();
    await graph.updateComplete;
    const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
    expect(sink.textContent).to.include(`depth=${arFmt.format(0)}`);
  });
});

it('keeps the canvas outlines inside the clipping stage and in the documented color', async () => {
  const el = await fixture<LyraFlameGraph>(html`<lr-flame-graph label="Profile" style="--lr-flame-graph-focus-ring-color: rgb(1, 2, 3)"
    .data=${{ id: 'root', name: 'root', value: 9 }}></lr-flame-graph>`);
  const canvas = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;
  try {
    await hoverUntilMatched(canvas, 'the canvas is hovered');
    expect(getComputedStyle(canvas).outlineStyle).to.not.equal('none');
    expect(parseFloat(getComputedStyle(canvas).outlineOffset)).to.be.lessThan(0);
  } finally {
    await resetMouse();
  }
  await focusByKeyboard(canvas);
  const focused = getComputedStyle(canvas);
  expect(focused.outlineColor).to.equal('rgb(1, 2, 3)');
  expect(parseFloat(focused.outlineOffset)).to.be.lessThan(0);
});
