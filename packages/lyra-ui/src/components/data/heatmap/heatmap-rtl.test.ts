import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-heatmap.js";
import type { LyraHeatmap } from "../../lr-heatmap.js";

it("mirrors the low-to-high legend ramp in RTL", async () => {
  const wrapper = await fixture(html`
    <div dir="rtl">
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: [],
          colLabels: [],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    </div>
  `);
  const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
  const bar = el.shadowRoot!.querySelector('[part="legend"] .bar')!;

  expect(getComputedStyle(bar).transform).to.equal("matrix(-1, 0, 0, 1, 0, 0)");
});

it("mirrors a consumer-provided multi-stop palette without rewriting its color order", async () => {
  const wrapper = await fixture(html`
    <div dir="rtl">
      <lr-heatmap
        .colorSteps=${["#010203", "#040506", "#070809"]}
        .data=${{
          kind: "matrix",
          rowLabels: [],
          colLabels: [],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    </div>
  `);
  const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
  const gradient = el.style.getPropertyValue(
    "--lr-heatmap-color-steps-gradient"
  );
  const bar = el.shadowRoot!.querySelector('[part="legend"] .bar')!;

  expect(gradient).to.include("#010203, #040506, #070809");
  expect(getComputedStyle(bar).transform).to.equal("matrix(-1, 0, 0, 1, 0, 0)");
});

for (const [name, placement, data] of [
  ['matrix', 'bottom', { kind: 'matrix', rowLabels: ['A'], colLabels: ['1', '2'], values: [[1, 2]] }],
  ['matrix with the legend on top', 'top', { kind: 'matrix', rowLabels: ['A'], colLabels: ['1', '2'], values: [[1, 2]] }],
  ['calendar', 'bottom', { kind: 'calendar', days: [{ date: '2026-03-02', value: 1 }, { date: '2026-03-10', value: 2 }] }],
] as const) {
  it(`keeps the cell buttons of a ${name} on the painted cells in RTL`, async () => {
    const wrapper = await fixture(html`<div dir="rtl" style="inline-size: 600px">
      <lr-heatmap accessible-cells legend-placement=${placement} .data=${data}></lr-heatmap></div>`);
    const root = wrapper.querySelector('lr-heatmap')!.shadowRoot!;
    const canvas = root.querySelector<HTMLElement>('[part="canvas"]')!;
    await waitUntil(() => canvas.style.width !== '' && root.querySelector('[part="cell"]') !== null);
    const painted = canvas.getBoundingClientRect();
    expect(painted.width).to.be.lessThan(500);
    expect(root.querySelector('[part="cells"]')!.getBoundingClientRect().left).to.be.closeTo(painted.left, 1);
    for (const cell of root.querySelectorAll('[part="cell"]')) {
      const box = cell.getBoundingClientRect();
      expect(box.left).to.be.at.least(painted.left - 1);
      expect(box.right).to.be.at.most(painted.right + 1);
    }
  });
}

it('keeps the cell buttons on the painted cells of a canvas wider than its frame in RTL', async () => {
  const wrapper = await fixture(html`<div dir="rtl" style="inline-size: 160px">
    <lr-heatmap accessible-cells cell-size="40" .data=${{
      kind: 'matrix', rowLabels: ['A'], colLabels: Array.from({ length: 10 }, (_, index) => String(index)),
      values: [Array.from({ length: 10 }, (_, index) => index)],
    }}></lr-heatmap></div>`);
  const el = wrapper.querySelector('lr-heatmap')!;
  const root = el.shadowRoot!;
  const canvas = root.querySelector<HTMLElement>('[part="canvas"]')!;
  await waitUntil(() => canvas.style.width !== '' && root.querySelector('[part="cell"]') !== null);
  const painted = canvas.getBoundingClientRect();
  expect(painted.width).to.be.greaterThan(300);
  (el as unknown as { hoverCell: unknown }).hoverCell = { row: 0, col: 0 };
  await el.updateComplete;
  expect(root.querySelector('[part="cells"]')!.getBoundingClientRect().left).to.be.closeTo(painted.left, 1);
  expect(getComputedStyle(root.querySelector('[part="tooltip"]')!).direction, 'the tooltip keeps its own').to.equal('rtl');
});

for (const dir of ['rtl', 'ltr'] as const) {
  it(`reaches both ends of a canvas wider than a scrolling ${dir} parent`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 160px; overflow: auto">
      <lr-heatmap accessible-cells without-legend cell-size="40" .data=${{
        kind: 'matrix', rowLabels: ['A'], colLabels: Array.from({ length: 10 }, (_, index) => String(index)),
        values: [Array.from({ length: 10 }, (_, index) => index)],
      }}></lr-heatmap></div>`);
    const root = wrapper.querySelector('lr-heatmap')!.shadowRoot!;
    const canvas = root.querySelector<HTMLElement>('[part="canvas"]')!;
    await waitUntil(() => canvas.style.width !== '' && root.querySelector('[part="cell"]') !== null);
    const port = wrapper.getBoundingClientRect();
    const far = dir === 'rtl' ? -10_000 : 10_000;
    for (const [left, end] of [[0, dir === 'rtl' ? 'right' : 'left'], [far, dir === 'rtl' ? 'left' : 'right']] as const) {
      wrapper.scrollLeft = left;
      const painted = canvas.getBoundingClientRect();
      expect(painted.width).to.be.greaterThan(300);
      expect(painted[end], `the ${end} end`).to.be.closeTo(port[end], 1);
      expect(root.querySelector('[part="cells"]')!.getBoundingClientRect().left).to.be.closeTo(painted.left, 1);
    }
  });
}

describe('bidi isolation of formatted labels', () => {
  function renderedBox(root: Element, needle: string): DOMRect {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const index = node.data.indexOf(needle);
      if (index < 0) continue;
      const range = root.ownerDocument.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      return range.getBoundingClientRect();
    }
    throw new Error(`"${needle}" is not rendered in ${root.localName}`);
  }

  it('keeps a negative scale endpoint sign-first under dir="rtl"', async () => {
    const wrapper = await fixture(html`<div dir="rtl">
      <lr-heatmap
        .domain=${[-3, 7]}
        .data=${{ kind: 'matrix', rowLabels: ['A'], colLabels: ['x', 'y'], values: [[1, 7]] }}
      ></lr-heatmap>
    </div>`);
    const el = wrapper.querySelector('lr-heatmap') as LyraHeatmap;
    await el.updateComplete;
    const low = el.shadowRoot!.querySelector('[part="legend-lo"]')!;
    expect(low.textContent).to.equal('-3');
    expect(renderedBox(low, '-').left, 'minus before digits').to.be.below(renderedBox(low, '3').left);
  });

  it('keeps number-first legend-stop captions and the cellText tooltip in order under dir="rtl"', async () => {
    const wrapper = await fixture(html`<div dir="rtl">
      <lr-heatmap
        .data=${{ kind: 'matrix', rowLabels: ['A'], colLabels: ['x', 'y'], values: [[1, 2]] }}
        .legendStops=${[{ value: 1, label: '1.5 MiB/s', color: 'red' }, { value: 2, label: '2.5 MiB/s', color: 'blue' }]}
        .cellText=${(_pos: unknown, value: number) => `${value}.5 MiB/s`}
      ></lr-heatmap>
    </div>`);
    const el = wrapper.querySelector('lr-heatmap') as LyraHeatmap;
    await el.updateComplete;
    for (const caption of el.shadowRoot!.querySelectorAll('[part="legend-stop-label"]')) {
      const text = caption.textContent ?? '';
      expect(renderedBox(caption, text.slice(0, 3)).left, `"${text}"`).to.be.below(renderedBox(caption, 'MiB/s').left);
    }
    (el as unknown as { hoverCell: unknown }).hoverCell = { row: 0, col: 0 };
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]')!;
    expect(tooltip.textContent).to.equal('1.5 MiB/s');
    expect(renderedBox(tooltip, '1.5').left, 'tooltip number before unit').to.be.below(
      renderedBox(tooltip, 'MiB/s').left,
    );
  });
});
