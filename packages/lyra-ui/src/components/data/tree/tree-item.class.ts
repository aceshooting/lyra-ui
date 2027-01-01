import { declaredDefaultConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { activeFocusFromHost, captureFocusContinuity } from '../../../internal/active-element.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, render as renderTemplate, type PropertyValues, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import {
  LyraElement,
  type LyraEmitArgs,
  type LyraEmittedEvent,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { sameNodes } from '../../../internal/composed-tree.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { tag } from '../../../internal/prefix.js';
import {
  hasRealContent,
  nextId,
} from '../../../internal/a11y.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { changesForwardedSlot } from '../../../internal/default-label-forwarding.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { checkIcon, chevronIcon, gripIcon, minusIcon } from '../../../internal/icons.js';
import { parseCssTimeToken } from '../../../internal/css-motion-time.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { attributeOf, childrenOf, localNameOf, nodeTypeOf, parentElementOf, parentNodeOf } from '../../../internal/safe-dom-read.js';
import { isServerChildOf } from '../../../internal/server-ancestor.js';
import { cascadeUpdateComplete } from './update-cascade.js';
import { styles } from './tree-item.styles.js';
import {
  applyTreeItemOwnerContext,
  childTreeItemOwnerContext,
  DEFAULT_CONTEXT,
  fromInteractiveDescendant,
  TREE_ITEM_CANCEL_REQUEST,
  TREE_ITEM_FLUSH,
  TREE_ITEM_HISTORY,
  TREE_ITEM_OWN_UPDATE_COMPLETE,
  TREE_ITEM_RELEASE,
  TREE_ITEM_SYNC_EXPANDED,
  treeItemBulkMotion,
  treeItemDataExpansion,
  treeItemMotions,
  treeItemOwnerContext,
  type TreeItemBulkMotion,
  type TreeBulkMotionStyle,
  type TreeItemHistory,
  type TreeItemOwnerContext,
  type TreeRowHost,
} from './tree-owner-controller.js';
import { TREE_MAX_RENDER_DEPTH, type LyraTreeNodeData } from './tree-types.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
/** Internal slot nested `<lr-tree-item>` children are moved into, so the default slot can stay the
 *  label the way `wa-tree-item`/`sl-tree-item` markup expects. Assigned by this component. */
const CHILDREN_SLOT = 'children';

/** Cached single-key depth style maps for depths 0..TREE_MAX_RENDER_DEPTH so every rendered row
 *  avoids allocating a fresh `{ '--lr-tree-depth': ... }` object per update. */
const DEPTH_STYLE_MAPS: ReadonlyArray<Readonly<Record<string, string>>> = Array.from(
  { length: TREE_MAX_RENDER_DEPTH + 1 },
  (_, depth) => Object.freeze({ '--lr-tree-depth': `${depth}` }),
);

function depthStyleMap(depth: number): Readonly<Record<string, string>> {
  return DEPTH_STYLE_MAPS[depth] ?? { '--lr-tree-depth': `${depth}` };
}

function syncElementAttr(element: Element, name: string, value: string | null): void {
  if (value === null) {
    if (element.hasAttribute(name)) element.removeAttribute(name);
  } else if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

/** Same-name forwarding keeps every public part reachable through each recursively rendered
 * data-model child. Keep this list aligned with the class JSDoc's complete CSS-part vocabulary. */
const TREE_ITEM_EXPORT_PARTS = [
  'base',
  'tree-item',
  'row',
  'toggle',
  'icon',
  'content',
  'label',
  'description',
  'badge',
  'group',
  'item',
  'item--disabled',
  'item--expanded',
  'item--indeterminate',
  'item--selected',
  'reorder-handle',
  'indentation',
  'expand-button',
  'spinner',
  'spinner__base',
  'spinner__spinner',
  'children',
  'checkbox',
  'checkbox__base',
  'checkbox__checkbox',
  'checkbox__control',
  'checkbox__control--checked',
  'checkbox__control--indeterminate',
  'checkbox__checked-icon',
  'checkbox__indeterminate-icon',
  'checkbox__label',
].join(', ');

export interface LyraTreeItemEventMap {
  'lr-node-toggle': CustomEvent<{ nodeId: string; expanded: boolean }>;
  'lr-node-select': CustomEvent<{ nodeId: string }>;
  'lr-expand': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-after-expand': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-collapse': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-after-collapse': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-lazy-change': CustomEvent<
    LyraEventDetailSnapshot<{ readonly item: LyraTreeItem; readonly loading: boolean }>
  >;
  'lr-lazy-load': CustomEvent<
    LyraEventDetailSnapshot<{ readonly item: LyraTreeItem; readonly generation: number }>
  >;
}
/**
 * `<lr-tree-item>` — one row of `<lr-tree>`, in either of two child models.
 *
 * **Declarative model** (mirrors `wa-tree-item`/`sl-tree-item`, so that markup renames
 * mechanically): the row's label is the default slot's content — or the `label` attribute when the
 * slot is empty — and the hierarchy is nested `<lr-tree-item>` elements written as light-DOM
 * children. Those nested children are moved to the internal `children` slot by this component, so
 * an author never writes `slot=` themselves, exactly as `<lr-tab-group>` assigns the slots for its
 * own `<lr-tab>`/`<lr-tab-panel>` element model. `expanded`, `disabled` and `selected` are plain
 * attributes on each element.
 *
 * **Data model**: `<lr-tree>` assigns an `item` (a `LyraTreeNodeData` object) and this element renders that
 * object's whole subtree — icon, description, badges and children — into its own shadow root. An
 * assigned `item` always wins for label, disabled state, and children; its `selected`/`lazy`
 * values seed the element whenever a refreshed object identity is assigned. The owning tree then
 * manages selection on the element without mutating the caller's object.
 *
 * Both models share the owning tree's selection engine, lazy-loading lifecycle, disclosure-icon
 * slots, and expansion lifecycle. Lyra's richer `lr-node-*` notifications remain available beside
 * the normalized `lr-expand`/`lr-collapse`/`lr-lazy-*` surface. Per-row icons, secondary
 * descriptions and badges remain additive data-model features.
 * In the declarative model, flattened real-content presence chooses between the visual slot and
 * `label` fallback, so decorative or element-only visuals remain rendered. Spoken `nodeLabel`
 * text is resolved separately from accessibility-visible assigned content and updates through
 * forwarding slots; a host `aria-label` keeps precedence by presence in both models. A data
 * item's `accessibleLabel` is reflected only while the component owns that attribute, so an
 * initial or later author override survives object refreshes. A data item with no usable spoken
 * label, visible label, description or badge name uses its stable ID as a semantic fallback.
 * This leaves the visible content unchanged and does not apply to declarative items.
 * Every documented CSS part is forwarded under the same name through recursively rendered data-
 * model children. A consumer selector on the outer item therefore reaches matching row, label,
 * state, checkbox, badge, and disclosure parts at every rendered depth. Declarative children stay
 * in consumer light DOM and remain directly selectable as their own `<lr-tree-item>` hosts.
 *
 * `role="treeitem"` (plus `aria-expanded`/`aria-level`/`aria-setsize`/
 * `aria-posinset` and the roving `tabindex`, driven by `<lr-tree>`) live on
 * the *host* element, not the internal `[part="row"]` div — that makes this
 * node's own nested children (rendered in *its own* shadow root, or projected from the light DOM,
 * as further `role="group"` content) genuine DOM descendants of the treeitem, which is
 * what the WAI-ARIA treeitem pattern requires.
 *
 * @customElement lr-tree-item
 * @slot - The row's label content, in the declarative model. Nested `<lr-tree-item>` children written here are moved to the `children` slot automatically; the `label` attribute is used when no label content is slotted.
 * @slot children - Where nested `<lr-tree-item>` children are projected. Assigned by this component — authors write the children in the default slot.
 * @slot expand-icon - The disclosure icon shown while expanded. Falls back to the owning tree's slot, then the built-in chevron.
 * @slot collapse-icon - The disclosure icon shown while collapsed. Falls back to the owning tree's slot, then the built-in chevron.
 * @event lr-node-toggle - `detail: { nodeId, expanded }`, fired when this node is expanded or collapsed (via `expand()`/`collapse()`, the toggle button, or ArrowRight/ArrowLeft).
 * @event lr-node-select - `detail: { nodeId }`, fired when this node's primary action is activated (via `select()`, clicking anywhere in its row, or Enter/Space).
 * @event lr-expand - Fired when expansion begins. `detail: { item }`.
 * @event lr-after-expand - Fired after the expansion motion completes. `detail: { item }`.
 * @event lr-collapse - Fired when collapse begins. `detail: { item }`.
 * @event lr-after-collapse - Fired after the collapse motion completes. `detail: { item }`.
 * @event lr-lazy-change - Fired when the pending lazy-loading state changes. `detail: { item, loading }`.
 * @event lr-lazy-load - Requests children for a lazy item. `detail: { item, generation }`; consumers can ignore stale generations.
 * @csspart base - Compatibility name for the outer wrapper; `tree-item` is the component-specific alias.
 * @csspart tree-item - The outer wrapper around the row and child group. It is the same node as
 *   `base`.
 * @csspart row - The tree row.
 * @csspart reorder-handle - Touch drag grip for pointer-reorderable trees.
 * @csspart toggle - The expand/collapse button, with pointer hover/pressed feedback while enabled.
 *   Only a primary-button press paints the pressed state or focuses the row.
 * @csspart icon - The optional decorative leading icon.
 * @csspart content - The primary and secondary text wrapper.
 * @csspart label - The node label.
 * @csspart description - The optional secondary description.
 * @csspart badge - One optional chip per `item.badges` entry, tone-mapped via `data-tone`.
 * @csspart group - The wrapper around a node's expanded child items.
 * @csspart item - The painted row container, excluding nested children; state backgrounds and
 *   opacity applied through the mirrored item parts reach the visible row. Hover and pressed paint
 *   apply to enabled rows only.
 * @csspart item--disabled - The item container while disabled.
 * @csspart item--expanded - The item container while expanded.
 * @csspart item--indeterminate - The item container while partially selected.
 * @csspart item--selected - The item container while selected.
 * @csspart indentation - The indentation and guide container.
 * @csspart expand-button - The disclosure button and lazy spinner container.
 * @csspart spinner - The lazy-loading spinner.
 * @csspart spinner__base - The spinner's base.
 * @csspart spinner__spinner - Upstream name on the same node as `spinner__base`.
 * @csspart children - The nested-children container.
 * @csspart checkbox - The checkbox shown by `multiple` and `leaf-multiple` selection.
 * @csspart checkbox__base - The checkbox base.
 * @csspart checkbox__checkbox - Upstream name on the same node as `checkbox__base`.
 * @csspart checkbox__control - The checkbox control.
 * @csspart checkbox__control--checked - The checked checkbox control.
 * @csspart checkbox__control--indeterminate - The indeterminate checkbox control.
 * @csspart checkbox__checked-icon - The checked glyph.
 * @csspart checkbox__indeterminate-icon - The indeterminate glyph.
 * @csspart checkbox__label - The checkbox label wrapper.
 * @cssstate disabled - The item is disabled.
 * @cssstate expanded - The item is expanded.
 * @cssstate indeterminate - The item is partially selected.
 * @cssstate selected - The item is selected.
 * @cssprop [--show-duration=var(--lr-duration-base)] - Expansion motion duration.
 * @cssprop [--hide-duration=var(--lr-duration-base)] - Collapse motion duration.
 * @cssprop [--indent-size=var(--lr-space-l)] - Indentation step applied once per nesting depth.
 * @cssprop [--indent-guide-color=var(--lr-color-border-subtle)] - Indentation guide color.
 * @cssprop [--indent-guide-offset=0] - Block-axis inset at both ends of the indentation guide.
 * @cssprop [--indent-guide-style=solid] - Indentation guide border style.
 * @cssprop [--indent-guide-width=0] - Indentation guide width.
 * @cssprop [--lr-tree-depth=0] - Internal indent plumbing, not a retheming knob: this node's
 *   `depth`, written inline onto `[part="row"]` by the component and multiplied by
 *   `--indent-size` (capped at `--lr-size-8rem`) to produce the row's `padding-inline-start`.
 * @cssprop [--lr-tree-selected-bg=var(--lr-color-brand-quiet)] - Background of the selected row,
 *   and the base of its default hover and pressed fills.
 * @cssprop [--lr-tree-hover-bg=color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] -
 *   Background of a hovered unselected row.
 * @cssprop [--lr-tree-selected-hover-bg=color-mix(in oklab, var(--lr-tree-selected-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] -
 *   Background of a hovered selected row.
 * @cssprop --lr-tree-row-height - Minimum block size of the row. Taller content can grow the row.
 * @cssprop --lr-tree-toggle-size - Size of the disclosure button, leaf placeholder and selection checkbox, subject to pointer hit-area minimums.
 * @cssprop [--lr-tree-selected-color=var(--lr-color-brand)] - Text color of the selected row in every state; unset pointer states use on-quiet text.
 * @cssprop [--lr-tree-checkbox-hover-border-color=var(--lr-color-brand)] - Hover border of an unchecked checkbox.
 * @cssprop --lr-tree-checkbox-active-border-color - Pressed border of an unchecked checkbox.
 * @cssprop [--lr-tree-checkbox-checked-border-color=var(--lr-color-brand)] - Checked control border, and
 *   the border under the pointer.
 * @cssprop [--lr-tree-checkbox-checked-bg=var(--lr-color-brand)] - Checked control background.
 * @cssprop [--lr-tree-checkbox-checked-color=var(--lr-color-on-brand)] - Checked glyph color.
 * @cssprop [--lr-tree-checkbox-indeterminate-border-color=var(--lr-color-brand)] - Indeterminate
 *   control border, and the border under the pointer.
 * @cssprop [--lr-tree-checkbox-indeterminate-bg=var(--lr-color-brand)] - Indeterminate control
 *   background.
 * @cssprop [--lr-tree-checkbox-indeterminate-color=var(--lr-color-on-brand)] - Indeterminate glyph
 *   color.
 * @cssprop [--lr-tree-badge-neutral-color=var(--lr-color-text-quiet)] - Neutral badge text color.
 * @cssprop [--lr-tree-badge-neutral-bg=var(--lr-color-surface)] - Neutral badge background.
 * @cssprop [--lr-tree-badge-brand-color=var(--lr-color-brand)] - Brand badge text color.
 * @cssprop [--lr-tree-badge-brand-bg=var(--lr-color-brand-quiet)] - Brand badge background.
 * @cssprop [--lr-tree-badge-success-color=var(--lr-color-success)] - Success badge text color.
 * @cssprop [--lr-tree-badge-success-bg=var(--lr-color-success-quiet)] - Success badge background.
 * @cssprop [--lr-tree-badge-warning-color=var(--lr-color-warning)] - Warning badge text color.
 * @cssprop [--lr-tree-badge-warning-bg=var(--lr-color-warning-quiet)] - Warning badge background.
 * @cssprop [--lr-tree-badge-danger-color=var(--lr-color-danger)] - Danger badge text color.
 * @cssprop [--lr-tree-badge-danger-bg=var(--lr-color-danger-quiet)] - Danger badge background.
 * @status stable
 * @since 8.0.0
 */
export class LyraTreeItem extends LyraElement<LyraTreeItemEventMap> {  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-expand',
    'lr-after-expand',
    'lr-collapse',
    'lr-after-collapse',
    'lr-lazy-change',
    'lr-lazy-load',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-expand': Object.freeze(['item']),
    'lr-after-expand': Object.freeze(['item']),
    'lr-collapse': Object.freeze(['item']),
    'lr-after-collapse': Object.freeze(['item']),
    'lr-lazy-change': Object.freeze(['item']),
    'lr-lazy-load': Object.freeze(['item']),
  });

  static override styles = [LyraElement.styles, styles];

  /** Custom states are progressive enhancement. DOM shims and partial polyfills may omit, throw
   *  from, or return no value from `attachInternals()`; none may make the public item unconstructible. */
  private readonly itemInternals = attachInternalsSafely(this);
  private lastCustomStates = 0;
  private managedItemAriaLabel: string | null = null;
  private writingItemAriaLabel = false;

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'aria-label' && !this.writingItemAriaLabel) {
      // Any author write, including writing the same value the data model had reflected, transfers
      // ownership. A later item refresh must not silently replace that explicit host name.
      this.managedItemAriaLabel = null;
    }
  }

  /**
   * The data model: the whole subtree as one object, assigned by `<lr-tree>` from its `data`. When
   * set it wins over the declarative model for label, disabled state, and children. Its lazy value
   * seeds the element state whenever a refreshed identity is assigned. Its selected value seeds the
   * selected state on the first assignment, when the refresh carries a different `id`, or when it
   * sets `selected` explicitly; a same-id refresh that omits `selected` keeps the current
   * (tree-managed) selection.
   */
  @property({ attribute: false })
  get item(): LyraTreeNodeData | undefined {
    return this._item;
  }
  set item(value: LyraTreeNodeData | undefined) {
    const old = this._item;
    if (old === value) return;
    this._item = value;
    // Data rows render their label and children from item; only declarative rows consume slots.
    if (value) {
      this._labelTextObserver?.setEnabled(false);
      this.lightChildrenObserver.clear();
    } else {
      this.syncDeclarativeLabelObservation();
    }
    if (value?.selected !== undefined || old?.id !== value?.id) {
      this.selected = Boolean(value?.selected);
    }
    this.lazy = Boolean(value?.lazy);
    const hasResolvedChildren = Boolean(value?.children?.length);
    if (this._loading && (old?.id !== value?.id || this.isDisabled ||
      (value?.expanded === false && old?.expanded !== false))) {
      this.cancelLazyLoad(true);
    }
    if (this._loading && (hasResolvedChildren || !this.lazy)) {
      // A data refresh supplies its children before this item's next render. Resolve the request
      // here so `updated()` never has to schedule a second update merely to leave loading state.
      this.finishLazyLoad(this.lazyGeneration, hasResolvedChildren);
    }
    this.requestUpdate('item', old);
  }
  private _item?: LyraTreeNodeData;
  /**
   * The row's label in the declarative model, used when no label content is slotted. Ignored when
   * an `item` object is assigned (`item.label` is the label then).
   */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Removes this item from roving focus and prevents select/toggle activation, in the declarative
   * model. Ignored when an `item` is assigned (`item.disabled` decides then).
   */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * Whether this item is the current selection. Declarative markup can seed it with the reflected
   * attribute; data objects seed it on assignment; an owning tree then maintains it directly.
   */
  @property({ type: Boolean, reflect: true }) selected = false;
  private _expanded = false;
  /** Whether this branch is open. A data tree remembers direct writes to its branch rows by id.
   * A direct write is a state change, not a user toggle: it emits no motion events and ends any
   * expand or collapse motion still in progress, whose pending after-event is then never emitted.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get expanded(): boolean {
    return this._expanded;
  }
  set expanded(value: boolean) {
    const followed = this._expanded === value && this.followData();
    if (!this.setExpanded(value)) {
      if (followed) this.rememberExpansion(value);
      return;
    }
    this.endLifecycle();
    this.rememberExpansion(value);
  }

  /** Supersedes the in-flight expand/collapse motion, so its after-event and collapsing paint end. */
  private endLifecycle(): void {
    this.lifecycleGeneration++;
    this.cancelLifecycleTimer();
    this._collapsing = false;
  }

  private rememberExpansion(value: boolean): void {
    const { childRows, syncOwner } = this.ownerContext;
    if (!this.item || !(this.isConnected || childRows)) return;
    treeItemDataExpansion(this)?.write(this.item, value);
    // A row of a windowed tree may be detached, and mounting one is no change to report.
    if (childRows) syncOwner?.();
  }

  private setExpanded(value: boolean): boolean {
    const previous = this._expanded;
    if (previous === value) return false;
    this._expanded = value;
    this.requestUpdate('expanded', previous);
    return true;
  }
  /** Enables asynchronous child loading. Expanding emits `lr-lazy-load` and waits for children,
   * unless loaded child items (in either model) are already present. */
  @property({ type: Boolean, reflect: true }) lazy = false;
  @state() private _loading = false;
  /** Whether a lazy expansion is waiting for children. */
  get loading(): boolean {
    return this._loading;
  }
  /** Whether only part of this branch is selected. Managed by the owning tree. */
  get indeterminate(): boolean {
    return this.ownerContext.indeterminate;
  }

  /** Owner-only hierarchy state. None of these values are consumer-settable item properties. */
  private get ownerContext(): TreeItemOwnerContext {
    return treeItemOwnerContext(this);
  }

  /** What `render()` draws. A render that adopts server markup repeats what the server knew: neither
   *  the owning tree nor nested items. The update after the first-render seeds draws the rest. */
  private get drawnContext(): TreeItemOwnerContext {
    return this.hydratingRender ? DEFAULT_CONTEXT : this.ownerContext;
  }
  private get drawnHasChildren(): boolean {
    return this.hydratingRender && !this.item ? this.lazy : this.hasChildren;
  }

  /** The windowed tree that acts for this row while the row is in its data but not in the document. */
  private get unmountedHost(): TreeRowHost | undefined {
    const { rowHost } = this.ownerContext;
    return rowHost && !this.parentNode && rowHost.current(this) ? rowHost : undefined;
  }

  /** Whether the row belongs to a live tree, in the document or as an unmounted row. */
  private get live(): boolean {
    return this.isConnected || Boolean(this.unmountedHost?.element.isConnected);
  }

  protected override emit<K extends keyof LyraTreeItemEventMap>(
    name: K,
    ...args: LyraEmitArgs<LyraTreeItemEventMap, K>
  ): LyraEmittedEvent<LyraTreeItemEventMap, K> {
    const host = this.unmountedHost;
    return host
      ? host.emit(this, name, args[0]) as LyraEmittedEvent<LyraTreeItemEventMap, K>
      : super.emit(name, ...args);
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    super.requestUpdate(...args);
    // An unmounted row does not update, so clearing `lazy` ends its request here.
    if (args[0] === 'lazy' && this._loading && !this.lazy && this.item?.lazy && this.unmountedHost) {
      this.finishLazyLoad(this.lazyGeneration, Boolean(this.item.children?.length));
    }
  }
  private lifecycleGeneration = 0;
  /** Bumped per committed toggle only, so a listener's nested toggle supersedes this report. */
  private commitGeneration = 0;
  private lazyGeneration = 0;
  private expansionOwner?: TreeDataExpansion;
  /** The data whose disclosure this item shows. */
  private followedItem?: LyraTreeNodeData;
  private performing = false;
  private readonly lifecycleTimer = new OwnedTimeout(this);
  private lifecycleAnimation?: { node: HTMLElement; listener: (event: AnimationEvent) => void };
  @state() private _collapsing = false;

  private generatedId?: string;

  /**
   * This item's identity, in whichever child model is in use: `item.id` in the data model, or a
   * generated, per-element id in the declarative one (where the markup carries no id of its own).
   * `<lr-tree>` tracks its roving tabindex by this value, and it is the `id` every `lr-node-toggle`
   * / `lr-node-select` / `lr-reorder` detail carries.
   */
  get nodeId(): string {
    if (this.item) return this.item.id;
    return (this.generatedId ??= nextId('tree-item'));
  }

  /** Whether this item is disabled, in whichever child model is in use. */
  get isDisabled(): boolean {
    return this.item ? Boolean(this.item.disabled) : this.disabled;
  }

  /**
   * This item's spoken name, in whichever child model is in use — used for `<lr-tree>`'s reorder
   * announcements. A host `aria-label` wins when present. Otherwise a data item uses
   * `item.accessibleLabel`, then `item.label`; a declarative item uses its flattened accessible
   * slotted label text (nested items excluded), then the `label` attribute fallback.
   */
  get nodeLabel(): string {
    const ariaLabel = this.getAttribute('aria-label');
    if (ariaLabel !== null) return ariaLabel;
    if (this.item) return this.item.accessibleLabel || this.item.label;
    return this.slottedLabelText || this.label;
  }

  /** Reflects the data model's richer spoken name without taking ownership of an author-supplied
   * host name. Component-owned attributes may be refreshed or removed; author-owned ones are
   * presence-authoritative until the author removes them. */
  private syncItemAriaLabel(): void {
    const item = this.item;
    if (
      this.managedItemAriaLabel === null &&
      item &&
      !item.accessibleLabel &&
      item.label.trim().length > 0
    ) {
      return;
    }
    const current = this.getAttribute('aria-label');
    if (this.managedItemAriaLabel === null && current !== null) return;

    let next = item?.accessibleLabel || null;
    if (
      item &&
      !this.hasAttribute('aria-labelledby') &&
      !next?.trim() &&
      !item.label.trim() &&
      !item.description?.trim() &&
      !item.badges?.some((badge) => (badge.label?.trim() || badge.text.trim()))
    ) {
      next = item.id;
    }
    if (next === null) {
      if (this.managedItemAriaLabel !== null && current === this.managedItemAriaLabel) {
        this.writingItemAriaLabel = true;
        try {
          this.removeAttribute('aria-label');
        } finally {
          this.writingItemAriaLabel = false;
        }
      }
      this.managedItemAriaLabel = null;
      return;
    }

    if (current !== next) {
      this.writingItemAriaLabel = true;
      try {
        this.setAttribute('aria-label', next);
      } finally {
        this.writingItemAriaLabel = false;
      }
    }
    this.managedItemAriaLabel = next;
  }

  /**
   * This node's child `<lr-tree-item>` elements, in whichever child model is in use: rendered into
   * this node's own shadow root from `item.children` (data model), or authored as its own light-DOM
   * children (declarative model). Only ever direct children — a grandchild lives inside its own
   * parent's shadow root, or under its own parent element.
   */
  childItems(): LyraTreeItem[] {
    const itemTag = tag('tree-item');
    if (this.item) {
      const { childRows } = this.ownerContext;
      if (childRows) return childRows(this) as LyraTreeItem[];
      if ((!this.expanded && !this._collapsing) || !this.item.children?.length) return [];
      const base = this.shadowRoot?.firstElementChild;
      let container = base && base.childElementCount > 1 ? base.children[1]?.firstElementChild ?? null : null;
      if (!container || container.getAttribute('part') !== 'children') {
        container = this.shadowRoot?.querySelector('[part="children"]') ?? null;
      }
      if (!container) return [];
      const result: LyraTreeItem[] = [];
      for (let child = container.firstElementChild; child; child = child.nextElementSibling) {
        if (child.localName === itemTag) result.push(child as LyraTreeItem);
      }
      return result;
    }
    const result: LyraTreeItem[] = [];
    for (const child of childrenOf(this)) {
      if (child.localName === itemTag) result.push(child as LyraTreeItem);
    }
    return result;
  }

  /** Gets this node's direct child items, optionally excluding disabled children. */
  getChildrenItems({ includeDisabled = true }: { includeDisabled?: boolean | undefined } = {}): LyraTreeItem[] {
    const children = this.childItems();
    return includeDisabled ? children : children.filter((child) => !child.isDisabled);
  }

  private isChildItem(node: Node): boolean {
    return nodeTypeOf(node) === 1 && localNameOf(node) === tag('tree-item');
  }

  private isDeclarativeLabelNode(node: Node): boolean {
    if (this.isChildItem(node)) return false;
    if (nodeTypeOf(node) !== 1) return true;
    const slotName = attributeOf(node, 'slot');
    return slotName === null || slotName === '';
  }

  private labelForwardingSlots(): HTMLSlotElement[] {
    return Array.from(this.querySelectorAll<HTMLSlotElement>('slot')).filter((slot) => {
      let top: Node = slot;
      let parent = parentNodeOf(top);
      while (parent && parent !== this) parent = parentNodeOf((top = parent));
      return parent === this && this.isDeclarativeLabelNode(top);
    });
  }

  private get slottedLabelText(): string {
    return composedAccessibilityText(this.declarativeLabelRoots(), {
      requireRendered: false,
      shouldPruneNode: (node) => {
        if (this.contains(node)) return false;
        const target = nodeTypeOf(node) === 1 ? node as Element : parentElementOf(node);
        return target === null || !isAccessibilityVisible(target);
      },
      ancestorBoundary: this,
      skipRootAncestorValidation: true,
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private declarativeLabelRoots(): Node[] {
    const childNodes = (this as unknown as { childNodes?: NodeListOf<ChildNode> }).childNodes;
    if (!childNodes) return [];
    return Array.from(childNodes).filter((node) => this.isDeclarativeLabelNode(node));
  }

  private declarativeLabelNodes(): Node[] {
    const renderRoot = this.renderRoot as ParentNode | undefined;
    if (!renderRoot) return [];
    const slot = renderRoot.querySelector<HTMLSlotElement>('slot:not([name])');
    if (slot) return slot.assignedNodes({ flatten: true });
    return this.declarativeLabelRoots().flatMap((node) => {
      if (node.nodeType !== 1 || (node as Element).localName !== 'slot') return [node];
      const forwardingSlot = node as HTMLSlotElement;
      return forwardingSlot.assignedNodes().length > 0
        ? forwardingSlot.assignedNodes({ flatten: true })
        : Array.from(forwardingSlot.childNodes);
    });
  }

  /** Whether the default slot has real label content — any element that is not a nested item, or a
   *  non-whitespace text node. Read straight off the light DOM rather than from `slotchange` so the
   *  very first render already knows, instead of flashing the `label` fallback under slotted text.
   *  Indentation whitespace around nested items does not count, which is why the fallback still
   *  renders for the (extremely common) `<lr-tree-item label="…">` + nested-children shape. */
  private get hasSlottedLabel(): boolean {
    this.labelNodes = this.declarativeLabelNodes().filter((node) => nodeTypeOf(node) !== 8);
    return hasRealContent(this.labelNodes);
  }

  /** What the label consisted of at the last update, without comments, which no slot assigns. */
  private labelNodes: readonly Node[] = [];

  /** Whether the row can be taller than one line with its controls: a description wraps, and an
   *  element in the label brings its own height. */
  private get hasOwnHeight(): boolean {
    return this.item ? Boolean(this.item.description) : this.labelNodes.some((node) => nodeTypeOf(node) === 1);
  }

  /** Moves nested `<lr-tree-item>` children onto the `children` slot so the default slot can stay
   *  the label, the way the upstream markup this mirrors expects. Writing `slot` here rather than
   *  asking consumers to is what keeps that markup a pure tag rename (same approach as
   *  `<lr-tab-group>`'s element model), and it is idempotent, so the mutation observer that sees the
   *  write does not re-enter. */
  private assignChildSlots(): void {
    for (const child of this.children) {
      if (!this.isChildItem(child)) continue;
      if (attributeOf(child, 'slot') !== CHILDREN_SLOT) child.setAttribute('slot', CHILDREN_SLOT);
    }
  }

  /** Only a label with elements needs composed visibility and upgrade tracking. */
  private _labelTextObserver?: AccessibleTextController;
  private watchingText = false;
  /** A direct text label can gain or lose real content through character edits. A folder
   *  with just its attribute and nested items needs only direct child changes. */
  private readonly lightChildrenObserver = new OwnedMutationObserver(this, () => {
    this.assignChildSlots();
    this.syncDeclarativeLabelObservation();
    this.requestUpdate();
    if (this._loading && this.actualChildItems().length > 0) this.finishLazyLoad(this.lazyGeneration);
  });

  /** @internal */
  protected get labelTextObserver(): AccessibleTextController | undefined {
    return this._labelTextObserver ?? (!this.item && this.isConnected ? this.ensureLabelTextObserver() : undefined);
  }

  /** Whether this declarative item has any direct non-`<lr-tree-item>` element child or text
   *  node (including whitespace text whose `.data` can mutate later) that requires full
   *  accessible-text observation. */
  private hasDeclarativeContentChild(): boolean {
    const itemTag = tag('tree-item');
    for (let node = this.firstChild; node; node = node.nextSibling) {
      if (node.nodeType === 3) return true;
      if (node.nodeType === 1 && (node as Element).localName !== itemTag) return true;
    }
    return false;
  }

  private ensureLabelTextObserver(): AccessibleTextController {
    return (this._labelTextObserver ??= new AccessibleTextController(
      this,
      [],
      () => {
        this.assignChildSlots();
        this.requestUpdate();
        if (this._loading && this.actualChildItems().length > 0) this.finishLazyLoad(this.lazyGeneration);
      },
      ['slot'],
      false,
      false,
      () => this.hasDeclarativeContentChild(),
      // Nested items are no part of this item's name, and each watches its own.
      (child) => this.isChildItem(child),
    ));
  }

  private syncDeclarativeLabelObservation(): AccessibleTextController | undefined {
    if (this.item || !this.isConnected) {
      this._labelTextObserver?.setEnabled(false);
      this.lightChildrenObserver.clear();
      return;
    }
    // nodeLabel reads direct text live, without checking ancestors. There is no element
    // below this item whose visibility or slot assignment could change that text.
    const textOnly = !this.firstElementChild && !this.hasAttribute('aria-labelledby');
    if (!textOnly && this.hasDeclarativeContentChild()) {
      this.assignChildSlots();
      this.lightChildrenObserver.clear();
      const observer = this.ensureLabelTextObserver();
      observer.setEnabled(true);
      return observer;
    }
    this._labelTextObserver?.setEnabled(false);
    if (!this.lightChildrenObserver.active || this.watchingText !== textOnly) {
      this.watchingText = textOnly;
      this.lightChildrenObserver.observe(this, textOnly
        ? { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['slot', 'aria-labelledby'] }
        : { childList: true });
    }
    return undefined;
  }

  private handleLabelSlotChange = (event: Event): void => {
    if (this.item) return;
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    if (target.getRootNode() === this.renderRoot) {
      // The event of the first render reports what that render already read and observes.
      if (sameNodes((target as HTMLSlotElement).assignedNodes({ flatten: true }), this.labelNodes)) return;
    } else if (!changesForwardedSlot(event, this.labelForwardingSlots())) return;
    this.syncDeclarativeLabelObservation()?.bind();
    this.requestUpdate();
  };

  /** `hasSlottedLabel` and the declarative model's own `hasChildren`, sampled once per update in
   *  `willUpdate()` rather than read live from `render()`. Both answers come from the light DOM,
   *  which a server renderer cannot see at all, so a hydrating item has to reproduce the server's
   *  "no children" render first and sample one update later — see `seedFirstRenderState()`. Every
   *  later update re-samples, so they stay exactly as live as the getters they cache. */
  @state() private slottedLabel = false;
  @state() private slottedChildren = false;

  private sampleLightDomState(): void {
    if (this.item) {
      this.slottedLabel = false;
      this.slottedChildren = false;
      return;
    }
    this.slottedLabel = this.hasSlottedLabel;
    this.slottedChildren = this.hasChildren;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Nothing is observed while detached: a reconnected label or its children can be new. A lazy data row retries its request.
    if (!this.item || this.lazy) this.requestUpdate();
    this.addEventListener('slotchange', this.handleLabelSlotChange);
    this.addEventListener('focusin', this.onOwnedFocus);
  }

  override disconnectedCallback(): void {
    this.removeEventListener('slotchange', this.handleLabelSlotChange);
    this.removeEventListener('focusin', this.onOwnedFocus);
    this.lightChildrenObserver.clear();
    // A windowed row scrolled out of the viewport is still live in its tree and keeps pending bulk after-events.
    if (!this.ownerContext.rowHost?.current(this)) this.lifecycleGeneration++;
    this.cancelLifecycleTimer();
    // A press interrupted by removal never delivers its pointerup to the detached toggle.
    this.shadowRoot?.querySelector('[part="toggle"]')?.removeAttribute('data-pressed');
    // Loading is transient request state. A reconnected item can be expanded again to issue a
    // fresh generation, but a response to the detached request must never expand it later.
    // A row that only left the window of its tree keeps its request.
    if (!this._loading || !this.ownerContext.rowHost?.current(this)) {
      if (this._loading && !this.expansionOwner) this.setExpanded(false);
      this.cancelLazyLoad(false);
    }
    this._collapsing = false;
    super.disconnectedCallback();
  }

  private onOwnedFocus = (event: FocusEvent): void => {
    if (event.composedPath()[0] === this && activeFocusFromHost(this) === this) {
      this.ownerContext.focusOwner?.(this);
    }
  };

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.lightChildrenObserver.clear();
    this._labelTextObserver?.adopted();
    this.cancelLifecycleTimer();
  }

  /** A row of a windowed tree renders only while it is attached. */
  protected override shouldUpdate(changed: PropertyValues): boolean {
    const update = super.shouldUpdate(changed);
    return update && (this.isConnected || !this.ownerContext.childRows);
  }

  protected override performUpdate(): void {
    this.performing = true;
    try { super.performUpdate(); } finally { this.performing = false; }
  }

  /** @internal */
  [TREE_ITEM_FLUSH](): void {
    if (this.isUpdatePending && !this.performing && this.isConnected && !this.hydratingRender && !this.hasAttribute('defer-hydration')) {
      this.performUpdate();
    }
  }

  /** @internal */
  [TREE_ITEM_RELEASE](): void {
    if (this.hasUpdated && !this.isConnected) renderTemplate(nothing, this.renderRoot, this.renderOptions);
  }

  /** @internal */
  [TREE_ITEM_CANCEL_REQUEST](): void {
    this.cancelLazyLoad(false);
  }

  /** @internal */
  [TREE_ITEM_SYNC_EXPANDED](expanded: boolean): void {
    this.followedItem = this.item;
    if (this.setExpanded(expanded)) this.endLifecycle();
  }

  /** @internal */
  [TREE_ITEM_HISTORY](): TreeItemHistory {
    return { toggles: this.commitGeneration, changes: this.lifecycleGeneration };
  }

  private actualChildItems(): LyraTreeItem[] {
    return this.childItems();
  }

  /** Read-only: `true` when the item has children to disclose -- a lazy item, a data-model `item` with `children`, or declarative child items. Always `false` past the maximum render depth. */
  get hasChildren(): boolean {
    const context = this.ownerContext;
    if (context.depth >= TREE_MAX_RENDER_DEPTH) return false;
    // `item` is required in the data model (`<lr-tree>` always assigns it), but a bare
    // `document.createElement('lr-tree-item')` reaches the first update with it unset — fall through
    // to the declarative model's own children instead of throwing mid-lifecycle.
    if (!this.item) return this.lazy || this.childItems().length > 0;
    return Boolean(this.lazy || (this.item.children?.length && !context.ancestry.includes(this.item)));
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.item) {
      // A server parent cannot reach its nested items, so each one takes its slot itself.
      if (typeof Node === 'undefined' && isServerChildOf(this, tag('tree-item'))) this.setAttribute('slot', CHILDREN_SLOT);
      // Runs before render so a nested child is never briefly painted inside [part="label"].
      // Doing this during connection can recursively flush descendant connection reactions.
      this.assignChildSlots();
      const observer = this.syncDeclarativeLabelObservation();
      // Nothing between here and the end of the first render changes what was just bound.
      if (observer && (!this.hasUpdated || (changed.size > 0 && [...changed.keys()].every(key =>
        key === 'selected' || key === 'expanded' || key === 'disabled' || key === '_loading' || key === '_collapsing',
      )))) observer.preserveBindingForNextUpdate();
      if (this.hasUpdated) this.sampleLightDomState();
      else this.seedFirstRenderState(() => this.sampleLightDomState());
    } else {
      this.slottedLabel = false;
      this.slottedChildren = false;
    }
    this.syncDataExpansion(changed);
    // A same-id data refresh deliberately reuses this element and its disclosure state. Once the
    // refreshed item becomes disabled, though, the owning tree removes this entire subtree from
    // keyboard navigation. Collapse immediately so enabled descendants cannot remain visibly
    // stranded outside that navigation walk. Same for a declarative item disabled in place.
    if ((changed.has('item') || changed.has('disabled')) && this.isDisabled && this.expanded) {
      this.expanded = false;
    }
    if ((changed.has('item') || changed.has('disabled')) && this.isDisabled && this._loading) {
      this.cancelLazyLoad(true);
    }
    if (changed.has('lazy') && this._loading && !this.lazy) {
      this.finishLazyLoad(this.lazyGeneration, this.actualChildItems().length > 0);
    }
    // An authored lazy request makes this row busy in the same render. Detached rows retry on reconnect.
    if (this.isConnected && this.item && this.ownerContext.expansionVisible &&
      this.expansionOwner?.read(this.item) === 'awaiting-children') {
      this.expand();
    }
    const context = this.ownerContext;
    syncElementAttr(this, 'role', 'treeitem');
    syncElementAttr(this, 'aria-level', String(context.depth + 1));
    syncElementAttr(this, 'aria-setsize', String(context.setSize));
    syncElementAttr(this, 'aria-posinset', String(context.posInSet));
    syncElementAttr(this, 'aria-expanded', this.hasChildren ? String(this.expanded) : null);
    // Guarded writes inside syncItemAriaLabel() distinguish the component's reflected data label
    // from an author's host override and avoid a self-triggering MutationObserver loop.
    this.syncItemAriaLabel();
    // One semantic owner per row. Multiple selection exposes checked/mixed state on this treeitem;
    // its checkbox-shaped visual is decorative. Single selection uses aria-selected instead.
    if (this.multipleSelection) {
      syncElementAttr(this, 'aria-checked', context.indeterminate ? 'mixed' : String(this.selected));
      syncElementAttr(this, 'aria-selected', null);
    } else {
      syncElementAttr(this, 'aria-checked', null);
      // A bare data-model item keeps the prior tri-state contract: omitted item.selected means the
      // standalone element does not express selection. An owning tree always manages selection, so
      // every treeitem then renders an explicit true/false value as stateful ARIA requires.
      const selectedIsExpressed = context.ownsSelection || !this.item || this.item.selected !== undefined;
      syncElementAttr(this, 'aria-selected', selectedIsExpressed ? String(this.selected) : null);
    }
    syncElementAttr(this, 'aria-disabled', String(this.isDisabled));
    syncElementAttr(this, 'aria-busy', this._loading ? 'true' : null);
    const nextTabIndex = !this.isDisabled && this.nodeId === (context.activeNodeId ? context.activeNodeId() : context.activeId) ? 0 : -1;
    // Compare the reflected attribute rather than .tabIndex (which reads -1 even when absent and unfocusable).
    syncElementAttr(this, 'tabindex', String(nextTabIndex));
    const disabled = this.isDisabled;
    const expanded = this.expanded;
    const indeterminate = context.indeterminate;
    const selected = this.selected;
    const nextStates =
      (disabled ? 1 : 0) |
      (expanded ? 2 : 0) |
      (indeterminate ? 4 : 0) |
      (selected ? 8 : 0);
    const prevStates = this.lastCustomStates;
    if (nextStates !== prevStates) {
      this.lastCustomStates = nextStates;
      if ((nextStates & 1) !== (prevStates & 1)) setCustomState(this.itemInternals, 'disabled', disabled);
      if ((nextStates & 2) !== (prevStates & 2)) setCustomState(this.itemInternals, 'expanded', expanded);
      if ((nextStates & 4) !== (prevStates & 4)) setCustomState(this.itemInternals, 'indeterminate', indeterminate);
      if ((nextStates & 8) !== (prevStates & 8)) setCustomState(this.itemInternals, 'selected', selected);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.isConnected) return;
    // Expanding (by any route, including a direct `expanded` write) or a refreshed `item` renders
    // new child rows that start without hierarchy context. The owning tree supplies it.
    const { childRows, syncOwner } = this.ownerContext;
    if (!childRows && (changed.has('expanded') || changed.has('item'))) {
      syncOwner?.(changed.has('expanded') && !this.expanded ? this : undefined, !this.item && !changed.has('item'));
    }
  }

  private syncDataExpansion(changed: PropertyValues): void {
    const item = this.item;
    const owner = item ? treeItemDataExpansion(this) : undefined;
    const ownerChanged = owner !== this.expansionOwner;
    this.expansionOwner = owner;
    if (!item || !owner || (!changed.has('item') && !ownerChanged)) return;
    this.followedItem = item;
    const state = owner.read(item);
    if (state !== undefined && this.setExpanded(state === 'open')) {
      // Author changes and remounts are state restoration, with no user action or motion event.
      this.endLifecycle();
      if (!this.expanded) this.ownerContext.syncOwner?.(this);
    }
  }

  /** Takes over the disclosure of data that reached the tree but not this item, for an action that
   *  would find its work done otherwise. Returns whether there was such data. */
  private followData(): boolean {
    const owner = this.item && treeItemDataExpansion(this);
    const current = owner?.current(this.item!);
    if (!current || current === this.followedItem) return false;
    this.followedItem = current;
    if (this.setExpanded(owner!.read(current) === 'open')) this.endLifecycle();
    return true;
  }

  /** Expand this node (no-op if already expanded, disabled, loading, or a leaf). */
  expand(): void {
    if (this._expanded) this.followData();
    if (this.isDisabled || this._loading || this.expanded || !this.hasChildren) return;
    // Loaded children in either model satisfy a lazy branch; only an empty one requests more.
    const hasLoadedChildren = this.item ? Boolean(this.item.children?.length) : this.actualChildItems().length > 0;
    if (this.lazy && !hasLoadedChildren) {
      this.beginLazyLoad();
      return;
    }
    this.commitExpanded(true);
  }

  private commitExpanded(expanded: boolean): void {
    if (this.expanded === expanded) return;
    const bulkMotion = treeItemBulkMotion(this);
    const commit = ++this.commitGeneration;
    const generation = ++this.lifecycleGeneration;
    this.cancelLifecycleTimer();
    this._collapsing = !expanded && !bulkMotion?.reduced && !this.ownerContext.childRows;
    // Not through the public setter, which would end the lifecycle this toggle is starting.
    this.setExpanded(expanded);
    this.rememberExpansion(expanded);
    this.emit(expanded ? 'lr-expand' : 'lr-collapse', { item: this });
    // A nested toggle from a listener reports itself; a direct write still gets this report, but
    // it has ended the motion, so no after-event follows (the lifecycle generation moved on).
    if (commit !== this.commitGeneration) return;
    this.emit('lr-node-toggle', { nodeId: this.nodeId, expanded: this.expanded });
    if (generation === this.lifecycleGeneration && this.expanded === expanded) {
      this.scheduleAfterEvent(expanded, generation, bulkMotion);
    }
  }

  private beginLazyLoad(): void {
    if (this._loading || this.isDisabled) return;
    this._loading = true;
    const generation = ++this.lazyGeneration;
    this.emit('lr-lazy-change', { item: this, loading: true });
    if (this._loading && generation === this.lazyGeneration) {
      this.emit('lr-lazy-load', { item: this, generation });
    }
  }

  private finishLazyLoad(generation: number, hasResolvedChildren = this.actualChildItems().length > 0): void {
    if (!this._loading || generation !== this.lazyGeneration) return;
    this._loading = false;
    this.emit('lr-lazy-change', { item: this, loading: false });
    if (!this.live || this.isDisabled || generation !== this.lazyGeneration || !hasResolvedChildren) return;
    this.commitExpanded(true);
  }

  private cancelLazyLoad(emitChange: boolean): void {
    this.lazyGeneration++;
    if (!this._loading) return;
    this._loading = false;
    if (emitChange) this.emit('lr-lazy-change', { item: this, loading: false });
  }

  private scheduleAfterEvent(
    expanded: boolean,
    generation: number,
    bulkMotion?: TreeItemBulkMotion,
  ): void {
    const owner = this.ownerDocument.defaultView;
    if (!owner) return;
    const isCurrent = (): boolean =>
      generation === this.lifecycleGeneration &&
      this.live &&
      this.expanded === expanded &&
      this.ownerDocument.defaultView === owner;
    const report = (): void => {
      treeItemMotions.delete(this);
      this.emit(expanded ? 'lr-after-expand' : 'lr-after-collapse', { item: this });
    };
    treeItemMotions.set(this, { expanded, pending: isCurrent, end: () => this.endLifecycle(), report });
    const finish = (): void => {
      this.cancelLifecycleTimer();
      if (!isCurrent()) return;
      if (!expanded && this._collapsing) {
        this._collapsing = false;
        void this.updateComplete.then(() => {
          if (
            generation === this.lifecycleGeneration &&
            this.isConnected &&
            !this.expanded &&
            !this._collapsing &&
            this.ownerDocument.defaultView === owner
          ) {
            report();
          }
        });
        return;
      }
      report();
    };
    const applyMotion = (animationNode: HTMLElement | null, style: TreeBulkMotionStyle | null): void => {
      if (!animationNode || !style || style.duration === 0 || style.animationName === 'none') {
        finish();
        return;
      }
      const listener = (event: AnimationEvent): void => {
        if (event.target !== animationNode) return;
        finish();
      };
      animationNode.addEventListener('animationend', listener);
      this.lifecycleAnimation = { node: animationNode, listener };
      this.lifecycleTimer.schedule(style.duration, finish);
    };

    // Child rows of a windowed tree are not inside this item, so there is no motion to wait for.
    // A bulk call still defers the after-event until its loop ends, matching the nested form.
    if (this.ownerContext.childRows) {
      if (bulkMotion?.batch) {
        const rowHost = this.ownerContext.rowHost;
        const item = this.item;
        const expansion = treeItemDataExpansion(this);
        bulkMotion.batch.pending.push({
          read: () => null,
          apply: () => {
            this.cancelLifecycleTimer();
            if (
              generation !== this.lifecycleGeneration ||
              this.expanded !== expanded ||
              this.ownerDocument.defaultView !== owner ||
              !(this.isConnected || rowHost?.element.isConnected)
            ) {
              return;
            }
            const state = item && expansion ? expansion.read(item) : undefined;
            if (item && expansion && (state === undefined || (state === 'open') !== expanded)) return;
            treeItemMotions.delete(this);
            const eventName = expanded ? 'lr-after-expand' : 'lr-after-collapse';
            if (this.isConnected || this.unmountedHost) this.emit(eventName, { item: this });
            else rowHost?.emitAfter(eventName, { item: this });
          },
        });
      } else {
        finish();
      }
      return;
    }
    if (bulkMotion?.batch) {
      if (bulkMotion.reduced) {
        bulkMotion.batch.pending.push({ read: () => null, apply: finish });
        return;
      }
      const unstyled = !this.hasAttribute('style') && !this.hasAttribute('data-lr-motion');
      const unstyledDataItem = Boolean(this.item && unstyled);
      const unstyledDeclarative = Boolean(!this.item && unstyled && !this.hasAttribute('class'));
      bulkMotion.batch.pending.push({
        usePrecomputed: unstyledDataItem,
        bulkInstantEligible: unstyledDataItem || unstyledDeclarative,
        read: () => {
          if (!isCurrent()) return null;
          const animationNode = this.renderRoot.querySelector<HTMLElement>('[part="children"]');
          if (!animationNode) return null;
          const motionStyle = owner.getComputedStyle(animationNode);
          return {
            duration: this.motionDuration(expanded, motionStyle),
            animationName: motionStyle.animationName,
          };
        },
        apply: (style) => {
          if (!isCurrent()) return;
          if (!style || style.duration === 0 || style.animationName === 'none') {
            finish();
            return;
          }
          const animationNode = this.renderRoot.querySelector<HTMLElement>('[part="children"]');
          applyMotion(animationNode, style);
        },
      });
      return;
    }

    const reducedMotion = bulkMotion?.reduced;
    void this.updateComplete.then(() => {
      if (!isCurrent()) return;
      const animationNode = this.renderRoot.querySelector<HTMLElement>('[part="children"]');
      if (!animationNode || (reducedMotion ?? prefersReducedMotion(this))) {
        finish();
        return;
      }
      const motionStyle = owner.getComputedStyle(animationNode);
      applyMotion(animationNode, {
        duration: this.motionDuration(expanded, motionStyle),
        animationName: motionStyle.animationName,
      });
    });
  }

  private cancelLifecycleTimer(): void {
    const animation = this.lifecycleAnimation;
    if (animation) {
      this.lifecycleAnimation = undefined;
      animation.node.removeEventListener('animationend', animation.listener);
    }
    this.lifecycleTimer.cancel();
  }

  private motionDuration(expanded: boolean, style: CSSStyleDeclaration): number {
    const property = expanded ? '--show-duration' : '--hide-duration';
    const raw = style.getPropertyValue(property).trim() || style.getPropertyValue('--lr-duration-base').trim();
    return finiteDuration(parseCssTimeToken(raw)?.ms ?? 0, 0);
  }

  /** Collapse this branch or cancel its pending lazy expansion. */
  collapse(): void {
    this.cancelLazyLoad(true);
    if (!this._expanded) this.followData();
    if (this.item) treeItemDataExpansion(this)?.write(this.item, false);
    if (this.isDisabled || !this.hasChildren || !this.expanded) return;
    this.commitExpanded(false);
  }

  /**
   * Fire this item's primary "select" action (Enter/Space, or clicking
   * anywhere in the row). Emits *before* calling `.focus()`: `<lr-tree>`'s
   * `onNodeSelect` listener for `lr-node-select` runs synchronously
   * (native `dispatchEvent` is sync) and updates `activeId`, which sets
   * `tabIndex = 0` on this node -- calling
   * `.focus()` after that emit, rather than before, means real DOM focus
   * lands correctly the very first time a previously-inactive node is
   * clicked, not one render late.
   */
  select(): void {
    if (this.isDisabled) return;
    const host = this.unmountedHost;
    const retainsFocus = captureFocusContinuity(host?.element ?? this);
    this.emit('lr-node-select', { nodeId: this.nodeId });
    if (!retainsFocus()) return;
    if (host) host.focus(this);
    else this.focus();
  }

  /** @internal Distinguish an explicit native blur from focus lost while moving a row. */
  override blur(): void {
    if (activeFocusFromHost(this) === this) this.ownerContext.focusOwner?.(this, false);
    super.blur();
  }

  /** Activates the same row-selection path as a pointer click, with disabled gating. */
  override click(): void {
    if (this.isDisabled) return;
    const row = this.hasUpdated ? this.renderRoot.querySelector<HTMLElement>('[part="row"]') : null;
    if (row) row.click();
    else this.select();
  }

  /** @internal Awaits this item's own render without waiting for newly mounted descendants. */
  [TREE_ITEM_OWN_UPDATE_COMPLETE](): Promise<boolean> {
    return super.getUpdateComplete();
  }

  /** See `cascadeUpdateComplete` and the matching override on `<lr-tree>`. */
  protected override async getUpdateComplete(): Promise<boolean> {
    // Lit starts updating at the first connection, which an unmounted row may never have had.
    if (!this.hasUpdated && this.unmountedHost) return true;
    const result = await super.getUpdateComplete();
    const context = this.ownerContext;
    if (
      context.ownsSelection &&
      !context.childRows &&
      context.depth < TREE_MAX_RENDER_DEPTH &&
      (!this.item || ((this.expanded || this._collapsing) && Boolean(this.item.children?.length)))
    ) {
      const children = this.childItems();
      if (children.length > 0) await cascadeUpdateComplete(children);
    }
    return result;
  }

  /**
   * A `<button>` is a real focusable click target even with
   * `tabindex="-1" aria-hidden="true"` -- only *sequential* (Tab-key)
   * navigation honors `tabindex="-1"`, a mouse click does not. Left
   * unguarded, clicking this toggle parks real DOM focus on this hidden,
   * non-treeitem button instead of the host, which is both an a11y dead end
   * and invisible to `:host(:focus-visible)`'s ring. `preventDefault()` on
   * `mousedown` blocks that default focus move; focusing the host instead
   * keeps focus on the actual `role="treeitem"` element the row represents.
   */
  private onToggleMouseDown = (e: MouseEvent): void => {
    e.preventDefault();
    // Only the primary button activates the toggle, so only it moves focus to this row.
    if (e.button !== 0 || this.isDisabled) return;
    this.focus();
  };

  /** Firefox suppresses native `:active` when the mousedown default is prevented above. Only a
   *  primary press that can toggle paints the pressed state or captures the pointer. */
  private onTogglePointerDown = (event: PointerEvent): void => {
    const toggle = event.currentTarget as HTMLElement | null;
    if (toggle?.nodeType !== 1 || !event.isPrimary || event.button !== 0 || this.isDisabled || this._loading) return;
    toggle.setAttribute('data-pressed', '');
    capturePointer(toggle, event.pointerId);
  };

  private onTogglePointerEnd = (event: PointerEvent): void => {
    const toggle = event.currentTarget as HTMLElement;
    toggle.removeAttribute('data-pressed');
    releasePointer(toggle, event.pointerId);
  };

  /** A click on a control inside the label (a button, a link) is that control's, not a row
   *  selection. */
  private onRowClick = (event: MouseEvent): void => {
    const row = event.currentTarget;
    if (fromInteractiveDescendant(event, (target) => target === row)) return;
    this.select();
  };

  private get multipleSelection(): boolean {
    const selection = this.drawnContext.selection;
    return selection === 'multiple' || selection === 'leaf-multiple';
  }

  private itemPartNames(): string {
    return [
      'item',
      this.isDisabled ? 'item--disabled' : '',
      this.expanded ? 'item--expanded' : '',
      this.drawnContext.indeterminate ? 'item--indeterminate' : '',
      this.selected ? 'item--selected' : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** Clones of the owning tree's disclosure icons, reused while their source markup is unchanged so
   *  an ordinary re-render does not replace the icon's DOM. */
  private readonly inheritedIconClones = new WeakMap<Element, { markup: string; clone: Element }>();

  private inheritedIcon(source: Element | null): Node | typeof nothing {
    if (!source) return nothing;
    const markup = source.outerHTML;
    const cached = this.inheritedIconClones.get(source);
    if (cached?.markup === markup) return cached.clone;
    const clone = source.cloneNode(true) as Element;
    clone.removeAttribute('slot');
    clone.removeAttribute('id');
    clone.setAttribute('aria-hidden', 'true');
    this.inheritedIconClones.set(source, { markup, clone });
    return clone;
  }

  /** Whether the current disclosure state shows the built-in chevron, which alone is mirrored
   *  under RTL; author icons keep their drawn orientation. */
  private showsBuiltInChevron(): boolean {
    if (this._loading || !this.drawnHasChildren) return false;
    if (this.hydratingRender) return true;
    const slotName = this.expanded ? 'expand-icon' : 'collapse-icon';
    for (const child of this.children) if (attributeOf(child, 'slot') === slotName) return false;
    const context = this.ownerContext;
    return !(this.expanded ? context.expandIcon : context.collapseIcon);
  }

  private renderDisclosureIcon(): TemplateResult {
    const slotName = this.expanded ? 'expand-icon' : 'collapse-icon';
    const context = this.drawnContext;
    const inherited = this.inheritedIcon(this.expanded ? context.expandIcon : context.collapseIcon);
    return html`<slot name=${slotName}>${inherited === nothing ? chevronIcon() : inherited}</slot>`;
  }

  private renderSpinner(): TemplateResult {
    return html`<span part="spinner" aria-hidden="true"><span part="spinner__base spinner__spinner"></span></span>`;
  }

  private onToggleClick = (e: Event): void => {
    e.stopPropagation();
    // A toggle activated without a preceding mousedown (a scripted or assistive click)
    // still acts on this row, so focus it as the mousedown path does.
    if (!this.isDisabled) this.focus();
    this.expanded ? this.collapse() : this.expand();
  };

  private onCheckboxClick = (event: Event): void => {
    event.stopPropagation();
    this.select();
  };

  private renderCheckbox(): TemplateResult | typeof nothing {
    if (!this.multipleSelection) return nothing;
    const controlParts = [
      'checkbox__control',
      this.selected ? 'checkbox__control--checked' : '',
      this.indeterminate ? 'checkbox__control--indeterminate' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return html`
      <span
        part="checkbox"
        aria-hidden="true"
        @click=${this.onCheckboxClick}
      >
        <span part="checkbox__base checkbox__checkbox">
          <span part=${controlParts}>
            <span part="checkbox__checked-icon" aria-hidden="true">${checkIcon()}</span>
            <span part="checkbox__indeterminate-icon" aria-hidden="true">${minusIcon()}</span>
          </span>
        </span>
      </span>
    `;
  }

  /** The row itself, shared by both child models — same disclosure toggle, hit area, indent
   *  plumbing and click-to-select behavior either way. `icon`/`description`/`badges` only ever
   *  come from the data model; the declarative one passes `nothing` for all three. */
  private renderRow(content: { icon: unknown; label: unknown; description: unknown; badges: unknown }): TemplateResult {
    const hasChildren = this.drawnHasChildren;
    return html`
      <div part="row" style=${styleMap(depthStyleMap(this.drawnContext.depth))} @click=${this.onRowClick}
        ?data-own-height=${this.hasOwnHeight}>
        <span part="indentation" aria-hidden="true"></span>
        ${// hit-area-exempt: the compact toggle below may be 24px; it keeps the shared icon-button minimum
          // when hover is unavailable or the pointer is coarse.
          this.drawnContext.pointerReorderable && !this.isDisabled
          ? html`<span part="reorder-handle" aria-hidden="true">${gripIcon()}</span>` : nothing}
        <span part="expand-button">
          <button
            part="toggle"
            type="button"
            tabindex="-1"
            aria-hidden="true"
            ?disabled=${this.isDisabled || this._loading}
            ?hidden=${!hasChildren}
            ?data-chevron=${this.showsBuiltInChevron()}
            @pointerdown=${hasChildren ? this.onTogglePointerDown : nothing}
            @pointerup=${hasChildren ? this.onTogglePointerEnd : nothing}
            @pointercancel=${hasChildren ? this.onTogglePointerEnd : nothing}
            @lostpointercapture=${hasChildren ? this.onTogglePointerEnd : nothing}
            @mousedown=${hasChildren ? this.onToggleMouseDown : nothing}
            @click=${hasChildren ? this.onToggleClick : nothing}
          >
            ${this._loading ? this.renderSpinner() : hasChildren ? this.renderDisclosureIcon() : nothing}
          </button>
        </span>
        ${this.renderCheckbox()} ${content.icon}
        <span part="content">
          <span part="checkbox__label">
            <span part="label">${content.label}</span>
            ${content.description}
          </span>
        </span>
        ${content.badges}
      </div>
    `;
  }

  override render(): TemplateResult {
    const item = this.item;
    const context = this.drawnContext;
    // No item: the declarative model. The default slot carries the label (the `label` attribute is
    // the fallback when nothing is slotted), and nested `<lr-tree-item>` children — moved onto the
    // `children` slot by `assignChildSlots()` — render themselves inside this node's own
    // `role="group"`, which is what makes a mechanically renamed `wa-tree-item`/`sl-tree-item`
    // subtree render at all.
    if (!item) {
      // Until the light DOM is known, a `label` stands for itself and its absence for a slotted one.
      const labelSlot = this.slottedLabel || (!this.label && this.renderSlotPresence(false));
      return html`<div part="base tree-item">
        <div part=${this.itemPartNames()}>
          ${this.renderRow({
            icon: nothing,
            label: labelSlot ? html`<slot @slotchange=${this.handleLabelSlotChange}></slot>` : this.label,
            description: nothing,
            badges: nothing,
          })}
        </div>
        ${(this.expanded || this._collapsing) && this.renderSlotPresence(this.slottedChildren)
          ? html`<div part="group" role="group">
              <div part="children" ?data-collapsing=${this._collapsing}><slot name=${CHILDREN_SLOT}></slot></div>
            </div>`
          : nothing}
      </div>`;
    }
    const renderChildren =
      !context.childRows &&
      !this.isDisabled &&
      context.depth < TREE_MAX_RENDER_DEPTH &&
      Boolean(item.children?.length) &&
      !context.ancestry.includes(item) &&
      (this.expanded || this._collapsing);
    const expansion = context.dataExpansion;
    const childAncestry = renderChildren && context.ownsSelection ? [...context.ancestry, item] : undefined;
    const declaredCount = renderChildren && context.ownsSelection
      ? (context.dataPath !== undefined ? context.declaredChildCount?.(context.dataPath) : undefined) ??
        item.children!.length
      : 0;
    const childExpansionVisible = Boolean(context.expansionVisible && this.expanded && !this.isDisabled);
    return html`<div part="base tree-item">
      <div part=${this.itemPartNames()}>
        ${this.renderRow({
          icon: item.icon != null ? html`<span part="icon" aria-hidden="true">${item.icon}</span>` : nothing,
          label: item.label,
          description: item.description ? html`<span part="description">${item.description}</span>` : nothing,
          badges: item.badges?.length
            ? item.badges.map(
                (b) => html`<span
                    part="badge"
                    data-tone=${b.tone ?? nothing}
                    role=${normalizeLabel(b.label) ? 'img' : nothing}
                    aria-label=${normalizeLabel(b.label) ?? nothing}
                  >${b.text}</span
                >`
              )
            : nothing,
        })}
      </div>
      ${renderChildren
        ? html`<div part="group" role="group">
            <div part="children" ?data-collapsing=${this._collapsing}>
              ${childAncestry
                ? repeat(
                    item.children!,
                    // An id that left the data and came back stands for another branch.
                    (child) => expansion?.stayOfData(child) ?? child.id,
                    (child, index) => html`<lr-tree-item
                      ${applyTreeItemOwnerContext(
                        childTreeItemOwnerContext(context, childAncestry, declaredCount, index, childExpansionVisible),
                      )}
                      exportparts=${TREE_ITEM_EXPORT_PARTS}
                      .item=${child}
                    ></lr-tree-item>`,
                  )
                : repeat(
                    this.keyedChildren(item.children!),
                    (entry) => entry.key,
                    ({ child }) => html`<lr-tree-item
                      exportparts=${TREE_ITEM_EXPORT_PARTS}
                      .item=${child}
                    ></lr-tree-item>`,
                  )}
            </div>
          </div>`
        : nothing}
    </div>`;
  }

  /** Stable sibling-local reconciliation keys remain unique even when invalid input repeats an
   * id. The occurrence suffix preserves normal id-based reuse for valid data. */
  private keyedChildren(children: readonly LyraTreeNodeData[]): Array<{ child: LyraTreeNodeData; key: string }> {
    const occurrences = new Map<string, number>();
    return children.map((child) => {
      const occurrence = occurrences.get(child.id) ?? 0;
      occurrences.set(child.id, occurrence + 1);
      return { child, key: `${child.id}\u0000${occurrence}` };
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tree-item': LyraTreeItem;
  }
}
