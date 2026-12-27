/**
 * Bounded iterative SVG reference-amplification analyzer for SAX-parsed embedded pictures.
 * Mirrors the passive SVG clone and depth ceilings so embedded `<use>`, paint-server,
 * marker, filter and stylesheet fragment references cannot cycle or expand exponentially.
 */

export const MAX_SVG_USE_CLONES = 100_000;
export const MAX_SVG_USE_DEPTH = 256;
const MAX_CHEAP_GRADIENT_ELEMENTS = 256;

const LOCAL_FRAGMENT = /^#[^\x00-\x20]+$/;
const LOCAL_FRAGMENT_URL = /^[ \t\n\r\f]*url[ \t\n\r\f]*\([ \t\n\r\f]*(?:\x27#([^\x27]+)\x27|\x22#([^\x22]+)\x22|#([^ \t\n\r\f)\x27\x22]+))[ \t\n\r\f]*\)[ \t\n\r\f]*$/i;
const ANY_LOCAL_FRAGMENT_URL = /url[ \t\n\r\f]*\([ \t\n\r\f]*(?:\x27#([^\x27]+)|\x22#([^\x22]+)|#([^ \t\n\r\f()\x27\x22]+))/gi;

const NON_INHERITED_FRAGMENT_ATTRIBUTES = new Set([
  'clip-path',
  'color-profile',
  'cursor',
  'filter',
  'mask',
]);
const INHERITED_REFERENCES = ['fill', 'stroke', 'marker', 'marker-start', 'marker-mid', 'marker-end'] as const;
type InheritedReference = typeof INHERITED_REFERENCES[number];
const INHERITED_REFERENCE_SET: ReadonlySet<string> = new Set(INHERITED_REFERENCES);

const GRADIENT_ELEMENTS = new Set(['lineargradient', 'radialgradient']);
const PAINT_SERVER_ELEMENTS = new Set(['lineargradient', 'pattern', 'radialgradient']);
const PAINTED_ELEMENTS = new Set(['circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'rect', 'text', 'textpath', 'tspan']);
/** Elements that paint nothing themselves, but whose own clip, mask or filter is painted for each of them. */
const EFFECT_CONTAINERS = new Set(['a', 'g', 'image', 'svg', 'switch']);
const MARKED_ELEMENTS = new Set(['line', 'path', 'polygon', 'polyline']);

const ANY_PAINT_SERVER = '\u0000paint';
const ANY_MARKER = '\u0000marker';

const NAMED_COLORS = new Set((
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue '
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
  + 'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
).split(' '));

const NUMBER_TOKEN = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const PATH_VERTEX_TOKEN = /[Zz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function asciiLower(value: string): string {
  return value.replace(/[A-Z]+/g, letters => letters.toLowerCase());
}

function trimCss(value: string): string {
  return value.replace(/^[ \t\n\r\f]+/, '').replace(/[ \t\n\r\f]+$/, '');
}

function trimUrl(value: string): string {
  return value.replace(/^[\x00-\x20]+/, '').replace(/[\x00-\x20]+$/, '');
}

function localUrl(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const match = LOCAL_FRAGMENT_URL.exec(value);
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined;
}

const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

/** The ids a fragment can name: browsers drop tabs and line breaks from a URL and also look up its percent-decoded form. */
function fragmentTargets(id: string): readonly string[] {
  const plain = id.replace(/[\t\n\r]+/g, '');
  const decoded = plain.replace(/(?:%[0-9a-f]{2})+/gi, run => utf8.decode(Uint8Array.from(run.slice(1).split('%'), byte => parseInt(byte, 16))));
  return id === decoded ? [id] : [...new Set([id, plain, decoded])];
}

function countTokens(pattern: RegExp, value: string): number {
  let count = 0;
  pattern.lastIndex = 0;
  while (pattern.exec(value)) count++;
  return count;
}

function markerVertices(localName: string, d: string | undefined, points: string | undefined): number {
  switch (localName) {
    case 'path': return Math.max(2, countTokens(PATH_VERTEX_TOKEN, d ?? ''));
    case 'polyline':
    case 'polygon': return Math.max(2, Math.ceil(countTokens(NUMBER_TOKEN, points ?? '') / 2) + 1);
    case 'line': return 2;
    default: return 0;
  }
}

function presentationValue(property: InheritedReference, raw: string): { readonly id: string } | 'end' | 'keep' | 'unknown' {
  const id = localUrl(raw);
  if (id) return { id };
  const value = asciiLower(trimCss(raw));
  if (value === 'none' || value === 'initial') return 'end';
  if (/(?:var|env|attr|if|url|inherit|--[^\s()]*)\(|context-(?:fill|stroke)/.test(value)) return 'unknown';
  if (property !== 'fill' && property !== 'stroke') return 'keep';
  if (value === 'transparent' || value === 'currentcolor' || NAMED_COLORS.has(value) || /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(value)) return 'end';
  return 'keep';
}

export interface SvgAttributeInput {
  readonly local: string;
  readonly uri: string;
  readonly value: string;
}

export interface SvgNodeRecord {
  readonly localName: string;
  readonly isSvg: boolean;
  readonly id: string | null;
  readonly hrefs: readonly string[];
  readonly nonInheritedUrls: readonly string[];
  readonly inherited: ReadonlyMap<InheritedReference, string>;
  readonly vertices: number;
  readonly children: SvgNodeRecord[];
}

/**
 * The ids of every `url(#id)` written anywhere in `css`. Comments and strings are searched too: deciding
 * which text a browser ignores is what a hidden reference would exploit, and a surplus id only adds cost.
 */
export function extractSvgStyleFragmentIds(css: string): string[] {
  const plain = withoutComments(css);
  return plain === css ? fragmentUrlIds(css) : [...fragmentUrlIds(css), ...fragmentUrlIds(plain)];
}

/** `css` without its closed comments, which may stand between `url(` and the id. */
function withoutComments(css: string): string {
  const parts = css.split('*/');
  return parts.map((part, index) => {
    if (index === parts.length - 1) return part;
    const start = part.indexOf('/*');
    return start === -1 ? `${part}*/` : part.slice(0, start);
  }).join('');
}

function fragmentUrlIds(css: string): string[] {
  const ids: string[] = [];
  ANY_LOCAL_FRAGMENT_URL.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ANY_LOCAL_FRAGMENT_URL.exec(css)) !== null) {
    const id = match[1] ?? match[2] ?? match[3];
    if (id) ids.push(id);
    // An unfinished reference must not swallow the next one.
    ANY_LOCAL_FRAGMENT_URL.lastIndex = match.index + 3;
  }
  return ids;
}

const QUOTED_ARGUMENT = /[ \t\n\r\f]*[\x22\x27]/y;
const CLOSING_BRACKET: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

function quotedAt(css: string, index: number): boolean {
  QUOTED_ARGUMENT.lastIndex = index;
  return QUOTED_ARGUMENT.test(css);
}

/**
 * Splits a `style` attribute into declarations as a browser does: strings, comments and `url()` hide the
 * semicolons inside them. Returns `null` for text whose parts browsers may delimit differently: braces,
 * unmatched brackets, a semicolon in brackets, or a string broken by a line end.
 */
function styleDeclarations(style: string): readonly string[] | null {
  const declarations: string[] = [];
  const open: string[] = [];
  let current = '';
  let index = 0;
  while (index < style.length) {
    const char = style[index]!;
    if (char === '/' && style[index + 1] === '*') {
      const end = style.indexOf('*/', index + 2);
      current += ' ';
      index = end === -1 ? style.length : end + 2;
    } else if (char === '"' || char === '\'') {
      const end = style.indexOf(char, index + 1);
      const text = style.slice(index, end === -1 ? style.length : end + 1);
      if (/[\n\r\f]/.test(text)) return null;
      current += text;
      index += text.length;
    } else if (char === '(' && /(?:^|[^\w\u0080-\uffff-])url$/i.test(current.slice(-4)) && !quotedAt(style, index + 1)) {
      const end = style.indexOf(')', index);
      if (end === -1) return null;
      current += style.slice(index, end + 1);
      index = end + 1;
    } else {
      if (char === '{' || char === '}' || (char === ';' && open.length > 0)) return null;
      if (char === '(' || char === '[') open.push(CLOSING_BRACKET[char]!);
      else if ((char === ')' || char === ']') && open.pop() !== char) return null;
      if (char === ';') {
        declarations.push(current);
        current = '';
      } else current += char;
      index += 1;
    }
  }
  if (open.length > 0) return null;
  declarations.push(current);
  return declarations;
}

/** A value that `presentationValue()` prices as any paint server or marker of the picture. */
const UNKNOWN_REFERENCE = 'var(--unknown)';

/**
 * Applies the inline declarations of the inherited properties, where a value that a browser may ignore
 * replaces nothing, and returns the ids that the other properties refer to.
 */
function applyInlineStyle(style: string, inherited: Map<InheritedReference, string>): string[] {
  const declarations = styleDeclarations(style);
  if (!declarations) {
    for (const property of ['fill', 'stroke', 'marker'] as const) inherited.set(property, UNKNOWN_REFERENCE);
    return extractSvgStyleFragmentIds(style);
  }
  const ids: string[] = [];
  const important = new Set<string>();
  for (const declaration of declarations) {
    const colon = declaration.indexOf(':');
    if (colon <= 0) continue;
    const property = asciiLower(trimCss(declaration.slice(0, colon)));
    if (!INHERITED_REFERENCE_SET.has(property)) {
      ids.push(...extractSvgStyleFragmentIds(declaration));
      continue;
    }
    const raw = trimCss(declaration.slice(colon + 1));
    const value = trimCss(raw.replace(/![ \t\n\r\f]*important$/i, ''));
    const wins = value !== raw;
    if (!value || (!wins && important.has(property))) continue;
    if (presentationValue(property as InheritedReference, value) === 'keep') continue;
    if (wins) important.add(property);
    inherited.set(property as InheritedReference, value);
  }
  return ids;
}

/** Build one lightweight element record during SAX traversal. */
export function recordSvgElement(
  localName: string,
  isSvg: boolean,
  attributes: Iterable<SvgAttributeInput>,
): SvgNodeRecord {
  const lowered = asciiLower(localName);
  let id: string | null = null;
  let d: string | undefined;
  let points: string | undefined;
  let styleAttr: string | undefined;
  const hrefSet = new Set<string>();
  const nonInheritedUrls: string[] = [];
  const inherited = new Map<InheritedReference, string>();

  for (const attr of attributes) {
    const name = asciiLower(attr.local);
    if (name === 'id' && (attr.uri === '' || attr.uri === 'http://www.w3.org/XML/1998/namespace')) {
      if (attr.value && id === null) id = attr.value;
      continue;
    }
    if (name === 'href' && attr.uri !== 'http://www.w3.org/2000/xmlns/') {
      const trimmed = trimUrl(attr.value);
      if (trimmed) hrefSet.add(trimmed);
      continue;
    }
    if (attr.uri !== '') continue;
    if (name === 'd') { d = attr.value; continue; }
    if (name === 'points') { points = attr.value; continue; }
    if (name === 'style') { styleAttr = attr.value; continue; }
    if (NON_INHERITED_FRAGMENT_ATTRIBUTES.has(name)) {
      for (const target of extractSvgStyleFragmentIds(attr.value)) nonInheritedUrls.push(target);
      continue;
    }
    if (INHERITED_REFERENCE_SET.has(name)) inherited.set(name as InheritedReference, attr.value);
  }

  // Inline style declarations override presentation attributes and may also carry local url(#id) references.
  if (styleAttr) nonInheritedUrls.push(...applyInlineStyle(styleAttr, inherited));

  return {
    localName: lowered,
    isSvg,
    id,
    hrefs: [...hrefSet],
    nonInheritedUrls,
    inherited,
    vertices: isSvg && MARKED_ELEMENTS.has(lowered) ? markerVertices(lowered, d, points) : 0,
    children: [],
  };
}

type InheritedContext = ReadonlyMap<InheritedReference, readonly string[]>;

interface SvgReference {
  readonly id: string;
  readonly clone: boolean;
  readonly times: number;
}

interface PassedReference {
  readonly id: string;
  readonly property: InheritedReference;
}

function nextInheritedContext(node: SvgNodeRecord, parent: InheritedContext | undefined): InheritedContext | undefined {
  let context = parent;
  for (const property of INHERITED_REFERENCES) {
    const raw = node.inherited.get(property);
    if (raw === undefined) continue;
    const meaning = presentationValue(property, raw);
    if (meaning === 'keep') continue;
    const inherited = context?.get(property) ?? [];
    const worst = property === 'fill' || property === 'stroke' ? ANY_PAINT_SERVER : ANY_MARKER;
    const ids = meaning === 'end' ? []
      : meaning === 'unknown' ? (inherited.includes(worst) ? inherited : [...inherited, worst])
      : fragmentTargets(meaning.id);
    const next = new Map(context ?? []);
    next.set(property, ids);
    context = next;
  }
  return context;
}

function collectReferences(node: SvgNodeRecord, context: InheritedContext | undefined): SvgReference[] {
  const references: SvgReference[] = [];
  const use = node.localName === 'use';
  for (const href of node.hrefs) {
    if (href.length > 1 && (use ? href.startsWith('#') : LOCAL_FRAGMENT.test(href.replace(/[\t\n\r]+/g, '')))) {
      for (const id of fragmentTargets(href.slice(1))) references.push({ id, clone: use, times: 1 });
    }
  }
  for (const id of node.nonInheritedUrls.flatMap(fragmentTargets)) references.push({ id, clone: false, times: 1 });
  const painted = PAINTED_ELEMENTS.has(node.localName);
  const vertices = node.vertices;
  for (const [property, ids] of context ?? []) {
    const times = property === 'fill' || property === 'stroke' ? (painted ? 1 : 0)
      : vertices === 0 ? 0 : property === 'marker' ? vertices + 2 : property === 'marker-mid' ? vertices : 1;
    if (times > 0) for (const id of ids) references.push({ id, clone: false, times });
  }
  return references;
}

/**
 * Computes total rendered clones/repaints across local SVG fragment references in O(N + references).
 * Returns `Infinity` when a reference cycle exists, reference depth reaches `MAX_SVG_USE_DEPTH`,
 * or rendered amplification exceeds `MAX_SVG_USE_CLONES`.
 */
export function evaluateSvgReferenceCost(
  root: SvgNodeRecord,
  styleFragmentIds: readonly string[] = [],
): number {
  const byId = new Map<string, SvgNodeRecord[]>([[ANY_PAINT_SERVER, []], [ANY_MARKER, []]]);
  const references = new Map<SvgNodeRecord, readonly SvgReference[]>();
  const passed = new Map<SvgNodeRecord, readonly PassedReference[]>();
  const renderedNodes: SvgNodeRecord[] = [];
  let styledElementCount = 0;

  const walkStack: Array<{ node: SvgNodeRecord; inDefs: boolean; context: InheritedContext | undefined }> = [
    { node: root, inDefs: false, context: undefined },
  ];
  while (walkStack.length > 0) {
    const { node, inDefs, context: parentContext } = walkStack.pop()!;
    if (node.id && node.isSvg) {
      const candidates = byId.get(node.id);
      if (candidates) candidates.push(node);
      else byId.set(node.id, [node]);
    }
    if (node.isSvg && PAINT_SERVER_ELEMENTS.has(node.localName)) byId.get(ANY_PAINT_SERVER)!.push(node);
    if (node.isSvg && node.localName === 'marker') byId.get(ANY_MARKER)!.push(node);
    const context = node.isSvg ? nextInheritedContext(node, parentContext) : parentContext;
    if (node.isSvg) {
      const outgoing = collectReferences(node, context);
      const forwarded = node.localName === 'use'
        ? [...(context ?? [])].flatMap(([property, ids]) => ids.map(target => ({ id: target, property })))
        : [];
      if (outgoing.length > 0) references.set(node, outgoing);
      if (forwarded.length > 0) passed.set(node, forwarded);
      if (!inDefs) {
        if (PAINTED_ELEMENTS.has(node.localName) || EFFECT_CONTAINERS.has(node.localName) || node.localName === 'use') styledElementCount++;
        if (outgoing.length > 0 || forwarded.length > 0) renderedNodes.push(node);
      }
    }
    const childInDefs = inDefs || (node.isSvg && (node.localName === 'defs' || node.localName === 'symbol'));
    for (let i = node.children.length - 1; i >= 0; i--) {
      walkStack.push({ node: node.children[i]!, inDefs: childInDefs, context });
    }
  }

  const uniqueStyleIds = styleFragmentIds.length > 0 ? [...new Set(styleFragmentIds.flatMap(fragmentTargets))] : [];
  if (renderedNodes.length === 0 && uniqueStyleIds.length === 0) return 0;

  interface Metrics {
    readonly size: number;
    readonly height: number;
    readonly clones: boolean;
    readonly painted: number;
    readonly marked: number;
    readonly vertices: number;
  }
  interface Summary extends Metrics {
    readonly paint: number;
  }

  const metrics = new Map<SvgNodeRecord, Metrics>();
  const summaries = new Map<string, Summary>();
  const visitingNodes = new Set<SvgNodeRecord>();
  const visitingIds = new Set<string>();

  const paintCost = (target: SvgNodeRecord, own: Metrics): number =>
    own.clones || own.size > MAX_CHEAP_GRADIENT_ELEMENTS || !GRADIENT_ELEMENTS.has(target.localName) ? own.size : 1;

  const targetIds = (node: SvgNodeRecord): string[] => [
    ...(references.get(node) ?? []).map(reference => reference.id),
    ...(passed.get(node) ?? []).map(reference => reference.id),
  ];

  const ownCost = (node: SvgNodeRecord): number => {
    let total = 0;
    let painted = 0;
    let marked = 0;
    let vertices = 0;
    for (const { id, clone, times } of references.get(node) ?? []) {
      const summary = summaries.get(id);
      if (!summary) continue;
      total += (clone ? summary.size : summary.paint) * times;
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

  type Frame =
    | { readonly node: SvgNodeRecord; readonly id?: undefined; entered: boolean }
    | { readonly id: string; readonly node?: undefined; entered: boolean };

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
        for (const id of targetIds(node)) {
          if (summaries.has(id)) continue;
          if (visitingIds.has(id)) return false;
          frames.push({ id, entered: false });
        }
        for (let i = node.children.length - 1; i >= 0; i--) {
          const child = node.children[i]!;
          if (metrics.has(child)) continue;
          if (visitingNodes.has(child)) return false;
          frames.push({ node: child, entered: false });
        }
        continue;
      }
      visitingNodes.delete(node);
      let size = 1 + ownCost(node);
      let height = 0;
      let clones = false;
      let painted = node.isSvg && PAINTED_ELEMENTS.has(node.localName) ? 1 : 0;
      let marked = node.isSvg && MARKED_ELEMENTS.has(node.localName) ? 1 : 0;
      let vertices = marked ? node.vertices : 0;
      for (const child of node.children) {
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
        if (clone) { painted += summary.painted; marked += summary.marked; vertices += summary.vertices; }
      }
      for (const { id } of passed.get(node) ?? []) {
        const summary = summaries.get(id)!;
        if (summary.height + 1 > height) height = summary.height + 1;
        clones ||= summary.clones;
      }
      if (!(size <= MAX_SVG_USE_CLONES) || height >= MAX_SVG_USE_DEPTH) return false;
      metrics.set(node, { size, height, clones, painted, marked, vertices });
    }
    return true;
  };

  let total = 0;
  for (const node of renderedNodes) {
    for (const id of targetIds(node)) {
      if (!measure(id)) return Infinity;
    }
    total += ownCost(node);
    if (!(total <= MAX_SVG_USE_CLONES)) return Infinity;
  }
  for (const id of uniqueStyleIds) {
    if (!measure(id)) return Infinity;
    const summary = summaries.get(id);
    if (!summary) continue;
    total += summary.paint * Math.max(1, styledElementCount);
    if (!(total <= MAX_SVG_USE_CLONES)) return Infinity;
  }
  return total;
}

export function withinSvgReferenceLimits(root: SvgNodeRecord, styleFragmentIds: readonly string[] = []): boolean {
  return evaluateSvgReferenceCost(root, styleFragmentIds) <= MAX_SVG_USE_CLONES;
}
