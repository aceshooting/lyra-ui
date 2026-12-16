import { checkIcon } from '../../../internal/icons.js';
import { subscribeInheritedAttributes } from '../../../internal/inherited-attribute-hub.js';
import { composedParentElement } from '../../../internal/active-element.js';
import { html, type TemplateResult, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { defaultLabelForwardingSlots, isDefaultLabelNode } from '../../../internal/default-label-forwarding.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  isAccessibilitySubtreeExcluded,
  isAccessibilityVisibilityHidden,
} from '../../../internal/a11y.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { isClosedDetailsBranchBounded } from '../../../internal/dom-guards.js';
import {
  markOptionSelectedDirty,
  notifyOptionSelectedWrite,
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
} from '../../../internal/option-selection.js';
import { styles } from './option.styles.js';
import { declaredDefaultConverter } from '../../../internal/converters.js';

/** Removing one of these string attributes restores `''`, never Lit's `null` fallback. */
const EMPTY_STRING_DEFAULT = declaredDefaultConverter('');

export interface LyraOptionEventMap {
  'lr-option-change': CustomEvent<null>;
}

/** Non-reflected properties only the owning picker reads; this option's own render ignores them. */
const PICKER_METADATA_PROPERTIES: ReadonlySet<PropertyKey> = new Set([
  'label', 'group', 'title', 'searchText', 'sub', 'dotColor', 'data',
]);
/** Source-label visibility walks are not budgeted. */
const unboundedNodeWork = (): boolean => true;

/**
 * `<lr-option>` — a selectable option for `<lr-combobox>` and `<lr-select>`.
 * Mirrors `<wa-option>` and `<sl-option>`. It acts as the data source for Lyra's
 * built-in pickers, which render their interactive rows in their own shadow roots.
 *
 * The effective `label` is an explicit non-empty `label` property/attribute when supplied,
 * otherwise `defaultLabel`, the normalized accessible text of the flattened default slot. Hidden
 * subtrees are excluded, visible nested `aria-label` values replace their descendants, and named
 * adornment slots never leak into either `defaultLabel` or Shoelace's `getTextLabel()` method.
 * Named adornment text, attributes, insertion/removal, and slot reassignment refresh the owning
 * combobox presentation, including decorative content that does not change the accessible label.
 *
 * Selection follows the native live/default split. The `selected` attribute initializes
 * `defaultSelected`, which parent controls use as their `form.reset()` baseline; property writes
 * to `defaultSelected` intentionally do not reflect. `selected` is independent property-only live
 * state, so a user pick never rewrites the declarative default. A later default change updates a
 * pristine live option, but never clobbers a live selection that has already become dirty.
 * Assigning a mounted option's `selected` property immediately updates its owning picker and
 * submitted value silently, including deselection and equal-value writes.
 * In a constrained option row the default label ellipsizes, while each `start`/`end` adornment is
 * capped at 40% of the row so unbroken consumer content cannot widen the owning listbox.
 *
 * `data` carries an opaque application payload (e.g. the backend record this option represents),
 * mirroring an async combobox source row's own `data` field. It is never read or rendered by this
 * component; it is retained by reference (never deep-cloned) through the owning `lr-combobox`'s
 * `selectedRows` and the owning `lr-select`'s `selectedData`, and in both controls' `lr-input`/
 * `lr-change`/`input`/`change` event details.
 *
 * @customElement lr-option
 * @slot - The option's visible label.
 * @slot start - WA-compatible leading adornment.
 * @slot end - WA-compatible trailing adornment.
 * @slot prefix - Shoelace-compatible alias for `start`.
 * @slot suffix - Shoelace-compatible alias for `end`.
 * @event lr-option-change - The option's label or selectable data changed. The parent combobox
 *   or select consumes this bubbling event to refresh its normalized option rows.
 * @csspart base - The option's outer visual wrapper.
 * @csspart checked-icon - The decorative checkmark shown while selected.
 * @csspart label - The default-slot label wrapper.
 * @csspart start - The WA-compatible leading-adornment wrapper; the same node as `prefix`.
 * @csspart end - The WA-compatible trailing-adornment wrapper; the same node as `suffix`.
 * @csspart prefix - The Shoelace-compatible leading-adornment wrapper; the same node as `start`.
 * @csspart suffix - The Shoelace-compatible trailing-adornment wrapper; the same node as `end`.
 * @cssstate current - The option is the roving-focus target (the keyboard-highlighted option).
 * @cssstate selected - The option's live `selected` property is true.
 * @cssstate disabled - The option is disabled.
 * @cssstate hover - The pointer is over the option, including pointer-drag sessions.
 * @cssprop [--current-text-color=var(--lr-color-text)] - Text color while the option is `current`.
 * @cssprop [--lr-option-hover-bg=var(--lr-color-brand-quiet)] - Hover background.
 * @cssprop [--lr-option-active-bg=color-mix(in oklab, var(--lr-option-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background.
 * @cssprop [--lr-option-current-bg=var(--lr-color-brand-quiet)] - Keyboard-current background.
 * @cssprop [--lr-option-current-color=var(--current-text-color, var(--lr-color-text))] -
 * Keyboard-current text color; the upstream `--current-text-color` remains its fallback.
 * @cssprop [--lr-option-selected-font-weight=var(--lr-font-weight-semibold)] - Selected label weight.
 * @cssprop [--lr-option-checked-icon-color=var(--lr-color-brand)] - Selected checkmark color.
 * @method getTextLabel - Returns the normalized accessibility-visible text of the default slot.
 * @status stable
 * @since 4.0.0
 */
export class LyraOption extends LyraElement<LyraOptionEventMap> {
  static override styles = [LyraElement.styles, styles];

  private readonly slotPresence = new SlotPresenceController(this);
  private readonly optionInternals = attachInternalsSafely(this);
  private hasHover = false;
  private hasCurrent = false;
  private _label = '';
  private selectedValue = false;
  private defaultSelectedValue = false;
  private selectedDirty = false;

  /** The selection key submitted with the form. Removing the attribute restores `''`. */
  @property({ reflect: true, converter: EMPTY_STRING_DEFAULT }) value = '';

  /** Disable selecting this option. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Whether this option is currently selected. Parent controls write this live, property-only
   * state without changing `defaultSelected` or the declarative reset attribute. Consumer writes
   * update this option immediately; select/combobox parent selection and form state settle in
   * the next microtask. Multiple writes share one reconciliation and emit no parent value events.
   * @default false */
  @property({ type: Boolean, attribute: false })
  get selected(): boolean {
    return this.selectedValue;
  }
  set selected(next: boolean) {
    this.setLiveSelected(next, true);
    notifyOptionSelectedWrite(this, () => this.emit('lr-option-change'));
  }

  /** Declarative/reset selection default supplied by the `selected` attribute. Property writes
   * intentionally do not reflect. A write updates the live state only until `selected` has been
   * written independently, and notifies the parent to update its `form.reset()` baseline.
   * @default false */
  @property({ type: Boolean, attribute: 'selected' })
  get defaultSelected(): boolean {
    return this.defaultSelectedValue;
  }
  set defaultSelected(next: boolean) {
    const normalized = Boolean(next);
    const old = this.defaultSelectedValue;
    if (old === normalized) return;
    this.defaultSelectedValue = normalized;
    if (!this.selectedDirty) this.setLiveSelected(normalized, false);
    this.requestUpdate('defaultSelected', old);
  }

  private setLiveSelected(next: boolean, dirty: boolean): void {
    if (dirty) {
      this.selectedDirty = true;
      markOptionSelectedDirty(this, true);
    }
    const normalized = Boolean(next);
    const old = this.selectedValue;
    if (old === normalized) return;
    this.selectedValue = normalized;
    this.requestUpdate('selected', old);
  }

  /** Lets an owning picker synchronize live selectedness without turning that synchronization
   * into a consumer `selected` IDL write. @internal */
  [SET_OPTION_SELECTED_FROM_OWNER](next: boolean): void {
    // Once an owner has synchronized a pristine option, later consumer writes are mounted live
    // edits rather than pre-initialization defaults used by the owner's reset fallback.
    if (!this.selectedDirty) markOptionSelectedDirty(this, false);
    this.setLiveSelected(next, false);
  }

  /** Clears selectedness dirtiness at form reset and restores the owner's reset selection.
   * @internal */
  [RESET_OPTION_SELECTED_FROM_OWNER](next: boolean): void {
    this.selectedDirty = false;
    markOptionSelectedDirty(this, false);
    this.setLiveSelected(next, false);
  }

  /** Tooltip text forwarded to the row the owning `lr-select`/`lr-combobox` renders for this
   * option (and to a multiple-mode tag). It never changes the accessible name. */
  @property({ converter: EMPTY_STRING_DEFAULT }) override title = '';

  /** Optional group heading this option belongs under (attribute `group`, not reflected). The
   * owning `lr-select`/`lr-combobox` starts a new heading row (part `group-label`) with a
   * `role="group"` wrapper whenever an option's `group` differs from the previous option's, so
   * consecutive options sharing a value form one group. An empty value renders no heading. */
  @property({ converter: EMPTY_STRING_DEFAULT }) group = '';

  /** Extra text the filter should match beyond the label. */
  @property({ attribute: 'search-text', converter: EMPTY_STRING_DEFAULT }) searchText = '';

  /** Optional secondary line rendered under the label (e.g. a status/date summary). */
  @property({ converter: EMPTY_STRING_DEFAULT }) sub = '';

  /** Optional color for a small leading status dot (any valid CSS color). */
  @property({ attribute: 'dot-color', converter: EMPTY_STRING_DEFAULT }) dotColor = '';

  /** Opaque application payload, e.g. the backend record this option represents. Never read or
   *  rendered by `<lr-option>` itself. The light-DOM counterpart to an async `source` row's own
   *  `data` field: retained by reference (never deep-cloned) through the owning `lr-combobox`'s
   *  `selectedRows` and the owning `lr-select`'s `selectedData`. */
  @property({ attribute: false }) data?: unknown;

  /**
   * The option's effective plain-text label. An explicit non-empty property/attribute wins;
   * otherwise this resolves to {@link defaultLabel}. Property writes intentionally do not reflect.
   * @default ''
   */
  @property()
  get label(): string {
    return this._label.trim() || this.defaultLabel;
  }
  set label(next: string) {
    const normalized = String(next ?? '');
    const old = this._label;
    if (old === normalized) return;
    this._label = normalized;
    this.requestUpdate('label', old);
  }

  /** Accessible text generated from flattened default-slot content, excluding named adornments. */
  get defaultLabel(): string {
    if (!('childNodes' in this)) return '';
    const pending = this.labelTextObserver.takeRecords();
    if (pending.length) {
      this.cachedDefaultLabel = undefined;
      const ownerDocument = this.ownerDocument;
      queueMicrotask(() => {
        if (this.isConnected && this.ownerDocument === ownerDocument) this.handleLabelRecords(pending);
      });
    }
    if (this.isConnected) {
      const resolved = (this.cachedDefaultLabel ??= this.computeDefaultLabel());
      if (this.observedDefaultLabel === undefined) this.observedDefaultLabel = resolved;
      return resolved;
    }
    return this.computeDefaultLabel();
  }

  private computeDefaultLabel(): string {
    const roots = Array.from(this.childNodes ?? []).filter((node) => isDefaultLabelNode(node));
    // Pickers deliberately project option hosts through a hidden data-source slot. Direct roots
    // remain readable there; composed exposure begins only when a forwarding slot crosses into
    // consumer-owned content.
    return composedAccessibilityText(roots, {
      requireRendered: false,
      shouldPruneNode: (node) => !this.contains(node) && !this.isSourceLabelVisible(node),
      skipRootAncestorValidation: true,
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private readonly labelTextObserver = new AccessibleTextController(
    this, [], (records) => this.handleLabelRecords([...records]), ['slot', 'title', 'aria-disabled', 'aria-hidden'], true, false,
    () => defaultLabelForwardingSlots(this).length > 0,
  );
  private observedDefaultLabel?: string;
  private cachedDefaultLabel?: string;

  private readonly handlePointerEnter = (): void => {
    this.hasHover = true;
    this.syncOptionState();
  };

  private readonly handlePointerLeave = (): void => {
    this.hasHover = false;
    this.syncOptionState();
  };

  private readonly handleFocusIn = (): void => {
    this.hasCurrent = true;
    this.syncOptionState();
  };

  private readonly handleFocusOut = (): void => {
    this.hasCurrent = false;
    this.syncOptionState();
  };

  private readonly handleLabelMutation = (presentationChanged = false): void => {
    if (this._label.trim() !== '' && this.observedDefaultLabel === undefined) {
      if (!presentationChanged) return;
      this.requestUpdate();
      this.emit('lr-option-change');
      return;
    }
    const next = this.defaultLabel;
    if (next === this.observedDefaultLabel && !presentationChanged) return;
    this.observedDefaultLabel = next;
    this.requestUpdate();
    this.emit('lr-option-change');
  };

  /** The consumer-owned ancestry where forwarded content was authored. Unlike the composed parent
   * walk used to bind observers, this deliberately ignores `assignedSlot`: a picker projects its
   * option through an internal `<slot hidden>` as a data source, and that implementation detail
   * must not erase the option's label. */
  private sourceParentForLabelNode(node: Node): Element | null {
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode() as Document | ShadowRoot;
    return 'host' in root && root.host.nodeType === 1 ? root.host : null;
  }

  /** Whether a forwarded root is exposed in its authored/source tree. Computed visibility on the
   * root already includes inherited `visibility` (and any descendant restoration); hard-hidden
   * ancestors and closed-details branches are then walked without following picker-owned slots. */
  private isSourceLabelVisible(node: Node): boolean {
    const target = node.nodeType === 1 ? (node as Element) : this.sourceParentForLabelNode(node);
    if (!target?.isConnected) return false;
    if (
      isAccessibilitySubtreeExcluded(target) ||
      isAccessibilityVisibilityHidden(target)
    ) {
      return false;
    }

    let branch: Element | null = target;
    let ancestor = this.sourceParentForLabelNode(target);
    while (ancestor) {
      if (
        isAccessibilitySubtreeExcluded(ancestor) ||
        isClosedDetailsBranchBounded(ancestor, branch, unboundedNodeWork)
      ) {
        return false;
      }
      branch = ancestor;
      ancestor = this.sourceParentForLabelNode(ancestor);
    }
    return true;
  }

  private handleLabelSlotChange = (event: Event): void => {
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    if (
      target.getRootNode() !== this.renderRoot &&
      !defaultLabelForwardingSlots(this).includes(target as HTMLSlotElement)
    ) return;
    this.cachedDefaultLabel = undefined;
    this.labelTextObserver.bind();
    this.handleLabelMutation();
  };

  private availabilityReleases: Array<() => void> = [];
  private observeAncestorAvailability(): void {
    for (const release of this.availabilityReleases.splice(0)) release();
    const roots = new Map<Node, Set<Element>>();
    for (let ancestor = composedParentElement(this); ancestor; ancestor = composedParentElement(ancestor)) {
      const root = ancestor.getRootNode();
      let elements = roots.get(root); if (!elements) roots.set(root, elements = new Set());
      elements.add(ancestor);
    }
    for (const [root, ancestors] of roots) {
      const release = subscribeInheritedAttributes(root, this.ownerDocument.defaultView?.MutationObserver, {
        attributes: ['inert', 'hidden', 'aria-hidden'],
        changed: records => {
          const changed = records.some(record => ancestors.has(record.target as Element) &&
            // The label observer follows `inert` on these ancestors once the option forwards a slot.
            (record.attributeName === 'hidden' ? record.target.contains(this)
              : record.attributeName === 'aria-hidden' || !defaultLabelForwardingSlots(this).length));
          if (changed) this.emit('lr-option-change');
        },
      });
      if (release) this.availabilityReleases.push(release);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('pointerenter', this.handlePointerEnter);
    this.addEventListener('pointerleave', this.handlePointerLeave);
    this.addEventListener('focusin', this.handleFocusIn);
    this.addEventListener('focusout', this.handleFocusOut);
    this.syncOptionState();
    this.addEventListener('slotchange', this.handleLabelSlotChange);
    this.cachedDefaultLabel = undefined;
    this.observedDefaultLabel = this._label.trim() ? undefined : this.defaultLabel;
    this.observeAncestorAvailability();
  }

  override disconnectedCallback(): void {
    for (const release of this.availabilityReleases.splice(0)) release();
    this.removeEventListener('pointerenter', this.handlePointerEnter);
    this.removeEventListener('pointerleave', this.handlePointerLeave);
    this.removeEventListener('focusin', this.handleFocusIn);
    this.removeEventListener('focusout', this.handleFocusOut);
    this.removeEventListener('slotchange', this.handleLabelSlotChange);
    this.cachedDefaultLabel = undefined;
    this.observedDefaultLabel = undefined;
    this.hasHover = false;
    this.hasCurrent = false;
    this.syncOptionState();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cachedDefaultLabel = undefined;
    this.observedDefaultLabel = undefined;
    this.labelTextObserver.adopted();
    if (this.isConnected) this.observeAncestorAvailability();
  }

  private handleLabelRecords(records: MutationRecord[]): void {
    this.cachedDefaultLabel = undefined;
    const presentationChanged = records.some((record) => {
      // `aria-hidden` takes an option out of its picker exactly like `hidden` (isCatalogOptionAvailable()).
      if (record.type === 'attributes' && (record.attributeName === 'inert' ||
          (record.target === this && (record.attributeName === 'hidden' || record.attributeName === 'aria-disabled' ||
            record.attributeName === 'aria-hidden')))) return true;
      // A removed slot name no longer identifies its former adornment. Notify directly
      // for source assignment changes even when decorative text leaves the label unchanged.
      if (record.type === 'attributes' && record.attributeName === 'slot' && this.contains(record.target)) return true;
      let node: Node | null = record.target;
      while (node && node !== this && node.parentNode !== this) node = node.parentNode;
      if (node && node !== this && !isDefaultLabelNode(node)) return true;
      return record.type === 'childList' && record.target === this &&
        [...record.addedNodes, ...record.removedNodes].some((child) => !isDefaultLabelNode(child));
    });
    this.handleLabelMutation(presentationChanged);
  }

  /** @internal */
  protected override shouldUpdate(changed: PropertyValues): boolean {
    // Picker metadata (an explicit label, grouping, filter text, secondary line, dot colour,
    // payload). Once mounted, this option's own markup, ARIA state, and observed fallback content
    // do not change for it, but its owner still needs a notification.
    if (this.hasUpdated && changed.size > 0 &&
        [...changed.keys()].every((key) => PICKER_METADATA_PROPERTIES.has(key)) &&
        !this.labelTextObserver.hasDrainedRecords()) {
      // Lit clears the pending change set after shouldUpdate(). Defer the event until then so
      // a direct listener can safely request another update on this option.
      queueMicrotask(() => {
        if (this.isConnected) this.emit('lr-option-change');
      });
      return false;
    }
    return super.shouldUpdate(changed);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated && !changed.has('label') && !changed.has('slot')) {
      this.labelTextObserver.preserveBindingForNextUpdate();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('disabled') && this.disabled) this.hasCurrent = false;
    this.syncOptionState();
    // `selected` is deliberately excluded -- the parent combobox/select
    // already sets `selected` itself as *part of* rendering the current
    // selection, so echoing that back as a `lr-option-change` notification
    // would trigger a redundant re-render on every selection change, rather
    // than signal a genuine "this option's own data changed externally".
    if (
      changed.has('value') ||
      changed.has('disabled') ||
      changed.has('group') ||
      changed.has('title') ||
      changed.has('searchText') ||
      changed.has('sub') ||
      changed.has('dotColor') ||
      changed.has('label') ||
      changed.has('defaultSelected') ||
      changed.has('data')
    ) {
      this.emit('lr-option-change');
    }
  }

  private syncOptionState(): void {
    // ElementInternals supplies default semantics without taking ownership of consumer-authored
    // role/ARIA content attributes, which remain able to override these values.
    this.optionInternals.role = 'option';
    this.optionInternals.ariaSelected = this.selected ? 'true' : 'false';
    this.optionInternals.ariaDisabled = this.disabled ? 'true' : 'false';
    setCustomState(this.optionInternals, 'current', this.hasCurrent && !this.disabled);
    setCustomState(this.optionInternals, 'selected', this.selected);
    setCustomState(this.optionInternals, 'disabled', this.disabled);
    setCustomState(this.optionInternals, 'hover', this.hasHover && !this.disabled);
  }

  /** Returns an accessibility-visible label generated from flattened default-slot content. */
  getTextLabel(): string {
    return this.defaultLabel;
  }

  override render(): TemplateResult {
    const hasStart = this.slotPresence.has('start') || this.slotPresence.has('prefix');
    const hasEnd = this.slotPresence.has('end') || this.slotPresence.has('suffix');
    return html`
      <div part="base">
        <span part="checked-icon" aria-hidden="true" inert ?hidden=${!this.selected}>
          ${checkIcon()}
        </span>
        <span part="start prefix" aria-hidden="true" inert ?hidden=${!hasStart}>
          <slot name="start"></slot><slot name="prefix"></slot>
        </span>
        <span part="label"><slot @slotchange=${this.handleLabelSlotChange}></slot></span>
        <span part="end suffix" aria-hidden="true" inert ?hidden=${!hasEnd}>
          <slot name="end"></slot><slot name="suffix"></slot>
        </span>
      </div>
    `;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-option': LyraOption;
  }
}
