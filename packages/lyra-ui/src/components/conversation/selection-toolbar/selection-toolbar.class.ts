import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { attributeOf, getRootNodeOf } from '../../../internal/safe-dom-read.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type { DocumentLocator } from '../../../ai/types.js';
import { activeFocusFromHost, composedParentElement } from '../../../internal/active-element.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { isEditableKeyEventTarget } from '../../../internal/hotkey.js';
import { RovingToolbarController, leaseTabIndex, observeStopChanges, type TabIndexLease } from '../../../internal/roving-toolbar.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  collectComposedFocusTargets,
  isSemanticActionElement,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  finiteAdd,
  finiteMidpoint,
  finiteRange,
} from '../../../internal/numbers.js';
import {
  writeClipboardText,
  type LyraClipboardWriteFailure,
  type LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { styles } from './selection-toolbar.styles.js';
import {
  isLibraryPromotedAndShowing,
  needsTopLayerEscape,
  promoteToTopLayer,
  releaseTopLayer,
  stripStaleTopLayer,
} from '../../../internal/top-layer-escape.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_selectionAsk, LYRA_DEFAULT_selectionCite, LYRA_DEFAULT_selectionQuote, LYRA_DEFAULT_selectionToolbarLabel } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const COMPOSITE_ROLES = new Set(['menu', 'menubar', 'listbox', 'tree', 'treegrid', 'grid', 'tablist', 'radiogroup']);

/** Whether `element` belongs to a composite widget (an open menu, a listbox…) that owns its own roving focus. */
function insideComposite(element: Element, root: Element): boolean {
  for (let node = composedParentElement(element); node && node !== root; node = composedParentElement(node)) {
    if (COMPOSITE_ROLES.has(attributeOf(node, 'role') ?? '')) return true;
  }
  return false;
}

export type SelectionAction = 'ask' | 'quote' | 'cite' | 'copy';

const SELECTION_ACTIONS: readonly SelectionAction[] = [
  'ask',
  'quote',
  'cite',
  'copy',
];

export interface SelectionActionDetail {
  readonly action: SelectionAction;
  readonly text: string;
  readonly anchor: DocumentLocator | null;
}

export interface LyraSelectionToolbarEventMap {
  'lr-selection-action': CustomEvent<LyraEventDetailSnapshot<SelectionActionDetail>>;
  'lr-dismiss': CustomEvent<null>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

const DEFAULT_PLACEMENT_GAP_PX = 8;

interface ActionFocusRepair {
  action?: SelectionAction;
  index: number;
  repair: ComposedFocusRepairSnapshot;
  stop: HTMLElement;
}

/**
 * `<lr-selection-toolbar>` — a nonmodal action toolbar positioned above selected text. It carries
 * the selected text and a format-neutral document anchor into ask, quote, cite, or copy actions.
 * Controlled action refreshes preserve a focused action by id, otherwise move to the nearest
 * survivor, or focus the toolbar when no actions remain, without overriding newer focus moves.
 *
 * The four built-in actions are the shipped set; `actions` reorders or subsets them. Anything
 * beyond them -- "translate", "define", "search web" -- goes in the `actions` slot, which renders
 * after the built-ins inside the same `role="toolbar"` element and joins the same roving-tabindex
 * group (Home/End/Arrow, RTL-mirrored), so a fifth action does not mean reimplementing the
 * positioning, keyboard, and dismissal behavior from scratch. The toolbar traverses open shadow
 * roots and slots to manage each real action rather than treating a custom-element or wrapper root
 * as a focus target merely because it exposes `focus()`. A slotted action carries its own
 * accessible name and click handling; this component only manages its tab stop. Availability,
 * actionability, and `tabindex` changes are reconciled live; focused removals/unavailable actions
 * move to the nearest survivor or stable toolbar without overriding newer external focus.
 * Duplicate built-in names normalize first-wins before rendering, roving focus, or action events.
 *
 * Public anchor records and action collections take bounded, clone-owned readonly snapshots.
 * Create and reassign a new record or array after changes; mutating the assigned value does not
 * update the view.
 *
 * @customElement lr-selection-toolbar
 * @slot actions - Extra actions rendered after the built-in ask/quote/cite/copy buttons, inside
 *   the same `role="toolbar"` element and roving-tabindex group.
 * @event lr-selection-action - An action was chosen. `detail: { action, text, anchor }`.
 * @event lr-dismiss - The toolbar was dismissed with Escape.
 * @event lr-copy - Clipboard writing fulfilled. Frozen `detail: { ok: true, text }`.
 * @event lr-copy-error - Clipboard writing failed. Frozen
 *   `detail: { ok: false, text, reason, error }`.
 * @csspart toolbar - The floating `role="toolbar"` surface.
 * @csspart action - Every action button.
 * @csspart action-ask - The ask action.
 * @csspart action-quote - The quote action.
 * @csspart action-cite - The cite action.
 * @csspart action-copy - The copy action.
 * @cssprop [--lr-selection-toolbar-placement-gap=var(--lr-space-s)] - Non-negative distance
 *   between the selection and toolbar, and between the toolbar and viewport during collision
 *   avoidance. Unitless pixels, `px`, `rem`, `em`, and CSS length math are resolved live;
 *   percentages have no placement basis. Invalid values fall back to the default and negative
 *   values clamp to `0`.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the toolbar.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 * colour, on the toolbar.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on
 * the toolbar.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @status stable
 * @since 7.0.0
 */
export class LyraSelectionToolbar extends LyraElement<LyraSelectionToolbarEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    selectionAsk: LYRA_DEFAULT_selectionAsk,
    selectionCite: LYRA_DEFAULT_selectionCite,
    selectionQuote: LYRA_DEFAULT_selectionQuote,
    selectionToolbarLabel: LYRA_DEFAULT_selectionToolbarLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="toolbar"]');
  }  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['anchor', 'actions']);

  static override styles = [LyraElement.styles, styles];

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, ['focus', 'blur']);
    return root;
  }
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="toolbar"][role="toolbar"]'),
  );
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-selection-action',
  ]);

  /** Whether the toolbar is shown; it also requires a nonempty `text`. Reflects to the `open` attribute. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** Selected text the toolbar acts on (copied by the `copy` action); the toolbar stays hidden while empty. */
  @property({ converter: declaredDefaultConverter('') }) text = '';
  /** Clone-owned selection anchor. Reassign a new record after changing any path segment. */
  @property({ attribute: false }) anchor: DocumentLocator | null = null;
  /** Viewport rect of the selection. Reassign it on `selectionchange` and whenever an ancestor
   *  scrolls; the toolbar itself repositions only for viewport resizes. */
  @property({ attribute: false }) rect: DOMRectReadOnly | null = null;
  /**
   * Controlled action set. A focused action survives reordering by id; if it is removed, focus
   * moves to the nearest action or the stable toolbar when the set becomes empty. Duplicate names
   * normalize first-wins.
   */
  @property({ attribute: false }) actions: readonly SelectionAction[] = [
    'ask',
    'quote',
    'cite',
    'copy',
  ];
  /** Accessible name for the toolbar. Omitting it localizes the default `selectionToolbarLabel`
   *  message; an explicit empty string (`label=""` or `.label = ''`) suppresses that default and
   *  renders no label. `accessibleLabel` wins over both. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Overrides the toolbar's accessible name; wins over `label` and the localized default. Reads from the `aria-label` attribute. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  @state() private copyFailed = false;

  @query('[part="toolbar"]') private toolbar?: HTMLElement;
  private overlay?: OverlayHandle;
  private stopPositioning?: () => void;
  private positionedDirection?: 'ltr' | 'rtl';
  private readonly copyAnnouncements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private activationGeneration = 0;
  private activeActionIndex = 0;
  private lifecycleGeneration = 0;
  private rovingGeneration = 0;
  private pendingActionFocus?: ActionFocusRepair;
  /** Focus was on an action when the closing update began; the render that follows removes it. */
  private closingWithFocus = false;
  private focusedAction?: ActionFocusRepair;
  private actionObserver?: MutationObserver;
  private managedActionStops = new Set<HTMLElement>();
  private actionTabIndexLeases = new WeakMap<HTMLElement, TabIndexLease>();
  private readonly rovingToolbar = new RovingToolbarController();

  private get effectiveActions(): readonly SelectionAction[] {
    const seen = new Set<SelectionAction>();
    const actions: SelectionAction[] = [];
    for (const value of this.actions as readonly unknown[]) {
      if (
        typeof value !== 'string' ||
        !SELECTION_ACTIONS.includes(value as SelectionAction) ||
        seen.has(value as SelectionAction)
      ) {
        continue;
      }
      const action = value as SelectionAction;
      seen.add(action);
      actions.push(action);
    }
    return actions;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A same-task reconnect can preserve `open` without triggering an update.
    if (this.hasUpdated) {
      this.syncOpenLifecycle();
      if (this.open && this.text) void this.syncRovingStops();
    }
  }

  override disconnectedCallback(): void {
    this.lifecycleGeneration++;
    this.teardownRovingStops();
    this.retirePositioning();
    // Removal already hid a promoted toolbar; drop the leftover manual-popover attributes, whose
    // UA rule would otherwise keep a reconnected toolbar hidden.
    if (this.toolbar) releaseTopLayer(this.toolbar);
    this.overlay?.suspend();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.copyAnnouncements.adopted();
    this.hostDescription.adopted();
    // Adoption can happen after a node was already disconnected, so independently invalidate
    // every continuation and exact owner-window subscription retained by the old document.
    this.lifecycleGeneration++;
    this.teardownRovingStops();
    this.retirePositioning();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const openToolbar = this.toolbar;
    this.closingWithFocus =
      (!this.open || !this.text) &&
      openToolbar != null &&
      composedContains(openToolbar, activeFocusFromHost(this));
    if (
      this.copyFailed &&
      (changed.has('text') || (changed.has('open') && this.open))
    ) {
      this.copyFailed = false;
    }
    if (!changed.has('actions') || !this.open || !this.text) return;
    const active = activeFocusFromHost(this);
    const toolbar = this.toolbar;
    if (!active || !toolbar) return;
    const index = this.actionButtons().indexOf(active as HTMLElement);
    if (index < 0) return;
    const repair = captureComposedFocusRepair(active, toolbar);
    if (!repair) return;
    this.pendingActionFocus = {
      action: this.actionForStop(active),
      index,
      repair,
      stop: active as HTMLElement,
    };
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Opening, retexting or reconnecting re-runs the escape and placement in syncOpenLifecycle().
    if (changed.has('open') || changed.has('text')) {
      this.syncOpenLifecycle();
    } else if (this.open && this.text) {
      this.escapeTrappingAncestor();
      if (
        changed.has('rect') ||
        changed.has('actions') ||
        this.positionedDirection !== this.effectiveDirection
      ) {
        this.updateToolbarPosition();
      }
    }
    if (
      this.open &&
      this.text &&
      (changed.has('open') || changed.has('text') || changed.has('actions'))
    ) {
      const pending = changed.has('actions')
        ? this.pendingActionFocus
        : undefined;
      this.pendingActionFocus = undefined;
      if (!pending) {
        void this.syncRovingStops();
        return;
      }
      void this.syncRovingStops(pending.index, pending);
    }
  }

  private syncOpenLifecycle(): void {
    if (!this.isConnected) {
      // A queued update can run after removal. Retire the overlay in its former document.
      this.retirePositioning();
      this.overlay?.deactivate({ restoreFocus: false });
      this.overlay = undefined;
      this.teardownRovingStops();
      return;
    }
    if (!this.open || !this.text) {
      this.retirePositioning();
      // Only focus that was on an action returns to the opener; focus elsewhere is never moved.
      this.overlay?.deactivate({ restoreFocus: this.closingWithFocus });
      this.closingWithFocus = false;
      this.overlay = undefined;
      this.teardownRovingStops();
      return;
    }
    if (this.overlay?.isActive()) {
      this.overlay.resume();
    } else {
      this.overlay = activateNonmodalOverlay({
        host: this,
        panel: () => this.toolbar ?? null,
        onEscape: () => this.dismiss(),
      });
    }
    this.escapeTrappingAncestor();
    this.startPositioning();
  }

  private dismiss(): void {
    if (!this.open) return;
    this.open = false;
    this.emit('lr-dismiss', null);
  }

  private async activate(action: SelectionAction): Promise<void> {
    if (!this.isConnected || !this.open || !this.text || !this.effectiveActions.includes(action)) return;
    const text = this.text;
    const anchor = this.anchor;
    const generation = this.lifecycleGeneration;
    const owner = this.ownerDocument.defaultView;
    const activation = ++this.activationGeneration;
    const current = () => this.isCurrentLifecycle(generation, owner) && activation === this.activationGeneration;
    this.copyFailed = false;
    if (action === 'copy') {
      const outcome = await writeClipboardText(owner, text);
      if (!this.open || !this.effectiveActions.includes(action)) return;
      reportCopyOutcome({
        announce: ok => {
          this.copyFailed = !ok && this.text === text;
          this.copyAnnouncements.announce(this.localize(ok ? 'copied' : 'copyFailed'), ok ? 'polite' : 'assertive');
        },
        emit: () => {
          if (outcome.ok) this.emit('lr-copy', outcome);
          else this.emit('lr-copy-error', outcome);
        },
      }, outcome, current);
      if (!outcome.ok) return;
    }
    if (!current()) return;
    this.emit('lr-selection-action', { action, text, anchor });
  }

  private isCurrentLifecycle(
    generation: number,
    owner: Window | null
  ): boolean {
    return (
      generation === this.lifecycleGeneration &&
      this.isConnected &&
      this.ownerDocument.defaultView === owner
    );
  }

  /** Every stop in the `role="toolbar"` roving group, in rendered order: the built-in actions
   *  first, then whatever a consumer slotted into `actions`. Slotted stops live in the host's
   *  light DOM (not `renderRoot`), so every containment check below has to accept both. */
  private actionButtons(): HTMLElement[] {
    const toolbar = this.toolbar;
    if (!toolbar) return [];
    return collectComposedFocusTargets(toolbar, {
      mode: 'programmatic',
      includeRoot: false,
    }).elements.filter(
      (button) =>
        (Boolean(isSemanticActionElement(button)) ||
          this.hasAuthoredActionTabIndex(button)) &&
        !insideComposite(button, toolbar)
    );
  }

  private actionRoots(): Element[] {
    const builtIn = [
      ...this.renderRoot.querySelectorAll<HTMLElement>(
        `${tag('button')}[data-action]`
      ),
    ];
    const slot = this.renderRoot.querySelector<HTMLSlotElement>(
      'slot[name="actions"]'
    );
    return [...builtIn, ...(slot?.assignedElements({ flatten: true }) ?? [])];
  }

  private actionForStop(stop: Element): SelectionAction | undefined {
    const owner = [
      ...this.renderRoot.querySelectorAll<HTMLElement>(
        `${tag('button')}[data-action]`
      ),
    ].find((button) => composedContains(button, stop));
    const action = owner?.getAttribute('data-action');
    return action && SELECTION_ACTIONS.includes(action as SelectionAction)
      ? (action as SelectionAction)
      : undefined;
  }

  /** Whether `button` is still one of this toolbar's own stops -- rendered inside the shadow root,
   *  or slotted as a light-DOM child of the host. */
  private ownsActionButton(button: HTMLElement): boolean {
    return this.actionButtons().includes(button);
  }

  private onActionsSlotChange = (): void => {
    if (!this.open || !this.text) return;
    // A consumer adding or removing a slotted action changes the stop count without changing any
    // reactive property, so nothing else would re-derive the roving tab stops.
    void this.syncRovingStops();
  };

  private async syncRovingStops(
    preferredIndex = this.activeActionIndex,
    requestedRepair?: ActionFocusRepair
  ): Promise<HTMLElement | undefined> {
    const generation = this.lifecycleGeneration;
    const owner = this.ownerDocument.defaultView;
    const request = ++this.rovingGeneration;
    if (!owner || !this.isConnected || !this.open || !this.text) return undefined;
    const roots = this.actionRoots();
    // An action root that is not upgraded yet has no `updateComplete` and settles at once. A slotted
    // root whose update failed (or whose getter throws) settles as rejected and never aborts repair.
    await Promise.allSettled(
      roots.map(async (root) => (root as Element & { updateComplete?: Promise<unknown> }).updateComplete)
    );
    await Promise.resolve();
    if (
      request !== this.rovingGeneration ||
      !this.isCurrentLifecycle(generation, owner) ||
      !this.open ||
      !this.text
    )
      return undefined;
    const buttons = this.actionButtons();
    if (
      buttons.some(
        (button) =>
          !button.isConnected ||
          button.ownerDocument !== this.ownerDocument
      )
    )
      return undefined;
    const focused = requestedRepair ?? this.focusedAction;
    const exactIndex = focused ? buttons.indexOf(focused.stop) : -1;
    const retainedIndex =
      exactIndex >= 0
        ? exactIndex
        : focused?.action
        ? buttons.findIndex(
            (button) => this.actionForStop(button) === focused.action
          )
        : -1;
    const targetIndex =
      retainedIndex >= 0
        ? retainedIndex
        : focused
        ? Math.min(Math.max(0, focused.index), Math.max(0, buttons.length - 1))
        : Math.min(
            Math.max(0, preferredIndex),
            Math.max(0, buttons.length - 1)
          );
    this.setRovingStops(buttons, targetIndex);
    const target = buttons[targetIndex];
    if (focused && target !== focused.stop) {
      applyComposedFocusRepair(focused.repair, target ?? this.toolbar ?? null);
      if (this.focusedAction === focused) this.focusedAction = undefined;
    }
    return target;
  }

  /** A manager-written tabindex must not turn an otherwise non-action element into a permanent
   *  authored action after that manager releases it. */
  private hasAuthoredActionTabIndex(button: HTMLElement): boolean {
    const lease = this.actionTabIndexLeases.get(button);
    return lease ? lease.hasAuthored(button) : button.hasAttribute('tabindex');
  }

  private writeActionTabIndex(
    button: HTMLElement,
    tabIndex: 0 | -1,
  ): void {
    let lease = this.actionTabIndexLeases.get(button);
    if (!lease) this.actionTabIndexLeases.set(button, lease = leaseTabIndex());
    lease.set(button, tabIndex);
  }

  private releaseActionTabIndex(button: HTMLElement): void {
    const lease = this.actionTabIndexLeases.get(button);
    if (!lease) return;
    lease.release();
    this.actionTabIndexLeases.delete(button);
  }

  private teardownRovingStops(): void {
    this.rovingGeneration++;
    this.pendingActionFocus = undefined;
    this.focusedAction = undefined;
    this.actionObserver?.disconnect();
    this.actionObserver = undefined;
    this.releaseManagedActionStops();
  }

  private releaseManagedActionStops(): void {
    for (const button of this.managedActionStops) {
      this.releaseActionTabIndex(button);
    }
    this.managedActionStops.clear();
  }

  private setRovingStops(buttons: HTMLElement[], index: number): void {
    this.actionObserver?.disconnect();
    const nextStops = new Set(buttons);
    for (const previous of this.managedActionStops) {
      if (!nextStops.has(previous)) this.releaseActionTabIndex(previous);
    }
    this.activeActionIndex =
      buttons.length === 0
        ? 0
        : Math.min(Math.max(0, index), buttons.length - 1);
    buttons.forEach((button, buttonIndex) => {
      this.writeActionTabIndex(
        button,
        buttonIndex === this.activeActionIndex ? 0 : -1,
      );
    });
    this.managedActionStops = nextStops;
    this.observeActionChanges(buttons);
  }

  private observeActionChanges(buttons: HTMLElement[]): void {
    this.actionObserver?.disconnect();
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    const toolbar = this.toolbar;
    if (!Observer || !toolbar || !this.isConnected || !this.open || !this.text) {
      this.actionObserver = undefined;
      return;
    }
    const observer = new Observer(this.onActionMutations);
    const roots = new Set<Node>([toolbar, ...this.actionRoots()]);
    for (const button of buttons) {
      let current: Element | null = button;
      while (current && current !== this) {
        const root = getRootNodeOf(current);
        if (root.nodeType === 11 && 'host' in root) roots.add(root);
        current = composedParentElement(current);
      }
    }
    const options = observeStopChanges();
    for (const root of roots) observer.observe(root, options);
    this.actionObserver = observer;
  }

  private onActionMutations = (records: MutationRecord[]): void => {
    void records;
    if (!this.open || !this.text) return;
    void this.syncRovingStops();
  };

  private onToolbarFocusIn = (event: FocusEvent): void => {
    const buttons = this.actionButtons();
    const path = event.composedPath();
    const index = buttons.findIndex((button) => path.includes(button));
    if (index < 0) {
      this.focusedAction = undefined;
      return;
    }
    const origin = path[0] as Partial<HTMLElement> | undefined;
    const stop =
      origin?.nodeType === 1 && typeof origin.focus === 'function'
        ? (origin as HTMLElement)
        : buttons[index];
    const toolbar = this.toolbar;
    const repair =
      stop && toolbar ? captureComposedFocusRepair(stop, toolbar) : null;
    this.focusedAction =
      stop && repair
        ? { action: this.actionForStop(stop), index, repair, stop }
        : undefined;
    void this.syncRovingStops(index);
  };

  private onToolbarFocusOut = (event: FocusEvent): void => {
    const destination = event.relatedTarget;
    if (
      destination &&
      (destination as Node).nodeType === 1 &&
      !composedContains(this, destination as Element)
    ) {
      this.focusedAction = undefined;
    }
  };

  private onToolbarKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || isEditableKeyEventTarget(event)) return;
    const buttons = this.actionButtons();
    if (buttons.length === 0) return;
    const path = event.composedPath();
    const originIndex = buttons.findIndex((button) => path.includes(button));
    if (originIndex < 0 && path[0] !== event.currentTarget) return;
    const currentIndex =
      originIndex >= 0 ? originIndex : this.activeActionIndex;
    const next = this.rovingToolbar.move(event, buttons.length, currentIndex, this.effectiveDirection);
    if (next === null) return;
    event.preventDefault();
    // Arrow/Home/End is an intentional move away from the currently focused stop, so the live
    // repair snapshot must not pin reconciliation to that old stop.
    this.focusedAction = undefined;
    const generation = this.lifecycleGeneration;
    const owner = this.ownerDocument.defaultView;
    const origin = activeFocusFromHost(this);
    void this.syncRovingStops(next).then((button) => {
      if (
        !button ||
        !this.isCurrentLifecycle(generation, owner) ||
        !button.isConnected ||
        button.ownerDocument !== this.ownerDocument ||
        activeFocusFromHost(this) !== origin ||
        !this.ownsActionButton(button)
      )
        return;
      button.focus();
    });
  };

  private actionPartNames(action: SelectionAction): string {
    const parts = ['action'];
    switch (action) {
      case 'ask':
        parts.push('action-ask');
        break;
      case 'quote':
        parts.push('action-quote');
        break;
      case 'cite':
        parts.push('action-cite');
        break;
      case 'copy':
        parts.push('action-copy');
        break;
    }
    return parts.join(' ');
  }

  private actionLabel(action: SelectionAction): string {
    switch (action) {
      case 'ask':
        return this.localize('selectionAsk');
      case 'quote':
        return this.localize('selectionQuote');
      case 'cite':
        return this.localize('selectionCite');
      case 'copy':
        return this.localize(this.copyFailed ? 'copyFailed' : 'copy');
    }
  }

  /** Coerces a caller-supplied `rect` to finite geometry before it reaches the toolbar's inline
   *  style -- `rect` is typed `DOMRectReadOnly`, but TS cannot enforce that across the property
   *  boundary. */
  private safeRect(rect: DOMRectReadOnly): {
    left: number;
    top: number;
    width: number;
    height: number;
    right: number;
    bottom: number;
    inlineCenter: number;
  } {
    const left = finiteRange(rect.left, 0, -Number.MAX_VALUE, Number.MAX_VALUE);
    const top = finiteRange(rect.top, 0, -Number.MAX_VALUE, Number.MAX_VALUE);
    const width = finiteRange(rect.width, 0, 0, Number.MAX_VALUE);
    const height = finiteRange(rect.height, 0, 0, Number.MAX_VALUE);
    const right = finiteAdd(left, width);
    const bottom = finiteAdd(top, height);
    return {
      left,
      top,
      width,
      height,
      right,
      bottom,
      inlineCenter: finiteMidpoint(left, right),
    };
  }

  private viewportBounds(view: Window): {
    left: number;
    top: number;
    width: number;
    height: number;
    right: number;
    bottom: number;
    layoutWidth: number;
  } {
    const layoutWidth = finiteRange(view.innerWidth, 0, 0, Number.MAX_VALUE);
    const layoutHeight = finiteRange(view.innerHeight, 0, 0, Number.MAX_VALUE);
    const viewport = view.visualViewport;
    const left = finiteRange(
      viewport?.offsetLeft ?? 0,
      0,
      0,
      Number.MAX_VALUE,
    );
    const top = finiteRange(
      viewport?.offsetTop ?? 0,
      0,
      0,
      Number.MAX_VALUE,
    );
    const width = finiteRange(
      viewport?.width ?? layoutWidth,
      layoutWidth,
      0,
      Number.MAX_VALUE,
    );
    const height = finiteRange(
      viewport?.height ?? layoutHeight,
      layoutHeight,
      0,
      Number.MAX_VALUE,
    );
    return {
      left,
      top,
      width,
      height,
      right: finiteAdd(left, width),
      bottom: finiteAdd(top, height),
      layoutWidth,
    };
  }

  private px(value: number): string {
    return `${finiteRange(value, 0, -Number.MAX_VALUE, Number.MAX_VALUE)}px`;
  }

  /** Resolves the shared selection-anchor and collision-edge distance from the host's live
   *  custom property. Placement works in viewport pixels, so it must not pass an unresolved CSS
   *  expression into geometry math; unsupported values retain the historical 8px fallback. */
  private placementGapPx(view: Window): number {
    const computed = view.getComputedStyle(this);
    const publicValue = resolveCssTokenLength(
      computed.getPropertyValue('--lr-selection-toolbar-placement-gap').trim(),
      { host: this },
    );
    if (publicValue !== undefined) {
      return finiteRange(publicValue, DEFAULT_PLACEMENT_GAP_PX, 0, Number.MAX_VALUE);
    }
    const tokenValue = resolveCssTokenLength(
      computed.getPropertyValue('--lr-space-s').trim(),
      { host: this },
    );
    return finiteRange(
      tokenValue ?? DEFAULT_PLACEMENT_GAP_PX,
      DEFAULT_PLACEMENT_GAP_PX,
      0,
      Number.MAX_VALUE,
    );
  }

  private updateToolbarPosition = (): void => {
    const toolbar = this.toolbar;
    const view = this.ownerDocument.defaultView;
    if (!toolbar || !view) return;
    const viewport = this.viewportBounds(view);
    const maxEdge = finiteMidpoint(
      0,
      Math.min(viewport.width, viewport.height),
    );
    const gap = finiteRange(this.placementGapPx(view), DEFAULT_PLACEMENT_GAP_PX, 0, maxEdge);
    const edge = gap;
    const fallbackInline = finiteMidpoint(viewport.left, viewport.right);
    const rect = this.rect
      ? this.safeRect(this.rect)
      : {
          left: fallbackInline,
          top: viewport.top,
          width: 0,
          height: 0,
          right: fallbackInline,
          bottom: viewport.top,
          inlineCenter: fallbackInline,
        };
    const doubleEdge = finiteAdd(edge, edge);
    const maxInlineSize = finiteRange(
      finiteAdd(viewport.width, -doubleEdge),
      0,
      0,
      Number.MAX_VALUE,
    );
    const maxBlockSize = finiteRange(
      finiteAdd(viewport.height, -doubleEdge),
      0,
      0,
      Number.MAX_VALUE,
    );
    const inlineLimit = this.px(maxInlineSize);
    const blockLimit = this.px(maxBlockSize);
    if (toolbar.style.getPropertyValue('--_lr-selection-toolbar-max-inline-size') !== inlineLimit) {
      toolbar.style.setProperty('--_lr-selection-toolbar-max-inline-size', inlineLimit);
    }
    if (toolbar.style.getPropertyValue('--_lr-selection-toolbar-max-block-size') !== blockLimit) {
      toolbar.style.setProperty('--_lr-selection-toolbar-max-block-size', blockLimit);
    }
    const width = finiteRange(toolbar.offsetWidth, 0, 0, Number.MAX_VALUE);
    const height = finiteRange(toolbar.offsetHeight, 0, 0, Number.MAX_VALUE);
    const desiredInline = finiteRange(
      rect.inlineCenter,
      viewport.left,
      viewport.left,
      viewport.right,
    );
    const anchorBlock = finiteRange(rect.top, viewport.top, viewport.top, viewport.bottom);
    const desiredLeft = finiteAdd(desiredInline, -finiteMidpoint(0, width));
    const minLeft = finiteAdd(viewport.left, edge);
    const maxLeft = Math.max(
      minLeft,
      finiteAdd(finiteAdd(viewport.right, -width), -edge),
    );
    const left = finiteRange(desiredLeft, minLeft, minLeft, maxLeft);
    const above = finiteAdd(finiteAdd(rect.top, -height), -gap);
    const below = finiteAdd(rect.bottom, gap);
    const minTop = finiteAdd(viewport.top, edge);
    const desiredTop = above >= minTop ? above : below;
    const maxTop = Math.max(
      minTop,
      finiteAdd(finiteAdd(viewport.bottom, -height), -edge),
    );
    const top = finiteRange(desiredTop, minTop, minTop, maxTop);
    const direction = this.effectiveDirection;
    const logicalInline =
      direction === 'rtl'
        ? finiteAdd(viewport.layoutWidth, -desiredInline)
        : desiredInline;
    toolbar.style.setProperty(
      '--_lr-selection-toolbar-inline-start',
      this.px(logicalInline),
    );
    toolbar.style.setProperty(
      '--_lr-selection-toolbar-block-start',
      this.px(anchorBlock),
    );
    toolbar.style.setProperty(
      '--_lr-selection-toolbar-inline-shift',
      this.px(finiteAdd(left, -desiredLeft)),
    );
    toolbar.style.setProperty(
      '--_lr-selection-toolbar-block-shift',
      this.px(finiteAdd(top, -finiteAdd(anchorBlock, -height))),
    );
    toolbar.toggleAttribute('data-positioned', true);
    this.positionedDirection = direction;
  };

  private startPositioning(): void {
    this.retirePositioning();
    const toolbar = this.toolbar;
    const view = this.ownerDocument.defaultView;
    if (!toolbar || !view || !this.isConnected) return;
    const resizeFrame = new OwnedFrame(this);
    const scheduleResizeUpdate = (): void => {
      if (!resizeFrame.pending) resizeFrame.schedule(this.updateToolbarPosition);
    };
    const observer = new OwnedResizeObserver(this, scheduleResizeUpdate);
    observer.observe(toolbar);
    // The getter returns null once the document stops being fully active, so detach from the
    // exact object that was subscribed.
    const visualViewport = view.visualViewport;
    view.addEventListener('resize', scheduleResizeUpdate);
    visualViewport?.addEventListener('resize', scheduleResizeUpdate);
    visualViewport?.addEventListener('scroll', scheduleResizeUpdate);
    this.updateToolbarPosition();
    this.stopPositioning = () => {
      observer.disconnect();
      resizeFrame.cancel();
      view.removeEventListener('resize', scheduleResizeUpdate);
      visualViewport?.removeEventListener('resize', scheduleResizeUpdate);
      visualViewport?.removeEventListener('scroll', scheduleResizeUpdate);
    };
  }

  private retirePositioning(): void {
    const stop = this.stopPositioning;
    this.stopPositioning = undefined;
    this.positionedDirection = undefined;
    stop?.();
  }

  /**
   * The toolbar is `position: fixed` with viewport-pixel insets, so a transformed, filtered or
   * contained ancestor (a per-message toolbar inside a virtualized transcript row) would re-base
   * and clip it. Where the native Popover API exists it is shown in the browser top layer instead.
   * Re-tested on every render and reconnect while open; the closed toolbar is removed from the
   * template, which releases the promotion.
   */
  private escapeTrappingAncestor(): void {
    const toolbar = this.toolbar;
    if (!toolbar || isLibraryPromotedAndShowing(toolbar)) return;
    if (needsTopLayerEscape(toolbar)) promoteToTopLayer(toolbar);
    else stripStaleTopLayer(toolbar);
  }

  override render(): TemplateResult {
    if (!this.open || !this.text) return html`${nothing}`;
    const hostLabel = this.accessibleLabel;
    const label = hostLabel === '' ? '' : normalizeLabel(hostLabel) ??
      (this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('selectionToolbarLabel'));
    return html`<div
      part="toolbar"
      role="toolbar"
      aria-label=${label}
      tabindex="-1"
      @focusin=${this.onToolbarFocusIn}
      @focusout=${this.onToolbarFocusOut}
      @keydown=${this.onToolbarKeyDown}
    >
        <span class="glass-scroll-layer" aria-hidden="true"></span>
      ${repeat(
        this.effectiveActions,
        (action) => action,
        (action) => html`<lr-button
          .strings=${this.strings}
          part=${this.actionPartNames(action)}
          data-action=${action}
          size="xs"
          appearance="plain"
          @click=${() => void this.activate(action)}
          >${this.actionLabel(action)}</lr-button
        >`
      )}<slot name="actions" @slotchange=${this.onActionsSlotChange}></slot>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-selection-toolbar': LyraSelectionToolbar;
  }
}
