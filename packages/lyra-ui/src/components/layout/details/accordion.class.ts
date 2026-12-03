import { isElementNode } from '../../../internal/dom-guards.js';
import { isRovingTargetAvailable, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import {
  composedParentElement,
  deepActiveElementIn,
} from '../../../internal/active-element.js';
import { isAccessibilitySubtreeExcluded } from '../../../internal/accessibility-visibility.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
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
  applyAccordionItemOwnerState,
  bindAccordionItemOwner,
  releaseAccordionItemOwner,
} from './accordion-owner.js';
import type { AccordionItemTransitionSource } from './accordion-types.js';
import { styles } from './accordion.styles.js';

const VISIBILITY_STYLE = /display|visibility|content-visibility/i;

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

function normalizeMode(value: unknown): LyraAccordionMode {
  return value === 'single' || value === 'single-collapsible'
    ? value
    : 'multiple';
}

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
  readonly #availabilityObserver = new OwnedMutationObserver(this, (records) =>
    this.#onAvailabilityMutation(records)
  );
  #panelsInitialized = false;
  // happy-dom never fires the default slot's INITIAL `slotchange` (only a later mutation), so the
  // slot's current assignment is also collected once from `firstUpdated()` -- see
  // `collectInitialSlotAssignment`'s doc.
  @query('slot:not([name])') private itemsSlot?: HTMLSlotElement;

  /**
   * Controls whether one or multiple items can be expanded.
   * @default 'multiple'
   */
  @property({ reflect: true })
  get mode(): LyraAccordionMode {
    return this.#_mode;
  }
  set mode(next: LyraAccordionMode) {
    const normalized = normalizeMode(next);
    const old = this.#_mode;
    if (normalized === old) return;
    if (
      this.#panelsInitialized &&
      normalized !== 'multiple' &&
      !this.#reconcileExpandedPanels(false, normalized)
    ) {
      // Reflect the still-authoritative old value after an attribute write whose required policy
      // close was vetoed. A direct property write observes the same rejection synchronously.
      this.requestUpdate('mode', normalized);
      return;
    }
    this.#_mode = normalized;
    this.requestUpdate('mode', old);
  }

  /** Icon position applied to direct accordion items. */
  @property({ attribute: 'icon-placement', reflect: true })
  iconPlacement: LyraAccordionIconPlacement = 'end';

  /** Heading level applied to direct items. Values other than 1–6 and `none` use h3. */
  @property({ attribute: 'heading-level', reflect: true })
  headingLevel: LyraAccordionHeadingLevel = '3';

  /** Visual treatment applied to the group and its direct items. */
  @property({ reflect: true })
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
    super.disconnectedCallback();
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    // happy-dom (through at least 20.14.5) never fires the default slot's INITIAL `slotchange` --
    // see `collectInitialSlotAssignment`'s own doc -- so an accordion whose `<lr-accordion-item>`
    // children already exist at connect (the ordinary "render once data is ready" Lit pattern)
    // would otherwise never populate `panels` at all: `#bindPanels()` runs exclusively from
    // `#handleSlotChange` at first connect, and `connectedCallback()`'s own reconnect refresh only
    // re-runs it once `hasUpdated` is already true. Collect once here too, from the slot's current
    // assignment. `#bindPanels()` is already written to be called repeatedly -- the same reconnect
    // path above calls it directly -- diffing the previous panel set by identity for ownership
    // release, and its `#reconcileExpandedPanels()` single-panel-mode enforcement is a converge-to-
    // invariant pass that finds nothing left to do on a second call over an unchanged panel set. So
    // a real browser also firing the initial event contributes no duplicate side effect. Deferred a
    // microtask for the same reason `select.class.ts`'s own `firstUpdated()` defers: `#bindPanels()`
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
    for (const panel of this.panels) {
      if (panel.disabled || panel.expanded) continue;
      void panel.expand();
    }
  }

  /** Collapse every direct expanded item. */
  collapseAll(): void {
    for (const panel of this.panels) {
      if (!panel.expanded) continue;
      this.#requestCollapse(panel);
    }
  }

  #bindPanels(assigned: Element[]): void {
    const itemTag = tag('accordion-item');
    const next = assigned.filter(
      (element): element is LyraAccordionItem => element.localName === itemTag
    );
    const previous = new Set(this.panels);
    this.panels.clear();
    for (const panel of next) this.panels.add(panel);
    for (const panel of previous) {
      if (!this.panels.has(panel)) releaseAccordionItemOwner(panel, this);
    }
    this.#syncPresentation();
    this.#reconcileExpandedPanels(!this.#panelsInitialized);
    this.#panelsInitialized = true;
    this.#syncRovingTabIndex();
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
      });
    }
  }

  #reconcileExpandedPanels(silent = false, mode = this.mode): boolean {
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
      if (!reconciled) return false;
    }
    return true;
  }

  /** `excluded` memoises composed ancestors for one pass, so items share their common ancestors' style reads. */
  #isNavigableItem(item: LyraAccordionItem, excluded = new Map<Element, boolean>()): boolean {
    if (!isRovingTargetAvailable(item)) return false;
    for (
      let current: Element | null = item;
      current;
      current = composedParentElement(current)
    ) {
      let hidden = excluded.get(current);
      if (hidden === undefined) excluded.set(current, (hidden = isAccessibilitySubtreeExcluded(current)));
      if (hidden) return false;
    }
    return true;
  }

  #navigableItems(): LyraAccordionItem[] {
    const excluded = new Map<Element, boolean>();
    return [...this.panels].filter((panel) => this.#isNavigableItem(panel, excluded));
  }

  #syncRovingTabIndex(
    preferred?: LyraAccordionItem
  ): LyraAccordionItem | undefined {
    const items = this.#navigableItems();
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

  #nextNavigableItem(
    displaced: LyraAccordionItem
  ): LyraAccordionItem | undefined {
    const items = [...this.panels];
    const index = items.indexOf(displaced);
    if (index < 0) return this.#navigableItems()[0];
    const excluded = new Map<Element, boolean>();
    const available = (item: LyraAccordionItem): boolean => this.#isNavigableItem(item, excluded);
    return items.slice(index + 1).find(available) ?? items.slice(0, index).reverse().find(available);
  }

  #reconcileRovingFocus(displaced = this.#lastFocusedItem): void {
    const unavailable =
      displaced !== undefined &&
      this.panels.has(displaced) &&
      !this.#isNavigableItem(displaced);
    const focused = deepActiveElementIn(this.ownerDocument);
    const wasFocused =
      displaced === this.#lastFocusedItem &&
      (focused === null ||
        focused === this.ownerDocument.body ||
        focused === displaced ||
        (focused !== null && displaced?.shadowRoot?.contains(focused)));
    const active = this.#syncRovingTabIndex(
      unavailable ? this.#nextNavigableItem(displaced!) : undefined
    );
    if (!unavailable || !active || !wasFocused) return;
    active.focus();
  }

  #armAvailabilityObserver(): void {
    if (!this.isConnected) return;
    const observer = this.#availabilityObserver;
    observer.clear();
    observer.observe(this, {
      attributes: true,
      attributeOldValue: true,
      subtree: true,
      attributeFilter: [
        'disabled',
        'aria-disabled',
        'hidden',
        'aria-hidden',
        'inert',
        'class',
        'style',
      ],
    });
    for (
      let ancestor = composedParentElement(this);
      ancestor;
      ancestor = composedParentElement(ancestor)
    ) {
      observer.observe(ancestor, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['hidden', 'aria-hidden', 'inert', 'class', 'style'],
      });
    }
  }

  #resetAvailabilityObserver(): void {
    this.#availabilityObserver.clear();
  }

  #onAvailabilityMutation(records: MutationRecord[]): void {
    // An inline-style write that touches no visibility declaration (scroll lock, positioner) cannot change availability.
    const touchesVisibility = (value: string | null): boolean => !!value && VISIBILITY_STYLE.test(value);
    // Only the host, its direct items and composed ancestors decide availability; content inside an item does not.
    const insideItem = (target: Node): boolean => target !== this && target.parentNode !== this && this.contains(target);
    if (
      records.every(
        (record) =>
          insideItem(record.target) ||
          (record.attributeName === 'style' &&
            isElementNode(record.target) &&
            !touchesVisibility(record.oldValue) &&
            !touchesVisibility(record.target.getAttribute('style'))),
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
      this.#emitToggleVeto(panel, true) && this.panels.has(panel)
    );
  }

  #collapseSiblings(source: LyraAccordionItem): boolean {
    for (const panel of this.panels) {
      if (panel === source || !panel.expanded) continue;
      if (!this.#requestCollapse(panel)) return false;
    }
    return true;
  }

  #handleSlotChange = (event: Event): void => {
    this.#bindPanelsFromSlot(event.target as HTMLSlotElement);
  };

  #bindPanelsFromSlot(slot: HTMLSlotElement): void {
    if (!this.isConnected) return;
    this.#bindPanels(slot.assignedElements({ flatten: true }));
  }

  // N owned items toggling `disabled` in the same synchronous tick each notify independently, so
  // an un-deduplicated `queueMicrotask()` per notification would queue N reconciliation passes,
  // each re-scanning and re-writing every panel's `isTabbable`. Collapse same-tick notifications
  // into exactly one pass, mirroring the coalesced select/combobox option-metadata pattern -- and
  // this file's own `#armAvailabilityObserver()` MutationObserver sibling, which already delivers
  // one native batch per mutation-record set and reconciles with the same no-argument call below.
  #itemStateChangeReconciliationPending = false;

  #handleOwnedItemStateChange = (item: LyraAccordionItem): void => {
    if (!this.panels.has(item)) return;
    if (this.#itemStateChangeReconciliationPending) return;
    this.#itemStateChangeReconciliationPending = true;
    queueMicrotask(() => {
      this.#itemStateChangeReconciliationPending = false;
      this.#reconcileRovingFocus();
    });
  };

  private handleFocusIn = (event: FocusEvent): void => {
    const item = this.#itemFor(event);
    if (!item || !this.#isNavigableItem(item)) return;
    this.#lastFocusedItem = item;
    this.#syncRovingTabIndex(item);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const current = this.#itemFor(event);
    if (
      !current ||
      !this.#isNavigableItem(current) ||
      !this.#itemTriggerOwnsEvent(current, event)
    )
      return;
    const items = this.#navigableItems();
    if (items.length === 0) return;
    const currentIndex = items.indexOf(current);
    if (currentIndex < 0) return;

    const forwardKey =
      this.effectiveDirection === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey =
      this.effectiveDirection === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let nextIndex: number | undefined;
    if (event.key === 'ArrowDown' || event.key === forwardKey) {
      nextIndex = (currentIndex + 1) % items.length;
    } else if (event.key === 'ArrowUp' || event.key === backwardKey) {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = items.length - 1;
    }
    if (nextIndex === undefined) return;

    event.preventDefault();
    event.stopPropagation();
    const next = items[nextIndex]!;
    this.#syncRovingTabIndex(next);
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
    source: AccordionItemTransitionSource
  ): boolean => {
    if (!this.panels.has(item) || item.disabled) return false;
    if (!expanded && source === 'user' && this.mode === 'single') return false;

    if (expanded) {
      if (!this.#emitToggleVeto(item, false) || !this.panels.has(item) || item.disabled) return false;
      return this.mode === 'multiple' || this.#collapseSiblings(item);
    }
    return this.#emitToggleVeto(item, true) && this.panels.has(item) &&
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
      @keydown=${this.handleKeyDown}
    >
      <slot @slotchange=${this.#handleSlotChange}></slot>
    </div>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-accordion': LyraAccordion;
  }
}
