import { projectStringList } from '../../../internal/data-descriptors.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { HostChildrenObserver } from '../../../internal/owned-observer.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  writeOptionalSize,
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { literalSetConverter, optionalLiteralSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isAccessibilitySubtreeExcluded } from '../../../internal/accessibility-exposure.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { activeFocusFromHost, composedParentElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  collectComposedFocusTargets,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { AdjacentRunScheduler, measureAdjacentRuns, type AdjacentRunPosition } from '../../../internal/adjacent-runs.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type {
  LyraToggle,
  LyraToggleAppearance,
  LyraToggleGroupLink,
} from '../toggle/toggle.class.js';
import { styles } from './toggle-group.styles.js';
import { attributeOf, parentElementOf } from '../../../internal/safe-dom-read.js';
import { deferClick } from '../../../internal/deferred-click.js';

/** `multiple`: zero or more pressed. `single`: zero or one pressed, so the choice can be cleared. */
export type LyraToggleGroupSelectionMode = 'single' | 'multiple';

/** The group-level proposal one owned toggle's pending activation translates into. */
export interface LyraToggleGroupToggleRequestDetail {
  /** The group value that would result from the activation, in DOM order. */
  readonly value: readonly string[];
  /** The group value as it stands while the request is dispatched. */
  readonly previousValue: readonly string[];
  /** The toggle the user acted on, kept by identity. */
  readonly option: LyraToggle;
}

export interface LyraToggleGroupEventMap {
  'lr-change-request': CustomEvent<
    LyraEventDetailSnapshot<LyraToggleGroupToggleRequestDetail>
  >;
  'lr-change': CustomEvent<Readonly<{ value: readonly string[]; previousValue: readonly string[]; option: LyraToggle }>>;
}

const SELECTION_MODE = literalSetConverter<LyraToggleGroupSelectionMode>(
  ['single', 'multiple'],
  'multiple',
);
const ORIENTATION = literalSetConverter<LyraOrientation>(['horizontal', 'vertical'], 'horizontal');
const APPEARANCE = optionalLiteralSetConverter<LyraToggleAppearance>(['plain', 'outlined']);

const AMBIGUOUS_VALUE_WARNING_KEY = 'lyra-toggle-group-ambiguous-values';
const AMBIGUOUS_VALUE_WARNING =
  '<lr-toggle-group>: empty or duplicate toggle values make the group value ambiguous; give each toggle a distinct value.';

// Every attribute the ownership and availability predicates read, on a toggle or on any wrapper
// between it and the group. `class` and `style` matter because a stylesheet can hide a toggle.
const OBSERVED_ATTRIBUTES = [
  'slot',
  'pressed',
  'disabled',
  'value',
  'hidden',
  'inert',
  'aria-hidden',
  'aria-disabled',
  'class',
  'style',
];

interface TrackedFocus {
  readonly toggle: LyraToggle;
  readonly snapshot: ComposedFocusRepairSnapshot;
}

/**
 * `<lr-toggle-group>` — a set of `<lr-toggle>` children behind one tab stop.
 *
 * `selection-mode="multiple"` (the default) lets any number of toggles be pressed.
 * `selection-mode="single"` allows **zero or one**: pressing a toggle releases the others, and
 * pressing the pressed toggle again clears the choice. Each toggle keeps its `aria-pressed` button
 * semantics in both modes, which convey no exclusivity to assistive technology, so state an
 * exclusive choice in the group's name (`label="Highlight colour (optional, pick one)"`). A choice
 * that must never be empty -- text alignment, view mode -- is a radio choice: use
 * `<lr-radio-group>` with `<lr-radio-button>`, which conveys exclusivity and position.
 *
 * Owned toggles are the light-DOM `<lr-toggle>` descendants whose nearest group is this one and
 * whose top-level wrapper sits in the default slot, so wrappers such as a tooltip are allowed while
 * nested groups keep their own toggles. The group renders exactly one internal tab stop and roves
 * between available toggles with the arrow keys (mirrored under RTL; Up/Down when vertical), Home
 * and End. Arrows only move focus; Enter and Space toggle the focused toggle. It projects its
 * `disabled` and its opt-in `size`/`appearance` onto every owned toggle without rewriting their own
 * attributes, and joins horizontally adjacent toggles into one bordered run measured from their
 * rendered geometry. A toggle that upgrades after the group, or is added later, is adopted, and a
 * `value` assigned before any toggle carries one of its values is applied once one does.
 *
 * The group is the aggregate event surface, like `<lr-checkbox-group>`: one user activation raises
 * one `lr-change-request` and one `lr-change`, both from the group and never from the owned toggle.
 * Programmatic `value`, `pressed` and `selection-mode` changes are silent.
 *
 * Unavailable toggles (disabled, `hidden`, `inert`, `aria-hidden`, `aria-disabled`, or CSS-hidden,
 * on the toggle or a wrapper) are skipped by the arrow keys, never become the tab stop, and ignore
 * activation, including a pointer click.
 *
 * `focus()` focuses the current tab stop, `blur()` releases whichever owned toggle holds focus, and
 * `click()` toggles the current tab stop through its full user-activation path, so the request and
 * `lr-change` fire and a veto still applies. `focus()` and `click()` are no-ops while the group is
 * disabled or no toggle is available; `blur()` always releases focus.
 *
 * A host `aria-label` or `label` names the internal `role="group"` element; a host
 * `aria-labelledby` and `aria-describedby` are forwarded onto it as element references.
 *
 * The group does not implement `getToolbarActions()`: inside `<lr-message-actions>` it stays one
 * nested composite with its own tab stop, and its toggles contribute no actions of their own.
 * It is not form-associated and submits nothing; give every toggle a distinct `value`, which the
 * group warns about once in development when it finds an empty or duplicate one.
 *
 * @customElement lr-toggle-group
 * @slot - `<lr-toggle>` children, directly or inside wrappers.
 * @event lr-change-request - An owned toggle is about to flip;
 *   `detail: { value, previousValue, option }` carries the group value that *would* result, the
 *   value as it stands, and the toggle the user acted on (by identity). Cancelable:
 *   `preventDefault()` keeps every toggle unchanged and no `lr-change` follows. A listener may
 *   instead resolve the request by assigning the group's `value` itself during the dispatch, which
 *   suppresses the change the same way, as does a listener that disables, detaches or adopts the
 *   group, or moves the option out of it or makes it unavailable. The detail is a detached, frozen snapshot.
 * @event lr-change - A committed user change, with single-mode exclusivity already applied;
 *   `detail: { value, previousValue, option }`. Not cancelable and not fired for programmatic changes.
 * @csspart base - The `role="group"` flex container.
 * @cssprop [--lr-toggle-group-gap=0] - Gap between toggles along the group's axis. The built-in
 *   default is 0 when horizontal, so adjacent toggles join, and `var(--lr-space-2xs)` when
 *   vertical. Any real gap keeps every toggle's corners.
 * @cssprop [--lr-toggle-group-wrap-gap=var(--lr-space-2xs)] - Gap between wrapped lines.
 * @status stable
 * @since 21.0.0
 */
export class LyraToggleGroup extends LyraElement<LyraToggleGroupEventMap> {
  // Both details are detached and frozen at the boundary so a listener cannot mutate the group's
  // bookkeeping through them; `option` is the one field kept by identity, because naming which
  // toggle is acting is the point of it.
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-change-request',
    'lr-change',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-change': Object.freeze(['option']),
    'lr-change-request': Object.freeze(['option']),
  });

  static override styles = [LyraElement.styles, sizes, styles];
  static override properties = {
    value: { attribute: false, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
  };

  private readonly description = new HostDescriptionController(this, () => this.groupTarget);
  private groupLabel?: ResolvedAriaRelationshipLease;

  private get groupTarget(): HTMLElement | null {
    return this.renderRoot?.querySelector('[role="group"]') ?? null;
  }

  private syncGroupLabel(): void {
    if (this.groupLabel) this.groupLabel.update(this.groupTarget);
    else this.groupLabel = acquireResolvedAriaRelationship(this, this.groupTarget, 'aria-labelledby');
  }

  private _disabled = false;
  private reflectingDisabled = false;
  private _selectionMode: LyraToggleGroupSelectionMode = 'multiple';
  // An assignment made before registration can override the single-mode attribute. Link and
  // project immediately, but wait for Lit to restore that assignment before releasing toggles.
  private awaitingMode = typeof Node !== 'undefined' && this.getAttribute('selection-mode') === 'single';
  private _orientation: LyraOrientation = 'horizontal';
  private _size?: LyraSize;
  private _appearance?: LyraToggleAppearance;
  /** Toggles currently linked to this group, in the order they were last reconciled. */
  private linked = new Set<LyraToggle>();
  /** The owned toggles, in DOM order, at the last projection; the anchor for clamping the stop. */
  private previousOrder: readonly LyraToggle[] = [];
  private runPositions = new WeakMap<LyraToggle, AdjacentRunPosition>();
  private syncing = false;
  private pendingValue?: readonly string[];
  /** The roving anchor: the last focused toggle, or where the stop clamped to after it vanished. */
  private lastFocused?: LyraToggle;
  /** The most recently pressed toggle in single mode, which wins an exclusivity repair. */
  private lastPressed?: LyraToggle;
  private trackedFocus?: TrackedFocus;
  private readonly runs = new AdjacentRunScheduler(this, () => this.measureRuns());
  private generation = 0;
  private pendingDefinitions?: WeakSet<CustomElementRegistry>;
  private valueSyncQueued = false;
  // Shared with every other veto point: a listener that answers the group request by assigning
  // `value` finishes before the toggle's pending commit runs, and a before/after compare reads
  // "unchanged" whenever it assigned the value the group already held.
  private readonly groupGuard = new VetoWriteGuard();
  private readonly link: LyraToggleGroupLink = {
    owns: (toggle) => this.isConnected && this.ownsToggle(toggle),
    pressedWritten: (toggle) => this.onPressedWritten(toggle),
    valueWritten: (toggle) => this.onValueWritten(toggle),
  };

  /** `multiple` (zero or more, the default) or `single` (zero or one). Unsupported values fall back
   *  to `multiple`. Switching to `single` silently keeps only the first pressed toggle. */
  @property({ attribute: 'selection-mode', reflect: true, converter: SELECTION_MODE })
  get selectionMode(): LyraToggleGroupSelectionMode {
    return this._selectionMode;
  }
  set selectionMode(next: LyraToggleGroupSelectionMode) {
    const normalized = SELECTION_MODE.normalizeReflected(this, 'selection-mode', next);
    const old = this._selectionMode;
    if (old === normalized) return;
    this._selectionMode = normalized;
    // Recency is tracked only while in single mode, so a pick remembered from an earlier
    // single-mode spell says nothing about presses made in multiple mode since. Entering single
    // mode starts over and keeps the first pressed toggle, as documented.
    if (normalized === 'single') this.lastPressed = undefined;
    this.sync();
    this.requestUpdate('selectionMode', old);
  }

  /** Arrow-key axis and layout. Vertical groups never join their toggles into a run. */
  @property({ reflect: true, converter: ORIENTATION })
  get orientation(): LyraOrientation {
    return this._orientation;
  }
  set orientation(next: LyraOrientation) {
    const normalized = ORIENTATION.normalizeReflected(this, 'orientation', next);
    const old = this._orientation;
    if (old === normalized) return;
    this._orientation = normalized;
    // Project the new axis now: waiting for the next measured frame would paint a vertical stack
    // with horizontally joined corners for a frame when the change lands inside a frame callback.
    if (this.isConnected && this.hasUpdated) this.project(this.toggles());
    this.requestUpdate('orientation', old);
  }

  /** Opt-in tier projected onto every owned toggle, on the shared ladder. Unset (the default) and
   *  unsupported values leave each toggle's own `size` in charge. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, size => {
      this._size = size;
      this.sync();
    });
  }

  /** Opt-in `plain`/`outlined` appearance projected onto every owned toggle. Unset (the default)
   *  and unsupported values leave each toggle's own `appearance` in charge. */
  @property({ reflect: true, converter: APPEARANCE })
  get appearance(): LyraToggleAppearance | undefined {
    return this._appearance;
  }
  set appearance(next: LyraToggleAppearance | undefined) {
    const normalized = APPEARANCE.normalizeReflected(this, 'appearance', next);
    const old = this._appearance;
    if (old === normalized) return;
    this._appearance = normalized;
    this.sync();
    this.requestUpdate('appearance', old);
  }

  /** Accessible-name fallback for the group when the host has no `aria-label`. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Disables every owned toggle, leaving each toggle's own `disabled` untouched. */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    // The reflection below re-enters through `attributeChangedCallback`; that echo changes nothing.
    if (this.reflectingDisabled) return;
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.reflectingDisabled = true;
    try {
      this.toggleAttribute('disabled', this._disabled);
    } finally {
      this.reflectingDisabled = false;
    }
    if (old === this._disabled) return;
    this.sync();
    this.requestUpdate('disabled', old, { reflect: false });
  }

  /**
   * The distinct `value`s of the pressed owned toggles, in DOM order, as a frozen snapshot.
   *
   * Assigning presses the toggles the array names and releases every other one, silently. In
   * `single` mode only the first owned toggle matching the first listed value that names any
   * toggle is pressed. An assignment none of whose values names an owned toggle yet -- made before
   * any toggle exists, or while the toggles still lack their `value`s -- is held and applied once a
   * toggle carrying one of those values arrives, by attribute or by property; a later assignment, a
   * press or a programmatic `pressed` write on an owned toggle drops it; moving the group keeps it.
   */
  get value(): readonly string[] {
    const values = new Set<string>();
    for (const toggle of this.toggles()) if (toggle.pressed) values.add(toggle.value);
    return Object.freeze([...values]);
  }
  set value(next: readonly string[] | null | undefined) {
    // Unconditional, including an assignment of the value already held: the guard tracks that a
    // write happened, not that a value differs.
    markVetoGuardWrite(this.groupGuard);
    const requested = projectStringList(next, 10_000) ?? Object.freeze([]);
    const toggles = this.toggles();
    if (toggles.length === 0) {
      this.pendingValue = requested;
      return;
    }
    this.pendingValue = this.applyValue(toggles, requested) || requested.length === 0 ? undefined : requested;
    this.sync();
  }

  constructor() {
    super();
    new HostChildrenObserver(this, {
      subtree: true,
      attributeFilter: OBSERVED_ATTRIBUTES,
      onChange: () => this.updateBrowserDerivedState(this.syncNow),
    });
    this.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    this.addEventListener('click', this.onClick);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncGroupLabel();
    // A server-rendered group and its toggles hydrate standalone, as the server rendered them; the
    // group links and projects onto its toggles right after that render instead of before it.
    if (this.hasUpdated) this.sync();
    else this.seedFirstRenderState(this.syncNow);
  }

  private readonly syncNow = (): void => this.sync();

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.description.adopted();
    this.groupLabel?.release();
    this.groupLabel = undefined;
    if (this.isConnected && this.hasUpdated) this.syncGroupLabel();
    this.runs.adopted();
  }

  override disconnectedCallback(): void {
    this.groupLabel?.release();
    this.groupLabel = undefined;
    this.generation += 1;
    this.runs.dispose();
    this.pendingDefinitions = undefined;
    this.valueSyncQueued = false;
    // A value still waiting for its toggles survives a DOM move; the reconnect sync applies it.
    this.trackedFocus = undefined;
    this.lastPressed = undefined;
    // Disconnecting an observer drops its queued records, so a group unwrapped in one step
    // (`group.replaceWith(...group.childNodes)`) would never see its toggles leave. Release every
    // link explicitly; toggles still inside a detached group are standalone until it reconnects.
    for (const toggle of this.linked) toggle.leaveGroup(this.link);
    this.linked = new Set();
    this.previousOrder = [];
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.awaitingMode) {
      this.awaitingMode = false;
      if (this.selectionMode === 'single') this.seedFirstRenderState(this.syncNow);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.isConnected) this.syncGroupLabel();
    // Orientation, direction and language changes move toggles without resizing any of them.
    this.runs.schedule();
  }

  /** Moves focus to the current tab-stop toggle. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (this.disabled) return;
    this.currentStop()?.focus(options);
  }

  /** Removes focus from whichever owned toggle contains the deep active element. */
  override blur(): void {
    this.toggles().find((toggle) => toggle.matches(':focus-within'))?.blur();
  }

  /** Toggles the current tab-stop toggle through its full user-activation path. */
  override click(): void {
    if (this.disabled || deferClick(this)) return;
    this.currentStop()?.click();
  }

  private currentStop(): LyraToggle | undefined {
    return this.computeTabStop(this.toggles());
  }

  /** Whether `element` is a toggle this group owns through its default slot. */
  private ownsToggle(element: Element): boolean {
    if (element.localName !== tag('toggle')) return false;
    // Nested Lit SSR and partial DOM shims may lack `closest()`; ownership needs real ancestry.
    const closest = (element as Partial<Element>).closest;
    if (typeof closest !== 'function') return false;
    if (closest.call(element, tag('toggle-group')) !== this) return false;
    let topLevel: Element = element;
    let parent = parentElementOf(topLevel);
    while (parent && parent !== this) parent = parentElementOf((topLevel = parent));
    if (!parent) return false;
    // The group renders only a default slot, so a child assigned to any named slot is never shown.
    return !attributeOf(topLevel, 'slot');
  }

  private isOwnedToggle(target: EventTarget | null): target is LyraToggle {
    return (
      (target as Partial<Node> | null)?.nodeType === 1 &&
      this.ownsToggle(target as Element) &&
      typeof (target as Partial<LyraToggle>).joinGroup === 'function'
    );
  }

  /** The owned, upgraded toggles in DOM order. */
  private toggles(elements = this.ownedElements()): LyraToggle[] {
    return elements.filter(
      (element): element is LyraToggle => typeof (element as Partial<LyraToggle>).joinGroup === 'function',
    );
  }

  private ownedElements(): Element[] {
    // The document-less Lit server host has no light-DOM query API; an empty collection is the
    // only state available there, and connection restores real reconciliation.
    const querySelectorAll = (this as Partial<Element>).querySelectorAll;
    if (typeof querySelectorAll !== 'function') return [];
    return [...querySelectorAll.call(this, tag('toggle'))].filter((element) => this.ownsToggle(element));
  }

  /**
   * Whether `toggle` can take the tab stop and activation. A bulk pass hands in one `blocked` map so
   * the group host and every shared wrapper are read once per pass rather than once per toggle.
   */
  private isAvailable(toggle: LyraToggle, blocked?: Map<Element, boolean>): boolean {
    if (this.disabled || toggle.disabled) return false;
    for (let current: Element | null = toggle; current; current = composedParentElement(current)) {
      let excluded = blocked?.get(current);
      if (excluded === undefined) {
        excluded = isAccessibilitySubtreeExcluded(current) || isAriaTrue(current.getAttribute('aria-disabled'));
        blocked?.set(current, excluded);
      }
      if (excluded) return false;
      if (current === this) break;
    }
    return true;
  }

  /** The available toggles among `toggles`, in order, from one shared availability pass. */
  private availableToggles(toggles: readonly LyraToggle[]): LyraToggle[] {
    if (this.disabled) return [];
    const blocked = new Map<Element, boolean>();
    return toggles.filter((toggle) => this.isAvailable(toggle, blocked));
  }

  /**
   * Reconciles membership, single-mode exclusivity and any pending value, then projects state onto
   * every owned toggle. Idempotent: it writes only what changed.
   */
  private sync(): void {
    if (this.syncing || !this.isConnected) return;
    const elements = this.ownedElements();
    const toggles = this.toggles(elements);
    this.syncing = true;
    try {
      const current = new Set(toggles);
      if (elements.length !== toggles.length) this.queueDefinitionSync(elements, current);
      for (const toggle of this.linked) {
        if (!current.has(toggle)) toggle.leaveGroup(this.link);
      }
      for (const toggle of toggles) {
        if (!this.linked.has(toggle)) toggle.joinGroup(this.link);
      }
      this.linked = current;
      if (!this.awaitingMode && this.selectionMode === 'single') this.keepOnePressed(toggles);
      if (this.pendingValue !== undefined && toggles.length > 0) {
        // Held until one of its values names a toggle, like `lr-radio-group`'s pending selection.
        const pending = this.pendingValue;
        if (this.applyValue(toggles, pending) || pending.length === 0) this.pendingValue = undefined;
      }
    } finally {
      this.syncing = false;
    }
    this.warnOnAmbiguousValues(toggles);
    this.observeSizes(toggles);
    this.project(toggles);
    this.runs.schedule();
  }

  private keepOnePressed(toggles: readonly LyraToggle[]): void {
    const pressed = toggles.filter((toggle) => toggle.pressed);
    if (pressed.length <= 1) return;
    const keep = this.lastPressed && pressed.includes(this.lastPressed) ? this.lastPressed : pressed[0];
    for (const toggle of pressed) if (toggle !== keep) toggle.pressed = false;
  }

  /** Presses the toggles `requested` names and releases the rest; returns whether any value named a toggle. */
  private applyValue(toggles: readonly LyraToggle[], requested: readonly string[]): boolean {
    const wasSyncing = this.syncing;
    this.syncing = true;
    try {
      if (this.selectionMode === 'single') {
        let chosen: LyraToggle | undefined;
        if (requested.length <= 1) {
          const wanted = requested.find((value) => toggles.some((toggle) => toggle.value === value));
          chosen = wanted === undefined ? undefined : toggles.find((toggle) => toggle.value === wanted);
        } else {
          const firstByValue = new Map<string, LyraToggle>();
          for (const toggle of toggles) {
            const value = toggle.value;
            if (!firstByValue.has(value)) firstByValue.set(value, toggle);
          }
          for (const value of requested) {
            chosen = firstByValue.get(value);
            if (chosen) break;
          }
        }
        for (const toggle of toggles) toggle.pressed = toggle === chosen;
        if (chosen) this.lastPressed = chosen;
        return chosen !== undefined;
      }
      const wanted = new Set(requested);
      let matched = false;
      for (const toggle of toggles) {
        toggle.pressed = wanted.has(toggle.value);
        matched ||= toggle.pressed;
      }
      return matched;
    } finally {
      this.syncing = wasSyncing;
    }
  }

  private onPressedWritten(toggle: LyraToggle): void {
    if (this.syncing || !this.isConnected || !this.ownsToggle(toggle)) return;
    // An explicit press supersedes a value still waiting for its toggle.
    this.pendingValue = undefined;
    if (this.selectionMode !== 'single' || !toggle.pressed) return;
    this.lastPressed = toggle;
    this.syncing = true;
    try {
      for (const other of this.toggles()) {
        if (other !== toggle && other.pressed) other.pressed = false;
      }
    } finally {
      this.syncing = false;
    }
  }

  private onValueWritten(toggle: LyraToggle): void {
    if (this.valueSyncQueued || !this.isConnected || !this.ownsToggle(toggle)) return;
    // A framework binding writes every toggle's value in one task; reconcile them in one pass.
    this.valueSyncQueued = true;
    const generation = this.generation;
    queueMicrotask(() => {
      if (this.generation !== generation) return;
      this.valueSyncQueued = false;
      if (this.isConnected) this.updateBrowserDerivedState(this.syncNow);
    });
  }

  private warnOnAmbiguousValues(toggles: readonly LyraToggle[]): void {
    const seen = new Set<string>();
    for (const toggle of toggles) {
      if (toggle.value === '' || seen.has(toggle.value)) {
        devWarnOnce(AMBIGUOUS_VALUE_WARNING_KEY, AMBIGUOUS_VALUE_WARNING);
        return;
      }
      seen.add(toggle.value);
    }
  }

  /**
   * The one available toggle that carries the internal tab stop: the roving anchor, else the first
   * pressed, else the first. When the anchor disappears or becomes unavailable the stop clamps to
   * the next available toggle, else the previous one, and that toggle becomes the new anchor.
   */
  private computeTabStop(
    toggles: readonly LyraToggle[],
    available: readonly LyraToggle[] = this.availableToggles(toggles),
  ): LyraToggle | undefined {
    if (available.length === 0) return undefined;
    const anchor = this.lastFocused;
    if (anchor && available.includes(anchor)) return anchor;
    if (anchor) {
      const index = this.previousOrder.indexOf(anchor);
      if (index >= 0) {
        const availableSet = available.length > 1 ? new Set(available) : undefined;
        const isAvailable = (toggle: LyraToggle): boolean =>
          availableSet ? availableSet.has(toggle) : toggle === available[0];
        let clamped: LyraToggle | undefined;
        for (let next = index + 1; next < this.previousOrder.length; next += 1) {
          const toggle = this.previousOrder[next]!;
          if (isAvailable(toggle)) {
            clamped = toggle;
            break;
          }
        }
        if (!clamped) {
          for (let previous = index - 1; previous >= 0; previous -= 1) {
            const toggle = this.previousOrder[previous]!;
            if (isAvailable(toggle)) {
              clamped = toggle;
              break;
            }
          }
        }
        if (clamped) {
          this.lastFocused = clamped;
          return clamped;
        }
      }
      this.lastFocused = undefined;
    }
    return available.find((toggle) => toggle.pressed) ?? available[0];
  }

  private project(toggles: readonly LyraToggle[], available?: readonly LyraToggle[]): void {
    const stop = this.computeTabStop(toggles, available);
    this.previousOrder = [...toggles];
    const horizontal = this.orientation === 'horizontal';
    for (const toggle of toggles) {
      toggle.setGroupProjection({
        disabled: this.disabled,
        tabbable: toggle === stop,
        size: this.size ?? null,
        appearance: this.appearance ?? null,
        run: horizontal ? this.runPositions.get(toggle) ?? 'standalone' : 'standalone',
      });
    }
    this.repairFocus(toggles, stop);
  }

  /** Moves focus that was lost with a removed or hidden toggle onto the new tab stop. */
  private repairFocus(toggles: readonly LyraToggle[], stop: LyraToggle | undefined): void {
    const tracked = this.trackedFocus;
    if (!tracked) return;
    if (toggles.includes(tracked.toggle) && this.isAvailable(tracked.toggle)) return;
    this.trackedFocus = undefined;
    if (!stop) return;
    const target = collectComposedFocusTargets(stop, { includeRoot: false, mode: 'programmatic' }).elements[0];
    if (target) {
      applyComposedFocusRepair(tracked.snapshot, () => [target]);
      return;
    }
    // A replacement toggle that has not rendered yet has no button to receive focus; repair once it has.
    if (stop.hasUpdated) return;
    const generation = this.generation;
    const ownerDocument = this.ownerDocument;
    void stop.updateComplete.then(() => {
      if (
        this.generation !== generation || !this.isConnected || this.ownerDocument !== ownerDocument ||
        !this.ownsToggle(stop) || !this.isAvailable(stop) || this.trackedFocus !== undefined
      ) return;
      const rendered = collectComposedFocusTargets(stop, { includeRoot: false, mode: 'programmatic' }).elements[0];
      if (rendered) applyComposedFocusRepair(tracked.snapshot, () => [rendered]);
    });
  }

  private queueDefinitionSync(elements: readonly Element[], upgraded: ReadonlySet<Element>): void {
    const name = tag('toggle');
    const generation = this.generation;
    for (const element of elements) {
      if (upgraded.has(element)) continue;
      // Waiting on a definition that already exists would retrigger sync every microtask.
      const registry = ownRegistry(element);
      if (!registry || registry.get(name) || this.pendingDefinitions?.has(registry)) continue;
      (this.pendingDefinitions ??= new WeakSet()).add(registry);
      const reference = new WeakRef(this);
      void registry.whenDefined(name).then(() => {
        const group = reference.deref();
        if (group?.generation === generation && group.isConnected) group.sync();
      });
    }
  }

  private observeSizes(toggles: readonly LyraToggle[]): void {
    this.runs.observe(toggles);
  }

  /**
   * Measures joined runs from rendered geometry and re-projects. The same pass recomputes the tab
   * stop, so a toggle hidden by a rule no attribute observer can see (a media query, an ancestor
   * outside the group) still moves the stop once its box appears or disappears.
   */
  private measureRuns(): void {
    const toggles = this.toggles();
    const positions = this.orientation === 'horizontal' && toggles.length >= 2
      ? measureAdjacentRuns(toggles, {
        direction: this.effectiveDirection,
        joinable: () => true,
      })
      : toggles.map((): AdjacentRunPosition => 'standalone');
    toggles.forEach((toggle, index) => this.runPositions.set(toggle, positions[index]!));
    this.project(toggles);
  }

  private firstToggleInPath(event: Event): Element | undefined {
    for (const target of event.composedPath()) {
      if (target === this) return undefined;
      if ((target as Partial<Node>).nodeType === 1 && (target as Element).localName === tag('toggle')) {
        return target as Element;
      }
    }
    return undefined;
  }

  private readonly previousValues = new WeakMap<LyraToggle, readonly string[]>();

  /**
   * @internal Raises the group's `lr-change-request` for a pending activation of `option` and
   * returns whether the toggle may commit it. `undefined` when the group does not own the toggle,
   * which then raises its own request.
   */
  requestToggle(option: LyraToggle, proposed: boolean): boolean | undefined {
    if (!this.isOwnedToggle(option)) return undefined;
    // A toggle the group skips for keyboard users (aria-disabled, hidden, inert, ...) is not
    // operable by pointer either.
    if (this.disabled || !this.isAvailable(option)) return false;
    const ownerDocument = this.ownerDocument;
    let allowed = false;
    const previousValue = this.value;
    requestThenCommit({
      requestDetail: {
        value: this.projectedValue(option, proposed),
        previousValue,
        option,
      },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-change-request', detail, init),
      guard: this.groupGuard,
      // The group writes nothing itself: committing means letting the toggle's pending write run.
      // A flag set here stays correct alongside the guard, because a listener that resolved the
      // request by assigning `value` leaves `defaultPrevented` false while still suppressing it.
      commit: () => {
        // A listener that disabled, detached or adopted the group, or moved, hid or disabled the
        // option, retired it.
        allowed = !this.disabled && this.isConnected && this.ownerDocument === ownerDocument &&
          this.ownsToggle(option) && this.isAvailable(option);
      },
    });
    if (allowed) this.previousValues.set(option, previousValue);
    return allowed;
  }

  /** @internal Reports the change of `option` that {@link requestToggle} allowed. */
  commitToggle(option: LyraToggle): void {
    const value = this.value;
    const previousValue = this.previousValues.get(option)!;
    this.previousValues.delete(option);
    this.emit('lr-change', { value, previousValue, option });
  }

  /** The group value that would result if `option` took `pressed`, in DOM order. */
  private projectedValue(option: LyraToggle, pressed: boolean): readonly string[] {
    if (this.selectionMode === 'single') return Object.freeze(pressed ? [option.value] : []);
    const values = new Set<string>();
    for (const toggle of this.toggles()) {
      if (toggle === option ? pressed : toggle.pressed) values.add(toggle.value);
    }
    return Object.freeze([...values]);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const current = this.firstToggleInPath(event);
    if (!current || !this.isOwnedToggle(current)) return;
    const toggles = this.toggles();
    const available = this.availableToggles(toggles);
    const nextIndex = resolveListMove(event, {
      count: available.length,
      current: available.indexOf(current),
      orientation: this.orientation === 'horizontal' ? 'horizontal' : 'vertical',
      direction: this.effectiveDirection,
    });
    if (nextIndex === null) return;
    event.preventDefault();
    // Manual activation: arrows only move focus, so a toggle never flips while being navigated.
    const next = available[nextIndex]!;
    this.lastFocused = next;
    // Nothing changed availability since it was read above, so the projection reuses that pass.
    this.project(toggles, available);
    next.focus();
  };

  private onFocusIn = (event: FocusEvent): void => {
    const toggle = this.firstToggleInPath(event);
    if (!toggle || !this.isOwnedToggle(toggle)) return;
    const snapshot = captureComposedFocusRepair(toggle, toggle);
    this.trackedFocus = snapshot ? { toggle, snapshot } : undefined;
    // Focusing an unavailable toggle (a pointer press on an aria-disabled one) must not anchor the
    // tab stop there; the stop would only clamp onto a neighbour the user never chose.
    if (this.lastFocused === toggle || !this.isAvailable(toggle)) return;
    this.lastFocused = toggle;
    this.project(this.toggles());
  };

  private onFocusOut = (): void => {
    const tracked = this.trackedFocus;
    if (!tracked) return;
    queueMicrotask(() => {
      if (this.trackedFocus !== tracked) return;
      const active = activeFocusFromHost(this);
      if (active !== null && composedContains(tracked.toggle, active)) return;
      const lost =
        active === null || active === this.ownerDocument.body || active === this.ownerDocument.documentElement;
      // Keep the repair only when focus fell to the document together with a toggle that was
      // removed or hidden; a move to any other target is the user's, and is never undone.
      const vanished = !tracked.toggle.isConnected || !this.isAvailable(tracked.toggle);
      if (!lost || !vanished) this.trackedFocus = undefined;
    });
  };

  private onClick = (event: MouseEvent): void => {
    // WebKit does not focus a button on click, so a click also moves the roving anchor.
    const toggle = this.firstToggleInPath(event);
    if (!toggle || !this.isOwnedToggle(toggle) || this.lastFocused === toggle || !this.isAvailable(toggle)) return;
    this.lastFocused = toggle;
    this.project(this.toggles());
  };

  private onSlotChange = (): void => {
    this.updateBrowserDerivedState(this.syncNow);
  };

  override render(): TemplateResult {
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label);
    return html`<div part="base" role="group" aria-label=${name ?? nothing}>
      <slot @slotchange=${this.onSlotChange}></slot>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-toggle-group': LyraToggleGroup;
  }
}
