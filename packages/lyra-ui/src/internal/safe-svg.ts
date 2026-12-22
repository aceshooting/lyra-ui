import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { escapeHtml } from './escape-html.js';
import { CSS_IMAGE_FUNCTION } from './safe-css.js';
import { firstChildOf, localNameOf, nextSiblingOf, nodeTypeOf } from './safe-dom-read.js';

/** Render literal native tooltip text without raw-text expression markers in SVG fragments. */
export function nativeSvgTitle(text: string): ReturnType<typeof unsafeSVG> {
  const escaped = escapeHtml(text, { svgText: true });
  return unsafeSVG(`<title>${escaped}</title>`);
}

/** SVG elements whose cloned form can execute code, embed another document, or load resources. */
const UNSAFE_SVG_CLONE_ELEMENTS = new Set([
  'script',
  'style',
  'foreignobject',
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'set',
  'discard',
  'mpath',
  'feimage',
  'image',
  'iframe',
  'object',
  'embed',
  // Draws nothing in SVG, and its named controls shadow the DOM properties a walker reads.
  'form',
]);

const SVG_URL_PRESENTATION_ATTRIBUTES = new Set([
  'clip-path',
  'cursor',
  'fill',
  'filter',
  'marker',
  'marker-end',
  'marker-mid',
  'marker-start',
  'mask',
  'stroke',
]);

export function isLocalSvgFragment(value: string): boolean {
  return /^#[^\s"'()<>]+$/.test(value.trim());
}

/** One complete, unescaped `url(#id)` token naming a same-document fragment. */
const LOCAL_FRAGMENT_URL_TOKEN = /url\(\s*(["']?)#[^\s"'()<>\\]+\1\s*\)/gi;

function hasUnsafeCssResource(value: string): boolean {
  // Escapes and comments can disguise any token, and image functions such as image-set() fetch
  // without spelling url(), so none of them is ever retained.
  if (value.includes('\\') || value.includes('/*') || CSS_IMAGE_FUNCTION.test(value)) return true;
  if (!/url\s*\(/i.test(value)) return false;
  // Only values made purely of local fragment references survive: an unclosed url( or any other
  // remainder (an external URL, a fallback paint) is refused.
  return value.replace(LOCAL_FRAGMENT_URL_TOKEN, '').trim() !== '';
}

/**
 * Rejects an element that should never survive a raw DOM clone of consumer-supplied SVG content.
 * Unlike a fetched `src` document, `<lr-icon>`'s and `<lr-icon-button>`'s slotted clone paths do
 * not pass through DOMPurify, so this predicate is their own element trust boundary. The list is
 * deliberately narrow enough to retain ordinary icon primitives, groups, definitions, gradients,
 * masks, clipping paths, and `<use>` elements.
 */
export function isUnsafeSvgCloneElement(name: string): boolean {
  return UNSAFE_SVG_CLONE_ELEMENTS.has(name.toLowerCase());
}

/**
 * Rejects an attribute that should never survive a raw DOM clone of consumer-supplied SVG content.
 * Event-handler attributes execute as inline JS once connected; style and secondary resource
 * attributes can apply attacker-controlled CSS or initiate fetches; and href attributes can carry
 * script URLs or external document references. Only a `<use>` (named by `element`) keeps a
 * same-document fragment href, and URL-bearing presentation attributes retain only same-document
 * fragment references, so ordinary icon geometry and local paint servers continue to work.
 */
export function isUnsafeSvgCloneAttribute(name: string, value = '', element = ''): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith('on')) return true;
  if (lower === 'style' || lower === 'src' || lower === 'srcset' || lower === 'poster') return true;
  if (lower === 'href' || lower === 'xlink:href') return !(element.toLowerCase() === 'use' && isLocalSvgFragment(value));
  return isUnsafeSvgPresentationValue(lower, value);
}

/** Whether a URL-bearing presentation attribute carries anything but same-document fragments. */
export function isUnsafeSvgPresentationValue(name: string, value: string): boolean {
  return SVG_URL_PRESENTATION_ATTRIBUTES.has(name.toLowerCase()) && hasUnsafeCssResource(value);
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** Nesting kept by {@link cloneSafeSvg}; deeper content is dropped. */
export const MAX_SVG_CLONE_DEPTH = 256;
/** Elements and text nodes kept by {@link cloneSafeSvg}; the remainder is dropped. */
export const MAX_SVG_CLONE_NODES = 10_000;
/** Visited nodes inspected by {@link cloneSafeSvg}, including skipped comments and refused subtrees. */
const MAX_SVG_CLONE_WORK = MAX_SVG_CLONE_NODES * 2;

// The copy lives inside an aria-hidden SVG, where a focusable or editable node would be
// unreachable by name yet still take keyboard focus or editing state.
const INTERACTIVE_ATTRIBUTES = new Set(['tabindex', 'autofocus', 'contenteditable']);

// Read `attributes` through the prototype getter alongside the shared `safe-dom-read.ts` getters
// so a `<form>` or named-property element cannot shadow it, and look it up lazily for SSR.
let getAttributes: (() => unknown) | undefined;
const attributesOf = (element: Element): NamedNodeMap =>
  (getAttributes ??= Object.getOwnPropertyDescriptor(Element.prototype, 'attributes')!.get!).call(element) as NamedNodeMap;

function cloneSafeSvgElement(element: Element, ownerDocument: Document): SVGElement | null {
  const localName = localNameOf(element);
  // A hyphenated name is a custom element, not an SVG primitive. Creating it in the SVG namespace
  // yields an inert node that can never upgrade.
  if (localName.includes('-') || isUnsafeSvgCloneElement(localName)) return null;
  let copy: SVGElement;
  try {
    copy = ownerDocument.createElementNS(SVG_NAMESPACE, localName);
  } catch {
    return null;
  }
  for (const attribute of attributesOf(element)) {
    const name = attribute.name.toLowerCase();
    if (INTERACTIVE_ATTRIBUTES.has(name) || isUnsafeSvgCloneAttribute(attribute.name, attribute.value, localName)) continue;
    try {
      copy.setAttribute(name === 'xlink:href' ? 'href' : attribute.name, attribute.value);
    } catch {
      // The HTML parser admits attribute names that setAttribute() refuses; the valid ones still clone.
    }
  }
  return copy;
}

/**
 * Deep-clones one slotted element into the SVG namespace, or returns `null` when the element
 * itself is refused. Custom elements, unsafe elements and unsafe attributes are left out (see the
 * predicates above), as are comments. The walk is iterative and bounded by
 * `MAX_SVG_CLONE_DEPTH` and `MAX_SVG_CLONE_NODES`: content past either limit is dropped, so
 * hostile nesting can neither overflow the stack nor throw out of a render.
 */
export function cloneSafeSvg(root: Element, ownerDocument: Document = root.ownerDocument): SVGElement | null {
  const rootCopy = cloneSafeSvgElement(root, ownerDocument);
  if (!rootCopy) return null;
  let remaining = MAX_SVG_CLONE_NODES - 1;
  let work = MAX_SVG_CLONE_WORK - 1;
  const open: Array<{ next: ChildNode | null; copy: SVGElement }> = [{ next: firstChildOf(root), copy: rootCopy }];
  while (open.length > 0 && remaining > 0 && work > 0) {
    const frame = open[open.length - 1]!;
    const node = frame.next;
    if (!node) {
      open.pop();
      continue;
    }
    frame.next = nextSiblingOf(node);
    work--;
    const type = nodeTypeOf(node);
    if (type === 3) {
      frame.copy.append(ownerDocument.createTextNode((node as Text).data));
      remaining--;
    } else if (type === 1 && open.length < MAX_SVG_CLONE_DEPTH) {
      const copy = cloneSafeSvgElement(node as Element, ownerDocument);
      if (!copy) continue;
      frame.copy.append(copy);
      remaining--;
      open.push({ next: firstChildOf(node), copy });
    }
  }
  return rootCopy;
}
