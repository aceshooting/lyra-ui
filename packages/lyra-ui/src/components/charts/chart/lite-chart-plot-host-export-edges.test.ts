import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { digestForTemplateResult, hydrate } from '@lit-labs/ssr-client';
import { render, svg } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { registerLyraLocale } from '../../../internal/localization-runtime.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraChartFormatter, LyraChartFormatterContext } from './chart.class.js';
import { exportLiteChartStandaloneSvg } from './lite-chart-export.js';
import { LiteChartPlot, pointerSvgPosition } from './lite-chart-plot.js';

expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));

async function mountChart(
  setup: (el: LyraLiteChart) => void,
  width = 360,
  height = 200,
): Promise<LyraLiteChart> {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  el.style.inlineSize = `${width}px`;
  el.style.blockSize = `${height}px`;
  setup(el);
  host.append(el);
  await waitUntil(() => {
    const sized = el as unknown as { plotWidth: number; plotHeight: number };
    return sized.plotWidth > 0 && sized.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

function internalPlot(el: LyraLiteChart): LiteChartPlot {
  return (el as unknown as { plot: LiteChartPlot }).plot;
}

describe('lr-lite-chart lazy resetZoom lifecycle', () => {
  // Runs first in this fresh module instance before lite-chart-zoom.js has been loaded.
  it('lazily loads the zoom controller on resetZoom() before zoomable has ever rendered, then reuses cached ctor', async () => {
    const el = await mountChart((chart) => {
      chart.labels = ['A', 'B', 'C', 'D'];
      chart.datasets = [{ label: 'S', data: [1, 2, 3, 4] }];
    });
    const zoomEvents: boolean[] = [];
    el.addEventListener('lr-zoom', (e) => zoomEvents.push(e.detail.zoomed));

    // Synchronously set xRange and call resetZoom() twice while zoom module is unloaded / pending load.
    el.xRange = { startIndex: 1, endIndex: 2 };
    el.resetZoom();
    el.resetZoom();
    await waitUntil(() => zoomEvents.length >= 1, 'lazy resetZoom emits lr-zoom');
    expect(zoomEvents[0]).to.equal(false);
    expect(el.xRange).to.equal(null);
    await el.updateComplete;

    // Now zoomCtor is cached: a fresh chart without zoomable instantiates from zoomCtor synchronously.
    const second = await mountChart((chart) => {
      chart.labels = ['A', 'B', 'C', 'D'];
      chart.datasets = [{ label: 'S', data: [1, 2, 3, 4] }];
    });
    const secondEvents: boolean[] = [];
    second.addEventListener('lr-zoom', (e) => secondEvents.push(e.detail.zoomed));
    second.xRange = { startIndex: 1, endIndex: 2 };
    second.resetZoom();
    expect(secondEvents).to.deep.equal([false]);
    expect(second.xRange).to.equal(null);

    // Calling resetZoom() again after zoom instance exists takes the direct path.
    second.xRange = { startIndex: 0, endIndex: 1 };
    second.resetZoom();
    expect(secondEvents).to.deep.equal([false, false]);
  });
});

describe('lr-lite-chart host interactions, streaming, and locale overrides', () => {
  it('toggles legendGroup series off, back on, and respects cancellation', async () => {
    const el = await mountChart((chart) => {
      chart.withLegend = true;
      chart.labels = ['A', 'B'];
      chart.datasets = [
        { label: 'One', data: [10, 20], legendGroup: 'Grouped' },
        { label: 'Two', data: [5, 15], legendGroup: 'Grouped' },
      ];
    });
    const button = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
    const committed: boolean[] = [];
    el.addEventListener('lr-legend-visibility-change', (e) => committed.push(e.detail.visible));

    button().click();
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([0, 1]);
    expect(committed).to.deep.equal([false]);

    // Second click shows all grouped series again.
    button().click();
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([]);
    expect(committed).to.deep.equal([false, true]);

    // Canceling lr-legend-visibility-change-request prevents the group toggle.
    const cancel = (e: Event) => e.preventDefault();
    el.addEventListener('lr-legend-visibility-change-request', cancel);
    button().click();
    await el.updateComplete;
    el.removeEventListener('lr-legend-visibility-change-request', cancel);
    expect(el.hiddenDatasets).to.deep.equal([]);
    expect(committed).to.deep.equal([false, true]);
  });

  it('tracks focus-visible ring transitions on hit groups and ignores non-element focusin targets', async () => {
    const el = await mountChart((chart) => {
      chart.labels = ['A', 'B', 'C'];
      chart.datasets = [{ label: 'S', data: [10, 20, 30] }];
    });
    const bars = [...el.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="bar"]')];
    const groups = bars.map((bar) => bar.parentElement!);

    await focusByKeyboard(bars[0]!);
    expect(groups[0]!.hasAttribute('data-focus-visible')).to.equal(true);

    // A focusin on another element without an intervening focusout clears the prior group's ring.
    bars[1]!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(groups[0]!.hasAttribute('data-focus-visible')).to.equal(false);

    // Non-element target (Text node) on svg focusin does not throw.
    const svgEl = el.shadowRoot!.querySelector('svg')!;
    const text = document.createTextNode('label');
    svgEl.append(text);
    text.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    text.remove();
  });

  it('flushes pending direct canvas streams on export, snapshot, click, keydown, settle timer, focusout, and zoom drag', async () => {
    const n = 200;
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.zoomable = true;
      chart.labels = Array.from({ length: n }, (_, i) => `t${i}`);
      chart.datasets = [{ label: 'Stream', data: new Float64Array(Array.from({ length: n }, (_, i) => 20 + (i % 10))) }];
    }, 400, 200);
    const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    const crosshair = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!;
    const rect = svgEl.getBoundingClientRect();

    // Pending stream flushed by exportData('png').
    el.appendData('t200', [25], n);
    expect(el.exportData('png').startsWith('data:image/png;base64,')).to.equal(true);

    // Pending stream flushed by snapshotPng().
    el.appendData('t201', [26], n);
    expect((await el.snapshotPng({ width: 200, height: 100 })).startsWith('data:image/png;base64,')).to.equal(true);

    // Pending stream flushed by click and keydown.
    const activations: number[] = [];
    el.addEventListener('lr-point-activate', (e) => activations.push(e.detail.index));
    el.appendData('t202', [24], n);
    svgEl.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.5,
      clientY: rect.top + rect.height * 0.5,
    }));
    expect(activations.length).to.equal(1);

    el.appendData('t203', [23], n);
    svgEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(crosshair.hidden).to.equal(false);

    // Focusout on canvas SVG hides crosshair.
    svgEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(crosshair.hidden).to.equal(true);

    // Singular CTM during canvas pointermove and click falls back safely (using #canvasLastHit when present, else no-op).
    const origCtm = svgEl.getScreenCTM.bind(svgEl);
    svgEl.getScreenCTM = () => new DOMMatrix([0, 0, 0, 0, 0, 0]);
    try {
      svgEl.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + 80, clientY: rect.top + 80 }));
      svgEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + 80, clientY: rect.top + 80 }));
      // Clear lastHit via pointerleave, then click with singular CTM -> no activation.
      svgEl.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
      const countBefore = activations.length;
      svgEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + 80, clientY: rect.top + 80 }));
      expect(activations.length).to.equal(countBefore);
    } finally {
      svgEl.getScreenCTM = origCtm;
    }

    // Active zoom drag suppresses canvas hover crosshair.
    svgEl.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, button: 0, pointerId: 1, clientX: rect.left + rect.width * 0.3, clientY: rect.top + rect.height * 0.5,
    }));
    svgEl.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 1, clientX: rect.left + rect.width * 0.6, clientY: rect.top + rect.height * 0.5,
    }));
    svgEl.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }));
    await el.updateComplete;

    // wait-reason: wait past the 250ms direct-canvas stream settle timer so deferred table memos refresh.
    el.appendData('t204', [22], n);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await el.updateComplete;
    expect(el.labels.at(-1)).to.equal('t204');
  });

  it('handles prepared reveal disconnect, prepared reset/error after reveal, keyboard zoom selection, and registered input-limit locales', async () => {
    const data = await prepareLyraSeriesData([
      {
        id: 's1',
        label: 'Series',
        input: {
          count: 4,
          revision: 1,
          read: (start, count) =>
            [{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 4 }].slice(start, start + count),
        },
      },
    ]);
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.preparedData = data;
    });
    expect(await el.revealSourcePoint({ seriesId: 's1', sourceIndex: 1 })).to.equal(true);
    // Resetting preparedData to invalid then null exercises #preparedRequests.setSource(undefined, undefined) in both paths.
    el.preparedData = { invalid: true } as unknown as LyraLiteChart['preparedData'];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="error"]') !== null).to.equal(true);
    el.preparedData = null;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);

    // Disconnecting while revealSourcePoint awaits updateComplete returns false cleanly.
    el.preparedData = data;
    const pendingReveal = el.revealSourcePoint({ seriesId: 's1', sourceIndex: 2 });
    el.remove();
    expect(await pendingReveal).to.equal(false);

    // Shift+ArrowRight extends zoom selection on an SVG bar chart.
    const zoomBar = await mountChart((chart) => {
      chart.zoomable = true;
      chart.labels = ['A', 'B', 'C', 'D'];
      chart.datasets = [{ label: 'S', data: [1, 2, 3, 4] }];
    });
    const firstBar = zoomBar.shadowRoot!.querySelector<SVGGraphicsElement>('[part="bar"]')!;
    firstBar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
    await zoomBar.updateComplete;
    expect(zoomBar.shadowRoot!.querySelector('[part="zoom-selection"]') !== null).to.equal(true);

    // Registered locale overriding liteChartInputLimitFirst wins over chartInputLimit,
    // while a locale defining only chartInputLimit falls back to chartInputLimit.
    registerLyraLocale('en-x-litespec', {
      chartInputLimit: 'Generic limit',
      liteChartInputLimitFirst: 'Specific first limit',
    });
    registerLyraLocale('en-x-litegen', {
      chartInputLimit: 'Generic english limit',
    });
    const localized = await mountChart((chart) => {
      chart.locale = 'en-x-litespec';
      chart.labels = Array.from({ length: 10_005 }, (_, i) => `k${i}`);
      chart.datasets = [{ label: 'S', data: [1, 2] }];
    });
    expect(localized.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal('Specific first limit');
    localized.locale = 'en-x-litegen';
    await localized.updateComplete;
    expect(localized.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal('Generic english limit');
  });
});

describe('lite-chart-plot edge cases', () => {
  it('returns undefined from pointerSvgPosition on singular CTM or non-finite event coordinates', async () => {
    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.getScreenCTM = () => new DOMMatrix([0, 0, 0, 0, 0, 0]);
    expect(pointerSvgPosition(svgEl, new MouseEvent('click', { clientX: 10, clientY: 10 }))).to.equal(undefined);

    svgEl.getScreenCTM = () => new DOMMatrix([1, 0, 0, 1, 0, 0]);
    expect(pointerSvgPosition(svgEl, { clientX: Number.NaN, clientY: 10 } as MouseEvent)).to.equal(undefined);
  });

  it('adopts hydrated SVG <title> nodes (populated and empty) and recovers from text-node removal or detachment', async () => {
    const el = await mountChart((chart) => {
      chart.labels = ['A'];
      chart.datasets = [{ label: 'S', data: [1] }];
    });
    const plot = internalPlot(el);

    // 1. Hydrate a server-rendered `<title>Server</title>` with a text node between Lit hydration markers.
    const svgRoot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const groupA = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const titleTpl = (text: string) => svg`${plot.markTitle(text)}`;
    const hydratedTpl = titleTpl('Hydrated');
    const digest = digestForTemplateResult(hydratedTpl);
    groupA.innerHTML = `<!--lit-part ${digest}--><!--lit-part--><title>Server</title><!--/lit-part--><!--/lit-part-->`;
    svgRoot.append(groupA);
    const serverTitle = groupA.querySelector('title')!;
    hydrate(hydratedTpl, groupA);
    expect(groupA.querySelector('title') === serverTitle).to.equal(true);
    expect(serverTitle.textContent).to.equal('Hydrated');

    // Removing the inner text node and re-rendering updates via textContent cleanly.
    serverTitle.firstChild?.remove();
    render(titleTpl('Recovered'), groupA);
    expect(serverTitle.textContent).to.equal('Recovered');

    // Detaching the adopted <title> and re-rendering re-attaches it.
    serverTitle.remove();
    render(titleTpl('Reattached'), groupA);
    expect(groupA.querySelector('title') === serverTitle).to.equal(true);
    expect(serverTitle.textContent).to.equal('Reattached');

    // 2. Hydrate an empty server-rendered `<title></title>` (no text child) preceded by a non-title node.
    const groupB = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const emptyTpl = titleTpl('Filled');
    groupB.innerHTML = `<!--lit-part ${digestForTemplateResult(emptyTpl)}--><!--lit-part--><desc>ignored</desc><title></title><!--/lit-part--><!--/lit-part-->`;
    svgRoot.append(groupB);
    const emptyTitle = groupB.querySelector('title')!;
    hydrate(emptyTpl, groupB);
    expect(groupB.querySelector('title') === emptyTitle).to.equal(true);
    expect(emptyTitle.textContent).to.equal('Filled');
  });

  it('publishes sync on category-gap hover, resolves band-only syncPresentation, and guards delegated SVG handlers', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const owner = document.createElement('lr-lite-chart') as LyraLiteChart;
    const peer = document.createElement('lr-lite-chart') as LyraLiteChart;
    for (const chart of [owner, peer]) {
      chart.style.inlineSize = '360px';
      chart.style.blockSize = '180px';
      chart.syncGroup = 'gap-and-band-sync';
      chart.labels = ['A', 'B', 'C'];
    }
    owner.missingCategories = [1];
    owner.datasets = [{ label: 'Owner', data: [10, null, 30] }];
    // Peer has no bar, no gap-mark, and no category-gap at index 1, only a categoryBand covering it.
    peer.categoryBands = [{ start: 1, end: 1, label: 'Maintenance' }];
    peer.datasets = [{ label: 'Peer', data: [4, null, 8] }];
    wrapper.append(owner, peer);
    await waitUntil(() =>
      owner.shadowRoot!.querySelector('[part="category-gap"]') !== null &&
      peer.shadowRoot!.querySelector('[part="bar"]') !== null &&
      owner.shadowRoot!.querySelector('[part="bar"] title') === null,
    );
    await owner.updateComplete;
    await peer.updateComplete;

    // Hovering category-gap on owner publishes sync to peer (band-only target resolves via svgEl fallback).
    const categoryGap = owner.shadowRoot!.querySelector<SVGRectElement>('[part="category-gap"]')!;
    categoryGap.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    await waitUntil(() => peer.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Maintenance') === true);

    // syncPresentation returns undefined when svg getScreenCTM() is null or when loading hides the svg.
    const peerPlot = internalPlot(peer);
    const peerSvg = peer.shadowRoot!.querySelector('svg')!;
    const origCtm = peerSvg.getScreenCTM.bind(peerSvg);
    peerSvg.getScreenCTM = () => null;
    try {
      expect(peerPlot.syncPresentation('B', 1)).to.equal(undefined);
    } finally {
      peerSvg.getScreenCTM = origCtm;
    }
    peer.loading = true;
    await peer.updateComplete;
    expect(peerPlot.syncPresentation('B', 1)).to.equal(undefined);

    // Delegated handler edge guards: non-element targets, detached category-target, invalid numeric attrs, missing siblings.
    const ownerPlot = internalPlot(owner);
    const textNode = document.createTextNode('x');
    ownerPlot.handleSvgMarkClick({ target: textNode } as unknown as MouseEvent);
    ownerPlot.handleSvgMarkFocusIn({ target: textNode } as unknown as FocusEvent);
    ownerPlot.handleSvgMarkKeyDown({ target: textNode } as unknown as KeyboardEvent);
    ownerPlot.handleSvgMarkPointerMove({ target: textNode } as unknown as PointerEvent);

    const orphanGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    orphanGroup.classList.add('mark-hit-group');
    const hitOnly = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hitOnly.setAttribute('data-mark-hit-target', 'bar');
    orphanGroup.append(hitOnly);
    ownerPlot.handleSvgMarkClick({ target: hitOnly } as unknown as MouseEvent);
    ownerPlot.handleSvgMarkPointerMove({ target: orphanGroup } as unknown as PointerEvent);

    const badMark = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    badMark.setAttribute('part', 'bar');
    badMark.setAttribute('data-mark-index', 'bad');
    badMark.setAttribute('data-dataset-index', 'bad');
    badMark.setAttribute('data-index', 'bad');
    ownerPlot.handleSvgMarkClick({ target: badMark } as unknown as MouseEvent);
    ownerPlot.handleSvgMarkKeyDown({ target: badMark } as unknown as KeyboardEvent);

    const detachedCategory = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    detachedCategory.setAttribute('part', 'category-target');
    detachedCategory.setAttribute('data-mark-index', '0');
    detachedCategory.setAttribute('data-index', '0');
    ownerPlot.handleSvgMarkClick({ target: detachedCategory } as unknown as MouseEvent);
    ownerPlot.handleSvgMarkKeyDown({ target: detachedCategory } as unknown as KeyboardEvent);

    // Keydown on <svg> (no [data-mark-index]) and on a mark without data-dataset-index; hoverBand when sync is disabled.
    const svgOnlyEvt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
    Object.defineProperty(svgOnlyEvt, 'target', { value: owner.shadowRoot!.querySelector('svg')! });
    ownerPlot.handleSvgMarkKeyDown(svgOnlyEvt);
    const noDiMark = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    noDiMark.setAttribute('part', 'bar');
    noDiMark.setAttribute('data-mark-index', '0');
    noDiMark.setAttribute('data-index', '0');
    const svgKeyEvt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
    Object.defineProperty(svgKeyEvt, 'target', { value: noDiMark });
    ownerPlot.handleSvgMarkKeyDown(svgKeyEvt);

    owner.syncGroup = '';
    await owner.updateComplete;
    ownerPlot.hoverBand(new PointerEvent('pointermove', { clientX: 50, clientY: 50 }), 0, 2);

    // emitNearestLinePoint when controls.svg() returns undefined falls back to currentTarget.ownerSVGElement.
    let activated: [number, number] | undefined;
    const standalonePlot = new LiteChartPlot(owner, (owner as unknown as { model: LiteChartPlot['model'] }).model, {
      ...ownerPlot.controls,
      svg: () => undefined,
      activate: (di, idx) => { activated = [di, idx]; },
    });
    const fakePoint = owner.shadowRoot!.querySelector('[part="bar"]')!;
    const evt = new MouseEvent('click', { detail: 1, clientX: 20, clientY: 20 });
    Object.defineProperty(evt, 'currentTarget', { value: fakePoint });
    standalonePlot.emitNearestLinePoint(evt, [{ datasetIndex: 0, index: 0, x: 10, y: 10 }], 0, 0);
    expect(activated).to.deep.equal([0, 0]);
  });
});

describe('lite-chart-export edge cases and inline center slot regression', () => {
  it('keeps uniformly styled inline slot="center" phrasing on one SVG <text> line while splitting distinct styles and <br>', async () => {
    const doughnut = await mountChart((chart) => {
      chart.type = 'doughnut';
      chart.labels = ['Pass', 'Fail'];
      chart.datasets = [{ label: 'Checks', data: [8, 2] }];
      const center = document.createElement('div');
      center.setAttribute('slot', 'center');
      center.style.color = 'rgba(15, 25, 35, 0.5)';
      center.style.fontSize = '16px';
      center.style.lineHeight = '24px';
      center.style.fontStyle = 'italic';
      center.style.letterSpacing = '2px';
      const num = document.createElement('span');
      num.textContent = '80';
      const pct = document.createElement('span');
      pct.textContent = '%';
      center.append(num, document.createComment('ignored'), pct);
      chart.append(center);
    });

    const markup = doughnut.exportStandaloneSvg();
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    const texts = [...parsed.querySelectorAll('[part="center"] text')];
    expect(texts.map((node) => node.textContent)).to.deep.equal(['80%']);
    expect(Number(texts[0]!.getAttribute('fill-opacity'))).to.be.closeTo(0.5, 0.01);
    expect(texts[0]!.getAttribute('font-style')).to.equal('italic');
    expect(texts[0]!.getAttribute('letter-spacing')).to.equal('2px');

    // Distinct inline styling, <br>, hidden elements, and direct text/comment nodes stay separated and filtered.
    doughnut.innerHTML = '';
    const mixed = document.createElement('div');
    mixed.setAttribute('slot', 'center');
    mixed.style.lineHeight = 'normal';
    const bold = document.createElement('strong');
    bold.textContent = '80%';
    const hidden1 = document.createElement('span');
    hidden1.style.display = 'none';
    hidden1.textContent = 'secret1';
    const hidden2 = document.createElement('span');
    hidden2.style.visibility = 'hidden';
    hidden2.textContent = 'secret2';
    const hidden3 = document.createElement('span');
    hidden3.hidden = true;
    hidden3.textContent = 'secret3';
    const sub = document.createElement('span');
    sub.textContent = 'Passing';
    mixed.append(bold, document.createElement('br'), hidden1, hidden2, hidden3, sub);
    doughnut.append(mixed, document.createComment('top-level-comment'));
    await doughnut.updateComplete;

    const mixedParsed = new DOMParser().parseFromString(doughnut.exportStandaloneSvg(), 'image/svg+xml');
    const mixedTexts = [...mixedParsed.querySelectorAll('[part="center"] text')];
    expect(mixedTexts.map((node) => node.textContent)).to.deep.equal(['80%', 'Passing']);
    expect(mixedTexts[0]!.getAttribute('font-weight')).to.equal('700');

    // Hidden-only center slot removes <foreignObject> cleanly.
    doughnut.innerHTML = '';
    const onlyHidden = document.createElement('span');
    onlyHidden.setAttribute('slot', 'center');
    onlyHidden.hidden = true;
    onlyHidden.textContent = 'Invisible';
    doughnut.append(onlyHidden);
    await doughnut.updateComplete;
    const emptyMarkup = doughnut.exportStandaloneSvg();
    expect(emptyMarkup.includes('<foreignObject')).to.equal(false);
    expect(emptyMarkup.includes('Invisible')).to.equal(false);
  });

  it('handles standalone SVG edge fallbacks, canvas PNG export errors, missing XMLSerializer, and formatted scatter CSV export', async () => {
    const doughnut = await mountChart((chart) => {
      chart.type = 'doughnut';
      chart.labels = ['A', 'B'];
      chart.datasets = [{ label: 'Share', data: [6, 4] }];
      const span = document.createElement('span');
      span.setAttribute('slot', 'center');
      span.textContent = 'Total';
      chart.append(span);
    });

    // Missing DOMParser returns serialized standalone SVG without throwing.
    const parserDesc = Object.getOwnPropertyDescriptor(window, 'DOMParser');
    try {
      Object.defineProperty(window, 'DOMParser', { configurable: true, value: undefined });
      expect(doughnut.exportStandaloneSvg().startsWith('<svg')).to.equal(true);
    } finally {
      if (parserDesc) Object.defineProperty(window, 'DOMParser', parserDesc);
    }

    // DOMParser returning parsererror or an SVG without <foreignObject> falls back to serialized standalone SVG.
    const OrigDOMParser = window.DOMParser;
    window.DOMParser = class FakeErrorDOMParser {
      parseFromString(): Document {
        return new OrigDOMParser().parseFromString('<parsererror>bad</parsererror>', 'application/xml');
      }
    } as unknown as typeof DOMParser;
    try {
      expect(doughnut.exportStandaloneSvg().startsWith('<svg')).to.equal(true);
    } finally {
      window.DOMParser = OrigDOMParser;
    }
    window.DOMParser = class FakeNoForeignDOMParser {
      parseFromString(): Document {
        return new OrigDOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'image/svg+xml');
      }
    } as unknown as typeof DOMParser;
    try {
      expect(doughnut.exportStandaloneSvg().startsWith('<svg')).to.equal(true);
    } finally {
      window.DOMParser = OrigDOMParser;
    }

    // Center line computed-style fallbacks when getComputedStyle returns blank/unparseable values.
    const centerSpan = doughnut.querySelector('[slot="center"]')!;
    const origGetComputedStyle = window.getComputedStyle.bind(window);
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (target === centerSpan) {
        return {
          display: 'inline',
          visibility: 'visible',
          color: '',
          fontSize: 'auto',
          lineHeight: 'auto',
          fontFamily: '',
          fontWeight: '',
          fontStyle: '',
          letterSpacing: '',
        } as unknown as CSSStyleDeclaration;
      }
      return origGetComputedStyle(target, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      const fallbackSvg = doughnut.exportStandaloneSvg();
      expect(fallbackSvg.includes('fill="rgb(0, 0, 0)"')).to.equal(true);
      expect(fallbackSvg.includes('font-family="sans-serif"')).to.equal(true);
      expect(fallbackSvg.includes('font-size="14px"')).to.equal(true);
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }

    // An SVG owned by a viewless document cannot be serialized as standalone and returns ''.
    const inertDoc = document.implementation.createDocument('http://www.w3.org/2000/svg', 'svg', null);
    expect(exportLiteChartStandaloneSvg(inertDoc.documentElement as unknown as SVGSVGElement, document)).to.equal('');

    // Synthetic <foreignObject> missing x/y/width/height attributes and [part="center"] wrapper still exports cleanly.
    const liveSvg = doughnut.shadowRoot!.querySelector('svg')!;
    const fo = liveSvg.querySelector('foreignObject')!;
    const savedAttrs = ['x', 'y', 'width', 'height'].map((name) => [name, fo.getAttribute(name)] as const);
    for (const [name] of savedAttrs) fo.removeAttribute(name);
    const centerDiv = fo.querySelector('[part="center"]');
    centerDiv?.removeAttribute('part');
    try {
      const exported = exportLiteChartStandaloneSvg(liveSvg, document);
      expect(exported.includes('Total')).to.equal(true);
    } finally {
      for (const [name, val] of savedAttrs) {
        if (val !== null) fo.setAttribute(name, val);
      }
      centerDiv?.setAttribute('part', 'center');
    }

    // Canvas-backed chart exportData('png') returns '' when display:none or getContext returns null.
    const canvasChart = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.labels = ['a', 'b', 'c'];
      chart.datasets = [{ label: 'S', data: [1, 2, 3] }];
    });
    canvasChart.style.display = 'none';
    expect(canvasChart.exportData('png')).to.equal('');
    canvasChart.style.display = '';

    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof origGetContext;
    try {
      expect(canvasChart.exportData('png')).to.equal('');
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }

    // Missing XMLSerializer returns '' for exportData('svg').
    const xmlDesc = Object.getOwnPropertyDescriptor(window, 'XMLSerializer');
    try {
      Object.defineProperty(window, 'XMLSerializer', { configurable: true, value: undefined });
      expect(canvasChart.exportData('svg')).to.equal('');
    } finally {
      if (xmlDesc) Object.defineProperty(window, 'XMLSerializer', xmlDesc);
    }

    // Scatter CSV export covers labeled points, unlabeled points, NaN skipping, and formatter hits/misses.
    const scatter = await mountChart((chart) => {
      chart.type = 'scatter';
      chart.datasets = [{
        label: 'Cluster',
        data: [],
        points: [
          { x: 1, y: 2, label: 'Peak' },
          { x: Number.NaN, y: 5 },
          { x: 3, y: 4 },
        ],
      }];
      chart.formatter = ((({ value, axis, index }: LyraChartFormatterContext) =>
        index === 0 ? `${axis}:${value}` : undefined) as unknown as LyraChartFormatter);
    });
    const csvRows = scatter.exportData('csv').split('\r\n');
    expect(csvRows).to.deep.equal([
      'series,label,x,y',
      'Cluster,Peak,x:1,y:2',
      'Cluster,,3,4',
    ]);
  });
});
