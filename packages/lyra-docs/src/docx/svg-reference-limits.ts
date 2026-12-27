/**
 * Bounded iterative SVG reference-amplification analyzer for SAX-parsed embedded pictures.
 * Mirrors the passive SVG clone and depth ceilings so embedded `<use>`, paint-server,
 * marker, filter and stylesheet fragment references cannot cycle or expand exponentially.
 */

import { createSvgStyleMatcher, isCompleteValue, styleDeclarations, type SvgStyleRule, type SvgStyleSheet } from './svg-style-rules.js';
import {
  asciiLower, INHERITED_REFERENCES, NO_EFFECT, pathVertices, pointVertices, styleEffect, UNKNOWN_EFFECT,
  type InheritedReference, type StyleDeclaration, type StyleEffect,
} from './svg-style-values.js';

export const MAX_SVG_USE_CLONES = 100_000;
export const MAX_SVG_USE_DEPTH = 256;
const MAX_CHEAP_GRADIENT_ELEMENTS = 256;
/** How many references of one property are compared one by one. */
const MAX_CANDIDATES = 32;

/** The attributes besides `d`, `points` and `marker` that browsers read as CSS values and that can refer to something. */
const REFERENCE_ATTRIBUTES = new Set([
  'fill',
  'stroke',
  'marker-start',
  'marker-mid',
  'marker-end',
  'clip-path',
  'color-profile',
  'cursor',
  'filter',
  'mask',
]);
/** Elements that some browsers rename in the copies that a `<use>` draws, so that no rule certainly applies to them. */
const COPIED_ELEMENTS = new Set(['svg', 'symbol', 'use']);
const GRADIENT_ELEMENTS = new Set(['lineargradient', 'radialgradient']);
const PAINT_SERVER_ELEMENTS = new Set(['lineargradient', 'pattern', 'radialgradient']);
// A link inside a text paints its own letters.
const PAINTED_ELEMENTS = new Set(['a', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'rect', 'text', 'textpath', 'tref', 'tspan']);
const MARKED_ELEMENTS = new Set(['line', 'path', 'polygon', 'polyline']);

const ANY_PAINT_SERVER = '\u0000paint';
const ANY_MARKER = '\u0000marker';
const ANY_EFFECT = '\u0000effect';
const EFFECT_TARGETS = new Set(['clippath', 'filter', 'mask']);
/** A value that may refer to any paint server, marker, mask, clip or filter of the picture. */
const UNKNOWN_VALUE = 'var(--unknown)';

/** Stands for an address that browsers may read differently. Nothing can measure it, so the picture is refused. */
const UNCLEAR = '\u0000unclear';

function withoutTrailingBlanks(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) <= 0x20) end--;
  return value.slice(0, end);
}

/** Every id that a fragment names in some browser, or `UNCLEAR` when that is not certain. */
function fragmentTargets(id: string): readonly string[] {
  const joined = id.replace(/[\t\n\r]+/g, '');
  if (!/%[0-9a-f]{2}/i.test(joined)) return [...new Set([id, joined, withoutTrailingBlanks(id), withoutTrailingBlanks(joined)])];
  if (/[\x00-\x20\x7f-\x9f]/.test(id)) return [UNCLEAR];
  try {
    return [...new Set([id, id.replace(/(?:%[0-9a-f]{2})+/gi, run => decodeURIComponent(run))])];
  } catch {
    return [UNCLEAR];
  }
}

export interface SvgAttributeInput {
  readonly local: string;
  readonly uri: string;
  readonly value: string;
}

export interface SvgNodeRecord {
  /** The name as written. */
  readonly name: string;
  readonly localName: string;
  readonly isSvg: boolean;
  readonly id: string | null;
  /** The `id` and what some browser may take for one. */
  readonly ids: readonly string[];
  readonly classes: readonly string[];
  readonly hrefs: readonly string[];
  /** What the attributes and the inline style refer to. */
  readonly effect: StyleEffect;
  /** What only some browsers read, so that it can apply but ends nothing. */
  readonly maybe: StyleEffect;
  readonly vertices: number;
  /** Whether a filter part draws the paint of the filtered element. */
  readonly paintInput: boolean;
  readonly children: SvgNodeRecord[];
}

/** Build one lightweight element record during SAX traversal. */
export function recordSvgElement(
  localName: string,
  isSvg: boolean,
  attributes: Iterable<SvgAttributeInput>,
): SvgNodeRecord {
  const lowered = asciiLower(localName);
  let id: string | null = null;
  let classes: readonly string[] = [];
  let d = '';
  let points = '';
  let marker: string | undefined;
  let inline: readonly StyleDeclaration[] | null = [];
  let paintInput = false;
  const ids = new Set<string>();
  const hrefSet = new Set<string>();
  const declarations: StyleDeclaration[] = [];

  for (const { local, uri, value } of attributes) {
    const lower = asciiLower(local);
    if (lower === 'id' && value && (uri === '' || uri === 'http://www.w3.org/XML/1998/namespace')) ids.add(value);
    if (lower === 'href' && uri !== 'http://www.w3.org/2000/xmlns/') {
      const address = value.replace(/^[\x00-\x20]+/, '');
      if (address) hrefSet.add(address);
    }
    // Names in a picture are case-sensitive: `FILL` is no `fill`.
    if (uri !== '') continue;
    if (local === 'id') id = value || null;
    else if (local === 'class') classes = value.split(/[ \t\n\r\f]+/).filter(Boolean);
    else if (local === 'd') d = value;
    else if (local === 'points') points = value;
    else if (local === 'in' || local === 'in2') paintInput ||= /^\s*(?:fill|stroke)paint\s*$/i.test(value);
    else if (local === 'style') inline = styleDeclarations(value);
    else if (local === 'marker') marker = value;
    else if (REFERENCE_ATTRIBUTES.has(local)) declarations.push([local, value.includes('!') || !isCompleteValue(value) ? UNKNOWN_VALUE : value]);
  }

  const effect = inline ? styleEffect([...declarations, ...inline]) : UNKNOWN_EFFECT;
  // Few browsers read this attribute, so its value can apply but ends nothing.
  const maybe = marker === undefined ? NO_EFFECT : styleEffect([['marker', isCompleteValue(marker) ? marker : UNKNOWN_VALUE]]);
  const vertices = !isSvg ? 0 : lowered === 'path' ? pathVertices(d) : lowered === 'line' ? 2 : MARKED_ELEMENTS.has(lowered) ? pointVertices(points) : 0;

  return { name: localName, localName: lowered, isSvg, id, ids: [...ids], classes, hrefs: [...hrefSet], effect, maybe, vertices, paintInput, children: [] };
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

/** What one element refers to, from its attributes, its inline style and the style sheets. */
interface ElementStyle {
  readonly context: InheritedContext | undefined;
  /** How often a mask, clip, filter or another property refers to an id. */
  readonly urls: ReadonlyMap<string, number>;
  readonly vertices: number;
}

type ReadTargets = typeof fragmentTargets;

function elementStyle(node: SvgNodeRecord, rules: ReadonlyMap<SvgStyleRule, boolean> | undefined, parent: InheritedContext | undefined, targetsOf: ReadTargets): ElementStyle {
  let { vertices } = node, context = parent;
  if (node.effect === NO_EFFECT && node.maybe === NO_EFFECT && !rules?.size) return { context, urls: new Map(), vertices };
  const effects = [node.effect, node.maybe, ...[...rules?.keys() ?? []].map(rule => rule.effect)];
  const unknown = effects.some(effect => effect.unknown);
  if (node.isSvg && node.localName === 'path') for (const effect of effects) vertices = Math.max(vertices, effect.vertices);
  const urls = new Map<string, number>(unknown ? [[ANY_EFFECT, Infinity]] : []);
  for (const effect of effects) for (const url of effect.urls) for (const id of targetsOf(url)) urls.set(id, (urls.get(id) ?? 0) + 1);
  for (const property of INHERITED_REFERENCES) {
    const meanings = new Set(effects.flatMap(effect => effect.values.get(property) ?? []));
    if (unknown) meanings.add('unknown');
    if (!meanings.size) continue;
    const inherited = context?.get(property) ?? [];
    let certain = node.effect.values.has(property);
    if (!COPIED_ELEMENTS.has(node.localName)) for (const [rule, applies] of rules ?? []) certain ||= applies && rule.effect.values.has(property);
    for (const meaning of meanings) certain &&= meaning === 'end' || typeof meaning === 'object';
    const ids = new Set<string>(certain ? [] : inherited), worst = property === 'fill' || property === 'stroke' ? ANY_PAINT_SERVER : ANY_MARKER;
    for (const meaning of meanings) {
      if (meaning === 'inherit' || meaning === 'unknown') for (const id of inherited) ids.add(id);
      if (meaning === 'unknown') ids.add(worst);
      if (typeof meaning === 'object') for (const id of targetsOf(meaning.id)) ids.add(id);
    }
    // Every descendant gets the list, and only one of them applies.
    if (ids.size > MAX_CANDIDATES) { ids.clear(); ids.add(worst); }
    const next = new Map(context ?? []);
    next.set(property, [...ids]);
    context = next;
  }
  return { context, urls, vertices };
}

function collectReferences(node: SvgNodeRecord, { context, urls, vertices }: ElementStyle, targetsOf: ReadTargets): SvgReference[] {
  const references: SvgReference[] = [];
  const use = node.localName === 'use';
  for (const href of node.hrefs) {
    if (href.startsWith('#')) {
      for (const id of targetsOf(href.slice(1))) references.push({ id, clone: use, times: 1 });
    }
  }
  for (const [id, times] of urls) references.push({ id, clone: false, times });
  const painted = PAINTED_ELEMENTS.has(node.localName);
  for (const [property, ids] of context ?? []) {
    const times = property === 'fill' || property === 'stroke' ? (painted ? 1 : 0)
      : vertices === 0 ? 0 : property === 'marker-mid' ? vertices : 1;
    if (times > 0) for (const id of ids) references.push({ id, clone: false, times });
  }
  return references;
}

/**
 * Computes total rendered clones/repaints across local SVG fragment references in O(N + references).
 * A reference counts wherever it stands: in an attribute, a `style` or a style sheet, for each element that its
 * selector can match. CSS that is not understood completely counts as the most expensive reference. Returns `Infinity` when a reference cycle exists, reference depth reaches `MAX_SVG_USE_DEPTH`,
 * or rendered amplification exceeds `MAX_SVG_USE_CLONES`.
 */
export function evaluateSvgReferenceCost(
  root: SvgNodeRecord,
  styleSheets: readonly SvgStyleSheet[] = [],
): number {
  const byId = new Map<string, SvgNodeRecord[]>([[ANY_PAINT_SERVER, []], [ANY_MARKER, []], [ANY_EFFECT, []]]);
  const matcher = createSvgStyleMatcher(styleSheets);
  // A rule can give one long address to every element.
  const known = new Map<string, readonly string[]>();
  const targetsOf: ReadTargets = id => {
    let targets = known.get(id);
    if (!targets) known.set(id, targets = fragmentTargets(id));
    return targets;
  };
  const parents = new Map<SvgNodeRecord, SvgNodeRecord>();
  const styledVertices = new Map<SvgNodeRecord, number>();
  const references = new Map<SvgNodeRecord, readonly SvgReference[]>();
  const passed = new Map<SvgNodeRecord, readonly PassedReference[]>();
  const renderedNodes: SvgNodeRecord[] = [];

  let paintInput = false;
  const walkStack: Array<{ node: SvgNodeRecord; inDefs: boolean; context: InheritedContext | undefined }> = [
    { node: root, inDefs: false, context: undefined },
  ];
  while (walkStack.length > 0) {
    const { node, inDefs, context: parentContext } = walkStack.pop()!;
    for (const id of node.isSvg ? node.ids : []) {
      const candidates = byId.get(id);
      if (candidates) candidates.push(node);
      else byId.set(id, [node]);
    }
    if (node.isSvg && PAINT_SERVER_ELEMENTS.has(node.localName)) byId.get(ANY_PAINT_SERVER)!.push(node);
    if (node.isSvg && node.localName === 'marker') byId.get(ANY_MARKER)!.push(node);
    if (node.isSvg && EFFECT_TARGETS.has(node.localName)) byId.get(ANY_EFFECT)!.push(node);
    if (node.paintInput) paintInput = true;
    const rules = matcher?.(node, parents);
    if (rules === null) return Infinity;
    const style = elementStyle(node, rules, parentContext, targetsOf);
    if (style.vertices !== node.vertices) styledVertices.set(node, style.vertices);
    const context = node.isSvg ? style.context : parentContext;
    if (node.isSvg) {
      const outgoing = collectReferences(node, style, targetsOf);
      const forwarded = node.localName === 'use'
        ? [...(context ?? [])].flatMap(([property, ids]) => ids.map(target => ({ id: target, property })))
        : [];
      if (outgoing.length > 0) references.set(node, outgoing);
      if (forwarded.length > 0) passed.set(node, forwarded);
      if (!inDefs && (outgoing.length > 0 || forwarded.length > 0)) renderedNodes.push(node);
    }
    const childInDefs = inDefs || (node.isSvg && (node.localName === 'defs' || node.localName === 'symbol'));
    for (let i = node.children.length - 1; i >= 0; i--) {
      parents.set(node.children[i]!, node);
      walkStack.push({ node: node.children[i]!, inDefs: childInDefs, context });
    }
  }

  // Which element a filter is used on, and so which paint it draws, is not followed.
  if (paintInput && byId.get(ANY_PAINT_SERVER)!.length > 0) return Infinity;
  if (renderedNodes.length === 0) return 0;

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
  // An unclear address ends the measurement as a cycle does.
  const visitingIds = new Set<string>([UNCLEAR]);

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
      if (!summary?.size) continue;
      total += (clone ? summary.size : summary.paint) * times;
      if (clone) { painted += summary.painted; marked += summary.marked; vertices += summary.vertices; }
    }
    for (const { id, property } of passed.get(node) ?? []) {
      const summary = summaries.get(id);
      if (!summary?.size) continue;
      const times = property === 'fill' || property === 'stroke' ? painted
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
      let vertices = marked ? styledVertices.get(node) ?? node.vertices : 0;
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
  return total;
}

export function withinSvgReferenceLimits(root: SvgNodeRecord, styleSheets: readonly SvgStyleSheet[] = []): boolean {
  return evaluateSvgReferenceCost(root, styleSheets) <= MAX_SVG_USE_CLONES;
}
