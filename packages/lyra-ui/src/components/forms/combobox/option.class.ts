import { checkIcon } from '../../../internal/icons.js';
import {
  addAncestorSubscriber,
  removeAncestorSubscriber,
  subscribeInheritedAttributes,
} from '../../../internal/inherited-attribute-hub.js';
import { composedParentElement } from '../../../internal/active-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { disconnectHostPreferenceTokens, ensureHostPreferenceTokens } from '../../../internal/host-preference-tokens.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { changesForwardedSlot, defaultLabelForwardingSlots, isDefaultLabelNode } from '../../../internal/default-label-forwarding.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  isAccessibilitySubtreeExcluded,
  isAccessibilityVisibilityHidden,
} from '../../../internal/accessibility-exposure.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { isClosedDetailsBranchBounded } from '../../../internal/dom-guards.js';
import {
  markOptionSelectedDirty,
  notifyOptionSelectedWrite,
  OPTION_DATA_OWNER,
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
} from '../../../internal/option-selection.js';
import {
  OPTION_CONTENT_CHANGED,
  OPTION_CONTENT_STALE,
  OptionContentObserver,
} from './option-content-observer.js';
import { styles } from './option.styles.js';
import { declaredDefaultConverter } from '../../../internal/converters.js';
import { getRootNodeOf, localNameOf, matchesOf, parentElementOf, parentNodeOf } from '../../../internal/safe-dom-read.js';
import { tag } from '../../../internal/prefix.js';

/** Removing one of these string attributes restores `''`, never Lit's `null` fallback. */
const EMPTY_STRING_DEFAULT = declaredDefaultConverter('');

export interface LyraOptionEventMap {
  'lr-option-change': CustomEvent<null>;
}

/** Non-reflected properties only the owning picker reads; this option's own render ignores them. */
const PICKER_METADATA_PROPERTIES: ReadonlySet<PropertyKey> = new Set([
  'label', 'group', 'title', 'searchText', 'sub', 'dotColor', 'data',
]);
/** Everything the owning picker reads from an option. */
const OWNER_READ_PROPERTIES: ReadonlySet<PropertyKey> = new Set([
  ...PICKER_METADATA_PROPERTIES, 'value', 'disabled', 'defaultSelected',
]);
/** Source-label visibility walks are not budgeted. */
const unboundedNodeWork = (): boolean => true;

/** Mirrors `DEFAULT_ACCESSIBILITY_TEXT_MAX_CHARACTERS` so the single-Text-node fast path matches
 *  `composedAccessibilityText()` on oversized text nodes too. */
const SIMPLE_TEXT_LABEL_MAX = 4_096;
const NOTIFY_OPTION_CHANGE = Symbol('lr-option-availability-change');

interface OptionAvailabilityBucket {
  readonly parent: Element;
  readonly options: Set<LyraOption>;
  readonly ancestorsByRoot: Map<Node, Set<Element>>;
}

interface OptionAvailabilityRootHub {
  readonly bucketsByAncestor: WeakMap<Element, Set<OptionAvailabilityBucket>>;
  refCount: number;
  release?: () => void;
}

const availabilityRootHubs = new WeakMap<Node, OptionAvailabilityRootHub>();
const availabilityParentBuckets = new WeakMap<Element, OptionAvailabilityBucket>();

function notifyAvailabilityBuckets(hub: OptionAvailabilityRootHub, records: MutationRecord[]): void {
  let notified: Set<LyraOption> | undefined;
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    const target = record.target as Element;
    const buckets = hub.bucketsByAncestor.get(target);
    if (!buckets) continue;
    const attribute = record.attributeName;
    for (const bucket of [...buckets]) {
      for (const option of [...bucket.options]) {
        if (notified?.has(option)) continue;
        // The label observer follows `inert` on these ancestors once the option forwards a slot.
        const relevant = attribute === 'hidden'
          ? target.contains(option)
          : attribute === 'aria-hidden' || !defaultLabelForwardingSlots(option).length;
        if (!relevant) continue;
        (notified ??= new Set()).add(option);
        option[NOTIFY_OPTION_CHANGE]();
      }
    }
  }
}

/** Shares one composed-ancestor walk and one root subscription across sibling options under the
 *  same composed parent, keeping 10k-option catalog mounts O(1) per option. */
function registerOptionAvailability(option: LyraOption): OptionAvailabilityBucket | undefined {
  const parent = composedParentElement(option);
  if (!parent) return undefined;
  let bucket = availabilityParentBuckets.get(parent);
  if (bucket) {
    bucket.options.add(option);
    return bucket;
  }
  const ancestorsByRoot = new Map<Node, Set<Element>>();
  for (let ancestor: Element | null = parent; ancestor; ancestor = composedParentElement(ancestor)) {
    const root = getRootNodeOf(ancestor);
    let elements = ancestorsByRoot.get(root);
    if (!elements) ancestorsByRoot.set(root, (elements = new Set()));
    elements.add(ancestor);
  }
  bucket = { parent, options: new Set([option]), ancestorsByRoot };
  availabilityParentBuckets.set(parent, bucket);
  const Observer = option.ownerDocument.defaultView?.MutationObserver;
  for (const [root, ancestors] of ancestorsByRoot) {
    let hub = availabilityRootHubs.get(root);
    if (!hub) {
      hub = { bucketsByAncestor: new WeakMap(), refCount: 0 };
      availabilityRootHubs.set(root, hub);
    }
    for (const ancestor of ancestors) addAncestorSubscriber(hub.bucketsByAncestor, ancestor, bucket);
    hub.refCount += 1;
    if (hub.refCount === 1) {
      const activeHub = hub;
      hub.release = subscribeInheritedAttributes(root, Observer, {
        attributes: ['inert', 'hidden', 'aria-hidden'],
        changed: (records) => notifyAvailabilityBuckets(activeHub, records),
      });
    }
  }
  return bucket;
}

function unregisterOptionAvailability(option: LyraOption, bucket: OptionAvailabilityBucket | undefined): void {
  if (!bucket) return;
  bucket.options.delete(option);
  if (bucket.options.size > 0) return;
  if (availabilityParentBuckets.get(bucket.parent) === bucket) availabilityParentBuckets.delete(bucket.parent);
  for (const [root, ancestors] of bucket.ancestorsByRoot) {
    const hub = availabilityRootHubs.get(root)!;
    for (const ancestor of ancestors) removeAncestorSubscriber(hub.bucketsByAncestor, ancestor, bucket);
    hub.refCount -= 1;
    if (hub.refCount <= 0) {
      hub.release?.();
      hub.release = undefined;
      availabilityRootHubs.delete(root);
    }
  }
}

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
 * `lr-change` event details.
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

  #slotPresence?: SlotPresenceController;
  /** Whether this option has its own listeners, slot tracking and label observer. A text-only
   *  option of `lr-select` or `lr-combobox` starts without them: the field shows its own rows and
   *  never displays the option. Once an option has them, it keeps them. It renders the same tree
   *  either way, because the server cannot know the parent. */
  #independent = false;
  /** Whether the option has been in a document. The server may render it without connecting it. */
  #wasConnected = false;
  /** A render is due that a metadata-only update must not skip. */
  #renderDue = false;
  #content?: OptionContentObserver;
  private readonly optionInternals = attachInternalsSafely(this);
  #hasHover = false;
  #hasCurrent = false;
  #label = '';
  #selectedValue = false;
  #defaultSelectedValue = false;
  #selectedDirty = false;
  #roleSynced = false;
  #syncedSelected?: boolean;
  #syncedDisabled?: boolean;
  #syncedCurrent?: boolean;
  #syncedHover?: boolean;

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
    return this.#selectedValue;
  }
  set selected(next: boolean) {
    this.#setLiveSelected(next, true);
    notifyOptionSelectedWrite(this, () => this.emit('lr-option-change'));
  }

  /** Declarative/reset selection default supplied by the `selected` attribute. Property writes
   * intentionally do not reflect. A write updates the live state only until `selected` has been
   * written independently, and notifies the parent to update its `form.reset()` baseline.
   * @default false */
  @property({ type: Boolean, attribute: 'selected' })
  get defaultSelected(): boolean {
    return this.#defaultSelectedValue;
  }
  set defaultSelected(next: boolean) {
    const normalized = Boolean(next);
    const old = this.#defaultSelectedValue;
    if (old === normalized) return;
    this.#defaultSelectedValue = normalized;
    if (!this.#selectedDirty) this.#setLiveSelected(normalized, false);
    this.requestUpdate('defaultSelected', old);
  }

  /** 0 = unsynced before first update, 1 = owner synced and no metadata changed since, 2 = mutated since sync. */
  private ownerSyncState: 0 | 1 | 2 = 0;

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if (this.ownerSyncState === 1 && name !== undefined && OWNER_READ_PROPERTIES.has(name)) {
      this.ownerSyncState = 2;
    }
    super.requestUpdate(name, oldValue, options);
  }

  #setLiveSelected(next: boolean, dirty: boolean): void {
    if (dirty) {
      this.#selectedDirty = true;
      markOptionSelectedDirty(this, true);
    }
    const normalized = Boolean(next);
    const old = this.#selectedValue;
    if (old === normalized) return;
    this.#selectedValue = normalized;
    this.requestUpdate('selected', old);
  }

  /** Lets an owning picker synchronize live selectedness without turning that synchronization
   * into a consumer `selected` IDL write. @internal */
  [SET_OPTION_SELECTED_FROM_OWNER](next: boolean): void {
    // After owner sync, consumer writes are live edits and cannot seed reset defaults.
    if (!this.#selectedDirty) markOptionSelectedDirty(this, false);
    this.#setLiveSelected(next, false);
    // The owner has just read this option; its first update repeats only a later change.
    if (!this.hasUpdated && this.ownerSyncState === 0) this.ownerSyncState = 1;
  }

  /** Clears selectedness dirtiness at form reset and restores the owner's reset selection.
   * @internal */
  [RESET_OPTION_SELECTED_FROM_OWNER](next: boolean): void {
    this.#selectedDirty = false;
    markOptionSelectedDirty(this, false);
    this.#setLiveSelected(next, false);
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
    return this.#label.trim() || this.defaultLabel;
  }
  set label(next: string) {
    const normalized = String(next ?? '');
    const old = this.#label;
    if (old === normalized) return;
    this.#label = normalized;
    this.requestUpdate('label', old);
  }

  /** Accessible text generated from flattened default-slot content, excluding named adornments. */
  get defaultLabel(): string {
    if (!('childNodes' in this)) return '';
    this.#content?.flush();
    const pending = this.labelTextObserver?.takeRecords();
    if (pending?.length) {
      this.#cachedDefaultLabel = undefined;
      const ownerDocument = this.ownerDocument;
      queueMicrotask(() => {
        if (this.isConnected && this.ownerDocument === ownerDocument) this.#handleLabelRecords(pending);
      });
    }
    // Nothing observes an option in a document without a window.
    if (this.isConnected && this.ownerDocument.defaultView) {
      const resolved = (this.#cachedDefaultLabel ??= this.computeDefaultLabel());
      if (this.#observedDefaultLabel === undefined) this.#observedDefaultLabel = resolved;
      return resolved;
    }
    return this.computeDefaultLabel();
  }

  private computeDefaultLabel(): string {
    const first = this.firstChild;
    if (first === null) return '';
    if (first === this.lastChild && first.nodeType === 3) {
      const value = first.nodeValue!;
      if (value.length <= SIMPLE_TEXT_LABEL_MAX) return value.replace(/\s+/g, ' ').trim();
    }
    const roots = Array.from(this.childNodes).filter((node) => isDefaultLabelNode(node));
    // Hidden picker slots still supply labels. Check visibility only across consumer-owned
    // forwarding slots.
    return composedAccessibilityText(roots, {
      ancestorBoundary: this,
      requireRendered: false,
      shouldPruneNode: (node) => !this.contains(node) && !this.#isSourceLabelVisible(node),
      skipRootAncestorValidation: true,
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private labelTextObserver?: AccessibleTextController;
  #observedDefaultLabel?: string;
  #cachedDefaultLabel?: string;

  readonly #handlePointer = (event: Event): void => {
    this.#hasHover = event.type === 'pointerenter';
    this.#syncOptionState();
  };

  readonly #handleFocus = (event: Event): void => {
    this.#hasCurrent = event.type === 'focusin';
    this.#syncOptionState();
  };

  readonly #handleLabelMutation = (presentationChanged = false): void => {
    if (this.#label.trim() !== '' && this.#observedDefaultLabel === undefined) {
      if (!presentationChanged) return;
      this.requestUpdate();
      this.emit('lr-option-change');
      return;
    }
    const next = this.defaultLabel;
    if (next === this.#observedDefaultLabel && !presentationChanged) return;
    this.#observedDefaultLabel = next;
    this.requestUpdate();
    this.emit('lr-option-change');
  };

  /** Walk the authored tree without following assignedSlot into the picker’s hidden data slot. */
  #sourceParentForLabelNode(node: Node): Element | null {
    const parent = parentElementOf(node);
    if (parent) return parent;
    const root = getRootNodeOf(node) as Document | ShadowRoot;
    return 'host' in root && root.host.nodeType === 1 ? root.host : null;
  }

  /**
   * Computed visibility accounts for inheritance and restoration. Check ancestors separately for
   * hidden subtrees and closed details.
   */
  #isSourceLabelVisible(node: Node): boolean {
    const target = node.nodeType === 1 ? (node as Element) : this.#sourceParentForLabelNode(node);
    if (!target?.isConnected) return false;
    if (
      isAccessibilitySubtreeExcluded(target) ||
      isAccessibilityVisibilityHidden(target)
    ) {
      return false;
    }

    let branch: Element | null = target;
    let ancestor = this.#sourceParentForLabelNode(target);
    while (ancestor) {
      if (
        isAccessibilitySubtreeExcluded(ancestor) ||
        isClosedDetailsBranchBounded(ancestor, branch, unboundedNodeWork)
      ) {
        return false;
      }
      branch = ancestor;
      ancestor = this.#sourceParentForLabelNode(ancestor);
    }
    return true;
  }

  #handleLabelSlotChange = (event: Event): void => {
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    if (
      target.getRootNode() !== this.renderRoot &&
      !changesForwardedSlot(event, defaultLabelForwardingSlots(this))
    ) return;
    this.#cachedDefaultLabel = undefined;
    this.labelTextObserver?.bind();
    this.#handleLabelMutation();
  };

  #availabilityBucket?: OptionAvailabilityBucket;
  /** Emits `lr-option-change` when a shared ancestor availability attribute changes. @internal */
  [NOTIFY_OPTION_CHANGE](): void {
    this.emit('lr-option-change');
  }
  #observeAncestorAvailability(): void {
    unregisterOptionAvailability(this, this.#availabilityBucket);
    this.#availabilityBucket = registerOptionAvailability(this);
  }

  /** The field that only reads this option, when text is all the option holds. On a page whose
   *  markup is older than its definitions, options upgrade before their field. */
  #dataField(): Element | undefined {
    const parent = parentElementOf(this);
    if (!parent || this.firstElementChild !== null) return undefined;
    if (OPTION_DATA_OWNER in parent) return parent;
    const name = localNameOf(parent);
    return (name === tag('select') || name === tag('combobox')) && !matchesOf(parent, ':defined') ? parent : undefined;
  }

  #createControllers(): SlotPresenceController {
    this.#independent = true;
    ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument, this.isConnected);
    const presence = (this.#slotPresence ??= new SlotPresenceController(this, { namedOnly: true }));
    this.labelTextObserver ??= new AccessibleTextController(
      this, [], (records) => this.#handleLabelRecords([...records]), ['slot', 'title', 'aria-disabled', 'aria-hidden'], true, false,
      () => defaultLabelForwardingSlots(this).length > 0,
    );
    return presence;
  }

  #listen(): void {
    this.addEventListener('pointerenter', this.#handlePointer);
    this.addEventListener('pointerleave', this.#handlePointer);
    this.addEventListener('focusin', this.#handleFocus);
    this.addEventListener('focusout', this.#handleFocus);
    this.addEventListener('slotchange', this.#handleLabelSlotChange);
  }

  #leaveField(): void {
    this.#content?.leave(this);
    this.#content = undefined;
  }

  /** @internal */
  [OPTION_CONTENT_STALE](): void {
    this.#cachedDefaultLabel = undefined;
  }

  /** @internal */
  [OPTION_CONTENT_CHANGED](records: MutationRecord[]): void {
    if (this.firstElementChild !== null) {
      this.#leaveField();
      this.#createControllers();
      this.#listen();
      this.#renderDue = true;
      this.requestUpdate();
    }
    this.#handleLabelRecords(records);
  }

  override connectedCallback(): void {
    this.#wasConnected = true;
    const field = this.#independent ? undefined : this.#dataField();
    if (!field && !this.#independent) {
      this.#createControllers();
      if (this.hasUpdated) {
        this.#renderDue = true;
        this.requestUpdate();
      }
    } else if (this.hydratingServerShadow ?? this.shadowRoot !== null) {
      // Server markup shows its named slots until the slot tracking has resolved them.
      this.#slotPresence ??= new SlotPresenceController(this, { namedOnly: true });
    }
    super.connectedCallback();
    if (field) {
      // Hidden text-only options inside a defined picker do not paint their own shadow root; stop
      // tracking document preference-token updates until the option becomes independent.
      if (OPTION_DATA_OWNER in field) disconnectHostPreferenceTokens(this.shadowRoot);
      this.#content = OptionContentObserver.join(field, this);
    }
    // A field that is not defined yet still displays its options.
    if (!field || !(OPTION_DATA_OWNER in field)) this.#listen();
    this.#syncOptionState();
    this.#cachedDefaultLabel = undefined;
    if (this.#label.trim()) {
      this.#observedDefaultLabel = undefined;
    } else if (this.isConnected && this.ownerDocument.defaultView) {
      // Cache is empty on connect: read live DOM directly without flushing the shared observer per option.
      const resolved = this.computeDefaultLabel();
      this.#cachedDefaultLabel = resolved;
      this.#observedDefaultLabel = resolved;
    } else {
      this.#observedDefaultLabel = this.computeDefaultLabel();
    }
    this.#observeAncestorAvailability();
  }

  override disconnectedCallback(): void {
    unregisterOptionAvailability(this, this.#availabilityBucket);
    this.#availabilityBucket = undefined;
    this.#leaveField();
    this.removeEventListener('pointerenter', this.#handlePointer);
    this.removeEventListener('pointerleave', this.#handlePointer);
    this.removeEventListener('focusin', this.#handleFocus);
    this.removeEventListener('focusout', this.#handleFocus);
    this.removeEventListener('slotchange', this.#handleLabelSlotChange);
    this.#cachedDefaultLabel = undefined;
    this.#observedDefaultLabel = undefined;
    this.#hasHover = false;
    this.#hasCurrent = false;
    this.#syncOptionState();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#cachedDefaultLabel = undefined;
    this.#observedDefaultLabel = undefined;
    this.labelTextObserver?.adopted();
    if (this.isConnected) this.#observeAncestorAvailability();
    else {
      unregisterOptionAvailability(this, this.#availabilityBucket);
      this.#availabilityBucket = undefined;
    }
  }

  #handleLabelRecords(records: MutationRecord[]): void {
    this.#cachedDefaultLabel = undefined;
    const presentationChanged = records.some((record) => {
      // `aria-hidden` takes an option out of its picker exactly like `hidden` (isCatalogOptionAvailable()).
      if (record.type === 'attributes' && (record.attributeName === 'inert' ||
          (record.target === this && (record.attributeName === 'hidden' || record.attributeName === 'aria-disabled' ||
            record.attributeName === 'aria-hidden')))) return true;
      // Notify on slot reassignment even when decorative text leaves the label unchanged.
      if (record.type === 'attributes' && record.attributeName === 'slot' && this.contains(record.target)) return true;
      let node: Node | null = record.target;
      while (node && node !== this) {
        const parent: ParentNode | null = parentNodeOf(node);
        if (parent === this) break;
        node = parent;
      }
      if (node && node !== this && !isDefaultLabelNode(node)) return true;
      return record.type === 'childList' && record.target === this &&
        [...record.addedNodes, ...record.removedNodes].some((child) => !isDefaultLabelNode(child));
    });
    this.#handleLabelMutation(presentationChanged);
  }

  /** @internal */
  protected override shouldUpdate(changed: PropertyValues): boolean {
    // After mounting, metadata changes only affect the owner. Skip rendering this option.
    if (this.hasUpdated && !this.#renderDue && changed.size > 0 &&
        [...changed.keys()].every((key) => PICKER_METADATA_PROPERTIES.has(key)) &&
        !this.labelTextObserver?.hasDrainedRecords()) {
      // Wait for Lit to clear pending changes so a listener can safely request another update.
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
      this.labelTextObserver?.preserveBindingForNextUpdate();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#renderDue = false;
    if (changed.has('disabled') && this.disabled) this.#hasCurrent = false;
    this.#syncOptionState();
    const skipOwnerEcho = this.ownerSyncState === 1;
    this.ownerSyncState = 0;
    if (skipOwnerEcho) return;
    // Echoing the owner’s selected state would trigger a redundant render.
    if ([...changed.keys()].some((key) => OWNER_READ_PROPERTIES.has(key))) {
      this.emit('lr-option-change');
    }
  }

  #syncOptionState(): void {
    // ElementInternals supplies defaults while preserving authored role and ARIA overrides.
    if (!this.#roleSynced) {
      this.optionInternals.role = 'option';
      this.#roleSynced = true;
    }
    const selected = this.selected;
    if (this.#syncedSelected !== selected) {
      this.#syncedSelected = selected;
      this.optionInternals.ariaSelected = selected ? 'true' : 'false';
      setCustomState(this.optionInternals, 'selected', selected);
    }
    const disabled = this.disabled;
    if (this.#syncedDisabled !== disabled) {
      this.#syncedDisabled = disabled;
      this.optionInternals.ariaDisabled = disabled ? 'true' : 'false';
      setCustomState(this.optionInternals, 'disabled', disabled);
    }
    const current = this.#hasCurrent && !disabled;
    if (this.#syncedCurrent !== current) {
      this.#syncedCurrent = current;
      setCustomState(this.optionInternals, 'current', current);
    }
    const hover = this.#hasHover && !disabled;
    if (this.#syncedHover !== hover) {
      this.#syncedHover = hover;
      setCustomState(this.optionInternals, 'hover', hover);
    }
  }

  /** Returns an accessibility-visible label generated from flattened default-slot content. */
  getTextLabel(): string {
    return this.defaultLabel;
  }

  override render(): TemplateResult {
    // A text-only option of a field needs no slot tracking, also not after it left the document; the
    // server knows no field and shows all slots.
    const presence = this.#slotPresence ?? (this.#wasConnected ? undefined : this.#createControllers());
    const hasStart = Boolean(presence?.has('start') || presence?.has('prefix'));
    const hasEnd = Boolean(presence?.has('end') || presence?.has('suffix'));
    // Pickers hold thousands of options: no whitespace nodes, and the icon only while it shows. The
    // server cannot know what the browser will select, so it and the hydrating render include it.
    const icon = this.renderSlotPresence(this.selected) ? checkIcon() : nothing;
    return html`<div part="base"
      ><span part="checked-icon" aria-hidden="true" inert ?hidden=${!this.selected}>${icon}</span
      ><span part="start prefix" aria-hidden="true" inert ?hidden=${!hasStart}
        ><slot name="start"></slot><slot name="prefix"></slot></span
      ><span part="label"><slot @slotchange=${this.#independent ? this.#handleLabelSlotChange : nothing}></slot></span
      ><span part="end suffix" aria-hidden="true" inert ?hidden=${!hasEnd}
        ><slot name="end"></slot><slot name="suffix"></slot></span
    ></div>`;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-option': LyraOption;
  }
}
