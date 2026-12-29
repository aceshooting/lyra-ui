import type { PropertyValues } from 'lit';
import {
  createSurfaceState,
  reconcileSurfaceState,
  type LyraGenSurfaceState,
} from './runtime.js';
import { validateNormalized } from './normalization.js';
import { isPrunedState, setSurfaceStateWithLimits } from './surface-state.js';
import { isUsableCatalog, validateCanonicalView } from './isolation.js';
import { readPointer } from './references.js';
import { snapshotJson, validateSchema } from './schema.js';
import { errorDiagnostic } from './json-admission.js';
import { own } from './json-bytes.js';
import type { RenderedNode } from './rendered-node.js';
import {
  conflictsWithRevision,
  definitionsIn,
  ownData,
  previewNodeIds,
  readsStateOrItem,
  viewIdentity,
  type LoadState,
  type RevisionSettlement,
  type SettledDetail,
} from './gen-view-helpers.js';
import type {
  JsonValue,
  LyraGenCatalog,
  LyraGenComponent,
  LyraGenDiagnostic,
  LyraGenLimits,
  LyraGenNode,
  LyraGenRecoveryMode,
  LyraGenView,
} from './types.js';

interface CommittedBaseline {
  readonly view: LyraGenView;
  readonly state: LyraGenSurfaceState;
}

interface SnapshotRestoreEntry {
  readonly snapshot: { readonly view: LyraGenView; readonly state: LyraGenSurfaceState };
  readonly catalog: LyraGenCatalog;
}

export interface GenViewAdmissionHost {
  readonly document: LyraGenView | undefined;
  readonly partial: unknown;
  readonly previewing: boolean;
  readonly viewSource: LyraGenView | undefined;
  readonly catalog: LyraGenCatalog | undefined;
  readonly bindingState: JsonValue;
  readonly controlled: boolean;
  readonly recovery: LyraGenRecoveryMode;
  readonly legacy: boolean;
  readonly resolvedLimits: Readonly<Required<LyraGenLimits>>;
  readonly settlement: RevisionSettlement;
  readonly committed: { readonly view: LyraGenView; readonly state?: LyraGenSurfaceState } | undefined;
  readonly loads: Map<LyraGenComponent, LoadState>;
  readonly nodes: Map<string, RenderedNode>;
  readonly failedNodes: Map<string, LyraGenNode>;
  generation: number;
  invalid: boolean;
  accepted: LyraGenView | undefined;
  acceptedSource: LyraGenView | undefined;
  acceptedCatalog: LyraGenCatalog | undefined;
  acceptedPreview: boolean;
  committedBase: CommittedBaseline | undefined;
  localState: LyraGenSurfaceState | undefined;
  /** The `bindingState` that the accepted state last started from. */
  admittedBindings: JsonValue | undefined;
  snapshotRestore: SnapshotRestoreEntry | undefined;
  setPreviewNodes(nodes: ReadonlySet<string>): void;
  clearReportedCut(): void;
  clearFailedNodes(predicate: (node: LyraGenNode) => boolean): void;
  cancelConfirmations(): void;
  forgetLiveRefusals(): void;
  retryFailedQueries(): void;
  definitionOf(node: LyraGenNode): LyraGenComponent;
  announceSettled(details: readonly SettledDetail[]): void;
  /** Whether the element is still connected and its inputs are those this update read. */
  stillAdmitting(): boolean;
  emitWarning(diagnostics: readonly LyraGenDiagnostic[], isolated: readonly string[]): void;
  rejectView(diagnostics: readonly LyraGenDiagnostic[]): void;
}

export interface GenViewResetHost {
  readonly accepted: LyraGenView | undefined;
  readonly isConnected: boolean;
  readonly controlled: boolean;
  readonly localState: LyraGenSurfaceState | undefined;
  readonly bindingState: JsonValue;
  readonly resolvedLimits: Readonly<Required<LyraGenLimits>>;
  readonly nodes: ReadonlyMap<string, RenderedNode>;
  setLocalState(state: LyraGenSurfaceState): void;
  clearFailedNodes(predicate: (node: LyraGenNode) => boolean): void;
  cancelConfirmations(): void;
  emitState(nodeId: string, state: LyraGenSurfaceState): void;
  requestUpdate(): void;
  reportInvalidState(): void;
}

/** Adopt host-owned constructed stylesheets defensively, ignoring non-iterables, throwing proxies, and invalid sheets. */
export function syncAdoptedViewStyles(
  root: ShadowRoot | null,
  sheets: unknown,
  previouslyAdopted: readonly CSSStyleSheet[],
): readonly CSSStyleSheet[] {
  if (!root || !('adoptedStyleSheets' in root)) return previouslyAdopted;
  const collected: CSSStyleSheet[] = [];
  if (sheets !== null && sheets !== undefined) {
    try {
      const iteratorFn = (sheets as { [Symbol.iterator]?: unknown })[Symbol.iterator];
      if (typeof iteratorFn === 'function') {
        for (const sheet of sheets as Iterable<unknown>) {
          if (!collected.includes(sheet as CSSStyleSheet)) collected.push(sheet as CSSStyleSheet);
        }
      }
    } catch {
      collected.length = 0;
    }
  }
  if (collected.length === 0 && previouslyAdopted.length === 0) return previouslyAdopted;
  const retained = root.adoptedStyleSheets.filter(sheet => !previouslyAdopted.includes(sheet));
  const additions = collected.filter(sheet => !retained.includes(sheet));
  try {
    root.adoptedStyleSheets = [...retained, ...additions];
    return additions;
  } catch (error) {
    // Native adoption rejects non-CSSStyleSheet values (TypeError) and foreign/non-constructed sheets (NotAllowedError).
    const name = error && typeof error === 'object' && 'name' in error ? (error as { name?: unknown }).name : undefined;
    if (name !== 'NotAllowedError' && name !== 'TypeError') throw error;
    root.adoptedStyleSheets = retained;
    return [];
  }
}

/** Check an action name against an optional host allowlist without crashing on non-arrays or hostile proxies. */
export function isActionAllowed(enabledActions: unknown, name: string): boolean {
  if (enabledActions === undefined) return true;
  try {
    if (!Array.isArray(enabledActions)) return false;
    for (let index = 0; index < enabledActions.length; index++) {
      if (ownData(enabledActions, String(index)) === name) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Copy a host pointer filter safely; returns `'invalid'` if `pointers` is non-iterable or throws. */
export function parseResetPointers(pointers: unknown): ReadonlySet<string> | undefined | 'invalid' {
  if (pointers === undefined) return undefined;
  if (pointers === null || typeof pointers !== 'object') return 'invalid';
  try {
    const iteratorFn = (pointers as { [Symbol.iterator]?: unknown })[Symbol.iterator];
    if (typeof iteratorFn !== 'function') return 'invalid';
    const selected = new Set<string>();
    for (const pointer of pointers as Iterable<unknown>) {
      if (typeof pointer === 'string') selected.add(pointer);
    }
    return selected;
  } catch {
    return 'invalid';
  }
}

/** Validate admitted surface state values against their owning component property schemas. */
function validateSurfaceState(
  state: LyraGenSurfaceState,
  catalog: LyraGenCatalog,
  limits: Readonly<Required<LyraGenLimits>>,
): readonly LyraGenDiagnostic[] | undefined {
  const admitted = snapshotJson(state.values, limits);
  if (!admitted.ok) return admitted.diagnostics;
  for (const [pointer, owner] of Object.entries(state.owners)) {
    const value = readPointer(state.values, pointer);
    const schema = own(own(catalog.components, owner.type)?.properties, owner.property);
    if (value.ok && (!schema || !validateSchema(value.value, schema, limits).ok)) {
      return [errorDiagnostic('state.schema', pointer, 'A bound value violates its component schema.')];
    }
  }
  return undefined;
}

function validateSource(host: GenViewAdmissionHost, source: LyraGenView, catalog: LyraGenCatalog): ReturnType<typeof validateCanonicalView> {
  const validation = { limits: host.resolvedLimits, recovery: host.recovery === 'isolate' ? 'isolate' as const : 'strict' as const };
  return host.legacy
    ? validateNormalized(source, catalog, { ...validation, legacy: true, normalize: true }).result
    : validateCanonicalView(source, catalog, validation);
}

/** Whether the assigned document has the content of the committed view, under the same surface and revision. */
export function repeatsCommitted(host: GenViewAdmissionHost): boolean {
  const { committed, viewSource, catalog } = host;
  if (!committed || !viewSource || !isUsableCatalog(catalog)) return false;
  const result = validateSource(host, viewSource, catalog);
  return result.ok && result.value.surfaceId === committed.view.surfaceId && result.value.revision === committed.view.revision
    && !conflictsWithRevision(committed.view, result.value);
}

/**
 * Validate and accept the current view source or binding state, or clear or reject it. Returns `false`
 * without doing so when a listener of a replaced revision changed the inputs or removed the element.
 */
export function admitViewTransition(host: GenViewAdmissionHost, changed: PropertyValues): boolean {
  const reAdmitState = (changed.has('bindingState') || changed.has('controlled'))
    && (!host.accepted || host.invalid || host.acceptedSource !== host.viewSource)
    && Boolean(host.viewSource);
  const fullAdmission = changed.has('document') || changed.has('partial') || changed.has('catalog')
    || changed.has('limits') || changed.has('recovery') || changed.has('legacy') || reAdmitState;
  // A state that only lost the values of removed fields is no write: the reader's edits of the others stay.
  const written = changed.has('bindingState') && (host.controlled || !isPrunedState(host.bindingState, host.admittedBindings));
  const stateAdmission = !fullAdmission && (written || changed.has('controlled')) && Boolean(host.accepted);

  if (fullAdmission || stateAdmission) {
    const document = host.previewing ? undefined : viewIdentity(host.document);
    const ended = changed.has('document') || changed.has('partial') ? host.settlement.assign(viewIdentity(host.document), document) : [];
    const reAdmittingInput = changed.has('catalog') || changed.has('limits') || changed.has('recovery')
      || changed.has('legacy') || changed.has('bindingState') || changed.has('controlled');
    if (document) {
      const outcome = host.settlement.outcomeOf(document);
      host.settlement.begin(document, reAdmittingInput || (changed.has('document') && outcome !== 'ready')
        || (changed.has('partial') && outcome !== 'ready' && outcome !== 'error'));
    }
    if (ended.length) {
      host.announceSettled(ended);
      if (!host.stillAdmitting()) return false;
    }
  }

  if (fullAdmission) {
    host.generation++;
    host.cancelConfirmations();
    host.failedNodes.clear();
    // A new document retries components and queries whose earlier load failed, such as after a network blip.
    if (changed.has('document')) {
      host.forgetLiveRefusals();
      for (const [definition, state] of host.loads) if (state.status === 'error') host.loads.delete(definition);
      host.retryFailedQueries();
    }
    if (changed.has('catalog')) { host.loads.clear(); host.nodes.clear(); host.clearReportedCut(); }
    if (changed.has('limits')) host.clearReportedCut();
    if (!host.viewSource) {
      host.accepted = undefined;
      host.acceptedCatalog = undefined;
      host.localState = undefined;
      host.committedBase = undefined;
      host.acceptedPreview = false;
      host.invalid = false;
      host.clearReportedCut();
      return true;
    }
    if (!isUsableCatalog(host.catalog)) {
      host.rejectView([errorDiagnostic('view.catalog', '', 'Active catalog is missing or invalid.')]);
      return true;
    }
    const catalog = host.catalog;
    const result = validateSource(host, host.viewSource, catalog);
    if (!result.ok) { host.rejectView(result.diagnostics); return true; }
    const rendered = host.accepted;
    // Previews never move the committed baseline: state and revision checks always compare against
    // the last committed view, however many previews rendered since.
    const base = host.committed;
    const previous = base?.view;
    const preview = host.previewing;
    host.setPreviewNodes(new Set(preview ? previewNodeIds(host.partial) : []));
    if (!preview && conflictsWithRevision(previous, result.value)) {
      host.rejectView([errorDiagnostic('revision.conflict', '/revision', 'A view revision cannot move backwards.')]);
      return true;
    }
    try {
      const stateInput = snapshotJson(host.bindingState, host.resolvedLimits);
      if (!stateInput.ok) { host.rejectView(stateInput.diagnostics); return true; }
      const baseState = base?.state;
      const sameSurface = previous !== undefined && baseState !== undefined && previous.surfaceId === result.value.surfaceId;
      const fresh = !sameSurface || written || host.controlled || changed.has('catalog');
      let state: LyraGenSurfaceState;
      if (fresh || !previous || !baseState) state = createSurfaceState(result.value, stateInput.value, host.resolvedLimits);
      // A preview only displays the committed values; it is inert, so nothing is reconciled for it.
      else if (preview || result.value.revision <= previous.revision) state = baseState;
      else {
        const reconciled = reconcileSurfaceState(baseState, previous, result.value);
        if (!reconciled.ok) { host.rejectView(reconciled.diagnostics); return true; }
        state = reconciled.value;
      }
      if (rendered?.surfaceId !== result.value.surfaceId) host.nodes.clear();
      if (host.snapshotRestore?.snapshot.view === host.viewSource && host.snapshotRestore.catalog === catalog) {
        state = host.snapshotRestore.snapshot.state;
      }
      host.snapshotRestore = undefined;
      if (preview && !host.acceptedPreview && rendered && host.localState) {
        host.committedBase = { view: rendered, state: host.localState };
      } else if (!preview) {
        host.committedBase = undefined;
      }
      if (preview && fresh && host.committedBase && host.committedBase.view.surfaceId === result.value.surfaceId) {
        // A host state change during a preview also replaces the committed baseline's state.
        host.committedBase = { view: host.committedBase.view, state: createSurfaceState(host.committedBase.view, stateInput.value, host.resolvedLimits) };
      }
      host.localState = state;
      host.accepted = result.value;
      host.acceptedPreview = preview;
      host.acceptedSource = host.viewSource;
      host.acceptedCatalog = catalog;
      const used = definitionsIn(result.value.root, node => host.definitionOf(node));
      for (const definition of host.loads.keys()) if (!used.has(definition)) host.loads.delete(definition);
      host.invalid = false;
      const stateIssues = validateSurfaceState(state, catalog, host.resolvedLimits);
      if (stateIssues) host.rejectView(stateIssues);
      else host.admittedBindings = host.bindingState;
    } catch {
      host.rejectView([errorDiagnostic('state.invalid', '', 'Initial state could not be admitted.')]);
    }
    // Only for a view that was accepted: a rejection reports itself, never as a warning.
    if (!host.invalid && result.isolated?.length && result.diagnostics.length) {
      host.emitWarning(result.diagnostics, result.isolated.map(isolation => isolation.nodeId));
    }
  } else if (stateAdmission && host.accepted && host.acceptedCatalog) {
    host.cancelConfirmations();
    host.clearFailedNodes(readsStateOrItem);
    const supplied = snapshotJson(host.bindingState, host.resolvedLimits);
    if (!supplied.ok) { host.rejectView(supplied.diagnostics); return true; }
    try {
      const nextState = createSurfaceState(host.accepted, supplied.value, host.resolvedLimits);
      host.localState = nextState;
      const base = host.committedBase;
      if (base) host.committedBase = { view: base.view, state: createSurfaceState(base.view, supplied.value, host.resolvedLimits) };
      host.invalid = false;
      const stateIssues = validateSurfaceState(nextState, host.acceptedCatalog, host.resolvedLimits);
      if (stateIssues) host.rejectView(stateIssues);
      else host.admittedBindings = host.bindingState;
    } catch {
      host.rejectView([errorDiagnostic('state.invalid', '', 'Initial state could not be admitted.')]);
    }
  }
  return true;
}

/**
 * Reset the owned state paths `include` selects to their accepted defaults and publish one proposal
 * from `nodeId` (also when none matched, if `always`), starting from `base`.
 */
export function resetOwnedState(
  host: GenViewResetHost,
  nodeId: string,
  include: (pointer: string, ownerId: string) => boolean,
  always = false,
  base = host.localState,
  bindings: JsonValue = host.bindingState,
): LyraGenSurfaceState | undefined {
  if (!host.accepted || !host.isConnected || !base) return undefined;
  try {
    const fresh = createSurfaceState(host.accepted, bindings, host.resolvedLimits);
    let next = base;
    const paths = new Set<string>();
    for (const [pointer, owner] of Object.entries(fresh.owners)) {
      if (!include(pointer, owner.nodeId)) continue;
      const authored = readPointer(fresh.values, pointer);
      const value = authored.ok ? authored : snapshotJson(host.nodes.get(owner.nodeId)?.defaults.get(owner.property), host.resolvedLimits);
      // Without a default there is nothing to restore, so the edited value stays and stays dirty.
      if (!value.ok) continue;
      const changed = setSurfaceStateWithLimits(next, pointer, value.value, next.revision, host.resolvedLimits);
      if (!changed.ok) continue;
      next = changed.value;
      paths.add(pointer);
    }
    if (!paths.size && !always) return undefined;
    next = Object.freeze({ ...next, dirty: Object.freeze(next.dirty.filter(pointer => !paths.has(pointer))) });
    if (!host.controlled) {
      host.setLocalState(next);
      host.clearFailedNodes(readsStateOrItem);
      host.cancelConfirmations();
    }
    host.emitState(nodeId, next);
    host.requestUpdate();
    return next;
  } catch {
    host.reportInvalidState();
    return undefined;
  }
}

/** Native form reset: every binding owned inside the form's subtree. */
export function resetFormState(
  host: GenViewResetHost,
  nodeId: string,
  base?: LyraGenSurfaceState,
  bindings?: JsonValue,
): LyraGenSurfaceState | undefined {
  const form = host.nodes.get(nodeId);
  if (!form) return undefined;
  const resetIds = new Set<string>();
  const visit = (node: LyraGenNode): void => { resetIds.add(node.id); node.children?.forEach(visit); };
  visit(form.node);
  // The native reset gave each unbound field its element's default; the next render brings back the authored value.
  for (const record of host.nodes.values()) if (Node.prototype.contains.call(form.element, record.element)) record.readerChanged?.clear();
  return resetOwnedState(host, nodeId, (_pointer, ownerId) => resetIds.has(ownerId), true, base ?? host.localState, bindings ?? host.bindingState);
}
