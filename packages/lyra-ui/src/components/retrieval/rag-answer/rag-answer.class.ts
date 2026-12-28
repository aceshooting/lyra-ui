export type {} from '../../overlays/empty/empty.class.js';
import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  isComposedFocusAvailable,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { tag } from '../../../internal/prefix.js';
import { firstByRetrievalIdentity, isRecord } from '../retrieval-identity.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import type {
  Citation,
  CitationSelectEventDetail,
  DocumentRef,
  GroundedClaim,
  GroundingAssessment,
} from '../../../ai/types.js';
import type { SourceCardOpenDetail } from '../source-card/source-card.class.js';
import { styles } from './rag-answer.styles.js';
import {
  retrievalSemanticLabel,
  retrievalSemanticRole,
  retrievalLabelOr,
} from '../retrieval-semantic-owner.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { announceAfterFirstPaint } from '../retrieval-announcements.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_groundingSummaryCitationsLimit, LYRA_DEFAULT_ragAnswerCitations, LYRA_DEFAULT_ragAnswerEmpty, LYRA_DEFAULT_ragAnswerLabel, LYRA_DEFAULT_ragAnswerRetry, LYRA_DEFAULT_ragAnswerSources, LYRA_DEFAULT_ragAnswerSourcesLimit } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraRagAnswerState = 'idle' | 'loading' | 'answer' | 'error';

/** Answer citation badges and data-driven source cards mounted at once; `[part="limit"]` discloses
 *  the rest. Matches the 500-row ceiling of the library's other bounded retrieval lists. */
const MAX_RENDERED_ANSWER_ROWS = 500;

/** The documented assessment fields; a record carrying none of them is no assessment. */
const ASSESSMENT_FIELDS = [
  'supportedClaims',
  'unsupportedClaims',
  'coverage',
  'confidence',
  'warnings',
  'claims',
] as const;

function hasAssessmentContent(assessment: object): boolean {
  return ASSESSMENT_FIELDS.some((field) => {
    const descriptor = getOwnDataDescriptor(assessment, field);
    return (
      descriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
      descriptor !== UNSAFE_OWN_DATA_DESCRIPTOR &&
      descriptor.value != null
    );
  });
}

type CitationAction = 'activate' | 'open';

/** The generated citation or source that held focus before an update. */
interface AnswerFocusRepair {
  readonly snapshot: ComposedFocusRepairSnapshot;
  readonly list: 'citation' | 'source' | null;
  readonly id: string | undefined;
  readonly index: number;
}

export interface LyraRagCitationSelectDetail extends CitationSelectEventDetail {
  /** The one presentation owner that produced the action. */
  section: 'answer' | 'grounding';
  /** `activate` for a click or Enter, `open` for a double-click or Space. A double-click also
   *  reports two `activate`s first. */
  action: CitationAction;
}

export interface LyraRagAnswerEventMap {
  'lr-citation-select': CustomEvent<LyraEventDetailSnapshot<LyraRagCitationSelectDetail>>;
  'lr-open': CustomEvent<SourceCardOpenDetail>;
  'lr-claim-select': CustomEvent<LyraEventDetailSnapshot<{ claim: GroundedClaim }>>;
  'lr-retry': CustomEvent<null>;
}

/**
 * `<lr-rag-answer>` — a controlled grounded-answer surface combining sanitized Markdown, citation
 * badges, a grounding assessment, and source previews. It performs no model call, retrieval,
 * citation parsing, or source fetching.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Blank citation/source/claim ids and later duplicates are ignored before lookup, counts,
 * rendering, or activation. The first record for an id wins.
 * Both child citation signals (`lr-citation-activate` and `lr-citation-open`) are contained and
 * translated to this component's single `lr-citation-select` event, with `section` identifying
 * whether the answer citation row or grounding summary owned the badge and `action` which signal
 * it was. The generated source cards' `lr-open` crosses this host; the generated source cards' and
 * the source list's own `lr-toggle`, and the Markdown renderer's housekeeping events stay inside.
 * A source card slotted into `sources` is the caller's own content: its `lr-toggle` (re-emitted by
 * the composed source list with `detail: { expanded, itemId }`) still reaches listeners on and
 * above this host.
 *
 * At most 500 answer citation badges and 500 data-driven source cards render; a longer list shows
 * a localized `[part="limit"]` notice in its section. An `assessment` that carries none of its
 * documented fields (for example one that lost all of its data at the collection boundary) is
 * treated as no assessment, so no grounding summary with fabricated zero metrics renders. A
 * source's `mimeType` renders only when it is non-blank text.
 *
 * @customElement lr-rag-answer
 * @slot answer - Replaces the data-driven Markdown answer body.
 * @slot sources - Replaces the data-driven source list.
 * @event lr-citation-select - A citation badge was activated or opened. `detail: { citation,
 *   section, action }`; `section` is the single presentation owner (`answer` or `grounding`) and
 *   `action` is `activate` or `open`.
 * @event lr-open - A generated source card's title was activated. `detail: { sourceId, href }`.
 * @event lr-claim-select - A claim was activated. `detail: { claim }`.
 * @event lr-retry - The retry button was activated after an error.
 * @csspart base - The root answer wrapper.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart answer - The answer content wrapper.
 * @csspart loading - The loading indicator.
 * @csspart error - The neutral, visible caller-supplied error message. New non-empty errors are
 *   announced through a shared assertive light-DOM region; initial and reconnect content is not
 *   replayed unless `announce` is set, which reads the error present at first mount once.
 * @csspart retry - The retry button.
 * @csspart grounding - The grounding assessment.
 * @csspart citations - The citation section.
 * @csspart citation-list - The citation badge row.
 * @csspart sources - The source section.
 * @csspart source-list - The data-driven source list.
 * @csspart section-heading - A localized section heading.
 * @csspart empty - The empty-state container.
 * @csspart limit - Localized notice shown when the answer citations or the data-driven sources
 *   exceed the 500-row render ceiling, inside the section it limits.
 * @status stable
 * @since 6.2.0
 */
export class LyraRagAnswer extends LyraElement<LyraRagAnswerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    groundingSummaryCitationsLimit: LYRA_DEFAULT_groundingSummaryCitationsLimit,
    ragAnswerCitations: LYRA_DEFAULT_ragAnswerCitations,
    ragAnswerEmpty: LYRA_DEFAULT_ragAnswerEmpty,
    ragAnswerLabel: LYRA_DEFAULT_ragAnswerLabel,
    ragAnswerRetry: LYRA_DEFAULT_ragAnswerRetry,
    ragAnswerSources: LYRA_DEFAULT_ragAnswerSources,
    ragAnswerSourcesLimit: LYRA_DEFAULT_ragAnswerSourcesLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'citations',
    'sources',
    'assessment',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-citation-select',
    'lr-claim-select',
  ]);
  /** Markdown answer content rendered when the `answer` slot is empty. */
  @property({ converter: declaredDefaultConverter('') }) answer = '';
  /** Citations referenced by the answer and grounding assessment. */
  @property({ attribute: false }) citations: readonly Citation[] = [];
  /** Source records rendered when the `sources` slot is empty. */
  @property({ attribute: false }) sources: readonly DocumentRef[] = [];
  /** Optional grounding assessment summarized above the citations. */
  @property({ attribute: false }) assessment: Readonly<GroundingAssessment> | null = null;
  /** Marks answer generation as pending. Busy semantics and the loading cue remain present while
   * partial property or slotted answer content streams; `errorText` takes state precedence if a
   * host supplies both flags during a transition. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Caller-supplied error text. The visible message is deliberately not a shadow live region;
   *  new non-empty values are announced through a shared assertive light-DOM region. Content
   *  present on the initial render or reconnect is not replayed unless `announce` is set. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** Opts this answer into announcing the error it is already presenting the first time it
   *  mounts, through the same shared assertive light-DOM region and the same verbatim
   *  caller-supplied text a later `errorText` change takes. Set it where the answer is rendered
   *  in response to a request the user just made and nothing else reports the failure; leave it
   *  unset for an answer that is part of the page a user is arriving on, whose error text is
   *  already read in document order. Read once, when the answer first mounts: a later
   *  reconnection or adoption stages the existing error again rather than replaying it, and
   *  later `errorText` changes are announced either way. An answer with no error announces
   *  nothing. Remove any host `role="status"`/`role="alert"` hand-added once it
   *  is set -- otherwise the initial error is announced twice, through the native
   *  role and again through the shared sink. */
  @property({ type: Boolean, reflect: true }) announce = false;
  /** Omits the source section that otherwise renders when source data or slotted content exists. */
  @property({ type: Boolean, attribute: 'without-sources', reflect: true })
  withoutSources = false;
  /** Stops claim-level details from reaching the grounding summary. */
  @property({ type: Boolean, attribute: 'without-claims', reflect: true })
  withoutClaims = false;
  /** Semantic level of the Citations and Sources headings, forwarded to the grounding summary;
   *  `none` keeps the visible text without heading semantics. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('3') }) headingLevel: LyraHeadingLevel = '3';
  /** Visible answer label and fallback article name, used when omitted; falls back to the
   *  localized `ragAnswerLabel`. An explicitly empty override stays empty. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** JS-only accessible-name override for the article while the host attribute is absent: the
   *  article keeps its role and takes this (trimmed, non-blank) name. A non-empty markup
   *  `aria-label` makes the host the sole overall owner; an explicitly empty host label stays empty
   *  on the article. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  private isMounting = true;
  private initialStateAnnounced = false;
  private connectionGeneration = 0;
  private readonly errorAnnouncementSink = new AnnouncementSinkController(this, { eager: ['assertive'] });
  /** @internal */
  protected readonly slotPresence = new SlotPresenceController(this, { observeLightDom: true });


  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();
    const generation = ++this.connectionGeneration;
    void announceAfterFirstPaint(
      this,
      () => generation === this.connectionGeneration,
      () => {
        if (!this.announce || this.initialStateAnnounced) return;
        this.initialStateAnnounced = true;
        this.announcePresentedState();
      }
    );
  }

  override disconnectedCallback(): void {
    this.focusRepair = undefined;
    this.focusRepairGeneration += 1;
    this.isMounting = true;
    this.connectionGeneration += 1;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.connectionGeneration += 1;
    this.errorAnnouncementSink.adopted();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private focusRepair?: AnswerFocusRepair;
  private focusRepairGeneration = 0;

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    this.focusRepair = this.hasUpdated ? this.captureAnswerFocus() : undefined;
  }

  private get baseElement(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('[part="base"]');
  }

  private get groundingElement(): (HTMLElement & { updateComplete?: Promise<unknown> }) | null {
    return this.renderRoot.querySelector<HTMLElement>('[part="grounding"]');
  }

  /** The citation badges in their order, here or in the grounding summary that shows them instead. */
  private citationBadges(): Element[] {
    return [...(this.groundingElement?.shadowRoot ?? this.renderRoot)
      .querySelectorAll(`[part="citation-list"] ${tag('citation-badge')}, [part="evidence-list"] ${tag('citation-badge')}`)];
  }

  private sourceCards(): Element[] {
    return [...this.renderRoot.querySelectorAll(`[part="source-list"] > ${tag('source-card')}`)];
  }

  /** Runs before the rows of this update are read, so the caches still describe the rendered ones. */
  private captureAnswerFocus(): AnswerFocusRepair | undefined {
    const snapshot = captureComposedFocusRepair(this, () => this.baseElement);
    const holder = snapshot && shadowFocusTarget(this);
    if (!snapshot || !holder) return undefined;
    const focused = holder === this.groundingElement ? shadowFocusTarget(holder) : holder;
    const citation = focused ? this.citationBadges().indexOf(focused) : -1;
    if (citation >= 0)
      return { snapshot, list: 'citation', id: this.citationsCache?.rendered[citation]?.id, index: citation };
    const source = this.sourceCards().indexOf(holder);
    return { snapshot, list: source >= 0 ? 'source' : null, id: this.sourcesCache?.rendered[source]?.id, index: source };
  }

  /** Moves focus that an update removed to the same citation or source, then its neighbor, then the answer. */
  private async repairAnswerFocus(repair: AnswerFocusRepair, generation: number): Promise<void> {
    await this.updateComplete;
    await this.groundingElement?.updateComplete;
    if (generation !== this.focusRepairGeneration || !this.isConnected) return;
    const active = activeFocusFromHost(this);
    if (active && composedContains(this, active) && isComposedFocusAvailable(active as HTMLElement)) return;
    applyComposedFocusRepair(repair.snapshot, () => {
      const rows: readonly { readonly id: string }[] =
        repair.list === 'citation' ? this.citationRows().rendered : repair.list === 'source' ? this.sourceRows().rendered : [];
      const elements = repair.list === 'citation' ? this.citationBadges() : this.sourceCards();
      const same = rows.findIndex((row) => row.id === repair.id);
      const next = repair.list && elements[same >= 0 ? same : Math.min(repair.index, elements.length - 1)];
      const target = repair.list === 'citation' && next ? next.shadowRoot?.querySelector('[part="base"]') : next;
      return [target, this.baseElement].filter((element): element is HTMLElement => !!element);
    });
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    ensureLazyChildren(this, 'rag-answer', true);
    const repair = this.focusRepair;
    this.focusRepair = undefined;
    if (repair) void this.repairAnswerFocus(repair, ++this.focusRepairGeneration);
    const wasMounting = this.isMounting;
    this.isMounting = false;
    if (
      !wasMounting &&
      changed.has('errorText') &&
      this.errorText !== '' &&
      this.isConnected
    ) {
      // The live path has spoken, so the still-pending opt-in mount announcement has nothing left
      // to say -- without this latch a change landing between the first update and the deferred
      // frame would be read twice.
      this.initialStateAnnounced = true;
      this.errorAnnouncementSink.announceAssertive(this.errorText);
    }
  }

  /** Announce whichever state this answer is presenting right now. Only the error state has an
   *  announcement: a rendered answer is ordinary content, read in document order. */
  private announcePresentedState(): void {
    if (this.errorText !== '')
      this.errorAnnouncementSink.announceAssertive(this.errorText);
  }

  private hasSlot(name: string): boolean {
    return this.slotPresence.has(name);
  }

  private citationsCache?: { source: unknown; value: Citation[]; rendered: readonly Citation[] };

  private get normalizedCitations(): Citation[] {
    return this.citationRows().value;
  }

  private citationRows(): NonNullable<LyraRagAnswer['citationsCache']> {
    if (!this.citationsCache || this.citationsCache.source !== this.citations) {
      const value = firstByRetrievalIdentity(
        Array.isArray(this.citations) ? this.citations : [],
        (citation) => citation.id
      );
      this.citationsCache = {
        source: this.citations,
        value,
        rendered: value.length > MAX_RENDERED_ANSWER_ROWS ? value.slice(0, MAX_RENDERED_ANSWER_ROWS) : value,
      };
    }
    return this.citationsCache;
  }

  private sourcesCache?: { source: unknown; value: DocumentRef[]; rendered: readonly DocumentRef[] };

  private get normalizedSources(): DocumentRef[] {
    return this.sourceRows().value;
  }

  private sourceRows(): NonNullable<LyraRagAnswer['sourcesCache']> {
    if (!this.sourcesCache || this.sourcesCache.source !== this.sources) {
      const value = firstByRetrievalIdentity(
        Array.isArray(this.sources) ? this.sources : [],
        (source) => source.id
      );
      this.sourcesCache = {
        source: this.sources,
        value,
        rendered: value.length > MAX_RENDERED_ANSWER_ROWS ? value.slice(0, MAX_RENDERED_ANSWER_ROWS) : value,
      };
    }
    return this.sourcesCache;
  }

  private assessmentCache?: {
    source: unknown;
    value: Readonly<GroundingAssessment> | null;
  };

  private get normalizedAssessment(): Readonly<GroundingAssessment> | null {
    const assessment = this.assessment;
    if (!this.assessmentCache || this.assessmentCache.source !== assessment) {
      this.assessmentCache = {
        source: assessment,
        // A runtime value that is not an assessment record is no assessment: it must neither
        // claim the citations nor suppress the empty state.
        // A record with none of the documented fields (an empty or fully dropped snapshot) would
        // otherwise render a grounding summary of fabricated zero metrics.
        value: !isRecord(assessment) || !hasAssessmentContent(assessment)
          ? null
          : assessment.claims === undefined
            ? assessment
            : {
                ...assessment,
                claims: firstByRetrievalIdentity(
                  Array.isArray(assessment.claims) ? assessment.claims : [],
                  (claim) => claim.id
                ),
              },
      };
    }
    return this.assessmentCache.value;
  }

  /** The badge's citation is captured at render, so a pending reassignment cannot retarget it. */
  private readonly renderedCitations = new WeakMap<EventTarget, Citation>();

  private answerCitationHandler(action: CitationAction) {
    return (event: Event): void => {
      event.stopPropagation();
      const citation = event.currentTarget ? this.renderedCitations.get(event.currentTarget) : undefined;
      if (!citation) return;
      this.emit('lr-citation-select', { citation, section: 'answer', action });
    };
  }
  private onAnswerCitationActivate = this.answerCitationHandler('activate');
  private onAnswerCitationOpen = this.answerCitationHandler('open');

  private groundingCitationHandler(action: CitationAction) {
    return (event: CustomEvent<CitationSelectEventDetail>): void => {
      event.stopPropagation();
      this.emit('lr-citation-select', { ...event.detail, section: 'grounding', action });
    };
  }
  private onGroundingCitationSelect = this.groundingCitationHandler('activate');
  private onGroundingCitationOpen = this.groundingCitationHandler('open');

  private stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  /** Stops the toggles of the source list and the cards this component generates. A card toggle
   *  re-emitted by the list (`itemId` present) for consumer-slotted `sources` content is the
   *  caller's own event and keeps propagating. */
  private onSourceListToggle = (event: CustomEvent<{ expanded: boolean; itemId?: string }>): void => {
    if ((event.target as Node).getRootNode() !== this.renderRoot) return;
    const detail = event.detail as { itemId?: unknown } | null | undefined;
    const slottedCard =
      this.slotPresence.hasResolved('sources') && typeof detail?.itemId === 'string';
    if (!slottedCard) event.stopPropagation();
  };

  private presentationState(): LyraRagAnswerState {
    if (this.errorText) return 'error';
    if (this.loading) return 'loading';
    if (this.answer || this.hasSlot('answer')) return 'answer';
    return 'idle';
  }
  private renderSource(source: DocumentRef): TemplateResult {
    return html`<lr-source-card
      frame="plain"
      size="s"
      .sourceId=${source.id}
      .heading=${normalizeLabel(source.name) ?? ''}
      .href=${source.uri ?? ''}
      .strings=${this.strings}
    >
      ${normalizeLabel(source.mimeType) !== undefined
        ? html`<span slot="excerpt">${source.mimeType}</span>`
        : nothing}
    </lr-source-card>`;
  }
  private renderSourceItems(sources: readonly DocumentRef[]): unknown {
    // Resolved presence, not the server-render override: data-driven cards stay in server markup
    // until the browser proves the slot is filled.
    if (this.slotPresence.hasResolved('sources') || sources.length === 0)
      return html`<slot name="sources"></slot>`;
    // Keep generated cards as direct light-DOM children. Putting them in the fallback of a nested
    // forwarding slot makes the child list first see one slot and later see N flattened cards,
    // forcing a redundant post-update reconciliation when N differs from one. Keyed by id, so a
    // reordered source keeps its own card and that card's disclosure state.
    return repeat(this.sourceRows().rendered, (source) => source.id, (source) => this.renderSource(source));
  }
  override render(): TemplateResult {
    const citations = this.normalizedCitations;
    const sources = this.normalizedSources;
    const assessment = this.normalizedAssessment;
    const label = retrievalSemanticLabel(
      this,
      // A JS-set empty label stays an explicit empty name; a whitespace-only one counts as absent.
      (this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel)) ??
        retrievalLabelOr(this.label, this.localize('ragAnswerLabel'))
    );
    const articleRole = retrievalSemanticRole(this, 'article');
    const state = this.presentationState();
    const busy = state === 'loading';
    const groundingOwnsCitations = assessment !== null;
    const hasVisibleSources = !this.withoutSources && (sources.length > 0 || this.hasSlot('sources'));
    const level = resolveHeadingLevel(this.headingLevel);
    return html`<article
      part="base"
      tabindex="-1"
      role=${articleRole ?? 'presentation'}
      aria-label=${label ?? nothing}
      aria-busy=${String(busy)}
      data-state=${state}
    >
      ${renderMissingNotice(this)}
      ${busy
        ? html`<lr-spinner part="loading" .strings=${this.strings}></lr-spinner>`
        : nothing}
      ${this.errorText
        ? html`<div part="error">${this.errorText}</div>
            <lr-button
              part="retry"
              variant="neutral"
              .strings=${this.strings}
              @click=${() => this.emit('lr-retry')}
              >${this.localize('ragAnswerRetry')}</lr-button
            >`
        : nothing}
      ${state === 'idle' && citations.length === 0 && !hasVisibleSources && assessment === null
        ? html`<lr-empty part="empty" .strings=${this.strings} heading=${this.localize('ragAnswerEmpty')}></lr-empty>`
        : nothing}
      ${this.answer || this.hasSlot('answer')
        ? html`<div part="answer">
            <slot name="answer"
              >${this.slotPresence.hasResolved('answer')
                ? nothing
                : html`<lr-markdown
                    .content=${this.answer}
                    .strings=${this.strings}
                    @lr-render-error=${this.stopOwnedEvent}
                    @lr-link-activate=${this.stopOwnedEvent}
                    @lr-highlight-activate=${this.stopOwnedEvent}
                    @lr-text-select=${this.stopOwnedEvent}
                    @lr-anchor-result=${this.stopOwnedEvent}
                    @lr-content-settled=${this.stopOwnedEvent}
                    @lr-copy=${this.stopOwnedEvent}
                    @lr-copy-error=${this.stopOwnedEvent}
                  ></lr-markdown>`}</slot
            >
          </div>`
        : nothing}
      ${assessment
        ? html`<lr-grounding-summary
            part="grounding"
            .assessment=${assessment}
            .citations=${citations}
            .withoutClaims=${this.withoutClaims}
            .headingLevel=${this.headingLevel}
            .strings=${this.strings}
            @lr-citation-select=${this.onGroundingCitationSelect}
            @lr-citation-open=${this.onGroundingCitationOpen}
          ></lr-grounding-summary>`
        : nothing}
      ${citations.length && !groundingOwnsCitations
        ? html`<section part="citations">
            <div part="section-heading" role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>
              ${this.localize('ragAnswerCitations')}
            </div>
            <div part="citation-list">
              ${repeat(
                this.citationRows().rendered,
                (citation) => citation.id,
                (citation, index) =>
                  html`<lr-citation-badge
                    .index=${index + 1}
                    .strings=${this.strings}
                    .sourceId=${citation.sourceId ?? ''}
                    .label=${citation.label ?? ''}
                    ${ref((badge) => { if (badge) this.renderedCitations.set(badge, citation); })}
                    @lr-citation-activate=${this.onAnswerCitationActivate}
                    @lr-citation-open=${this.onAnswerCitationOpen}
                  ></lr-citation-badge>`
              )}
            </div>
            ${citations.length > MAX_RENDERED_ANSWER_ROWS
              ? html`<p part="limit" role="note">${this.localize('groundingSummaryCitationsLimit', undefined, {
                  count: this.formatLocaleNumber(MAX_RENDERED_ANSWER_ROWS),
                })}</p>`
              : nothing}
          </section>`
        : nothing}
      ${hasVisibleSources
        ? html`<section part="sources">
            <div part="section-heading" role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>${this.localize('ragAnswerSources')}</div>
            <lr-source-list
              part="source-list"
              .label=${this.localize('ragAnswerSources')}
              expanded
              .strings=${this.strings}
              @lr-toggle=${this.onSourceListToggle}
              >${this.renderSourceItems(sources)}</lr-source-list
            >
            ${!this.slotPresence.hasResolved('sources') && sources.length > MAX_RENDERED_ANSWER_ROWS
              ? html`<p part="limit" role="note">${this.localize('ragAnswerSourcesLimit', undefined, {
                  count: this.formatLocaleNumber(MAX_RENDERED_ANSWER_ROWS),
                })}</p>`
              : nothing}
          </section>`
        : nothing}
    </article>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-rag-answer': LyraRagAnswer;
  }
}
