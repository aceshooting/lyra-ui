export type {} from '../../agent-tools/span-waterfall/span-waterfall.class.js';
export type {} from '../chunk-inspector/chunk-inspector.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { toLyraChunk } from '../../../internal/retrieval-chunk-row.js';
import {
  frameConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraSize,
} from '../../../internal/variants.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import { nextId } from '../../../internal/a11y.js';
import { chevronIcon } from '../../../internal/icons.js';
import type { RetrievalChunk } from '../../../ai/types.js';
import type { LyraChunk, LyraChunkInspectorEventMap } from '../chunk-inspector/chunk-inspector.class.js';
import type { LyraSpan } from '../../agent-tools/trace-tree/span.js';
import {
  firstByRetrievalIdentity,
  isRecord,
  isValidRetrievalChunk,
} from '../retrieval-identity.js';
import { hasRetrievalMetadata, renderRetrievalMetadata } from '../retrieval-metadata.js';
import { styles } from './retrieval-trace.styles.js';
import { retrievalSemanticLabel, retrievalSemanticRole } from '../retrieval-semantic-owner.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_retrievalStageEmbed, LYRA_DEFAULT_retrievalStageFilter, LYRA_DEFAULT_retrievalStageKindUnknown, LYRA_DEFAULT_retrievalStageQueryRewrite, LYRA_DEFAULT_retrievalStageRerank, LYRA_DEFAULT_retrievalStageRetrieve, LYRA_DEFAULT_retrievalTraceEmpty, LYRA_DEFAULT_retrievalTraceEvidenceToggle, LYRA_DEFAULT_retrievalTraceLabel, LYRA_DEFAULT_valueTruncated } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** One of the five fixed stages a retrieval pipeline moves through, in order. */
export type RetrievalStageKind =
  | 'query-rewrite'
  | 'embed'
  | 'retrieve'
  | 'rerank'
  | 'filter';

/**
 * Evidence backing one `RetrievalStage`, rendered in that stage's expandable evidence panel.
 * `chunks` reuses `RetrievalChunk` (`src/ai/types.ts`) verbatim -- the same shape a retrieval
 * step already produces -- and renders through `<lr-chunk-inspector>` rather than new chunk
 * markup, mapping `source.id -> sourceId` / `source.name -> title` and preserving the optional
 * document `locator` as the inspector's `anchor` (plus visible `page` for page locators).
 */
export interface RetrievalStageEvidence {
  /** Free-form text, e.g. the rewritten query string or an embedding model identifier. */
  text?: string;
  /** Chunks this stage produced or retained, in this stage's own order. */
  chunks?: RetrievalChunk[];
  /** Arbitrary stage facts (e.g. filter criteria, embedding dimensions), rendered as a plain key/value list. */
  metadata?: Record<string, unknown>;
}

/**
 * One stage in a retrieval pipeline. Projected to one `LyraSpan` for the internal
 * `<lr-span-waterfall>` timeline -- `id`/`startMs`/`endMs`/`status` map straight across, `kind`
 * maps onto whichever existing `LyraSpan['kind']` fits best (`embed` -> `'embedding'`, `retrieve`
 * -> `'retriever'`, `query-rewrite` -> `'llm'`, `rerank`/`filter` -> `'tool'`), and the visible
 * bar name is `label` (if set) or the stage's own localized default for `kind`.
 * An unrecognized runtime kind uses a localized unknown label; an explicit unknown status
 * remains neutral in the shared timeline.
 */
export interface RetrievalStage {
  id: string;
  kind: RetrievalStageKind;
  /** Overrides the localized default label for `kind` (e.g. a specific embedding-model name). */
  label?: string;
  /** Milliseconds relative to the trace start. */
  startMs: number;
  /** Milliseconds relative to the trace start. Absent while the stage is still running. */
  endMs?: number;
  /** Same vocabulary as `LyraSpan.status`. */
  status: LyraSpan['status'];
  /** Secondary text under the stage name, e.g. "12 chunks, top score 0.87". */
  detail?: string;
  evidence?: RetrievalStageEvidence;
}

const STAGE_SPAN_KIND: Record<RetrievalStageKind, LyraSpan['kind']> = {
  'query-rewrite': 'llm',
  embed: 'embedding',
  retrieve: 'retriever',
  rerank: 'tool',
  filter: 'tool',
};

/** Free-form evidence text is caller data; anything but nonempty text is omitted. */
function evidenceText(evidence: RetrievalStageEvidence): string {
  return typeof evidence.text === 'string' ? evidence.text : '';
}

/** `this.localize()` key per stage kind. */
const STAGE_LABEL: Record<RetrievalStageKind, { key: string }> = {
  'query-rewrite': { key: 'retrievalStageQueryRewrite' },
  embed: { key: 'retrievalStageEmbed' },
  retrieve: { key: 'retrievalStageRetrieve' },
  rerank: { key: 'retrievalStageRerank' },
  filter: { key: 'retrievalStageFilter' },
};

/** Evidence rows rendered at once: the internal waterfall's default 500-bar ceiling, so the
 *  evidence list never mounts rows for far more stages than the timeline draws. */
const MAX_RENDERED_EVIDENCE_ROWS = 500;

/** Whether the timeline can place `stage`: a record with a finite numeric `startMs`, and an `endMs` that is
 *  either absent or finite. The internal waterfall omits any other stage, so the evidence list
 *  omits it too and the two views always describe the same stages. */
function hasPlaceableTiming(stage: unknown): stage is RetrievalStage {
  if (!isRecord(stage)) return false;
  const { startMs, endMs } = stage;
  return (
    typeof startMs === 'number' &&
    Number.isFinite(startMs) &&
    (endMs == null || (typeof endMs === 'number' && Number.isFinite(endMs)))
  );
}

function sameNames(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
  return true;
}

/** Runtime boundary for a stage's evidence chunks -- mirrors retrieval-compare.class.ts's
 *  `orderedChunks` filter so a malformed or non-array `chunks` degrades to an empty list instead
 *  of crashing `toLyraChunk`. */
function validChunks(evidence: RetrievalStageEvidence | undefined): RetrievalChunk[] {
  return Array.isArray(evidence?.chunks)
    ? evidence.chunks.filter(isValidRetrievalChunk)
    : [];
}

export interface LyraRetrievalTraceEventMap {
  'lr-stage-select': CustomEvent<{ stageId: string }>;
  'lr-retrieval-disclosure-change': CustomEvent<LyraRetrievalTraceDisclosureDetail>;
  'lr-stage-chunk-action': CustomEvent<LyraEventDetailSnapshot<LyraRetrievalTraceChunkActionDetail>>;
}

/** The stage or evidence chunk whose disclosure changed. */
export type LyraRetrievalTraceDisclosureDetail =
  | Readonly<{ kind: 'stage'; stageId: string; expanded: boolean }>
  | Readonly<{ kind: 'chunk'; stageId: string; chunkId: string; expanded: boolean }>;

/** Stage-correlated replacement for nested chunk-inspector events. */
export type LyraRetrievalTraceChunkActionDetail =
  | {
      stageId: string;
      action: 'open';
      chunkId: string;
      sourceId: string;
      anchor?: NonNullable<LyraChunk['anchor']>;
    }
  | { stageId: string; action: 'expand'; chunkId: string; expanded: boolean };

/**
 * `<lr-retrieval-trace>` — a retrieval pipeline's stage timeline (query rewriting, embedding,
 * retrieval, reranking, filtering), rendered through `<lr-span-waterfall>`'s existing
 * time-scaled bar rendering, plus a disclosure list below it exposing each stage's evidence:
 * free-form text, retrieved/reranked/filtered chunks via `<lr-chunk-inspector>`, and/or arbitrary
 * stage metadata. Never fetches, ranks, or computes retrieval results itself.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * A stage whose `startMs` is not a finite number, or whose `endMs` is present but not finite, is
 * omitted from both the timeline and the evidence list. At most the first 500 stages render
 * evidence rows, matching the timeline's own 500-bar ceiling; `[part="limit"]` discloses the rest.
 *
 * @customElement lr-retrieval-trace
 * @event lr-stage-select - A stage's bar was activated in the timeline (click, Enter, Space). `detail: { stageId }`.
 * @event lr-retrieval-disclosure-change - A stage disclosure changed, including when timeline
 *   selection opens it, or an evidence chunk changed. Details include `kind`, `stageId`,
 *   `expanded`, and `chunkId` for a chunk.
 * @event lr-stage-chunk-action - A chunk inside a stage was opened or expanded. The discriminated
 *   detail always includes `stageId` and `action`, so consumers never infer ownership from DOM ancestry.
 * @csspart base - The root wrapper.
 * @csspart timeline - The internal `<lr-span-waterfall>` element.
 * @csspart evidence-list - The wrapper around every stage's evidence disclosure row. Omitted when no stage has evidence.
 * @csspart evidence-row - One stage's evidence disclosure row. Omitted for a stage with no evidence.
 * @csspart evidence-toggle - A stage's evidence disclosure `<button>`.
 * @csspart evidence-toggle-icon - The disclosure button's chevron glyph.
 * @csspart evidence-body - A stage's evidence content wrapper, hidden while collapsed.
 * @csspart evidence-text - A stage's free-form text evidence.
 * @csspart evidence-metadata - A stage's key/value metadata list (a `<dl>`).
 * @csspart evidence-metadata-row - One metadata entry's `<dt>`/`<dd>` pair wrapper, inside `evidence-metadata`.
 * @csspart evidence-metadata-key - One metadata entry's key (a `<dt>`).
 * @csspart evidence-metadata-value - One metadata entry's value (a `<dd>`).
 * @csspart metadata - Shared metadata list part; `evidence-metadata` remains an alias.
 * @csspart metadata-entry - Shared metadata pair part; `evidence-metadata-row` remains an alias.
 * @csspart metadata-term - Shared metadata key part; `evidence-metadata-key` remains an alias.
 * @csspart metadata-value - Shared metadata value part; `evidence-metadata-value` remains an alias.
 * @csspart chunk-inspector - The stage-owned chunk inspector; its generic child actions are
 *   stopped and re-emitted as `lr-stage-chunk-action`.
 * @cssprop [--lr-retrieval-trace-active-border-color=var(--lr-color-brand)] - Border color of the
 *   `[part="evidence-row"]` whose stage matches `activeStageId`.
 * @csspart empty - The empty-state container.
 * @csspart limit - Localized notice shown when a `stages` assignment exceeds the shared collection
 *   snapshot limits, or when more than 500 stages would render evidence rows.
 * @status stable
 * @since 4.1.0
 */
export class LyraRetrievalTrace extends LyraElement<LyraRetrievalTraceEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    retrievalStageEmbed: LYRA_DEFAULT_retrievalStageEmbed,
    retrievalStageFilter: LYRA_DEFAULT_retrievalStageFilter,
    retrievalStageKindUnknown: LYRA_DEFAULT_retrievalStageKindUnknown,
    retrievalStageQueryRewrite: LYRA_DEFAULT_retrievalStageQueryRewrite,
    retrievalStageRerank: LYRA_DEFAULT_retrievalStageRerank,
    retrievalStageRetrieve: LYRA_DEFAULT_retrievalStageRetrieve,
    retrievalTraceEmpty: LYRA_DEFAULT_retrievalTraceEmpty,
    retrievalTraceEvidenceToggle: LYRA_DEFAULT_retrievalTraceEvidenceToggle,
    retrievalTraceLabel: LYRA_DEFAULT_retrievalTraceLabel,
    treeLimit: LYRA_DEFAULT_treeLimit,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
    valueTruncated: LYRA_DEFAULT_valueTruncated,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['stages']);

  static override styles = [LyraElement.styles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-stage-chunk-action',
    'lr-retrieval-disclosure-change',
  ]);

  /** The pipeline's stages, in any order -- the internal timeline sorts them by `startMs`. */
  @property({ attribute: false }) stages: readonly RetrievalStage[] = [];
  /** Controlled selection, forwarded verbatim to the internal `<lr-span-waterfall>`'s `activeSpanId`. */
  @property({ attribute: 'active-stage-id' }) activeStageId: string | null =
    null;
  /** Accessible name for the internal timeline; omitting it keeps the timeline's localized default
   *  and an explicit empty string clears it. A host `aria-label` independently names the trace as
   *  a whole. */
  @property() label?: string;
  private _size: LyraSize = 'm';
  private _frame: LyraFrame = 'card';
  /** Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens evidence toggle and body padding; `m` (the default) and larger keep the full padding.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps each evidence row's bordered box. `'plain'` removes the border and corner radius from every `[part="evidence-row"]`, for use inside an already-bordered container.
   * @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame { return this._frame; }
  set frame(next: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', next);
    const old = this._frame;
    if (old === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', old);
  }

  /** Ids of stages whose evidence panel is open. Absence means collapsed -- every stage starts collapsed. */
  @state() private expandedStageIds = new Set<string>();

  private readonly evidenceDomIdPrefix = nextId('retrieval-trace-evidence');

  /** `stages`, deduped to the first stage for each nonblank `id` -- keeps the timeline (which
   *  `<lr-span-waterfall>` already dedupes internally) and the evidence list (rendered one row
   *  per entry here) in agreement, and keeps `expandedStageIds`/`activeStageId` comparisons keyed
   *  by an id that identifies exactly one stage. */
  private normalizedStagesCache?: { source: unknown; value: RetrievalStage[] };

  private get normalizedStages(): RetrievalStage[] {
    if (this.normalizedStagesCache?.source !== this.stages)
      this.normalizedStagesCache = {
        source: this.stages,
        value: firstByRetrievalIdentity(
          Array.isArray(this.stages) ? this.stages.filter(hasPlaceableTiming) : [],
          (stage) => stage.id
        ),
      };
    return this.normalizedStagesCache.value;
  }

  /** The projected timeline spans, rebuilt only when the stages or their resolved names change. */
  private spansCache?: { stages: readonly RetrievalStage[]; names: readonly string[]; value: LyraSpan[] };

  private timelineSpans(stages: readonly RetrievalStage[], names: readonly string[]): LyraSpan[] {
    const cached = this.spansCache;
    if (cached?.stages === stages && sameNames(cached.names, names)) return cached.value;
    const value = this.toSpans(stages, names);
    this.spansCache = { stages, names, value };
    return value;
  }

  /** One inspector row array per evidence object, so an unrelated update never re-snapshots it. */
  private readonly stageChunkRows = new WeakMap<RetrievalStageEvidence, LyraChunk[]>();

  private stageChunks(evidence: RetrievalStageEvidence): LyraChunk[] {
    let rows = this.stageChunkRows.get(evidence);
    if (!rows)
      this.stageChunkRows.set(evidence, (rows = validChunks(evidence).map(toLyraChunk)));
    return rows;
  }

  private hasEvidence(
    evidence: RetrievalStageEvidence | undefined
  ): evidence is RetrievalStageEvidence {
    return (
      typeof evidence === 'object' &&
      evidence !== null &&
      (evidenceText(evidence) !== '' ||
        this.stageChunks(evidence).length > 0 ||
        hasRetrievalMetadata(evidence.metadata))
    );
  }

  private stageLabel(stage: RetrievalStage): string {
    if (typeof stage.label === 'string' && stage.label) return stage.label;
    const entry = typeof stage.kind === 'string' && Object.hasOwn(STAGE_LABEL, stage.kind) ? STAGE_LABEL[stage.kind as RetrievalStageKind] : undefined;
    if (!entry) devWarnOnce(
      'lr-retrieval-trace:unknown-kind',
      `<lr-retrieval-trace>: unknown stage kind ${JSON.stringify(typeof stage.kind === 'string' ? stage.kind.slice(0, 80) : typeof stage.kind)}; rendering a localized unknown label.`
    );
    return entry ? this.localize(entry.key) : this.localize('retrievalStageKindUnknown');
  }

  private toSpans(
    stages: readonly RetrievalStage[],
    names: readonly string[]
  ): LyraSpan[] {
    return stages.map(
      (stage, index): LyraSpan => ({
        id: stage.id,
        name: names[index]!,
        kind: typeof stage.kind === 'string' && Object.hasOwn(STAGE_SPAN_KIND, stage.kind) ? STAGE_SPAN_KIND[stage.kind as RetrievalStageKind] : 'tool',
        startMs: stage.startMs,
        endMs: stage.endMs,
        status: stage.status,
        detail: stage.detail,
      })
    );
  }

  private toggleEvidence(stageId: string): void {
    this.setEvidenceExpanded(stageId, !this.expandedStageIds.has(stageId));
  }

  private setEvidenceExpanded(stageId: string, expanded: boolean): void {
    const next = new Set(this.expandedStageIds);
    if (expanded) next.add(stageId);
    else next.delete(stageId);
    this.expandedStageIds = next;
    this.emit('lr-retrieval-disclosure-change', { kind: 'stage', stageId, expanded });
  }

  private onStageSelect = (e: CustomEvent<{ spanId: string }>): void => {
    if (e.composedPath()[0] !== e.currentTarget) return;
    e.stopPropagation();
    const { spanId: stageId } = e.detail;
    this.emit('lr-stage-select', { stageId });
    const stage = this.normalizedStages.find((s) => s.id === stageId);
    if (
      stage &&
      this.hasEvidence(stage.evidence) &&
      !this.expandedStageIds.has(stageId)
    ) {
      this.setEvidenceExpanded(stageId, true);
    }
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('stages')) {
      const ids = new Set(this.normalizedStages.map((s) => s.id));
      let pruned: Set<string> | null = null;
      for (const id of this.expandedStageIds) {
        if (!ids.has(id)) {
          pruned ??= new Set(this.expandedStageIds);
          pruned.delete(id);
        }
      }
      if (pruned) this.expandedStageIds = pruned;
    }
  }

  private renderEvidenceBody(stage: RetrievalStage): TemplateResult {
    const evidence = stage.evidence!;
    const chunks = this.stageChunks(evidence);
    const text = evidenceText(evidence);
    return html`
      ${text
        ? html`<p part="evidence-text">${text}</p>`
        : nothing}
      ${chunks.length > 0
        ? html`<lr-chunk-inspector
            part="chunk-inspector"
            size="s"
            .strings=${this.strings}
            .chunks=${chunks}
            @lr-toggle=${(event: LyraChunkInspectorEventMap['lr-toggle']) => {
              if (event.composedPath()[0] !== event.currentTarget) return;
              event.stopPropagation();
              this.emit('lr-stage-chunk-action', {
                stageId: stage.id,
                action: 'expand',
                chunkId: event.detail.itemId,
                expanded: event.detail.expanded,
              });
              this.emit('lr-retrieval-disclosure-change', {
                kind: 'chunk', stageId: stage.id, chunkId: event.detail.itemId, expanded: event.detail.expanded,
              });
            }}
            @lr-chunk-open=${(event: LyraChunkInspectorEventMap['lr-chunk-open']) => {
              if (event.composedPath()[0] !== event.currentTarget) return;
              event.stopPropagation();
              this.emit('lr-stage-chunk-action', {
                stageId: stage.id,
                action: 'open',
                ...event.detail,
              });
            }}
          ></lr-chunk-inspector>`
        : nothing}
      ${renderRetrievalMetadata(evidence.metadata, this.effectiveLocale, this.localize('valueInvalid'), this.localize('valueTruncated'), true)}
    `;
  }

  private renderEvidenceRow(
    stage: RetrievalStage,
    occurrenceIndex: number,
    label: string
  ): TemplateResult | typeof nothing {
    if (!this.hasEvidence(stage.evidence)) return nothing;
    const expanded = this.expandedStageIds.has(stage.id);
    // The occurrence index keeps repeated references to the exact same caller object distinct;
    // the per-instance prefix keeps parallel trace instances distinct without exposing a raw
    // caller-controlled stage id in the DOM.
    const bodyId = `${this.evidenceDomIdPrefix}-${occurrenceIndex}`;
    return html`
      <div
        part="evidence-row"
        data-id=${stage.id}
        ?data-active=${this.activeStageId === stage.id}
      >
        <button
          part="evidence-toggle"
          type="button"
          aria-expanded=${expanded ? 'true' : 'false'}
          aria-controls=${bodyId}
          @click=${() => this.toggleEvidence(stage.id)}
        >
          <span part="evidence-toggle-icon" aria-hidden="true"
            >${chevronIcon()}</span
          >
          <span
            >${this.localize('retrievalTraceEvidenceToggle', undefined, {
              label,
            })}</span
          >
        </button>
        <div part="evidence-body" id=${bodyId} ?hidden=${!expanded}>
          ${expanded ? this.renderEvidenceBody(stage) : nothing}
        </div>
      </div>
    `;
  }

  override render(): TemplateResult {
    const stages = this.normalizedStages;
    const names = stages.map((stage) => this.stageLabel(stage));
    // Forward only the distinct timeline label; the nested waterfall supplies its own localized
    // purpose when it is omitted.
    const label = this.label;
    const groupLabel = retrievalSemanticLabel(this, this.localize('retrievalTraceLabel'));
    const truncation = publicCollectionTruncation(this, 'stages');
    const evidenceCapped = stages.length > MAX_RENDERED_EVIDENCE_ROWS;
    const evidenceStages = evidenceCapped ? stages.slice(0, MAX_RENDERED_EVIDENCE_ROWS) : stages;
    const hasAnyEvidence = evidenceStages.some((s) => this.hasEvidence(s.evidence));
    return html`
      <div part="base" role=${retrievalSemanticRole(this, 'group') ?? nothing} aria-label=${groupLabel ?? nothing}>
        ${stages.length === 0 ? html`<lr-empty part="empty" .strings=${this.strings} heading=${this.localize('retrievalTraceEmpty')}></lr-empty>` : nothing}
        <lr-span-waterfall
          part="timeline"
          .strings=${this.strings}
          .spans=${this.timelineSpans(stages, names)}
          .activeSpanId=${this.activeStageId}
          .label=${label}
          @lr-span-select=${this.onStageSelect}
        ></lr-span-waterfall>
        ${hasAnyEvidence
          ? html`<div part="evidence-list">
              ${repeat(evidenceStages, (stage) => stage.id, (stage, index) => this.renderEvidenceRow(stage, index, names[index]!))}
            </div>`
          : nothing}
        ${truncation || evidenceCapped
          ? html`<p part="limit" role="note">${this.localize('treeLimit', undefined, {
              count: this.formatLocaleNumber(evidenceCapped ? MAX_RENDERED_EVIDENCE_ROWS : truncation!.retained),
            })}</p>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-retrieval-trace': LyraRetrievalTrace;
  }
}
