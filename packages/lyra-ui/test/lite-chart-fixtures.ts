import { fixture, html, waitUntil } from '@open-wc/testing';
import { LyraLiteChart } from '../src/components/lr-lite-chart.js';

export async function mount(tpl: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = (await fixture(tpl)) as LyraLiteChart;
  // Let the ResizeObserver callback (async, fires after connect) settle so
  // plotWidth/plotHeight reflect the real rendered size before geometry-dependent
  // assertions. A realm without ResizeObserver intentionally retains the legacy
  // 400x200 fallback instead.
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return !el.ownerDocument.defaultView?.ResizeObserver || (chart.plotWidth > 0 && chart.plotHeight > 0);
  });
  await el.updateComplete;
  return el;
}

// Category-axis ticks and value-axis ticks share `part="axis-label"` -- only the value axis sets
// `dominant-baseline`, so that attribute (not `text-anchor`, which a boundary category tick can
// now also carry) is what actually distinguishes the two rows.
export function categoryAxisLabels(el: LyraLiteChart): SVGTextElement[] {
  return [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"]')].filter(
    (label) => !label.hasAttribute('dominant-baseline'),
  );
}

export type TextBox = { left: number; right: number; top: number; bottom: number };

/** Client-space box of an SVG `<text>` from its geometry box (`getBBox()` mapped through the
 *  screen CTM). `getBoundingClientRect()` on an SVG `<text>` is Gecko's ink-overflow rect, padded
 *  about 1px per side for antialiasing, so two adjacent labels whose glyph boxes sit 0.9px apart
 *  read as overlapping by 1.1px on Firefox alone while Chromium and WebKit report the geometry box
 *  either way. The geometry box is also what fitOneCategoryLabel() measures
 *  (getComputedTextLength()), so it is the only box a sub-pixel assertion can hold across engines. */
export function textGeometryBox(label: SVGTextElement): TextBox {
  const box = label.getBBox();
  const ctm = label.getScreenCTM()!;
  return {
    left: ctm.a * box.x + ctm.e,
    right: ctm.a * (box.x + box.width) + ctm.e,
    top: ctm.d * box.y + ctm.f,
    bottom: ctm.d * (box.y + box.height) + ctm.f,
  };
}

export function valueAxisLabels(el: LyraLiteChart): SVGTextElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"][dominant-baseline]'),
  ];
}

export const BAR_LABELS = ['Mon', 'Tue', 'Wed'];

export const BAR_DATASETS = [
  { label: 'A', data: [1, 2, 3] },
  { label: 'B', data: [4, 5, 6] },
];
