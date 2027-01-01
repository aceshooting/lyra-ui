import { isElementNode } from '../../../internal/dom-guards.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import {
  activeFocusFromHost,
  composedParentElement,
} from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isRovingItemExposed, type RovingItemStates } from '../../../internal/accessibility-exposure.js';
import { collectInitialSlotAssignment, futureSlotElements } from '../../../internal/initial-slot-collection.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraAccordionItem } from './accordion-item.class.js';
import type {
  LyraAccordionAppearance,
  LyraAccordionHeadingLevel,
  LyraAccordionIconPlacement,
} from './accordion-types.js';
import {
  accordionItemOwnerContext,
  applyAccordionItemOwnerState,
  bindAccordionItemOwner,
  releaseAccordionItemOwner,
} from './accordion-owner.js';
import type { AccordionItemTransitionSource } from './accordion-types.js';
import { styles } from './accordion.styles.js';

const VISIBILITY_STYLE = /display|visibility|content-visibility/i;
const ACCORDION_ICON_PLACEMENT = literalSetConverter<LyraAccordionIconPlacement>(['start', 'end'], 'end');
const ACCORDION_GROUP_APPEARANCE = literalSetConverter<LyraAccordionAppearance>(
  ['filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined'
);
const NAVIGATION_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
const HOST_AVAILABILITY_ATTRIBUTES = ['disabled', 'aria-disabled', 'hidden', 'aria-hidden', 'inert', 'class', 'style'];
const ANCESTOR_AVAILABILITY_ATTRIBUTES = ['hidden', 'aria-hidden', 'inert', 'class', 'style'];

export type LyraAccordionMode = 'single' | 'single-collapsible' | 'multiple';
export interface LyraAccordionEventDetail {
  readonly item: LyraAccordionItem;
}
export interface LyraAccordionEventMap {
  'lr-expand': CustomEvent<LyraEventDetailSnapshot<LyraAccordionEventDetail>>;
  'lr-after-expand': CustomEvent<LyraEventDetailSnapshot<LyraAccordionEventDetail>>;
  'lr-collapse': CustomEvent<LyraEventDetailSnapshot<LyraAccordionEventDetail>>;
  'lr-after-collapse': CustomEvent<LyraEventDetailSnapshot<LyraAccordionEventDetail>>;
  // `lr-expand`/`lr-collapse` carry the direction in the event name; this event carries it in the
  // detail (`expanded`, like every other `lr-toggle-request`, plus the older `collapsed`).
  'lr-toggle-request': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly collapsed: boolean;
      readonly expanded: boolean;
      readonly item: LyraAccordionItem;
    }>
  >;
}

const modeConverter = literalSetConverter<LyraAccordionMode>(['single', 'single-collapsible', 'multiple'], 'multiple');

/**
 * `<lr-accordion>` — coordinates accessible, vertically stacked expandable sections.
 *
 * `mode="multiple"` allows any number of items to expand. `single` permits at most one and keeps
 * the active item open when it is activated again. `single-collapsible` also permits at most one,
 * but allows all items to be collapsed.
 *
 * Only direct `<lr-accordion-item>` children are coordinated. Direct `<lr-details>` panels were
 * accepted before 9.0.0 and no longer are: migrate `summary` to `label`, `open` to `expanded`, and
 * `show()`/`hide()` to `expand()`/`collapse()`. A `<lr-details>` slotted into an accordion today is
 * ordinary content that owns its own disclosure lifecycle -- the group does not apply its
 * presentation, single-panel invariant, roving keyboard model, or lifecycle to it.
 *
 * @customElement lr-accordion
 * @slot - Direct `<lr-accordion-item>` elements.
 * @event lr-expand - Emitted before a direct item expands. `detail: { item }`. Cancelable. Nested
 *   groups emit the same name, with a `detail.item` of their own; handle it as this group's event
 *   only when `event.target === event.currentTarget` (see `lr-toggle-request`).
 * @event lr-after-expand - Emitted after a direct item finishes expanding. `detail: { item }`.
 *   Nested groups emit the same name, with a `detail.item` of their own; handle it as this
 *   group's event only when `event.target === event.currentTarget` (see `lr-toggle-request`).
 * @event lr-collapse - Emitted before a direct item collapses. `detail: { item }`. Cancelable.
 *   Nested groups emit the same name, with a `detail.item` of their own; handle it as this
 *   group's event only when `event.target === event.currentTarget` (see `lr-toggle-request`).
 * @event lr-after-collapse - Emitted after a direct item finishes collapsing. `detail: { item }`.
 *   Nested groups emit the same name, with a `detail.item` of their own; handle it as this
 *   group's event only when `event.target === event.currentTarget` (see `lr-toggle-request`).
 * @event lr-toggle-request - Emitted alongside `lr-expand`/`lr-collapse` for the same proposed
 *   transition, with the direction in the detail instead of the event name, plus `item` to
 *   identify which child is proposed to change. `detail: { expanded, collapsed, item }`, where
 *   `expanded` is the proposed state, as in every other `lr-toggle-request`. Cancelable; a
 *   listener calling `preventDefault()` on either `lr-toggle-request` or the matching
 *   `lr-expand`/`lr-collapse` vetoes the transition, and both always fire so a listener on one
 *   name never misses a transition the other name already vetoed.
 *
 *   **A nested group's events are not scoped to it, so filter by target.** Every accordion event
 *   bubbles and is composed, so an inner `<lr-accordion>` slotted inside an outer item sends its
 *   own `lr-expand`, `lr-collapse`, `lr-toggle-request`, `lr-after-expand` and `lr-after-collapse`
 *   straight through the outer group. A listener bound directly on the outer `<lr-accordion>`
 *   therefore also receives the inner group's — and their `detail.item` is an item of the inner
 *   group, so an outer handler that looks that item up among its own children finds nothing, or
 *   acts on a panel it does not own. Coordination itself is already scoped: an outer group never
 *   applies its single-panel invariant, roving keyboard model, or lifecycle to an inner group's
 *   items. It is only the listener that needs the guard, the same one `<lr-details>` and
 *   `<lr-dialog>` document for their own events:
 *
 *   ```html
 *   <lr-accordion id="outer">
 *     <lr-accordion-item label="Outer">
 *       <lr-accordion>
 *         <lr-accordion-item label="Inner">Inner content.</lr-accordion-item>
 *       </lr-accordion>
 *     </lr-accordion-item>
 *   </lr-accordion>
 *   <script type="module">
 *     const outer = document.querySelector('#outer');
 *     outer.addEventListener('lr-expand', (event) => {
 *       if (event.target !== event.currentTarget) return; // a nested group expanded, not this one
 *       // ...
 *     });
 *   </script>
 *   ```
 * @csspart base - The accordion wrapper.
 * @cssprop [--lr-accordion-radius=var(--lr-radius-container)] - Corner radius of the framed accordion.
 * @cssprop [--lr-accordion-outlined-bg=var(--lr-color-surface)] - Outlined group background.
 * @cssprop [--lr-accordion-outlined-border-color=var(--lr-color-border-subtle)] - Outlined border color.
 * @cssprop [--lr-accordion-filled-bg=var(--lr-color-surface-raised)] - Filled group background.
 * @cssprop [--lr-accordion-filled-border-color=transparent] - Filled border color.
 * @cssprop [--lr-accordion-filled-outlined-bg=var(--lr-color-surface-raised)] - Filled-outlined
 *   group background.
 * @cssprop [--lr-accordion-filled-outlined-border-color=var(--lr-color-border-subtle)] - Filled-outlined
 *   border color.
 * @status stable
 * @since 4.0.0
 */
export class LyraAccordion extends LyraElement<LyraAccordionEventMap> {
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-expand': Object.freeze(['item']),
    'lr-after-expand': Object.freeze(['item']),
    'lr-collapse': Object.freeze(['item']),
    'lr-after-collapse': Object.freeze(['item']),
    'lr-toggle-request': Object.freeze(['item']),
  });
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-expand',
    'lr-after-expand',
    'lr-collapse',
    'lr-after-collapse',
    'lr-toggle-request',
  ]);

  static override styles = [LyraElement.styles, styles];

  #_mode: LyraAccordionMode = 'multiple';
  private readonly panels = new Set<LyraAccordionItem>();
  #rovingItem?: LyraAccordionItem;
  #lastFocusedItem?: LyraAccordionItem;
  #detachedHeading?: LyraAccordionItem;
  /** Set once the user moves focus out of the group while the last focused item was available. */
  #focusLeftGroup = false;
  readonly #availabilityObserver = new OwnedMutationObserver(this, (records) =>
    this.#onAvailabilityMutation(records)
  );
  #panelsInitialized = false;
  /** `collapseAll()` bound these items before their `slotchange` and asked each open one already. */
  #askedToCollapse = false;
  /** Counts `mode` writes, so that one from a listener of a close wins over the write that closed. */
  #modeWrites = 0;
  @query('slot:not([name])') private itemsSlot?: HTMLSlotElement;

  /**
   * Controls whether one or multiple items can be expanded.
   * @default 'multiple'
   */
  @property({ reflect: true, converter: modeConverter })
  get mode(): LyraAccordionMode {
    return this.#_mode;
  }
  set mode(next: LyraAccordionMode) {
    const old = this.#_mode;
    const normalized = modeConverter.normalize(next);
    const write = ++this.#modeWrites;
    if (normalized === old) {
      // An unsupported attribute value resolves to the current mode, so nothing reflects it back.
      modeConverter.normalizeReflected(this, 'mode', normalized);
      return;
    }
    if (
      this.#panelsInitialized &&
      normalized !== 'multiple' &&
      (!this.#reconcileExpandedPanels(false, normalized, write) || this.#hasSecondExpandedPanel() ||
        write !== this.#modeWrites)
    ) {
      // Reflect the still-authoritative old value after an attribute write whose required policy
      // close was vetoed. A direct property write observes the same rejection synchronously.
      this.requestUpdate('mode', normalized);
      return;
    }
    this.#_mode = normalized;
    this.requestUpdate('mode', old);
  }

  /** Icon position applied to direct accordion items. An unsupported value, or removing the
   *  attribute, normalizes to `'end'`.
   *  @default 'end' */
  @property({ attribute: 'icon-placement', reflect: true, converter: ACCORDION_ICON_PLACEMENT })
  iconPlacement: LyraAccordionIconPlacement = 'end';

  /** Heading level applied to direct items. Values other than 1–6 and `none` use h3; removing the
   *  attribute restores `'3'`. */
  @property({ attribute: 'heading-level', reflect: true, converter: declaredDefaultConverter('3') })
  headingLevel: LyraAccordionHeadingLevel = '3';

  /** Visual treatment applied to the group and its direct items. An unsupported value, or
   *  removing the attribute, normalizes to `'outlined'`.
   *  @default 'outlined' */
  @property({ reflect: true, converter: ACCORDION_GROUP_APPEARANCE })
  appearance: LyraAccordionAppearance = 'outlined';

  override connectedCallback(): void {
    super.connectedCallback();
    this.#armAvailabilityObserver();
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (!this.isConnected) return;
        const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot');
        if (slot) this.#bindPanels(slot.assignedElements({ flatten: true }));
      });
    }
  }

  override disconnectedCallback(): void {
    this.#resetAvailabilityObserver();
    for (const panel of this.panels) releaseAccordionItemOwner(panel, this);
    this.panels.clear();
    this.#rovingItem = undefined;
    this.#lastFocusedItem = undefined;
    this.#detachedHeading = undefined;
    super.disconnectedCallback();
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    // happy-dom (through at least 20.14.5) never fires the default slot's INITIAL `slotchange` --
    // see `collectInitialSlotAssignment`'s own doc. Collect once here too, from the slot's current
    // assignment. `#bindPanels()` is already written to be called repeatedly -- the same reconnect
    // path above calls it directly -- diffing the previous panel set by identity for ownership
    // release, and its `#reconcileExpandedPanels()` single-panel-mode enforcement is a converge-to-
    // invariant pass that finds nothing left to do on a second call over an unchanged panel set. So
    // a real browser also firing the initial event contributes no duplicate side effect. Deferred a
    // microtask: `#bindPanels()`
    // can expand/collapse a panel (a reactive `expanded` property), and doing so synchronously here
    // -- after this same update has already been marked complete -- would trip Lit's "scheduled an
    // update after an update completed" dev warning.
    const slot = this.itemsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.#bindPanelsFromSlot(s));
    });
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (
      changed.has('iconPlacement') ||
      changed.has('headingLevel') ||
      changed.has('appearance')
    ) {
      this.#syncPresentation();
    }
  }

  /** Expand every direct enabled item. No-op outside `multiple` mode. */
  expandAll(): void {
    if (this.mode !== 'multiple') return;
    this.#bindLivePanels();
    for (const panel of this.panels) {
      // An lr-expand listener may leave multiple mode part-way through, or remove a later item.
      if (this.mode !== 'multiple') return;
      if (!this.#isLiveMember(panel) || typeof panel.expand !== 'function') continue;
      if (panel.disabled || panel.expanded) continue;
      void panel.expand();
    }
  }

  /** Collapse every direct expanded item. */
  collapseAll(): void {
    this.#bindLivePanels(true);
    for (const panel of this.panels) {
      if (!panel.expanded || !this.#isLiveMember(panel)) continue;
      this.#requestCollapse(panel);
    }
  }

  /** Whether `item` is still bound here and still composed into this group. A listener can move
   *  or remove an item synchronously, before the slot reports the change. */
  #isLiveMember(item: LyraAccordionItem): boolean {
    return this.panels.has(item) && composedContains(this, item);
  }

  /** Binds items that were added or removed since the slot last reported, or before it exists. */
  #bindLivePanels(collapsing = false): void {
    if (this.hasUpdated && !this.isConnected) return;
    const assigned = this.itemsSlot?.assignedElements({ flatten: true }) ?? futureSlotElements(this);
    if (!this.#hasBound(assigned)) {
      this.#bindPanels(assigned, collapsing);
      this.#askedToCollapse = collapsing;
    }
  }

  #hasBound(assigned: readonly Element[]): boolean {
    const items = new Set<Element>(assigned.filter((element) => element.localName === tag('accordion-item')));
    return items.size === this.panels.size && [...this.panels].every((panel) => items.has(panel));
  }

  /** `collapsing` skips the single-open pass: `collapseAll()` asks every open item itself. */
  #bindPanels(assigned: Element[], collapsing = false): void {
    const itemTag = tag('accordion-item');
    const next = assigned.filter(
      (element): element is LyraAccordionItem => element.localName === itemTag
    );
    const previousOrder = [...this.panels];
    this.panels.clear();
    for (const panel of next) this.panels.add(panel);
    // Moving the focused heading drops focus even when it comes back to the same group.
    // Keep that heading if it survives, otherwise prefer its nearest enabled neighbour.
    const lastFocused = this.#lastFocusedItem;
    const stranded =
      lastFocused !== undefined &&
      (lastFocused === this.#detachedHeading || !this.panels.has(lastFocused)) &&
      !this.#focusLeftGroup &&
      this.#focusLost();
    this.#detachedHeading = undefined;
    for (const panel of previousOrder) {
      // A new group may have already assigned this heading its tab index.
      if (this.panels.has(panel) || accordionItemOwnerContext(panel)?.owner !== this) continue;
      releaseAccordionItemOwner(panel, this);
      // A released item is no longer part of this group's roving model.
      panel.isTabbable = true;
    }
    if (this.#rovingItem && !this.panels.has(this.#rovingItem)) this.#rovingItem = undefined;
    if (this.#lastFocusedItem && !this.panels.has(this.#lastFocusedItem)) this.#lastFocusedItem = undefined;
    this.#syncPresentation();
    if (!collapsing || !this.#panelsInitialized) this.#reconcileExpandedPanels(!this.#panelsInitialized);
    this.#panelsInitialized = true;
    const successor = stranded
      ? this.panels.has(lastFocused) && this.#isNavigableItem(lastFocused)
        ? lastFocused
        : this.#survivingNeighbour(previousOrder, lastFocused)
      : undefined;
    const active = this.#syncRovingTabIndex(successor);
    this.#armAvailabilityObserver();
    if (stranded && active && this.#focusLost()) active.focus();
  }

  #focusLost(): boolean {
    const focused = activeFocusFromHost(this);
    return focused === null || focused === this.ownerDocument.body || focused === this.ownerDocument.documentElement;
  }

  /** The nearest still-bound navigable item after `removed` in `order`, else before it. */
  #survivingNeighbour(order: LyraAccordionItem[], removed: LyraAccordionItem): LyraAccordionItem | undefined {
    const index = order.indexOf(removed);
    const states: RovingItemStates = new Map();
    const available = (item: LyraAccordionItem): boolean =>
      this.panels.has(item) && this.#isNavigableItem(item, states);
    return order.slice(index + 1).find(available) ?? order.slice(0, Math.max(0, index)).reverse().find(available);
  }

  #syncPresentation(): void {
    for (const panel of this.panels) {
      bindAccordionItemOwner(panel, {
        owner: this,
        iconPlacement: this.iconPlacement,
        headingLevel: this.headingLevel,
        appearance: this.appearance,
        requestTransition: this.#handleOwnedItemTransition,
        transitionSettled: this.#handleOwnedItemTransitionSettled,
        stateChanged: this.#handleOwnedItemStateChange,
        itemDisconnected: this.#itemDisconnected,
        itemWillBlur: this.#itemWillBlur,
      });
    }
  }

  /** Whether more than one item is open, with `source` counted as open. A listener of a close can
   *  open an item that the pass closing the others has already visited. */
  #hasSecondExpandedPanel(source?: LyraAccordionItem): boolean {
    let found = false;
    for (const panel of this.panels) {
      if (panel !== source && (!panel.expanded || !this.#isLiveMember(panel))) continue;
      if (found) return true;
      found = true;
    }
    return false;
  }

  #reconcileExpandedPanels(silent = false, mode = this.mode, write?: number): boolean {
    if (mode === 'multiple') return true;
    let foundExpanded = false;
    for (const panel of this.panels) {
      if (!panel.expanded) continue;
      if (!foundExpanded) {
        foundExpanded = true;
        continue;
      }
      const reconciled = silent
        ? this.#performPanelState(panel, false)
        : this.#requestCollapse(panel);
      // A newer mode write ends this pass before it can close another item.
      if (!reconciled || (write === undefined ? this.mode === 'multiple' : write !== this.#modeWrites)) return false;
    }
    return true;
  }

  /** `states` shares the style reads of one pass between the items. Ancestors of this group count
   *  too. A removed item stays listed until `slotchange` but takes no focus. */
  #isNavigableItem(item: LyraAccordionItem, states: RovingItemStates = new Map()): boolean {
    // Attributes as well as properties, so an item that has not upgraded yet is read from markup.
    const enabled = (panel: LyraAccordionItem): boolean => !panel.disabled && !panel.hasAttribute('disabled') &&
      !isAriaTrue(panel.getAttribute('aria-disabled')) && composedContains(this, panel);
    return enabled(item) &&
      isRovingItemExposed(item, this, states, { ariaDisabled: false, items: () => [...this.panels].filter(enabled) }) &&
      isRovingItemExposed(this, null, states, { ariaDisabled: false });
  }

  #navigableItems(): LyraAccordionItem[] {
    const states: RovingItemStates = new Map();
    return [...this.panels].filter((panel) => this.#isNavigableItem(panel, states));
  }

  #syncRovingTabIndex(
    preferred?: LyraAccordionItem,
    items = this.#navigableItems()
  ): LyraAccordionItem | undefined {
    const active =
      preferred && items.includes(preferred)
        ? preferred
        : this.#rovingItem && items.includes(this.#rovingItem)
        ? this.#rovingItem
        : items.find((item) => item.isTabbable) ?? items[0];
    if (active) this.#rovingItem = active;
    for (const panel of this.panels) panel.isTabbable = panel === active;
    return active;
  }

  #reconcileRovingFocus(displaced = this.#lastFocusedItem): void {
    const unavailable =
      displaced !== undefined &&
      this.panels.has(displaced) &&
      !this.#isNavigableItem(displaced);
    const focused = activeFocusFromHost(this);
    const wasFocused =
      displaced === this.#lastFocusedItem &&
      !this.#focusLeftGroup &&
      (focused === null ||
        focused === this.ownerDocument.body ||
        focused === displaced ||
        (focused !== null && displaced?.shadowRoot?.contains(focused)));
    const active = this.#syncRovingTabIndex(
      unavailable ? this.#survivingNeighbour([...this.panels], displaced!) : undefined
    );
    if (!unavailable || !active || !wasFocused) return;
    active.focus();
  }

  /** Observes exactly what decides availability: the host, each item (which may be forwarded
   *  from another host's light DOM) and their composed ancestors -- never content inside an item. */
  #armAvailabilityObserver(): void {
    if (!this.isConnected) return;
    const observer = this.#availabilityObserver;
    observer.clear();
    const own = new Set<Element>([this, ...this.panels]);
    const ancestors = new Set<Element>();
    for (const start of own) {
      for (
        let ancestor = composedParentElement(start);
        ancestor && !ancestors.has(ancestor);
        ancestor = composedParentElement(ancestor)
      ) {
        if (!own.has(ancestor)) ancestors.add(ancestor);
      }
    }
    for (const target of own) {
      observer.observe(target, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: HOST_AVAILABILITY_ATTRIBUTES,
      });
    }
    for (const ancestor of ancestors) {
      observer.observe(ancestor, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ANCESTOR_AVAILABILITY_ATTRIBUTES,
      });
    }
  }

  #resetAvailabilityObserver(): void {
    this.#availabilityObserver.clear();
  }

  #onAvailabilityMutation(records: MutationRecord[]): void {
    // An inline-style write that touches no visibility declaration (scroll lock, positioner) cannot change availability.
    const touchesVisibility = (value: string | null): boolean => !!value && VISIBILITY_STYLE.test(value);
    if (
      records.every(
        (record) =>
          record.attributeName === 'style' &&
          isElementNode(record.target) &&
          !touchesVisibility(record.oldValue) &&
          !touchesVisibility(record.target.getAttribute('style')),
      )
    ) return;
    this.#reconcileRovingFocus();
  }

  #performPanelState(
    panel: LyraAccordionItem,
    expanded: boolean,
    announce = false,
    preflight?: () => boolean
  ): boolean {
    void applyAccordionItemOwnerState(panel, expanded, announce, preflight);
    return panel.expanded === expanded;
  }

  /**
   * Emits both the direction-named `lr-expand`/`lr-collapse` veto event and the unified
   * `lr-toggle-request` proposal for one item's transition, and reports whether it may proceed.
   * Both always fire regardless of the other's outcome -- a `preventDefault()` on either name
   * vetoes the transition, so neither name's listeners can miss one just because the other name
   * already vetoed it.
   */
  #emitToggleVeto(item: LyraAccordionItem, collapsed: boolean): boolean {
    const directional = this.emit(
      collapsed ? 'lr-collapse' : 'lr-expand',
      { item },
      { cancelable: true }
    );
    const unified = this.emit(
      'lr-toggle-request',
      { item, collapsed, expanded: !collapsed },
      { cancelable: true }
    );
    return !directional.defaultPrevented && !unified.defaultPrevented;
  }

  #requestCollapse(panel: LyraAccordionItem): boolean {
    if (!panel.expanded) return true;
    return this.#performPanelState(panel, false, true, () =>
      this.#emitToggleVeto(panel, true) && this.#isLiveMember(panel)
    );
  }

  #collapseSiblings(source: LyraAccordionItem): boolean {
    for (const panel of this.panels) {
      if (panel === source || !panel.expanded || !this.#isLiveMember(panel)) continue;
      const collapsed = this.#requestCollapse(panel);
      if (this.mode === 'multiple') return true;
      if (!collapsed) return false;
    }
    return !this.#hasSecondExpandedPanel(source);
  }

  #handleSlotChange = (event: Event): void => {
    this.#bindPanelsFromSlot(event.currentTarget as HTMLSlotElement);
  };

  #bindPanelsFromSlot(slot: HTMLSlotElement): void {
    if (!this.isConnected) return;
    const assigned = slot.assignedElements({ flatten: true });
    const asked = this.#askedToCollapse && this.#hasBound(assigned);
    this.#askedToCollapse = false;
    this.#bindPanels(assigned, asked);
  }

  // N owned items toggling `disabled` in the same synchronous tick each notify independently, so
  // an un-deduplicated `queueMicrotask()` per notification would queue N reconciliation passes,
  // each re-scanning and re-writing every panel's `isTabbable`. Collapse same-tick notifications
  // into exactly one pass.
  #itemStateChangeReconciliationPending = false;
  /** Set when an item bound before it upgraded has upgraded since the last pass. */
  #itemUpgradeReconciliationPending = false;

  #handleOwnedItemStateChange = (item: LyraAccordionItem, upgraded = false): void => {
    if (!this.panels.has(item)) return;
    if (upgraded) this.#itemUpgradeReconciliationPending = true;
    if (this.#itemStateChangeReconciliationPending) return;
    this.#itemStateChangeReconciliationPending = true;
    queueMicrotask(() => {
      this.#itemStateChangeReconciliationPending = false;
      if (this.#itemUpgradeReconciliationPending) {
        this.#itemUpgradeReconciliationPending = false;
        // Markup state that was unreadable before the upgrade is initial state: settle the
        // single-open invariant silently, exactly as the first bind does.
        if (this.isConnected) this.#reconcileExpandedPanels(true);
      }
      this.#reconcileRovingFocus();
    });
  };

  #itemDisconnected = (item: LyraAccordionItem): void => {
    if (item === this.#lastFocusedItem) this.#detachedHeading = item;
  };

  #itemWillBlur = (item: LyraAccordionItem): void => {
    if (item === this.#lastFocusedItem) this.#focusLeftGroup = true;
  };

  private handleFocusIn = (event: FocusEvent): void => {
    const item = this.#itemFor(event);
    if (!item || (event.composedPath()[0] !== item && !this.#itemTriggerOwnsEvent(item, event))) return;
    const items = this.#navigableItems();
    if (!items.includes(item)) return;
    this.#lastFocusedItem = item;
    this.#focusLeftGroup = false;
    this.#syncRovingTabIndex(item, items);
  };

  /** Records that the user moved focus out of the group (or onto nothing) while the last focused
   *  item was still available, so a later availability change never pulls focus back. An item that
   *  has just become disabled or hidden loses focus without setting it, keeping the hand-off to its
   *  neighbour. */
  private handleFocusOut = (event: FocusEvent): void => {
    const item = this.#itemFor(event);
    if (!item || item !== this.#lastFocusedItem) return;
    if (event.composedPath()[0] !== item && !this.#itemTriggerOwnsEvent(item, event)) return;
    const next = event.relatedTarget;
    if (isElementNode(next) && composedContains(this, next)) return;
    // Availability is judged now: an item that has just become disabled or hidden loses focus
    // without counting as the user leaving.
    if (!this.#isNavigableItem(item)) return;
    if (next !== null) {
      this.#focusLeftGroup = true;
      return;
    }
    // Focus went nowhere. Removing the focused item does that too (engines that blur on removal
    // dispatch this while the item is still attached), so wait for the removal to settle: a removed
    // item hands focus to its neighbour instead of counting as the user leaving.
    queueMicrotask(() => {
      if (item === this.#lastFocusedItem && item !== this.#detachedHeading && item.isConnected && this.#focusLost()) {
        this.#focusLeftGroup = true;
      }
    });
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event) || !NAVIGATION_KEYS.has(event.key)) return;
    const current = this.#itemFor(event);
    if (!current || !this.#itemTriggerOwnsEvent(current, event)) return;
    const items = this.#navigableItems();
    const currentIndex = items.indexOf(current);
    // An unavailable current item is absent from `items` and moves nothing.
    if (currentIndex < 0) return;
    const nextIndex = resolveListMove(event, {
      count: items.length,
      current: currentIndex,
      orientation: 'both',
      direction: this.effectiveDirection,
      wrap: true,
    });
    if (nextIndex === null) return;

    event.preventDefault();
    event.stopPropagation();
    const next = items[nextIndex]!;
    this.#syncRovingTabIndex(next, items);
    next.focus();
  };

  #itemFor(event: Event): LyraAccordionItem | undefined {
    const item = event
      .composedPath()
      .find(
        (node): node is LyraAccordionItem =>
          (node as Partial<Node> | null)?.nodeType === 1 &&
          (node as Element).localName === tag('accordion-item')
      );
    return item && this.panels.has(item) ? item : undefined;
  }

  #itemTriggerOwnsEvent(item: LyraAccordionItem, event: Event): boolean {
    return event.composedPath().some((node) => {
      if ((node as Partial<Node> | null)?.nodeType !== 1) return false;
      const element = node as Element;
      return (
        element.localName === 'button' &&
        element.getRootNode() === item.shadowRoot &&
        element.getAttribute('part')?.split(/\s+/u).includes('button') === true
      );
    });
  }

  #handleOwnedItemTransition = (
    item: LyraAccordionItem,
    expanded: boolean,
    source: AccordionItemTransitionSource,
    superseded?: () => boolean
  ): boolean => {
    if (!this.#isLiveMember(item) || item.disabled) return false;
    if (!expanded && source === 'user' && this.mode === 'single') return false;

    if (expanded) {
      if (!this.#emitToggleVeto(item, false) || superseded?.() || !this.#isLiveMember(item) || item.disabled) return false;
      return this.mode === 'multiple' || this.#collapseSiblings(item);
    }
    return this.#emitToggleVeto(item, true) && this.#isLiveMember(item) &&
      !(source === 'user' && this.mode === 'single');
  };

  #handleOwnedItemTransitionSettled = (
    item: LyraAccordionItem,
    expanded: boolean
  ): void => {
    if (!this.panels.has(item) || item.expanded !== expanded) return;
    this.emit(expanded ? 'lr-after-expand' : 'lr-after-collapse', { item });
  };

  override render(): TemplateResult {
    return html`<div
      part="base"
      @focusin=${this.handleFocusIn}
      @focusout=${this.handleFocusOut}
      @keydown=${this.handleKeyDown}
    ><slot @slotchange=${this.#handleSlotChange}></slot></div>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-accordion': LyraAccordion;
  }
}
