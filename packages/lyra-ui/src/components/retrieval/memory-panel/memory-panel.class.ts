export type {} from '../provenance-panel/provenance-panel.class.js';
export type {} from '../../agent-tools/confirm-bar/confirm-bar.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { LYRA_SIZE_VALUES, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import {
  getOwnDataDescriptor,
  hasUnsafeOwnDescriptor,
  ownDataDescriptorValue,
  projectFrozenRows,
} from '../../../internal/data-descriptors.js';
import { nextId } from '../../../internal/a11y.js';
import { isRovingTargetAvailable, resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import type {
  LyraProvenance,
  LyraProvenancePanelDisclosureDetail,
  LyraProvenancePanelEventMap,
} from '../provenance-panel/provenance-panel.class.js';
import type { LyraChunk } from '../chunk-inspector/chunk-inspector.class.js';
import type { ConfirmBarVariant, LyraConfirmBar } from '../../agent-tools/confirm-bar/confirm-bar.class.js';
import { styles } from './memory-panel.styles.js';
import {
  retrievalSemanticLabel,
  retrievalSemanticRole,
} from '../retrieval-semantic-owner.js';
import { applyComposedFocusRepair, captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { DEFAULT_SCORE_THRESHOLDS, resolveScoreTiers, type LyraScoreThresholds } from '../../../internal/score-tiers.js';
import { boundedAccessibleContext, labelWithVisibleText } from '../../../internal/accessible-name.js';
import { collapseWhitespaceAndSoftHyphen } from '../../../internal/text-selection.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_citationHighConfidence, LYRA_DEFAULT_citationLowConfidence, LYRA_DEFAULT_citationMediumConfidence, LYRA_DEFAULT_memoryPanelAdd, LYRA_DEFAULT_memoryPanelAddPosition, LYRA_DEFAULT_memoryPanelAddWithContext, LYRA_DEFAULT_memoryPanelConfirmAddHeading, LYRA_DEFAULT_memoryPanelConfirmForgetBody, LYRA_DEFAULT_memoryPanelConfirmForgetHeading, LYRA_DEFAULT_memoryPanelConfirmRemoveHeading, LYRA_DEFAULT_memoryPanelForgetAll, LYRA_DEFAULT_memoryPanelItemsLimit, LYRA_DEFAULT_memoryPanelLabel, LYRA_DEFAULT_memoryPanelLongTermHeading, LYRA_DEFAULT_memoryPanelShortTermHeading, LYRA_DEFAULT_retrievalShowLessWithContext, LYRA_DEFAULT_retrievalShowMoreWithContext, LYRA_DEFAULT_showMore } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_noData, LYRA_DEFAULT_remove, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_showLess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const MEMORY_PANEL_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const MEMORY_PANEL_FRAME = literalSetConverter<LyraFrame>(['card', 'plain'], 'card');


export type { LyraScoreThresholds } from '../../../internal/score-tiers.js';
/**
 * One item held in a memory panel's short-term or long-term list. `provenance` reuses
 * `lr-provenance-panel`'s own `LyraProvenance` shape verbatim -- assigning `item.provenance` onto
 * that component's `provenance` property needs no adapter.
 */
export interface LyraMemoryItem {
  id: string;
  /** The memory's content, rendered as plain text. */
  text: string;
  /** 0-1 confidence that this memory is accurate/current. Omit when confidence isn't tracked for
   *  this item -- the confidence indicator is omitted entirely rather than rendering a 0%/unknown
   *  placeholder. */
  confidence?: number;
  /** What grounded this memory (entities/relationships/communities/source chunks), rendered
   *  through `lr-provenance-panel` behind a per-item disclosure toggle. Omit when this memory
   *  carries no traceable grounding -- the toggle is omitted entirely in that case. */
  provenance?: LyraProvenance;
}

type MemoryScope = 'short-term' | 'long-term';

const MAX_PROJECTED_MEMORY_ITEMS = 10_000;

/** Caps how many memory items mount as `[part="item"]` rows PER SECTION (short-term, long-term).
 *  This is a rendering budget, distinct from and much smaller than `MAX_PROJECTED_MEMORY_ITEMS` (a
 *  DoS-safety descriptor-read ceiling on the raw input, not a UI cap) -- matches the 500-row
 *  ceiling used by every other bounded list in this library (e.g. `lr-task-list`'s
 *  `MAX_RENDERED_TASKS`). */
const MAX_RENDERED_MEMORY_ITEMS = 500;

interface CanonicalMemoryItem {
  /** The admitted input is retained only for the public add-event identity. */
  readonly source: LyraMemoryItem;
  readonly id: string;
  readonly text: string;
  readonly confidence?: number;
  /** Opaque provenance is never reflected or reread after admission. */
  readonly provenance?: LyraProvenance;
}

const EMPTY_CANONICAL_MEMORIES: readonly CanonicalMemoryItem[] = Object.freeze(
  []
);

function projectMemory(value: unknown): CanonicalMemoryItem | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const textDescriptor = getOwnDataDescriptor(value, 'text');
    const confidenceDescriptor = getOwnDataDescriptor(value, 'confidence');
    const provenanceDescriptor = getOwnDataDescriptor(value, 'provenance');
    if (
      hasUnsafeOwnDescriptor([
        idDescriptor,
        textDescriptor,
        confidenceDescriptor,
        provenanceDescriptor,
      ])
    )
      return undefined;

    const id = ownDataDescriptorValue(idDescriptor);
    const text = ownDataDescriptorValue(textDescriptor);
    if (
      typeof id !== 'string' ||
      id.trim().length === 0 ||
      typeof text !== 'string' ||
      text.trim().length === 0
    )
      return undefined;

    const confidence = ownDataDescriptorValue(confidenceDescriptor);
    const provenance = ownDataDescriptorValue(provenanceDescriptor);
    return Object.freeze({
      source: value as LyraMemoryItem,
      id,
      text,
      ...(typeof confidence === 'number' && Number.isFinite(confidence)
        ? { confidence }
        : {}),
      ...(provenance === undefined
        ? {}
        : { provenance: provenance as LyraProvenance }),
    });
  } catch {
    return undefined;
  }
}

function projectMemories(value: unknown): readonly CanonicalMemoryItem[] {
  return projectFrozenRows(value, projectMemory, MAX_PROJECTED_MEMORY_ITEMS,
    EMPTY_CANONICAL_MEMORIES, (item) => item.id);
}

interface ItemPending {
  kind: 'add' | 'remove';
  item: CanonicalMemoryItem;
  scope: MemoryScope;
}

interface ForgetAllPending {
  kind: 'forget-all';
  longTerm: readonly LyraMemoryItem[];
}

type PendingAction = ItemPending | ForgetAllPending;

export interface LyraMemoryAddDetail {
  memory: LyraMemoryItem;
}

export interface LyraMemoryRemoveDetail {
  memoryId: string;
  scope: MemoryScope;
}

export interface LyraMemoryExpandDetail {
  memoryId: string;
  scope: MemoryScope;
  expanded: boolean;
}

/** The embedded provenance panel's non-disclosure events cross this host unchanged; the owning
 *  `[part="item"]` (`data-id`, `data-scope`) is on the event's `composedPath()`. */
export interface LyraMemoryPanelEventMap
  extends Omit<LyraProvenancePanelEventMap, 'lr-chunk-open' | 'lr-retrieval-disclosure-change'> {
  'lr-chunk-open': CustomEvent<
    LyraEventDetailSnapshot<{
      memoryId: string;
      scope: MemoryScope;
      chunkId: string;
      sourceId: string;
      anchor?: NonNullable<LyraChunk['anchor']>;
    }>
  >;
  'lr-add': CustomEvent<LyraEventDetailSnapshot<LyraMemoryAddDetail>>;
  'lr-remove': CustomEvent<LyraMemoryRemoveDetail>;
  'lr-forget': CustomEvent<null>;
  'lr-retrieval-disclosure-change': CustomEvent<LyraMemoryPanelDisclosureDetail>;
}

/** A memory or nested provenance disclosure, with the owning memory on every variant. */
export type LyraMemoryPanelDisclosureDetail = Readonly<{ memoryId: string; scope: MemoryScope }> &
  (Readonly<{ kind: 'memory'; expanded: boolean }> | LyraProvenancePanelDisclosureDetail);

type Tier = 'high' | 'medium' | 'low';

const CONFIRM_HEADING_KEY: Record<'add' | 'remove' | 'forget-all', string> = {
  add: 'memoryPanelConfirmAddHeading',
  remove: 'memoryPanelConfirmRemoveHeading',
  'forget-all': 'memoryPanelConfirmForgetHeading',
};

const TIER_LABEL_KEY: Record<Tier, string> = {
  high: 'citationHighConfidence',
  medium: 'citationMediumConfidence',
  low: 'citationLowConfidence',
};

const TIER_TONE: Record<Tier, 'success' | 'warning' | 'danger'> = {
  high: 'success',
  medium: 'warning',
  low: 'danger',
};

/**
 * `<lr-memory-panel>` — an agent's working memory surface: short-term context and long-term
 * memories, each item's confidence and (optional) grounding provenance, and add/remove/forget
 * actions gated behind an explicit confirmation step before anything is reported as decided.
 *
 * Composes `lr-provenance-panel` for a per-item's provenance breakdown (revealed behind a
 * disclosure toggle, only rendered when `item.provenance` is set) and `lr-confirm-bar` for every
 * add/remove/forget confirmation -- this component never re-implements a new inline-confirmation
 * pattern of its own. A memory item's confidence reuses `lr-citation-badge`'s own confidence
 * vocabulary (`citationHighConfidence`/`citationMediumConfidence`/`citationLowConfidence`), tiered
 * against `thresholds` the same way `lr-chunk-inspector` tiers a chunk's relevance score.
 *
 * `shortTerm`/`longTerm` are controlled and never mutated by this component -- approving a pending
 * action only fires the matching event; the host applies the resulting state change (adding to
 * `longTerm`, removing an item, clearing `longTerm`) and passes new arrays back down. At most one
 * confirmation is ever pending at a time: starting a new action (on the same item or a different
 * one) silently cancels whichever confirmation was already open, the same way only one row can be
 * mid-edit in a list at once.
 * If a controlled collection replacement removes the row containing focus, focus moves to the
 * closest surviving memory row, or to the stable root when no row survives.
 *
 * Focus follows the confirmation rather than being dropped: activating an action replaces the
 * button that had focus, so focus moves into the freshly rendered `lr-confirm-bar` (its Deny
 * control -- the safe action -- or the bar's own status element) instead of falling back to
 * `<body>`. Resolving or cancelling hands focus back: to the initiating action for a surviving item, to the
 * "Forget all" control for the bulk one. Escape while the confirmation holds focus cancels it
 * exactly like Deny -- no event, same focus return -- and does not propagate, so an enclosing
 * dialog or popover still sees its own Escape when no confirmation is open.
 *
 * Three distinct, non-overlapping actions: `add` promotes a short-term item into long-term memory
 * (only offered on short-term items -- long-term items are already there); `remove` deletes one
 * specific item from whichever list it's in (offered on every item); `forget` is deliberately
 * scoped to the whole long-term list at once (a single "Forget all" control in that section's
 * header, only rendered while `longTerm` is non-empty) -- a bulk, more consequential action kept
 * distinct from the per-item `remove`.
 *
 * Public collection sequences are bounded, frozen snapshots. Admitted memory source identities
 * and provenance remain opaque while descriptor-safe projections copy display and action fields
 * once; later rendering, event emission, and controlled-focus recovery never reread a source row.
 * Create a new collection and reassign it after changes; mutating the assigned array does not
 * update the view. Blank memory ids and later duplicates within each scope are ignored before
 * rendering, counts, focus recovery, confirmation state, or actions. The first item for an id
 * wins in that scope.
 *
 * At most 500 items per section render as `[part="item"]` rows; a section's list past that length
 * renders a localized `[part="limit"]` notice after that section's list rather than mounting an
 * unbounded number of rows.
 *
 * @customElement lr-memory-panel
 * @event lr-add - A pending "add to long-term memory" action was approved. `detail: { memory }` --
 * the short-term item as-is; the host decides how/whether to persist it.
 * @event lr-remove - A pending "remove" action was approved. `detail: { memoryId, scope }`.
 * @event lr-forget - The pending "forget all long-term memories" action was approved. No detail.
 * @event lr-retrieval-disclosure-change - A memory, section or chunk disclosure changed.
 *   Each variant includes `kind`, `expanded`, `memoryId`, and `scope`.
 * @event lr-entity-select - Surfaced unchanged from an expanded item's provenance panel.
 * `detail: { entityId, occurrenceIndex? }`.
 * @event lr-entity-open - Surfaced unchanged from the provenance panel. `detail: { entityId }`.
 * @event lr-drill - Surfaced unchanged from the provenance panel. `detail: { communityId }`.
 * @event lr-relation-activate - Surfaced unchanged from the provenance panel.
 * @event lr-chunk-open - A chunk of an expanded item's provenance was opened. `detail: { memoryId,
 * scope, chunkId, sourceId, anchor? }`.
 * @csspart base - The root wrapper.
 * @csspart empty - The all-empty `lr-empty` state, shown when both lists are empty.
 * @csspart section - One of the two (short-term/long-term) sections; carries `data-scope`.
 * @csspart section-header - A section's heading + (long-term only) "Forget all" control row.
 * @csspart heading - A section's visible heading text.
 * @csspart section-empty - A section's "no items" text, shown when that section's own list is empty.
 * @csspart list - A section's `role="list"` wrapper, omitted while that section is empty.
 * @csspart limit - Localized notice shown when a section's items exceed the 500-item render
 * ceiling.
 * @csspart item - One memory item row (`role="listitem"`); carries `data-id`/`data-scope` and a
 * stable `tabindex="-1"` so focus has somewhere to land after a pending confirmation on this row
 * resolves.
 * @csspart item-row - The wrapper around an item's text and confidence indicator.
 * @csspart item-text - The item's `text`.
 * @csspart confidence - The item's confidence tier text, carrying `data-tone`. Omitted when
 * `confidence` is unset.
 * @csspart expand-toggle - The provenance disclosure toggle. Omitted when `provenance` is unset.
 * @csspart item-body - The disclosure wrapper, `hidden` while collapsed; its
 * `lr-provenance-panel` is mounted only while expanded. Omitted when `provenance` is unset.
 * @csspart item-actions - The wrapper around an item's action row (or its pending `lr-confirm-bar`).
 * @csspart add-button - The short-term item's promotion action. Repeated actions include
 *   the memory text in their accessible names.
 * @csspart remove-button - The "Remove" action. Rendered on every item.
 * @csspart forget-all-button - The long-term section's bulk "Forget all" action. Only rendered
 * while `longTerm` is non-empty.
 * @csspart forget-all-confirm - The `<lr-confirm-bar>` shown in place of the "Forget all"
 *   action while that bulk confirmation is pending.
 * @cssprop [--lr-memory-panel-confidence-success-color=var(--lr-color-success)] - Text color for a
 * high-confidence item's confidence indicator.
 * @cssprop [--lr-memory-panel-confidence-warning-color=var(--lr-color-warning)] - Text color for a
 * medium-confidence item's confidence indicator.
 * @cssprop [--lr-memory-panel-confidence-danger-color=var(--lr-color-danger)] - Text color for a
 * low-confidence item's confidence indicator.
 * @cssprop [--lr-memory-panel-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the add, remove and forget-all buttons.
 * @cssprop [--lr-memory-panel-button-active-bg=color-mix(in oklab, var(--lr-memory-panel-button-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of those buttons. Defaults to the hover background mixed by the press step.
 * @cssprop [--lr-memory-panel-expand-toggle-hover-bg=transparent] - Hover background of `[part="expand-toggle"]`, beside its underline.
 * @cssprop [--lr-memory-panel-expand-toggle-active-bg=color-mix(in oklab, var(--lr-memory-panel-expand-toggle-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the expand toggle. Defaults to its hover background mixed by the press step.
 * @status stable
 * @since 4.1.0
 */
export class LyraMemoryPanel extends LyraElement<LyraMemoryPanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    citationHighConfidence: LYRA_DEFAULT_citationHighConfidence,
    citationLowConfidence: LYRA_DEFAULT_citationLowConfidence,
    citationMediumConfidence: LYRA_DEFAULT_citationMediumConfidence,
    memoryPanelAdd: LYRA_DEFAULT_memoryPanelAdd,
    memoryPanelAddPosition: LYRA_DEFAULT_memoryPanelAddPosition,
    memoryPanelAddWithContext: LYRA_DEFAULT_memoryPanelAddWithContext,
    memoryPanelConfirmAddHeading: LYRA_DEFAULT_memoryPanelConfirmAddHeading,
    memoryPanelConfirmForgetBody: LYRA_DEFAULT_memoryPanelConfirmForgetBody,
    memoryPanelConfirmForgetHeading: LYRA_DEFAULT_memoryPanelConfirmForgetHeading,
    memoryPanelConfirmRemoveHeading: LYRA_DEFAULT_memoryPanelConfirmRemoveHeading,
    memoryPanelForgetAll: LYRA_DEFAULT_memoryPanelForgetAll,
    memoryPanelItemsLimit: LYRA_DEFAULT_memoryPanelItemsLimit,
    memoryPanelLabel: LYRA_DEFAULT_memoryPanelLabel,
    memoryPanelLongTermHeading: LYRA_DEFAULT_memoryPanelLongTermHeading,
    memoryPanelShortTermHeading: LYRA_DEFAULT_memoryPanelShortTermHeading,
    noData: LYRA_DEFAULT_noData,
    remove: LYRA_DEFAULT_remove,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    retrievalShowLessWithContext: LYRA_DEFAULT_retrievalShowLessWithContext,
    retrievalShowMoreWithContext: LYRA_DEFAULT_retrievalShowMoreWithContext,
    showLess: LYRA_DEFAULT_showLess,
    showMore: LYRA_DEFAULT_showMore,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private readonly rovingActionByScope = new Map<MemoryScope, string>();

  private readonly rovingRemoveByScope = new Set<MemoryScope>();

  private onPrimaryKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    const target = event.currentTarget as HTMLButtonElement;
    const column = target.dataset['rovingColumn'];
    if (column && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const actions = target.parentElement;
      if (!actions) return;
      const row = [...actions.querySelectorAll<HTMLButtonElement>('[data-roving-column]')];
      const next = resolveListMove(event, {
        count: row.length, current: row.indexOf(target), orientation: 'horizontal',
        direction: this.effectiveDirection, wrap: false,
        isAvailable: (candidate) => Boolean(row[candidate] && isRovingTargetAvailable(row[candidate]!)),
      });
      if (next === null) return;
      event.preventDefault();
      row[next]?.focus();
      return;
    }
    const selector = column ? `[data-roving-column="${column}"]` : '[data-roving-primary]';
    const list = target.closest('[part="list"]');
    if (!list) return;
    const buttons = [...list.querySelectorAll<HTMLButtonElement>(selector)];
    const current = buttons.indexOf(target);
    const next = resolveListMove(event, {
      count: buttons.length, current, orientation: 'vertical',
      isAvailable: (candidate) => Boolean(buttons[candidate] && isRovingTargetAvailable(buttons[candidate]!)),
    });
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  private rememberRovingAction(scope: MemoryScope, itemKey: string, remove: boolean): void {
    const changed =
      this.rovingActionByScope.get(scope) !== itemKey || this.rovingRemoveByScope.has(scope) !== remove;
    if (!changed) return;
    this.rovingActionByScope.set(scope, itemKey);
    if (remove) this.rovingRemoveByScope.add(scope);
    else this.rovingRemoveByScope.delete(scope);
    this.requestUpdate();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'shortTerm',
    'longTerm',
    'types',
  ]);
  /** Memory source records can contain opaque provenance retained for the public add event. */
  protected static override readonly identityCollectionProperties =
    Object.freeze(['shortTerm', 'longTerm']);

  static override styles = [LyraElement.styles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-add',
    'lr-chunk-open',
    'lr-retrieval-disclosure-change',
  ]);
  /** The admitted memory is opaque caller state inside the otherwise frozen add envelope. */
  protected static override readonly identityEventDetailProperties =
    Object.freeze({
      'lr-add': Object.freeze(['memory']),
    });

  /** Ephemeral, working-context items. Controlled and never mutated by this component. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) shortTerm: readonly LyraMemoryItem[] = [];

  /** Persisted memories. Controlled and never mutated by this component. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) longTerm: readonly LyraMemoryItem[] = [];

  /** `lr-provenance-panel` `types` pass-through, forwarded verbatim to every expanded item's panel. */
  @property({ attribute: false }) types: readonly LyraNodeTypeStyle[] = [];

  /** Confidence-tier and (forwarded) provenance relevance-tier boundaries. */
  @property({ attribute: false }) thresholds: LyraScoreThresholds = DEFAULT_SCORE_THRESHOLDS;

  /** Semantic level of the section headings; `none` keeps the visible text without heading semantics. */
  @property({ attribute: 'heading-level' }) headingLevel: LyraHeadingLevel = '3';

  /** Fallback overall group name. A non-empty host `aria-label` makes the host the sole owner; an
   *  explicitly empty host label stays empty on the group, and so does an explicitly empty
   *  `label`. */
  @property() label?: string;
  private _size: LyraSize = 'm';
  private _frame: LyraFrame = 'card';
  /** Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens `[part="item"]` padding; `m` (the default) and larger keep the full padding. A removed or unrecognized value falls back to `m`.
   * @default 'm' */
  @property({ reflect: true, converter: MEMORY_PANEL_SIZE })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = MEMORY_PANEL_SIZE.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps each memory item's bordered, filled box. `'plain'` removes the border, background and corner radius from every `[part="item"]`, for use inside an already-bordered container. A removed or unrecognized value falls back to `card`.
   * @default 'card' */
  @property({ reflect: true, converter: MEMORY_PANEL_FRAME })
  get frame(): LyraFrame { return this._frame; }
  set frame(next: LyraFrame) {
    const normalized = MEMORY_PANEL_FRAME.normalizeReflected(this, 'frame', next);
    const old = this._frame;
    if (old === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', old);
  }

  @state() private expandedIds = new Set<string>();
  @state() private pending: PendingAction | null = null;

  private readonly idBase = nextId('memory-panel');
  private readonly canonicalMemoriesBySource = new WeakMap<
    object,
    readonly CanonicalMemoryItem[]
  >();
  /** Focus recovery after a controlled replacement. `lostFrom` marks a row that keeps its position
   *  while its focused confirmation or disclosure closes: recovery then runs only if that element
   *  was actually unmounted, landing on `action` in that row when it is rendered. */
  private pendingControlledFocus:
    | { scope: MemoryScope; index: number; lostFrom?: Element; action?: ItemPending['kind'] }
    | 'base'
    | 'forget-all'
    | undefined;

  /** Invalidates a deferred focus recovery scheduled by an earlier update. */
  private focusRecoveryGeneration = 0;

  override disconnectedCallback(): void {
    this.pendingControlledFocus = undefined;
    this.focusRecoveryGeneration++;
    // An open confirmation is transient: it belongs to the controlled collection the user saw.
    this.pending = null;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    this.captureControlledFocus(changed);
    const pending = this.pending;
    if (!pending) return;
    if (pending.kind === 'forget-all') {
      // The confirmation applies to the exact controlled collection the user saw. If the host
      // replaces that collection while the prompt is open, approving the stale prompt must not
      // authorize clearing newly supplied memories.
      if (changed.has('longTerm')) this.pending = null;
      return;
    }
    if (!changed.has('shortTerm') && !changed.has('longTerm')) return;
    const items = this.memoriesForScope(pending.scope);
    const current = items.find((item) => item.source === pending.item.source);
    if (!current) {
      this.pending = null;
      return;
    }
    // Canonical wrappers belong to their outer controlled collection. A host can replace that
    // collection while retaining the very same caller-owned memory object, so carry the pending
    // decision onto the corresponding current wrapper without treating an equal-looking new
    // object as the same row.
    if (current !== pending.item) pending.item = current;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    ensureLazyChildren(this, 'memory-panel');
    const pending = this.pendingControlledFocus;
    if (pending === undefined) return;
    this.pendingControlledFocus = undefined;
    if (pending === 'base') {
      this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.focus();
      return;
    }
    if (pending === 'forget-all') {
      const button = this.renderRoot.querySelector<HTMLElement>(
        '[part="forget-all-button"]'
      );
      if (button) button.focus();
      else this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.focus();
      return;
    }
    if (pending.lostFrom) {
      const { lostFrom, scope, index, action } = pending;
      // Recover only focus the replacement dropped: not one already inside, nor one that moved
      // to another control.
      if (lostFrom.isConnected || !mayRestoreHostFocus(this)) return;
      const continuous = captureFocusContinuity(this);
      const generation = ++this.focusRecoveryGeneration;
      // After the update: focusing a roving action records it, which requests another update.
      void this.updateComplete.then(() => {
        if (generation !== this.focusRecoveryGeneration || !continuous() || shadowFocusTarget(this) !== null) return;
        const row = this.itemFocusTarget(scope, index);
        (action ? row?.querySelector<HTMLElement>(`[part="${action}-button"]`) : null)?.focus();
        if (shadowFocusTarget(this) === null) row?.focus();
      });
      return;
    }
    this.itemFocusTarget(pending.scope, pending.index)?.focus();
  }

  private captureControlledFocus(changed: PropertyValues<this>): void {
    if (!changed.has('shortTerm') && !changed.has('longTerm')) return;
    const active = shadowFocusTarget(this) as HTMLElement | null;
    if (!active || (!this.pending && active.localName === tag('confirm-bar'))) return;

    const row = active.closest<HTMLElement>('[part="item"]');
    if (row) {
      const scope = row.dataset['scope'] as MemoryScope | undefined;
      if (!scope) return;
      const property = scope === 'short-term' ? 'shortTerm' : 'longTerm';
      if (!changed.has(property)) return;
      const oldRows = [
        ...this.renderRoot.querySelectorAll<HTMLElement>(
          `[part="section"][data-scope="${scope}"] [part="item"]`
        ),
      ];
      const oldIndex = oldRows.indexOf(row);
      const previousItems = this.cachedCanonicalMemoriesFor(
        changed.get(property)
      );
      const focusedItem = previousItems[oldIndex];
      const nextItems = this.memoriesForScope(scope);
      const survivingIndex = focusedItem
        ? nextItems.findIndex((item) => item.id === focusedItem.id)
        : -1;
      if (survivingIndex === oldIndex) {
        // The row keeps its place, but the replacement can still unmount the focused control: a
        // confirmation closes when its memory object is replaced, and a disclosure goes with its
        // provenance.
        const pending = this.pending;
        const closedConfirmation = pending && pending.kind !== 'forget-all' && pending.scope === scope &&
          active.localName === tag('confirm-bar') && !nextItems.some((item) => item.source === pending.item.source)
          ? pending.kind
          : undefined;
        const lostDisclosure = !nextItems[survivingIndex]?.provenance &&
          active.closest('[part="expand-toggle"], [part="item-body"]') !== null;
        if (closedConfirmation || lostDisclosure) {
          this.pendingControlledFocus = { scope, index: oldIndex, lostFrom: active, action: closedConfirmation };
        }
        return;
      }
      if (
        nextItems.length === 0 &&
        this.normalizedShortTerm.length === 0 &&
        this.normalizedLongTerm.length === 0
      ) {
        this.pendingControlledFocus = 'base';
      } else {
        this.pendingControlledFocus = {
          scope,
          index:
            survivingIndex >= 0
              ? survivingIndex
              : Math.min(
                  Math.max(oldIndex, 0),
                  Math.max(0, nextItems.length - 1)
                ),
        };
      }
      return;
    }

    // Focus parked inside the forget-all confirmation. `shadowRoot.activeElement` reports the
    // <lr-confirm-bar> host, and that bar sits outside every [part="item"], so neither branch
    // above can see it -- a controlled `longTerm` replacement unmounted the bar and dropped focus
    // to <body>.
    if (
      active.getAttribute('part') === 'forget-all-confirm' &&
      changed.has('longTerm')
    ) {
      this.pendingControlledFocus =
        this.normalizedLongTerm.length === 0 ? 'base' : 'forget-all';
      return;
    }

    if (
      active.getAttribute('part') === 'forget-all-button' &&
      changed.has('longTerm') &&
      this.normalizedLongTerm.length === 0
    ) {
      this.pendingControlledFocus = 'base';
    }
  }

  private canonicalMemoriesFor(
    source: unknown
  ): readonly CanonicalMemoryItem[] {
    if (source === null || typeof source !== 'object')
      return EMPTY_CANONICAL_MEMORIES;
    const cached = this.canonicalMemoriesBySource.get(source);
    if (cached) return cached;
    const memories = projectMemories(source);
    this.canonicalMemoriesBySource.set(source, memories);
    return memories;
  }

  /** Never reproject a prior retained collection during controlled focus recovery. */
  private cachedCanonicalMemoriesFor(
    source: unknown
  ): readonly CanonicalMemoryItem[] {
    return source !== null && typeof source === 'object'
      ? this.canonicalMemoriesBySource.get(source) ?? EMPTY_CANONICAL_MEMORIES
      : EMPTY_CANONICAL_MEMORIES;
  }

  private get normalizedShortTerm(): readonly CanonicalMemoryItem[] {
    return this.canonicalMemoriesFor(this.shortTerm);
  }

  private get normalizedLongTerm(): readonly CanonicalMemoryItem[] {
    return this.canonicalMemoriesFor(this.longTerm);
  }

  private memoriesForScope(scope: MemoryScope): readonly CanonicalMemoryItem[] {
    return scope === 'short-term'
      ? this.normalizedShortTerm
      : this.normalizedLongTerm;
  }

  private itemKey(item: CanonicalMemoryItem, scope: MemoryScope): string {
    return `${scope}\u0000${item.id}`;
  }

  private itemBodyId(scope: MemoryScope, index: number): string {
    return `${this.idBase}-${scope}-${index}`;
  }

  /** Tier boundaries resolved once per render rather than once per memory row. */
  private renderedTiers: LyraScoreThresholds = DEFAULT_SCORE_THRESHOLDS;

  private tier(score: number): Tier {
    const { high, medium } = this.renderedTiers;
    if (score >= high) return 'high';
    if (score >= medium) return 'medium';
    return 'low';
  }

  private addActionLabel(
    label: string | undefined,
    index: number,
    promotionTextCounts: ReadonlyMap<string, number>,
  ): string | undefined {
    if (promotionTextCounts.size === 0 || label === undefined) return undefined;
    const context = label && promotionTextCounts.get(label) === 1
      ? label
      : labelWithVisibleText(label, this.localize('memoryPanelAddPosition', undefined, {
          index: this.formatLocaleNumber(index + 1),
        }));
    return labelWithVisibleText(this.localize('memoryPanelAdd'), context);
  }

  private toggleExpand(item: CanonicalMemoryItem, scope: MemoryScope): void {
    const key = this.itemKey(item, scope);
    const next = new Set(this.expandedIds);
    const expanded = !next.has(key);
    if (expanded) next.add(key);
    else next.delete(key);
    this.expandedIds = next;
    this.emit('lr-retrieval-disclosure-change', { kind: 'memory', memoryId: item.id, scope, expanded });
  }

  private startItemPending(
    kind: 'add' | 'remove',
    item: CanonicalMemoryItem,
    scope: MemoryScope
  ): void {
    this.pending = { kind, item, scope };
    this.focusPendingConfirmation();
  }

  private startForgetAllPending(): void {
    this.pending = { kind: 'forget-all', longTerm: this.longTerm };
    this.focusPendingConfirmation();
  }

  /**
   * The action button that opens a confirmation is destroyed by the very render that opens it, so a
   * keyboard user who activated it would be dropped back onto `<body>` -- top of the page, nothing
   * announced. Move focus into the confirmation's own Deny control instead (`lr-confirm-bar` orders
   * the safe action first), falling back to that bar's always-present `[part="status"]`.
   *
   * The bar -- and the `lr-button` inside it -- run their own first Lit update *after* this
   * component's, so both are awaited before the focus call; `pending` is re-checked afterwards so a
   * confirmation that was resolved or cancelled in the meantime never steals focus back.
   */
  private focusPendingConfirmation(): void {
    const started = this.pending;
    // Focus is moved only while it still rests on the activated control or was dropped with it; a
    // destination chosen while the confirmation's module loaded wins.
    const continuous = captureFocusContinuity(this);
    void this.updateComplete.then(async () => {
      const bar = this.renderRoot.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>(tag('confirm-bar'));
      if (!bar) return;
      await bar.updateComplete;
      const deny = bar.shadowRoot?.querySelector('[part="deny-button"]') as
        | (HTMLElement & { updateComplete?: Promise<unknown> })
        | null;
      await deny?.updateComplete;
      if (this.pending !== started || !bar.isConnected || !continuous()) return;
      (
        deny ?? bar.shadowRoot?.querySelector<HTMLElement>('[part="status"]')
      )?.focus();
    });
  }

  /** Escape cancels the open confirmation exactly like pressing its Deny control -- same event
   *  (none), same focus return. Scoped to the bar rather than the document: this is an inline,
   *  non-modal confirmation, so it must not swallow Escape for an enclosing dialog or popover. */
  private onConfirmKeyDown(event: KeyboardEvent, cancel: () => void): void {
    // An Escape that ends IME composition, is chorded, or was already handled is not a cancel.
    if (event.key !== 'Escape' || shouldIgnoreNavigationKey(event)) return;
    // Stop propagation only when the cancel actually closed something. `resolveItemDecision()`
    // bails when the pending item is no longer in its array, so stopping first would swallow
    // Escape while doing nothing -- and an enclosing dialog would refuse to close for no reason.
    const before = this.pending;
    cancel();
    if (this.pending !== before) event.stopPropagation();
  }

  private itemFocusTarget(scope: MemoryScope, index: number, pending?: ItemPending): HTMLElement | null {
    const rows = this.renderRoot.querySelectorAll<HTMLElement>(
      `[part="section"][data-scope="${scope}"] [part="item"]`,
    );
    if (pending) {
      const currentIndex = this.memoriesForScope(scope).findIndex(item => item.source === pending.item.source);
      const action = rows[currentIndex]?.querySelector<HTMLElement>(`[part="${pending.kind}-button"]`);
      if (action) return action;
    }
    return rows[Math.min(index, rows.length - 1)] ??
      this.renderRoot.querySelector<HTMLElement>('[part="item"]') ??
      this.renderRoot.querySelector<HTMLElement>('[part="base"]');
  }

  private takeBarDecision(event: CustomEvent, approved: boolean): void {
    event.stopPropagation();
    // The panel owns the return handoff. A synchronous decision tells the bar it can skip its own.
    (event.currentTarget as LyraConfirmBar).decision = approved ? 'approved' : 'denied';
  }

  private restoreConfirmationFocus(target: () => HTMLElement | null): void {
    const bar = this.renderRoot.querySelector<HTMLElement>(tag('confirm-bar'));
    const repair = bar && captureComposedFocusRepair(bar, bar);
    if (repair) void this.updateComplete.then(() => {
      if (!this.pending) applyComposedFocusRepair(repair, target);
    });
  }

  private resolveItemDecision(p: ItemPending, approved: boolean): void {
    if (this.pending !== p) return;
    const items = this.memoriesForScope(p.scope);
    const index = items.indexOf(p.item);
    if (index < 0) return;
    this.pending = null;
    this.restoreConfirmationFocus(() => this.itemFocusTarget(p.scope, index, p));
    if (approved) {
      if (p.kind === 'add') this.emit('lr-add', { memory: p.item.source });
      else this.emit('lr-remove', { memoryId: p.item.id, scope: p.scope });
    }
  }

  private resolveForgetAllDecision(
    pending: ForgetAllPending,
    approved: boolean
  ): void {
    if (this.pending !== pending || this.longTerm !== pending.longTerm) return;
    this.pending = null;
    this.restoreConfirmationFocus(() => this.renderRoot.querySelector<HTMLElement>('[part="forget-all-button"]') ??
      this.renderRoot.querySelector<HTMLElement>('[part="item"]') ?? this.renderRoot.querySelector<HTMLElement>('[part="base"]'));
    if (approved) this.emit('lr-forget');
  }

  private renderConfidence(
    item: CanonicalMemoryItem
  ): TemplateResult | typeof nothing {
    if (item.confidence == null) return nothing;
    const tier = this.tier(item.confidence);
    return html`<span part="confidence" data-tone=${TIER_TONE[tier]}
      >${this.localize(TIER_LABEL_KEY[tier])}</span
    >`;
  }

  private renderItemConfirm(p: ItemPending): TemplateResult {
    return html`
      <lr-confirm-bar
        .strings=${this.strings}
        variant=${p.kind === 'add'
          ? ('neutral' as ConfirmBarVariant)
          : ('danger' as ConfirmBarVariant)}
        heading=${this.localize(CONFIRM_HEADING_KEY[p.kind])}
        @keydown=${(e: KeyboardEvent) =>
          this.onConfirmKeyDown(e, () => this.resolveItemDecision(p, false))}
        @lr-approve-request=${(e: CustomEvent) => {
          this.takeBarDecision(e, true);
          this.resolveItemDecision(p, true);
        }}
        @lr-deny-request=${(e: CustomEvent) => {
          this.takeBarDecision(e, false);
          this.resolveItemDecision(p, false);
        }}
        @lr-decision-settled=${(e: CustomEvent) => e.stopPropagation()}
        >${p.item.text}</lr-confirm-bar
      >
    `;
  }

  private renderItem(
    item: CanonicalMemoryItem,
    scope: MemoryScope,
    index: number,
    rovingActionKey: string | undefined,
    promotionTextCounts: ReadonlyMap<string, number>,
    promotionLabel?: string,
  ): TemplateResult {
    const itemPending =
      this.pending &&
      this.pending.kind !== 'forget-all' &&
      this.pending.item === item &&
      this.pending.scope === scope
        ? this.pending
        : null;
    const itemKey = this.itemKey(item, scope);
    const expanded = this.expandedIds.has(itemKey);
    const bodyId = this.itemBodyId(scope, index);
    const context = boundedAccessibleContext(item.text);

    return html`
      <div
        part="item"
        role="listitem"
        data-id=${item.id}
        data-scope=${scope}
        tabindex="-1"
      >
        <div part="item-row">
          <p part="item-text">${item.text}</p>
          ${this.renderConfidence(item)}
        </div>
        ${item.provenance
          ? html`
              <button
                part="expand-toggle"
                type="button"
                aria-expanded=${expanded ? 'true' : 'false'}
                aria-controls=${bodyId}
                aria-label=${this.localize(expanded ? 'retrievalShowLessWithContext' : 'retrievalShowMoreWithContext', undefined, { label: context })}
                @click=${() => this.toggleExpand(item, scope)}
              >
                ${this.localize(expanded ? 'showLess' : 'showMore')}
              </button>
            `
          : nothing}
        <div part="item-actions">
          ${itemPending
            ? this.renderItemConfirm(itemPending)
            : html`
                ${scope === 'short-term'
                  ? html`
                      <button
                        part="add-button"
                        type="button"
                        data-roving-primary
                        data-roving-column="add"
                        tabindex=${itemKey === rovingActionKey && !this.rovingRemoveByScope.has(scope) ? '0' : '-1'}
                        @focus=${() => this.rememberRovingAction(scope, itemKey, false)}
                        @keydown=${this.onPrimaryKeyDown}
                        aria-label=${this.addActionLabel(promotionLabel, index, promotionTextCounts) ?? nothing}
                        aria-description=${this.localize('memoryPanelAddWithContext', undefined, { label: context })}
                        @click=${() =>
                          this.startItemPending('add', item, scope)}
                      >
                        ${this.localize('memoryPanelAdd')}
                      </button>
                    `
                  : nothing}
                <button
                  part="remove-button"
                  type="button"
                  ?data-roving-primary=${scope === 'long-term'}
                  data-roving-column=${scope === 'short-term' ? 'remove' : nothing}
                  tabindex=${itemKey === rovingActionKey && (scope === 'long-term' || this.rovingRemoveByScope.has(scope)) ? '0' : '-1'}
                  @focus=${() => this.rememberRovingAction(scope, itemKey, scope === 'short-term')}
                  @keydown=${this.onPrimaryKeyDown}
                  aria-label=${this.localize('removeWithContext', undefined, {
                    label: context,
                  })}
                  @click=${() => this.startItemPending('remove', item, scope)}
                >
                  ${this.localize('remove')}
                </button>
              `}
        </div>
        ${item.provenance
          ? html`
              <div part="item-body" id=${bodyId} ?hidden=${!expanded}>
                ${expanded
                  ? html`<lr-provenance-panel
                      .provenance=${item.provenance}
                      .types=${this.types}
                      .thresholds=${this.thresholds}
                      .strings=${this.strings}
                      @lr-chunk-open=${(event: CustomEvent<{ chunkId: string; sourceId: string; anchor?: NonNullable<LyraChunk['anchor']> }>) => {
                        event.stopPropagation();
                        this.emit('lr-chunk-open', { memoryId: item.id, scope, ...event.detail });
                      }}
                      @lr-retrieval-disclosure-change=${(event: LyraProvenancePanelEventMap['lr-retrieval-disclosure-change']) => {
                        if (event.composedPath()[0] !== event.currentTarget) return;
                        event.stopPropagation();
                        this.emit('lr-retrieval-disclosure-change', { ...event.detail, memoryId: item.id, scope });
                      }}
                    ></lr-provenance-panel>`
                  : nothing}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private renderForgetAllControl(): TemplateResult {
    const forgetPending =
      this.pending?.kind === 'forget-all' ? this.pending : null;
    if (forgetPending) {
      return html`
        <lr-confirm-bar
          .strings=${this.strings}
          part="forget-all-confirm"
          variant="danger"
          heading=${this.localize('memoryPanelConfirmForgetHeading')}
          @keydown=${(e: KeyboardEvent) =>
            this.onConfirmKeyDown(e, () =>
              this.resolveForgetAllDecision(forgetPending, false)
            )}
        @lr-approve-request=${(e: CustomEvent) => {
            this.takeBarDecision(e, true);
            this.resolveForgetAllDecision(forgetPending, true);
          }}
        @lr-deny-request=${(e: CustomEvent) => {
            this.takeBarDecision(e, false);
            this.resolveForgetAllDecision(forgetPending, false);
          }}
          @lr-decision-settled=${(e: CustomEvent) => e.stopPropagation()}
          >${this.localize('memoryPanelConfirmForgetBody', undefined, {
            count: this.formatLocaleNumber(this.normalizedLongTerm.length),
            pluralCount: this.normalizedLongTerm.length,
          })}</lr-confirm-bar
        >
      `;
    }
    return html`
      <button
        part="forget-all-button"
        type="button"
        @click=${() => this.startForgetAllPending()}
      >
        ${this.localize('memoryPanelForgetAll')}
      </button>
    `;
  }

  private renderSection(
    scope: MemoryScope,
    headingKey: string,
    items: readonly CanonicalMemoryItem[]
  ): TemplateResult {
    const headingId = `${this.idBase}-${scope}-heading`;
    const level = resolveHeadingLevel(this.headingLevel);
    const renderedItems = items.slice(0, MAX_RENDERED_MEMORY_ITEMS);
    const eligibleItems = renderedItems.filter((item) =>
      !(this.pending && this.pending.kind !== 'forget-all' && this.pending.scope === scope && this.pending.item === item)
    );
    const promotionTextCounts = new Map<string, number>();
    const promotionLabels = new Map<CanonicalMemoryItem, string>();
    if (scope === 'short-term' && eligibleItems.length > 1) {
      for (const item of eligibleItems) {
        // Counted on the bounded text the name carries, so rows that differ only past it stay distinct.
        const label = boundedAccessibleContext(collapseWhitespaceAndSoftHyphen(item.text));
        promotionLabels.set(item, label);
        promotionTextCounts.set(label, (promotionTextCounts.get(label) ?? 0) + 1);
      }
    }
    const remembered = this.rovingActionByScope.get(scope);
    const rovingActionKey = eligibleItems.some((item) => this.itemKey(item, scope) === remembered)
      ? remembered : eligibleItems[0] ? this.itemKey(eligibleItems[0], scope) : undefined;
    return html`
      <section part="section" data-scope=${scope}>
        <div part="section-header">
          <div part="heading" id=${headingId} role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>${this.localize(headingKey)}</div>
          ${scope === 'long-term' && this.normalizedLongTerm.length > 0
            ? this.renderForgetAllControl()
            : nothing}
        </div>
        ${items.length === 0
          ? html`<lr-empty
              part="section-empty"
              size="s"
              heading=${this.localize('noData')}
            ></lr-empty>`
          : html`<div part="list" role="list" aria-labelledby=${headingId}>
              ${repeat(renderedItems, (item) => this.itemKey(item, scope),
                (item, index) => this.renderItem(item, scope, index, rovingActionKey, promotionTextCounts, promotionLabels.get(item)))}
            </div>
            ${items.length > MAX_RENDERED_MEMORY_ITEMS
              ? html`<p part="limit" role="note">${this.localize(
                  'memoryPanelItemsLimit',
                  undefined,
                  {
                    count: this.formatLocaleNumber(MAX_RENDERED_MEMORY_ITEMS),
                  }
                )}</p>`
              : nothing}`}
      </section>
    `;
  }

  override render(): TemplateResult {
    this.renderedTiers = resolveScoreTiers(DEFAULT_SCORE_THRESHOLDS, this.thresholds);
    const shortTerm = this.normalizedShortTerm;
    const longTerm = this.normalizedLongTerm;
    const allEmpty = shortTerm.length === 0 && longTerm.length === 0;
    const groupLabel = retrievalSemanticLabel(
      this,
      this.label == null ? this.localize('memoryPanelLabel') : this.label
    );
    const groupRole = retrievalSemanticRole(this, 'group');

    if (allEmpty) {
      return html`<div
        part="base"
        role=${groupRole ?? nothing}
        tabindex="-1"
        aria-label=${groupLabel ?? nothing}
      >
        <lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>
      </div>`;
    }

    return html`
      <div
        part="base"
        role=${groupRole ?? nothing}
        tabindex="-1"
        aria-label=${groupLabel ?? nothing}
      >
        ${this.renderSection(
          'short-term',
          'memoryPanelShortTermHeading',
          shortTerm
        )}
        ${this.renderSection(
          'long-term',
          'memoryPanelLongTermHeading',
          longTerm
        )}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-memory-panel': LyraMemoryPanel;
  }
}
