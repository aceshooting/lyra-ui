/**
 * Content policy checks of the complete admission in `validateView()`. Each covers one part only, so the
 * package keeps them private; `content-policy.ts` exports the two destination checks hosts may use.
 */
import { snapshotJson } from './schema.js';
import { HARD_LIMIT_VALUES, admitJson, jsonEqual, pointerSegment } from './json-admission.js';
import { hasFieldBindings, hintedPurpose } from './binding-kinds.js';
import type { JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenDiagnostic, LyraGenFieldPolicy, LyraGenFieldPurpose, LyraGenNode, LyraGenResult, LyraGenSchema, LyraGenUrlPolicy, LyraGenUrlSink } from './types.js';

const purposes: readonly LyraGenFieldPurpose[] = ['general', 'password', 'one-time-code', 'payment-card', 'secret'];
const navigationProperty = /^(?:href|xlinkHref|action|formAction|ping)$/iu;
const urlProperty = /(?:url|uri|src|href)$|^(?:poster|srcset|imageSrcset)$/iu;
const unsafeUrlCharacters = /[\u0000-\u0020\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\\]/u;
const diagnostic = (code: string, path: string, message: string): LyraGenDiagnostic => ({ code, path, message, severity: 'error' });

const MAX_URL_LENGTH = 2048;
function canonicalHttps(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH || !value.startsWith('https://') || unsafeUrlCharacters.test(value)) return undefined;
  // Any userinfo delimiter, even an empty one, is refused: the authority must be the host alone.
  if (/^[^/?#]*@/u.test(value.slice(8))) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : undefined;
  } catch { return undefined; }
}
/** URL parsers treat `%2e` as a dot, so an encoded dot segment traverses like a literal one. */
function isDotSegment(part: string): boolean {
  const decoded = part.replace(/%2e/giu, '.');
  return decoded === '.' || decoded === '..';
}
const reviewedPath = /^\/(?![/\\])[^\u0000-\u0020\u007f-\u009f\\#]*$/u;
/** A reviewed same-origin path or canonical HTTPS URL, with no dot segments. */
export function isReviewedUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return false;
  if (value.startsWith('/')) return reviewedPath.test(value) && !unsafeUrlCharacters.test(value) && !value.split(/[?]/u)[0]!.split('/').some(isDotSegment);
  return canonicalHttps(value) !== undefined && !value.slice(8).replace(/^[^/?#]*/u, '').split(/[?#]/u)[0]!.split('/').some(isDotSegment);
}
function validSink(sink: LyraGenUrlSink): boolean {
  const urls = (sink as { readonly urls?: unknown }).urls;
  if (urls !== undefined && (!Array.isArray(urls) || urls.length === 0 || urls.length > 256 || !urls.every(isReviewedUrl))) return false;
  return (urls !== undefined && Array.isArray(sink.origins) && sink.origins.length === 0) || validOrigins(sink);
}
function validOrigins(policy: LyraGenUrlPolicy): boolean {
  return Array.isArray(policy.origins) && policy.origins.length > 0 && policy.origins.every(origin => typeof origin === 'string' && !origin.includes('*') && canonicalHttps(origin)?.origin === origin);
}

/** Authorize and canonicalize a destination without fetching it or performing navigation. */
export function validateNavigationDestination(input: unknown, policy: LyraGenUrlPolicy): LyraGenResult<string> {
  const url = canonicalHttps(input);
  if (!url || !validOrigins(policy) || !policy.origins.includes(url.origin)) return { ok: false, diagnostics: [diagnostic('content.url', '', 'Destination must use an explicitly approved HTTPS origin.')] };
  return { ok: true, value: url.href, diagnostics: [] };
}

const MAX_POLICY_DEPTH = 64;
const MAX_POLICY_WORK = 100_000;
/** Object visits for one value's open-map scan; well above any admitted value times its alternatives. */
const MAX_MAP_WORK = 1_000_000;
/**
 * Verdicts of schemas whose every object is frozen plain data, which cannot change between calls.
 * Values are checked on every live update, so a catalog schema is walked once, not per rendered value.
 */
const nestedUrlVerdicts = new WeakMap<object, boolean>();
/** A schema too deep, cyclic or large to inspect is treated as carrying a nested URL, so it fails closed. */
function hasNestedUrlSchema(root: LyraGenSchema): boolean {
  // A scalar schema has nothing below it to inspect.
  if (!('anyOf' in root) && root.type !== 'array' && root.type !== 'object') return false;
  const known = nestedUrlVerdicts.get(root);
  if (known !== undefined) return known;
  const found = walkNestedUrlSchema(root);
  if (Object.isFrozen(root) && admitJson(root, HARD_LIMIT_VALUES, undefined, true).frozen) nestedUrlVerdicts.set(root, found);
  return found;
}
function walkNestedUrlSchema(root: LyraGenSchema): boolean {
  const active = new WeakSet<object>(), clean = new WeakSet<object>();
  let work = 0;
  const visit = (schema: LyraGenSchema, depth: number): boolean => {
    if (clean.has(schema)) return false;
    if (depth > MAX_POLICY_DEPTH || active.has(schema) || ++work > MAX_POLICY_WORK) return true;
    active.add(schema);
    let found: boolean;
    if ('anyOf' in schema) found = schema.anyOf.some(branch => visit(branch, depth + 1));
    else if (schema.type === 'array') found = visit(schema.items, depth + 1);
    else if (schema.type !== 'object') found = false;
    else found = (typeof schema.additionalProperties === 'object' && visit(schema.additionalProperties, depth + 1))
      || Object.entries(schema.properties).some(([key, child]) => navigationProperty.test(key) || urlProperty.test(key) || visit(child, depth + 1));
    active.delete(schema);
    if (!found) clean.add(schema);
    return found;
  };
  return visit(root, 0);
}

/** An open map's keys come from content, so a URL- or navigation-named map key is refused by value. */
function mapCarriesUrlKey(root: LyraGenSchema, rootValue: unknown): boolean {
  if (rootValue === null || typeof rootValue !== 'object') return false;
  let work = 0;
  const visit = (schema: LyraGenSchema, value: unknown, depth: number, branches: number): boolean => {
    if (value === null || typeof value !== 'object') return false;
    // Past the inspection bounds the value is refused rather than assumed clean.
    if (depth > MAX_POLICY_DEPTH || branches > MAX_POLICY_DEPTH || ++work > MAX_MAP_WORK) return true;
    // Alternatives describe the same value, so they do not consume value depth.
    if ('anyOf' in schema) return schema.anyOf.some(branch => visit(branch, value, depth, branches + 1));
    if (schema.type === 'array') return Array.isArray(value) && value.some(item => visit(schema.items, item, depth + 1, 0));
    if (schema.type !== 'object' || Array.isArray(value)) return false;
    const extra = typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined;
    return Object.entries(value).some(([key, item]) => {
      const declared = Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
      if (!declared && extra && (navigationProperty.test(key) || urlProperty.test(key))) return true;
      const child = declared ?? extra;
      return child !== undefined && visit(child, item, depth + 1, 0);
    });
  };
  return visit(root, rootValue, 0, 0);
}

/** Reject undeclared or ambiguous sinks while constructing trusted catalog metadata. */
export function assertComponentContentPolicy(component: LyraGenComponent): void {
  if (component.fieldPurpose !== undefined && !purposes.includes(component.fieldPurpose)) throw new TypeError('Unknown field purpose.');
  for (const [key, schema] of Object.entries(component.properties)) {
    if (navigationProperty.test(key)) throw new TypeError('Direct navigation properties require a host action instead of a catalog sink.');
    if (urlProperty.test(key) && !Object.hasOwn(component.urlSinks ?? {}, key)) throw new TypeError(`URL property requires an explicit sink policy: ${key}`);
    if (hasNestedUrlSchema(schema)) throw new TypeError('Nested URL properties are outside the supported sink profile.');
  }
  for (const [key, sink] of Object.entries(component.urlSinks ?? {})) {
    const schema = Object.hasOwn(component.properties, key) ? component.properties[key] : undefined;
    // A reviewed-URL sink may be supplied only by the trusted adapter, so it has no generated property.
    const hostOnly = !schema && sink.urls !== undefined && component.hostProperties?.includes(key) === true;
    if ((!hostOnly && (!schema || !('type' in schema) || schema.type !== 'string')) || sink.kind !== 'media' || !validSink(sink) || /srcset/iu.test(key)) throw new TypeError(`Invalid media sink policy: ${key}`);
    if (Object.hasOwn(component.bindings ?? {}, key)) throw new TypeError('URL sinks cannot be state bindings.');
  }
}

/** Validate final property values too: trusted adapters must not accidentally bypass sink policy. */
export function validateContentProperties(props: Readonly<Record<string, unknown>>, component: LyraGenComponent): readonly LyraGenDiagnostic[] {
  const issues: LyraGenDiagnostic[] = [];
  const hint = hintedPurpose(props);
  if (hint && component.fieldPurpose !== hint) issues.push(diagnostic('content.field', '/props', 'Sensitive control hints require the matching declared field purpose.'));
  for (const [key, value] of Object.entries(props)) {
    const path = `/props/${pointerSegment(key)}`;
    const sink = Object.hasOwn(component.urlSinks ?? {}, key) ? component.urlSinks![key] : undefined;
    const schema = Object.hasOwn(component.properties, key) ? component.properties[key] : undefined;
    if (schema && (hasNestedUrlSchema(schema) || (!component.displayData?.includes(key) && mapCarriesUrlKey(schema, value)))) issues.push(diagnostic('content.url-profile', path, 'Nested URL properties are outside the supported sink profile.'));
    if (navigationProperty.test(key)) issues.push(diagnostic('content.navigation', path, 'Navigation requires an explicitly authorized host action.'));
    else if (sink || urlProperty.test(key)) {
      if (!sink || sink.kind !== 'media' || /srcset/iu.test(key) || !(sink.urls?.includes(value as string) || validateNavigationDestination(value, sink).ok)) issues.push(diagnostic('content.url', path, 'Media URL does not satisfy its declared origin policy.'));
    }
  }
  return issues;
}

export function isContentUrlProperty(property: string, component: LyraGenComponent): boolean {
  return navigationProperty.test(property) || urlProperty.test(property) || Object.hasOwn(component.urlSinks ?? {}, property);
}

/** Check host registry shape once; runtime matching still uses the current active catalog. */
export function snapshotFieldPolicy(catalog: LyraGenCatalog): LyraGenFieldPolicy | undefined {
  // One read: the snapshot, not the live definition, is both validated and returned.
  const source: unknown = catalog.fieldPolicy;
  if (!source) return;
  const admitted = snapshotJson(source);
  if (!admitted.ok) throw new TypeError('Field policy must contain bounded plain JSON.');
  const policy = admitted.value;
  if (policy === null || typeof policy !== 'object' || Array.isArray(policy)) throw new TypeError('Field policy must be a plain object.');
  const { requireApprovedFields, approvedFields } = policy as unknown as LyraGenFieldPolicy;
  if (requireApprovedFields !== undefined && typeof requireApprovedFields !== 'boolean') throw new TypeError('Invalid approved-field requirement.');
  if (approvedFields !== undefined && !Array.isArray(approvedFields)) throw new TypeError('Approved fields must be an array.');
  const scopes = new Set<string>();
  for (const approval of approvedFields ?? []) {
    if (approval === null || typeof approval !== 'object') throw new TypeError('Invalid or duplicate approved field scope.');
    const scope = JSON.stringify([approval.surfaceId, approval.node?.id]);
    if (typeof approval.surfaceId !== 'string' || !approval.surfaceId || !approval.node || typeof approval.node.id !== 'string' || !approval.node.id || !purposes.includes(approval.purpose) || (approval.allowSensitive !== undefined && typeof approval.allowSensitive !== 'boolean') || scopes.has(scope)) throw new TypeError('Invalid or duplicate approved field scope.');
    scopes.add(scope);
  }
  return policy as unknown as LyraGenFieldPolicy;
}

function concretePurpose(node: LyraGenNode, component: LyraGenComponent): LyraGenFieldPurpose | undefined {
  return hintedPurpose(node.props ?? {}) ?? component.fieldPurpose ?? (hasFieldBindings(component) || ['input', 'textarea', 'select'].includes(component.tag) ? 'general' : undefined);
}

/** Model text cannot grant collection authority or change the reviewed presentation of a field. */
export function validateFieldPurpose(node: LyraGenNode, surfaceId: string, catalog: LyraGenCatalog): readonly LyraGenDiagnostic[] {
  const component = Object.hasOwn(catalog.components, node.type) ? catalog.components[node.type] : undefined;
  if (!component) return [];
  const purpose = concretePurpose(node, component);
  if (!purpose) return [];
  const approval = catalog.fieldPolicy?.approvedFields?.find(entry => entry.surfaceId === surfaceId && entry.node.id === node.id);
  const sensitive = purpose !== 'general';
  if (!approval && !sensitive && !catalog.fieldPolicy?.requireApprovedFields) return [];
  if (!approval || approval.purpose !== purpose || (sensitive && approval.allowSensitive !== true) || !jsonEqual(node as unknown as JsonValue, approval.node as unknown as JsonValue)) return [diagnostic('content.field', '', 'Field requires an exact scoped host approval for its collection purpose.')];
  return [];
}
