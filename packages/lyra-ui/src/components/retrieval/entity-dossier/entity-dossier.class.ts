export type {} from '../entity-card/entity-card.class.js';
export type {} from '../neighbor-list/neighbor-list.class.js';
export type {} from '../../data/stat/stat.class.js';
export type {} from '../../layout/tab-group/tab-group.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { isNonBlankIdentity, isRecord } from '../retrieval-identity.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { LyraEntity } from '../entity-card/entity-card.class.js';
export type { LyraEntity } from '../entity-card/entity-card.class.js';
import type {
  LyraNeighborListEventMap,
  LyraNeighborRow,
} from '../neighbor-list/neighbor-list.class.js';
export type { LyraNeighborRow } from '../neighbor-list/neighbor-list.class.js';
import type {
  LyraChunk,
  LyraChunkInspectorEventMap,
} from '../chunk-inspector/chunk-inspector.class.js';
export type { LyraChunk } from '../chunk-inspector/chunk-inspector.class.js';
import type {
  LyraProvenance,
  LyraProvenancePanelDisclosureDetail,
  LyraProvenancePanelEventMap,
} from '../provenance-panel/provenance-panel.class.js';
export type { LyraProvenance } from '../provenance-panel/provenance-panel.class.js';
import type { StatRow } from '../../data/stat/stat.class.js';
import type { LyraVariant } from '../../../internal/variants.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraHeadingLevel } from '../../../internal/heading-level.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraTabGroupEventMap } from '../../layout/tab-group/tab-group.class.js';
import { styles } from './entity-dossier.styles.js';
import { DEFAULT_SCORE_THRESHOLDS, type LyraScoreThresholds } from '../../../internal/score-tiers.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chunkInspectorLabel, LYRA_DEFAULT_groundingSummaryConfidenceLabel, LYRA_DEFAULT_neighborListLabel, LYRA_DEFAULT_provenancePanelLabel } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_details, LYRA_DEFAULT_graphQueryNodeTypeLabel, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The three tab ids this component renders -- also `lr-tab-group`'s own `slot`/`name` values, so a
 *  `lr-tab-show` listener can switch on these literally. */
export type LyraEntityDossierTab = 'relationships' | 'chunks' | 'provenance';

const DOSSIER_TABS: ReadonlySet<string> = new Set<LyraEntityDossierTab>(['relationships', 'chunks', 'provenance']);

/** Shared empty breakdown, so a confidence without rows keeps one stable `lr-stat.rows` value. */
const NO_STAT_ROWS: readonly StatRow[] = Object.freeze([]);

/** A confidence text field, or `''` when the runtime value is not text. */
function confidenceText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * The headline confidence KPI shown next to the entity summary. Every field here is caller-supplied
 * domain data -- the same convention `lr-stat`'s own `label`/`value`/`caption`/`rows` already use
 * (a confidence metric's label is exactly as domain-specific as a "Revenue" or "Latency" stat's
 * label), so none of it routes through `localize()`.
 */
export interface LyraEntityDossierConfidence {
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly variant?: LyraVariant;
  /** Exact value shown as a hover/focus tooltip on the headline value -- see `lr-stat.exactValue`. */
  readonly exactValue?: string;
  readonly caption?: string;
  /** Breakdown rows (e.g. per-signal sub-scores) -- see `lr-stat.rows`. */
  readonly rows?: readonly StatRow[];
}

export interface LyraEntityDossierEventMap
  extends Omit<LyraNeighborListEventMap, 'lr-entity-select'>,
    Omit<LyraChunkInspectorEventMap, 'lr-toggle'>,
    Omit<LyraProvenancePanelEventMap, 'lr-entity-select' | 'lr-retrieval-disclosure-change'>,
    Omit<LyraTabGroupEventMap, 'lr-tab-show'> {
  /** Canonical "user picked this entity" gesture from any composed child; a path strip adds `occurrenceIndex`. */
  'lr-entity-select': CustomEvent<{ entityId: string; occurrenceIndex?: number }>;
  'lr-tab-show': CustomEvent<{
    name: LyraEntityDossierTab;
    /** @deprecated Use `name`. */
    tabId: LyraEntityDossierTab;
  }>;
  /** Forwarded from the dossier's tab strip for the outgoing tab. */
  'lr-tab-hide': LyraTabGroupEventMap['lr-tab-hide'];
  'lr-retrieval-disclosure-change': CustomEvent<LyraEntityDossierDisclosureDetail>;
}

/** The disclosed item and the dossier panel that owns it. */
export type LyraEntityDossierDisclosureDetail =
  | (Extract<LyraProvenancePanelDisclosureDetail, { kind: 'chunk' }> & Readonly<{ origin: 'supporting' }>)
  | (LyraProvenancePanelDisclosureDetail & Readonly<{ origin: 'provenance' }>);

/**
 * `<lr-entity-dossier>` — a full entity detail surface: a persistent header (`lr-entity-card` plus
 * an optional confidence `lr-stat`) above a `lr-tab-group` strip whose default tab labels are
 * Relationships (`lr-neighbor-list`), Retrieved chunks (`lr-chunk-inspector`, the supporting chunks),
 * and Grounding (`lr-provenance-panel`). Pure layout —
 * it never fetches, ranks, or mutates graph or document state.
 *
 * `chunks`/`thresholds` (the Retrieved chunks tab) and `provenance` (the Grounding tab) are
 * deliberately separate inputs even though `lr-provenance-panel` can itself also show a chunks
 * section: the Retrieved chunks tab is the evidence for *this entity's own* summary/properties,
 * while `provenance` is the broader grounding chain (which may span other entities, relationships,
 * and communities, and may or may not reuse the same chunk set) — a host is free to pass the same
 * array to both when the two concepts genuinely coincide.
 *
 * Tab labels reuse the exact `localize()` keys the composed child already uses for its own
 * accessible name (`neighborListLabel`, `chunkInspectorLabel`, `provenancePanelLabel`) rather than
 * new dossier-specific keys, so a translated locale only has to cover each string once and the tab
 * strip and the panel underneath it always agree.
 *
 * Its EventMap and `@event` documentation name the composed events surfaced to the host so
 * listeners remain typed and discoverable;
 * `lr-tab-show` carries `detail: { name: LyraEntityDossierTab }`. This is the same "pure
 * projection + event conduit" convention `lr-provenance-panel` and `lr-spreadsheet-viewer`'s
 * internal `lr-tab-group` already establish.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * A `confidence` text field that is not a string reaches the stat as empty, a non-array `rows` as
 * no rows and a non-string `variant` as `neutral`. Per-instance `strings` overrides are forwarded
 * to every composed child.
 *
 * @customElement lr-entity-dossier
 * @event lr-entity-select - Surfaced unchanged from the embedded entity card, neighbor list, or
 *   the provenance panel's community card or path strip. `detail: { entityId, occurrenceIndex? }`.
 * @event lr-node-expand - Surfaced unchanged from the embedded neighbor list.
 *   `detail: { nodeId }`.
 * @event lr-chunk-open - Surfaced unchanged from the embedded chunk inspector or the provenance
 *   panel's chunks.
 *   `detail: { chunkId, sourceId, anchor? }`.
 * @event lr-retrieval-disclosure-change - A section or chunk disclosure changed. Detail
 *   includes `kind`, `section`, `expanded`, `origin` and, for a chunk, `chunkId`.
 * @event lr-entity-open - Surfaced unchanged from an entity chip inside the embedded provenance
 *   panel. `detail: { entityId }`.
 * @event lr-drill - Surfaced unchanged from a community card inside the embedded provenance panel.
 *   `detail: { communityId }`.
 * @event lr-relation-activate - Surfaced unchanged from a relationship path strip inside the
 *   embedded provenance panel. `detail: { relation, sourceNodeId?, targetNodeId?, occurrenceIndex }`.
 * @event lr-tab-show - Re-emitted from the embedded tabs for the incoming tab. `detail: { name, tabId }`,
 *   where `tabId` is a deprecated second spelling of `name`.
 * @event lr-tab-hide - Surfaced unchanged from the embedded tabs for the outgoing tab.
 *   `detail: { name }`.
 * @csspart base - The root wrapper, or the empty state's wrapper when `entity` is `null`.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart header - The wrapper around the entity summary and the confidence stat.
 * @csspart entity-card - The nested `lr-entity-card`.
 * @csspart confidence - The nested confidence `lr-stat`, only rendered when `confidence` is set.
 * @csspart tabs - The nested `lr-tab-group` strip.
 * @csspart neighbor-list - The nested `lr-neighbor-list`, inside the Relationships tab.
 * @csspart chunk-inspector - The nested `lr-chunk-inspector`, inside the Retrieved chunks tab.
 * @csspart provenance-panel - The nested `lr-provenance-panel`, inside the Grounding tab.
 * @csspart limit - Localized notice of input limits on the entity, confidence, node types or a tab's data.
 * @csspart empty - The empty state shown when `entity` is `null`.
 * @status stable
 * @since 4.1.0
 */
export class LyraEntityDossier extends LyraElement<LyraEntityDossierEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    chunkInspectorLabel: LYRA_DEFAULT_chunkInspectorLabel,
    details: LYRA_DEFAULT_details,
    graphQueryNodeTypeLabel: LYRA_DEFAULT_graphQueryNodeTypeLabel,
    groundingSummaryConfidenceLabel: LYRA_DEFAULT_groundingSummaryConfidenceLabel,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    neighborListLabel: LYRA_DEFAULT_neighborListLabel,
    noData: LYRA_DEFAULT_noData,
    provenancePanelLabel: LYRA_DEFAULT_provenancePanelLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutFocusButton: 'withoutFocus',
  };
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-retrieval-disclosure-change',
  ]);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'entity',
    'confidence',
    'types',
    'neighbors',
    'chunks',
    'provenance',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  /** `null` renders the shared `lr-empty` `noData` state in place of the whole dossier. */
  @property({ attribute: false }) entity: Readonly<LyraEntity> | null = null;
  /** `lr-graph` `nodeTypes` pass-through, forwarded to both `lr-entity-card` and
   *  `lr-provenance-panel` so the entity type badge and any provenance entity chips resolve
   *  identically. */
  @property({ attribute: false }) types: readonly LyraNodeTypeStyle[] = [];
  /** Forwarded to `lr-entity-card`'s own `communityLabel`. */
  @property({ attribute: 'community-label', converter: declaredDefaultConverter('') }) communityLabel = '';
  /** Forwarded to `lr-entity-card`'s own `headingLevel`, so the entity title can sit at the
   *  page's outline level (`none` drops its heading semantics). Unset, the card uses level 3. */
  @property({ attribute: 'heading-level', converter: optionalStringConverter }) headingLevel?: LyraHeadingLevel;
  /** Forwarded to `lr-entity-card`'s own `withoutFocus`. */
  @property({ type: Boolean, reflect: true, attribute: 'without-focus' })
  withoutFocus = false;
  /** Forwarded to `lr-entity-card`'s own `withoutFocus`. @deprecated Use `without-focus`. */
  @property({ type: Boolean, attribute: 'without-focus-button' })
  withoutFocusButton = false;

  /** Headline confidence KPI, rendered as an `lr-stat` next to the entity summary. Omitted
   *  entirely (no placeholder, no empty stat) when `null`. */
  @property({ attribute: false })
  confidence: Readonly<LyraEntityDossierConfidence> | null = null;
  /** Forwarded to `lr-neighbor-list`'s own `rows`. */
  @property({ attribute: false }) neighbors: readonly LyraNeighborRow[] = [];
  /** Forwarded to `lr-neighbor-list`'s own `groupByRelation`. */
  @property({ type: Boolean, attribute: 'group-by-relation' }) groupByRelation =
    false;
  /** Forwarded to `lr-neighbor-list`'s own `expandable`. */
  @property({ type: Boolean }) expandable = false;
  /** Forwarded to `lr-chunk-inspector`'s own `chunks` -- the evidence for this entity's own
   *  summary, distinct from `provenance` (see the class doc above). */
  @property({ attribute: false }) chunks: readonly LyraChunk[] = [];
  /** Forwarded to both `lr-chunk-inspector`'s and `lr-provenance-panel`'s own `thresholds`, so
   *  the score tiers agree everywhere a score renders in this dossier. */
  @property({ attribute: false }) thresholds: LyraScoreThresholds = DEFAULT_SCORE_THRESHOLDS;
  /** Forwarded to `lr-provenance-panel`'s own `provenance`. */
  @property({ attribute: false }) provenance: Readonly<LyraProvenance> | null = null;
  /** Accessible name for the overall dossier, separate from accessibleLabel's tab-strip name.
   *  A host aria-label takes precedence; the default is localized Details. */
  @property() label: string | null = null;
  /** JS-only accessible name for the internal `lr-tab-group` strip while no host `aria-label` is
   *  authored. A host label independently names the dossier and is not cloned onto the strip. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private activeTab: LyraEntityDossierTab = 'relationships';
  private readonly visitedTabs = new Set<LyraEntityDossierTab>();

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'entity-dossier', true);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  // Only the tab strip's own events are rewritten or contained; a descendant's event of the same
  // name is its own, and keeps propagating unchanged.
  private onTabsChange = (e: CustomEvent<{ name: string }>): void => {
    if (e.composedPath()[0] !== e.currentTarget) return;
    e.stopPropagation();
    const tabId = e.detail.name;
    if (!DOSSIER_TABS.has(tabId)) return;
    const tab = tabId as LyraEntityDossierTab;
    if (tab !== 'relationships') this.visitedTabs.add(tab);
    this.activeTab = tab;
    this.emit('lr-tab-show', { name: tab, tabId: tab });
  };

  private containTabsEvent = (e: Event): void => {
    if (e.composedPath()[0] !== e.currentTarget) return;
    e.stopPropagation();
  };

  private onSupportingChunkToggle = (event: LyraChunkInspectorEventMap['lr-toggle']): void => {
    if (event.composedPath()[0] !== event.currentTarget) return;
    event.stopPropagation();
    const { expanded, itemId } = event.detail;
    this.emit('lr-retrieval-disclosure-change', {
      origin: 'supporting', kind: 'chunk', section: 'chunks', chunkId: itemId, expanded,
    });
  };

  private onProvenanceDisclosure = (
    event: LyraProvenancePanelEventMap['lr-retrieval-disclosure-change']
  ): void => {
    if (event.composedPath()[0] !== event.currentTarget) return;
    event.stopPropagation();
    this.emit('lr-retrieval-disclosure-change', { ...event.detail, origin: 'provenance' });
  };

  override render(): TemplateResult {
    const authored = this.getAttribute('aria-label');
    const hostOwnsName = normalizeLabel(authored) !== undefined;
    const role = hostOwnsName ? nothing : 'group';
    // An explicitly empty host label or `label` stays an explicit opt-out; whitespace counts as absent.
    const label = hostOwnsName
      ? nothing
      : authored === '' || this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('details');
    if (!this.entity || !isNonBlankIdentity(this.entity.id)) {
      return html`<div part="base" role=${role} aria-label=${label}>
        ${renderMissingNotice(this)}<lr-empty part="empty" .strings=${this.strings} heading=${this.localize('noData')}></lr-empty>
        ${renderInputLimit(this, 'entity', () => this.localize('details'))}
      </div>`;
    }
    const entity = this.entity;
    const c = isRecord(this.confidence) ? this.confidence : null;
    // Only the host attribute owns the dossier name. The JS property names the tab strip.
    const tabsLabel = this.hasAttribute('aria-label')
      ? nothing
      : this.accessibleLabel ?? nothing;

    return html`<div part="base" role=${role} aria-label=${label}>
        ${renderMissingNotice(this)}<div part="header">
          <lr-entity-card
            part="entity-card"
            .entity=${entity}
            .types=${this.types}
            .communityLabel=${this.communityLabel}
            .withoutFocus=${this.withoutFocus}
            .headingLevel=${this.headingLevel}
            .strings=${this.strings}
          ></lr-entity-card>
          ${c
            ? html`<lr-stat
                part="confidence"
                .strings=${this.strings}
                .label=${confidenceText(c.label)}
                .value=${confidenceText(c.value)}
                .unit=${confidenceText(c.unit)}
                .variant=${typeof c.variant === 'string' ? c.variant : 'neutral'}
                .exactValue=${confidenceText(c.exactValue)}
                .caption=${confidenceText(c.caption)}
                .rows=${isRuntimeArray(c.rows) ? c.rows : NO_STAT_ROWS}
              ></lr-stat>`
            : nothing}
        </div>
        ${renderInputLimit(this, ['confidence', 'types'], (property) =>
          this.localize(property === 'confidence' ? 'groundingSummaryConfidenceLabel' : 'graphQueryNodeTypeLabel'))}
        <lr-tab-group
          part="tabs"
          aria-label=${tabsLabel}
          .strings=${this.strings}
          .active=${this.activeTab}
          @lr-tab-show=${this.onTabsChange}
          @lr-activate=${this.containTabsEvent}
          @lr-tab-group-select-request=${this.containTabsEvent}
        >
          <lr-tab panel="relationships" .strings=${this.strings}
            >${this.localize('neighborListLabel')}</lr-tab
          >
          <lr-tab panel="chunks" .strings=${this.strings}
            >${this.localize('chunkInspectorLabel')}</lr-tab
          >
          <lr-tab panel="provenance" .strings=${this.strings}
            >${this.localize('provenancePanelLabel')}</lr-tab
          >
          <lr-tab-panel name="relationships" .strings=${this.strings}
            ><lr-neighbor-list
              part="neighbor-list"
              .rows=${this.neighbors}
              .types=${this.types}
              .groupByRelation=${this.groupByRelation}
              .expandable=${this.expandable}
              .strings=${this.strings}
            ></lr-neighbor-list
          >${renderInputLimit(this, 'neighbors', () => this.localize('neighborListLabel'))}</lr-tab-panel>
          <lr-tab-panel name="chunks" .strings=${this.strings}
            >${this.visitedTabs.has('chunks') ? html`<lr-chunk-inspector
              part="chunk-inspector"
              .chunks=${this.chunks}
              .thresholds=${this.thresholds}
              .strings=${this.strings}
              @lr-toggle=${this.onSupportingChunkToggle}
            ></lr-chunk-inspector>` : nothing}${renderInputLimit(this, 'chunks', () => this.localize('chunkInspectorLabel'))}</lr-tab-panel
          >
          <lr-tab-panel name="provenance" .strings=${this.strings}
            >${this.visitedTabs.has('provenance') ? html`<lr-provenance-panel
              part="provenance-panel"
              .provenance=${this.provenance}
              .types=${this.types}
              .thresholds=${this.thresholds}
              .strings=${this.strings}
              @lr-retrieval-disclosure-change=${this.onProvenanceDisclosure}
            ></lr-provenance-panel>` : nothing}${renderInputLimit(this, 'provenance', () => this.localize('provenancePanelLabel'))}</lr-tab-panel
          >
        </lr-tab-group>
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-entity-dossier': LyraEntityDossier;
  }
}
