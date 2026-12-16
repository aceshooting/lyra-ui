import { readCanvasRgba } from './canvas-color.js';
import { svgRasterBox } from './svg-raster.js';

/**
 * Serializes a rendered inline `<svg>` as a standalone document that paints the same way with no
 * stylesheet, custom property or inherited host style in scope.
 *
 * The live tree is cloned and every element's computed paint and typography is written onto the
 * clone as presentation attributes: colors are read back as concrete sRGB (an alpha channel folds
 * into the matching `*-opacity`), lengths as resolved values. A property is written only where an
 * isolated renderer would otherwise inherit or default to something else, so the markup stays
 * compact. Author `style` attributes (which may hold unresolved `var()` references) are dropped,
 * the root gains `xmlns`, its rendered `width`/`height` and a `viewBox` when it had none.
 * Not reproduced: other CSS-only geometry or transforms (circle radii are copied to `r`), `:hover`-style rules beyond the state the live
 * tree is in when called, and web fonts (the font-family list is kept; the viewer must have the
 * fonts or fall back).
 */

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/';

/** Content no isolated renderer paints from computed style; left exactly as serialized. */
const OPAQUE = new Set(['title', 'desc', 'metadata', 'script', 'style', 'foreignobject']);

/** Inherited properties and the value an isolated renderer starts from at the root. `undefined`
 *  means the root always writes it (the initial value depends on the viewer). */
const INHERITED: ReadonlyArray<readonly [string, string | undefined]> = [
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

/** Properties an element does not inherit, written whenever they differ from the initial value. */
const OWN: ReadonlyArray<readonly [string, string]> = [
  ['opacity', '1'],
  ['dominant-baseline', 'auto'],
  ['unicode-bidi', 'normal'],
  ['vector-effect', 'none'],
];

type Resolved = Map<string, string>;

function number(value: number): string {
  return String(Number(value.toFixed(3)));
}

/** Drops a `px` unit from plain lengths so SVG 1.1 viewers read the attribute too. */
function unitless(value: string): string {
  return value.replace(/(\d)px\b/g, '$1');
}

/** Nesting the resolver descends into; a rendered chart is far shallower. */
const MAX_STANDALONE_DEPTH = 256;

class StandaloneResolver {
  private readonly colors = new Map<string, readonly [string, number] | undefined>();
  private readonly ids = new Set<string>();

  constructor(private readonly view: Window & typeof globalThis, root: SVGSVGElement) {
    if (root.id) this.ids.add(root.id);
    for (const element of root.querySelectorAll('[id]')) {
      if (element.id) this.ids.add(element.id);
    }
  }

  /** A computed color as `[rgb(), alpha]`, or `undefined` when it is not a plain color. */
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
      ? `rgba(${rgba[0]}, ${rgba[1]}, ${rgba[2]}, ${number(rgba[3])})`
      : `rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})`;
  }

  private paint(resolved: Resolved, name: 'fill' | 'stroke', style: CSSStyleDeclaration): void {
    const value = style.getPropertyValue(name).trim();
    const opacity = Number.parseFloat(style.getPropertyValue(`${name}-opacity`));
    let alpha = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
    let paint = value;
    if (value.startsWith('url(')) {
      const reference = /^url\(["']?([^#"')]*)#([^"')]+)["']?\)\s*(.*)$/u.exec(value);
      if (reference && this.isSameDocumentBase(reference[1]!) && this.ids.has(reference[2]!)) {
        const fallback = this.resolveFallbackPaint(reference[3]!);
        paint = fallback ? `url(#${reference[2]!}) ${fallback}` : `url(#${reference[2]!})`;
      }
    } else if (value && value !== 'none' && !value.startsWith('context-')) {
      const color = this.color(value);
      if (color) {
        paint = color[0];
        alpha *= color[1];
      }
    }
    resolved.set(name, paint || 'none');
    resolved.set(`${name}-opacity`, number(alpha));
  }

  resolve(style: CSSStyleDeclaration): Resolved {
    const resolved: Resolved = new Map();
    this.paint(resolved, 'fill', style);
    this.paint(resolved, 'stroke', style);
    for (const [name] of INHERITED) {
      if (resolved.has(name)) continue;
      const value = style.getPropertyValue(name).trim();
      if (!value) continue;
      resolved.set(name, name.startsWith('stroke-') ? unitless(value) : value);
    }
    for (const [name] of OWN) {
      const value = style.getPropertyValue(name).trim();
      if (value) resolved.set(name, value);
    }
    return resolved;
  }

  /** Writes `live`'s resolved style onto `copy`, then recurses with it as the inherited state, at
   *  most {@link MAX_STANDALONE_DEPTH} levels deep (deeper copies keep their cloned attributes). */
  apply(live: Element, copy: Element, inherited: Resolved | undefined, depth = 0): void {
    copy.removeAttribute('style');
    const style = this.view.getComputedStyle(live);
    if (style.display === 'none') {
      copy.setAttribute('display', 'none');
      return;
    }
    const resolved = this.resolve(style);
    for (const [name, initial] of INHERITED) {
      const value = resolved.get(name);
      if (value === undefined) {
        copy.removeAttribute(name);
        continue;
      }
      const baseline = inherited ? inherited.get(name) : initial;
      // A copied presentation attribute (`fill="currentColor"`) would otherwise override inheritance.
      if (value !== baseline) copy.setAttribute(name, value);
      else copy.removeAttribute(name);
    }
    for (const [name, initial] of OWN) {
      const value = resolved.get(name);
      if (value !== undefined && value !== initial) copy.setAttribute(name, value);
      else copy.removeAttribute(name);
    }
    if (live.localName === 'circle') {
      const radius = unitless(style.getPropertyValue('r').trim());
      if (radius && radius !== '0' && radius !== 'auto') copy.setAttribute('r', radius);
      else if (radius === '0') copy.removeAttribute('r');
    }
    const liveChildren = live.children;
    const copyChildren = copy.children;
    for (let index = 0; index < liveChildren.length; index++) {
      const child = liveChildren[index]!;
      const twin = copyChildren[index];
      if (!twin || child.namespaceURI !== SVG_NAMESPACE || OPAQUE.has(child.localName.toLowerCase())) continue;
      if (depth + 1 < MAX_STANDALONE_DEPTH) this.apply(child, twin, resolved, depth + 1);
    }
  }
}

/**
 * Returns `svg` serialized as a standalone SVG document (see the module comment), or `''` when
 * the owner realm has no `XMLSerializer`. The live tree is never modified.
 */
export function serializeStandaloneSvg(svg: SVGSVGElement): string {
  const view = svg.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  const Serializer = view?.XMLSerializer;
  if (!view || typeof Serializer !== 'function' || typeof view.getComputedStyle !== 'function') return '';
  const copy = svg.cloneNode(true) as SVGSVGElement;
  new StandaloneResolver(view, svg).apply(svg, copy, undefined);
  copy.setAttributeNS(XMLNS_NAMESPACE, 'xmlns', SVG_NAMESPACE);
  const box = svgRasterBox(svg);
  if (box) {
    copy.setAttribute('width', number(box.width));
    copy.setAttribute('height', number(box.height));
    if (!svg.hasAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${number(box.width)} ${number(box.height)}`);
  }
  return new Serializer().serializeToString(copy);
}
