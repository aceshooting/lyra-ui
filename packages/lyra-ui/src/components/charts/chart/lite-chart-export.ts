import { readCanvasRgba } from '../../../internal/canvas-rgba.js';
import type { LyraLiteChartExportOptions } from './lite-chart-host.js';
export { exportLiteChartCsv } from './lite-chart-export-csv.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/';
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';

/** Content no isolated renderer paints from computed style; left untouched during style resolution. */
const OPAQUE_SVG_ELEMENTS = new Set(['title', 'desc', 'metadata', 'script', 'style', 'foreignobject']);

/** Inherited SVG properties and their initial defaults in an isolated renderer. */
const INHERITED_PROPERTIES: ReadonlyArray<readonly [string, string | undefined]> = [
  ['fill', 'rgb(0, 0, 0)'],
  ['fill-opacity', '1'],
  ['fill-rule', 'nonzero'],
  ['stroke', 'none'],
  ['stroke-opacity', '1'],
  ['stroke-width', '1'],
  ['stroke-dasharray', 'none'],
  ['stroke-dashoffset', '0'],
  ['stroke-linecap', 'butt'],
  ['stroke-linejoin', 'miter'],
  ['stroke-miterlimit', '4'],
  ['paint-order', 'normal'],
  ['font-family', undefined],
  ['font-size', undefined],
  ['font-style', 'normal'],
  ['font-weight', '400'],
  ['letter-spacing', 'normal'],
  ['text-anchor', 'start'],
  ['direction', 'ltr'],
  ['visibility', 'visible'],
];

/** Non-inherited SVG properties written whenever they differ from the initial value. */
const OWN_PROPERTIES: ReadonlyArray<readonly [string, string]> = [
  ['opacity', '1'],
  ['dominant-baseline', 'auto'],
  ['unicode-bidi', 'normal'],
  ['vector-effect', 'none'],
];

/** Non-paint reference properties that may carry same-document `url(...#id)` fragment references. */
const FRAGMENT_REFERENCE_PROPERTIES: readonly string[] = [
  'clip-path',
  'mask',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
];

const MAX_STANDALONE_DEPTH = 256;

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

export interface LiteChartStandaloneSvgOptions {
  readonly canvasEl?: HTMLCanvasElement | undefined;
}

type ResolvedStyle = Map<string, string>;

function formatSvgCoord(value: number): string {
  return String(Number(value.toFixed(3)));
}

function unitlessPx(value: string): string {
  return value.replace(/(\d)px\b/g, '$1');
}

function measuredSvgBox(svg: SVGSVGElement): { readonly width: number; readonly height: number } | undefined {
  const rect = svg.getBoundingClientRect();
  if (Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0) {
    return { width: rect.width, height: rect.height };
  }
  return undefined;
}

class StandaloneSvgResolver {
  private readonly colors = new Map<string, readonly [string, number] | undefined>();
  private readonly ids = new Set<string>();

  constructor(private readonly view: Window & typeof globalThis, root: SVGSVGElement) {
    if (root.id) this.ids.add(root.id);
    for (const element of root.querySelectorAll('[id]')) {
      if (element.id) this.ids.add(element.id);
    }
  }

  private color(value: string): readonly [string, number] | undefined {
    if (!this.colors.has(value)) {
      const rgba = readCanvasRgba(this.view.document, value);
      this.colors.set(value, rgba ? [`rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})`, rgba[3]] : undefined);
    }
    return this.colors.get(value);
  }

  private isSameDocumentBase(rawBase: string): boolean {
    if (!rawBase) return true;
    const doc = this.view.document;
    const docUrl = doc.URL.split('#')[0];
    const baseUri = doc.baseURI.split('#')[0];
    if (rawBase === docUrl || rawBase === baseUri) return true;
    try {
      const resolved = new this.view.URL(rawBase, doc.baseURI);
      resolved.hash = '';
      return resolved.href === docUrl || resolved.href === baseUri;
    } catch {
      return false;
    }
  }

  private resolveFallbackPaint(fallback: string): string {
    const trimmed = fallback.trim();
    if (!trimmed || trimmed === 'none' || trimmed.startsWith('context-')) return trimmed;
    const rgba = readCanvasRgba(this.view.document, trimmed);
    if (!rgba) return trimmed;
    return rgba[3] < 1
      ? `rgba(${rgba[0]}, ${rgba[1]}, ${rgba[2]}, ${formatSvgCoord(rgba[3])})`
      : `rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})`;
  }

  private normalizeFragmentUrl(value: string, allowPaintFallback: boolean): string | undefined {
    const match = /^url\(["']?([^#"')]*)#([^"')]+)["']?\)\s*(.*)$/u.exec(value);
    if (!match || !this.isSameDocumentBase(match[1]!) || !this.ids.has(match[2]!)) return undefined;
    const id = match[2]!;
    if (!allowPaintFallback) {
      return match[3]!.trim() === '' ? `url(#${id})` : undefined;
    }
    const fallback = this.resolveFallbackPaint(match[3]!);
    return fallback ? `url(#${id}) ${fallback}` : `url(#${id})`;
  }

  private resolvePaint(resolved: ResolvedStyle, name: 'fill' | 'stroke', style: CSSStyleDeclaration): void {
    const value = style.getPropertyValue(name).trim();
    const opacity = Number.parseFloat(style.getPropertyValue(`${name}-opacity`));
    let alpha = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
    let paint = value;
    if (value.startsWith('url(')) {
      const normalized = this.normalizeFragmentUrl(value, true);
      if (normalized !== undefined) paint = normalized;
    } else if (value && value !== 'none' && !value.startsWith('context-')) {
      const color = this.color(value);
      if (color) {
        paint = color[0];
        alpha *= color[1];
      }
    }
    resolved.set(name, paint || 'none');
    resolved.set(`${name}-opacity`, formatSvgCoord(alpha));
  }

  private resolveStyle(style: CSSStyleDeclaration): ResolvedStyle {
    const resolved: ResolvedStyle = new Map();
    this.resolvePaint(resolved, 'fill', style);
    this.resolvePaint(resolved, 'stroke', style);
    for (const [name] of INHERITED_PROPERTIES) {
      if (resolved.has(name)) continue;
      const value = style.getPropertyValue(name).trim();
      if (!value) continue;
      resolved.set(name, name.startsWith('stroke-') ? unitlessPx(value) : value);
    }
    for (const [name] of OWN_PROPERTIES) {
      const value = style.getPropertyValue(name).trim();
      if (value) resolved.set(name, value);
    }
    return resolved;
  }

  private applyGradientStop(live: Element, copy: Element, style: CSSStyleDeclaration): void {
    const rawColor = style.getPropertyValue('stop-color').trim() || live.getAttribute('stop-color')?.trim() || '';
    const rawOpacity = Number.parseFloat(
      style.getPropertyValue('stop-opacity').trim() || live.getAttribute('stop-opacity')?.trim() || '',
    );
    let alpha = Number.isFinite(rawOpacity) ? Math.min(1, Math.max(0, rawOpacity)) : 1;
    let stopColor = rawColor;
    if (rawColor) {
      const parsed = this.color(rawColor);
      if (parsed) {
        stopColor = parsed[0];
        alpha *= parsed[1];
      }
    }
    if (stopColor) copy.setAttribute('stop-color', stopColor);
    if (alpha < 1) copy.setAttribute('stop-opacity', formatSvgCoord(alpha));
    else copy.removeAttribute('stop-opacity');
  }

  private applyFragmentReferences(live: Element, copy: Element, style: CSSStyleDeclaration): void {
    for (const property of FRAGMENT_REFERENCE_PROPERTIES) {
      const computed = style.getPropertyValue(property).trim();
      const candidate = computed && computed !== 'none' ? computed : live.getAttribute(property)?.trim() ?? '';
      if (!candidate || candidate === 'none') {
        copy.removeAttribute(property);
        continue;
      }
      if (candidate.startsWith('url(')) {
        const normalized = this.normalizeFragmentUrl(candidate, false);
        if (normalized !== undefined) copy.setAttribute(property, normalized);
        else copy.removeAttribute(property);
      }
    }
  }

  apply(live: Element, copy: Element, inherited: ResolvedStyle | undefined, depth = 0): void {
    copy.removeAttribute('style');
    const style = this.view.getComputedStyle(live);
    if (style.display === 'none') {
      copy.setAttribute('display', 'none');
      return;
    }
    if (live.localName === 'stop') {
      this.applyGradientStop(live, copy, style);
      return;
    }
    const resolved = this.resolveStyle(style);
    for (const [name, initial] of INHERITED_PROPERTIES) {
      const value = resolved.get(name);
      if (value === undefined) {
        copy.removeAttribute(name);
        continue;
      }
      const baseline = inherited ? inherited.get(name) : initial;
      if (value !== baseline) copy.setAttribute(name, value);
      else copy.removeAttribute(name);
    }
    for (const [name, initial] of OWN_PROPERTIES) {
      const value = resolved.get(name);
      if (value !== undefined && value !== initial) copy.setAttribute(name, value);
      else copy.removeAttribute(name);
    }
    this.applyFragmentReferences(live, copy, style);
    if (live.localName === 'circle') {
      const radius = unitlessPx(style.getPropertyValue('r').trim());
      if (radius && radius !== '0' && radius !== 'auto') copy.setAttribute('r', radius);
      else if (radius === '0') copy.removeAttribute('r');
    }
    const liveChildren = live.children;
    const copyChildren = copy.children;
    for (let index = 0; index < liveChildren.length; index++) {
      const child = liveChildren[index]!;
      const twin = copyChildren[index];
      if (!twin || child.namespaceURI !== SVG_NAMESPACE || OPAQUE_SVG_ELEMENTS.has(child.localName.toLowerCase())) continue;
      if (depth + 1 < MAX_STANDALONE_DEPTH) this.apply(child, twin, resolved, depth + 1);
    }
  }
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
      pushText(node.textContent!, inheritedElement);
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const style = view.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || element.hasAttribute('hidden')) return;
    if (element.localName === 'br') return;
    const children = Array.from(element.childNodes);
    const hasChildElements = children.some((child) => child.nodeType === 1);
    if (!hasChildElements) {
      pushText(element.textContent!, element);
      return;
    }
    const descendants = Array.from(element.querySelectorAll('*'));
    const isSingleInlineRun = descendants.every((el) => {
      if (el.localName === 'br' || el.hasAttribute('hidden')) return false;
      const elStyle = view.getComputedStyle(el);
      return elStyle.display === 'inline' && elStyle.visibility !== 'hidden';
    });
    if (isSingleInlineRun) {
      const base = readCenterLineStyle(view, ownerDocument, element);
      const sameStyling = descendants.every((el) => {
        const childStyle = readCenterLineStyle(view, ownerDocument, el);
        return (
          childStyle.fill === base.fill &&
          childStyle.fillOpacity === base.fillOpacity &&
          childStyle.fontFamily === base.fontFamily &&
          childStyle.fontSize === base.fontSize &&
          childStyle.fontWeight === base.fontWeight &&
          childStyle.fontStyle === base.fontStyle &&
          childStyle.letterSpacing === base.letterSpacing
        );
      });
      if (sameStyling) {
        pushText(element.textContent!, element);
        return;
      }
    }
    for (const child of children) visit(child, element);
  };
  for (const node of nodes) visit(node, fallbackElement);
  return lines;
}

function resolveViewBoxBounds(
  svgEl: SVGSVGElement,
  box: { readonly width: number; readonly height: number } | undefined,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | undefined {
  const attr = svgEl.getAttribute('viewBox')?.trim();
  if (attr) {
    const parts = attr.split(/[\s,]+/u).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2]! > 0 && parts[3]! > 0) {
      return { x: parts[0]!, y: parts[1]!, width: parts[2]!, height: parts[3]! };
    }
  }
  if (box) return { x: 0, y: 0, width: box.width, height: box.height };
  return undefined;
}

function appendCanvasOverlayImage(
  copy: SVGSVGElement,
  svgEl: SVGSVGElement,
  canvasEl: HTMLCanvasElement,
  box: { readonly width: number; readonly height: number } | undefined,
): void {
  const bounds = resolveViewBoxBounds(svgEl, box);
  if (!bounds) return;
  let dataUrl = '';
  try {
    dataUrl = canvasEl.toDataURL('image/png');
  } catch {
    return;
  }
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) return;
  const doc = copy.ownerDocument;
  const image = doc.createElementNS(SVG_NAMESPACE, 'image');
  image.setAttribute('part', 'plot-canvas-overlay');
  image.setAttribute('x', formatSvgCoord(bounds.x));
  image.setAttribute('y', formatSvgCoord(bounds.y));
  image.setAttribute('width', formatSvgCoord(bounds.width));
  image.setAttribute('height', formatSvgCoord(bounds.height));
  image.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('href', dataUrl);
  // Insert marks above grid/axes and beneath axis titles when present.
  const firstTitle = copy.querySelector('[part="axis-title"]');
  if (firstTitle && firstTitle.parentNode === copy) copy.insertBefore(image, firstTitle);
  else copy.append(image);
}

/**
 * Serializes `<lr-lite-chart>`'s SVG as a standalone document with resolved paint/typography,
 * gradient `<stop>` colors, normalized same-document fragment URLs, composited Canvas 2D overlay
 * marks, and materialized `slot="center"` text.
 */
export function exportLiteChartStandaloneSvg(
  svgEl: SVGSVGElement | undefined,
  ownerDocument: Document | undefined,
  options?: LiteChartStandaloneSvgOptions,
): string {
  const svgDoc = svgEl?.ownerDocument;
  const view = svgDoc?.defaultView as (Window & typeof globalThis) | null | undefined;
  const Serializer = view?.XMLSerializer;
  if (!svgEl || !svgDoc || !view || typeof Serializer !== 'function' || typeof view.getComputedStyle !== 'function') {
    return '';
  }
  const copy = svgEl.cloneNode(true) as SVGSVGElement;
  new StandaloneSvgResolver(view, svgEl).apply(svgEl, copy, undefined);
  copy.setAttributeNS(XMLNS_NAMESPACE, 'xmlns', SVG_NAMESPACE);
  const box = measuredSvgBox(svgEl);
  if (box) {
    copy.setAttribute('width', formatSvgCoord(box.width));
    copy.setAttribute('height', formatSvgCoord(box.height));
    if (!svgEl.hasAttribute('viewBox')) {
      copy.setAttribute('viewBox', `0 0 ${formatSvgCoord(box.width)} ${formatSvgCoord(box.height)}`);
    }
  }

  const canvasEl = options?.canvasEl;
  if (canvasEl && canvasEl.width > 0 && canvasEl.height > 0) {
    appendCanvasOverlayImage(copy, svgEl, canvasEl, box);
  }

  const liveForeign = svgEl.querySelector('foreignObject');
  const slot = liveForeign?.querySelector<HTMLSlotElement>('slot[name="center"]');
  const copyForeign = copy.querySelector('foreignObject');
  if (liveForeign && slot && copyForeign) {
    const centerWrapper = liveForeign.querySelector('[part="center"]') ?? liveForeign;
    const assigned = typeof slot.assignedNodes === 'function' ? slot.assignedNodes({ flatten: true }) : [];
    const lines = collectCenterLines(assigned, centerWrapper, view, ownerDocument ?? svgDoc);
    if (!lines.length) {
      copyForeign.remove();
    } else {
      const fx = Number.parseFloat(liveForeign.getAttribute('x') ?? '0');
      const fy = Number.parseFloat(liveForeign.getAttribute('y') ?? '0');
      const fw = Number.parseFloat(liveForeign.getAttribute('width') ?? '0');
      const fh = Number.parseFloat(liveForeign.getAttribute('height') ?? '0');
      const cx = (Number.isFinite(fx) ? fx : 0) + (Number.isFinite(fw) ? fw : 0) / 2;
      const cy = (Number.isFinite(fy) ? fy : 0) + (Number.isFinite(fh) ? fh : 0) / 2;

      const totalHeight = lines.reduce((sum, line) => sum + line.lineHeightPx, 0);
      const group = svgDoc.createElementNS(SVG_NAMESPACE, 'g');
      group.setAttribute('part', 'center');

      let cursorY = cy - totalHeight / 2;
      for (const line of lines) {
        const lineY = cursorY + line.lineHeightPx / 2;
        cursorY += line.lineHeightPx;
        const textEl = svgDoc.createElementNS(SVG_NAMESPACE, 'text');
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
    }
  }

  for (const residualSlot of Array.from(copy.querySelectorAll('slot'))) residualSlot.remove();
  return new Serializer().serializeToString(copy);
}

/** Serializes `<lr-lite-chart>`'s live SVG markup, standalone by default unless `options.standalone === false`. */
export function exportLiteChartSvg(
  svgEl: SVGSVGElement | undefined,
  ownerDocument: Document | undefined,
  options: Pick<LyraLiteChartExportOptions, 'standalone'> = {},
  standaloneOptions?: LiteChartStandaloneSvgOptions,
): string {
  if (options.standalone === false) {
    const XMLSerializerCtor = ownerDocument?.defaultView?.XMLSerializer;
    if (!svgEl || typeof XMLSerializerCtor !== 'function') return '';
    return new XMLSerializerCtor().serializeToString(svgEl);
  }
  return exportLiteChartStandaloneSvg(svgEl, ownerDocument, standaloneOptions);
}
