import { CSS_IMAGE_FUNCTION } from './safe-css.js';
import { firstChildOf, localNameOf, nextSiblingOf, nodeTypeOf } from './safe-dom-read.js';
import { trimUrl } from './safe-url.js';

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

/** SVG presentation attributes whose CSS values can carry `url(...)` resource references. */
export const SVG_URL_PRESENTATION_ATTRIBUTES: ReadonlySet<string> = new Set([
  'clip-path',
  'color-profile',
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

function asciiLower(value: string): string {
  return value.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

export function isLocalSvgFragment(value: string): boolean {
  return /^#[^\s"'()<>]+$/.test(trimUrl(value));
}

/** One complete, unescaped `url(#id)` token naming a same-document fragment, with CSS whitespace only. */
const LOCAL_FRAGMENT_URL_TOKEN = /url\([ \t\n\r\f]*(["']?)#[^\s"'()<>\\]+\1[ \t\n\r\f]*\)/gi;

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
  return UNSAFE_SVG_CLONE_ELEMENTS.has(asciiLower(name));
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
  const lower = asciiLower(name);
  if (lower.startsWith('on')) return true;
  if (lower === 'style' || lower === 'src' || lower === 'srcset' || lower === 'poster') return true;
  if (lower === 'href' || lower === 'xlink:href') return !(asciiLower(element) === 'use' && isLocalSvgFragment(value));
  return isUnsafeSvgPresentationValue(lower, value);
}

/** Whether a URL-bearing presentation attribute carries anything but same-document fragments. */
export function isUnsafeSvgPresentationValue(name: string, value: string): boolean {
  return SVG_URL_PRESENTATION_ATTRIBUTES.has(asciiLower(name)) && hasUnsafeCssResource(value);
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** @internal Nesting kept by {@link cloneSafeSvg}; deeper content is dropped. */
export const MAX_SVG_CLONE_DEPTH = 256;
/** @internal Elements and text nodes kept by {@link cloneSafeSvg}; the remainder is dropped. */
export const MAX_SVG_CLONE_NODES = 10_000;
/** Expanded elements allowed through `<use>` references inside {@link cloneSafeSvg}. */
const MAX_SVG_CLONE_USE_CLONES = MAX_SVG_CLONE_NODES;
/** Nested `<use>` reference depth allowed inside {@link cloneSafeSvg}. */
const MAX_SVG_CLONE_USE_DEPTH = 32;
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
    const name = asciiLower(attribute.name);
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
 * The id a fragment reaches. Browsers drop tabs and line breaks and percent-decode the rest, so `#%61`
 * finds `a`; `null` when the escapes are not UTF-8, which engines resolve differently.
 */
export function decodedFragmentId(fragment: string): string | null {
  try {
    return fragment
      .replace(/[\t\n\r]+/g, '')
      .replace(/(?:%[\da-f]{2})+/gi, (escapes) => decodeURIComponent(escapes))
      .replace(/[\ud800-\udfff]/gu, '\ufffd');
  } catch {
    return null;
  }
}

/** The ids a fragment can reach an element by: one that itself looks escaped has two. */
export function fragmentKeys(id: string | null): ReadonlySet<string> {
  return new Set(id ? [id, decodedFragmentId(id) ?? id] : []);
}

/**
 * Strips any `<use>` inside `root` whose same-document reference forms a cycle, exceeds
 * `MAX_SVG_CLONE_USE_DEPTH`, or expands past `MAX_SVG_CLONE_USE_CLONES`. Runs iteratively in
 * O(N + references) and returns `false` if `root` itself is a self-referencing `<use>`.
 */
function pruneUnsafeSvgUses(root: SVGElement): boolean {
  const byId = new Map<string, Element[]>();
  const uses: Array<{ readonly node: Element; readonly targetId: string; readonly inDefs: boolean }> = [];
  const toRemove: Element[] = [];
  // `cloneSafeSvgElement` already validated every surviving `<use href>` via `isLocalSvgFragment`.
  const targetIdOf = (element: Element): string | null => {
    if (asciiLower(element.localName) !== 'use') return null;
    const href = element.getAttribute('href');
    return href ? decodedFragmentId(trimUrl(href).slice(1)) : null;
  };
  const walk: Array<{ readonly node: Element; readonly inDefs: boolean }> = [{ node: root, inDefs: false }];
  while (walk.length > 0) {
    const { node, inDefs } = walk.pop()!;
    const local = asciiLower(node.localName);
    for (const key of fragmentKeys(node.getAttribute('id'))) {
      const list = byId.get(key);
      if (list) list.push(node);
      else byId.set(key, [node]);
    }
    const targetId = targetIdOf(node);
    if (targetId) uses.push({ node, targetId, inDefs });
    else if (local === 'use' && node.hasAttribute('href')) toRemove.push(node);
    const childInDefs = inDefs || local === 'defs' || local === 'symbol';
    for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
      walk.push({ node: child, inDefs: childInDefs });
    }
  }
  if (toRemove.includes(root)) return false;
  for (const node of toRemove.splice(0)) node.remove();
  if (uses.length === 0) return true;

  interface Metrics { readonly size: number; readonly height: number }
  const nodeMetrics = new Map<Element, Metrics>();
  const idSummaries = new Map<string, Metrics | null>();
  const visitingNodes = new Set<Element>();
  const visitingIds = new Set<string>();

  type Frame =
    | { readonly kind: 'id'; readonly id: string; entered: boolean }
    | { readonly kind: 'node'; readonly node: Element; entered: boolean };

  const measureId = (startId: string): Metrics | null => {
    if (idSummaries.has(startId)) return idSummaries.get(startId)!;
    const frames: Frame[] = [{ kind: 'id', id: startId, entered: false }];
    const abort = (): null => {
      visitingNodes.clear();
      visitingIds.clear();
      idSummaries.set(startId, null);
      return null;
    };
    while (frames.length > 0) {
      const frame = frames.pop()!;
      if (frame.kind === 'id') {
        const { id } = frame;
        if (!frame.entered) {
          if (idSummaries.has(id)) continue;
          if (visitingIds.size > MAX_SVG_CLONE_USE_DEPTH) return abort();
          visitingIds.add(id);
          frames.push({ kind: 'id', id, entered: true });
          for (const candidate of byId.get(id)!) {
            if (nodeMetrics.has(candidate)) continue;
            if (visitingNodes.has(candidate)) return abort();
            frames.push({ kind: 'node', node: candidate, entered: false });
          }
          continue;
        }
        visitingIds.delete(id);
        let size = 0;
        let height = 0;
        for (const candidate of byId.get(id)!) {
          const own = nodeMetrics.get(candidate)!;
          if (own.size > size) size = own.size;
          if (own.height > height) height = own.height;
        }
        idSummaries.set(id, { size, height });
        continue;
      }
      const { node } = frame;
      if (!frame.entered) {
        if (nodeMetrics.has(node)) continue;
        visitingNodes.add(node);
        frames.push({ kind: 'node', node, entered: true });
        const refId = targetIdOf(node);
        if (refId && byId.has(refId)) {
          if (idSummaries.has(refId)) {
            if (idSummaries.get(refId) === null) return abort();
          } else {
            if (visitingIds.has(refId)) return abort();
            frames.push({ kind: 'id', id: refId, entered: false });
          }
        }
        for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
          if (nodeMetrics.has(child)) continue;
          frames.push({ kind: 'node', node: child, entered: false });
        }
        continue;
      }
      visitingNodes.delete(node);
      let size = 1;
      let height = 0;
      const refId = targetIdOf(node);
      if (refId && byId.has(refId)) {
        const refSummary = idSummaries.get(refId)!;
        size += refSummary.size;
        if (refSummary.height + 1 > height) height = refSummary.height + 1;
      }
      for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
        const childMetrics = nodeMetrics.get(child)!;
        size += childMetrics.size;
        if (childMetrics.height > height) height = childMetrics.height;
      }
      if (!(size <= MAX_SVG_CLONE_USE_CLONES) || height > MAX_SVG_CLONE_USE_DEPTH) return abort();
      nodeMetrics.set(node, { size, height });
    }
    return idSummaries.get(startId)!;
  };

  let renderedClones = 0;
  for (const { node, targetId, inDefs } of uses) {
    if (!byId.has(targetId)) continue;
    const summary = measureId(targetId);
    if (!summary || summary.height + 1 > MAX_SVG_CLONE_USE_DEPTH) {
      if (node === root) return false;
      toRemove.push(node);
      continue;
    }
    if (!inDefs) {
      renderedClones += summary.size;
      if (renderedClones > MAX_SVG_CLONE_USE_CLONES) {
        toRemove.push(node);
      }
    }
  }
  for (const node of toRemove) node.remove();
  return true;
}

/**
 * Deep-clones one slotted element into the SVG namespace, or returns `null` when the element
 * itself is refused. Custom elements, unsafe elements and unsafe attributes are left out (see the
 * predicates above), as are comments. The walk is iterative and bounded by
 * `MAX_SVG_CLONE_DEPTH`, `MAX_SVG_CLONE_NODES`, and `<use>` cycle/fan-out limits: content past
 * any limit is dropped, so hostile nesting can neither overflow the stack nor throw out of a render.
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
  return pruneUnsafeSvgUses(rootCopy) ? rootCopy : null;
}
