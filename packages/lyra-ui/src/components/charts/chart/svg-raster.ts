import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { readCanvasRgba, toRgbaString } from '../../../internal/canvas-rgba.js';
import { firstStrongDirection } from './first-strong-direction.js';
import { encodeSnapshotPng, PNG_SNAPSHOT_MAX_DIMENSION, PNG_SNAPSHOT_MAX_PIXELS, releaseCanvas } from '../../../internal/png-encode.js';

/**
 * Paints a rendered inline `<svg>` onto a 2D canvas from its live DOM and computed styles.
 *
 * The SVG is never serialized or re-parsed: every shape is rebuilt from its geometry, every color
 * is the browser's computed value read back to a concrete sRGB color, and text is drawn with
 * `fillText`, so caller label text can never become markup. Text uses the document's loaded fonts
 * and the computed font, direction and anchor. A same-tree `userSpaceOnUse` `<pattern>` is tiled.
 * Not reproduced: gradients (the mark's own `color` paints instead), filters, masks, clip paths,
 * markers, `<image>`, `<use>` and `<foreignObject>` content, per-glyph positioning on `<tspan>`, `textLength`, and group opacity
 * compositing (an ancestor's opacity multiplies into each descendant).
 */

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const SKIPPED = new Set([
  'defs', 'title', 'desc', 'metadata', 'style', 'script', 'pattern', 'clippath', 'mask', 'marker',
  'symbol', 'lineargradient', 'radialgradient', 'filter', 'foreignobject', 'image', 'use', 'switch',
]);

const BASELINES: Readonly<Record<string, CanvasTextBaseline>> = {
  central: 'middle', mathematical: 'middle',
  hanging: 'hanging', 'text-before-edge': 'top', 'text-top': 'top',
  'text-after-edge': 'bottom', 'text-bottom': 'bottom', ideographic: 'ideographic',
};

const unsupported = () => new DOMException('This browser cannot rasterize SVG geometry.', 'NotSupportedError');

/** The rendered box of `svg` in CSS pixels, or `undefined` while it has no layout. */
export function svgRasterBox(svg: SVGSVGElement): { readonly width: number; readonly height: number } | undefined {
  if (!svg.isConnected) return undefined;
  const { width, height } = svg.getBoundingClientRect();
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : undefined;
}

/** True when the realm can rebuild SVG geometry on a canvas. */
export function svgRasterSupported(svg: SVGSVGElement): boolean {
  const view = svg.ownerDocument.defaultView;
  return typeof view?.Path2D === 'function' && typeof view.DOMMatrix === 'function';
}

function length(value: { baseVal: { value: number } } | undefined): number {
  const result = value?.baseVal.value ?? 0;
  return Number.isFinite(result) ? result : 0;
}

function points(element: SVGPolylineElement, view: Window & typeof globalThis, close: boolean): Path2D {
  const path = new view.Path2D();
  const list = element.points;
  for (let i = 0; i < list.numberOfItems; i++) {
    const point = list.getItem(i);
    if (i === 0) path.moveTo(point.x, point.y);
    else path.lineTo(point.x, point.y);
  }
  if (close) path.closePath();
  return path;
}

function geometry(element: SVGElement, style: CSSStyleDeclaration, view: Window & typeof globalThis): Path2D | undefined {
  // `r`, `x`, `width` and the like are CSS properties, so a stylesheet can override the attribute.
  const size = (name: string, attribute: { baseVal: { value: number } }): number => {
    const used = /^(-?[\d.]+(?:e[-+]?\d+)?)px$/i.exec(style.getPropertyValue(name));
    return used ? Number(used[1]) : length(attribute);
  };
  switch (element.localName) {
    case 'path': {
      const d = element.getAttribute('d');
      return d ? new view.Path2D(d) : undefined;
    }
    case 'rect': {
      const rect = element as SVGRectElement;
      const width = size('width', rect.width);
      const height = size('height', rect.height);
      if (width <= 0 || height <= 0) return undefined;
      const path = new view.Path2D();
      const radius = (name: 'rx' | 'ry'): number | undefined => {
        const used = style.getPropertyValue(name);
        if (used === 'auto' || (!used && !rect.hasAttribute(name))) return undefined;
        const viewport = rect.ownerSVGElement;
        if (used.endsWith('%') && viewport) {
          const box = viewport.viewBox.baseVal;
          const extent = name === 'rx'
            ? box.width || viewport.clientWidth || length(viewport.width)
            : box.height || viewport.clientHeight || length(viewport.height);
          return Number.parseFloat(used) * extent / 100;
        }
        return size(name, rect[name]);
      };
      const horizontal = radius('rx');
      const vertical = radius('ry');
      const rx = Math.min(width / 2, horizontal ?? vertical ?? 0);
      const ry = Math.min(height / 2, vertical ?? horizontal ?? 0);
      if (rx > 0 && ry > 0) path.roundRect(size('x', rect.x), size('y', rect.y), width, height, { x: rx, y: ry });
      else path.rect(size('x', rect.x), size('y', rect.y), width, height);
      return path;
    }
    case 'circle': {
      const circle = element as SVGCircleElement;
      const r = size('r', circle.r);
      if (r <= 0) return undefined;
      const path = new view.Path2D();
      path.arc(size('cx', circle.cx), size('cy', circle.cy), r, 0, Math.PI * 2);
      return path;
    }
    case 'ellipse': {
      const ellipse = element as SVGEllipseElement;
      const rx = size('rx', ellipse.rx);
      const ry = size('ry', ellipse.ry);
      if (rx <= 0 || ry <= 0) return undefined;
      const path = new view.Path2D();
      path.ellipse(size('cx', ellipse.cx), size('cy', ellipse.cy), rx, ry, 0, 0, Math.PI * 2);
      return path;
    }
    case 'line': {
      const line = element as SVGLineElement;
      const path = new view.Path2D();
      path.moveTo(length(line.x1), length(line.y1));
      path.lineTo(length(line.x2), length(line.y2));
      return path;
    }
    case 'polyline':
    case 'polygon':
      return points(element as SVGPolylineElement, view, element.localName === 'polygon');
    default:
      return undefined;
  }
}

/** Nesting the painter and text reader descend into; deeper content is not painted. */
const MAX_SVG_DEPTH = 256;

/** Collapsed text of a `<text>`, excluding `<title>`/`<desc>` children. */
function textContent(element: Element): string {
  const collect = (parent: Element, depth: number): string => {
    let text = '';
    for (const node of parent.childNodes) {
      if (node.nodeType === 3) text += node.textContent ?? '';
      else if (depth < MAX_SVG_DEPTH && node.nodeType === 1 && (node as Element).localName === 'tspan') text += collect(node as Element, depth + 1);
    }
    return text;
  };
  return collect(element, 0).replace(/[\t\n\r]/g, ' ').replace(/ {2,}/g, ' ').trim();
}

function firstValue(list: SVGAnimatedLengthList | undefined): number {
  const base = list?.baseVal;
  if (!base || base.numberOfItems === 0) return 0;
  const value = base.getItem(0).value;
  return Number.isFinite(value) ? value : 0;
}

/** A computed opacity-like value clamped to 0-1; an unparseable value is fully opaque. */
function fraction(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 1;
}

class SvgPainter {
  private readonly paints = new Map<string, string | CanvasPattern | undefined>();

  /** `fixed` painters draw one pattern tile: its content has no screen matrix of its own. */
  constructor(
    private readonly view: Window & typeof globalThis,
    private readonly context: CanvasRenderingContext2D,
    private readonly base: DOMMatrix,
    private readonly root: SVGSVGElement,
    private readonly origin: DOMRect,
    private readonly fixed = false,
  ) {}

  /** Computed fill/stroke value to a concrete canvas paint, read once per distinct value. */
  private paint(value: string, color: string): string | CanvasPattern | undefined {
    const key = value.startsWith('url(') ? `${value}|${color}` : value;
    if (!this.paints.has(key)) this.paints.set(key, this.resolve(value, color));
    return this.paints.get(key);
  }

  private resolve(value: string, color: string): string | CanvasPattern | undefined {
    const reference = /^url\(["']?[^#"')]*#([^"')]+)["']?\)\s*(.*)$/u.exec(value);
    if (reference) {
      const server = Array.from(this.root.querySelectorAll('[id]')).find(candidate => candidate.id === reference[1]);
      const tile = server?.localName === 'pattern' && this.pattern(server as SVGPatternElement);
      if (tile) return tile;
      value = reference[2] || (server ? color : 'none');
    }
    if (!value || value === 'none') return undefined;
    const rgba = readCanvasRgba(this.view.document, value);
    return rgba && rgba[3] > 0 ? toRgbaString(rgba) : undefined;
  }

  private pattern(pattern: SVGPatternElement): CanvasPattern | undefined {
    const width = length(pattern.width);
    const height = length(pattern.height);
    // Whole tile pixels keep the repeat seamless at every output scale.
    const scale = Math.min(16, Math.max(1, Math.ceil(this.base.a)));
    const canvas = this.view.document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    if (!(canvas.width > 0 && canvas.height > 0)) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    new SvgPainter(this.view, context, new this.view.DOMMatrix().scale(scale), this.root, this.origin, true).walk(pattern, 1);
    const tile = this.context.createPattern(canvas, 'repeat');
    tile?.setTransform(new this.view.DOMMatrix().scale(width / canvas.width, height / canvas.height));
    return tile ?? undefined;
  }

  /** Element user space to canvas pixels. */
  private matrix(element: SVGGraphicsElement): DOMMatrix | undefined {
    if (this.fixed) return this.base;
    const screen = element.getScreenCTM();
    if (!screen) return undefined;
    return this.base.multiply(new this.view.DOMMatrix([screen.a, screen.b, screen.c, screen.d,
      screen.e - this.origin.left, screen.f - this.origin.top]));
  }

  private configureStroke(style: CSSStyleDeclaration): boolean {
    const width = Number.parseFloat(style.strokeWidth);
    if (!Number.isFinite(width) || width <= 0) return false;
    const ctx = this.context;
    ctx.lineWidth = width;
    ctx.lineCap = (style.strokeLinecap || 'butt') as CanvasLineCap;
    ctx.lineJoin = (style.strokeLinejoin === 'arcs' || style.strokeLinejoin === 'miter-clip' ? 'miter' : style.strokeLinejoin || 'miter') as CanvasLineJoin;
    ctx.miterLimit = Number.parseFloat(style.strokeMiterlimit) || 4;
    const dashes = style.strokeDasharray === 'none' ? [] :
      style.strokeDasharray.split(/[\s,]+/).map(Number.parseFloat).filter(value => Number.isFinite(value) && value >= 0);
    ctx.setLineDash(dashes.some(value => value > 0) ? dashes : []);
    ctx.lineDashOffset = Number.parseFloat(style.strokeDashoffset) || 0;
    return true;
  }

  private strokeFirst(style: CSSStyleDeclaration): boolean {
    const order = style.paintOrder.split(/\s+/).filter(token => token === 'fill' || token === 'stroke');
    return order[0] === 'stroke';
  }

  private shape(element: SVGGraphicsElement, style: CSSStyleDeclaration, alpha: number): void {
    const path = geometry(element, style, this.view);
    const matrix = path && this.matrix(element);
    if (!path || !matrix) return;
    const ctx = this.context;
    const fill = this.paint(style.fill, style.color);
    const stroke = this.paint(style.stroke, style.color);
    const nonScaling = style.getPropertyValue('vector-effect').trim() === 'non-scaling-stroke';
    const paintFill = () => {
      if (!fill) return;
      ctx.setTransform(matrix);
      ctx.globalAlpha = alpha * fraction(style.fillOpacity);
      ctx.fillStyle = fill;
      ctx.fill(path, style.fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
    };
    const paintStroke = () => {
      if (!stroke || !this.configureStroke(style)) return;
      ctx.globalAlpha = alpha * fraction(style.strokeOpacity);
      ctx.strokeStyle = stroke;
      if (nonScaling) {
        // The stroke width is in screen units: transform the outline, not the pen.
        const outline = new this.view.Path2D();
        outline.addPath(path, this.base.inverse().multiply(matrix));
        ctx.setTransform(this.base);
        ctx.stroke(outline);
      } else {
        ctx.setTransform(matrix);
        ctx.stroke(path);
      }
    };
    if (this.strokeFirst(style)) { paintStroke(); paintFill(); }
    else { paintFill(); paintStroke(); }
  }

  private text(element: SVGTextElement, style: CSSStyleDeclaration, alpha: number): void {
    const text = textContent(element);
    const matrix = text ? this.matrix(element) : undefined;
    if (!text || !matrix) return;
    const ctx = this.context;
    const fill = this.paint(style.fill, style.color);
    const stroke = this.paint(style.stroke, style.color);
    if (!fill && !stroke) return;
    ctx.setTransform(matrix);
    ctx.font = [style.fontStyle, style.fontVariantCaps === 'small-caps' ? 'small-caps' : '', style.fontWeight,
      style.fontSize, style.fontFamily].filter(Boolean).join(' ');
    if ('letterSpacing' in ctx) ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    // The anchor follows the inherited direction; a plaintext label reads in its own.
    const rtl = style.direction === 'rtl';
    ctx.direction = style.unicodeBidi === 'plaintext' ? firstStrongDirection(text) ?? 'ltr' : rtl ? 'rtl' : 'ltr';
    ctx.textAlign = style.textAnchor === 'middle' ? 'center' : (style.textAnchor === 'end') === rtl ? 'left' : 'right';
    ctx.textBaseline = BASELINES[style.dominantBaseline] ?? 'alphabetic';
    const x = firstValue(element.x) + firstValue(element.dx);
    let y = firstValue(element.y) + firstValue(element.dy);
    // SVG `middle` centres on half the x-height; canvas `middle` is the em box, SVG's `central`.
    if (style.dominantBaseline === 'middle') y += ctx.measureText('x').actualBoundingBoxAscent / 2;
    const paintFill = () => {
      if (!fill) return;
      ctx.globalAlpha = alpha * fraction(style.fillOpacity);
      ctx.fillStyle = fill;
      ctx.fillText(text, x, y);
    };
    const paintStroke = () => {
      if (!stroke || !this.configureStroke(style)) return;
      ctx.globalAlpha = alpha * fraction(style.strokeOpacity);
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x, y);
    };
    if (this.strokeFirst(style)) { paintStroke(); paintFill(); }
    else { paintFill(); paintStroke(); }
  }

  walk(parent: Element, inheritedAlpha: number, depth = 0): void {
    if (depth >= MAX_SVG_DEPTH) return;
    for (const child of parent.children) {
      const name = child.localName.toLowerCase();
      if (SKIPPED.has(name) || child.namespaceURI !== SVG_NAMESPACE) continue;
      const style = this.view.getComputedStyle(child);
      if (style.display === 'none') continue;
      const alpha = inheritedAlpha * fraction(style.opacity);
      if (alpha <= 0) continue;
      if (style.visibility === 'visible') {
        if (name === 'text') this.text(child as SVGTextElement, style, alpha);
        else this.shape(child as SVGGraphicsElement, style, alpha);
      }
      if (name !== 'text') this.walk(child, alpha, depth + 1);
    }
  }
}

/**
 * Draws `svg` into the `width` x `height` pixel area of `context`, scaled uniformly and centred
 * (the SVG default `xMidYMid meet`). Throws `InvalidStateError` while the SVG has no layout box
 * and `NotSupportedError` where the realm lacks `Path2D`/`DOMMatrix`. Returns the area that the
 * drawing fills, for a canvas layer that has to line up with it.
 */
export function paintSvgToCanvas(svg: SVGSVGElement, context: CanvasRenderingContext2D, width: number, height: number): {
  x: number; y: number; width: number; height: number;
} {
  const view = svg.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (!view || !svgRasterSupported(svg)) throw unsupported();
  const box = svgRasterBox(svg);
  if (!box) throw new DOMException('The chart has no rendered plot to rasterize.', 'InvalidStateError');
  const scale = Math.min(width / box.width, height / box.height);
  const area = { width: box.width * scale, height: box.height * scale };
  const x = (width - area.width) / 2;
  const y = (height - area.height) / 2;
  const base = new view.DOMMatrix().translate(x, y).scale(scale);
  context.save();
  try {
    new SvgPainter(view, context, base, svg, svg.getBoundingClientRect()).walk(svg, 1);
  } finally {
    context.restore();
  }
  return { x, y, ...area };
}

/**
 * Synchronously encodes the rendered `svg` as a PNG data URL at its CSS size times `pixelRatio`
 * (bounded by the chart snapshot limits). Throws like `paintSvgToCanvas`, and `OperationError`
 * when the canvas cannot draw or encode.
 */
export function rasterizeSvgPng(svg: SVGSVGElement, pixelRatio: number): string {
  const box = svgRasterBox(svg);
  if (!box) throw new DOMException('The chart has no rendered plot to rasterize.', 'InvalidStateError');
  const size = resolveBoundedCanvasAllocation({
    cssWidth: box.width, cssHeight: box.height, desiredScale: pixelRatio,
    maxDimension: PNG_SNAPSHOT_MAX_DIMENSION, maxPixels: PNG_SNAPSHOT_MAX_PIXELS,
  });
  const canvas = svg.ownerDocument.createElement('canvas');
  try {
    canvas.width = size.pixelWidth;
    canvas.height = size.pixelHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
    paintSvgToCanvas(svg, context, canvas.width, canvas.height);
    return encodeSnapshotPng(canvas);
  } finally {
    releaseCanvas(canvas);
  }
}
