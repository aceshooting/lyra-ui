import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { callerFormatterCell } from '../../../internal/chart-number-format.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import { finiteNumber } from '../../../internal/numbers.js';
import type { LyraChartSnapshotOptions, PngSnapshotController, SnapshotLegendCompositor } from '../../../internal/png-snapshot.js';
import { paintSvgToCanvas, rasterizeSvgPng, svgRasterBox, svgRasterSupported } from '../../../internal/svg-raster.js';
import { serializeStandaloneSvg } from '../../../internal/svg-standalone.js';
import type { LiteChartHost, LyraLiteChartExportFormat } from './lite-chart-host.js';
import type { LiteChartModel } from './lite-chart-model.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

interface CenterTextLine {
  readonly text: string;
  readonly fill: string;
  readonly fillOpacity?: string;
  readonly fontFamily: string;
  readonly fontSize: string;
  readonly fontSizePx: number;
  readonly fontWeight: string;
  readonly fontStyle: string;
  readonly letterSpacing: string;
  readonly lineHeightPx: number;
}

function formatSvgCoord(value: number): string {
  return String(Number(value.toFixed(3)));
}

function readCenterLineStyle(
  view: Window & typeof globalThis,
  ownerDocument: Document,
  styledElement: Element,
): Omit<CenterTextLine, 'text'> {
  const style = view.getComputedStyle(styledElement);
  const rgba = readCanvasRgba(ownerDocument, style.color);
  const fill = rgba ? `rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})` : style.color || 'rgb(0, 0, 0)';
  const fillOpacity = rgba && rgba[3] < 1 ? formatSvgCoord(rgba[3]) : undefined;
  const parsedFontSize = Number.parseFloat(style.fontSize);
  const fontSizePx = Number.isFinite(parsedFontSize) && parsedFontSize > 0 ? parsedFontSize : 14;
  const parsedLineHeight = Number.parseFloat(style.lineHeight);
  const lineHeightPx = Number.isFinite(parsedLineHeight) && parsedLineHeight > 0 ? parsedLineHeight : fontSizePx * 1.25;
  return {
    fill,
    ...(fillOpacity !== undefined ? { fillOpacity } : {}),
    fontFamily: style.fontFamily || 'sans-serif',
    fontSize: `${formatSvgCoord(fontSizePx)}px`,
    fontSizePx,
    fontWeight: style.fontWeight || '400',
    fontStyle: style.fontStyle || 'normal',
    letterSpacing: style.letterSpacing || 'normal',
    lineHeightPx,
  };
}

function collectCenterLines(
  nodes: readonly Node[],
  fallbackElement: Element,
  view: Window & typeof globalThis,
  ownerDocument: Document,
): CenterTextLine[] {
  const lines: CenterTextLine[] = [];
  const pushText = (raw: string, styledElement: Element): void => {
    for (const segment of raw.split(/\r?\n/u)) {
      const text = segment.replace(/\s+/gu, ' ').trim();
      if (!text) continue;
      lines.push({ text, ...readCenterLineStyle(view, ownerDocument, styledElement) });
    }
  };
  const visit = (node: Node, inheritedElement: Element): void => {
    if (node.nodeType === 3) {
      pushText(node.textContent ?? '', inheritedElement);
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const style = view.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || element.hasAttribute('hidden')) return;
    if (element.localName === 'br') return;
    const children = Array.from(element.childNodes);
    const hasChildElements = children.some(child => child.nodeType === 1);
    if (!hasChildElements) {
      pushText(element.textContent ?? '', element);
      return;
    }
    // Check whether all child elements are inline phrasing nodes without <br> that form one visual line.
    const isSingleInlineRun = children.every(child => {
      if (child.nodeType === 3) return true;
      if (child.nodeType !== 1) return false;
      const el = child as Element;
      if (el.localName === 'br') return false;
      const display = view.getComputedStyle(el).display;
      return display === 'inline' && !el.querySelector('br');
    });
    if (isSingleInlineRun) {
      const sameStyling = children.every(child => child.nodeType !== 1 || child === element);
      if (sameStyling) {
        pushText(element.textContent ?? '', element);
        return;
      }
    }
    for (const child of children) visit(child, element);
  };
  for (const node of nodes) visit(node, fallbackElement);
  return lines;
}

/**
 * Serializes `<lr-lite-chart>`'s SVG as a standalone document and materializes any assigned
 * `slot="center"` light-DOM nodes into concrete SVG `<text>` elements positioned at the center hole.
 */
export function exportLiteChartStandaloneSvg(svgEl: SVGSVGElement | undefined, ownerDocument: Document | undefined): string {
  const view = ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined;
  const Serializer = view?.XMLSerializer;
  if (!svgEl || !view || typeof Serializer !== 'function') return '';
  const markup = serializeStandaloneSvg(svgEl);
  if (!markup) return '';
  const liveForeign = svgEl.querySelector('foreignObject');
  const slot = liveForeign?.querySelector<HTMLSlotElement>('slot[name="center"]');
  if (!liveForeign || !slot || typeof view.DOMParser !== 'function') return markup;

  const parsed = new view.DOMParser().parseFromString(markup, 'image/svg+xml');
  if (parsed.getElementsByTagName('parsererror').length > 0) return markup;
  const copyForeign = parsed.querySelector('foreignObject');
  if (!copyForeign) return markup;

  const centerWrapper = liveForeign.querySelector('[part="center"]') ?? liveForeign;
  const assigned = typeof slot.assignedNodes === 'function' ? slot.assignedNodes({ flatten: true }) : [];
  const lines = collectCenterLines(assigned, centerWrapper, view, ownerDocument!);
  if (!lines.length) {
    copyForeign.remove();
    return new Serializer().serializeToString(parsed.documentElement);
  }

  const fx = Number.parseFloat(liveForeign.getAttribute('x') ?? '0');
  const fy = Number.parseFloat(liveForeign.getAttribute('y') ?? '0');
  const fw = Number.parseFloat(liveForeign.getAttribute('width') ?? '0');
  const fh = Number.parseFloat(liveForeign.getAttribute('height') ?? '0');
  const cx = (Number.isFinite(fx) ? fx : 0) + (Number.isFinite(fw) ? fw : 0) / 2;
  const cy = (Number.isFinite(fy) ? fy : 0) + (Number.isFinite(fh) ? fh : 0) / 2;

  const totalHeight = lines.reduce((sum, line) => sum + line.lineHeightPx, 0);
  const group = parsed.createElementNS(SVG_NAMESPACE, 'g');
  group.setAttribute('part', 'center');

  let cursorY = cy - totalHeight / 2;
  for (const line of lines) {
    const lineY = cursorY + line.lineHeightPx / 2;
    cursorY += line.lineHeightPx;
    const textEl = parsed.createElementNS(SVG_NAMESPACE, 'text');
    textEl.setAttribute('x', formatSvgCoord(cx));
    textEl.setAttribute('y', formatSvgCoord(lineY));
    textEl.setAttribute('text-anchor', 'middle');
    textEl.setAttribute('dominant-baseline', 'central');
    textEl.setAttribute('fill', line.fill);
    if (line.fillOpacity !== undefined) textEl.setAttribute('fill-opacity', line.fillOpacity);
    textEl.setAttribute('font-family', line.fontFamily);
    textEl.setAttribute('font-size', line.fontSize);
    if (line.fontWeight !== '400' && line.fontWeight !== 'normal') textEl.setAttribute('font-weight', line.fontWeight);
    if (line.fontStyle !== 'normal') textEl.setAttribute('font-style', line.fontStyle);
    if (line.letterSpacing !== 'normal') textEl.setAttribute('letter-spacing', line.letterSpacing);
    textEl.textContent = line.text;
    group.append(textEl);
  }

  copyForeign.replaceWith(group);
  return new Serializer().serializeToString(parsed.documentElement);
}

export function exportLiteChartData(
  host: LiteChartHost & {
    readonly isUpdatePending: boolean;
    readonly loading: boolean;
  },
  model: LiteChartModel,
  format: LyraLiteChartExportFormat,
  options: LyraCsvTextOptions,
  context: {
    readonly locale: string;
    readonly svgEl: SVGSVGElement | undefined;
    readonly canvasEl?: HTMLCanvasElement | undefined;
    readonly awaitingFitMeasurement: boolean;
    readonly refreshPreparedModel: () => void;
  },
): string {
  if (format === 'png') {
    if (host.isUpdatePending || context.awaitingFitMeasurement || !context.svgEl || host.loading || model.pending || model.failed) return '';
    try {
      const dpr = host.ownerDocument.defaultView?.devicePixelRatio || 1;
      const overlay = context.canvasEl;
      if (overlay && overlay.width > 0 && overlay.height > 0) {
        const box = svgRasterBox(context.svgEl);
        if (!box) return '';
        const out = host.ownerDocument.createElement('canvas');
        out.width = Math.max(1, Math.round(box.width * dpr));
        out.height = Math.max(1, Math.round(box.height * dpr));
        const ctx = out.getContext('2d');
        if (!ctx) return '';
        paintSvgToCanvas(context.svgEl, ctx, out.width, out.height);
        ctx.drawImage(overlay, 0, 0, out.width, out.height);
        return out.toDataURL('image/png');
      }
      return rasterizeSvgPng(context.svgEl, dpr);
    } catch { return ''; }
  }
  if (format === 'svg') {
    const XMLSerializerCtor = host.ownerDocument?.defaultView?.XMLSerializer;
    if (!context.svgEl || typeof XMLSerializerCtor !== 'function') return '';
    return new XMLSerializerCtor().serializeToString(context.svgEl);
  }
  context.refreshPreparedModel();
  const csv = resolveCsvTextOptions(options, context.locale);
  const datasets = model.datasets;
  const formatter = host.formatter;
  const header = csvRow(['label', ...datasets.map((series) => series.label)], csv);
  if (model.prepared?.kind === 'series') {
    const rows: string[] = [];
    const pointLabels = model.prepared.series.map((series, datasetIndex) =>
      series.samples.map((point, index) => point && point.y !== null ? model.datumLabel(datasetIndex, index) : ''));
    model.prepared.series.forEach((entry, datasetIndex) => entry.samples.forEach((point, index) => {
      if (!point || point.y === null) return;
      const label = pointLabels[datasetIndex]![index]!;
      const value = callerFormatterCell(formatter, {
        value: point.y,
        surface: 'export',
        datasetIndex,
        index,
        label,
        seriesLabel: entry.label,
        axis: 'y',
      }) ?? point.y;
      rows.push(csvRow([label, ...datasets.map((_series, position) => position === datasetIndex ? value : '')], csv));
    }));
    return csvLines([header, ...rows], csv);
  }
  if (model.type === 'scatter') {
    const scatterHeader = csvRow(['series', 'label', 'x', 'y'], csv);
    const rows: string[] = [];
    datasets.forEach((series, datasetIndex) => {
      const length = model.seriesLength(datasetIndex);
      for (let index = 0; index < length; index++) {
        const point = model.scatterPointAt(datasetIndex, index);
        if (!point) continue;
        const label = point.label ?? '';
        const xVal = callerFormatterCell(formatter, {
          value: point.x,
          surface: 'export',
          datasetIndex,
          index,
          label,
          seriesLabel: series.label,
          axis: 'x',
        }) ?? point.x;
        const yVal = callerFormatterCell(formatter, {
          value: point.y,
          surface: 'export',
          datasetIndex,
          index,
          label,
          seriesLabel: series.label,
          axis: 'y',
        }) ?? point.y;
        rows.push(csvRow([series.label, label, xVal, yVal], csv));
      }
    });
    return csvLines([scatterHeader, ...rows], csv);
  }
  const canonicalCategories = model.prepared?.kind === 'categories' ? model.prepared.series : undefined;
  const labels = Array.from({ length: model.recordCount() }, (_, index) => model.labelText(index));
  const rows = labels.map((label, index) =>
    csvRow([
      label,
      ...datasets.map((series, datasetIndex) => {
        const value = canonicalCategories ? canonicalCategories[datasetIndex]!.values[index] : series.data[index];
        return typeof value === 'number' && Number.isFinite(value)
          ? callerFormatterCell(formatter, {
              value,
              surface: 'export',
              datasetIndex,
              index,
              label,
              seriesLabel: series.label,
              axis: 'y',
            }) ?? value
          : '';
      }),
    ], csv),
  );
  return csvLines([header, ...rows], csv);
}

export function captureLiteChartPngSnapshot(
  host: LiteChartHost & { readonly loading: boolean },
  model: LiteChartModel,
  snapshots: PngSnapshotController,
  options: LyraChartSnapshotOptions,
  context: {
    svgEl(): SVGSVGElement | undefined;
    canvasEl?(): HTMLCanvasElement | undefined;
    awaitingFitMeasurement(): boolean;
    preparedInvalid(): boolean;
    setPlotSize(width: number, height: number): void;
  },
): Promise<string> {
  return snapshots.capture(host, options, {
    ready: async () => {
      await host.updateComplete;
      const svgEl = context.svgEl();
      if (svgEl && context.awaitingFitMeasurement() && svgRasterBox(svgEl)) {
        const style = host.ownerDocument.defaultView!.getComputedStyle(svgEl);
        context.setPlotSize(
          finiteNumber(Number.parseFloat(style.inlineSize), 0),
          finiteNumber(Number.parseFloat(style.blockSize), 0),
        );
        await host.updateComplete;
      }
      const liveSvg = context.svgEl();
      if (host.loading || context.preparedInvalid() || model.pending || model.failed || !liveSvg) {
        throw new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
      }
      if (context.awaitingFitMeasurement() || !svgRasterBox(liveSvg)) {
        throw new DOMException('The chart has no rendered plot to rasterize.', 'InvalidStateError');
      }
      return svgRasterSupported(liveSvg) ? liveSvg : undefined;
    },
    allocation: () => {
      const svgEl = context.svgEl();
      return svgEl && svgRasterBox(svgEl);
    },
    draw: (svg, canvas, encode) => {
      const context2d = canvas.getContext('2d');
      if (!context2d) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
      paintSvgToCanvas(svg, context2d, canvas.width, canvas.height);
      const overlay = context.canvasEl?.();
      if (overlay && overlay.width > 0 && overlay.height > 0) {
        context2d.drawImage(overlay, 0, 0, canvas.width, canvas.height);
      }
      return encode();
    },
    legend: async (): Promise<SnapshotLegendCompositor> => (await import('./chart-snapshot-legend.js')).appendSnapshotLegend,
  });
}
