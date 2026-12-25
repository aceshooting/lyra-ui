import { inheritedAccessibleName, ownAccessibleName } from './accessible-name.js';
import { validateContentProperties } from './content-policy.js';
import type { LyraGenFunctionRegistry } from './functions.js';
import {
  compare,
  countNodes,
  defaultFunctions,
  definitionsIn,
  formatComputed,
  hostOwnedDefaults,
  literalArgument,
  liveNodeTextOf,
  own,
  readsChangedSource,
  type ComputationEntry,
  type LoadState,
  type PreparedNode,
  type RenderPlan,
  type SourceChanges,
} from './gen-view-helpers.js';
import { LYRA_GEN_ISOLATED_TYPE, propertyProblems } from './isolation.js';
import { HARD_LIMIT_VALUES, jsonEqual } from './json-admission.js';
import type { LiveValues } from './live-values.js';
import type { LYRA_GEN_STRINGS } from './localization.js';
import type { QueryRuns } from './query-runs.js';
import { readPointer } from './references.js';
import { assignProperties, elementProperty, type RenderedNode } from './rendered-node.js';
import type { LyraGenSurfaceState } from './runtime.js';
import { escapePointerSegment, snapshotJson, validateSchema } from './schema.js';
import { keepSeriesKey } from './series-key.js';
import type { JsonValue, LyraGenComponent, LyraGenDiagnostic, LyraGenLimits, LyraGenNode, LyraGenResult, LyraGenValueRef } from './types.js';

export interface GenViewPrepareContext {
  readonly ownerDocument: Document;
  readonly nodes: ReadonlyMap<string, RenderedNode>;
  readonly failedNodes: ReadonlyMap<string, LyraGenNode>;
  readonly conditionHidden: WeakSet<HTMLElement>;
  readonly previewNodes: ReadonlySet<string>;
  readonly localState: LyraGenSurfaceState | undefined;
  readonly live: LiveValues;
  readonly liveData: JsonValue;
  readonly queries: QueryRuns;
  readonly functions: LyraGenFunctionRegistry | undefined;
  readonly locale: string;
  readonly resolvedLimits: Readonly<Required<LyraGenLimits>>;
  setItemValues(items: Map<string, JsonValue>): void;
  getItemValue(nodeId: string): JsonValue | undefined;
  setItemValue(nodeId: string, value: JsonValue): void;
  definitionOf(node: LyraGenNode): LyraGenComponent;
  load(definition: LyraGenComponent): LoadState;
  installEvents(record: RenderedNode): void;
  fallbackPart(node: LyraGenNode, loading: LoadState): string;
  message(key: keyof typeof LYRA_GEN_STRINGS): string;
  failNode(node: LyraGenNode, key: keyof typeof LYRA_GEN_STRINGS, diagnose: (nodePath: string) => readonly LyraGenDiagnostic[]): PreparedNode;
  forwardStrings(record: RenderedNode): void;
}

/** The committed node without preparing it again, when none of the sources it reads changed. */
function reusePrepared(
  ctx: GenViewPrepareContext,
  node: LyraGenNode,
  changes: SourceChanges,
  parent?: PreparedNode,
): PreparedNode | undefined {
  const previous = ctx.nodes.get(node.id);
  if (!previous?.ready || previous.node.type !== node.type) return undefined;
  const definition = ctx.definitionOf(node);
  if (previous.definition !== definition) return undefined;
  const loading = ctx.load(definition);
  if (loading.status !== 'ready' || readsChangedSource(node, changes)) return undefined;
  if (ctx.getItemValue(node.id) !== changes.items.get(node.id)) return undefined;
  const ancestorRoles = definition.accessibleName?.fromAncestor;
  const ancestorProperty = definition.accessibleName?.properties?.[0];
  if (ancestorRoles?.length && ancestorProperty && !ownAccessibleName(definition, node)) {
    const inherited = inheritedAccessibleName(parent, ancestorRoles);
    const ancestorSchema = own(definition.properties, ancestorProperty);
    const expected = inherited !== undefined && ancestorSchema && validateSchema(inherited, ancestorSchema, ctx.resolvedLimits).ok ? inherited : undefined;
    if (expected !== previous.preparedInputs?.values[ancestorProperty]) return undefined;
  }
  // Committing re-applies the kept values, so a bound control whose edit the state refused is restored.
  return { record: previous, next: previous, loading, fresh: false, children: [], canAssemble: false };
}

/**
 * Instantiate a repeat template once per keyed item, `room` items at most (`cut` when there are
 * more); ids are `<template id>@<encoded key>`, which no declared id can equal.
 */
function expandRepeat(
  ctx: GenViewPrepareContext,
  node: LyraGenNode,
  template: LyraGenNode,
  room: number,
): { readonly nodes: readonly LyraGenNode[]; readonly cut: boolean } {
  const repeat = node.repeat!;
  const items = ctx.live.acceptItems(
    node.id,
    repeat.from === 'state'
      ? readPointer(ctx.localState?.values ?? {}, repeat.items)
      : node.dataQuery
        ? readPointer(ctx.queries.get(node.id)?.value ?? {}, repeat.items)
        : ctx.live.read(ctx.liveData, repeat.items),
  );
  const limit = Math.min(200, repeat.max ?? 200);
  const seen = new Set<string>();
  const expanded: LyraGenNode[] = [];
  for (const item of items) {
    if (expanded.length >= limit) break;
    const key = readPointer(item, repeat.key);
    if (!key.ok) continue;
    const value = key.value;
    const encoded = typeof value === 'number' && Number.isSafeInteger(value)
      ? `n${value}`
      : typeof value === 'string' && value.length > 0 && value.length <= 64
        ? `s${[...value].map(char => /[A-Za-z0-9.-]/u.test(char) ? char : `_${char.codePointAt(0)!.toString(16).padStart(4, '0')}`).join('')}`
        : undefined;
    if (encoded === undefined || seen.has(encoded)) continue;
    if (expanded.length >= room) return { nodes: expanded, cut: true };
    seen.add(encoded);
    const clone = (child: LyraGenNode): LyraGenNode => {
      const id = `${child.id}@${encoded}`;
      ctx.setItemValue(id, item);
      return { ...child, id, ...(child.children ? { children: child.children.map(clone) } : {}) };
    };
    expanded.push(clone(template));
  }
  return { nodes: expanded, cut: false };
}

export function applyPreparedNode(ctx: GenViewPrepareContext, prepared: PreparedNode): void {
  const { record, next, loading } = prepared;
  Object.assign(record, next);
  const { element, node, definition } = record;
  element.slot = node.slot ?? '';
  if (node.type === LYRA_GEN_ISOLATED_TYPE || (!record.ready && ctx.fallbackPart(node, loading) === 'isolated')) {
    element.setAttribute('part', 'isolated');
    element.setAttribute('role', 'group');
    element.dataset['genType'] = node.type;
    const text = ctx.message('genViewInvalid');
    if (element.textContent !== text) element.textContent = text;
    // The group is named by its own visible text.
    if (element.getAttribute('aria-label') !== text) element.setAttribute('aria-label', text);
    return;
  }
  if (!record.ready) {
    const part = ctx.fallbackPart(node, loading);
    element.setAttribute('part', part);
    element.setAttribute('aria-busy', part === 'loading' ? 'true' : 'false');
    element.textContent = ctx.message(part === 'error' ? 'genViewLoadFailed' : 'genViewLoading');
    if (definition.minimumBlockSize) element.style.minBlockSize = definition.minimumBlockSize;
    return;
  }
  element.dataset['genType'] = node.type;
  // Only a hide this view applied is undone, so a revision dropping `visible` shows the node again.
  if (record.hidden) { element.hidden = true; ctx.conditionHidden.add(element); }
  else if (node.visible || ctx.conditionHidden.has(element)) { element.hidden = false; ctx.conditionHidden.delete(element); }
  const partial = ctx.previewNodes.has(node.id);
  element.part.toggle('partial', partial);
  if (partial) element.setAttribute('aria-busy', 'true');
  else if (element.getAttribute('aria-busy') === 'true' && record.ready) element.removeAttribute('aria-busy');
  const a11y = node.a11y;
  if (a11y?.description) element.setAttribute('aria-description', a11y.description); else element.removeAttribute('aria-description');
  // Never stamp aria-live inside the shadow root; live updates announce through the light-DOM sink.
  element.removeAttribute('aria-live');
  if (a11y?.hidden) element.setAttribute('aria-hidden', 'true'); else element.removeAttribute('aria-hidden');
  const run = node.dataQuery ? ctx.queries.get(node.id) : undefined;
  element.part.toggle('query-pending', run?.status === 'pending');
  element.part.toggle('query-failed', run?.status === 'error');
  assignProperties(record);
  if (record.text && node.text !== undefined) {
    if (record.text.data !== node.text) record.text.data = node.text;
    if (prepared.fresh) element.appendChild(record.text);
  }
  ctx.forwardStrings(record);
}

export function prepareNode(ctx: GenViewPrepareContext, node: LyraGenNode, parent?: PreparedNode): PreparedNode {
  const isolated = node.type === LYRA_GEN_ISOLATED_TYPE;
  const definition = ctx.definitionOf(node);
  const loading = ctx.load(definition);
  const previous = ctx.nodes.get(node.id);
  const ready = loading.status === 'ready' && !ctx.failedNodes.has(node.id);
  const fresh = !previous || previous.node.type !== node.type || previous.definition !== definition || previous.ready !== ready;
  const record: RenderedNode = fresh
    ? { node, definition, element: ctx.ownerDocument.createElement(ready ? definition.tag : 'p'), ready, defaults: new Map(), assigned: new Set() }
    : previous;
  if (fresh) {
    record.element.dataset['genId'] = node.id;
    if (ready && node.type === 'board' && definition.tag === 'div') {
      record.childMount = ctx.ownerDocument.createElement('div');
      record.childMount.setAttribute('data-gen-board-grid', '');
      record.element.appendChild(record.childMount);
    }
    if (ready && !isolated) ctx.installEvents(record);
  }
  const next: RenderedNode = {
    ...record,
    node,
    defaults: new Map(record.defaults),
    assigned: new Set(record.assigned),
    ...(record.initialApplied ? { initialApplied: new Map(record.initialApplied) } : {}),
  };
  const prepared: PreparedNode = { record, next, loading, fresh, children: [], canAssemble: fresh };
  if (isolated) {
    if (fresh || record.element.textContent !== ctx.message('genViewInvalid')) applyPreparedNode(ctx, prepared);
    return prepared;
  }
  if (!ready) {
    // A retried load turns a failure placeholder back into a loading one.
    if (fresh || record.element.getAttribute('part') !== ctx.fallbackPart(node, loading)) applyPreparedNode(ctx, prepared);
    return prepared;
  }
  const target = record.element as unknown as Record<string, unknown>;
  const values: Record<string, JsonValue> = { ...definition.defaults, ...node.props, ...hostOwnedDefaults(definition) };
  for (const propertyName of Object.keys(node.bindings ?? {})) if (!next.defaults.has(propertyName)) next.defaults.set(propertyName, target[elementProperty(definition, propertyName)]);
  for (const [propertyName, pointer] of Object.entries(node.bindings ?? {})) {
    const value = readPointer(ctx.localState?.values ?? {}, pointer);
    if (value.ok) values[propertyName] = value.value;
    else if (!Object.hasOwn(values, propertyName)) {
      const fallback = snapshotJson(next.defaults.get(propertyName), ctx.resolvedLimits);
      if (fallback.ok) values[propertyName] = fallback.value;
    }
  }
  // A read value replaces the generated property only while it exists and satisfies the property schema.
  for (const [propertyName, pointer] of Object.entries(node.reads ?? {})) {
    const value = readPointer(ctx.localState?.values ?? {}, pointer);
    const schema = own(definition.properties, propertyName);
    if (value.ok && schema && validateSchema(value.value, schema, ctx.resolvedLimits).ok) values[propertyName] = value.value;
  }
  const item = ctx.getItemValue(node.id);
  if (item !== undefined) {
    for (const [propertyName, pointer] of Object.entries(node.itemReads ?? {})) {
      const value = readPointer(item, pointer);
      const schema = own(definition.properties, propertyName);
      if (value.ok && schema && validateSchema(value.value, schema, ctx.resolvedLimits).ok) values[propertyName] = value.value;
    }
  }
  const queryRun = node.dataQuery ? ctx.queries.get(node.id) : undefined;
  const readLive = (pointer: string): LyraGenResult<JsonValue> =>
    node.dataQuery ? readPointer(queryRun?.value ?? {}, pointer) : ctx.live.read(ctx.liveData, pointer);
  // Admitted live values are frozen, so one that passed its schema here is not validated again below.
  let validated: Map<string, JsonValue> | undefined;
  for (const [propertyName, pointer] of Object.entries(node.liveReads ?? {})) {
    const schema = own(definition.properties, propertyName);
    const value = schema && ctx.live.accept(node.id, propertyName, readLive(pointer), schema);
    if (value === undefined) continue;
    values[propertyName] = value;
    (validated ??= new Map()).set(propertyName, value);
  }
  const resolve = (ref: LyraGenValueRef): JsonValue | undefined => {
    if (ref.source === 'item' && item === undefined) return undefined;
    const read = ref.source === 'state'
      ? readPointer(ctx.localState?.values ?? {}, ref.pointer)
      : ref.source === 'item'
        ? readPointer(item!, ref.pointer)
        : readLive(ref.pointer);
    return read.ok ? read.value : undefined;
  };
  next.hidden = node.visible ? !compare(resolve(node.visible), node.visible) : false;
  const nameProperty = node.a11y?.label !== undefined ? definition.accessibleName?.properties?.[0] : undefined;
  if (nameProperty && (values[nameProperty] === undefined || values[nameProperty] === '')) values[nameProperty] = node.a11y!.label!;
  // A role that takes its name from a labelled ancestor (a panel title) gets it unless the node named itself.
  const ancestorRoles = definition.accessibleName?.fromAncestor;
  const ancestorProperty = definition.accessibleName?.properties?.[0];
  if (ancestorRoles?.length && ancestorProperty && (values[ancestorProperty] === undefined || values[ancestorProperty] === '') && !ownAccessibleName(definition, node)) {
    const inherited = inheritedAccessibleName(parent, ancestorRoles);
    const ancestorSchema = own(definition.properties, ancestorProperty);
    if (inherited !== undefined && ancestorSchema && validateSchema(inherited, ancestorSchema, ctx.resolvedLimits).ok) values[ancestorProperty] = inherited;
  }
  if (node.checks?.some(check => !compare(resolve(check), check)) && Object.hasOwn(definition.properties, 'disabled')) values['disabled'] = true;
  for (const [propertyName, computation] of Object.entries(node.computes ?? {})) {
    const arg = computation.arg;
    const single = arg as ComputationEntry;
    const argument: JsonValue | undefined = Array.isArray(arg)
      ? (arg as readonly ComputationEntry[]).map(entry => literalArgument(entry) ? entry.value : resolve(entry) ?? null)
      : literalArgument(single)
        ? single.value
        : resolve(single);
    if (argument === undefined) continue;
    const result = (ctx.functions ?? defaultFunctions).call({ name: computation.fn, arguments: argument, locale: ctx.locale }, HARD_LIMIT_VALUES);
    const schema = own(definition.properties, propertyName);
    const shown = result.ok && computation.format && typeof result.value === 'number'
      ? formatComputed(computation.format, result.value, ctx.locale)
      : result.ok
        ? result.value
        : undefined;
    if (shown !== undefined && schema && validateSchema(shown, schema, ctx.resolvedLimits).ok) values[propertyName] = shown;
  }
  // Host-owned values always win, over reads, live data, item data and computes as well as props.
  Object.assign(values, hostOwnedDefaults(definition));
  // Several datasets always keep the legend that tells them apart.
  Object.assign(values, keepSeriesKey(definition, values));
  const locale = ctx.locale;
  if (next.preparedInputs?.locale !== locale || !jsonEqual(next.preparedInputs.values, values)) {
    for (const [propertyName, value] of Object.entries(values)) {
      if (validated?.has(propertyName) && validated.get(propertyName) === value) continue;
      const schema = own(definition.properties, propertyName);
      if (!schema || !validateSchema(value, schema, ctx.resolvedLimits).ok) {
        return ctx.failNode(node, 'genViewInvalidState', at => [{
          code: 'state.schema',
          path: `${at}/props/${escapePointerSegment(propertyName)}`,
          message: ctx.message('genViewInvalidState'),
          severity: 'error',
        }]);
      }
    }
    // Cross-field checks run on the values this node renders, which state, live data or computes may supply.
    const problems = propertyProblems(definition, values);
    if (problems.length) {
      return ctx.failNode(node, 'genViewLoadFailed', at => problems.map(problem => ({
        code: 'props.invalid',
        path: `${at}/props${problem.path}`,
        message: problem.message,
        severity: 'error' as const,
        ...(problem.hint ? { hint: problem.hint } : {}),
      })));
    }
    try {
      const adapted = definition.prepareProperties ? definition.prepareProperties(Object.freeze(values), { locale }) : values;
      next.prepared = Object.freeze({ ...adapted });
      const diagnostics = validateContentProperties(next.prepared, definition);
      if (diagnostics.length) return ctx.failNode(node, 'genViewInvalidState', at => diagnostics.map(diagnostic => ({ ...diagnostic, path: at + diagnostic.path })));
      next.preparedInputs = { locale, values };
    } catch {
      return ctx.failNode(node, 'genViewLoadFailed', at => [{
        code: 'component.properties',
        path: `${at}/props`,
        message: ctx.message('genViewLoadFailed'),
        severity: 'error',
        hint: 'The component rejected these property values; check that they agree with each other.',
      }]);
    }
  }
  if (node.text !== undefined) next.text ??= ctx.ownerDocument.createTextNode(node.text);
  if (fresh) applyPreparedNode(ctx, prepared);
  return prepared;
}

export function* prepareTree(ctx: GenViewPrepareContext, root: LyraGenNode, changes?: SourceChanges): Generator<void, RenderPlan> {
  const records = new Map<string, RenderedNode>();
  const ordered: PreparedNode[] = [];
  const items = new Map<string, JsonValue>();
  ctx.setItemValues(items);
  // Every module the view needs starts loading now, not only once the component around it has rendered.
  if (!changes) for (const definition of definitionsIn(root, node => ctx.definitionOf(node))) ctx.load(definition);
  const pending: { nodes: readonly LyraGenNode[]; index: number; parent?: PreparedNode }[] = [{ nodes: [root], index: 0 }];
  // Validation counted every declared node, each repeat template once. Further items use what is left.
  let spare: number | undefined;
  let cut: LyraGenNode | undefined;
  while (pending.length) {
    const entry = pending[pending.length - 1]!;
    if (entry.index === entry.nodes.length) { pending.pop(); continue; }
    const node = entry.nodes[entry.index++]!;
    const prepared = (changes && reusePrepared(ctx, node, changes, entry.parent)) ?? prepareNode(ctx, node, entry.parent);
    prepared.parent = entry.parent;
    entry.parent?.children.push(prepared);
    ordered.push(prepared);
    records.set(node.id, prepared.record);
    let children = node.children;
    if (node.repeat && children?.[0]) {
      const size = countNodes(children[0]);
      spare ??= ctx.resolvedLimits.maxComponents - countNodes(root);
      const expanded = expandRepeat(ctx, node, children[0], 1 + Math.floor(spare / size));
      spare -= (expanded.nodes.length - 1) * size;
      if (expanded.cut) cut ??= node;
      children = expanded.nodes;
    }
    if (prepared.next.ready && children?.length) pending.push({ nodes: children, index: 0, parent: prepared });
    yield;
  }
  const commits: PreparedNode[] = [];
  for (let index = ordered.length - 1; index >= 0; index--) {
    const prepared = ordered[index]!;
    if (prepared.canAssemble) {
      for (const child of prepared.children) {
        (prepared.next.childMount ?? prepared.next.element).appendChild(child.next.element);
        yield;
      }
    } else {
      commits.push(prepared);
      if (prepared.parent) prepared.parent.canAssemble = false;
    }
    yield;
  }
  return { root: ordered[0]!, records, commits, items, cut };
}

/**
 * Forward updates to nodes carrying `a11y.live` through the host's light-DOM announcement sink.
 * Initial mount of a surface stays silent; later changes announce only changed non-empty text.
 */
export function announceLiveNodes(
  root: PreparedNode,
  previousTexts: Map<string, string>,
  surfaceMounted: boolean,
  announce: (text: string, politeness: 'polite' | 'assertive') => void,
): void {
  const seen = new Map<string, string>();
  const pending: PreparedNode[] = [root];
  while (pending.length) {
    const current = pending.pop()!;
    const { record } = current;
    if (record.ready && record.node.type !== LYRA_GEN_ISOLATED_TYPE) {
      const live = record.node.a11y?.live as string | undefined;
      if (live === 'polite' || live === 'assertive') {
        const text = liveNodeTextOf(record);
        const previous = previousTexts.get(record.node.id);
        seen.set(record.node.id, text);
        if (surfaceMounted && text !== '' && text !== previous) {
          announce(text, live);
        }
      }
      for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]!);
    }
  }
  previousTexts.clear();
  for (const [id, text] of seen) previousTexts.set(id, text);
}

export async function settleChild(element: HTMLElement, signal: AbortSignal): Promise<void> {
  const child = element as HTMLElement & { readonly updateComplete?: Promise<unknown>; readonly isUpdatePending?: boolean };
  for (let cycle = 0; cycle < 32 && !signal.aborted; cycle++) {
    const pending = child.updateComplete;
    if (!pending || typeof pending.then !== 'function') return;
    let abort: () => void = () => {};
    const interrupted = new Promise<void>(resolve => { abort = resolve; signal.addEventListener('abort', abort, { once: true }); });
    let result: unknown;
    try { result = await Promise.race([pending, interrupted]); }
    finally { signal.removeEventListener('abort', abort); }
    if (signal.aborted || (result !== false && child.isUpdatePending !== true)) return;
  }
  if (!signal.aborted) throw new Error('Child update did not settle within the render budget.');
}
