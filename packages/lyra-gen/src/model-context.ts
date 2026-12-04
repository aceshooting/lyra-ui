import { failure } from './json-bytes.js';
import { parsePointer } from './references.js';
import { snapshotJson } from './schema.js';
import type { LyraGenSurfaceState, LyraGenViewStateSource } from './runtime.js';
import type { JsonValue, LyraGenCatalog, LyraGenFieldPurpose, LyraGenNode, LyraGenResult, LyraGenView } from './types.js';

/** Marker that replaces a value the model must not see but whose existence is useful context. */
export const MODEL_CONTEXT_REDACTED = '[redacted]';
const DEFAULT_MAX_BYTES = 16384;
const MIN_MAX_BYTES = 512;
const DEFAULT_MAX_NODES = 200;
const DEFAULT_MAX_STRING = 200;
const SENSITIVE: readonly LyraGenFieldPurpose[] = ['password', 'one-time-code', 'payment-card', 'secret'];
const LABEL_PROPS: readonly string[] = ['label', 'heading', 'caption', 'title', 'ariaLabel', 'aria-label', 'name'];
const SENSITIVE_AUTOCOMPLETE = /^(?:one-time-code|current-password|new-password|cc-.*)$/u;

export interface LyraGenModelContextOptions {
  /** Catalog that admitted the view; its `fieldPurpose` declarations decide which state paths are always redacted. */
  readonly catalog?: LyraGenCatalog;
  /** JSON Pointers into state, selection and live data that are never emitted, including everything beneath them. */
  readonly private?: readonly string[];
  /** Host-owned selection or filter state. */
  readonly selection?: JsonValue;
  /** Host-owned summary of live data (small aggregates, not raw rows). */
  readonly liveData?: JsonValue;
  /** UTF-8 byte ceiling of the serialized context; default 16384, minimum 512. */
  readonly maxBytes?: number;
  readonly maxNodes?: number;
  readonly maxStringLength?: number;
}
export interface LyraGenModelContextNode {
  readonly id: string;
  readonly type: string;
  readonly label?: string;
  readonly children?: readonly string[];
}
export interface LyraGenModelContext {
  readonly surfaceId: string;
  readonly revision: number;
  readonly nodes?: readonly LyraGenModelContextNode[];
  readonly values?: JsonValue;
  readonly dirty?: readonly string[];
  readonly selection?: JsonValue;
  readonly liveData?: JsonValue;
  readonly truncated?: true;
}

interface Trie { kind?: 'private' | 'sensitive'; readonly children: Map<string, Trie> }
const newTrie = (): Trie => ({ children: new Map() });
const addPath = (root: Trie, segments: readonly string[], kind: 'private' | 'sensitive'): void => {
  let at = root;
  for (const segment of segments) {
    let next = at.children.get(segment);
    if (!next) { next = newTrie(); at.children.set(segment, next); }
    at = next;
  }
  if (kind === 'private' || at.kind === undefined) at.kind = kind;
};
const isRecord = (value: JsonValue | undefined): value is { readonly [key: string]: JsonValue } => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Remove private values (omitted) and mask sensitive ones; any path that is exactly or beneath a rule is covered. */
function redact(value: JsonValue, trie: Trie | undefined): JsonValue | undefined {
  if (!trie) return value;
  if (trie.kind === 'private') return undefined;
  if (trie.kind === 'sensitive') return MODEL_CONTEXT_REDACTED;
  if (Array.isArray(value)) return value.map((item, index) => redact(item, trie.children.get(String(index))) ?? null);
  if (isRecord(value)) {
    const out: Record<string, JsonValue> = {};
    for (const key of Object.keys(value)) {
      const next = redact(value[key]!, trie.children.get(key));
      if (next !== undefined) out[key] = next;
    }
    return out;
  }
  return value;
}
/** True when the pointer is covered by (equal to or beneath) a rule, or is an ancestor of a private rule's path that must not be named. */
function covered(trie: Trie, segments: readonly string[]): boolean {
  let at = trie;
  for (const segment of segments) {
    if (at.kind) return true;
    const next = at.children.get(segment);
    if (!next) return false;
    at = next;
  }
  return at.kind !== undefined;
}
const clip = (text: string, cap: number): string => {
  if (text.length <= cap) return text;
  let end = Math.max(0, cap - 1);
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return `${text.slice(0, end)}…`;
};
function limitValue(value: JsonValue, depth: number, cap: number): JsonValue {
  if (typeof value === 'string') return clip(value, cap);
  if (value === null || typeof value !== 'object') return value;
  if (depth <= 0) return Array.isArray(value) ? [] : {};
  if (Array.isArray(value)) return value.slice(0, 50).map(item => limitValue(item, depth - 1, cap));
  const out: Record<string, JsonValue> = {};
  for (const key of Object.keys(value).sort().slice(0, 50)) out[clip(key, 64)] = limitValue((value as Record<string, JsonValue>)[key]!, depth - 1, cap);
  return out;
}
const sortKeys = (value: JsonValue): JsonValue => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, JsonValue> = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys((value as Record<string, JsonValue>)[key]!);
    return out;
  }
  return value;
};
const byteLength = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

function sensitiveNode(node: LyraGenNode, catalog: LyraGenCatalog | undefined): boolean {
  const purpose = catalog && Object.hasOwn(catalog.components, node.type) ? catalog.components[node.type]!.fieldPurpose : undefined;
  if (purpose && SENSITIVE.includes(purpose)) return true;
  const props = node.props ?? {};
  const type = props['type'];
  const autocomplete = props['autocomplete'];
  return type === 'password' || (typeof autocomplete === 'string' && autocomplete.split(/\s+/u).some(token => SENSITIVE_AUTOCOMPLETE.test(token)));
}
function outline(view: LyraGenView, catalog: LyraGenCatalog | undefined, sensitiveIds: Set<string>): { readonly all: readonly LyraGenModelContextNode[]; readonly sensitive: ReadonlySet<string> } {
  const out: LyraGenModelContextNode[] = [];
  const queue: LyraGenNode[] = [view.root];
  const seen = new Set<string>();
  for (let at = 0; at < queue.length; at++) {
    const node = queue[at]!;
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    const sensitive = sensitiveNode(node, catalog);
    if (sensitive) sensitiveIds.add(node.id);
    const bound = new Set(Object.keys(node.bindings ?? {}));
    let label: string | undefined;
    if (!sensitive) {
      for (const name of LABEL_PROPS) {
        const candidate = node.props?.[name];
        if (typeof candidate === 'string' && candidate !== '' && !bound.has(name)) { label = candidate; break; }
      }
      if (label === undefined && typeof node.text === 'string' && node.text !== '') label = node.text;
    }
    const children = (node.children ?? []).map(child => child.id);
    out.push({ id: node.id, type: node.type, ...(label === undefined ? {} : { label }), ...(children.length ? { children } : {}) });
    queue.push(...(node.children ?? []));
  }
  return { all: out, sensitive: sensitiveIds };
}

/**
 * Serialize what the user currently sees and has edited into a bounded, deterministic plain-JSON object for the next model turn.
 * Private pointers and state owned by password, one-time-code, payment-card and secret fields never appear; the result is
 * frozen, validated by `snapshotJson()` and at most `maxBytes` UTF-8 bytes (parts are dropped, least relevant first, with `truncated: true`).
 */
export function createModelContext(view: LyraGenView, state: LyraGenSurfaceState, options?: LyraGenModelContextOptions): LyraGenResult<LyraGenModelContext>;
/**
 * Describe the accepted view of a source, such as an `lr-gen-view` element, with its current state;
 * `options.catalog` defaults to the source's catalog. Fails with `model-context.state` while the
 * source has no accepted view.
 */
export function createModelContext(source: LyraGenViewStateSource, options?: LyraGenModelContextOptions): LyraGenResult<LyraGenModelContext>;
export function createModelContext(input: LyraGenView | LyraGenViewStateSource, second?: LyraGenSurfaceState | LyraGenModelContextOptions, third: LyraGenModelContextOptions = {}): LyraGenResult<LyraGenModelContext> {
  if (!('acceptedView' in input)) return describe(input, second as LyraGenSurfaceState, third);
  const view = input.acceptedView, state = input.surfaceState;
  if (!view || !state) return failure('model-context.state', 'The source has no accepted view and state.');
  const options = (second as LyraGenModelContextOptions | undefined) ?? {};
  const catalog = options.catalog ?? input.catalog;
  return describe(view, state, catalog === undefined ? options : { ...options, catalog });
}

function describe(view: LyraGenView, state: LyraGenSurfaceState, options: LyraGenModelContextOptions): LyraGenResult<LyraGenModelContext> {
  const maxBytes = Math.max(MIN_MAX_BYTES, Number.isFinite(options.maxBytes) ? Math.floor(options.maxBytes!) : DEFAULT_MAX_BYTES);
  const maxNodes = Math.max(1, Number.isFinite(options.maxNodes) ? Math.floor(options.maxNodes!) : DEFAULT_MAX_NODES);
  const cap = Math.max(8, Number.isFinite(options.maxStringLength) ? Math.floor(options.maxStringLength!) : DEFAULT_MAX_STRING);
  if (state.surfaceId !== view.surfaceId) return failure('model-context.surface', 'The state belongs to a different surface than the view.');

  const rules = newTrie();
  for (const pointer of options.private ?? []) {
    const parsed = typeof pointer === 'string' ? parsePointer(pointer) : undefined;
    if (!parsed?.ok) return failure('model-context.private', 'Private paths must be valid JSON Pointers.');
    addPath(rules, parsed.value, 'private');
  }
  const sensitiveIds = new Set<string>();
  const { all } = outline(view, options.catalog, sensitiveIds);
  for (const [pointer, owner] of Object.entries(state.owners)) {
    if (!sensitiveIds.has(owner.nodeId)) continue;
    const parsed = parsePointer(pointer);
    if (parsed.ok) addPath(rules, parsed.value, 'sensitive');
  }

  const redactedValues = redact(state.values, rules) ?? {};
  const dirtyAll = [...state.dirty].filter(pointer => {
    const parsed = parsePointer(pointer);
    return parsed.ok && !covered(rules, parsed.value);
  }).sort();
  const selection = options.selection === undefined ? undefined : sortKeys(options.selection);
  const liveData = options.liveData === undefined ? undefined : sortKeys(redact(sortKeys(options.liveData), rules) ?? {});

  const build = (plan: { nodes: number; depth: number; strings: number; values: boolean; dirty: number; selection: boolean; live: boolean; truncated: boolean }): Record<string, unknown> => {
    const kept = all.slice(0, plan.nodes);
    const ids = new Set(kept.map(node => node.id));
    const nodes = kept.map(node => ({
      id: clip(node.id, 128), type: clip(node.type, 64),
      ...(node.label === undefined ? {} : { label: clip(node.label, plan.strings) }),
      ...(node.children ? (() => { const present = node.children.filter(child => ids.has(child)).map(child => clip(child, 128)); return present.length ? { children: present } : {}; })() : {})
    }));
    return {
      surfaceId: clip(view.surfaceId, 128), revision: view.revision, nodes,
      ...(plan.values ? { values: limitValue(sortKeys(redactedValues), plan.depth, plan.strings) } : {}),
      dirty: dirtyAll.slice(0, plan.dirty).map(pointer => clip(pointer, 256)),
      ...(plan.selection && selection !== undefined ? { selection: limitValue(selection, plan.depth, plan.strings) } : {}),
      ...(plan.live && liveData !== undefined ? { liveData: limitValue(liveData, plan.depth, plan.strings) } : {}),
      ...(plan.truncated ? { truncated: true } : {})
    };
  };
  const nodeCount = Math.min(all.length, maxNodes);
  const base = { nodes: nodeCount, depth: 8, strings: cap, values: true, dirty: dirtyAll.length, selection: true, live: true };
  const plans: (typeof base & { truncated: boolean })[] = [];
  const wasLimited = nodeCount < all.length;
  plans.push({ ...base, truncated: wasLimited });
  plans.push({ ...base, live: false, truncated: true });
  plans.push({ ...base, live: false, selection: false, truncated: true });
  plans.push({ ...base, live: false, selection: false, depth: 3, strings: Math.min(cap, 64), truncated: true });
  for (let nodes = Math.floor(nodeCount / 2); nodes >= 1; nodes = Math.floor(nodes / 2)) plans.push({ ...base, nodes, live: false, selection: false, depth: 2, strings: Math.min(cap, 48), truncated: true });
  plans.push({ ...base, nodes: 1, live: false, selection: false, values: false, dirty: 16, strings: 32, truncated: true });
  plans.push({ ...base, nodes: 0, live: false, selection: false, values: false, dirty: 0, strings: 32, truncated: true });

  let chosen: Record<string, unknown> = { surfaceId: clip(view.surfaceId, 64), revision: view.revision, truncated: true };
  for (const plan of plans) {
    const candidate = build(plan);
    if (byteLength(candidate) <= maxBytes) { chosen = candidate; break; }
  }
  const snap = snapshotJson(chosen);
  if (!snap.ok) return snap;
  return { ok: true, value: snap.value as unknown as LyraGenModelContext, diagnostics: [] };
}

const SAFE_TOKEN = /^[A-Za-z0-9_.:/~-]{1,256}$/u;
/** JSON text that cannot carry markup or line separators into a prompt. */
const json = (value: unknown): string => (JSON.stringify(value) ?? 'null').replace(/[<>&\u2028\u2029]/gu, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
/** An identifier or path as plain text when it is plain, otherwise as an escaped JSON string, so it can never open a new line. */
const token = (value: unknown): string => typeof value === 'string' && SAFE_TOKEN.test(value) ? value : json(typeof value === 'string' ? value : String(value));

/**
 * Compact, deterministic text block for a prompt; each line is plain data, never instructions.
 * Ids, types, the surface id and edited paths are written bare only when they are made of letters,
 * digits and `_ . : / ~ -`; anything else (spaces, newlines, quotes, markup) is written as an escaped
 * JSON string, and `<`, `>` and `&` never appear raw in any line.
 */
export function toPromptText(context: LyraGenModelContext): string {
  const lines = [`surface ${token(context.surfaceId)} revision ${Number.isFinite(context.revision) ? context.revision : 0}${context.truncated ? ' (truncated)' : ''}`];
  for (const node of context.nodes ?? []) lines.push(`node ${token(node.id)} ${token(node.type)}${node.label === undefined ? '' : ` ${json(node.label)}`}${node.children ? ` > ${node.children.map(token).join(',')}` : ''}`);
  if (context.values !== undefined) lines.push(`values ${json(context.values)}`);
  if (context.dirty?.length) lines.push(`edited ${context.dirty.map(token).join(' ')}`);
  if (context.selection !== undefined) lines.push(`selection ${json(context.selection)}`);
  if (context.liveData !== undefined) lines.push(`live ${json(context.liveData)}`);
  return lines.join('\n');
}

export interface LyraGenParseModelContextOptions {
  /**
   * The server's trusted view: the context must name its surface and revision, and every node must exist with the same type and children.
   * Pass the accepted view (`validateView(...).value`); the `storable` form of a `keepDefective` result is accepted too, because a node the browser reports as an isolation marker matches the same id there.
   */
  readonly view?: LyraGenView;
  /** With `view`, `fieldPurpose` declarations redact `values` owned by password, one-time-code, payment-card and secret fields. */
  readonly catalog?: LyraGenCatalog;
  /** JSON Pointers whose values are removed from `values`, `selection` and `liveData`, and which are dropped from `dirty`. */
  readonly private?: readonly string[];
  /** UTF-8 byte ceiling of the serialized input; default 16384, minimum 512. */
  readonly maxBytes?: number;
  readonly maxNodes?: number;
}
const CONTEXT_KEYS: readonly string[] = ['surfaceId', 'revision', 'nodes', 'values', 'dirty', 'selection', 'liveData', 'truncated'];
/** Reserved type of an isolation marker (`LYRA_GEN_ISOLATED_TYPE`; kept local so this module stays free of the validator). */
const ISOLATED_TYPE = 'lyra-gen:isolated';
const NODE_KEYS: readonly string[] = ['id', 'type', 'label', 'children'];
const ID_TEXT = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u;

/**
 * Validate a model context that arrived from an untrusted client (for example a browser's
 * `createModelContext()` result) before it reaches `toPromptText()`. The input must be bounded plain
 * JSON of at most `maxBytes`, carry only known members of the right shape, use well-formed ids and
 * JSON Pointers, and, with `view`, agree with that view. A violation fails with `model-context.*`
 * diagnostics; on success the returned context is a rebuilt, frozen copy (`private` and sensitive
 * state removed), never the caller's object.
 */
export function parseModelContext(input: unknown, options: LyraGenParseModelContextOptions = {}): LyraGenResult<LyraGenModelContext> {
  const maxBytes = Math.max(MIN_MAX_BYTES, Number.isFinite(options.maxBytes) ? Math.floor(options.maxBytes!) : DEFAULT_MAX_BYTES);
  const maxNodes = Math.max(1, Number.isFinite(options.maxNodes) ? Math.floor(options.maxNodes!) : DEFAULT_MAX_NODES);
  const snap = snapshotJson(input, { maxBytes: Math.min(maxBytes, 1_048_576), maxDepth: 16 });
  if (!snap.ok) return snap;
  if (byteLength(snap.value) > maxBytes) return failure('model-context.size', `The model context is larger than ${maxBytes} bytes.`);
  const raw = snap.value;
  if (!isRecord(raw)) return failure('model-context.shape', 'The model context must be an object.');
  const unknownKey = Object.keys(raw).find(key => !CONTEXT_KEYS.includes(key));
  if (unknownKey !== undefined) return failure('model-context.shape', `Unknown model context member ${JSON.stringify(clip(unknownKey, 32))}.`);
  const { surfaceId, revision } = raw;
  if (typeof surfaceId !== 'string' || !ID_TEXT.test(surfaceId)) return failure('model-context.surface', 'surfaceId must be a well-formed identifier.');
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) return failure('model-context.revision', 'revision must be a non-negative integer.');
  const view = options.view;
  if (view && (view.surfaceId !== surfaceId || view.revision !== revision)) return failure('model-context.surface', 'The context belongs to a different surface or revision than the view.');

  const rules = newTrie();
  for (const pointer of options.private ?? []) {
    const parsed = typeof pointer === 'string' ? parsePointer(pointer) : undefined;
    if (!parsed?.ok) return failure('model-context.private', 'Private paths must be valid JSON Pointers.');
    addPath(rules, parsed.value, 'private');
  }
  const known = new Map<string, LyraGenModelContextNode>();
  if (view) {
    const sensitiveIds = new Set<string>();
    const queue: LyraGenNode[] = [view.root];
    for (let at = 0; at < queue.length; at++) {
      const node = queue[at]!;
      if (sensitiveNode(node, options.catalog)) sensitiveIds.add(node.id);
      known.set(node.id, { id: node.id, type: node.type, ...(node.children?.length ? { children: node.children.map(child => child.id) } : {}) });
      queue.push(...(node.children ?? []));
    }
    for (const node of queue) {
      if (!sensitiveIds.has(node.id)) continue;
      for (const pointer of Object.values(node.bindings ?? {})) {
        const parsed = typeof pointer === 'string' ? parsePointer(pointer) : undefined;
        if (parsed?.ok) addPath(rules, parsed.value, 'sensitive');
      }
    }
  }

  const out: Record<string, JsonValue> = { surfaceId, revision };
  if (raw['nodes'] !== undefined) {
    const nodes = raw['nodes'];
    if (!Array.isArray(nodes) || nodes.length > maxNodes) return failure('model-context.nodes', `nodes must be an array of at most ${maxNodes} entries.`);
    const seen = new Set<string>();
    const parsed: JsonValue[] = [];
    for (const [index, node] of nodes.entries()) {
      const at = `nodes[${index}]`;
      if (!isRecord(node) || Object.keys(node).some(key => !NODE_KEYS.includes(key))) return failure('model-context.nodes', `${at} must be an object with id, type, label and children only.`);
      const { id, type, label, children } = node;
      if (typeof id !== 'string' || !ID_TEXT.test(id) || seen.has(id)) return failure('model-context.nodes', `${at}.id must be a unique well-formed identifier.`);
      if (typeof type !== 'string' || !/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/u.test(type)) return failure('model-context.nodes', `${at}.type must be a well-formed role name.`);
      if (label !== undefined && (typeof label !== 'string' || label.length > 1000)) return failure('model-context.nodes', `${at}.label must be a string of at most 1000 characters.`);
      if (children !== undefined && (!Array.isArray(children) || children.length > 256 || children.some(child => typeof child !== 'string' || !ID_TEXT.test(child)))) return failure('model-context.nodes', `${at}.children must be an array of well-formed identifiers.`);
      const trusted = known.get(id);
      // The browser reports a contained node as an isolation marker: it matches the same id in the accepted view and in its storable form.
      const marker = type === ISOLATED_TYPE && children === undefined;
      if (view && (!trusted || (!marker && trusted.type !== type) || (children ?? []).some(child => !(trusted.children ?? []).includes(child as string)))) return failure('model-context.nodes', `${at} does not match a node of the view.`);
      seen.add(id);
      parsed.push({ id, type, ...(label === undefined ? {} : { label }), ...(children === undefined ? {} : { children }) });
    }
    out['nodes'] = parsed;
  }
  for (const key of ['values', 'selection', 'liveData'] as const) {
    if (raw[key] === undefined) continue;
    const value = raw[key]!;
    if (key === 'values' && !isRecord(value)) return failure('model-context.values', 'values must be an object.');
    const redacted = redact(value, rules);
    if (redacted !== undefined) out[key] = redacted;
  }
  if (raw['dirty'] !== undefined) {
    const dirty = raw['dirty'];
    if (!Array.isArray(dirty) || dirty.length > 1000) return failure('model-context.dirty', 'dirty must be an array of at most 1000 JSON Pointers.');
    const kept: string[] = [];
    for (const pointer of dirty) {
      const parsed = typeof pointer === 'string' && pointer.length <= 256 ? parsePointer(pointer) : undefined;
      if (!parsed?.ok) return failure('model-context.dirty', 'dirty entries must be JSON Pointers of at most 256 characters.');
      if (!covered(rules, parsed.value)) kept.push(pointer as string);
    }
    out['dirty'] = kept;
  }
  if (raw['truncated'] !== undefined) {
    if (raw['truncated'] !== true) return failure('model-context.shape', 'truncated, when present, must be true.');
    out['truncated'] = true;
  }
  const frozen = snapshotJson(out, { maxBytes: 1_048_576, maxDepth: 16 });
  if (!frozen.ok) return frozen;
  return { ok: true, value: frozen.value as unknown as LyraGenModelContext, diagnostics: [] };
}
