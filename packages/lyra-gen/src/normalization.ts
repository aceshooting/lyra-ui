import { jsonEqual } from './json-admission.js';
import { isNodeMember, object, validateCanonicalView } from './isolation.js';
import { escapePointerSegment, resolveLimits, snapshotJson } from './schema.js';
import type { JsonObject, LyraGenCatalog, LyraGenLimits, LyraGenValidationResult, JsonValue, LyraGenComponent, LyraGenDiagnostic, LyraGenNode } from './types.js';

/** @internal Diagnostic code of a legend kept for a chart with several datasets. */
export const SERIES_KEY_CODE = 'props.series-key';

/** Whether a node's own props hide the key of a chart that plots several datasets. */
function hidesKey(definition: LyraGenComponent, props: Readonly<Record<string, JsonValue>> | undefined): boolean {
  const key = definition.seriesKey;
  if (!key) return false;
  const collection = props?.[key.collection];
  if (!Array.isArray(collection) || collection.length < 2) return false;
  return key.keep ? props?.[key.property] !== true : props?.[key.property] === true;
}

/**
 * The props with the key kept: a role that declares `seriesKey` and plots more than one dataset
 * never hides its legend, so readers can tell the series apart. Returns the same object when
 * nothing changes.
 */
export function keepSeriesKey<T extends Readonly<Record<string, JsonValue>> | undefined>(definition: LyraGenComponent, props: T): T {
  const key = definition.seriesKey;
  return key && hidesKey(definition, props) ? { ...props, [key.property]: key.keep } as unknown as T : props;
}

/** A warning for every node that hides the key of a multi-dataset chart, in tree order. */
export function seriesKeyWarnings(root: LyraGenNode, components: Readonly<Record<string, LyraGenComponent>>, path = '/root', limit = 100): LyraGenDiagnostic[] {
  const warnings: LyraGenDiagnostic[] = [];
  const visit = (node: LyraGenNode, at: string): void => {
    if (warnings.length >= limit) return;
    const definition = Object.hasOwn(components, node.type) ? components[node.type] : undefined;
    if (definition && hidesKey(definition, node.props)) warnings.push(seriesKeyWarning(definition.seriesKey!.property, at));
    node.children?.forEach((child, index) => visit(child, `${at}/children/${index}`));
  };
  visit(root, path);
  return warnings;
}

/** The warning for one node whose legend is kept; `path` addresses the node. */
function seriesKeyWarning(property: string, path: string): LyraGenDiagnostic {
  return { code: SERIES_KEY_CODE, path: `${path}/props/${escapePointerSegment(property)}`, severity: 'warning', message: 'A chart with several datasets keeps its legend, so the series stay identifiable.' };
}

/** Repairs a node's props for normalization and reports it, or leaves them alone. */
export function repairSeriesKey(definition: LyraGenComponent, props: Readonly<Record<string, JsonValue>> | undefined, path: string): { readonly props: Readonly<Record<string, JsonValue>> | undefined; readonly warning?: LyraGenDiagnostic } {
  if (!hidesKey(definition, props)) return { props };
  return { props: keepSeriesKey(definition, props), warning: seriesKeyWarning(definition.seriesKey!.property, path) };
}

/** Normalize only bounded plain JSON, then pass the canonical shape through full admission again. */
function normalizeNode(value: JsonValue, catalog: LyraGenCatalog, path: string, warn: (path: string, target: string) => void, report: (diagnostic: LyraGenDiagnostic) => void): JsonValue {
  if (!object(value) || typeof value['type'] !== 'string' || !Object.hasOwn(catalog.components, value['type'])) return value;
  const role = catalog.components[value['type']]!;
  const node = { ...value };
  const original = node['props'];
  if (original === undefined || object(original)) {
    const props = { ...original };
    const move = (source: string, target: string): void => {
      props[target] = node[source]!;
      delete node[source];
      node['props'] = props;
      warn(path + '/' + escapePointerSegment(source), target);
    };
    for (const key of Object.keys(node)) {
      if (!isNodeMember(key) && Object.hasOwn(role.properties, key) && !Object.hasOwn(props, key)) move(key, key);
    }
    if (!role.text && typeof node['text'] === 'string') {
      const target = ['caption', 'description'].find(key => Object.hasOwn(role.properties, key) && (!Object.hasOwn(props, key) || props[key] === ''));
      if (target) move('text', target);
    }
  }
  // A chart with several datasets keeps the legend that tells its series apart.
  const props = node['props'];
  if (object(props)) {
    const repaired = repairSeriesKey(role, props, path);
    if (repaired.warning) { node['props'] = repaired.props as JsonValue; report(repaired.warning); }
  }
  if (Array.isArray(node['children'])) {
    node['children'] = node['children'].map((child, index) => normalizeNode(child, catalog, path + '/children/' + index, warn, report));
  }
  return node;
}

/**
 * Apply each role's trusted `legacy` normalizer to a stored node, then to its children with the
 * normalized node as their parent. A throw, a non-object, an over-limit result or a changed `id`
 * keeps the stored node, which then fails or passes validation on its own.
 */
function legacyNode(value: JsonValue, catalog: LyraGenCatalog, path: string, parent: JsonObject | undefined, limits: Partial<LyraGenLimits> | undefined, warn: (path: string) => void): JsonValue {
  if (!object(value)) return value;
  let node: JsonObject = value;
  const role = typeof node['type'] === 'string' && Object.hasOwn(catalog.components, node['type']) ? catalog.components[node['type']] : undefined;
  if (role?.legacy) {
    let produced: unknown;
    try { produced = role.legacy(node, parent ? { parent } : {}); } catch { produced = undefined; }
    if (produced !== undefined) {
      const copy = snapshotJson(produced, limits);
      if (copy.ok && object(copy.value) && copy.value['id'] === node['id'] && !jsonEqual(copy.value, node)) { node = copy.value; warn(path); }
    }
  }
  const children = node['children'];
  if (Array.isArray(children)) {
    const owner = node;
    node = { ...node, children: children.map((child, index) => legacyNode(child, catalog, `${path}/children/${index}`, owner, limits, warn)) };
  }
  return node;
}

/**
 * Legacy rendering and explicit normalization share the same bounded input, repair order and
 * warnings. The public validator can also retain the normalized input for storage.
 */
export function validateNormalized(
  input: unknown,
  catalog: LyraGenCatalog,
  options: Parameters<typeof validateCanonicalView>[2] & { readonly legacy?: boolean; readonly normalize?: boolean },
): { result: LyraGenValidationResult; normalized?: JsonValue } {
  const snapshot = snapshotJson(input, options.limits);
  if (!snapshot.ok) return { result: snapshot };
  let source = snapshot.value;
  const warnings: LyraGenDiagnostic[] = [];
  const limit = resolveLimits(options.limits).maxDiagnostics;
  if (options.legacy && object(source) && source['root'] !== undefined) {
    source = { ...source, root: legacyNode(source['root'], catalog, '/root', undefined, options.limits, path => {
      if (warnings.length < limit) warnings.push({ code: 'node.legacy', path, severity: 'warning', message: 'Rewrote a stored node from an earlier shape of its role.' });
    }) };
  }
  const normalized = options.normalize && object(source) && source['root'] !== undefined ? {
    ...source,
    root: normalizeNode(source['root'], catalog, '/root', (path, target) => {
      if (warnings.length < limit) warnings.push({ code: 'node.normalized', path, severity: 'warning', message: `Moved member into props.${target}.` });
    }, diagnostic => { if (warnings.length < limit) warnings.push(diagnostic); })
  } : source;
  const result = validateCanonicalView(normalized, catalog, options, input);
  const merged: LyraGenValidationResult = { ...result, diagnostics: [...result.diagnostics, ...warnings].slice(0, limit) };
  return { result: merged, normalized };
}
