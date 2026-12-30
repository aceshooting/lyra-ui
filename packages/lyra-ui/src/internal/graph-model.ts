import type { ComplexAttributeConverter } from 'lit';
import type { LyraGraphSource } from '../data-sources.js';
import { canonicalIdentityList, firstByIdentity, isNonBlankIdentity } from './collection-identity.js';
import { CSS_NUMBER_SOURCE } from './css-number.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from './data-descriptors.js';
import type { LyraNodeTypeStyle } from './node-type-style.js';
import { sanitizeCssColor } from './safe-css.js';

export function sanitizeNodeColor(color: string | undefined): string | undefined {
  return sanitizeCssColor(color);
}

/** Assigns a typed node with no explicit color a slot from the ordered categorical fallback
 *  palette, cycling every 8 entries (`--lr-graph-cat-1`…`--lr-graph-cat-8`). */
export function categoricalPaletteColor(index: number): string {
  return `var(--lr-graph-cat-${(index % 8) + 1})`;
}

/** World px radius of the "+" expand badge, shared across SVG and canvas renderers. */
export const EXPAND_BADGE_R = 5;
/** Places the expand badge at the node's edge, diagonally upper-right. */
export const EXPAND_BADGE_OFFSET = Math.SQRT1_2;

/** Half the side of a square area-matched to a circle of radius `r` (side^2 = pi * r^2). */
export function shapeHalfSide(r: number): number {
  return (r * Math.sqrt(Math.PI)) / 2;
}

/** An own string data property of a graph record (`label`, `description`, ...), else undefined.
 *  Accessors are never invoked and a non-string value is never coerced, so hostile or malformed
 *  text fails closed to the caller's fallback in every view. */
export function ownGraphText(value: unknown, property: PropertyKey): string | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const descriptor = getOwnDataDescriptor(value, property);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof descriptor.value !== 'string' ? undefined : descriptor.value;
}

/** A CSS `<number>` followed by one of the length units a graph viewport resolves live. */
const GRAPH_LENGTH_WITH_UNIT = new RegExp(`^${CSS_NUMBER_SOURCE}(?:px|rem|em|vw|vh)$`, 'i');

/** `width`/`height` attributes of the graph components: a value carrying a `px`, `rem`, `em`,
 *  `vw` or `vh` unit stays the authored CSS length, resolved to pixels when it is used; any other
 *  value parses with `Number()`, exactly as the pixel-only attributes always have (a plain number
 *  is pixels). A removed attribute gives `declaredDefault`. A blank value is `NaN`, so it keeps the
 *  default size instead of parsing as zero. */
export const graphLengthConverter = (declaredDefault: number): ComplexAttributeConverter<number | string> => ({
  fromAttribute: (value) => {
    if (value === null) return declaredDefault;
    const trimmed = value.trim();
    if (trimmed === '') return Number.NaN;
    return GRAPH_LENGTH_WITH_UNIT.test(trimmed) ? trimmed : Number(value);
  },
});

/** `LyraGraphEdge.dash` as a dense array of finite, non-negative lengths, or `undefined` when the
 *  value is not such an array (a string, a sparse array, `NaN` or a negative entry). `maxLength`
 *  bounds renderers that keep a per-edge copy. */
export function admittedLinkDash(dash: unknown, maxLength = Number.POSITIVE_INFINITY): readonly number[] | undefined {
  if (!Array.isArray(dash) || dash.length === 0 || dash.length > maxLength) return undefined;
  for (let i = 0; i < dash.length; i++) {
    const value: unknown = dash[i];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  }
  return dash as readonly number[];
}

/** A world-space point for the optional spatial view. Coordinates are bounded to ±1,000,000. */
export interface LyraGraphPosition {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Orbit camera: radians for yaw/pitch, graph units for distance and target. */
export interface LyraGraphCamera {
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
  readonly target: LyraGraphPosition;
}

/** The default 2D diagram, an orbitable perspective view, or a visible paginated data list. */
export type LyraGraphView = '2d' | '3d' | 'list';

export interface LyraGraphNode {
  readonly id: string;
  /** Authoritative 2D coordinates used directly when `layout="preset"`. Missing or non-finite
   * coordinates fall back to `position.x`/`position.y`, then deterministic ring placement. */
  readonly x?: number;
  readonly y?: number;
  /** Authoritative x/y/z placement in view="3d"; ignored by force/layered 2D layouts and used as a
   * coordinate fallback in `layout="preset"`. Missing, inherited, accessor-backed or non-finite
   * coordinates use deterministic spatial placement keyed by id. */
  readonly position?: LyraGraphPosition;
  readonly label?: string;
  /** Spoken label when it needs more context than the visible label. */
  readonly accessibleLabel?: string;
  /** Preferred bounded tooltip/summary text in both renderers. */
  readonly description?: string;
  /** Clamped to [6, 24] (a non-finite/missing value uses the midpoint, 15) — never rendered smaller/larger. */
  readonly radius?: number;
  /** A CSS color. Invalid values and `url()` paint servers use the type/default fallback. */
  readonly color?: string;
  /** Key into `nodeTypes` (by `LyraNodeTypeStyle.id`) and `hiddenTypes`. Unknown/absent = untyped
   *  (renders as a default circle with the token fill, but still participates in `hiddenTypes`
   *  filtering by its raw string value even with no matching `nodeTypes` entry). */
  readonly type?: string;
  /** Renders a '+' adornment (`part='expand-indicator'`) and marks the node expandable in spoken
   *  text via `graphExpandableItem`. Controlled -- the component never clears this on its own; a
   *  consumer flips it (or leaves it) after appending neighbors in response to a `lr-node-expand`.
   *  Does not gate the `lr-node-expand` event itself, which fires for any node's double-activate. */
  readonly expandable?: boolean;
  /** Community membership shorthand, unioned with any `LyraGraphCommunity.memberIds` that also lists
   *  this node's id. */
  readonly communityId?: string;
}

/** One entry in `communities` — declares a hull's id, optional label/fill color (sanitized like
 *  `LyraGraphNode.color`), and explicit membership. A node also joins this hull when its own
 *  `LyraGraphNode.communityId` matches this entry's `id`, so `memberIds` and `communityId` are two
 *  ways to express the same membership relationship. */
export interface LyraGraphCommunity {
  readonly id: string;
  readonly label?: string;
  readonly memberIds: readonly string[];
  /** A CSS color. Invalid values and `url()` paint servers use the hull token. */
  readonly color?: string;
}

/** A connection between two node ids. An edge whose `target` id has no matching node renders as
 *  a short dashed stub off `source`'s own position instead of being silently dropped -- e.g. for a
 *  wiki-style `[[link]]` reference to a not-yet-created page. An edge whose `source` id has no
 *  matching node is still dropped entirely (there is no position to draw a stub from). */
export interface LyraGraphEdge {
  /** Optional stable id returned by `lr-edge-activate`. */
  readonly id?: string;
  readonly source: string;
  readonly target: string;
  /** Stroke/picking width. Negative values clamp to 0; non-finite or unset values use 1.5. */
  readonly width?: number;
  /** Signed 3D midpoint deflection relative to endpoint distance, clamped to [-1, 1].
   * Unset or non-finite local values are straight. Ignored in 2D and for loops/dangling stubs.
   * Positive orientation uses a deterministic world-space normal; reversing endpoints reverses it. */
  readonly curvature?: number;
  /** Optional spoken-name and SVG-tooltip fallback used before the generated source/target text;
   * drawn as a visible edge label only with `withEdgeLabels`. */
  readonly label?: string;
  /** Spoken label for the keyboard-operable link. */
  readonly accessibleLabel?: string;
  /** Preferred bounded tooltip/summary text in both renderers. */
  readonly description?: string;
  /** Draw an arrowhead at the target end. */
  readonly directed?: boolean;
  /** Per-link CSS stroke color; invalid values and `url()` paint servers are ignored. */
  readonly color?: string;
  /** SVG stroke-dash sequence. Invalid/negative entries are rejected as a whole. */
  readonly dash?: readonly number[];
}

/** Complete host-owned node/edge catalog with bounded graph scenes. Source edges require stable IDs. */
export type GraphSource = LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;

export type LyraGraphPickKind = 'node' | 'link';

export interface NormalizedGraphModel {
  readonly nodes: readonly LyraGraphNode[];
  readonly links: readonly LyraGraphEdge[];
  readonly nodeTypes: readonly LyraNodeTypeStyle[];
  readonly communities: readonly LyraGraphCommunity[];
}

const graphLinkIdentityOverrides = new WeakMap<object, string>();
// The simulation swaps endpoint ids for node objects; an endpoint object without an id still
// gets a key of its own, so distinct endpoints never share one link identity.
const anonymousEndpointKeys = new WeakMap<object, string>();
let anonymousEndpointCount = 0;

function linkEndpointIdentity(endpoint: unknown): string {
  if (typeof endpoint !== 'object' || endpoint === null) return String(endpoint);
  const id = (endpoint as { readonly id?: unknown }).id;
  if (id !== undefined && id !== null) return String(id);
  let key = anonymousEndpointKeys.get(endpoint);
  if (key === undefined) {
    key = `anonymous-endpoint:${++anonymousEndpointCount}`;
    anonymousEndpointKeys.set(endpoint, key);
  }
  return key;
}

/** The stable controlled identity used by selection/dimming and by the graph's keyed render. */
export function graphLinkIdentity(link: {
  readonly id?: string;
  readonly source: unknown;
  readonly target: unknown;
}): string {
  return (
    graphLinkIdentityOverrides.get(link as object) ??
    link.id ??
    `${linkEndpointIdentity(link.source)}->${linkEndpointIdentity(link.target)}`
  );
}

/** Carries a normalized link's internal disambiguation key onto its simulation copy. */
export function copyGraphLinkIdentity<T extends object>(
  source: object,
  target: T,
): T {
  const identity = graphLinkIdentityOverrides.get(source);
  if (identity !== undefined) graphLinkIdentityOverrides.set(target, identity);
  return target;
}

function normalizeLinks(
  values: readonly LyraGraphEdge[],
): readonly LyraGraphEdge[] {
  const source = Array.isArray(values) ? values : [];
  const valid = source.filter((value) => {
    if (value === null || typeof value !== 'object') return false;
    return (
      isNonBlankIdentity(value.source) &&
      isNonBlankIdentity(value.target) &&
      (value.id === undefined || isNonBlankIdentity(value.id))
    );
  });
  const explicitIds = new Set<string>();
  for (const value of valid) if (value.id !== undefined) explicitIds.add(value.id);
  // Every identity an edge can claim without disambiguation: explicit ids and implicit
  // `source->target` keys. A disambiguated key avoids all of them and every key it already
  // assigned, so it can never collide with (and drop) an unrelated edge.
  const reserved = new Set(explicitIds);
  for (const value of valid)
    if (value.id === undefined) reserved.add(`${value.source}->${value.target}`);
  const implicitIdentities = new Map<string, string>();
  const seen = new Set<string>();
  const retained: LyraGraphEdge[] = [];
  for (const value of valid) {
    const baseIdentity =
      value.id ?? `${value.source}->${value.target}`;
    let identity = baseIdentity;
    if (value.id === undefined && explicitIds.has(baseIdentity)) {
      const assigned = implicitIdentities.get(baseIdentity);
      if (assigned !== undefined) identity = assigned;
      else {
        identity = `implicit:${baseIdentity}`;
        let suffix = 2;
        while (reserved.has(identity))
          identity = `implicit:${baseIdentity}#${suffix++}`;
        reserved.add(identity);
        implicitIdentities.set(baseIdentity, identity);
      }
    }
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (identity === baseIdentity) {
      retained.push(value);
    } else {
      const copy = { ...value };
      graphLinkIdentityOverrides.set(copy, identity);
      retained.push(copy);
    }
  }
  return Object.freeze(retained);
}

function normalizeCommunities(
  values: readonly LyraGraphCommunity[],
): readonly LyraGraphCommunity[] {
  return Object.freeze(
    firstByIdentity(values, (community) => community?.id).map(
      (community) =>
        Object.freeze({
          ...community,
          memberIds: canonicalIdentityList(community.memberIds ?? []),
        }),
    ),
  );
}

/** One deterministic graph projection shared by graph rendering and orchestration consumers.
 * Empty/blank identities and later duplicates are omitted first-wins before any keyed lookup,
 * layout, selection, community, legend, or event path. Retained identity spelling is unchanged. */
export function normalizeGraphModel(
  nodes: readonly LyraGraphNode[],
  links: readonly LyraGraphEdge[],
  nodeTypes: readonly LyraNodeTypeStyle[],
  communities: readonly LyraGraphCommunity[],
): NormalizedGraphModel {
  return Object.freeze({
    nodes: Object.freeze(firstByIdentity(nodes, (node) => node?.id)),
    links: normalizeLinks(links),
    nodeTypes: Object.freeze(
      firstByIdentity(nodeTypes, (type) => type?.id),
    ),
    communities: normalizeCommunities(communities),
  });
}
