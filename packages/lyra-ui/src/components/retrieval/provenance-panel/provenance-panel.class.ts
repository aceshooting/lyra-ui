export type {} from '../entity-chip/entity-chip.class.js';
export type {} from '../path-strip/path-strip.class.js';
export type {} from '../community-card/community-card.class.js';
export type {} from '../chunk-inspector/chunk-inspector.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nextId } from '../../../internal/a11y.js';
import type { LyraMessageKey } from '../../../internal/localization.js';
import { chevronIcon } from '../../../internal/icons.js';
import type { LyraEntity } from '../entity-card/entity-card.class.js';
import type {
  LyraPathElement,
  LyraPathStripEventMap,
} from '../path-strip/path-strip.class.js';
import type {
  LyraCommunity,
  LyraCommunityCardEventMap,
} from '../community-card/community-card.class.js';
import type {
  LyraChunk,
  LyraChunkInspectorEventMap,
} from '../chunk-inspector/chunk-inspector.class.js';
import type { LyraEntityChipEventMap } from '../entity-chip/entity-chip.class.js';
import { styles } from './provenance-panel.styles.js';
import {
  retrievalSemanticLabel,
  retrievalSemanticRole,
  retrievalLabelOr,
} from '../retrieval-semantic-owner.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { DEFAULT_SCORE_THRESHOLDS, type LyraScoreThresholds } from '../../../internal/score-tiers.js';
export type { LyraScoreThresholds } from '../../../internal/score-tiers.js';
import { firstByRetrievalIdentity, isRecord } from '../retrieval-identity.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { applyComposedFocusRepair, captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { tag } from '../../../internal/prefix.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_provenanceChunks, LYRA_DEFAULT_provenanceCommunities, LYRA_DEFAULT_provenanceEmpty, LYRA_DEFAULT_provenancePanelLabel, LYRA_DEFAULT_provenancePanelLimit, LYRA_DEFAULT_provenanceRelationships } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_graphQueryNodeTypeLabel, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_provenanceEntities } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface LyraProvenance {
  readonly entities?: readonly LyraEntity[];
  /** One `lr-path-strip` row each. */
  readonly relationships?: readonly Readonly<{
    path: readonly LyraPathElement[];
  }>[];
  readonly communities?: readonly LyraCommunity[];
  readonly chunks?: readonly LyraChunk[];
}

type Section = 'entities' | 'relationships' | 'communities' | 'chunks';
const PROVENANCE_SECTION_TITLE_KEY: Record<Section, LyraMessageKey> = {
  entities: 'provenanceEntities',
  relationships: 'provenanceRelationships',
  communities: 'provenanceCommunities',
  chunks: 'provenanceChunks',
};
const MAX_SECTION_ROWS = 500;

function deriveSections(p: Readonly<LyraProvenance> | null) {
  return {
    entities: firstByRetrievalIdentity(
      isRuntimeArray(p?.entities) ? p.entities : [],
      (entity) => entity?.id
    ),
    relationships: (isRuntimeArray(p?.relationships) ? p.relationships : []).filter(
      (
        relationship
      ): relationship is Readonly<{ path: readonly LyraPathElement[] }> =>
        relationship !== null &&
        typeof relationship === 'object' &&
        isRuntimeArray(relationship.path)
    ),
    communities: firstByRetrievalIdentity(
      isRuntimeArray(p?.communities) ? p.communities : [],
      (community) => community?.id
    ),
    chunks: firstByRetrievalIdentity(
      isRuntimeArray(p?.chunks) ? p.chunks : [],
      (chunk) => chunk?.id
    ),
  };
}

function relationshipRows(relationships: ReturnType<typeof deriveSections>['relationships']) {
  const occurrences = new Map<string, number>();
  return relationships.slice(0, MAX_SECTION_ROWS).map((relationship) => {
    // Only the visible path can own focus. Keep distinct occurrences for equivalent rows.
    const identity = JSON.stringify(relationship.path.slice(0, 200).map((part) => {
      if (part?.kind === 'node' && typeof part.node?.id === 'string') return ['node', part.node.id];
      if (part?.kind === 'edge' && typeof part.relation === 'string') {
        return ['edge', part.relation, Boolean(part.directed), Boolean(part.reverse)];
      }
      return null;
    }));
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return { key: `${identity}:${occurrence}`, path: relationship.path };
  });
}

/** The panel is a conduit, so its event map is the union of every affordance it renders: its own
 *  section toggle plus the entity chips', community cards', path strips', and chunk inspector's
 *  events, all of which are `composed` and therefore reach a host listener on
 *  `<lr-provenance-panel>` itself. */
export interface LyraProvenancePanelEventMap
  extends Omit<LyraCommunityCardEventMap, 'lr-entity-select'>,
    Omit<LyraEntityChipEventMap, 'lr-entity-select'>,
    Omit<LyraPathStripEventMap, 'lr-entity-select'>,
    Omit<LyraChunkInspectorEventMap, 'lr-toggle'> {
  /** "The user picked this entity", surfaced unchanged from an embedded entity chip, community
   *  card or relationship path strip; only the path strip carries `occurrenceIndex`. */
  'lr-entity-select': CustomEvent<{
    entityId: string;
    occurrenceIndex?: number;
  }>;
  'lr-retrieval-disclosure-change': CustomEvent<LyraProvenancePanelDisclosureDetail>;
}

/** The provenance section or evidence chunk whose disclosure changed. */
export type LyraProvenancePanelDisclosureDetail =
  | Readonly<{ kind: 'section'; section: Section; expanded: boolean }>
  | Readonly<{ kind: 'chunk'; section: 'chunks'; chunkId: string; expanded: boolean }>;

/**
 * `<lr-provenance-panel>` — the grounding breakdown for one answer: a sectioned disclosure
 * panel (Entities / Relationships / Communities / Text chunks) composing this family's own pieces.
 * The chat <-> graph <-> document glue component. Pure projection + event conduit: no fetching, no
 * graph/viewer imports, no persistence.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * An entity whose `label` or `type` is not text renders that field as absent (the chip's localized
 * untitled name, no type) rather than coerced text. Per-instance `strings` overrides are forwarded
 * to every composed child.
 *
 * @customElement lr-provenance-panel
 * @event lr-retrieval-disclosure-change - A section or chunk disclosure changed. Detail includes
 *   `kind`, `section`, `expanded`, and `chunkId` for a chunk.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart limit - Localized notice when a section contains more than 500 rows or an input limit affects `provenance` or `types`.
 * @event lr-entity-select - Surfaced unchanged from an embedded entity chip, community card or
 *   relationship path strip. `detail: { entityId, occurrenceIndex? }`; only the path strip sets
 *   `occurrenceIndex`.
 * @event lr-entity-open - Surfaced unchanged from an embedded entity chip (double-click, or Space
 *   while focused). `detail: { entityId }`.
 * @event lr-drill - Surfaced unchanged from an embedded community card's title, drill button, or
 *   overflow chip. `detail: { communityId }`.
 * @event lr-relation-activate - Surfaced unchanged from an embedded relationship path strip's edge.
 *   `detail: { relation, sourceNodeId?, targetNodeId?, occurrenceIndex }`.
 * @event lr-chunk-open - Surfaced unchanged from an embedded chunk inspector.
 *   `detail: { chunkId, sourceId, anchor? }`.
 * @csspart base - The root wrapper.
 * @csspart section - One section's wrapper.
 * @csspart header - A section's disclosure `<button>`.
 * @csspart toggle - The chevron inside a section header; rotates while expanded, mirrored under RTL.
 * @csspart count - A section's item-count badge.
 * @csspart body - A section's content wrapper, `hidden` while collapsed.
 * @csspart entity-row - The wrapping row of entity chips inside the entities section. Style this to
 *   change how the chip lines pack (`justify-content`, `row-gap`).
 * @csspart empty - The empty state, shown when every section is empty.
 * @cssprop [--lr-provenance-panel-entity-justify=flex-start] - Main-axis packing of the entity-chip
 *   row. `center` centers every line, the wrapped final one included.
 * @cssprop [--lr-provenance-panel-header-hover-bg=var(--lr-color-brand-quiet)] - Hover background of each section `[part="header"]`.
 * @cssprop [--lr-provenance-panel-header-active-bg=color-mix(in oklab, var(--lr-provenance-panel-header-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of a section header. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraProvenancePanel extends LyraElement<LyraProvenancePanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    graphQueryNodeTypeLabel: LYRA_DEFAULT_graphQueryNodeTypeLabel,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    provenanceChunks: LYRA_DEFAULT_provenanceChunks,
    provenanceCommunities: LYRA_DEFAULT_provenanceCommunities,
    provenanceEmpty: LYRA_DEFAULT_provenanceEmpty,
    provenanceEntities: LYRA_DEFAULT_provenanceEntities,
    provenancePanelLabel: LYRA_DEFAULT_provenancePanelLabel,
    provenancePanelLimit: LYRA_DEFAULT_provenancePanelLimit,
    provenanceRelationships: LYRA_DEFAULT_provenanceRelationships,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-retrieval-disclosure-change',
  ]);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'provenance',
    'types',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  /** Provenance model whose entity, relationship, community, and chunk sections are rendered. */
  @property({ attribute: false }) provenance: Readonly<LyraProvenance> | null =
    null;
  /** `lr-graph` `nodeTypes` pass-through; resolves each `entity.type` for the entity chips' `typeLabel`.
   *  Malformed type rows are ignored so later valid matching records remain available. */
  @property({ attribute: false }) types: readonly LyraNodeTypeStyle[] = [];
  /** Score boundaries forwarded to the composed chunk inspector. */
  @property({ attribute: false }) thresholds: LyraScoreThresholds = DEFAULT_SCORE_THRESHOLDS;
  /** Fallback name for the provenance group, used when omitted; falls back to the localized
   *  `provenancePanelLabel`. A non-empty host `aria-label` makes the host the sole overall owner;
   *  an explicitly empty host label stays empty on the group, and so does an explicitly empty
   *  `label`. */
  @property({ converter: optionalStringConverter }) label?: string;

  @state() private expandedSections: Record<Section, boolean> = {
    entities: true,
    relationships: true,
    communities: true,
    chunks: true,
  };

  private readonly sectionIdBase = nextId('provenance-panel');
  /** One derivation per `provenance` snapshot, so a section toggle keeps the inspector's input. */
  private sectionsCache?: {
    source: unknown;
    value: ReturnType<typeof deriveSections>;
    limitedEntities: readonly LyraEntity[];
    limitedCommunities: readonly LyraCommunity[];
    limitedChunks: readonly LyraChunk[];
    relationshipRows: ReturnType<typeof relationshipRows>;
  };
  private typeLabelsCache?: { source: unknown; value: ReadonlyMap<string, string> };

  /** One lookup per `types` snapshot. A row without a string label is malformed and never claims
   *  its id, so a later valid record for the same id still resolves. */
  private get typeLabels(): ReadonlyMap<string, string> {
    const types = this.types;
    if (!this.typeLabelsCache || this.typeLabelsCache.source !== types) {
      const valid = firstByRetrievalIdentity(types, (type) =>
        isRecord(type) && typeof type.label === 'string' ? type.id : undefined
      );
      this.typeLabelsCache = {
        source: types,
        value: new Map(valid.map((type) => [type.id, type.label])),
      };
    }
    return this.typeLabelsCache.value;
  }
  private relationshipFocus: ReturnType<typeof captureComposedFocusRepair> = null;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!changed.has('provenance')) return;
    const row = shadowFocusTarget(this);
    if (row?.localName !== tag('path-strip')) return;
    const control = shadowFocusTarget(row) as HTMLElement | null;
    this.relationshipFocus = captureComposedFocusRepair(row, control);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'provenance-panel', true);
    const repair = this.relationshipFocus;
    this.relationshipFocus = null;
    if (repair?.candidate.isConnected) applyComposedFocusRepair(repair);
  }

  private toggleSection(section: Section): void {
    const expanded = !this.expandedSections[section];
    this.expandedSections = { ...this.expandedSections, [section]: expanded };
    this.emit('lr-retrieval-disclosure-change', { kind: 'section', section, expanded });
  }

  private renderSection(
    section: Section,
    count: number,
    body: () => TemplateResult
  ) {
    if (count === 0) return nothing;
    const expanded = this.expandedSections[section];
    const bodyId = `${this.sectionIdBase}-${section}`;
    return html`
      <div part="section">
        <button
          part="header"
          type="button"
          aria-expanded=${expanded ? 'true' : 'false'}
          aria-controls=${bodyId}
          @click=${() => this.toggleSection(section)}
        >
          <span part="toggle" aria-hidden="true">${chevronIcon()}</span>
          <span>${this.localize(PROVENANCE_SECTION_TITLE_KEY[section])}</span>
          <span part="count">${this.formatLocaleNumber(count)}</span>
        </button>
        <div part="body" id=${bodyId} ?hidden=${!expanded}>
          ${expanded ? body() : nothing}
          ${expanded && count > MAX_SECTION_ROWS ? html`<p part="limit" role="note">${this.localize('provenancePanelLimit', undefined, {
            count: this.formatLocaleNumber(MAX_SECTION_ROWS),
          })}</p>` : nothing}
        </div>
      </div>
    `;
  }

  override render(): TemplateResult {
    const p = this.provenance;
    if (!this.sectionsCache || this.sectionsCache.source !== p) {
      const value = deriveSections(p);
      this.sectionsCache = {
        source: p,
        value,
        limitedEntities: value.entities.slice(0, MAX_SECTION_ROWS),
        limitedCommunities: value.communities.slice(0, MAX_SECTION_ROWS),
        limitedChunks: value.chunks.slice(0, MAX_SECTION_ROWS),
        relationshipRows: relationshipRows(value.relationships),
      };
    }
    const sections = this.sectionsCache;
    const { entities, relationships, communities, chunks } = sections.value;
    const typeLabels = this.typeLabels;
    const allEmpty =
      entities.length === 0 &&
      relationships.length === 0 &&
      communities.length === 0 &&
      chunks.length === 0;
    const groupLabel = retrievalSemanticLabel(
      this,
      retrievalLabelOr(this.label, this.localize('provenancePanelLabel'))
    );
    const groupRole = retrievalSemanticRole(this, 'group');

    if (!p || allEmpty) {
      return html`<div
        part="base"
        role=${groupRole ?? nothing}
        aria-label=${groupLabel ?? nothing}
      >
        ${renderMissingNotice(this)}<lr-empty
          part="empty"
          .strings=${this.strings}
          heading=${this.localize('provenanceEmpty')}
        ></lr-empty>${renderInputLimit(this, 'provenance', () => this.localize('provenancePanelLabel'))}
      </div>`;
    }

    return html`
      <div
        part="base"
        role=${groupRole ?? nothing}
        aria-label=${groupLabel ?? nothing}
      >
        ${renderMissingNotice(this)}
        ${entities.length ? renderInputLimit(this, 'types', () => this.localize('graphQueryNodeTypeLabel')) : nothing}
        ${this.renderSection(
          'entities',
          entities.length,
          () => html`<div part="entity-row" class="entity-row">
            ${repeat(sections.limitedEntities, (entity) => entity.id, (entity) => {
              // Runtime rows may carry a missing or non-text label/type; neither may reach the chip
              // as coerced text. A missing label takes the chip's localized untitled name.
              const type = typeof entity.type === 'string' ? entity.type : '';
              const typeLabel = (type && typeLabels.get(type)) || type;
              return html`<lr-entity-chip
                entity-id=${entity.id}
                text=${typeof entity.label === 'string' ? entity.label : ''}
                type=${type}
                type-label=${typeLabel}
                .strings=${this.strings}
              ></lr-entity-chip>`;
            })}
          </div>`
        )}
        ${this.renderSection(
          'relationships',
          relationships.length,
          () => html`<div class="stack">
            ${repeat(sections.relationshipRows, (row) => row.key,
              (r) => html`<lr-path-strip .path=${r.path} .strings=${this.strings}></lr-path-strip>`
            )}
          </div>`
        )}
        ${this.renderSection(
          'communities',
          communities.length,
          () => html`<div class="stack">
            ${repeat(
              sections.limitedCommunities,
              (c) => c.id,
              (c) =>
                html`<lr-community-card
                  size="s"
                  .community=${c}
                  .strings=${this.strings}
                ></lr-community-card>`
            )}
          </div>`
        )}
        ${this.renderSection(
          'chunks',
          chunks.length,
          () => html`<lr-chunk-inspector
            size="s"
            .chunks=${sections.limitedChunks}
            .strings=${this.strings}
            .thresholds=${this.thresholds}
            @lr-toggle=${(event: LyraChunkInspectorEventMap['lr-toggle']) => {
              if (event.composedPath()[0] !== event.currentTarget) return;
              event.stopPropagation();
              this.emit('lr-retrieval-disclosure-change', {
                kind: 'chunk', section: 'chunks', chunkId: event.detail.itemId, expanded: event.detail.expanded,
              });
            }}
          ></lr-chunk-inspector>`
        )}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-provenance-panel': LyraProvenancePanel;
  }
}
