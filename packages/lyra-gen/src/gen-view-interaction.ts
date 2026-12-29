import {
  createAction,
  createSurfaceState,
  type LyraGenSurfaceState,
} from './runtime.js';
import { setSurfaceStateWithLimits } from './surface-state.js';
import { own } from './json-bytes.js';
import { readPointer } from './references.js';
import { snapshotJson, validateSchema } from './schema.js';
import { elementProperty, keepReaderChange, memberOf, type RenderedNode } from './rendered-node.js';
import { isActionAllowed } from './gen-view-admission.js';
import {
  isHiddenInComposedTree,
  isInertInComposedTree,
  readsStateOrItem,
} from './gen-view-helpers.js';
import type { LYRA_GEN_STRINGS } from './localization.js';
import type {
  JsonValue,
  LyraGenAction,
  LyraGenCatalog,
  LyraGenDiagnostic,
  LyraGenLimits,
  LyraGenNode,
  LyraGenView,
} from './types.js';

/** Composed internal events from generated controls and inline edit inputs contained at `[part="surface"]`. */
const CONTAINED_SURFACE_EVENTS = new Set([
  'input', 'change', 'invalid', 'reset', 'submit',
  'lr-input', 'lr-change', 'lr-selection-change', 'lr-datum-activate', 'lr-row-activate',
  'lr-citation-activate', 'lr-focus', 'lr-blur', 'lr-clear', 'lr-close',
  'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-sort-request',
  'lr-invalid', 'lr-activate', 'lr-filter', 'lr-select', 'lr-toggle',
  'lr-expand', 'lr-collapse', 'lr-tab-show', 'lr-tab-hide', 'lr-page-change',
  'lr-open', 'lr-dismiss', 'lr-copy', 'lr-retry', 'lr-retry-request',
  'lr-change-request', 'lr-create', 'lr-source-error', 'lr-copy-error', 'lr-editing-error', 'lr-close-request',
  'lr-overflow-toggle', 'lr-layout-change', 'lr-load', 'lr-error',
]);

const stopContainedEvent = (event: Event): void => {
  event.stopPropagation();
};

/** Native input events, such as a click, that passed an element whose action or binding uses them. */
const usedInputEvents = new WeakSet<Event>();
const isInputEvent = (event: Event): boolean => 'view' in event;

/** Input events share their name across the whole surface, so only those an element uses are stopped. */
const stopDeclaredEvent = (event: Event): void => {
  if (!isInputEvent(event) || usedInputEvents.has(event)) event.stopPropagation();
};

/** Keeps internal composed child events inside `<lr-gen-view>` so only public `lr-gen-*` events cross out. */
export class SurfaceEventContainment {
  #surface?: HTMLElement;
  readonly #extra = new Set<string>();

  attach(surface: HTMLElement): void {
    if (this.#surface === surface) return;
    this.#surface = surface;
    for (const type of CONTAINED_SURFACE_EVENTS) surface.addEventListener(type, stopContainedEvent);
    for (const type of this.#extra) surface.addEventListener(type, stopDeclaredEvent);
  }

  /** Also contain any catalog-declared component event name (except `<lr-gen-view>`'s own `lr-gen-*` events). */
  contain(type: string): void {
    if (!type || type.startsWith('lr-gen-')) return;
    if (CONTAINED_SURFACE_EVENTS.has(type) || this.#extra.has(type)) return;
    this.#extra.add(type);
    this.#surface?.addEventListener(type, stopDeclaredEvent);
  }
}

export interface GenViewInteractionHost {
  readonly isConnected: boolean;
  readonly invalid: boolean;
  readonly generation: number;
  readonly showsAccepted: boolean;
  readonly acceptedPreview: boolean;
  readonly accepted: LyraGenView | undefined;
  readonly acceptedSource: LyraGenView | undefined;
  readonly acceptedCatalog: LyraGenCatalog | undefined;
  readonly committedSource: LyraGenView | undefined;
  readonly viewSource: LyraGenView | undefined;
  readonly document: LyraGenView | undefined;
  readonly catalog: LyraGenCatalog | undefined;
  readonly bindingState: JsonValue;
  readonly processedBindingState: JsonValue | undefined;
  readonly limits: Partial<LyraGenLimits> | undefined;
  readonly processedLimits: Partial<LyraGenLimits> | undefined;
  readonly resolvedLimits: Readonly<Required<LyraGenLimits>>;
  readonly controlled: boolean;
  readonly enabledActions: readonly string[] | undefined;
  readonly confirmAction: ((action: LyraGenAction, signal: AbortSignal) => boolean | Promise<boolean>) | undefined;
  readonly localState: LyraGenSurfaceState | undefined;
  readonly nodes: ReadonlyMap<string, RenderedNode>;
  readonly confirmations: Map<string, AbortController>;
  readonly formResets: { readonly nodeId: string; readonly event: Event }[] | undefined;
  containEvent(type: string): void;
  setLocalState(state: LyraGenSurfaceState): void;
  clearFailedNodes(predicate: (node: LyraGenNode) => boolean): void;
  cancelConfirmations(): void;
  emitState(nodeId: string, state: LyraGenSurfaceState): void;
  emitAction(action: LyraGenAction): void;
  emitError(diagnostics: readonly LyraGenDiagnostic[]): void;
  report(key: keyof typeof LYRA_GEN_STRINGS, code: string): void;
  resetForm(nodeId: string): void;
  requestUpdate(): void;
}

/**
 * Contain whatever the element itself dispatches, by name and before it bubbles: most component events
 * are declared by no role. User input events stay native, so they are left to the fixed list.
 */
function containDispatchedEvents(host: GenViewInteractionHost, element: HTMLElement): void {
  const dispatch = element.dispatchEvent.bind(element);
  element.dispatchEvent = event => {
    if (!isInputEvent(event)) host.containEvent(event.type);
    return dispatch(event);
  };
}

/** Whether the node's action or one of its role's bindings uses the event `name`. */
function usesEvent(record: RenderedNode, name: string): boolean {
  return (record.node.action !== undefined && record.definition.events?.includes(name) === true)
    || Object.values(record.definition.bindings ?? {}).some(binding => binding.event === name);
}

/** Attach state-binding, form, and action listeners for one rendered node with reentrancy and composed-inert guards. */
export function installNodeEvents(host: GenViewInteractionHost, record: RenderedNode): void {
  const events = new Set([
    ...(record.definition.events ?? []),
    ...Object.values(record.definition.bindings ?? {}).map(binding => binding.event),
  ]);
  if (record.definition.tag === 'form') events.add('reset');
  containDispatchedEvents(host, record.element);
  for (const name of events) {
    host.containEvent(name);
    record.element.addEventListener(name, event => {
      if (isInputEvent(event) && usesEvent(record, name)) usedInputEvents.add(event);
      if (
        event.target !== record.element ||
        host.nodes.get(record.node.id) !== record ||
        !host.accepted ||
        host.invalid ||
        !host.isConnected ||
        host.catalog !== host.acceptedCatalog
      ) return;
      const target = record.element as unknown as Record<string, unknown>;
      if (target['disabled'] === true || target['effectiveDisabled'] === true || isInertInComposedTree(record.element)) return;
      if ((name === 'reset' || name === 'submit') && !host.showsAccepted) { event.preventDefault(); return; }
      if (name === 'reset') {
        // reset() collects its own form resets and applies them after every form reset ran.
        if (host.formResets) { host.formResets.push({ nodeId: record.node.id, event }); return; }
        const source = host.committedSource;
        const bindings = host.processedBindingState;
        const generation = host.generation;
        const controlled = host.controlled;
        queueMicrotask(() => {
          if (
            !event.defaultPrevented &&
            host.isConnected &&
            !host.invalid &&
            host.generation === generation &&
            host.viewSource === source &&
            host.bindingState === bindings &&
            host.catalog === host.acceptedCatalog &&
            host.controlled === controlled
          ) {
            host.resetForm(record.node.id);
          }
        });
        return;
      }
      if (name === 'submit') {
        event.preventDefault();
        if (!HTMLFormElement.prototype.reportValidity.call(record.element)) return;
      }
      const generation = host.generation;
      const accepted = host.accepted;
      const sourceView = host.viewSource;
      const sourceCatalog = host.catalog;
      const sourceLimits = host.limits;
      const stillCurrent = (): boolean =>
        host.isConnected &&
        !host.invalid &&
        host.generation === generation &&
        host.accepted === accepted &&
        host.viewSource === sourceView &&
        host.catalog === sourceCatalog &&
        host.limits === sourceLimits &&
        host.nodes.get(record.node.id) === record;

      for (const [propertyName, binding] of Object.entries(record.definition.bindings ?? {})) {
        if (!stillCurrent()) return;
        if (binding.event !== name) continue;
        const pointer = own(record.node.bindings, propertyName);
        if (pointer === undefined) { keepReaderChange(record, propertyName); continue; }
        const owner = own(host.localState?.owners, pointer);
        if (owner?.nodeId !== record.node.id || owner.property !== propertyName || owner.type !== record.node.type) continue;
        if (!host.localState || target['readonly'] === true || target['readOnly'] === true) continue;
        let proposed: unknown = target[elementProperty(record.definition, binding.property)];
        if (binding.fromEvent) {
          const current = readPointer(host.localState.values, pointer);
          try { proposed = binding.fromEvent(event, current.ok ? current.value : undefined); }
          catch {
            host.report('genViewInvalidState', 'state.schema');
            if (!stillCurrent()) return;
            continue;
          }
          if (proposed === undefined) continue;
        }
        const schema = own(record.definition.properties, propertyName);
        const value = schema ? validateSchema(proposed, schema, host.resolvedLimits) : undefined;
        if (!value?.ok) {
          host.report('genViewInvalidState', 'state.schema');
          if (!stillCurrent()) return;
          host.requestUpdate();
          continue;
        }
        const next = setSurfaceStateWithLimits(host.localState, pointer, value.value, host.localState.revision, host.resolvedLimits);
        if (next.ok) {
          if (!host.controlled) {
            host.setLocalState(next.value);
            host.clearFailedNodes(readsStateOrItem);
            host.cancelConfirmations();
          }
          host.emitState(record.node.id, next.value);
          if (!stillCurrent()) return;
          host.requestUpdate();
        } else {
          host.report('genViewInvalidState', 'state.limit');
          if (!stillCurrent()) return;
          host.requestUpdate();
        }
      }
      if (stillCurrent() && host.showsAccepted && record.node.action && record.definition.events?.includes(name)) {
        void executeNodeAction(host, record, name === 'submit', event);
      }
    });
  }
}

/** Validate, optionally confirm, and emit a host action request for a rendered node. */
async function executeNodeAction(
  host: GenViewInteractionHost,
  record: RenderedNode,
  submit: boolean,
  event?: Event,
): Promise<void> {
  const view = host.accepted;
  const sourceDocument = host.document;
  const sourceCatalog = host.catalog;
  const sourceConfirmation = host.confirmAction;
  const sourceActions = host.enabledActions;
  const sourceState = host.bindingState;
  const sourceLocalState = host.localState;
  const sourceLimits = host.limits;
  const name = record.node.action?.name;
  if (
    !view ||
    !sourceCatalog ||
    host.acceptedPreview ||
    host.document !== host.acceptedSource ||
    host.catalog !== host.acceptedCatalog ||
    host.limits !== host.processedLimits ||
    !name ||
    !isActionAllowed(host.enabledActions, name)
  ) {
    if (host.isConnected && !host.invalid) host.report('genViewActionDenied', 'action.denied');
    return;
  }
  let payload: JsonValue | undefined;
  if (submit && record.node.action?.payload === undefined) {
    let complete = true;
    const included = (node: LyraGenNode): LyraGenNode => {
      const rendered = host.nodes.get(node.id);
      if (!rendered?.ready) complete = false;
      const control = rendered?.element as unknown as Record<string, unknown> | undefined;
      const disabled = control?.['disabled'] === true || control?.['effectiveDisabled'] === true;
      // A repeat's children are its template, rendered only as per-item copies under other ids.
      return { ...node, bindings: disabled ? {} : node.bindings, children: node.repeat ? node.children : node.children?.map(included) };
    };
    const root = included(record.node);
    if (!complete) { host.report('genViewActionDenied', 'action.incomplete'); return; }
    try {
      payload = createSurfaceState({ ...view, root }, host.localState?.values, host.resolvedLimits).values;
    } catch {
      if (host.isConnected && !host.invalid) host.report('genViewActionDenied', 'action.payload');
      return;
    }
  }
  if (!submit && event && record.definition.eventPayload) {
    try {
      const derived = record.definition.eventPayload(event);
      if (derived !== undefined) {
        const admitted = snapshotJson(derived, host.resolvedLimits);
        if (!admitted.ok) { host.report('genViewActionDenied', 'action.payload'); return; }
        payload = admitted.value;
      }
    } catch {
      host.report('genViewActionDenied', 'action.payload');
      return;
    }
  }
  const action = createAction(view, record.node.id, sourceCatalog, payload, host.resolvedLimits);
  if (!action.ok) {
    if (host.isConnected && !host.invalid) host.emitError(action.diagnostics);
    return;
  }
  if (own(sourceCatalog.actions, name)?.confirm) {
    if (!host.confirmAction) { host.report('genViewConfirmationRequired', 'action.confirmation'); return; }
    host.confirmations.get(record.node.id)?.abort();
    const controller = new AbortController();
    host.confirmations.set(record.node.id, controller);
    const current = (): boolean =>
      !controller.signal.aborted &&
      host.isConnected &&
      !host.invalid &&
      host.accepted === view &&
      host.document === sourceDocument &&
      host.catalog === sourceCatalog &&
      host.confirmAction === sourceConfirmation &&
      host.enabledActions === sourceActions &&
      host.bindingState === sourceState &&
      host.localState === sourceLocalState &&
      host.limits === sourceLimits &&
      isActionAllowed(host.enabledActions, name);
    try {
      const confirmed = await host.confirmAction(action.value, controller.signal);
      if (confirmed !== true || !current()) { controller.abort(); return; }
    } catch {
      if (current()) host.report('genViewActionDenied', 'action.denied');
      return;
    } finally {
      if (host.confirmations.get(record.node.id) === controller) host.confirmations.delete(record.node.id);
    }
  }
  if (!host.isConnected || host.invalid) return;
  host.emitAction(action.value);
}

export interface CapturedSurfaceFocus {
  readonly hadFocus: boolean;
  readonly focused: (Element & { focus?: (options?: FocusOptions) => void }) | null;
  readonly previousIndex: number;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function deepestActiveElement(root: ShadowRoot | null): Element | null {
  let active = root?.activeElement ?? null;
  while (active) {
    const inner: Element | null | undefined = memberOf(active, 'shadowRoot')?.activeElement;
    if (!inner) break;
    active = inner;
  }
  return active;
}

/**
 * Realm-neutral check that an element inside the view can currently hold keyboard focus. An
 * `aria-disabled` item keeps the focus it has, but is no target for rescued focus.
 */
function isElementFocusable(element: Element | null, held = false): boolean {
  if (!element || !memberOf(element, 'isConnected')) return false;
  if (isHiddenInComposedTree(element) || isInertInComposedTree(element)) return false;
  let current: Element | null = element;
  while (current) {
    const candidate = current as unknown as Record<string, unknown>;
    if (
      candidate['disabled'] === true ||
      candidate['effectiveDisabled'] === true ||
      Element.prototype.hasAttribute.call(current, 'disabled') ||
      (!held && Element.prototype.getAttribute.call(current, 'aria-disabled') === 'true')
    ) return false;
    const root: Node = Node.prototype.getRootNode.call(current);
    current = root && root !== current && 'host' in root ? (root as ShadowRoot).host : null;
  }
  return typeof memberOf(element as HTMLElement, 'focus') === 'function';
}

function tryFocusElement(shadowRoot: ShadowRoot, candidate: Element | null, held = false): boolean {
  if (!isElementFocusable(candidate, held)) return false;
  memberOf(candidate as HTMLElement, 'focus').call(candidate, { preventScroll: true });
  return shadowRoot.activeElement !== null;
}

/** Find a focusable target inside a rendered node (crossing into open shadow roots of Lyra controls). */
function firstFocusableWithin(root: Element): Element | null {
  if (Element.prototype.getAttribute.call(root, 'part') === 'isolated' || isHiddenInComposedTree(root) || isInertInComposedTree(root)) return null;
  const candidate = root as unknown as Record<string, unknown>;
  if (candidate['disabled'] === true || candidate['effectiveDisabled'] === true || Element.prototype.hasAttribute.call(root, 'disabled')) return null;
  if (Element.prototype.matches.call(root, FOCUSABLE_SELECTOR) && isElementFocusable(root)) return root;
  const shadow = memberOf(root, 'shadowRoot');
  if (shadow) {
    for (const inner of shadow.querySelectorAll(FOCUSABLE_SELECTOR)) {
      if (isElementFocusable(inner)) return inner;
    }
  }
  for (const child of Element.prototype.querySelectorAll.call(root, FOCUSABLE_SELECTOR)) {
    if (isElementFocusable(child)) return child;
  }
  if (memberOf(root, 'localName').includes('-') && isElementFocusable(root)) return root;
  return null;
}

/** Capture focus state before reconciling the surface so detached, hidden, or disabled targets can be rescued. */
export function captureSurfaceFocus(shadowRoot: ShadowRoot | null, surface: HTMLElement): CapturedSurfaceFocus {
  const shadowActive = shadowRoot?.activeElement ?? null;
  if (!shadowActive) return { hadFocus: false, focused: null, previousIndex: -1 };
  const focused = deepestActiveElement(shadowRoot) as (Element & { focus?: (options?: FocusOptions) => void }) | null;
  const genNode = Element.prototype.closest.call(shadowActive, '[data-gen-id]');
  const all = [...surface.querySelectorAll('[data-gen-id]')];
  const previousIndex = genNode ? all.indexOf(genNode) : -1;
  return { hadFocus: true, focused, previousIndex };
}

/** Restore focus after reconciliation, or rescue focus to a surviving sibling / `[part="surface"]` rather than dropping to `document.body`. */
export function restoreOrRescueFocus(
  captured: CapturedSurfaceFocus,
  shadowRoot: ShadowRoot | null,
  surface: HTMLElement,
): void {
  if (!captured.hadFocus || !shadowRoot) return;
  const currentActive = deepestActiveElement(shadowRoot);
  if (currentActive && isElementFocusable(currentActive, true)) return;

  // Try exact restoration first (e.g. keyed reorder where insertBefore temporarily dropped focus).
  if (tryFocusElement(shadowRoot, captured.focused, true)) return;

  // Rescue to nearest surviving focusable control in DOM order around the previous node index.
  const surviving = [...surface.querySelectorAll('[data-gen-id]')];
  const start = captured.previousIndex >= 0 ? Math.min(captured.previousIndex, surviving.length) : 0;
  for (let offset = 0; offset < surviving.length; offset++) {
    const forward = start + offset;
    if (forward < surviving.length && tryFocusElement(shadowRoot, firstFocusableWithin(surviving[forward]!))) return;
    const backward = start - 1 - offset;
    if (backward >= 0 && tryFocusElement(shadowRoot, firstFocusableWithin(surviving[backward]!))) return;
  }

  // Also check any remaining toolbar buttons directly inside the surface.
  for (const candidate of surface.querySelectorAll(FOCUSABLE_SELECTOR)) {
    if (tryFocusElement(shadowRoot, candidate)) return;
  }

  // Final programmatic rescue so focus never strands on document.body.
  if (!isInertInComposedTree(surface) && !isHiddenInComposedTree(surface)) {
    surface.tabIndex = -1;
    surface.focus({ preventScroll: true });
  }
}
