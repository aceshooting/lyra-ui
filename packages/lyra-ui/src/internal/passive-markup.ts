import type { HtmlSanitizer } from './optional-peer-capabilities.js';
import { isSvgElement } from './dom-guards.js';
import { CSS_IMAGE_FUNCTION } from './safe-css.js';
import { isSvgHref } from './markup-links.js';
import { decodedFragmentId, fragmentKeys, SVG_URL_PRESENTATION_ATTRIBUTES } from './safe-svg.js';
import { trimUrl } from './safe-url.js';
import { LyraResourceLimitError } from './resource-loader.js';

/** Embedded-markup contexts with different namespace and transclusion constraints. */
export type PassiveMarkupProfile = 'passive-document' | 'transclusion' | 'passive-svg';

const REMOVED_WITH_CONTENT = new Set([
  'a',
  'button',
  'details',
  'dialog',
  'fieldset',
  'form',
  'label',
  'marquee',
  'select',
  // A fetched <slot> would project the viewer host's own light-DOM children into the document.
  'slot',
  'summary',
  'textarea',
]);

const REMOVED_ENTIRELY = new Set([
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'applet',
  'area',
  'audio',
  'base',
  'canvas',
  'embed',
  'fencedframe',
  'frame',
  'iframe',
  'input',
  'link',
  'meta',
  'noscript',
  'object',
  'option',
  'optgroup',
  'picture',
  'portal',
  'script',
  'set',
  'discard',
  'feimage',
  'mpath',
  'source',
  'style',
  'track',
  'video',
]);

const NETWORK_ATTRIBUTES = new Set([
  'action',
  'background',
  'cite',
  'data',
  'formaction',
  'href',
  'manifest',
  'ping',
  'poster',
  'profile',
  'src',
  'srcdoc',
  'srcset',
  'usemap',
  'xlink:href',
]);

const INTERACTION_ATTRIBUTES = new Set([
  'autofocus',
  'command',
  'commandfor',
  'contenteditable',
  'download',
  'draggable',
  'form',
  'formaction',
  'inert',
  'popover',
  'popovertarget',
  'popovertargetaction',
  'tabindex',
  'target',
]);

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const LOCAL_FRAGMENT = /^#[A-Za-z_][\w:.-]*$/;
// CSS whitespace only: `\s` would also accept characters (U+00A0, U+FEFF, ...) that invalidate the value.
const LOCAL_FRAGMENT_URL = /^[ \t\n\r\f]*url\([ \t\n\r\f]*(['"]?)#([A-Za-z_][\w:.-]*)\1[ \t\n\r\f]*\)[ \t\n\r\f]*$/i;
/** One piece of a plainly written value: a local reference, a word, a separator, or the start of a
 *  function that never yields a reference. `var()` is told apart below. */
const PLAIN_VALUE_TOKEN = new RegExp(String.raw`url\([ \t\n\r\f]*(?:"#([^"\\]*)"|'#([^'\\]*)'|#([^ \t\n\r\f"'()\\]*))[ \t\n\r\f]*\)`
  + String.raw`|path\([ \t\n\r\f]*(?:(?:nonzero|evenodd)[ \t\n\r\f]*,[ \t\n\r\f]*)?(["'])[a-z\d.,+ \t\n\r\f-]*\4[ \t\n\r\f]*\)`
  + String.raw`|[\w#%.+-]+(?![\w#%.+(-])|[,)* \t\n\r\f]|\/(?!\*)`
  + '|(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch)|color(?:-mix)?|light-dark|icc-color|device-cmyk|calc|min|max|clamp|var'
  + '|blur|brightness|contrast|drop-shadow|grayscale|hue-rotate|invert|opacity|saturate|sepia'
  + String.raw`|polygon|circle|ellipse|inset|rect|xywh|shape|(?:-webkit-)?(?:image-set|cross-fade)|(?:repeating-)?(?:linear|radial|conic)-gradient)\(`, 'giy');
/** What an SVG animation may change: nothing here can name a reference, or add places for a marker. */
const PLAIN_ANIMATIONS = new Set(('x y x1 y1 x2 y2 cx cy r rx ry fx fy dx dy width height offset startOffset rotate viewBox '
  + 'transform gradientTransform patternTransform opacity fill-opacity stroke-opacity stop-opacity flood-opacity '
  + 'font-size stdDeviation stroke-width stroke-dasharray stroke-dashoffset stop-color flood-color color visibility display').split(' '));
const INLINE_RASTER_DATA = /^data:image\/(?:gif|jpeg|png|webp);base64,[a-z\d+/= \t\n\r\f]+$/i;

/** Lowercases as HTML, SVG and CSS compare names and keywords: ASCII letters only, so a lookalike
 *  such as the Kelvin sign never becomes a letter the browser does not see. */
function asciiLower(value: string): string {
  return value.replace(/[A-Z]+/g, letters => letters.toLowerCase());
}

/** Strips what the CSS parser strips around a value, and nothing else. */
function trimCss(value: string): string {
  return value.replace(/^[ \t\n\r\f]+/, '').replace(/[ \t\n\r\f]+$/, '');
}

/** Elements that rendering may clone through `<use>` and paint references before the SVG is refused. */
const MAX_USE_CLONES = 100_000;
/** Nested reference depth before the SVG is refused, far below any engine's stack. */
const MAX_USE_DEPTH = 256;
/** Maximum total SVG elements admitted by the `passive-svg` profile before the SVG is refused. @internal */
export const MAX_PASSIVE_SVG_ELEMENTS = 100_000;
/** Maximum DOM nesting depth admitted by the `passive-svg` profile before the SVG is refused. @internal */
export const MAX_PASSIVE_SVG_DEPTH = 256;

/** Enforces bounded total SVG element count and DOM nesting depth iteratively before cleanup work.
 *  `roots` are the top-level SVG nodes; a passive SVG document passes its fragment's children,
 *  while embedding profiles pass each outermost `<svg>` so ordinary HTML is never counted. */
function enforceSvgStructureLimits(roots: Iterable<Element>): void {
  let count = 0;
  const stack: Array<{ node: Element; depth: number }> = [];
  for (const node of roots) stack.push({ node, depth: 1 });
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    if (depth > MAX_PASSIVE_SVG_DEPTH) {
      throw new LyraResourceLimitError('The SVG is nested too deeply.');
    }
    if (++count > MAX_PASSIVE_SVG_ELEMENTS) {
      throw new LyraResourceLimitError('The SVG contains too many elements.');
    }
    for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
      stack.push({ node: child, depth: depth + 1 });
    }
  }
}

const GRADIENT_ELEMENTS = new Set(['lineargradient', 'radialgradient']);
/** A gradient this small costs a painted shape one element: its stops are a fixed per-paint cost. */
const MAX_CHEAP_GRADIENT_ELEMENTS = 256;
/** Elements that paint with an inherited `fill` or `stroke`. */
const PAINTED_ELEMENTS = new Set(['circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'rect', 'text', 'textpath', 'tspan']);
/** Elements that draw inherited markers. */
const MARKED_ELEMENTS = new Set(['line', 'path', 'polygon', 'polyline']);
/** Inherited presentation properties that reference a paint server or marker. */
const INHERITED_REFERENCES = ['fill', 'stroke', 'marker', 'marker-start', 'marker-mid', 'marker-end'] as const;
type InheritedReference = typeof INHERITED_REFERENCES[number];
/** The ids in effect for each inherited reference. Usually one; a value the model cannot resolve
 *  exactly keeps the inherited ids and adds the worst case. */
type InheritedContext = ReadonlyMap<InheritedReference, readonly string[]>;
/** Pseudo-ids standing for any paint server, marker or effect, resolved to every candidate. */
const ANY_PAINT_SERVER = '\u0000paint';
const ANY_MARKER = '\u0000marker';
const ANY_EFFECT = '\u0000effect';
const EFFECT_ELEMENTS = new Set(['clippath', 'filter', 'mask']);
/** Style properties that can refer to a part of a drawing. */
const REFERENCE_STYLES: readonly string[] = [...SVG_URL_PRESENTATION_ATTRIBUTES, 'backdrop-filter'];
/** Finds one of them in a style attribute, where an escape can spell any name. */
const REFERENCE_STYLE = new RegExp(String.raw`\\|${REFERENCE_STYLES.join('|')}`, 'i');
const PAINT_SERVER_ELEMENTS = new Set(['lineargradient', 'pattern', 'radialgradient']);

/** CSS named colours: a paint that provably ends an inherited reference. */
const NAMED_COLORS = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue '
  + 'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue '
  + 'darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid '
  + 'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink '
  + 'deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold '
  + 'goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush '
  + 'lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey '
  + 'lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime '
  + 'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen '
  + 'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin '
  + 'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise '
  + 'palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue '
  + 'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow '
  + 'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));

/**
 * The ids that a value of `property` refers to, `null` unless it is written plainly: keywords, numbers,
 * colours and `url(#id)`. An escape, a comment, an outside address or any other function could stand for
 * a reference nobody counts. `var()` may stand for a paint, which pages do for colours, and for a number
 * or colour inside another function, such as `blur(var(--size))`.
 */
export function svgReferenceIds(property: string, value: string): readonly string[] | null {
  // An ICC profile by name: no engine draws anything of it.
  if (property === 'color-profile') return [];
  const ids: string[] = [];
  let end = 0;
  /** For each open function, whether a reference inside it would make the value invalid. */
  const open: boolean[] = [];
  for (const [token, double, single, bare] of value.matchAll(PLAIN_VALUE_TOKEN)) {
    end += token.length;
    if (/^var\($/i.test(token) && !open.at(-1) && property !== 'fill' && property !== 'stroke') return null;
    if (/^[\w-]+\($/.test(token)) open.push(open.at(-1) || !/^(?:var|light-dark|(?:-webkit-)?(?:image-set|cross-fade))\($/i.test(token));
    else if (token === ')') open.pop();
    const id = localId(`#${double ?? single ?? bare ?? ''}`);
    if (id === null) return null;
    if (id) ids.push(id);
  }
  if (end === value.length) return ids;
  // Browsers ignore the whole value when a semicolon follows it.
  return /^;[ \t\n\r\f]*$/.test(value.slice(end)) ? [] : null;
}

/** The properties in the style attribute of `element` that can refer to a part of a drawing. Reads the
 *  text first: pages have thousands of styles, and hardly any names one of these. */
export function referenceStyles(element: Element): readonly string[] {
  const text = element.getAttribute('style');
  if (!text || !REFERENCE_STYLE.test(text) || !(element as Partial<SVGElement>).style) return [];
  const names = text.toLowerCase();
  // A shorthand sets its parts without naming them, as `marker` does for `marker-end`.
  return names.includes('\\') ? REFERENCE_STYLES : REFERENCE_STYLES.filter(name => names.includes(name.split('-')[0]!));
}

/** What the style attribute of an element says about `property`, one of its `referenceStyles()`. */
function inlineValue(element: Element, property: string): string {
  const { style } = element as SVGElement;
  const longhand = property === 'mask' ? 'mask-image' : property;
  // A property that is set and has no text waits for a variable.
  return style.getPropertyValue(property) || style.getPropertyValue(longhand) || ([...style].includes(longhand) ? 'var(' : '');
}

/** The ids that `property`, one of the `referenceStyles()` of any element, refers to, `null` when they are unknown. */
export function styleReferenceIds(element: Element, property: string): readonly string[] | null {
  const value = inlineValue(element, property);
  // Pages mask their own elements with pictures, and an address without `#` reaches no part of a drawing.
  return svgReferenceIds(property, isSvgElement(element) ? value
    : value.replace(/(?:url|type)\("(?:[^"#\\]|\\.)*"\)|(?<=image-set\(|, )"(?:[^"#\\]|\\.)*"/gi, 'none'));
}

/** Whether an SVG animation could give an element a reference after it was checked. */
export function animatesSvgReference(element: Element): boolean {
  const name = element.getAttribute('attributeName')?.trim();
  if (name === undefined || PLAIN_ANIMATIONS.has(name)) return false;
  // `markerVertices()` counts the outlines that the children of a shape give it.
  if (name === 'd' || name === 'points') return [...element.attributes].some(isSvgHref) || /[(\\]/.test(animatedValues(element));
  return (name !== 'fill' && name !== 'stroke') || animatedValues(element).split(';')
    .some(value => /var\(/i.test(value) || svgReferenceIds(name, value)?.length !== 0);
}

/** Every value that an animation gives its attribute. */
function animatedValues(element: Element): string {
  return ['values', 'from', 'to', 'by'].map(name => element.getAttribute(name) ?? '').join(';');
}

/** What an own presentation value does to the inherited reference: its ids replace it. Only values that
 *  provably stop inheriting end it; CSS-wide keywords, blanks and invalid values keep it, and anything the
 *  model cannot resolve (variables, context paint, other spellings) also counts as the worst case. */
function presentationValue(property: InheritedReference, raw: string): readonly string[] | 'keep' | 'unknown' {
  const ids = svgReferenceIds(property, raw);
  const value = asciiLower(trimCss(raw));
  // Without a function or an escape an unreadable value is only invalid.
  if ((ids === null && /[(\\]/.test(value)) || /var\(|context-(?:fill|stroke)/.test(value)) return 'unknown';
  const stops = (text: string): boolean => text === 'none' || ((property === 'fill' || property === 'stroke')
    && (text === 'transparent' || text === 'currentcolor' || NAMED_COLORS.has(text) || /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(text)));
  if (!ids?.length) return value === 'initial' || stops(value) ? [] : 'keep';
  // A paint may name the colour to use when its reference reaches nothing.
  const fallback = trimCss(value.replace(/^url\([^)]*\)/, ''));
  return ids.length === 1 && (fallback === '' || (!property.startsWith('marker') && stops(fallback))) ? ids : 'unknown';
}

const NUMBER_TOKEN = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const PATH_VERTEX_TOKEN = /[Zz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function countTokens(pattern: RegExp, value: string): number {
  let count = 0;
  pattern.lastIndex = 0;
  while (pattern.exec(value)) count++;
  return count;
}

/** An upper bound on the vertices a shape's markers repeat on, from the geometry that shape uses:
 *  every number and closepath of a path (single-number commands such as `h` add a vertex each),
 *  every coordinate pair of a polyline or polygon, and a line's two ends. Its animations count too. */
function markerVertices(node: Element): number {
  const outlines = (name: string): string => [node.getAttribute(name) ?? '', ...[...node.children]
    .filter(child => child.getAttribute('attributeName')?.trim() === name).map(animatedValues)].join(';');
  switch (asciiLower(node.localName)) {
    case 'path': return Math.max(2, countTokens(PATH_VERTEX_TOKEN, outlines('d')));
    case 'polyline':
    case 'polygon': return Math.max(2, Math.ceil(countTokens(NUMBER_TOKEN, outlines('points')) / 2) + 1);
    case 'line': return 2;
    default: return 0;
  }
}

/** A local reference: `clone` when rendering copies the target's subtree (`<use>`), otherwise a
 *  paint, marker, clip, mask, filter or the `href` a paint server inherits from. */
interface SvgReference {
  readonly id: string;
  readonly clone: boolean;
  /** How many times one rendering draws the target: a marker repeats on every vertex. */
  readonly times: number;
}

/** A reference a `<use>` passes down into the subtree it clones. */
interface PassedReference {
  readonly id: string;
  readonly property: InheritedReference;
}

/** The id an address reaches in its own document: `undefined` for any other address, `null` when
 *  engines resolve it differently. */
function localId(address: string | null): string | null | undefined {
  const trimmed = trimUrl(address ?? '');
  return trimmed.startsWith('#') ? decodedFragmentId(trimmed.slice(1)) : undefined;
}

/** The inherited references in effect on `node`. */
function inheritedContext(node: Element, styles: readonly string[], parent: InheritedContext | undefined): InheritedContext | undefined {
  let context = parent;
  for (const property of INHERITED_REFERENCES) {
    // A style can hand over to the attribute, so both count.
    const meanings = [styles.includes(property) ? inlineValue(node, property) : null, isSvgElement(node) ? node.getAttribute(property) : null]
      .flatMap(raw => raw ? [presentationValue(property, raw)] : []);
    if (meanings.every(meaning => meaning === 'keep')) continue;
    const inherited = context?.get(property) ?? [];
    const worst = property === 'fill' || property === 'stroke' ? ANY_PAINT_SERVER : ANY_MARKER;
    const next = new Map(context ?? []);
    next.set(property, [...new Set(meanings.flatMap(meaning =>
      meaning === 'keep' ? inherited : meaning === 'unknown' ? [...inherited, worst] : meaning))]);
    context = next;
  }
  return context;
}

/** The references an element renders through, with inherited paint and markers in effect on it.
 *  Repeats are kept; `null` when it is unknown which id one of them reaches. */
function svgReferences(node: Element, styles: readonly string[], context: InheritedContext | undefined): SvgReference[] | null {
  const references: SvgReference[] = [];
  if (!isSvgElement(node)) {
    for (const name of styles) {
      if ((INHERITED_REFERENCES as readonly string[]).includes(name)) continue;
      for (const id of styleReferenceIds(node, name) ?? [ANY_EFFECT]) references.push({ id, clone: false, times: 1 });
    }
    return references;
  }
  const localName = asciiLower(node.localName);
  const use = localName === 'use';
  if (animatesSvgReference(node)) return null;
  // Both forms count: which one an engine follows can change once an embedder rebases or drops one.
  // A link renders nothing of its target.
  if (localName !== 'a') {
    const ids = new Set([...node.attributes].filter(isSvgHref).map(({ value }) => localId(value)));
    if (ids.has(null)) return null;
    for (const id of ids) if (id) references.push({ id, clone: use, times: 1 });
  }
  // Clips, masks and filters apply once to the element that names them; they do not inherit.
  for (const name of REFERENCE_STYLES) {
    if ((INHERITED_REFERENCES as readonly string[]).includes(name)) continue;
    const styled = styles.includes(name) ? styleReferenceIds(node, name) : [];
    const own = svgReferenceIds(name, node.getAttribute(name) ?? '');
    if (styled === null || own === null) return null;
    for (const id of new Set([...styled, ...own])) references.push({ id, clone: false, times: 1 });
  }
  const painted = PAINTED_ELEMENTS.has(localName);
  const vertices = MARKED_ELEMENTS.has(localName) ? markerVertices(node) : 0;
  for (const [property, ids] of context ?? []) {
    const times = property === 'fill' || property === 'stroke' ? (painted ? 1 : 0)
      // `marker` sets all three; mid markers draw on every vertex, start and end markers once.
      : vertices === 0 ? 0 : property === 'marker' ? vertices + 2 : property === 'marker-mid' ? vertices : 1;
    if (times > 0) for (const id of ids) references.push({ id, clone: false, times });
  }
  return references;
}

/** Elements cloned or repainted by rendered SVG references within `root`, in O(N + references);
 *  returns `Infinity` for a reference cycle, a chain deeper than `MAX_USE_DEPTH`, or past
 *  `MAX_USE_CLONES`. Whatever the model cannot resolve exactly counts as the worst case. */
function useClones(root: ParentNode): number {
  const drawn = [...root.querySelectorAll('*')].filter(isSvgElement);
  if (drawn.length === 0) return 0;
  // The styles of a page matter once a drawing has a part to refer to.
  const named = drawn.some(node => node.hasAttribute('id'));
  // Every SVG element carrying an id: which one a reference reaches depends on what an embedder
  // keeps (lr-include renders one fragment), so every candidate is measured and the worst counts.
  const byId = new Map<string, Element[]>([[ANY_PAINT_SERVER, []], [ANY_MARKER, []], [ANY_EFFECT, []]]);
  const references = new Map<Element, readonly SvgReference[]>();
  const passed = new Map<Element, readonly PassedReference[]>();
  const renderedNodes: Element[] = [];
  const walkStack: Array<{ node: Element; inDefs: boolean; context: InheritedContext | undefined }> = [];
  for (let child = root.lastElementChild; child; child = child.previousElementSibling) {
    walkStack.push({ node: child, inDefs: false, context: undefined });
  }
  while (walkStack.length > 0) {
    const { node, inDefs, context: parentContext } = walkStack.pop()!;
    const svg = isSvgElement(node);
    const localName = asciiLower(node.localName);
    // An HTML element sharing the id renders nothing in SVG.
    for (const key of fragmentKeys(svg ? node.getAttribute('id') : null)) {
      const candidates = byId.get(key);
      if (candidates) candidates.push(node);
      else byId.set(key, [node]);
    }
    if (svg && PAINT_SERVER_ELEMENTS.has(localName)) byId.get(ANY_PAINT_SERVER)!.push(node);
    if (svg && localName === 'marker') byId.get(ANY_MARKER)!.push(node);
    if (svg && EFFECT_ELEMENTS.has(localName)) byId.get(ANY_EFFECT)!.push(node);
    // Paint servers and markers render their content with what they inherit where they are
    // defined; a `<use>` passes its own context into its clone, charged below.
    const styles = svg || named ? referenceStyles(node) : [];
    // Most elements of a page name nothing.
    const refers = svg || styles.length > 0;
    const context = refers ? inheritedContext(node, styles, parentContext) : parentContext;
    const outgoing = refers ? svgReferences(node, styles, context) : [];
    if (!outgoing) return Infinity;
    const forwarded = svg && localName === 'use'
      ? [...(context ?? [])].flatMap(([property, ids]) => ids.map(target => ({ id: target, property })))
      : [];
    if (outgoing.length > 0) references.set(node, outgoing);
    if (forwarded.length > 0) passed.set(node, forwarded);
    // Definitions render only when referenced, so a reference inside `<defs>`/`<symbol>` counts only when reached.
    if (!inDefs && (outgoing.length > 0 || forwarded.length > 0)) renderedNodes.push(node);
    const childInDefs = inDefs || (svg && (localName === 'defs' || localName === 'symbol'));
    for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
      walkStack.push({ node: child, inDefs: childInDefs, context });
    }
  }
  if (renderedNodes.length === 0) return 0;

  interface Metrics {
    /** Elements rendered for the subtree, references and clones included. */
    readonly size: number;
    readonly height: number;
    /** Whether a clone is reachable. */
    readonly clones: boolean;
    /** Shapes that paint, shapes that draw markers, and their vertices, clones included: what an
     *  inherited paint or marker passed down by a `<use>` is drawn on. */
    readonly painted: number;
    readonly marked: number;
    readonly vertices: number;
  }
  /** One id's candidates, each metric the largest any candidate has. */
  interface Summary extends Metrics {
    /** What one paint or marker reference to the id renders. */
    readonly paint: number;
  }
  const metrics = new Map<Element, Metrics>();
  const summaries = new Map<string, Summary>();
  const visitingNodes = new Set<Element>();
  const visitingIds = new Set<string>();
  /** What a paint reference to `target` renders: a small gradient that copies nothing is one element. */
  const paintCost = (target: Element, own: Metrics): number => own.clones || own.size > MAX_CHEAP_GRADIENT_ELEMENTS
    || !GRADIENT_ELEMENTS.has(asciiLower(target.localName)) ? own.size : 1;
  const ids = (node: Element): string[] => [
    ...(references.get(node) ?? []).map(reference => reference.id),
    ...(passed.get(node) ?? []).map(reference => reference.id),
  ];
  /** Rendering an element adds for its own references; every summary it needs exists. */
  const ownCost = (node: Element): number => {
    let total = 0;
    let painted = 0;
    let marked = 0;
    let vertices = 0;
    for (const { id, clone, times } of references.get(node) ?? []) {
      const summary = summaries.get(id);
      if (!summary) continue;
      total += (clone ? summary.size : summary.paint) * times;
      // Every clone target counts in full, so neither href form can hide the other.
      if (clone) { painted += summary.painted; marked += summary.marked; vertices += summary.vertices; }
    }
    for (const { id, property } of passed.get(node) ?? []) {
      const summary = summaries.get(id);
      if (!summary) continue;
      const times = property === 'fill' || property === 'stroke' ? painted
        : property === 'marker' ? vertices + 2 * marked
        : property === 'marker-mid' ? vertices
        : marked;
      total += summary.paint * times;
    }
    return total;
  };

  type Frame = { readonly node: Element; readonly id?: undefined; entered: boolean } | { readonly id: string; readonly node?: undefined; entered: boolean };
  const measure = (start: string): boolean => {
    if (summaries.has(start)) return true;
    const frames: Frame[] = [{ id: start, entered: false }];
    while (frames.length > 0) {
      const frame = frames.pop()!;
      if (frame.id !== undefined) {
        const { id } = frame;
        if (!frame.entered) {
          if (summaries.has(id)) continue;
          if (visitingIds.has(id)) return false;
          visitingIds.add(id);
          frames.push({ id, entered: true });
          for (const candidate of byId.get(id) ?? []) {
            if (metrics.has(candidate)) continue;
            if (visitingNodes.has(candidate)) return false;
            frames.push({ node: candidate, entered: false });
          }
          continue;
        }
        visitingIds.delete(id);
        let size = 0, height = 0, painted = 0, marked = 0, vertices = 0, paint = 0;
        let clones = false;
        for (const candidate of byId.get(id) ?? []) {
          const own = metrics.get(candidate)!;
          size = Math.max(size, own.size);
          height = Math.max(height, own.height);
          painted = Math.max(painted, own.painted);
          marked = Math.max(marked, own.marked);
          vertices = Math.max(vertices, own.vertices);
          paint = Math.max(paint, paintCost(candidate, own));
          clones ||= own.clones;
        }
        summaries.set(id, { size, height, clones, painted, marked, vertices, paint });
        continue;
      }
      const { node } = frame;
      if (!frame.entered) {
        if (metrics.has(node)) continue;
        if (visitingNodes.has(node)) return false;
        visitingNodes.add(node);
        frames.push({ node, entered: true });
        for (const id of ids(node)) {
          if (summaries.has(id)) continue;
          if (visitingIds.has(id)) return false;
          frames.push({ id, entered: false });
        }
        for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
          if (metrics.has(child)) continue;
          if (visitingNodes.has(child)) return false;
          frames.push({ node: child, entered: false });
        }
        continue;
      }
      visitingNodes.delete(node);
      const localName = asciiLower(node.localName);
      const svg = isSvgElement(node);
      let size = 1 + ownCost(node);
      let height = 0;
      let clones = false;
      let painted = svg && PAINTED_ELEMENTS.has(localName) ? 1 : 0;
      let marked = svg && MARKED_ELEMENTS.has(localName) ? 1 : 0;
      let vertices = marked ? markerVertices(node) : 0;
      for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
        const childMetrics = metrics.get(child)!;
        size += childMetrics.size;
        if (childMetrics.height > height) height = childMetrics.height;
        clones ||= childMetrics.clones;
        painted += childMetrics.painted;
        marked += childMetrics.marked;
        vertices += childMetrics.vertices;
      }
      for (const { id, clone } of references.get(node) ?? []) {
        const summary = summaries.get(id)!;
        if (summary.height + 1 > height) height = summary.height + 1;
        clones ||= clone || summary.clones;
        // A clone draws its shapes again; a paint server or marker draws its own.
        if (clone) { painted += summary.painted; marked += summary.marked; vertices += summary.vertices; }
      }
      for (const { id } of passed.get(node) ?? []) {
        const summary = summaries.get(id)!;
        if (summary.height + 1 > height) height = summary.height + 1;
        clones ||= summary.clones;
      }
      if (!(size <= MAX_USE_CLONES) || height >= MAX_USE_DEPTH) return false;
      metrics.set(node, { size, height, clones, painted, marked, vertices });
    }
    return true;
  };

  let total = 0;
  for (const node of renderedNodes) {
    for (const id of ids(node)) {
      if (!measure(id)) return Infinity;
    }
    total += ownCost(node);
    if (!(total <= MAX_USE_CLONES)) return Infinity;
  }
  return total;
}

/** @internal The rendering cost `useClones()` charges for `root`, for property tests. */
export function __svgRenderCostForTesting(root: DocumentFragment): number {
  return useClones(root);
}

/** Whether the references inside `root` render more than a drawing may. */
export function exceedsSvgReferenceLimits(root: ParentNode): boolean {
  return useClones(root) > MAX_USE_CLONES;
}

/** Refuses `root` (and each nested `<template>`'s contents) when its rendered references expand too far. */
function enforceSvgReferenceLimits(root: DocumentFragment): void {
  const fragments = [root];
  for (const element of elementsIncludingTemplateContents(root)) {
    if (element.localName === 'template' && 'content' in element) fragments.push((element as HTMLTemplateElement).content);
  }
  if (fragments.some(exceedsSvgReferenceLimits)) {
    throw new LyraResourceLimitError('The SVG expands too many <use> references.');
  }
}

/**
 * Applies the SVG element, depth and reference ceilings to markup that was sanitized and then
 * rearranged: extracting a fragment, unwrapping a `<defs>` or `<template>`, or rebasing and dropping
 * ids changes what renders, so an embedder that does so checks the result it inserts.
 * @internal
 */
export function assertPassiveSvgLimits(fragment: DocumentFragment): void {
  // An SVG element without an SVG parent starts a drawing, wherever an embedder moved it.
  const roots = elementsIncludingTemplateContents(fragment)
    .filter(element => isSvgElement(element) && !(element.parentElement && isSvgElement(element.parentElement)));
  if (roots.length === 0) return;
  enforceSvgStructureLimits(roots);
  enforceSvgReferenceLimits(fragment);
}

function replaceWithContents(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  element.remove();
}

/** Every element under `root`, then those of each nested `<template>`'s contents, collected
 *  iteratively (no recursion or argument spreading, so deep or very large markup cannot overflow
 *  the stack). */
export function elementsIncludingTemplateContents(root: ParentNode): Element[] {
  const elements = [...root.querySelectorAll('*')];
  for (let index = 0; index < elements.length; index++) {
    const element = elements[index]!;
    if (element.localName === 'template' && 'content' in element) {
      for (const child of (element as HTMLTemplateElement).content.querySelectorAll('*')) elements.push(child);
    }
  }
  return elements;
}

/**
 * Applies the network-silent, non-interactive half of embedded-markup sanitization after the
 * required DOMPurify pass. DOMPurify remains the parser/XSS boundary; this second pass narrows
 * resource, navigation, form, CSS, shadow-part styling and custom-element sinks according to the
 * viewer context.
 */
export function sanitizePassiveMarkupFragment(
  sanitizer: HtmlSanitizer,
  raw: string,
  ownerDocument: Document,
  profile: PassiveMarkupProfile = 'passive-document',
  options?: { captureLinks: boolean },
): DocumentFragment {
  const purified = String(sanitizer.sanitize(
    raw,
    profile === 'passive-svg'
      ? {
          USE_PROFILES: { svg: true, svgFilters: true },
          // DOMPurify excludes SVG <use> defensively. The post-pass below narrows both href forms
          // to an unescaped same-document fragment, which is the one passive form we can retain.
          ADD_TAGS: ['use'],
          ADD_ATTR: ['href', 'xlink:href'],
        }
      : undefined,
  ));
  const template = ownerDocument.createElement('template');
  template.innerHTML = purified;
  // Embedded <svg> in a document or transclusion renders the same way as a passive SVG document,
  // so the same structure and <use> ceilings apply to it.
  // Nested <template> contents count too, because lr-include can render one of them.
  const elements = elementsIncludingTemplateContents(template.content);
  const embedsSvg = profile !== 'passive-svg' && elements.some(element => element.localName === 'svg');
  if (profile === 'passive-svg') enforceSvgStructureLimits(template.content.children);
  else if (embedsSvg) {
    enforceSvgStructureLimits(elements
      .filter(element => element.localName === 'svg' && !element.parentElement?.closest('svg')));
  }

  for (const element of elements) {
    const localName = asciiLower(element.localName);
    if (REMOVED_ENTIRELY.has(localName)) {
      element.remove();
      continue;
    }
    // Transclusion may keep a same-fragment HTML anchor because it cannot leave the current
    // document or initiate a request; lr-include rebases and rejects unresolved targets before
    // insertion. Other previews never retain a live hyperlink.
    const htmlAnchor = localName === 'a' && element.namespaceURI === HTML_NAMESPACE;
    const retainedTransclusionAnchor = profile === 'transclusion' && htmlAnchor;
    // Retain destinations only for rendered links. Nested templates must stay passive when cloned.
    const capture = options?.captureLinks && localName === 'a' && element.getRootNode() === template.content
      && (htmlAnchor || isSvgElement(element));
    if (options?.captureLinks) element.removeAttribute('data-viewer-href');
    if (capture) {
      const raw = element.getAttribute('href') ?? element.getAttribute('xlink:href');
      if (raw) element.setAttribute('data-viewer-href', raw);
    }
    if (REMOVED_WITH_CONTENT.has(localName) && !retainedTransclusionAnchor && !capture) {
      replaceWithContents(element);
      continue;
    }
    // An upgrading custom element can run arbitrary connectedCallback work even when DOMPurify
    // removed event handlers. Embedded documents therefore keep its text/children but never the
    // upgradeable host itself.
    if (localName.includes('-')) {
      replaceWithContents(element);
      continue;
    }

    for (const attributeName of element.getAttributeNames()) {
      const name = asciiLower(attributeName);
      const value = element.getAttribute(attributeName) ?? '';
      if (
        name === 'style'
        || name === 'slot'
        || name === 'part'
        || name === 'exportparts'
        || name.startsWith('on')
        || INTERACTION_ATTRIBUTES.has(name)
      ) {
        element.removeAttribute(attributeName);
        continue;
      }

      if (NETWORK_ATTRIBUTES.has(name)) {
        // An SVG <a> is a link; only paint/reference elements keep a local fragment.
        const keepSvgFragment = isSvgElement(element)
          && localName !== 'a'
          && (name === 'href' || name === 'xlink:href')
          && LOCAL_FRAGMENT.test(trimUrl(value));
        const keepInlineSvgRaster = profile === 'passive-svg'
          && isSvgElement(element)
          && asciiLower(element.localName) === 'image'
          && (name === 'href' || name === 'xlink:href' || name === 'src')
          && INLINE_RASTER_DATA.test(trimUrl(value));
        const keepInlineDocumentRaster = profile === 'passive-document'
          && asciiLower(element.localName) === 'img'
          && name === 'src'
          && INLINE_RASTER_DATA.test(trimUrl(value));
        const keepTransclusionFragment = profile === 'transclusion'
          && htmlAnchor
          && name === 'href'
          && LOCAL_FRAGMENT.test(trimUrl(value));
        if (
          !keepSvgFragment &&
          !keepInlineSvgRaster &&
          !keepInlineDocumentRaster &&
          !keepTransclusionFragment
        ) {
          element.removeAttribute(attributeName);
        }
        continue;
      }

      if (SVG_URL_PRESENTATION_ATTRIBUTES.has(name) && (/url\s*\(|\\|\/\*/i.test(value) || CSS_IMAGE_FUNCTION.test(value)
        || (!(INHERITED_REFERENCES as readonly string[]).includes(name) && svgReferenceIds(name, value) === null))) {
        // Escaped/multiple/external CSS URL grammars, comments, and image functions such as
        // image-set() are deliberately outside the passive SVG profile. A single unescaped
        // local-fragment URL is the only retained form and can later be deterministically rebased
        // by lr-include.
        if (!isSvgElement(element) || !LOCAL_FRAGMENT_URL.test(value)) {
          element.removeAttribute(attributeName);
        }
      }
    }

    if (profile === 'passive-svg' && !isSvgElement(element)) {
      replaceWithContents(element);
    }
  }

  // Nested `<use>` fan-out multiplies rendering work exponentially in every engine.
  if (profile === 'passive-svg' || embedsSvg) enforceSvgReferenceLimits(template.content);
  return template.content;
}

/** Serializes passive markup for callers that retain a string-backed rendering path. */
export function sanitizePassiveMarkup(
  sanitizer: HtmlSanitizer,
  raw: string,
  ownerDocument: Document,
  profile: PassiveMarkupProfile = 'passive-document',
): string {
  const template = ownerDocument.createElement('template');
  template.content.append(sanitizePassiveMarkupFragment(sanitizer, raw, ownerDocument, profile));
  return template.innerHTML;
}
