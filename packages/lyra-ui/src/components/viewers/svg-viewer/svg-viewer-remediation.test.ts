import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraSvgViewer } from '../../lr-svg-viewer.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const originalFetch = window.fetch;
afterEach(() => { window.fetch = originalFetch; });

async function svgViewer(width: number, height: number, capped = true, zoomable = false) {
  window.fetch = (() => Promise.resolve(new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" /></svg>`))) as typeof fetch;
  const viewer = await fixture<LyraSvgViewer>(html`<lr-svg-viewer style="inline-size:320px" .maxHeight=${capped ? '160px' : ''}
    .zoomable=${zoomable} src="https://example.test/diagram.svg"></lr-svg-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="svg"] svg') !== null);
  return { viewer, svg: viewer.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"] svg')!, body: viewer.shadowRoot!.querySelector<HTMLElement>('[part="body"]')! };
}

for (const [width, height] of [[200, 1000], [1000, 200]]) {
  for (const zoomable of [false, true]) {
    it(`keeps the capped ${width}×${height} SVG origin and bottom reachable with zoomable=${zoomable}`, async () => {
      const { svg, body } = await svgViewer(width!, height!, true, zoomable);
      body.scrollTop = 0;
      expect(svg.getBoundingClientRect().top).to.be.at.least(body.getBoundingClientRect().top);
      body.scrollTop = body.scrollHeight;
      await waitUntil(() => svg.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 1);
    });
  }
}

it('preserves centered fitting SVGs, uncapped height, and the zoom wrapper', async () => {
  const small = await svgViewer(60, 60);
  const body = small.body.getBoundingClientRect();
  const svg = small.svg.getBoundingClientRect();
  expect(svg.top + svg.height / 2).to.be.closeTo(body.top + body.height / 2, 1);
  expect(svg.left + svg.width / 2).to.be.closeTo(body.left + body.width / 2, 1);
  const tall = await svgViewer(200, 1000, false);
  expect(tall.body.clientHeight).to.be.at.least(1000);
  const zoomed = await svgViewer(60, 60, true, true);
  expect(zoomed.viewer.shadowRoot!.querySelectorAll('lr-pan-zoom').length).to.equal(1);
});

it('refuses an SVG whose nested <use> references fan out past the clone ceiling', async () => {
  const fanout = (levels: number): string => {
    let defs = '<g id="g0"><rect width="1" height="1"/></g>';
    for (let level = 1; level <= levels; level++) defs += `<g id="g${level}">${`<use href="#g${level - 1}"/>`.repeat(10)}</g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><defs>${defs}</defs><use href="#g${levels}"/></svg>`;
  };
  const render = async (markup: string): Promise<LyraSvgViewer> => {
    window.fetch = (() => Promise.resolve(new Response(markup))) as typeof fetch;
    const viewer = await fixture<LyraSvgViewer>(html`<lr-svg-viewer src="https://example.test/fanout.svg"></lr-svg-viewer>`);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="error"], [part="svg"] svg') !== null);
    return viewer;
  };
  const modest = await render(fanout(3));
  expect(modest.shadowRoot!.querySelectorAll('[part="svg"] use').length).to.equal(31);
  const exploding = await render(fanout(5));
  expect(exploding.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('This document is too large to preview.');
  expect(exploding.shadowRoot!.querySelector('use') === null).to.be.true;
});

it('keeps region borders inside their rect and themes overlapping-highlight actions like native controls', async () => {
  window.fetch = (() => Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200"/></svg>'))) as typeof fetch;
  const viewer = await fixture<LyraSvgViewer>(html`<lr-svg-viewer style="font-family: monospace" src="https://example.test/overlap.svg"
    .highlights=${[
      { id: 'a', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 5, height: 5 } } },
      { id: 'b', anchor: { kind: 'region', rect: { x: 11, y: 11, width: 5, height: 5 } } },
    ]}></lr-svg-viewer>`);
  viewer.activeHighlightId = 'b';
  await waitUntil(() => viewer.shadowRoot!.querySelectorAll('[part="region-highlight-action"]').length === 2, 'actions never rendered');
  expect(getComputedStyle(viewer.shadowRoot!.querySelector('[part="region-highlight"]')!).boxSizing).to.equal('border-box');
  const actions = [...viewer.shadowRoot!.querySelectorAll<HTMLElement>('[part="region-highlight-action"]')];
  const current = actions.find((action) => action.getAttribute('aria-current') === 'true')!;
  const resting = actions.find((action) => action !== current)!;
  expect(getComputedStyle(resting).fontFamily).to.equal('monospace');
  expect(getComputedStyle(resting).overflowWrap).to.equal('anywhere');
  expect([getComputedStyle(resting).outlineStyle, getComputedStyle(current).outlineStyle]).to.deep.equal(['none', 'solid']);
});

it('resolves a structurally equal region anchor past a highlight whose rect is missing', async () => {
  window.fetch = (() => Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200"/></svg>'))) as typeof fetch;
  const rect = { x: 10, y: 10, width: 20, height: 20 };
  const viewer = await fixture<LyraSvgViewer>(html`<lr-svg-viewer src="https://example.test/same.svg"
    .highlights=${[{ id: 'missing-rect', anchor: { kind: 'region', rect: undefined } }, { id: 'valid', anchor: { kind: 'region', rect } }]}></lr-svg-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="svg"] svg') !== null);
  expect(await viewer.scrollToAnchor({ kind: 'region', rect: { ...rect } })).to.equal(true);
});

describe('lr-svg-viewer source supersession and body focus', () => {
  it('draws an inset keyboard focus ring on the scrollable body', async () => {
    const { viewer, body } = await svgViewer(1200, 1200);
    await waitUntil(() => body.getAttribute('tabindex') === '0');
    await focusByKeyboard(body);
    expect(viewer.shadowRoot!.activeElement === body).to.equal(true);
    const style = getComputedStyle(body);
    expect(style.outlineStyle).to.equal('solid');
    expect(Number.parseFloat(style.outlineOffset)).to.be.at.most(-Number.parseFloat(style.outlineWidth));
  });

  it('never commits a response for a src that was replaced before its update ran', async () => {
    await loadDompurify();
    let openGate: () => void = () => undefined;
    let gate: Promise<void> | undefined;
    class GatedSvgViewer extends LyraSvgViewer {
      protected override async scheduleUpdate(): Promise<unknown> {
        if (gate) await gate;
        return super.scheduleUpdate();
      }
    }
    if (!customElements.get('test-gated-svg-viewer')) customElements.define('test-gated-svg-viewer', GatedSvgViewer);
    let resolveFirst: (response: Response) => void = () => undefined;
    window.fetch = ((input: RequestInfo | URL) => String(input).endsWith('/first.svg')
      ? new Promise<Response>(resolve => { resolveFirst = resolve; })
      : Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg"><text>second</text></svg>'))) as typeof fetch;
    const viewer = await fixture<GatedSvgViewer>(html`<test-gated-svg-viewer src="https://example.test/first.svg"></test-gated-svg-viewer>`);
    const loads: string[] = [];
    viewer.addEventListener('lr-load', () => loads.push(viewer.shadowRoot!.querySelector('[part="svg"]')?.textContent?.trim() ?? ''));
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="spinner"]') !== null);
    gate = new Promise<void>(resolve => { openGate = resolve; });
    viewer.src = 'https://example.test/second.svg';
    resolveFirst(new Response('<svg xmlns="http://www.w3.org/2000/svg"><text>first</text></svg>'));
    await aTimeout(50);
    gate = undefined;
    openGate();
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="svg"]')?.textContent?.includes('second'));
    await viewer.updateComplete;
    expect(loads).to.deep.equal(['second']);
  });
});
