import type { JsonValue, LyraGenComponent, LyraGenDiagnostic, LyraGenIsolation, LyraGenLimits, LyraGenNode, LyraGenValidationResult, LyraGenView } from './types.js';
import { failure, NODE_MEMBERS } from './json-bytes.js';
import { escapePointerSegment } from './schema.js';
import { admitJson, limitsKey, resolveLimitValues, validateAdmittedValue, type NodeAdmissions } from './json-admission.js';
import { isCreatedCatalog } from './catalog-trust.js';
import { isContentUrlProperty, validateContentProperties, validateFieldPurpose } from './content-admission.js';
import { parsePointer, registerBinding } from './references.js';
import { numberFormat, numberFormatProblem } from './catalogs/number-format.js';
import { hasFieldBindings } from './binding-kinds.js';
import { conditionallyRequiredName, ownAccessibleName } from './accessible-name.js';
import { deferHint, listNames, nearestName, requiredHint, schemaHint, unknownNameHint, type DeferredHint } from './diagnostic-hints.js';
/**
 * Error isolation policy: which validation failures a view may contain in place and which must reject
 * the whole document. Everything not explicitly listed here is a boundary failure (fail closed).
 */

/** Reserved node type of an isolation marker. Generated input can never use it; only validation produces it. */
export const LYRA_GEN_ISOLATED_TYPE = 'lyra-gen:isolated';

/**
 * Codes that describe a defect local to one component's own members (its type, properties, text,
 * slot, accessible name, child types, or the content a block expansion rejected). The node can be replaced in place
 * without affecting any other node's identity, state ownership or actions.
 */
export const ISOLATABLE_DIAGNOSTIC_CODES: readonly string[] = Object.freeze([
  'catalog.component', 'props.invalid', 'props.unknown', 'props.required',
  'node.text', 'node.slot', 'node.member',
  'children.type', 'children.forbidden', 'children.min', 'children.max', 'children.role-min', 'children.role-max', 'a11y.name', 'block.invalid',
  'read.invalid', 'read.unknown', 'read.pointer', 'read.unowned', 'read.conflict',
  'live.invalid', 'live.unknown', 'live.pointer', 'live.conflict',
  'query.invalid', 'query.unknown', 'query.param', 'query.pointer', 'query.unowned',
  'repeat.invalid', 'repeat.pointer', 'repeat.unowned', 'repeat.template', 'item.invalid', 'item.unknown', 'item.pointer', 'item.outside', 'item.conflict',
  'condition.invalid', 'condition.unowned', 'compute.invalid', 'compute.unknown', 'compute.format', 'compute.conflict', 'a11y.invalid', 'a11y.interactive'
]);

/**
 * Schema value codes; isolatable only when they describe a node's own `/props/...` value. The same
 * codes under an action payload or anywhere else are boundary failures.
 */
export const ISOLATABLE_SCHEMA_CODES: readonly string[] = Object.freeze([
  'schema.type', 'schema.enum', 'schema.length', 'schema.range', 'schema.pattern', 'schema.required', 'schema.any-of', 'schema.property', 'schema.property-name'
]);

/**
 * Codes that always reject the whole document, listed for documentation and tests. This list is
 * informational: classification never consults it, so an unlisted code is a boundary as well.
 * Groups: pre-walk admission (`json.*`, `limit.*`, `view.*`), identity (`identity.*`), state and
 * actions (`binding.*`, `action.*`), sinks and policy (`content.*`), block expansion contract (`block.expansion`: identity rules, malformed output), structure (`node.invalid`,
 * `node.nested-form`, `children.invalid`), and `schema.invalid`.
 */
export const BOUNDARY_DIAGNOSTIC_CODES: readonly string[] = Object.freeze([
  'json.accessor', 'json.array', 'json.cycle', 'json.duplicate-key', 'json.key', 'json.number', 'json.prototype', 'json.syntax', 'json.type', 'json.unreadable',
  'limit.array', 'limit.bytes', 'limit.component-depth', 'limit.components', 'limit.depth', 'limit.keys', 'limit.nodes', 'limit.string', 'limit.validation',
  'view.invalid', 'view.catalog', 'view.member',
  'identity.invalid', 'identity.duplicate', 'identity.binding',
  'binding.invalid', 'binding.unknown', 'binding.pointer', 'action.unknown',
  'content.field', 'content.navigation', 'content.url', 'content.url-profile', 'content.url-binding',
  'block.expansion', 'node.invalid', 'node.nested-form', 'children.invalid', 'schema.invalid'
]);

/**
 * Classify one error. `relativePath` is the diagnostic path relative to its enclosing node (for
 * example `/props/title`). Unknown codes and every failure outside the node's own members are boundary.
 */
export function classifyDiagnostic(code: string, relativePath = ''): 'isolatable' | 'boundary' {
  if (ISOLATABLE_DIAGNOSTIC_CODES.includes(code)) return 'isolatable';
  if (ISOLATABLE_SCHEMA_CODES.includes(code) && relativePath.startsWith('/props/')) return 'isolatable';
  return 'boundary';
}

/**
 * Content-shape failures a host may submit to an explicit repair request: every code a view can
 * isolate in place (schema codes only for a node's own properties, see `isRepairableDiagnostic()`).
 * Identity, state and action authority, content policy, catalog version, revision and resource
 * failures are never repairable. Repairable only permits asking for a fix; the result is validated
 * again as a whole.
 */
export const REPAIRABLE_DIAGNOSTIC_CODES: readonly string[] = Object.freeze([...new Set([
  'schema.type', 'schema.enum', 'schema.length', 'schema.range', 'schema.required', 'schema.any-of', 'props.required', 'a11y.name',
  ...ISOLATABLE_SCHEMA_CODES, ...ISOLATABLE_DIAGNOSTIC_CODES
])]);

/**
 * Whether a host may ask a model to fix a failure with this code at this path: a code in
 * `REPAIRABLE_DIAGNOSTIC_CODES`, with schema failures admitted only for a node's own properties (an
 * action payload or query parameter schema failure stays terminal).
 */
export function isRepairableCode(code: string, path: string): boolean {
  if (!REPAIRABLE_DIAGNOSTIC_CODES.includes(code)) return false;
  if (!code.startsWith('schema.')) return true;
  const node = ownerPattern.exec(path)?.[0];
  return node !== undefined && classifyDiagnostic(code, path.slice(node.length)) === 'isolatable';
}
const identityPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u;
const validatedViews = new WeakSet<LyraGenView>();
/** The role each isolation marker replaced, by node id (none for a type that was not a string). */
type MarkerRoles = ReadonlyMap<string, string | undefined>;
/** Views produced by this module that contain isolation markers; only these may be re-validated with their markers. */
const isolatedViews = new WeakMap<object, MarkerRoles>();
/** Validated views whose tree differs from the supplied input (block expansion or isolation). */
const rewrittenViews = new WeakSet<object>();
const NO_MARKERS: MarkerRoles = new Map();
const markersIn = (root: JsonValue | undefined): { readonly nodeId: string; readonly path: string }[] => {
  const found: { nodeId: string; path: string }[] = [];
  const walk = (node: JsonValue | undefined, path: string): void => {
    const record = node as Record<string, JsonValue>;
    if (record['type'] === LYRA_GEN_ISOLATED_TYPE) { if (typeof record['id'] === 'string') found.push({ nodeId: record['id'], path }); return; }
    const kids = record['children'];
    if (Array.isArray(kids)) kids.forEach((child, index) => walk(child, `${path}/children/${index}`));
  };
  walk(root, '/root');
  return found;
};
/** Nearest enclosing node path of a diagnostic path inside the node tree. */
const ownerPattern = /^\/root(?:\/children\/\d+)*/u;
export const object = (value: unknown): value is Record<string, import('./types.js').JsonValue> => value !== null && typeof value === 'object' && !Array.isArray(value);

const nodeMembers = new Set<string>(NODE_MEMBERS);

export const isNodeMember = (key: string): boolean => nodeMembers.has(key);
export const isValidatedView = (view: import('./types.js').LyraGenView): boolean => validatedViews.has(view);

/**
 * Views known to pass validation unchanged, with the created catalogs and resolved limits they
 * passed under. Only frozen views this module returned without a rewrite, isolation, or warnings
 * are recorded, so validating one again would return an equal view and no diagnostics.
 */
const MAX_KNOWN_VALID_PER_VIEW = 8;
const knownValid = new WeakMap<object, { readonly catalog: object; readonly limits: string }[]>();
/** Test seam: how many catalog/limit resolutions one validated view currently retains. */
export function knownValidEntries(view: object): number {
  return knownValid.get(view)?.length ?? 0;
}
function rememberValid(view: object, catalog: import('./types.js').LyraGenCatalog, limits: Readonly<import('./types.js').LyraGenLimits>): void {
  if (!isCreatedCatalog(catalog)) return;
  const entries = knownValid.get(view);
  const key = limitsKey(limits);
  if (!entries) knownValid.set(view, [{ catalog, limits: key }]);
  else if (!entries.some(entry => entry.catalog === catalog && entry.limits === key)) {
    if (entries.length >= MAX_KNOWN_VALID_PER_VIEW) entries.shift();
    entries.push({ catalog, limits: key });
  }
}
const isKnownValid = (view: unknown, catalog: import('./types.js').LyraGenCatalog, limits: Readonly<import('./types.js').LyraGenLimits>): boolean =>
  view !== null && typeof view === 'object' && (knownValid.get(view)?.some(entry => entry.catalog === catalog && entry.limits === limitsKey(limits)) ?? false);

/** Guard hostile, missing, or revoked-proxy catalogs before inspecting their metadata. */
export function isUsableCatalog(catalog: unknown): catalog is import('./types.js').LyraGenCatalog {
  if (catalog === null || typeof catalog !== 'object') return false;
  try {
    const record = catalog as Record<string, unknown>;
    return typeof record['id'] === 'string' && typeof record['version'] === 'string' && object(record['components']);
  } catch {
    return false;
  }
}

/** Preserve immutable, unchanged patch branches unless admission expanded or isolated a node. */
export function validatePatchedView(next: import('./types.js').LyraGenView, previous: import('./types.js').LyraGenView, catalog: import('./types.js').LyraGenCatalog, options: import('./runtime.js').LyraGenValidationOptions): import('./types.js').LyraGenValidationResult {
  const checked = validateCanonicalView(next, catalog, options, previous);
  if (!checked.ok || rewrittenViews.has(checked.value)) return checked;
  validatedViews.add(next);
  if (checked.isolated) isolatedViews.set(next, trustedMarkers(checked.value));
  else if (checked.diagnostics.length === 0) rememberValid(next, catalog, resolveLimitValues(options.limits));
  return { ...checked, value: next };
}

/** One recorded effect of validating a node subtree, replayed in order when the subtree recurs. */
type ValidationEvent =
  | { readonly kind: 'component'; readonly path: string; readonly depth: number }
  | { readonly kind: 'issue'; readonly code: string; readonly path: string; readonly message: string; readonly hint: DeferredHint | undefined; readonly boundary: boolean }
  | { readonly kind: 'id'; readonly id: string; readonly path: string; readonly duplicate: boolean }
  | { readonly kind: 'binding'; readonly pointer: string; readonly path: string; readonly unique: boolean }
  | { readonly kind: 'read'; readonly read: StateRead }
  | { readonly kind: 'query-read'; readonly read: StateRead }
  | { readonly kind: 'template'; readonly path: string }
  | { readonly kind: 'expansion'; readonly path: string }
  | { readonly kind: 'warning'; readonly diagnostic: LyraGenDiagnostic };
interface StateRead { readonly pointer: string; readonly path: string; readonly code?: string }
interface VisitRecord {
  readonly key: string;
  log: readonly ValidationEvent[];
  start: number;
  end: number;
  readonly result: JsonValue | undefined;
}

/**
 * Reuse across successive validations of growing views (streaming previews). Admitted node copies
 * are keyed by their input objects, which must not change once offered; recorded subtree effects are
 * keyed by those copies and the context the subtree was validated in. Cross-node checks (identities,
 * binding ownership, reads) are evaluated again on every validation from the replayed effects.
 */
export class ViewValidationCache {
  #catalog: object | undefined;
  #limits = '';
  nodes: NodeAdmissions = new WeakMap();
  visits = new WeakMap<object, VisitRecord[]>();
  bind(catalog: object, limits: string): void {
    if (this.#catalog === catalog && this.#limits === limits) return;
    this.#catalog = catalog;
    this.#limits = limits;
    this.nodes = new WeakMap();
    this.visits = new WeakMap();
  }
}
const ABORT = Symbol('abort');

/** Find the outermost marked ancestor in a JSON Pointer tree, including the node itself. */
function outermostPath(path: string, candidates: ReadonlySet<string>): string | undefined {
  let result: string | undefined;
  for (let current = path; current; current = current.slice(0, current.lastIndexOf('/'))) {
    if (candidates.has(current)) result = current;
  }
  return result;
}

/** Only a view admitted by this module can carry existing isolation markers into revalidation. */
function trustedMarkers(input: unknown): MarkerRoles {
  return (typeof input === 'object' && input !== null ? isolatedViews.get(input) : undefined) ?? NO_MARKERS;
}

/**
 * Admit the canonical document shape; normalization is opt-in at the public JSON boundary. A `cache`
 * makes repeated validation of a growing view incremental; results are identical either way.
 */
export function validateCanonicalView(input: unknown, catalog: import('./types.js').LyraGenCatalog, options: import('./runtime.js').LyraGenValidationOptions = {}, markerSource: unknown = input, cache?: ViewValidationCache): import('./types.js').LyraGenValidationResult {
  if (!isUsableCatalog(catalog)) return failure('view.catalog', 'Active catalog is missing or invalid.');
  const limits = resolveLimitValues(options.limits);
  if (markerSource === input && isKnownValid(input, catalog, limits)) return { ok: true, value: input as LyraGenView, diagnostics: [] };
  const allowedMarkers = trustedMarkers(markerSource);
  if (cache && allowedMarkers.size === 0) {
    cache.bind(catalog, limitsKey(limits));
    const result = validateWith(input, catalog, options, limits, allowedMarkers, cache);
    if (result) return result;
  }
  return validateWith(input, catalog, options, limits, allowedMarkers, undefined)!;
}

/** Returns undefined only with a cache, when the incremental pass cannot prove an identical result. */
function validateWith(input: unknown, catalog: import('./types.js').LyraGenCatalog, options: import('./runtime.js').LyraGenValidationOptions, limits: Readonly<Required<import('./types.js').LyraGenLimits>>, allowedMarkers: MarkerRoles, cache: ViewValidationCache | undefined): import('./types.js').LyraGenValidationResult | undefined {
  const admitted = admitJson(input, limits, cache?.nodes).result;
  if (!admitted.ok) return cache ? undefined : admitted;
  const view = admitted.value;
  if (!object(view)) return failure('view.invalid', 'Expected a view object.');
  if (view['version'] !== '1' || !object(view['catalog']) || view['catalog']['id'] !== catalog.id || view['catalog']['version'] !== catalog.version) return failure('view.catalog', 'View version and catalog version must match the active catalog.');
  if (Object.keys(view).some(key => !['version', 'catalog', 'surfaceId', 'revision', 'root'].includes(key)) || Object.keys(view['catalog']).some(key => !['id', 'version'].includes(key))) return failure('view.member', 'Unknown view member.');
  if (typeof view['surfaceId'] !== 'string' || !identityPattern.test(view['surfaceId']) || !Number.isSafeInteger(view['revision']) || (view['revision'] as number) < 0) return failure('identity.invalid', 'A surface needs a valid identity and nonnegative safe revision.');
  const diagnostics: LyraGenDiagnostic[] = [];
  const ids = new Set<string>();
  /** Paths of nodes that have a valid unique identity. */
  const identifiedPaths = new Set<string>();
  const expansionRoots = new Set<string>();
  const forcedBoundary = new Set<LyraGenDiagnostic>();
  let errorCount = 0;
  let overflowed = false;
  const bindings = new Set<string>();
  const bindingAncestors = new Set<string>();
  const claimedBindings: { readonly pointer: string; readonly nodePath: string }[] = [];
  const reads: StateRead[] = [];
  const repeatTemplates = new Set<string>();
  const queryReads: StateRead[] = [];
  /** Effects of this pass in order; recorded only for a cache. */
  const log: ValidationEvent[] | undefined = cache ? [] : undefined;
  /** Hints of the reported diagnostics that are still to be worked out; a dropped diagnostic never needs its hint. */
  const deferred = new Map<LyraGenDiagnostic, () => string | undefined>();
  const raise = (code: string, path: string, message: string, hint?: DeferredHint, boundary = false): void => {
    errorCount++;
    const full = diagnostics.length >= limits.maxDiagnostics;
    if (full) { overflowed = true; if (isRepairableCode(code, path)) return; deferred.delete(diagnostics.pop()!); }
    const diagnostic: LyraGenDiagnostic = { code, path, message, severity: 'error', ...(typeof hint === 'string' && hint ? { hint } : {}) };
    if (boundary) forcedBoundary.add(diagnostic);
    if (typeof hint === 'function') deferred.set(diagnostic, hint);
    diagnostics.push(diagnostic);
  };
  const issue = (code: string, path: string, message: string, hint?: DeferredHint, boundary = false): void => {
    log?.push({ kind: 'issue', code, path, message, hint, boundary });
    raise(code, path, message, hint, boundary);
  };
  /** Returns whether the identity was already taken. */
  const claimId = (id: string, path: string): boolean => {
    const duplicate = ids.has(id);
    log?.push({ kind: 'id', id, path, duplicate });
    if (duplicate) raise('identity.duplicate', `${path}/id`, 'Node identities must be unique.', () => duplicateHint(id, path));
    else { ids.add(id); identifiedPaths.add(path); }
    return duplicate;
  };
  /** Returns whether the state path has exactly one owner so far. */
  const claimBinding = (pointer: string, path: string): boolean => {
    const unique = registerBinding(bindings, bindingAncestors, pointer);
    const nodePath = ownerPattern.exec(path)![0];
    claimedBindings.push({ pointer, nodePath });
    log?.push({ kind: 'binding', pointer, path, unique });
    if (!unique) raise('identity.binding', path, 'State paths must have exactly one nonoverlapping owner.', () => overlapHint(pointer, path));
    return unique;
  };
  /** Non-blocking findings of an accepted view, such as a removed unsafe member. */
  const warnings: LyraGenDiagnostic[] = [];
  const addWarning = (diagnostic: LyraGenDiagnostic): void => { log?.push({ kind: 'warning', diagnostic }); if (warnings.length < limits.maxDiagnostics) warnings.push(diagnostic); };
  const addRead = (read: StateRead): void => { log?.push({ kind: 'read', read }); reads.push(read); };
  const addQueryRead = (read: StateRead): void => { log?.push({ kind: 'query-read', read }); queryReads.push(read); };
  const addTemplate = (path: string): void => { log?.push({ kind: 'template', path }); repeatTemplates.add(path); };
  const addExpansion = (path: string): void => { log?.push({ kind: 'expansion', path }); expansionRoots.add(path); };
  const inTemplateAt = (path: string): boolean => repeatTemplates.size > 0 && outermostPath(path, repeatTemplates) !== undefined;
  /** Declared state owners by pointer, collected from the admitted tree only when an ownership hint is needed. */
  let stateOwners: Map<string, { readonly nodeId: string; readonly path: string }> | undefined;
  const bindingOwners = (): Map<string, { readonly nodeId: string; readonly path: string }> => {
    if (stateOwners) return stateOwners;
    const found = new Map<string, { readonly nodeId: string; readonly path: string }>();
    const walk = (node: JsonValue | undefined, path: string, depth: number): void => {
      if (!object(node) || depth > limits.maxDepth || found.size >= 4096) return;
      if (object(node['bindings']) && typeof node['id'] === 'string') for (const [property, pointer] of Object.entries(node['bindings'])) if (typeof pointer === 'string' && !found.has(pointer)) found.set(pointer, { nodeId: node['id'], path: `${path}/bindings/${escapePointerSegment(property)}` });
      if (Array.isArray(node['children'])) node['children'].forEach((child, index) => walk(child, `${path}/children/${index}`, depth + 1));
    };
    walk(view['root'], '/root', 0);
    return (stateOwners = found);
  };
  const ownershipHint = (pointer: string, subject: string): string => {
    const declared = bindingOwners();
    const near = nearestName(pointer, declared.keys());
    const owner = near === undefined ? undefined : declared.get(near);
    return owner ? `Did you mean "${near}" (bound by node "${owner.nodeId}")? ${subject} need a path a binding in this view owns.` : 'No binding in this view owns this path; bind it on an input or read a bound path.';
  };
  const overlapHint = (pointer: string, path: string): string => {
    for (const [other, owner] of bindingOwners()) {
      if (owner.path === path) continue;
      if (other === pointer || other.startsWith(`${pointer}/`) || pointer.startsWith(`${other}/`)) return `The path overlaps the binding of node "${owner.nodeId}"; choose a separate state path.`;
    }
    return 'Each state path needs exactly one binding; choose a separate, nonoverlapping path.';
  };
  const duplicateHint = (id: string, path: string): string => {
    const first = (node: JsonValue | undefined, at: string, depth: number): string | undefined => {
      if (!object(node) || depth > limits.maxDepth || at === path) return undefined;
      if (node['id'] === id) return at;
      return Array.isArray(node['children']) ? node['children'].reduce<string | undefined>((hit, child, index) => hit ?? first(child, `${at}/children/${index}`, depth + 1), undefined) : undefined;
    };
    const original = first(view['root'], '/root', 0);
    return original ? `The identity is already used by the node at ${original}; choose a unique id.` : 'Choose an identity no other node in this view uses.';
  };
  const componentHint = (type: JsonValue | undefined, parent: LyraGenNode | undefined): DeferredHint => {
    const allowed = parent ? catalog.components[parent.type]?.children : undefined;
    return Array.isArray(allowed) ? deferHint(unknownNameHint, type, allowed, 'Allowed child types', 'The parent accepts no children.') : deferHint(unknownNameHint, type, catalog.components, 'Declared components', 'The catalog declares no components.');
  };
  const URL_SINK_HINT = 'Remove this entry; URL properties accept only literal values that the content policy admits.';
  const POINTER_HINT = 'Use a JSON Pointer string that starts with "/", for example "/filters/region".';
  const MAPPING_HINT = 'Use an object mapping declared property names to JSON Pointer strings, for example {"value": "/filters/region"}.';
  let componentCount = 0;
  let componentFailure: LyraGenDiagnostic | undefined;
  const countComponent = (path: string, depth: number): void => {
    const code = depth > limits.maxComponentDepth ? 'limit.component-depth'
      : ++componentCount > limits.maxComponents ? 'limit.components' : undefined;
    if (code) {
      componentFailure = { code, path, severity: 'error', message: code === 'limit.components'
        ? 'The view exceeds the component count limit.' : 'The view exceeds the component nesting limit.' };
      throw ABORT;
    }
    log?.push({ kind: 'component', path, depth });
  };
  /** Re-apply a recorded subtree in order; cross-node checks run against this pass's state. */
  const replay = (record: VisitRecord): JsonValue | undefined => {
    const start = log!.length;
    let differs = false;
    for (let index = record.start; index < record.end; index++) {
      const event = record.log[index]!;
      switch (event.kind) {
        case 'component': countComponent(event.path, event.depth); break;
        case 'issue': issue(event.code, event.path, event.message, event.hint, event.boundary); break;
        case 'id': if (claimId(event.id, event.path) !== event.duplicate) differs = true; break;
        case 'binding': if (claimBinding(event.pointer, event.path) !== event.unique) differs = true; break;
        case 'read': addRead(event.read); break;
        case 'query-read': addQueryRead(event.read); break;
        case 'template': addTemplate(event.path); break;
        case 'expansion': addExpansion(event.path); break;
        case 'warning': addWarning(event.diagnostic); break;
      }
    }
    if (differs) throw ABORT;
    record.log = log!;
    record.start = start;
    record.end = log!.length;
    return record.result;
  };
  /** Ancestors of the node being validated that a role may take its accessible name from. */
  const lineage: { readonly type: string; readonly name: string | undefined }[] = [];
  const ancestorRoles = new Set(Object.values(catalog.components).flatMap(component => component.accessibleName?.fromAncestor ?? []));
  /** Nearest ancestor name of each relevant role; part of the replay context. */
  const nameContext = (): string => {
    if (ancestorRoles.size === 0) return '';
    const seen = new Map<string, string | undefined>();
    for (let index = lineage.length - 1; index >= 0; index--) { const entry = lineage[index]!; if (ancestorRoles.has(entry.type) && !seen.has(entry.type)) seen.set(entry.type, entry.name); }
    return [...seen].map(([type, name]) => `${type}:${name === undefined ? '-' : `+${name.length}:${name}`}`).sort().join('\u0001');
  };
  /** Validate one node, replaying a recorded subtree validated in the same context. */
  const visit = (value: JsonValue | undefined, path: string, depth: number, parent?: LyraGenNode, inForm = false, expanded = false): JsonValue | undefined => {
    if (!cache || expanded || !object(value) || (parent !== undefined && typeof parent.type !== 'string')) return visitNode(value, path, depth, parent, inForm, expanded);
    const key = `${path}\u0000${parent === undefined ? '' : `:${parent.type}`}\u0000${inForm ? 1 : 0}${inTemplateAt(path) ? 1 : 0}\u0000${view['surfaceId'] as string}\u0000${nameContext()}`;
    const records = cache.visits.get(value);
    const found = records?.find(record => record.key === key);
    if (found) return replay(found);
    const start = log!.length;
    const result = visitNode(value, path, depth, parent, inForm, expanded);
    const record: VisitRecord = { key, log: log!, start, end: log!.length, result };
    if (records) records.push(record); else cache.visits.set(value, [record]);
    return result;
  };
  /** Paths of nodes with valid `a11y.hidden: true` to check after children expand. */
  const checkHidden = new Set<string>();
  /** Validate one node, then drop an `a11y.hidden` that would hide focusable content from assistive technology. */
  const visitNode = (value: JsonValue | undefined, path: string, depth: number, parent?: LyraGenNode, inForm = false, expanded = false): JsonValue | undefined => {
    const result = visitMembers(value, path, depth, parent, inForm, expanded);
    if (!checkHidden.delete(path) || !object(result) || !object(result['a11y']) || result['a11y']['hidden'] !== true || !holdsFocusable(result)) return result;
    // Hiding focusable content leaves keyboard focus on controls assistive technology cannot perceive.
    addWarning({ code: 'a11y.hidden-focus', path: `${path}/a11y/hidden`, message: 'Content holding focusable controls cannot be hidden from assistive technology; a11y.hidden was removed.', severity: 'warning', hint: 'Remove a11y.hidden, or hide only decorative content that holds no controls.' });
    const { hidden: _hidden, ...a11y } = result['a11y'];
    const { a11y: _a11y, ...rest } = result;
    return Object.freeze(Object.keys(a11y).length ? { ...rest, a11y: Object.freeze(a11y) } : rest);
  };
  /** Whether a node or any descendant can take keyboard focus: an interactive role, an action or binding, or a role whose element renders its own controls. */
  const holdsFocusable = (root: JsonValue): boolean => {
    const pending: JsonValue[] = [root];
    for (let seen = 0; pending.length && seen < limits.maxNodes; seen++) {
      const node = pending.pop()!;
      if (!object(node)) continue;
      const role = typeof node['type'] === 'string' && Object.hasOwn(catalog.components, node['type']) ? catalog.components[node['type']] : undefined;
      if (node['action'] !== undefined || node['bindings'] !== undefined || (role && (role.interactive || role.events?.length || Object.keys(role.bindings ?? {}).length || FOCUSABLE_TAGS.has(role.tag)))) return true;
      if (Array.isArray(node['children'])) pending.push(...node['children']);
    }
    return false;
  };
  const visitMembers = (value: JsonValue | undefined, path: string, depth: number, parent?: LyraGenNode, inForm = false, expanded = false): JsonValue | undefined => {
    if (!expanded) countComponent(path, depth);
    if (!object(value)) { issue('node.invalid', path, 'Expected a node object.', 'Each node is an object with at least an id and a catalog type.'); return value; }
    const startErrors = errorCount;
    if (Object.keys(value).some(key => !isNodeMember(key))) issue('node.member', path, 'Unknown node member.', deferHint(unknownNameHint, Object.keys(value).find(key => !isNodeMember(key)), [...nodeMembers], 'Node members', ''));
    if (expanded) { /* identity was admitted with the block node */ }
    else if (typeof value['id'] !== 'string' || !identityPattern.test(value['id'])) issue('identity.invalid', `${path}/id`, 'A node needs an explicit valid identity.', 'Use a string id of 1 to 128 letters, digits, "_", ".", ":" or "-" that starts with a letter or digit.');
    else claimId(value['id'], path);
    if (value['type'] === LYRA_GEN_ISOLATED_TYPE) {
      if (!expanded && typeof value['id'] === 'string' && allowedMarkers.has(value['id']) && Object.keys(value).length === 2) return value;
      issue('catalog.component', `${path}/type`, 'Component is not in the active catalog.', 'This type is reserved; use a component declared by the catalog.', true);
      return value;
    }
    if (typeof value['type'] !== 'string' || !Object.hasOwn(catalog.components, value['type'])) { issue('catalog.component', `${path}/type`, 'Component is not in the active catalog.', componentHint(value['type'], parent)); return value; }
    const component = catalog.components[value['type']]!;
    for (const diagnostic of validateFieldPurpose(value as unknown as LyraGenNode, view['surfaceId'] as string, catalog)) issue(diagnostic.code, path + diagnostic.path, diagnostic.message);
    if (component.tag === 'form' && inForm) issue('node.nested-form', path, 'Forms cannot be nested.', 'Move these fields into the enclosing form instead of nesting a second form.');
    const props = value['props'] ?? {};
    if (!object(props)) issue('props.invalid', `${path}/props`, 'Properties must be an object.', deferHint(unknownNameHint, undefined, component.properties, 'Use an object of declared properties', 'This component declares no properties; omit props.'));
    else {
      for (const diagnostic of validateContentProperties(props, component)) issue(diagnostic.code, path + diagnostic.path, diagnostic.message);
      for (const [key, prop] of Object.entries(props)) {
        const schema = Object.hasOwn(component.properties, key) ? component.properties[key] : undefined;
        if (!schema) { issue('props.unknown', `${path}/props/${escapePointerSegment(key)}`, 'Property is not declared by the catalog.', deferHint(unknownNameHint, key, component.properties, 'Allowed properties', 'This component declares no properties; omit props.')); continue; }
        const checked = validateAdmittedValue(prop, schema, limits);
        if (checked) for (const diagnostic of checked.diagnostics) issue(diagnostic.code, `${path}/props/${escapePointerSegment(key)}${diagnostic.path}`, diagnostic.message, deferHint(schemaHint, diagnostic.code, schema, diagnostic.path));
      }
      for (const key of component.required ?? []) if (!Object.hasOwn(props, key) && !(object(value['bindings']) && Object.hasOwn(value['bindings'], key)) && !(conditionallyRequiredName(component, key) && [...lineage].reverse().find(entry => component.accessibleName!.fromAncestor!.includes(entry.type))?.name !== undefined)) issue('props.required', `${path}/props/${escapePointerSegment(key)}`, 'A required property is missing.', deferHint(requiredHint, key, component.properties[key]));
      if (component.validateProperties && errorCount === startErrors) for (const problem of propertyProblems(component, props)) issue('props.invalid', `${path}/props${problem.path}`, problem.message, problem.hint);
    }
    if (value['text'] !== undefined && (typeof value['text'] !== 'string' || !component.text)) issue('node.text', `${path}/text`, 'This component does not accept this text value.', component.text ? 'Text must be a string.' : `This component takes no text${Object.keys(component.properties).length ? `; use a declared property (${listNames(Object.keys(component.properties))})` : ''}.`);
    if (value['slot'] !== undefined && (typeof value['slot'] !== 'string' || !parent || !(catalog.components[parent.type]?.slots ?? []).includes(value['slot']))) issue('node.slot', `${path}/slot`, 'Slot is not declared by the parent.', deferHint(unknownNameHint, value['slot'], (parent && catalog.components[parent.type]?.slots) || [], 'Declared slots', 'The parent declares no slots; omit slot.'));
    if (value['bindings'] !== undefined) {
      if (!object(value['bindings'])) issue('binding.invalid', `${path}/bindings`, 'Bindings must map properties to JSON Pointers.', MAPPING_HINT);
      else for (const [property, pointer] of Object.entries(value['bindings'])) {
        const bindingPath = `${path}/bindings/${escapePointerSegment(property)}`;
        if (!component.bindings || !Object.hasOwn(component.bindings, property) || typeof pointer !== 'string') { issue('binding.unknown', bindingPath, 'Binding is not declared by the catalog.', typeof pointer !== 'string' && component.bindings && Object.hasOwn(component.bindings, property) ? POINTER_HINT : deferHint(unknownNameHint, property, component.bindings ?? {}, 'Bindable properties', 'This component declares no bindings; use reads to show state.')); continue; }
        if (isContentUrlProperty(property, component)) issue('content.url-binding', bindingPath, 'URL sinks cannot be state bindings.', URL_SINK_HINT);
        const parsed = parsePointer(pointer);
        if (!parsed.ok || pointer === '') { issue('binding.pointer', bindingPath, 'Bindings need a safe non-root JSON Pointer.', POINTER_HINT); continue; }
        claimBinding(pointer, bindingPath);
      }
    }
    if (value['reads'] !== undefined) {
      if (!object(value['reads'])) issue('read.invalid', `${path}/reads`, 'Reads must map properties to JSON Pointers.', MAPPING_HINT);
      else for (const [property, pointer] of Object.entries(value['reads'])) {
        const readPath = `${path}/reads/${escapePointerSegment(property)}`;
        if (!Object.hasOwn(component.properties, property) || typeof pointer !== 'string') { issue('read.unknown', readPath, 'Read property is not declared by the catalog.', typeof pointer !== 'string' && Object.hasOwn(component.properties, property) ? POINTER_HINT : deferHint(unknownNameHint, property, component.properties, 'Declared properties', 'This component declares no properties to read into.')); continue; }
        if (isContentUrlProperty(property, component)) { issue('content.url-binding', readPath, 'URL sinks cannot read state.', URL_SINK_HINT); continue; }
        if (object(value['bindings']) && Object.hasOwn(value['bindings'], property)) { issue('read.conflict', readPath, 'A property cannot both write and read state.', 'Keep either the binding or the read for this property, not both.'); continue; }
        if (!parsePointer(pointer).ok || pointer === '') { issue('read.pointer', readPath, 'Reads need a safe non-root JSON Pointer.', POINTER_HINT); continue; }
        addRead({ pointer, path: readPath });
      }
    }
    if (value['liveReads'] !== undefined) {
      if (!object(value['liveReads'])) issue('live.invalid', `${path}/liveReads`, 'Live members must map properties to JSON Pointers.', MAPPING_HINT);
      else for (const [property, pointer] of Object.entries(value['liveReads'])) {
        const livePath = `${path}/liveReads/${escapePointerSegment(property)}`;
        if (!Object.hasOwn(component.properties, property) || typeof pointer !== 'string') { issue('live.unknown', livePath, 'Live property is not declared by the catalog.', typeof pointer !== 'string' && Object.hasOwn(component.properties, property) ? POINTER_HINT : deferHint(unknownNameHint, property, component.properties, 'Declared properties', 'This component declares no properties to show live data in.')); continue; }
        if (isContentUrlProperty(property, component)) { issue('content.url-binding', livePath, 'URL sinks cannot show live data.', URL_SINK_HINT); continue; }
        if ((object(value['bindings']) && Object.hasOwn(value['bindings'], property)) || (object(value['reads']) && Object.hasOwn(value['reads'], property))) { issue('live.conflict', livePath, 'A property has at most one state or live source.', 'Keep one of bindings, reads or liveReads for this property.'); continue; }
        if (!parsePointer(pointer).ok || pointer === '') issue('live.pointer', livePath, 'Live members need a safe non-root JSON Pointer.', POINTER_HINT);
      }
    }
    if (value['dataQuery'] !== undefined) {
      const query = value['dataQuery'];
      const queryPath = `${path}/dataQuery`;
      const definition = object(query) && typeof query['name'] === 'string' && catalog.queries && Object.hasOwn(catalog.queries, query['name']) ? catalog.queries[query['name']] : undefined;
      if (!object(query) || Object.keys(query).some(key => !['name', 'params', 'paramReads'].includes(key)) || typeof query['name'] !== 'string' || (query['params'] !== undefined && !object(query['params'])) || (query['paramReads'] !== undefined && !object(query['paramReads']))) issue('query.invalid', queryPath, 'A data query needs a name and optional params and paramReads objects.', 'Use {"name": "<declared query>", "params": {...}, "paramReads": {...}} with no other members.');
      else if (!definition) issue('query.unknown', `${queryPath}/name`, 'Query is not declared by the catalog.', deferHint(unknownNameHint, query['name'], catalog.queries ?? {}, 'Declared queries', 'The catalog declares no queries; omit dataQuery.'));
      else {
        const declared = 'properties' in definition.params ? definition.params.properties : {};
        for (const [key, literal] of Object.entries(query['params'] ?? {})) {
          if (!Object.hasOwn(declared, key)) { issue('query.param', `${queryPath}/params/${escapePointerSegment(key)}`, 'Query parameter is not declared.', deferHint(unknownNameHint, key, declared, 'Declared parameters', 'This query declares no parameters.')); continue; }
          const checked = validateAdmittedValue(literal, declared[key]!, limits);
          if (checked) for (const diagnostic of checked.diagnostics) issue(diagnostic.code, `${queryPath}/params/${escapePointerSegment(key)}${diagnostic.path}`, diagnostic.message, deferHint(schemaHint, diagnostic.code, declared[key]!, diagnostic.path));
        }
        for (const [key, pointer] of Object.entries(query['paramReads'] ?? {})) {
          const readPath = `${queryPath}/paramReads/${escapePointerSegment(key)}`;
          if (!Object.hasOwn(declared, key) || Object.hasOwn(query['params'] ?? {}, key)) { issue('query.param', readPath, 'Query parameter is not declared or is already literal.', Object.hasOwn(declared, key) ? 'Give a parameter either a literal in params or a pointer in paramReads, not both.' : deferHint(unknownNameHint, key, declared, 'Declared parameters', 'This query declares no parameters.')); continue; }
          if (typeof pointer !== 'string' || !parsePointer(pointer).ok || pointer === '') { issue('query.pointer', readPath, 'Query parameters read safe non-root JSON Pointers.', POINTER_HINT); continue; }
          addQueryRead({ pointer, path: readPath });
        }
      }
    }
    const inTemplate = inTemplateAt(path);
    if (inTemplate && ['bindings', 'action', 'dataQuery', 'repeat'].some(key => value[key] !== undefined)) issue('repeat.template', path, 'Repeat templates cannot bind state, start actions, run queries or repeat.', 'Remove bindings, action, dataQuery and repeat from the template; use itemReads for row values.');
    if (value['repeat'] !== undefined) {
      const repeat = value['repeat'];
      const repeatPath = `${path}/repeat`;
      if (!object(repeat) || Object.keys(repeat).some(key => !['items', 'key', 'from', 'max'].includes(key)) || typeof repeat['items'] !== 'string' || typeof repeat['key'] !== 'string' || (repeat['from'] !== undefined && !['live', 'state'].includes(repeat['from'] as string)) || (repeat['max'] !== undefined && !(Number.isSafeInteger(repeat['max']) && (repeat['max'] as number) >= 1 && (repeat['max'] as number) <= 200)) || !Array.isArray(value['children']) || value['children'].length !== 1) issue('repeat.invalid', repeatPath, 'A repeat needs items and key pointers, an optional source and limit, and exactly one template child.', 'Use {"items": "/rows", "key": "/id", "from": "live" or "state", "max": 1 to 200} and exactly one child as the template.');
      else if (!parsePointer(repeat['items']).ok || repeat['items'] === '' || !parsePointer(repeat['key']).ok) issue('repeat.pointer', repeatPath, 'Repeat pointers must be safe JSON Pointers; items cannot be the root.', 'Use a non-root pointer such as "/rows" for items and a relative pointer such as "/id" for key.');
      else {
        if (repeat['from'] === 'state') addRead({ pointer: repeat['items'], path: `${repeatPath}/items`, code: 'repeat.unowned' });
        addTemplate(`${path}/children/0`);
      }
    }
    if (value['itemReads'] !== undefined) {
      if (!inTemplate) issue('item.outside', `${path}/itemReads`, 'Item reads are only valid inside a repeat template.', 'Move this node inside a repeat template, or use reads for state.');
      else if (!object(value['itemReads'])) issue('item.invalid', `${path}/itemReads`, 'Item reads must map properties to relative JSON Pointers.', 'Use an object mapping declared property names to pointers inside one item, for example {"label": "/name"}.');
      else for (const [property, pointer] of Object.entries(value['itemReads'])) {
        const itemPath = `${path}/itemReads/${escapePointerSegment(property)}`;
        if (!Object.hasOwn(component.properties, property) || typeof pointer !== 'string') { issue('item.unknown', itemPath, 'Item property is not declared by the catalog.', typeof pointer !== 'string' && Object.hasOwn(component.properties, property) ? POINTER_HINT : deferHint(unknownNameHint, property, component.properties, 'Declared properties', 'This component declares no properties to show item data in.')); continue; }
        if (isContentUrlProperty(property, component)) { issue('content.url-binding', itemPath, 'URL sinks cannot show item data.', URL_SINK_HINT); continue; }
        if ((object(value['bindings']) && Object.hasOwn(value['bindings'], property)) || (object(value['reads']) && Object.hasOwn(value['reads'], property)) || (object(value['liveReads']) && Object.hasOwn(value['liveReads'], property))) { issue('item.conflict', itemPath, 'A property has at most one state, live or item source.', 'Keep one of bindings, reads, liveReads or itemReads for this property.'); continue; }
        if (!parsePointer(pointer).ok) issue('item.pointer', itemPath, 'Item reads need safe relative JSON Pointers.', 'Use a pointer inside one item, for example "/name"; "" reads the whole item.');
      }
    }
    // Validation stays pure: a reference only queues its state read, and the caller records the queue
    // once the whole condition or computation is valid, so a rejected one adds no ownership read.
    const ref = (candidate: JsonValue | undefined, refPath: string, pending: StateRead[]): boolean => {
      // A value reference is exactly a source and a pointer; condition members are checked by condition().
      if (!object(candidate) || Object.keys(candidate).some(key => !['source', 'pointer'].includes(key)) || !['state', 'live', 'item'].includes(candidate['source'] as string) || typeof candidate['pointer'] !== 'string' || !parsePointer(candidate['pointer']).ok) return false;
      if (candidate['source'] === 'item' && !inTemplate) return false;
      // Like reads and live reads, state and live references cannot name the whole root; only an item may be read whole.
      if (candidate['source'] !== 'item' && candidate['pointer'] === '') return false;
      if (candidate['source'] === 'state') pending.push({ pointer: candidate['pointer'], path: refPath, code: 'condition.unowned' });
      return true;
    };
    const operators = ['truthy', 'falsy', 'equals', 'notEquals', 'in', 'gt', 'gte', 'lt', 'lte'];
    const condition = (candidate: JsonValue | undefined, conditionPath: string): void => {
      const pending: StateRead[] = [];
      const valid = object(candidate) && operators.includes(candidate['op'] as string) && ref({ source: candidate['source']!, pointer: candidate['pointer']! } as JsonValue, conditionPath, pending)
        && Object.keys(candidate).every(key => ['source', 'pointer', 'op', 'value'].includes(key))
        && (candidate['op'] === 'in' ? Array.isArray(candidate['value']) && candidate['value'].length <= 64 && candidate['value'].every(item => item === null || typeof item !== 'object')
          : ['truthy', 'falsy'].includes(candidate['op'] as string) ? candidate['value'] === undefined
            : ['gt', 'gte', 'lt', 'lte'].includes(candidate['op'] as string) ? typeof candidate['value'] === 'number'
              : candidate['value'] === null || ['string', 'number', 'boolean'].includes(typeof candidate['value']));
      if (valid) for (const read of pending) addRead(read);
      if (!valid) issue('condition.invalid', conditionPath, 'A condition needs a state, live or item reference, a declared operator and a matching literal.', `Use {"source": "state", "live" or "item", "pointer": "/path", "op": ${operators.map(op => `"${op}"`).join(', ')}}; gt, gte, lt and lte need a number value, in needs an array of up to 64 primitives, truthy and falsy take no value, item needs a repeat template.`);
    };
    if (value['visible'] !== undefined) condition(value['visible'], `${path}/visible`);
    if (object(value['visible']) && value['visible']['source'] === 'state' && typeof value['visible']['pointer'] === 'string') {
      const read = value['visible']['pointer'];
      const owner = ownerWithin(value, read);
      if (owner !== undefined) addWarning({ code: 'visible.self-owned', path: `${path}/visible`, severity: 'warning', message: `This condition reads state ${read}, which the control ${owner} inside the same node owns; once it hides the node the reader cannot show it again.`, hint: 'Put the condition on a sibling or ancestor that does not contain the control, or read state owned by a control outside this node.' });
    }
    if (value['checks'] !== undefined) {
      if (!Array.isArray(value['checks']) || value['checks'].length === 0 || value['checks'].length > 16) issue('condition.invalid', `${path}/checks`, 'Checks need between one and sixteen conditions.', 'Use an array of 1 to 16 condition objects.');
      else value['checks'].forEach((check, index) => condition(check, `${path}/checks/${index}`));
    }
    if (value['computes'] !== undefined) {
      if (!object(value['computes'])) issue('compute.invalid', `${path}/computes`, 'Computes must map properties to function calls.', 'Use an object mapping declared property names to {"fn": "<function>", "arg": ...}.');
      else for (const [property, computation] of Object.entries(value['computes'])) {
        const computePath = `${path}/computes/${escapePointerSegment(property)}`;
        if (!Object.hasOwn(component.properties, property)) { issue('compute.unknown', computePath, 'Computed property is not declared by the catalog.', deferHint(unknownNameHint, property, component.properties, 'Declared properties', 'This component declares no properties to compute.')); continue; }
        if (isContentUrlProperty(property, component)) { issue('content.url-binding', computePath, 'URL sinks cannot be computed.', URL_SINK_HINT); continue; }
        if ((object(value['bindings']) && Object.hasOwn(value['bindings'], property)) || (object(value['reads']) && Object.hasOwn(value['reads'], property)) || (object(value['liveReads']) && Object.hasOwn(value['liveReads'], property)) || (object(value['itemReads']) && Object.hasOwn(value['itemReads'], property))) { issue('compute.conflict', computePath, 'A computed property cannot also be bound or read from state, live or item data.', 'Keep either computes or the other source for this property.'); continue; }
        const arg = object(computation) ? computation['arg'] : undefined;
        // A literal entry is exactly {"value": ...}; every other entry must be a complete reference.
        const literal = (entry: JsonValue | undefined): boolean => object(entry) && Object.keys(entry).length === 1 && Object.hasOwn(entry, 'value');
        const entries = Array.isArray(arg) ? arg : [arg];
        const pending: StateRead[] = [];
        if (!object(computation) || Object.keys(computation).some(key => !['fn', 'arg', 'format'].includes(key)) || typeof computation['fn'] !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u.test(computation['fn']) || arg === undefined || entries.length > 32 || !entries.every((item, index) => literal(item) || ref(item, `${computePath}/arg${Array.isArray(arg) ? `/${index}` : ''}`, pending))) issue('compute.invalid', computePath, 'A computation needs a function name and value references or literal values.', 'Use {"fn": "<function>", "arg": {"source": "state", "pointer": "/path"}}, {"value": <literal>}, or an array of up to 32 entries mixing references and {"value": <literal>} entries.');
        else if (computation['format'] !== undefined && (!object(computation['format']) || validateAdmittedValue(computation['format'], numberFormat, limits) || numberFormatProblem(computation['format']) !== undefined)) issue('compute.format', `${computePath}/format`, 'A computation format must be a valid number format.', 'Use {"style": "decimal", "currency", "percent", "unit", "time" or "duration"} with "currency": "EUR" only for currency, "unit" (and "unitDisplay") for unit (for time: hour, minute or second; for duration: millisecond to day), "hourCycle" only for time, optional "notation": "standard" or "compact" and fraction digits 0 to 20.');
        else for (const read of pending) addRead(read);
      }
    }
    if (value['action'] !== undefined) {
      if (!object(value['action']) || Object.keys(value['action']).some(key => !['name', 'payload'].includes(key)) || typeof value['action']['name'] !== 'string' || !catalog.actions || !Object.hasOwn(catalog.actions, value['action']['name']) || !component.events?.length) issue('action.unknown', `${path}/action`, 'Action or action event is not declared by the catalog.', !component.events?.length ? 'This component starts no actions; move the action to a component with events, such as a button.' : deferHint(unknownNameHint, object(value['action']) ? value['action']['name'] : undefined, catalog.actions ?? {}, 'Declared actions', 'The catalog declares no actions; omit action.'));
      else if (value['action']['payload'] !== undefined) {
        const checked = validateAdmittedValue(value['action']['payload'] ?? null, catalog.actions[value['action']['name']]!.payload, limits);
        if (checked) for (const diagnostic of checked.diagnostics) issue(diagnostic.code, `${path}/action/payload${diagnostic.path}`, diagnostic.message, deferHint(schemaHint, diagnostic.code, catalog.actions[value['action']['name']]!.payload, diagnostic.path));
      }
    }
    const a11y = value['a11y'];
    if (a11y !== undefined) {
      const text = (candidate: JsonValue | undefined, max: number): boolean => candidate === undefined || (typeof candidate === 'string' && candidate.trim().length > 0 && candidate.length <= max);
      if (!object(a11y) || Object.keys(a11y).some(key => !['label', 'description', 'live', 'hidden'].includes(key)) || !text(a11y['label'], 256) || !text(a11y['description'], 1024) || (a11y['live'] !== undefined && !['off', 'polite'].includes(a11y['live'] as string)) || (a11y['hidden'] !== undefined && typeof a11y['hidden'] !== 'boolean')) issue('a11y.invalid', `${path}/a11y`, 'Accessibility needs a bounded label or description, live off or polite, and a boolean hidden.', 'Use {"label": 1 to 256 characters, "description": 1 to 1024 characters, "live": "off" or "polite", "hidden": true or false} with no other members.');
      else if ((a11y['live'] !== undefined || a11y['hidden'] === true) && (component.interactive || component.events?.length || hasFieldBindings(component) || (object(value['bindings']) && Object.keys(value['bindings']).length))) issue('a11y.interactive', `${path}/a11y`, 'Interactive roles cannot be hidden or turned into live regions.', 'Remove a11y.live and a11y.hidden from this interactive component.');
      else if (a11y['label'] !== undefined && !component.accessibleName?.properties?.length) issue('a11y.invalid', `${path}/a11y/label`, 'This role has no accessible-name property for a label.', 'Remove a11y.label; use a11y.description or visible text instead.');
      else if (a11y['label'] !== undefined && labelProblem(component, props, a11y['label'], limits)) issue('a11y.invalid', `${path}/a11y/label`, 'The label does not satisfy this role\'s accessible-name property.', 'Shorten the label to fit the accessible-name property, or set that property directly.');
      else if (a11y['hidden'] === true && !component.expand) {
        checkHidden.add(path);
      }
    }
    if (component.accessibleName?.required) {
      const named = (object(props) && component.accessibleName.properties?.some(key => typeof props[key] === 'string' && (props[key] as string).trim().length > 0)) || (object(a11y) && typeof a11y['label'] === 'string' && a11y['label'].trim().length > 0 && !!component.accessibleName.properties?.length);
      const from = component.accessibleName.fromAncestor;
      const inheritedName = from !== undefined ? [...lineage].reverse().find(entry => from.includes(entry.type))?.name : undefined;
      if (!named && !(component.accessibleName.text && typeof value['text'] === 'string' && value['text'].trim())) {
        if (inheritedName === undefined) issue('a11y.name', path, 'This component requires an accessible name.', `Set ${[...(component.accessibleName.properties?.length ? [`a non-empty ${listNames(component.accessibleName.properties)} property`, 'a11y.label'] : []), ...(component.accessibleName.text ? ['non-empty text'] : []), ...(from?.length ? [`place it inside a named ${from.join(' or ')}`] : [])].join(' or ') || 'an accessible name'}.`);
        else if (labelProblem(component, props, inheritedName, limits)) issue('a11y.invalid', path, 'The inherited label does not satisfy this role\'s accessible-name property.', 'Give this component its own shorter accessible name, or shorten the enclosing label.');
      }
    }
    if (component.expand) {
      if (expanded) issue('block.expansion', path, 'Block expansion cannot produce another expandable block.', undefined, true);
      else {
        for (const key of ['reads', 'liveReads', 'dataQuery', 'itemReads', 'computes'] as const) {
          if (value[key] !== undefined) issue('block.invalid', `${path}/${key}`, `Expandable blocks do not support ${key}.`, `Remove ${key} from this block, or use the expanded primitive roles directly.`);
        }
        if (Array.isArray(value['children']) && value['children'].length) issue('children.forbidden', `${path}/children`, 'This component does not accept children.', 'Remove children; this block takes its content from its properties.');
        if (errorCount === startErrors) return expand(value, component.expand, path, depth, parent, inForm);
      }
    }
    // A trusted marker stands for a child that was isolated here; its role was checked before that and still counts.
    const isMarker = (child: JsonValue): boolean => object(child) && child['type'] === LYRA_GEN_ISOLATED_TYPE && typeof child['id'] === 'string' && allowedMarkers.has(child['id']);
    // A repeat's single child is a template, not a counted child.
    if ((component.minChildren !== undefined || component.maxChildren !== undefined || component.childLimits) && value['repeat'] === undefined) {
      const kids = Array.isArray(value['children']) ? value['children'] : value['children'] === undefined ? [] : undefined;
      if (kids) {
        const childPath = `${path}/children`;
        if (component.minChildren !== undefined && kids.length < component.minChildren) issue('children.min', childPath, `This component needs at least ${component.minChildren} ${component.minChildren === 1 ? 'child' : 'children'}; it has ${kids.length}.`, `Add children up to the minimum of ${component.minChildren}.`);
        if (component.maxChildren !== undefined && kids.length > component.maxChildren) issue('children.max', childPath, `This component accepts at most ${component.maxChildren} ${component.maxChildren === 1 ? 'child' : 'children'}; it has ${kids.length}.`, `Remove children down to the maximum of ${component.maxChildren}, or split the content across another container.`);
        for (const [role, limit] of Object.entries(component.childLimits ?? {})) {
          const have = kids.filter(child => object(child) && (isMarker(child) ? allowedMarkers.get(child['id'] as string) : child['type']) === role).length;
          if (limit.min !== undefined && have < limit.min) issue('children.role-min', childPath, `This component needs at least ${limit.min} ${role} ${limit.min === 1 ? 'child' : 'children'}; it has ${have}.`, `Add ${role} children up to the minimum of ${limit.min}.`);
          if (limit.max !== undefined && have > limit.max) issue('children.role-max', childPath, `This component accepts at most ${limit.max} ${role} ${limit.max === 1 ? 'child' : 'children'}; it has ${have}.`, `Remove ${role} children down to the maximum of ${limit.max}.`);
        }
      }
    }
    if (value['children'] !== undefined) {
      if (!Array.isArray(value['children'])) issue('children.invalid', `${path}/children`, 'Children must be an array.', 'Use an array of node objects.');
      else {
        if (value['children'].length && !component.children) issue('children.forbidden', `${path}/children`, 'This component does not accept children.', `Remove children; place them in a sibling container${component.text ? ', or use text' : ''}.`);
        lineage.push({ type: value['type'] as string, name: ownAccessibleName(component, value as unknown as LyraGenNode) });
        const next = value['children'].map((child, index) => {
          if (Array.isArray(component.children) && object(child) && !component.children.includes(child['type'] as string) && !isMarker(child)) issue('children.type', `${path}/children/${index}`, 'Child component type is not allowed here.', deferHint(unknownNameHint, child['type'], component.children, 'Allowed child types', 'This component accepts no children.'));
          return visit(child, `${path}/children/${index}`, depth + 1, value as unknown as LyraGenNode, inForm || component.tag === 'form') ?? child;
        });
        lineage.pop();
        if (next.some((child, index) => child !== (value['children'] as JsonValue[])[index])) return Object.freeze({ ...value, children: Object.freeze(next) });
      }
    }
    return value;
  };
  /** Run a trusted block expansion for a node whose own members are already valid, then validate the result in its place. */
  const expand = (value: Record<string, JsonValue>, run: (node: LyraGenNode) => LyraGenNode, path: string, depth: number, parent: LyraGenNode | undefined, inForm: boolean): JsonValue | undefined => {
    let produced: unknown;
    try { produced = run(value as unknown as LyraGenNode); } catch (error) {
      const message = error instanceof Error && error.message.length > 0 && error.message.length <= 200 ? error.message : 'The block content is invalid.';
      issue('block.invalid', path, message);
      return value;
    }
    const copy = admitJson(produced, limits).result;
    if (!copy.ok) { issue('block.expansion', path, 'Block expansion must produce bounded JSON data.', undefined, true); return value; }
    const result = copy.value;
    if (!object(result)) { issue('block.expansion', path, 'Block expansion must produce a node object.', undefined, true); return value; }
    // Identity is derived, never invented: the block id is retained and children are `<id>--<index>`.
    if (result['id'] !== value['id']) { issue('block.expansion', path, 'An expanded block must retain its identity.', undefined, true); return value; }
    if (Array.isArray(result['children']) && result['children'].some((child, index) => object(child) && child['id'] !== `${value['id'] as string}--${index}`)) { issue('block.expansion', path, 'Expanded children must use the identities <id>--<index>.', undefined, true); return value; }
    addExpansion(path);
    return visit(result, path, depth, parent, inForm, true);
  };
  let root: JsonValue | undefined;
  try { root = visit(view['root'], '/root', 1); } catch (error) {
    if (componentFailure) return { ok: false, diagnostics: [componentFailure] };
    if (error === ABORT) return undefined;
    throw error;
  }
  // A read addresses state some binding in this view owns: the owned path itself or a path inside it.
  const seenReads = new Set<string>();
  for (const read of reads) {
    const key = `${read.code ?? 'read.unowned'}\u0000${read.path}\u0000${read.pointer}`;
    if (seenReads.has(key)) continue;
    seenReads.add(key);
    if (!ownedBy(bindings, read.pointer)) raise(read.code ?? 'read.unowned', read.path, 'Reads must address a state path owned by a binding in this view.', () => ownershipHint(read.pointer, 'Reads'));
  }
  for (const read of queryReads) if (!ownedBy(bindings, read.pointer)) raise('query.unowned', read.path, 'Query parameters must read a state path owned by a binding in this view.', () => ownershipHint(read.pointer, 'Query parameters'));
  // Every failure is known, so only the diagnostics that are returned get their hint.
  for (const [diagnostic, hint] of deferred) { const text = hint(); if (text) Object.assign(diagnostic, { hint: text }); }
  /** The type written at a node path; blocks are expanded only below the paths that are isolated. */
  const authoredType = (path: string): string | undefined => {
    let node = view['root'];
    for (const index of path.split('/children/').slice(1)) node = (node as Record<string, JsonValue[]>)['children']![Number(index)];
    const type = (node as Record<string, JsonValue>)['type'];
    return typeof type === 'string' ? type : undefined;
  };
  const finish = (finalRoot: JsonValue | undefined, warnings: readonly LyraGenDiagnostic[], contained: ReadonlyMap<string, readonly LyraGenDiagnostic[]>): LyraGenValidationResult => {
    const rewritten = finalRoot !== view['root'];
    const final = (rewritten ? Object.freeze({ ...view, root: finalRoot }) : view) as unknown as LyraGenView;
    validatedViews.add(final);
    if (rewritten) rewrittenViews.add(final);
    const isolated: LyraGenIsolation[] = markersIn(finalRoot).map(marker => Object.freeze({ nodeId: marker.nodeId, path: marker.path, diagnostics: Object.freeze([...(contained.get(marker.path) ?? [])]) }));
    if (isolated.length) isolatedViews.set(final, new Map(isolated.map(({ nodeId, path }) => [nodeId, contained.has(path) ? authoredType(path) : allowedMarkers.get(nodeId)])));
    else if (!rewritten && warnings.length === 0) rememberValid(final, catalog, limits);
    return isolated.length ? { ok: true, value: final, diagnostics: warnings, isolated: Object.freeze(isolated) } : { ok: true, value: final, diagnostics: warnings };
  };
  if (!diagnostics.length) return finish(root, warnings, new Map());
  if (options.recovery !== 'isolate' || overflowed) return { ok: false, diagnostics };
  // Group every error under its nearest enclosing node; any boundary error rejects as strict does.
  const owners: { readonly diagnostic: LyraGenDiagnostic; readonly path: string }[] = [];
  for (const diagnostic of diagnostics) {
    const nodePath = ownerPattern.exec(diagnostic.path)?.[0];
    if (!nodePath || forcedBoundary.has(diagnostic) || classifyDiagnostic(diagnostic.code, diagnostic.path.slice(nodePath.length)) === 'boundary') return { ok: false, diagnostics };
    // A failure inside an expanded block isolates the block, which is the component the author wrote.
    const owner = outermostPath(nodePath, expansionRoots) ?? nodePath;
    if (owner === '/root' || !identifiedPaths.has(owner)) return { ok: false, diagnostics };
    owners.push({ diagnostic, path: owner });
  }
  const failing = new Set(owners.map(entry => entry.path));
  const contained = new Map<string, LyraGenDiagnostic[]>();
  for (const entry of owners) { const key = outermostPath(entry.path, failing)!; contained.set(key, [...(contained.get(key) ?? []), entry.diagnostic]); }
  // Isolating a binding owner whose state is still read by a surviving node would leave dangling state references.
  const withinContained = (target: string): boolean => {
    for (const prefix of contained.keys()) if (target === prefix || target.startsWith(`${prefix}/`)) return true;
    return false;
  };
  const droppedBindings = new Set<string>();
  for (const entry of claimedBindings) if (withinContained(entry.nodePath)) droppedBindings.add(entry.pointer);
  if (droppedBindings.size > 0) {
    for (const read of [...reads, ...queryReads]) {
      if (!withinContained(read.path) && ownedBy(droppedBindings, read.pointer)) return { ok: false, diagnostics };
    }
  }
  const budgetError = (code: string, message: string, hint: string): LyraGenValidationResult => ({ ok: false, diagnostics: [...diagnostics, { code, path: '', message, severity: 'error' as const, hint }].slice(0, limits.maxDiagnostics) });
  if (options.maxIsolated !== undefined && options.maxIsolated !== Infinity) {
    // A value that is not a number (or NaN) fails closed and allows no isolation; Infinity is the explicit unlimited budget.
    const allowed = typeof options.maxIsolated === 'number' && !Number.isNaN(options.maxIsolated) ? Math.max(0, Math.floor(options.maxIsolated)) : 0;
    if (contained.size > allowed) return budgetError('isolation.limit', `${contained.size} components are defective, more than the ${allowed} that may be replaced.`, 'Fix the reported components and return the whole view again.');
  }
  const sections = (root as Record<string, JsonValue>)['children'];
  if (options.requireIntactSection && Array.isArray(sections) && sections.length) {
    const affected = (index: number): boolean => [...contained.keys()].some(path => path === `/root/children/${index}` || path.startsWith(`/root/children/${index}/`));
    if (sections.every((_, index) => affected(index))) return budgetError('isolation.no-intact-section', 'Every top-level section contains a defective component.', 'Fix the reported components so at least one top-level section is intact, then return the whole view again.');
  }
  const replace = (node: JsonValue, path: string): JsonValue => {
    if (!object(node)) return node;
    const record = node as Record<string, JsonValue>;
    if (contained.has(path)) return Object.freeze({ id: record['id'] as string, type: LYRA_GEN_ISOLATED_TYPE });
    if (!Array.isArray(record['children'])) return node;
    const kids = record['children'].map((child, index) => replace(child, `${path}/children/${index}`));
    return kids.some((child, index) => child !== (record['children'] as JsonValue[])[index]) ? Object.freeze({ ...record, children: Object.freeze(kids) }) : node;
  };
  const isolationWarnings = [...diagnostics.map(diagnostic => ({ ...diagnostic, severity: 'warning' as const })), ...warnings].slice(0, limits.maxDiagnostics);
  return finish(replace(root!, '/root'), isolationWarnings, contained);
}

/** Whether a label the renderer would copy into the role's accessible-name property fails that property's schema. */
function labelProblem(component: LyraGenComponent, props: JsonValue | undefined, label: JsonValue, limits: Readonly<LyraGenLimits>): boolean {
  const property = component.accessibleName?.properties?.[0];
  if (property === undefined || !Object.hasOwn(component.properties, property)) return false;
  const own = object(props) ? props[property] : undefined;
  if (own !== undefined && own !== '') return false;
  return validateAdmittedValue(label, component.properties[property]!, limits) !== undefined;
}
/** Tags whose elements render their own focusable controls (toggles, tabs, sort headers, expanders, charts, media, viewers). */
const FOCUSABLE_TAGS: ReadonlySet<string> = new Set([
  'a', 'button', 'details', 'input', 'select', 'summary', 'textarea',
  'lr-widget', 'lr-tab-group', 'lr-tab', 'lr-tab-panel', 'lr-details', 'lr-accordion', 'lr-accordion-item',
  'lr-data-grid', 'lr-table', 'lr-tree', 'lr-trace-tree', 'lr-map', 'lr-geojson-viewer',
  'lr-graph', 'lr-mind-map', 'lr-json-viewer', 'lr-code-block', 'lr-calendar-viewer', 'lr-mcp-app',
  'lr-media-card', 'lr-test-results', 'lr-span-waterfall', 'lr-diff-view', 'lr-markdown', 'lr-context-meter',
  'lr-stepper', 'lr-chat-viewport', 'lr-source-list', 'lr-entity-card', 'lr-poll-status', 'lr-timeline',
  'lr-chart', 'lr-lite-chart', 'lr-bar-chart', 'lr-bar-list', 'lr-box-plot', 'lr-bubble-chart',
  'lr-category-bar', 'lr-chord', 'lr-doughnut-chart', 'lr-funnel', 'lr-heatmap', 'lr-histogram',
  'lr-histogram-core', 'lr-polar-area-chart', 'lr-radar-chart', 'lr-radial-bar', 'lr-sankey',
  'lr-scatter-chart', 'lr-sequence-strip', 'lr-tile-map', 'lr-treemap', 'lr-word-cloud',
  'lr-pivot-table', 'lr-kanban', 'lr-gantt', 'lr-scheduler', 'lr-time-strip', 'lr-data-view', 'lr-openapi-viewer',
  'lr-waterfall-chart', 'lr-flame-graph', 'lr-log-viewer', 'lr-diagram-viewer', 'lr-comment-thread',
  'lr-tree-select', 'lr-search-query-input', 'lr-key-value-input', 'lr-transfer-list',
]);
const PROPERTY_PROBLEM_LIMIT = 16;
const GENERIC_PROBLEM = Object.freeze({ path: '', message: 'The component cannot accept these properties.', hint: 'Check that the properties agree with each other, then return the node again.' });
/**
 * Run a role's trusted cross-field check; a throw or malformed result is one generic problem, and
 * paths are kept only when they are JSON Pointers ('' or starting with '/').
 */
export function propertyProblems(component: import('./types.js').LyraGenComponent, props: Readonly<Record<string, JsonValue>>): readonly import('./types.js').LyraGenPropertyProblem[] {
  if (!component.validateProperties) return [];
  let problems: unknown;
  try { problems = component.validateProperties(props); } catch { return [GENERIC_PROBLEM]; }
  if (!Array.isArray(problems)) return [GENERIC_PROBLEM];
  return problems.slice(0, PROPERTY_PROBLEM_LIMIT).map((problem: unknown) => {
    const entry = problem !== null && typeof problem === 'object' ? problem as Record<string, unknown> : {};
    const path = typeof entry['path'] === 'string' && (entry['path'] === '' || entry['path'].startsWith('/')) && entry['path'].length <= 512 ? entry['path'] : '';
    const message = typeof entry['message'] === 'string' && entry['message'].trim() ? entry['message'].slice(0, 320) : GENERIC_PROBLEM.message;
    const hint = typeof entry['hint'] === 'string' && entry['hint'].trim() ? entry['hint'].slice(0, 320) : undefined;
    return hint === undefined ? { path, message } : { path, message, hint };
  });
}

/** The id of the first node in this subtree (itself included) whose binding owns, or lies within, the pointer; bounded by node count. */
function ownerWithin(root: Record<string, JsonValue>, pointer: string): string | undefined {
  const pending: Record<string, JsonValue>[] = [root];
  for (let seen = 0; pending.length && seen < 2000; seen++) {
    const node = pending.pop()!;
    if (object(node['bindings'])) {
      for (const bound of Object.values(node['bindings'])) {
        if (typeof bound === 'string' && (bound === pointer || pointer.startsWith(`${bound}/`) || bound.startsWith(`${pointer}/`))) return typeof node['id'] === 'string' ? node['id'] : '';
      }
    }
    if (Array.isArray(node['children'])) for (const child of node['children']) if (object(child)) pending.push(child);
  }
  return undefined;
}

/** Whether a pointer is an owned binding path or lies inside one. */
function ownedBy(owned: ReadonlySet<string>, pointer: string): boolean {
  for (let current = pointer; current; current = current.slice(0, current.lastIndexOf('/'))) if (owned.has(current)) return true;
  return false;
}
