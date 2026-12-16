export type {} from '../../data/stat/stat.class.js';
export type {} from '../citation-badge/citation-badge.class.js';
export type {} from '../../overlays/empty/empty.class.js';
export type {} from '../claim-evidence/claim-evidence.class.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  getOwnDataDescriptor,
  ownDataDescriptorValue,
  hasUnsafeOwnDescriptor,
  readOwnDataValue,
  projectFrozenRows,
  projectStringList as projectDescriptorStringList,
  MISSING_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import {
  finiteCount,
  finiteRange,
} from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isRovingTargetAvailable, resolveListMove } from '../../../internal/list-navigation.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  isComposedFocusAvailable,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { tag } from '../../../internal/prefix.js';
import { projectGroundedClaim } from '../grounded-claim-projection.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import type { LyraVariant } from '../../../internal/variants.js';
import type {
  Citation,
  CitationSelectEventDetail,
  GroundedClaim,
  GroundingAssessment,
} from '../../../ai/types.js';
import { styles } from './grounding-summary.styles.js';
import { resolveScoreTiers, type LyraScoreThresholds } from '../../../internal/score-tiers.js';
export type { LyraScoreThresholds } from '../../../internal/score-tiers.js';
import {
  retrievalSemanticLabel,
  retrievalSemanticRole,
} from '../retrieval-semantic-owner.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_groundingSummaryCitationsLimit, LYRA_DEFAULT_groundingSummaryConfidenceLabel, LYRA_DEFAULT_groundingSummaryCoverageLabel, LYRA_DEFAULT_groundingSummaryEmpty, LYRA_DEFAULT_groundingSummaryEvidenceHeading, LYRA_DEFAULT_groundingSummaryEvidenceSpan, LYRA_DEFAULT_groundingSummaryLabel, LYRA_DEFAULT_groundingSummarySupportedLabel, LYRA_DEFAULT_groundingSummaryUnsupportedLabel, LYRA_DEFAULT_groundingSummaryWarningsHeading, LYRA_DEFAULT_groundingSummaryWarningsLimit } from '../../../internal/default-strings/retrieval.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraGroundingSummaryEventMap {
  'lr-citation-select': CustomEvent<LyraEventDetailSnapshot<CitationSelectEventDetail>>;
  'lr-citation-open': CustomEvent<LyraEventDetailSnapshot<CitationSelectEventDetail>>;
  'lr-claim-select': CustomEvent<LyraEventDetailSnapshot<{ claim: GroundedClaim }>>;
}

const MAX_PROJECTED_GROUNDING_ROWS = 10_000;

type CitationEventName = 'lr-citation-select' | 'lr-citation-open';

const DEFAULT_TIERS: LyraScoreThresholds = { high: 0.8, medium: 0.5 };

/** Caps how many evidence citations mount as `[part="evidence-item"]` rows. This is a rendering
 *  budget, distinct from and much smaller than `MAX_PROJECTED_GROUNDING_ROWS` (a DoS-safety
 *  descriptor-read ceiling on the raw input, not a UI cap) -- matches the 500-row ceiling used by
 *  every other bounded list in this library (e.g. `lr-task-list`'s `MAX_RENDERED_TASKS`). */
const MAX_RENDERED_GROUNDING_CITATIONS = 500;

/** Caps how many `assessment.warnings` mount as `[part="warning"]` items, matching the citation
 *  render budget; `[part="warnings-count"]` still reports every projected warning. */
const MAX_RENDERED_GROUNDING_WARNINGS = 500;

interface GroundingFocusRepair {
  readonly snapshot: ComposedFocusRepairSnapshot;
  /** The shadow-level element that held focus (a citation badge or the claims child). */
  readonly holder: Element;
  readonly citationId: string | undefined;
  readonly citationIndex: number;
}

interface CanonicalRange {
  readonly start: number;
  readonly end: number;
}

interface CanonicalClaim {
  /** The admitted source remains opaque and is used only for the outer public event. */
  readonly source: GroundedClaim;
  /** Safe, frozen input passed to the composed claim-evidence child. */
  readonly input: GroundedClaim;
  readonly id: string;
}

interface CanonicalCitation {
  /** The admitted source remains opaque and is used only for the outer public event. */
  readonly source: Citation;
  /** Safe, frozen input passed to the composed claim-evidence child. */
  readonly input: Citation;
  readonly id: string;
  readonly sourceId?: string;
  readonly label?: string;
  readonly span?: CanonicalRange;
}

interface CanonicalAssessment {
  readonly supportedClaims: number;
  readonly unsupportedClaims: number;
  readonly coverage: number;
  readonly confidence?: number;
  readonly warnings: readonly string[];
  readonly claims: readonly CanonicalClaim[];
}

const EMPTY_CANONICAL_CLAIMS: readonly CanonicalClaim[] = Object.freeze([]);
const EMPTY_CANONICAL_CITATIONS: readonly CanonicalCitation[] = Object.freeze(
  []
);
const EMPTY_WARNINGS: readonly string[] = Object.freeze([]);

function nestedEventDetailValue(
  event: CustomEvent<unknown>,
  property: PropertyKey
): unknown {
  const detail = event.detail;
  if (detail === null || typeof detail !== 'object') return undefined;
  return readOwnDataValue(detail, property);
}

function projectStringList(value: unknown): readonly string[] | undefined {
  return projectDescriptorStringList(value, MAX_PROJECTED_GROUNDING_ROWS);
}

function projectRange(value: unknown): CanonicalRange | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      return undefined;
    const startDescriptor = getOwnDataDescriptor(value, 'start');
    const endDescriptor = getOwnDataDescriptor(value, 'end');
    if (hasUnsafeOwnDescriptor([startDescriptor, endDescriptor])) return undefined;
    const start = ownDataDescriptorValue(startDescriptor);
    const end = ownDataDescriptorValue(endDescriptor);
    if (typeof start !== 'number' || typeof end !== 'number' ||
        !Number.isFinite(start) || !Number.isFinite(end)) return undefined;
    return Object.freeze({ start, end });
  } catch {
    return undefined;
  }
}

function projectClaim(value: unknown): CanonicalClaim | undefined {
  const projected = projectGroundedClaim(value);
  if (!projected) return undefined;
  const { source, ...fields } = projected;
  const input = Object.freeze({ ...fields, status: fields.status as GroundedClaim['status'] });
  return Object.freeze({ source, input, id: projected.id });
}

function projectCitation(value: unknown): CanonicalCitation | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const chunkIdDescriptor = getOwnDataDescriptor(value, 'chunkId');
    const sourceIdDescriptor = getOwnDataDescriptor(value, 'sourceId');
    const spanDescriptor = getOwnDataDescriptor(value, 'span');
    const labelDescriptor = getOwnDataDescriptor(value, 'label');
    const quoteDescriptor = getOwnDataDescriptor(value, 'quote');
    if (
      hasUnsafeOwnDescriptor([
        idDescriptor,
        chunkIdDescriptor,
        sourceIdDescriptor,
        spanDescriptor,
        labelDescriptor,
        quoteDescriptor,
      ])
    )
      return undefined;

    const id = ownDataDescriptorValue(idDescriptor);
    if (typeof id !== 'string' || id.trim().length === 0) return undefined;
    const chunkId = ownDataDescriptorValue(chunkIdDescriptor);
    const sourceId = ownDataDescriptorValue(sourceIdDescriptor);
    const spanValue = ownDataDescriptorValue(spanDescriptor);
    const label = ownDataDescriptorValue(labelDescriptor);
    const quote = ownDataDescriptorValue(quoteDescriptor);
    const span = projectRange(spanValue);
    const input = Object.freeze({
      id,
      ...(typeof chunkId === 'string' ? { chunkId } : {}),
      ...(typeof sourceId === 'string' ? { sourceId } : {}),
      ...(span === undefined ? {} : { span }),
      ...(typeof label === 'string' ? { label } : {}),
      ...(typeof quote === 'string' ? { quote } : {}),
    });
    return Object.freeze({
      source: value as Citation,
      input,
      id,
      ...(typeof sourceId === 'string' ? { sourceId } : {}),
      ...(typeof label === 'string' ? { label } : {}),
      ...(span === undefined ? {} : { span }),
    });
  } catch {
    return undefined;
  }
}

function projectRows<T extends { readonly id: string }>(
  value: unknown,
  project: (entry: unknown) => T | undefined,
  empty: readonly T[]
): readonly T[] {
  return projectFrozenRows(value, project, MAX_PROJECTED_GROUNDING_ROWS, empty, (row) => row.id);
}

function projectAssessment(value: unknown): CanonicalAssessment | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      return undefined;
    const supportedClaimsDescriptor = getOwnDataDescriptor(value, 'supportedClaims');
    const unsupportedClaimsDescriptor = getOwnDataDescriptor(value, 'unsupportedClaims');
    const coverageDescriptor = getOwnDataDescriptor(value, 'coverage');
    const confidenceDescriptor = getOwnDataDescriptor(value, 'confidence');
    const warningsDescriptor = getOwnDataDescriptor(value, 'warnings');
    const claimsDescriptor = getOwnDataDescriptor(value, 'claims');
    if (
      hasUnsafeOwnDescriptor([
        supportedClaimsDescriptor,
        unsupportedClaimsDescriptor,
        coverageDescriptor,
        confidenceDescriptor,
        warningsDescriptor,
        claimsDescriptor,
      ])
    )
      return undefined;

    const supportedClaims = ownDataDescriptorValue(supportedClaimsDescriptor);
    const unsupportedClaims = ownDataDescriptorValue(unsupportedClaimsDescriptor);
    const coverage = ownDataDescriptorValue(coverageDescriptor);
    const confidence = ownDataDescriptorValue(confidenceDescriptor);
    const warningsValue = ownDataDescriptorValue(warningsDescriptor);
    const claimsValue = ownDataDescriptorValue(claimsDescriptor);
    const warnings =
      warningsDescriptor === MISSING_OWN_DATA_DESCRIPTOR || warningsValue === undefined
        ? EMPTY_WARNINGS
        : projectStringList(warningsValue) ?? EMPTY_WARNINGS;
    const claims =
      claimsDescriptor === MISSING_OWN_DATA_DESCRIPTOR || claimsValue === undefined
        ? EMPTY_CANONICAL_CLAIMS
        : projectRows(claimsValue, projectClaim, EMPTY_CANONICAL_CLAIMS);
    return Object.freeze({
      supportedClaims: typeof supportedClaims === 'number' ? supportedClaims : 0,
      unsupportedClaims:
        typeof unsupportedClaims === 'number' ? unsupportedClaims : 0,
      coverage: typeof coverage === 'number' ? coverage : 0,
      // Confidence is optional, so a non-finite score is absent rather than a zero-percent danger stat.
      ...(typeof confidence === 'number' && Number.isFinite(confidence) ? { confidence } : {}),
      warnings,
      claims,
    });
  } catch {
    return undefined;
  }
}

/**
 * `<lr-grounding-summary>` -- the claim-level scorecard for one generated answer: supported/
 * unsupported claim counts, citation coverage, an optional confidence score, any warnings, and
 * (when `citations` is supplied) a list of evidence citations linking back to their exact spans.
 * Consumes `GroundingAssessment` from `src/ai/types.ts` directly as its primary input. Pure
 * projection + event conduit: never fetches or computes an assessment itself.
 *
 * Composes `<lr-stat>` for every numeric display (claim counts, coverage, confidence) and
 * `<lr-citation-badge>` for each evidence entry -- this component defines no numeric-badge or
 * citation-link markup of its own.
 *
 * This component contains `<lr-citation-badge>`'s raw `lr-citation-activate` and `lr-citation-open`
 * events and emits the richer `lr-citation-select` and `lr-citation-open` (`detail: { citation }`,
 * `CitationSelectEventDetail` from `src/ai/types.ts`) carrying the full `Citation` -- including its
 * `span` -- since a bare `sourceId`/`index` pair can't by itself tell a host which exact evidence
 * span to jump to. A `span` that is not a `{ start, end }` pair of finite numbers is treated as
 * absent, and so is a non-finite `assessment.confidence` (its stat is omitted).
 *
 * Public collection sequences are bounded, frozen snapshots. The assessment and admitted
 * claim/citation source identities remain opaque while descriptor-safe projections copy fields
 * used for display, lookup, and composition once; later rendering and events never reread a
 * source record. Create a new collection and reassign it after changes; mutating the assigned
 * array does not update the view. Blank claim/citation ids and later duplicates are ignored before
 * counts, lookup, rendering, or activation. The first record for an id wins.
 *
 * At most 500 citations render as `[part="evidence-item"]` rows; a `citations` array past that
 * length still reports its true count in `[part="evidence-count"]` but renders a localized
 * `[part="limit"]` notice after the list rather than mounting an unbounded number of rows. The
 * full citation set is still forwarded to a composed `<lr-claim-evidence>` for claim-to-citation
 * lookup, which applies its own render cap on the claims it lists. Warnings follow the same
 * 500-item budget: `[part="warnings-count"]` reports every warning, and a localized
 * `[part="warnings-limit"]` notice follows a capped `[part="warnings-list"]`.
 *
 * Composed children receive this component's `.strings` overrides. When an update removes the
 * focused evidence badge or claims detail (removed citations, `without-claims`, a cleared
 * assessment), focus moves to the same or nearest remaining badge, else to the `base` surface,
 * unless it already moved elsewhere.
 *
 * @customElement lr-grounding-summary
 * @event lr-citation-select - An evidence citation badge was activated. `detail: { citation }`.
 * @event lr-citation-open - An evidence citation badge's full-preview affordance was triggered
 *   (double-click, or Space). `detail: { citation }`.
 * @event lr-claim-select - A composed claim-evidence row was activated. `detail: { claim }`.
 * @csspart base - The root wrapper. It owns `role="group"` and the fallback name unless a
 *   non-empty host `aria-label` makes the host the sole overall owner. Programmatically focusable
 *   (`tabindex="-1"`) as the last focus-repair target.
 * @csspart stats - Container for the claim-count/coverage/confidence `<lr-stat>` row.
 * @csspart warnings - Wrapper for the warnings section. Omitted when there are no warnings.
 * @csspart warnings-heading - The "Warnings" heading text (a `<span>` under `heading-level="none"`).
 * @csspart warnings-count - The warnings count.
 * @csspart warnings-list - The `<ul>` of warning messages.
 * @csspart warning - One warning `<li>`.
 * @csspart warnings-limit - Localized notice shown when warnings exceed the 500-item render ceiling.
 * @csspart evidence - Wrapper for the evidence section. Omitted when `citations` is empty.
 * @csspart evidence-heading - The "Evidence" heading text (a `<span>` under `heading-level="none"`).
 * @csspart evidence-count - The evidence count.
 * @csspart evidence-item - One citation's row (badge + always-visible label/span text).
 * @csspart evidence-label - A citation's `label`, shown next to its badge (omitted when unset).
 * @csspart evidence-span - A citation's formatted `span` range, shown next to its badge (omitted
 *   when `span` is unset).
 * @csspart evidence-list - The semantic list containing the evidence citations.
 * @csspart limit - Localized notice shown when `citations` exceeds the 500-citation render ceiling.
 * @csspart claims - Claim-level evidence, when present and enabled.
 * @csspart empty - The empty-state message, shown when `assessment` is `null`.
 * @status stable
 * @since 4.1.0
 */
export class LyraGroundingSummary extends LyraElement<LyraGroundingSummaryEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    groundingSummaryCitationsLimit: LYRA_DEFAULT_groundingSummaryCitationsLimit,
    groundingSummaryConfidenceLabel: LYRA_DEFAULT_groundingSummaryConfidenceLabel,
    groundingSummaryCoverageLabel: LYRA_DEFAULT_groundingSummaryCoverageLabel,
    groundingSummaryEmpty: LYRA_DEFAULT_groundingSummaryEmpty,
    groundingSummaryEvidenceHeading: LYRA_DEFAULT_groundingSummaryEvidenceHeading,
    groundingSummaryEvidenceSpan: LYRA_DEFAULT_groundingSummaryEvidenceSpan,
    groundingSummaryLabel: LYRA_DEFAULT_groundingSummaryLabel,
    groundingSummarySupportedLabel: LYRA_DEFAULT_groundingSummarySupportedLabel,
    groundingSummaryUnsupportedLabel: LYRA_DEFAULT_groundingSummaryUnsupportedLabel,
    groundingSummaryWarningsHeading: LYRA_DEFAULT_groundingSummaryWarningsHeading,
    groundingSummaryWarningsLimit: LYRA_DEFAULT_groundingSummaryWarningsLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private rovingEvidenceId = '';

  private onEvidenceKeyDown(event: KeyboardEvent, index: number, count: number): void {
    if (event.defaultPrevented) return;
    const badges = this.shadowRoot?.querySelectorAll<HTMLElement>(`[part="evidence-list"] ${tag('citation-badge')}`);
    const next = resolveListMove(event, {
      count, current: index, orientation: 'vertical',
      isAvailable: (candidate) => {
        const badge = badges?.[candidate];
        const button = badge?.shadowRoot?.querySelector<HTMLButtonElement>('[part="base"]');
        return Boolean(badge && button && isRovingTargetAvailable(badge) && isRovingTargetAvailable(button));
      },
    });
    if (next === null) return;
    event.preventDefault();
    const badge = badges?.[next];
    badge?.shadowRoot?.querySelector<HTMLButtonElement>('[part="base"]')?.focus();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'assessment',
    'citations',
  ]);
  /** Assessment is a closed schema projected below without generic record enumeration. */
  protected static override readonly identityCollectionObjectProperties =
    Object.freeze(['assessment']);
  /** Citation records carry opaque caller fields returned by the public selection event. */
  protected static override readonly identityCollectionProperties = Object.freeze([
    'citations',
  ]);

  static override styles = [LyraElement.styles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-citation-select',
    'lr-citation-open',
    'lr-claim-select',
  ]);
  /** Preserve admitted source identities inside the otherwise frozen event envelopes. */
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-citation-select': Object.freeze(['citation']),
    'lr-citation-open': Object.freeze(['citation']),
    'lr-claim-select': Object.freeze(['claim']),
  });

  /** The assessment to summarize. `null` (the default) renders the empty state. */
  @property({ attribute: false }) assessment: Readonly<GroundingAssessment> | null = null;

  /** Evidence citations backing the assessment, each rendered as an `<lr-citation-badge>` linking
   *  back to its exact `span`. Independent of `assessment` -- the evidence section is simply
   *  omitted when this is empty, same as the warnings section is omitted when `assessment.warnings`
   *  is empty/unset. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) citations: readonly Citation[] = [];

  /** Tone thresholds applied to both `coverage` and `confidence` (both 0-1 fractions): at or above
   *  `high` renders `success`, at or above `medium` renders `warning`, below `medium` renders
   *  `danger`. Only own data properties are read; an accessor-backed or unreadable object uses the
   *  default tiers. */
  @property({ attribute: false }) thresholds: LyraScoreThresholds = DEFAULT_TIERS;

  /** Accessible name used by the stable group when the host has no `aria-label`; falls back to the
   *  localized `groundingSummaryLabel` default. An explicitly empty host label stays empty, and so
   *  does an explicitly empty `label`. */
  @property() label?: string;

  /** Omits the `assessment.claims` detail that otherwise renders through `<lr-claim-evidence>`. */
  @property({ type: Boolean, attribute: 'without-claims', reflect: true })
  withoutClaims = false;

  /** Semantic level of the warnings and evidence section headings. Use `none` to keep the visual
   *  heading text without exposing it to heading navigation. Invalid untyped values use level 3. */
  @property({ attribute: 'heading-level' })
  headingLevel: LyraHeadingLevel = '3';

  private readonly canonicalAssessmentBySource = new WeakMap<
    object,
    CanonicalAssessment | null
  >();
  private readonly canonicalCitationsBySource = new WeakMap<
    object,
    readonly CanonicalCitation[]
  >();

  private get normalizedAssessment(): CanonicalAssessment | undefined {
    const source = this.assessment;
    if (source === null || typeof source !== 'object') return undefined;
    const cached = this.canonicalAssessmentBySource.get(source);
    if (cached !== undefined) return cached ?? undefined;
    const assessment = projectAssessment(source);
    this.canonicalAssessmentBySource.set(source, assessment ?? null);
    return assessment;
  }

  private get normalizedCitations(): readonly CanonicalCitation[] {
    const source = this.citations;
    if (source === null || typeof source !== 'object')
      return EMPTY_CANONICAL_CITATIONS;
    const cached = this.canonicalCitationsBySource.get(source);
    if (cached) return cached;
    const citations = projectRows(
      source,
      projectCitation,
      EMPTY_CANONICAL_CITATIONS
    );
    this.canonicalCitationsBySource.set(source, citations);
    return citations;
  }

  private sectionHeading(part: string, text: string): TemplateResult {
    const level = resolveHeadingLevel(this.headingLevel);
    switch (level) {
      case '1':
        return html`<h1 part=${part}>${text}</h1>`;
      case '2':
        return html`<h2 part=${part}>${text}</h2>`;
      case '4':
        return html`<h4 part=${part}>${text}</h4>`;
      case '5':
        return html`<h5 part=${part}>${text}</h5>`;
      case '6':
        return html`<h6 part=${part}>${text}</h6>`;
      case '3':
        return html`<h3 part=${part}>${text}</h3>`;
      default:
        // 'none': visual text with no heading semantics -- the shared opt-out.
        return html`<span part=${part}>${text}</span>`;
    }
  }

  private tone(value: number): LyraVariant {
    const { high, medium } = resolveScoreTiers(DEFAULT_TIERS, this.thresholds);
    if (value >= high) return 'success';
    if (value >= medium) return 'warning';
    return 'danger';
  }

  private formatPercent(value: number): string {
    return getNumberFormat(this.effectiveLocale, { style: 'percent' }).format(
      finiteRange(value, 0, 0, 1)
    );
  }

  private onCitation(
    name: CitationEventName,
    citation: CanonicalCitation,
    event: Event
  ): void {
    event.stopPropagation();
    this.emit(name, { citation: citation.source });
  }

  private onNestedCitation(
    name: CitationEventName,
    citations: readonly CanonicalCitation[],
    event: CustomEvent<unknown>
  ): void {
    event.stopPropagation();
    const selected = nestedEventDetailValue(event, 'citation');
    const citation =
      selected !== null && typeof selected === 'object'
        ? this.rowProjection(citations).byInput.get(selected)
        : undefined;
    if (citation) this.emit(name, { citation: citation.source });
  }

  /** One stable input array and reverse `input -> row` index per projected row list. */
  private readonly projectionByRows = new WeakMap<
    readonly object[],
    { readonly inputs: object[]; readonly byInput: WeakMap<object, object> }
  >();

  private rowProjection<T extends { readonly input: object }>(
    rows: readonly T[]
  ): { readonly inputs: T['input'][]; readonly byInput: WeakMap<object, T> } {
    let projection = this.projectionByRows.get(rows);
    if (!projection) {
      const inputs: object[] = [];
      const byInput = new WeakMap<object, object>();
      for (const row of rows) {
        inputs.push(row.input);
        byInput.set(row.input, row);
      }
      projection = { inputs, byInput };
      this.projectionByRows.set(rows, projection);
    }
    return projection as {
      readonly inputs: T['input'][];
      readonly byInput: WeakMap<object, T>;
    };
  }

  private inputsOf<T extends { readonly input: object }>(
    rows: readonly T[]
  ): T['input'][] {
    return this.rowProjection(rows).inputs;
  }

  private onNestedClaimSelect(
    claims: readonly CanonicalClaim[],
    event: CustomEvent<unknown>
  ): void {
    event.stopPropagation();
    const selected = nestedEventDetailValue(event, 'claim');
    const claim =
      selected !== null && typeof selected === 'object'
        ? this.rowProjection(claims).byInput.get(selected)
        : undefined;
    if (claim) this.emit('lr-claim-select', { claim: claim.source });
  }

  private renderEvidenceItem = (
    citation: CanonicalCitation,
    index: number,
    count: number,
    rovingEvidenceId: string | undefined,
    numberFormat: Intl.NumberFormat,
  ): TemplateResult => {
    // The offsets are locale-formatted before interpolation, the same way every other number in
    // this component (and the adjacent citation badge's own index) is: interpolating raw JS numbers
    // into a translated sentence renders Latin digits with English grouping inside an otherwise
    // localized string.
    const spanText = citation.span
      ? this.localize('groundingSummaryEvidenceSpan', undefined, {
          start: numberFormat.format(finiteCount(citation.span.start)),
          end: numberFormat.format(finiteCount(citation.span.end)),
        })
      : '';
    return html`
      <li part="evidence-item">
        <lr-citation-badge
          .strings=${this.strings}
          index=${index + 1}
          source-id=${citation.sourceId ?? ''}
          .label=${citation.label ?? ''}
          .rovingTabIndex=${citation.id === rovingEvidenceId ? 0 : -1}
          @focusin=${() => { if (this.rovingEvidenceId === citation.id) return; this.rovingEvidenceId = citation.id; this.requestUpdate(); }}
          @keydown=${(event: KeyboardEvent) => this.onEvidenceKeyDown(event, index, count)}
          @lr-citation-activate=${(event: Event) =>
            this.onCitation('lr-citation-select', citation, event)}
          @lr-citation-open=${(event: Event) =>
            this.onCitation('lr-citation-open', citation, event)}
        ></lr-citation-badge>
        ${citation.label
          ? html`<span part="evidence-label">${citation.label}</span>`
          : nothing}
        ${spanText
          ? html`<span part="evidence-span">${spanText}</span>`
          : nothing}
      </li>
    `;
  };

  private focusRepair?: GroundingFocusRepair;
  private focusRepairGeneration = 0;
  /** Citations backing the committed evidence badges, in rendered order. */
  private renderedCitationRows: readonly CanonicalCitation[] = EMPTY_CANONICAL_CITATIONS;

  override disconnectedCallback(): void {
    this.focusRepair = undefined;
    this.focusRepairGeneration += 1;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    this.focusRepair = this.hasUpdated ? this.captureGroundingFocus() : undefined;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const repair = this.focusRepair;
    this.focusRepair = undefined;
    if (repair) {
      const generation = ++this.focusRepairGeneration;
      // After the update settles: the moved focus updates the roving badge, which must not schedule
      // work from inside updated().
      void this.updateComplete.then(() => this.repairGroundingFocus(repair, generation));
    }
  }

  private baseElement(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('[part="base"]');
  }

  private evidenceBadges(): HTMLElement[] {
    return Array.from(this.renderRoot.querySelectorAll<HTMLElement>(`[part="evidence-list"] ${tag('citation-badge')}`));
  }

  private captureGroundingFocus(): GroundingFocusRepair | undefined {
    const snapshot = captureComposedFocusRepair(this, () => this.baseElement());
    const holder = snapshot ? shadowFocusTarget(this) : null;
    if (!snapshot || !holder) return undefined;
    const citationIndex = this.evidenceBadges().indexOf(holder as HTMLElement);
    return {
      snapshot,
      holder,
      citationId: this.renderedCitationRows[citationIndex]?.id,
      citationIndex,
    };
  }

  /** Hands focus stranded by a removed badge or claims detail to the same citation's badge, the
   *  nearest remaining badge, then the group surface. */
  private repairGroundingFocus(repair: GroundingFocusRepair, generation: number): void {
    if (generation !== this.focusRepairGeneration || !this.isConnected ||
      repair.snapshot.document !== this.ownerDocument) return;
    if (repair.holder.isConnected && isComposedFocusAvailable(repair.holder)) return;
    applyComposedFocusRepair(repair.snapshot, () => {
      const badges = this.evidenceBadges();
      const rows = this.renderedCitationRows;
      let index = repair.citationId === undefined
        ? -1
        : rows.findIndex((citation) => citation.id === repair.citationId);
      if (index < 0 && badges.length > 0) index = Math.min(Math.max(repair.citationIndex, 0), badges.length - 1);
      const badgeButton = badges[index]?.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
      return [badgeButton, this.baseElement()].filter((target): target is HTMLElement => target !== null);
    });
  }

  override render(): TemplateResult {
    const groupLabel = retrievalSemanticLabel(
      this,
      this.label == null ? this.localize('groundingSummaryLabel') : this.label
    );
    const groupRole = retrievalSemanticRole(this, 'group');
    const a = this.normalizedAssessment;

    if (!a) {
      this.renderedCitationRows = EMPTY_CANONICAL_CITATIONS;
      return html`<div
        part="base"
        tabindex="-1"
        role=${groupRole ?? nothing}
        aria-label=${groupLabel ?? nothing}
      >
        <lr-empty
          part="empty"
          .strings=${this.strings}
          heading=${this.localize('groundingSummaryEmpty')}
        ></lr-empty>
      </div>`;
    }

    const supportedClaims = finiteCount(a.supportedClaims);
    const unsupportedClaims = finiteCount(a.unsupportedClaims);
    const coverage = finiteRange(a.coverage, 0, 0, 1);
    const hasConfidence = a.confidence !== undefined;
    const warnings = a.warnings;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const claims = a.claims;
    const citations = this.normalizedCitations;
    const renderedCitations = citations.slice(0, MAX_RENDERED_GROUNDING_CITATIONS);
    this.renderedCitationRows = renderedCitations;
    const renderedWarnings = warnings.length > MAX_RENDERED_GROUNDING_WARNINGS
      ? warnings.slice(0, MAX_RENDERED_GROUNDING_WARNINGS)
      : warnings;
    const rovingEvidenceId = renderedCitations.some((citation) => citation.id === this.rovingEvidenceId)
      ? this.rovingEvidenceId : renderedCitations[0]?.id;

    return html`
      <div
        part="base"
        tabindex="-1"
        role=${groupRole ?? nothing}
        aria-label=${groupLabel ?? nothing}
      >
        <div part="stats">
          <lr-stat
            .strings=${this.strings}
            label=${this.localize('groundingSummarySupportedLabel')}
            value=${numberFormat.format(supportedClaims)}
            variant=${supportedClaims > 0 ? 'success' : 'neutral'}
          ></lr-stat>
          <lr-stat
            .strings=${this.strings}
            label=${this.localize('groundingSummaryUnsupportedLabel')}
            value=${numberFormat.format(unsupportedClaims)}
            variant=${unsupportedClaims > 0 ? 'danger' : 'neutral'}
          ></lr-stat>
          <lr-stat
            .strings=${this.strings}
            label=${this.localize('groundingSummaryCoverageLabel')}
            value=${this.formatPercent(coverage)}
            variant=${this.tone(coverage)}
          ></lr-stat>
          ${hasConfidence
            ? html`<lr-stat
                .strings=${this.strings}
                label=${this.localize('groundingSummaryConfidenceLabel')}
                value=${this.formatPercent(a.confidence as number)}
                variant=${this.tone(
                  finiteRange(a.confidence as number, 0, 0, 1)
                )}
              ></lr-stat>`
            : nothing}
        </div>
        ${warnings.length > 0
          ? html`
              <div part="warnings">
                ${this.sectionHeading(
                  'warnings-heading',
                  this.localize('groundingSummaryWarningsHeading')
                )}
                <span part="warnings-count"
                  >${numberFormat.format(warnings.length)}</span
                >
                <ul part="warnings-list">
                  ${renderedWarnings.map(
                    (warning) => html`<li part="warning">${warning}</li>`
                  )}
                </ul>
                ${warnings.length > MAX_RENDERED_GROUNDING_WARNINGS
                  ? html`<p part="warnings-limit" role="note">${this.localize(
                      'groundingSummaryWarningsLimit',
                      undefined,
                      { count: numberFormat.format(MAX_RENDERED_GROUNDING_WARNINGS) }
                    )}</p>`
                  : nothing}
              </div>
            `
          : nothing}
        ${!this.withoutClaims && claims.length
          ? html`
              <lr-claim-evidence
                part="claims"
                .strings=${this.strings}
                .claims=${guard([claims], () => this.inputsOf(claims))}
                .citations=${guard([citations], () => this.inputsOf(citations))}
                @lr-claim-select=${(event: CustomEvent<unknown>) =>
                  this.onNestedClaimSelect(claims, event)}
                @lr-citation-select=${(event: CustomEvent<unknown>) =>
                  this.onNestedCitation('lr-citation-select', citations, event)}
                @lr-citation-open=${(event: CustomEvent<unknown>) =>
                  this.onNestedCitation('lr-citation-open', citations, event)}
              ></lr-claim-evidence>
            `
          : nothing}
        ${citations.length > 0
          ? html`
              <div part="evidence">
                ${this.sectionHeading(
                  'evidence-heading',
                  this.localize('groundingSummaryEvidenceHeading')
                )}
                <span part="evidence-count"
                  >${numberFormat.format(citations.length)}</span
                >
                <ul part="evidence-list" role="list">
                  ${repeat(renderedCitations, (citation) => citation.id, (citation, index) =>
                      this.renderEvidenceItem(citation, index, renderedCitations.length, rovingEvidenceId, numberFormat)
                    )}
                </ul>
                ${citations.length > MAX_RENDERED_GROUNDING_CITATIONS
                  ? html`<p part="limit" role="note">${this.localize(
                      'groundingSummaryCitationsLimit',
                      undefined,
                      { count: numberFormat.format(MAX_RENDERED_GROUNDING_CITATIONS) }
                    )}</p>`
                  : nothing}
              </div>
            `
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-grounding-summary': LyraGroundingSummary;
  }
}
