import { applyViewPatch, findNode } from './runtime.js';
import type { LyraGenValidationOptions } from './runtime.js';
import type { LyraGenCatalog, LyraGenDiagnostic, LyraGenNode, LyraGenValidationResult, LyraGenView } from './types.js';

export interface DashboardCopyOptions {
  /** The target catalog: it decides which bindings, reads and actions survive. */
  readonly catalog: LyraGenCatalog;
  /** Existing node of the target view that receives the copy. */
  readonly parentId: string;
  /** Prefix of every copied node id. A collision with the target selects `<prefix>-2`, `-3`, and so on. */
  readonly newIdPrefix: string;
  readonly before?: string;
  readonly after?: string;
  readonly validation?: LyraGenValidationOptions;
}
const PREFIX = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u;
const failure = (code: string, message: string, path = ''): LyraGenValidationResult => ({ ok: false, diagnostics: [{ code, path, message, severity: 'error' } satisfies LyraGenDiagnostic] });

function ids(node: LyraGenNode, into = new Set<string>()): Set<string> {
  into.add(node.id);
  for (const child of node.children ?? []) ids(child, into);
  return into;
}
function pointers(node: LyraGenNode, into = new Set<string>()): Set<string> {
  for (const pointer of Object.values(node.bindings ?? {})) into.add(pointer);
  for (const child of node.children ?? []) pointers(child, into);
  return into;
}
const owned = (pointer: string, bound: ReadonlySet<string>): boolean => { for (const path of bound) if (pointer === path || pointer.startsWith(`${path}/`)) return true; return false; };
/** Whether `pointer` equals, contains or lies inside one of `bound`. */
const overlaps = (pointer: string, bound: ReadonlySet<string>): boolean => { for (const path of bound) if (pointer === path || pointer.startsWith(`${path}/`) || path.startsWith(`${pointer}/`)) return true; return false; };

/**
 * Copy one node subtree of a validated source view into a target view as an atomic patch
 * insertion. Every copied node gets a new id under a collision-free prefix; bindings the target
 * catalog does not declare (or whose state path the target already owns), reads without a bound
 * state path, and actions the target catalog does not define are dropped; the result is
 * validated against the target catalog and returned as the next revision, or as diagnostics.
 */
export function copyDashboardPanel(source: LyraGenView, panelNodeId: string, target: LyraGenView, options: DashboardCopyOptions): LyraGenValidationResult {
  const panel = findNode(source, panelNodeId);
  if (!panel) return failure('copy.source', 'The panel does not exist in the source view.', `/nodes/${panelNodeId}`);
  if (typeof options.newIdPrefix !== 'string' || !PREFIX.test(options.newIdPrefix)) return failure('copy.prefix', 'The id prefix must start with a letter and use letters, digits, underscores or hyphens (at most 64).');
  const existing = ids(target.root);
  const sourceIds = ids(panel);
  let prefix = options.newIdPrefix;
  for (let attempt = 2; attempt < 1000 && [...sourceIds].some(id => existing.has(`${prefix}-${id}`)); attempt++) prefix = `${options.newIdPrefix}-${attempt}`;
  if ([...sourceIds].some(id => existing.has(`${prefix}-${id}`))) return failure('copy.prefix', 'No collision-free id prefix could be found.');
  const taken = pointers(target.root);
  const kept = new Set<string>();
  const adapt = (node: LyraGenNode): LyraGenNode => {
    const component = Object.hasOwn(options.catalog.components, node.type) ? options.catalog.components[node.type] : undefined;
    // One owner per path: a pointer inside or above a taken one would also share state.
    const bindings = Object.fromEntries(Object.entries(node.bindings ?? {}).filter(([key, pointer]) => Object.hasOwn(component?.bindings ?? {}, key) && !overlaps(pointer, taken) && !overlaps(pointer, kept)));
    for (const pointer of Object.values(bindings)) kept.add(pointer);
    const { bindings: _b, reads: _r, liveReads: _l, action: _a, children, ...rest } = node;
    return { ...rest, id: `${prefix}-${node.id}`, ...(Object.keys(bindings).length ? { bindings } : {}), ...(node.reads ? { reads: node.reads } : {}), ...(node.liveReads ? { liveReads: node.liveReads } : {}), ...(node.action ? { action: node.action } : {}), ...(children ? { children: children.map(adapt) } : {}) };
  };
  // Reads, dynamic directives and actions depend on what survived, so settle them after the bindings are known.
  const isOwnedState = (pointer: string): boolean => owned(pointer, kept) || owned(pointer, taken);
  const settle = (node: LyraGenNode, inRepeat = false): LyraGenNode => {
    const component = Object.hasOwn(options.catalog.components, node.type) ? options.catalog.components[node.type] : undefined;
    const declared = (key: string): boolean => Object.hasOwn(component?.properties ?? {}, key);
    const validRef = (ref: { readonly source: string; readonly pointer: string }): boolean =>
      ref.source === 'state' ? isOwnedState(ref.pointer) : ref.source !== 'item' || inRepeat;
    const reads = Object.fromEntries(Object.entries(node.reads ?? {}).filter(([key, pointer]) => declared(key) && isOwnedState(pointer)));
    const liveReads = Object.fromEntries(Object.entries(node.liveReads ?? {}).filter(([key]) => declared(key)));
    const itemReads = inRepeat ? Object.fromEntries(Object.entries(node.itemReads ?? {}).filter(([key]) => declared(key))) : {};
    const visible = node.visible && validRef(node.visible) ? node.visible : undefined;
    const checks = node.checks?.filter(validRef);
    const computes = Object.fromEntries(Object.entries(node.computes ?? {}).filter(([key, computation]) => {
      if (!declared(key)) return false;
      const entries = Array.isArray(computation.arg) ? computation.arg : [computation.arg];
      return entries.every(entry => !('source' in entry) || validRef(entry));
    }));
    let dataQuery: LyraGenNode['dataQuery'];
    if (node.dataQuery && options.catalog.queries && Object.hasOwn(options.catalog.queries, node.dataQuery.name)) {
      const paramReads = Object.fromEntries(Object.entries(node.dataQuery.paramReads ?? {}).filter(([, pointer]) => isOwnedState(pointer)));
      const { paramReads: _pr, ...queryRest } = node.dataQuery;
      dataQuery = Object.keys(paramReads).length ? { ...queryRest, paramReads } : queryRest;
    }
    const repeat = node.repeat && (node.repeat.from !== 'state' || isOwnedState(node.repeat.items)) ? node.repeat : undefined;
    const { reads: _r, liveReads: _l, itemReads: _i, visible: _v, checks: _c, computes: _m, dataQuery: _q, repeat: _rp, action, children, ...rest } = node;
    const allowed = action && !!component?.events?.length && options.catalog.actions !== undefined && Object.hasOwn(options.catalog.actions, action.name);
    const childInRepeat = inRepeat || repeat !== undefined;
    return {
      ...rest,
      ...(Object.keys(reads).length ? { reads } : {}),
      ...(Object.keys(liveReads).length ? { liveReads } : {}),
      ...(Object.keys(itemReads).length ? { itemReads } : {}),
      ...(visible ? { visible } : {}),
      ...(checks?.length ? { checks } : {}),
      ...(Object.keys(computes).length ? { computes } : {}),
      ...(dataQuery ? { dataQuery } : {}),
      ...(repeat ? { repeat } : {}),
      ...(allowed ? { action } : {}),
      ...(children ? { children: children.map(child => settle(child, childInRepeat)) } : {}),
    };
  };
  const copy = settle(adapt(panel));
  return applyViewPatch(target, { surfaceId: target.surfaceId, expectedRevision: target.revision, operations: [{ op: 'insert', parentId: options.parentId, node: copy, ...(options.before !== undefined ? { before: options.before } : {}), ...(options.after !== undefined ? { after: options.after } : {}) }] }, options.catalog, options.validation);
}
