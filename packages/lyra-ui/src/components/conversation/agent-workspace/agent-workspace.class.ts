import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { distinctNotices } from '../../../internal/distinct-notices.js';
import { reuseSnapshot } from '../../../internal/snapshot-reuse.js';
import type { MarkdownFenceRenderers, MarkdownStreamingRender } from '../../../internal/markdown-render-types.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { finiteCount } from '../../../internal/numbers.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren, hasMissingLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { normalizeChatComposerStatus } from '../../../internal/chat-composer-status.js';
import type { ChatComposerStatus, ChatComposerWrap } from '../chat-composer/chat-composer.class.js';
import type { AgentRunCancelDetail, AgentRunMetric } from '../../agent-tools/agent-run/agent-run.class.js';
export type { AgentRunMetric } from '../../agent-tools/agent-run/agent-run.class.js';
import type { ContextInspectorSegment } from '../../agent-tools/context-inspector/context-inspector.class.js';
export type { ContextInspectorSegment } from '../../agent-tools/context-inspector/context-inspector.class.js';
import type {
  AgentRun,
  ChatMessage,
  Citation,
  CitationSelectEventDetail,
  GroundingAssessment,
  RetrievalChunk,
  RetryEventDetail,
} from '../../../ai/types.js';
import type { RetrievalResultsSelectDetail } from '../../retrieval/retrieval-results/retrieval-results.class.js';
import type { ToolTimelineEntry, ToolTimelineApprovalDetail } from '../../agent-tools/tool-timeline/tool-timeline.class.js';
import type { LyraToolTimeline } from '../../agent-tools/tool-timeline/tool-timeline.class.js';
export type { ToolTimelineEntry } from '../../agent-tools/tool-timeline/tool-timeline.class.js';
import { styles } from './agent-workspace.styles.js';
import { autocorrectConverter, trueDefaultBooleanConverter, blankNumberConverter, spellcheckFromAttributeConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { AutocorrectState } from '../../../internal/native-text-control.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { lengthLimitConverter } from '../../../internal/length-constraints.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentWorkspaceContext, LYRA_DEFAULT_agentWorkspaceConversation, LYRA_DEFAULT_agentWorkspaceDetails, LYRA_DEFAULT_agentWorkspaceEmpty, LYRA_DEFAULT_agentWorkspaceGrounding, LYRA_DEFAULT_agentWorkspaceInputLimit, LYRA_DEFAULT_agentWorkspaceLabel, LYRA_DEFAULT_agentWorkspaceRetrieval, LYRA_DEFAULT_agentWorkspaceRun, LYRA_DEFAULT_composerPlaceholder } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_agentWorkspaceTools, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Generic control-state events of the built-in children, which would otherwise read as the
 *  workspace's own. Child intents (load-more, chunk/citation/claim/tool activation, clipboard and
 *  export outcomes) keep bubbling past the host: the workspace offers no other route to them. */
const childEvents = [
  'input', 'change', 'lr-change', 'lr-invalid', 'lr-toggle', 'lr-toggle-request', 'lr-show', 'lr-hide',
  'focus', 'blur',
];

const MAX_RENDERED_MESSAGES = 500;

const workspaceId = (item: { readonly id?: unknown }): unknown => item.id;

const toolIdentity = (entry: ToolTimelineEntry): unknown => {
  const id = entry.id;
  if (typeof id !== 'string' || id.trim() === '') return undefined;
  const sourceKey = entry.sourceKey;
  // The same key as in the timeline, so that no call is dropped which it would show.
  return JSON.stringify([typeof sourceKey === 'string' && sourceKey.trim() ? sourceKey : null, id]);
};

const NO_MESSAGES: readonly ChatMessage[] = Object.freeze([]);

interface EffectiveWorkspaceMessage {
  message: ChatMessage;
  sourceIndex: number;
}

export interface LyraAgentWorkspaceEventMap {
  'lr-input': CustomEvent<{ value: string }>;
  'lr-submit': CustomEvent<{ value: string }>;
  'lr-stop': CustomEvent<null>;
  'lr-message-retry': CustomEvent<{ messageId: string }>;
  'lr-follow-change': CustomEvent<{ following: boolean }>;
  'lr-retrieval-select': CustomEvent<LyraEventDetailSnapshot<RetrievalResultsSelectDetail>>;
  'lr-citation-select': CustomEvent<LyraEventDetailSnapshot<CitationSelectEventDetail>>;
  'lr-approval-decision-request': CustomEvent<ToolTimelineApprovalDetail>;
  // Both of these bubble up unchanged from the composed `<lr-agent-run>`, so each has to carry
  // that element's own detail type -- `lr-run-cancel` is emitted there as
  // `emit('lr-run-cancel', { runId })`, i.e. always a real object, never `undefined`.
  'lr-run-cancel': CustomEvent<AgentRunCancelDetail>;
  'lr-run-retry': CustomEvent<RetryEventDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
}

const INPUT_LIMIT_LABELS = {
  messages: 'agentWorkspaceConversation',
  run: 'agentWorkspaceRun',
  tools: 'agentWorkspaceTools',
  metrics: 'agentWorkspaceRun',
  retrievalChunks: 'agentWorkspaceRetrieval',
  selectedRetrievalChunkIds: 'agentWorkspaceRetrieval',
  groundingAssessment: 'agentWorkspaceGrounding',
  citations: 'agentWorkspaceGrounding',
  contextSegments: 'agentWorkspaceContext',
} as const;

const INPUT_LIMIT_PROPERTIES = Object.keys(INPUT_LIMIT_LABELS) as ReadonlyArray<
  keyof typeof INPUT_LIMIT_LABELS
>;

/**
 * `<lr-agent-workspace>` — a responsive, controlled shell for an AI conversation and its
 * supporting agent state. It renders the transcript and composer in the main pane, and composes
 * existing run, tool, retrieval, grounding, and context primitives in an optional details pane.
 *
 * The component performs no network requests, model calls, retrieval, or persistence. Assign new
 * data to the public properties as the host application receives updates. The `messages` fallback
 * renders ordered `message.parts` through `<lr-message-parts>` when supplied, otherwise sanitized
 * Markdown from the legacy `message.text`; applications can replace the entire region with the
 * `messages` slot. The `details` slot similarly replaces the built-in details pane while keeping
 * the responsive shell. Empty and duplicate message ids normalize first-wins before the bounded
 * window is chosen; at most the latest 500 valid messages are materialized. Applications needing
 * a larger retained transcript can supply a virtualized `messages` slot. Built-in messages load no
 * images unless `without-images="false"` is set. Messages and tools retain
 * the newest admitted tail; unread indices remain relative to the original message input. Assigned
 * messages/details slots suppress fallback work. The built-in panes disclose input loss in input-limit.
 * Composer value, follow state, and retrieval selection are request-only:
 * child events are forwarded, but the workspace never writes those public
 * properties. The host applies accepted state back to the component.
 * A vetoed tool approval in the built-in timeline stays pending until the host calls
 * `finalizePendingApproval()` after persistence or `revertPendingApproval()` after failure.
 * Async hosts must ignore stale completions after replacing the run or tools because these
 * methods act on the currently pending approval.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * **The transcript is the only region that scrolls.** `[part='base']` is a three-row grid —
 * header, conversation, composer — where only the middle row can shrink, so the composed
 * `<lr-chat-viewport>` owns the scrolling and the chrome rows stay put. Header and composer
 * content are therefore sized by their own content: give the workspace less block-size than they
 * need and the conversation row collapses to zero first, after which the chrome is clipped with no
 * scrollbar. That only happens with unusually large slotted chrome — a very tall `header-actions`
 * toolbar, or a `composer` replacement much taller than the built-in one — and the fix belongs to
 * whoever supplied it, through the public parts:
 * `lr-agent-workspace::part(header) { max-block-size: 4rem; overflow: auto; }` (the same applies
 * to `::part(composer)`). No component-owned custom property duplicates that, because a
 * `::part()` rule from the consumer's tree already wins over the shadow stylesheet regardless of
 * specificity and can set the cap and the overflow together.
 *
 * @customElement lr-agent-workspace
 * @slot messages - Replaces the data-driven transcript message list.
 * @slot details - Replaces the built-in run/tool/retrieval/grounding/context details pane.
 * @slot composer - Replaces the built-in plain-frame `<lr-chat-composer>`; a supplied composer keeps its own frame.
 * @slot header-actions - Header actions such as model selection, settings, or export controls.
 * @event lr-input - Forwarded from the built-in composer. `detail: { value }`.
 * @event lr-submit - Forwarded from the built-in composer. `detail: { value }`.
 * @event lr-stop - Forwarded from the built-in composer.
 * @event lr-message-retry - A data-driven message's retry action was activated. `detail: { messageId }`.
 * @event lr-follow-change - Forwarded from the transcript viewport. `detail: { following }`.
 * @event lr-retrieval-select - Forwarded from the built-in retrieval results. `detail: { chunkIds, chunks }`.
 * @event lr-citation-select - Forwarded from the built-in grounding summary. `detail: { citation }`.
 * @event lr-approval-decision-request - Forwarded from the built-in tool timeline.
 * @event lr-run-cancel - Forwarded from the built-in agent run.
 * @event lr-run-retry - Forwarded from the built-in agent run.
 * @event lr-render-error - Forwarded from composed message renderers (including `fenceRenderers` failures on `message.text` and `message.parts`). `detail: { error }`.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart input-limit - Notices for collections of which only a part is kept or shown.
 * @cssprop [--lr-agent-workspace-radius] - Corner radius of the base surface.
 * @cssprop [--lr-agent-workspace-bg] - Background color of the base surface.
 * @cssprop [--lr-agent-workspace-border-color] - Border color of the base surface.
 * @cssprop [--lr-agent-workspace-padding] - Inner padding of the base surface.
 * @csspart base - The root workspace wrapper.
 * @csspart header - The workspace heading and header-actions slot.
 * @csspart heading - The visible workspace heading.
 * @csspart header-actions - The header-actions slot wrapper.
 * @csspart body - The main conversation/details layout.
 * @csspart conversation - The main transcript pane.
 * @csspart viewport - The composed `<lr-chat-viewport>`.
 * @csspart messages - Each data-driven transcript message (also exposed as `message`).
 * @csspart message - Each data-driven transcript message.
 * @csspart messages-empty - The empty transcript state.
 * @csspart details - The responsive details pane.
 * @csspart details-content - The built-in details content wrapper.
 * @csspart section - A built-in run, tools, retrieval, grounding, or context section.
 * @csspart section-heading - A built-in details section heading.
 * @csspart composer - The composer region.
 * @csspart composer-input - The built-in `<lr-chat-composer>`.
 * @status stable
 * @since 4.2.0
 */
export class LyraAgentWorkspace extends LyraElement<LyraAgentWorkspaceEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    agentWorkspaceContext: LYRA_DEFAULT_agentWorkspaceContext,
    agentWorkspaceConversation: LYRA_DEFAULT_agentWorkspaceConversation,
    agentWorkspaceDetails: LYRA_DEFAULT_agentWorkspaceDetails,
    agentWorkspaceEmpty: LYRA_DEFAULT_agentWorkspaceEmpty,
    agentWorkspaceGrounding: LYRA_DEFAULT_agentWorkspaceGrounding,
    agentWorkspaceInputLimit: LYRA_DEFAULT_agentWorkspaceInputLimit,
    agentWorkspaceLabel: LYRA_DEFAULT_agentWorkspaceLabel,
    agentWorkspaceRetrieval: LYRA_DEFAULT_agentWorkspaceRetrieval,
    agentWorkspaceRun: LYRA_DEFAULT_agentWorkspaceRun,
    agentWorkspaceTools: LYRA_DEFAULT_agentWorkspaceTools,
    composerPlaceholder: LYRA_DEFAULT_composerPlaceholder,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  private regionLabel?: ResolvedAriaRelationshipLease;

  private syncRegionLabel(): void {
    if (!this.isConnected) return;
    const target = this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
    if (this.regionLabel) this.regionLabel.update(target);
    else this.regionLabel = acquireResolvedAriaRelationship(this, target, 'aria-labelledby');
  }
  private readonly slots = new SlotPresenceController(this);
  private readonly hostDescription = new HostDescriptionController(this, () => this.shadowRoot?.querySelector('[part="base"]') ?? null);
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-retrieval-select',
  ]);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'messages',
    'run',
    'metrics',
    'tools',
    'retrievalChunks',
    'selectedRetrievalChunkIds',
    'groundingAssessment',
    'citations',
    'contextSegments',
  ]);
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['messages', 'tools']);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  /** Forwarded to each message's Markdown; see `lr-markdown`'s `streamingRender`. A message with only
   *  `text` streams while its `status` is `'streaming'`. */
  @property({ attribute: 'streaming-render', converter: declaredDefaultConverter('progressive') }) streamingRender: MarkdownStreamingRender = 'progressive';

  /** Shows every image of the built-in messages as its alternative text, so that text written by a
   *  model cannot make the page request an address of its choice. Forwarded to `<lr-message-parts>`
   *  and `<lr-markdown>`, whose own property of this name is off by default. Set
   *  `without-images="false"` to load images, only for messages you trust.
   *  @default true */
  @property({ type: Boolean, attribute: 'without-images', converter: trueDefaultBooleanConverter }) withoutImages = true;

  /** `<lr-markdown>`'s `fenceRenderers`, forwarded to the Markdown of every message: renders fenced
   *  code blocks of the given languages, such as diagrams. Unset shows code blocks. */
  @property({ attribute: false }) fenceRenderers?: MarkdownFenceRenderers;

  /** Accessible name and visible heading for the workspace. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Outline level of the workspace title. Details use the next level, up to six. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';

  /** Host-level accessible-name override for the internal `role="region"` root. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Conversation messages. The host owns ordering, updates, and persistence. Ids are unique,
   *  nonempty occurrence identities; malformed rows and later duplicates are ignored before the
   *  bounded render window is chosen, with the first occurrence winning. */
  @property({ attribute: false }) messages: readonly ChatMessage[] = [];

  /** Current agent run, rendered in the details pane when set. */
  @property({ attribute: false }) run: Readonly<AgentRun> | null = null;

  /** Additional metrics forwarded to `<lr-agent-run>`, such as token counts or latency. */
  @property({ attribute: false }) metrics: readonly AgentRunMetric[] = [];
  /** Hides the built-in run panel's Cancel action. */
  @property({ type: Boolean, attribute: 'run-without-cancel' }) runWithoutCancel = false;
  /** Hides the built-in run panel's Retry action. */
  @property({ type: Boolean, attribute: 'run-without-retry' }) runWithoutRetry = false;

  /** Tool calls for the current run. Malformed/blank/later duplicate composite identities are
   * ignored before section gating and forwarding to `<lr-tool-timeline>`. */
  @property({ attribute: false }) tools: readonly ToolTimelineEntry[] = [];

  /** Retrieval chunks for the current answer or query, first-valid/first-wins by nonblank id. */
  @property({ attribute: false }) retrievalChunks: readonly RetrievalChunk[] = [];

  /** Controlled retrieval selection, forwarded to `<lr-retrieval-results>`. */
  @property({ attribute: false }) selectedRetrievalChunkIds: readonly string[] = [];

  /** Loading state for the built-in retrieval result list. */
  @property({ type: Boolean, attribute: 'retrieval-loading' }) retrievalLoading = false;

  /** Whether more retrieval results can be requested. */
  @property({ type: Boolean, attribute: 'retrieval-has-more' }) retrievalHasMore = false;

  /** Caller-supplied retrieval error text. */
  @property({ attribute: 'retrieval-error-text', converter: declaredDefaultConverter('') }) retrievalErrorText = '';

  /** Grounding assessment for the current assistant answer. */
  @property({ attribute: false }) groundingAssessment: Readonly<GroundingAssessment> | null = null;

  /** Citations displayed with the grounding summary, first-valid/first-wins by nonblank id. */
  @property({ attribute: false }) citations: readonly Citation[] = [];

  /** Final model-call context segments, first-valid/first-wins by nonblank id. */
  @property({ attribute: false }) contextSegments: readonly ContextInspectorSegment[] = [];

  /** Overall context-window token total. */
  @property({ converter: blankNumberConverter(0), attribute: 'context-total' }) contextTotal = 0;

  /** Whether the transcript follows the latest message. */
  @property({ type: Boolean, reflect: true, converter: trueDefaultBooleanConverter }) follow = true;

  /** First unread message index, forwarded to the transcript viewport. */
  @property({ attribute: 'unread-start-index', converter: blankNumberConverter(null) }) unreadStartIndex: number | null = null;

  /** Turns off the built-in details pane, even when data is present. */
  @property({ type: Boolean, attribute: 'without-details', reflect: true }) withoutDetails = false;

  /** Turns off the built-in plain-frame composer shown when no `composer` slot is supplied. */
  @property({ type: Boolean, attribute: 'without-composer', reflect: true }) withoutComposer = false;

  /** Controlled value of the built-in composer. */
  @property({ attribute: 'composer-value', converter: declaredDefaultConverter('') }) composerValue = '';

  private composerStatusValue: ChatComposerStatus = 'idle';
  /** Status of the built-in composer (`idle`, busy states); unrecognized values fall back to `idle`. */
  @property({ attribute: 'composer-status' })
  get composerStatus(): ChatComposerStatus {
    return this.composerStatusValue;
  }
  set composerStatus(value: ChatComposerStatus) {
    const previous = this.composerStatusValue;
    this.composerStatusValue = normalizeChatComposerStatus(value);
    this.requestUpdate('composerStatus', previous);
  }

  /** Placeholder for the built-in composer. */
  @property({ attribute: 'composer-placeholder', converter: optionalStringConverter }) composerPlaceholder?: string;

  /** Minimum visible rows of the built-in composer (default 1). */
  @property({ converter: blankNumberConverter(1), attribute: 'composer-min-rows' }) composerMinRows = 1;
  /** Maximum rows the built-in composer grows to before scrolling (default 8). */
  @property({ converter: blankNumberConverter(8), attribute: 'composer-max-rows' }) composerMaxRows = 8;

  /** Gates the built-in Send action without disabling its textarea or busy Stop action. */
  @property({ type: Boolean, attribute: 'composer-submit-disabled' }) composerSubmitDisabled = false;

  /** Shows a disabled Send action instead of Stop while the built-in composer is busy. */
  @property({ type: Boolean, attribute: 'composer-without-stop' }) composerWithoutStop = false;

  /** Makes plain Enter insert a newline in the built-in composer. */
  @property({ type: Boolean, attribute: 'composer-without-enter-submit' }) composerWithoutEnterSubmit = false;

  /** Disables editing and actions in the built-in composer. */
  @property({ type: Boolean, attribute: 'composer-disabled' }) composerDisabled = false;

  /** Native read-only state forwarded to the built-in composer. */
  @property({ type: Boolean, attribute: 'composer-readonly' }) composerReadonly = false;
  /** Minimum character count forwarded to the built-in composer's textarea. */
  // numeric-guard-exempt: pass-through to <lr-chat-composer>, which applies normalizeLengthLimit().
  @property({ converter: lengthLimitConverter, attribute: 'composer-minlength' }) composerMinlength?: number;
  /** Maximum character count forwarded to the built-in composer's textarea. */
  // numeric-guard-exempt: same <lr-chat-composer> pass-through as composerMinlength above.
  @property({ converter: lengthLimitConverter, attribute: 'composer-maxlength' }) composerMaxlength?: number;

  /** Whether the message field can only be read. @deprecated Use `composerReadonly`. */
  @property({ attribute: false })
  get composerReadOnly(): boolean { return this.composerReadonly; }
  set composerReadOnly(next: boolean) {
    warnDeprecatedUsage(this, 'property', 'composerReadOnly', 'composerReadonly');
    this.composerReadonly = next;
  }
  /** Minimum length of a message. @deprecated Use `composerMinlength`. */
  @property({ attribute: false })
  get composerMinLength(): number | undefined { return this.composerMinlength; }
  set composerMinLength(next: number | undefined) {
    warnDeprecatedUsage(this, 'property', 'composerMinLength', 'composerMinlength');
    this.composerMinlength = next;
  }
  /** Maximum length of a message. @deprecated Use `composerMaxlength`. */
  @property({ attribute: false })
  get composerMaxLength(): number | undefined { return this.composerMaxlength; }
  set composerMaxLength(next: number | undefined) {
    warnDeprecatedUsage(this, 'property', 'composerMaxLength', 'composerMaxlength');
    this.composerMaxlength = next;
  }

  /** Native `spellcheck` state forwarded to the built-in composer's textarea. The attribute's
   *  `false` keyword matches in any letter case. */
  @property({ converter: spellcheckFromAttributeConverter, attribute: 'composer-spellcheck' }) composerSpellcheck = true;
  /** Native `autocapitalize` hint forwarded to the built-in composer's textarea; empty leaves it unset. */
  @property({ attribute: 'composer-autocapitalize', converter: declaredDefaultConverter('') }) composerAutocapitalize = '';
  private readonly composerAutocorrectState = new AutocorrectState(this, true, 'composer-autocorrect');
  /** Native autocorrect state for the built-in composer.
   * @default true */
  @property({ converter: autocorrectConverter, attribute: 'composer-autocorrect' })
  get composerAutocorrect(): boolean {
    return this.composerAutocorrectState.value;
  }
  set composerAutocorrect(next: boolean | string) {
    this.composerAutocorrectState.set(next);
  }
  /** Native textarea `wrap` mode (`soft`, `hard`, or `off`) for the built-in composer. */
  @property({ attribute: 'composer-wrap', converter: declaredDefaultConverter('soft') }) composerWrap: ChatComposerWrap = 'soft';
  /** Native `autocomplete` value forwarded to the built-in composer's textarea; empty leaves it unset. */
  @property({ attribute: 'composer-autocomplete', converter: declaredDefaultConverter('') }) composerAutocomplete = '';
  /** Native `inputmode` hint forwarded to the built-in composer's textarea; empty leaves it unset. */
  @property({ attribute: 'composer-inputmode', converter: declaredDefaultConverter('') }) composerInputMode = '';
  /** Native `enterkeyhint` value forwarded to the built-in composer's textarea; empty leaves it unset. */
  @property({ attribute: 'composer-enterkeyhint', converter: declaredDefaultConverter('') }) composerEnterKeyHint = '';

  private readonly inputAnnouncements = new AnnouncementSinkController(this);
  private lastInputNotices: readonly string[] = [];
  private lastMessagesWindowed = false;
  private inputNoticeMounted = false;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncRegionLabel();
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    this.regionLabel?.release();
    this.regionLabel = undefined;
    super.disconnectedCallback();
    this.inputNoticeMounted = false;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.regionLabel?.release();
    this.regionLabel = undefined;
    this.syncRegionLabel();
    this.hostDescription.adopted();
    this.inputAnnouncements.adopted();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncRegionLabel();
    ensureLazyChildren(this, 'agent-workspace-shell', true);
    if (!this.withoutDetails && !this.slots.hasResolved('details') && this.hasBuiltInDetails) {
      ensureLazyChildren(this, 'agent-workspace', true);
    }
    // The transcript's window moves with every message, so only its start is announced.
    const builtInMessages = !this.slots.hasResolved('messages');
    const windowed = builtInMessages && this.messageWindowOffsetFor(this.effectiveMessages) > 0;
    const notices = this.inputLimitMessages(builtInMessages, windowed);
    const added = notices.flatMap(({ property, text }) =>
      (property === 'messages' && windowed && this.lastMessagesWindowed) || this.lastInputNotices.includes(text)
        ? [] : [text]);
    this.lastMessagesWindowed = windowed;
    if (this.inputNoticeMounted && added.length) this.inputAnnouncements.announcePolite(distinctNotices(added).join(' '));
    // Remember all visible text, even when a moving transcript window was silent.
    this.lastInputNotices = notices.map(({ text }) => text);
    this.inputNoticeMounted = true;
  }

  private inputLimitMessages(includeMessages: boolean, windowed: boolean): { property: keyof typeof INPUT_LIMIT_LABELS; text: string }[] {
    const skipDetails = this.withoutDetails || this.slots.hasResolved('details');
    let format: Intl.NumberFormat | undefined;
    return INPUT_LIMIT_PROPERTIES.flatMap((property) => {
      if (property === 'messages' ? !includeMessages : skipDetails) return [];
      if (property === 'metrics' && !this.run) return [];
      if (property === 'selectedRetrievalChunkIds' && !this.showsRetrieval) return [];
      const loss = publicCollectionTruncation(this, property);
      const retained = property === 'messages' && windowed ? MAX_RENDERED_MESSAGES : loss?.retained;
      if (retained === undefined) return [];
      format ??= getNumberFormat(this.effectiveLocale);
      const text = this.localize('agentWorkspaceInputLimit', undefined, {
        collection: this.localize(INPUT_LIMIT_LABELS[property]), count: format.format(retained),
        total: format.format(loss?.source ?? this.effectiveMessages.length),
      });
      return [{ property, text }];
    });
  }

  private get showsRetrieval(): boolean {
    return this.effectiveRetrievalChunks.length > 0 || this.retrievalLoading || !!this.retrievalErrorText;
  }

  private builtInToolTimeline(): LyraToolTimeline | null {
    // Slot presence settles asynchronously, so also read the live light DOM: details content
    // appended just before the call already replaces the built-in pane it would act on.
    if (this.withoutDetails || this.slots.hasResolved('details') || hasSlotContent(this, 'details')) return null;
    // `:defined` skips a timeline whose deferred registration has not resolved yet.
    return this.renderRoot?.querySelector<LyraToolTimeline>(`${tag('tool-timeline')}:defined`) ?? null;
  }

  /** Closes a vetoed approval in the built-in tool timeline after the host persists its decision.
   * No-op when that timeline or a pending approval is absent, including with a custom details slot. */
  finalizePendingApproval(): void {
    this.builtInToolTimeline()?.finalizePendingApproval();
  }

  /** Releases a vetoed approval in the built-in tool timeline after persistence fails, preserving
   * the open dialog and its edited arguments for retry. No-op without the built-in timeline. */
  revertPendingApproval(): void {
    this.builtInToolTimeline()?.revertPendingApproval();
  }

  private get safeContextTotal(): number {
    return finiteCount(this.contextTotal);
  }

  private get effectiveTools(): readonly ToolTimelineEntry[] {
    return firstByIdentityMemo(this.tools, toolIdentity);
  }

  private get effectiveRetrievalChunks(): readonly RetrievalChunk[] {
    return firstByIdentityMemo(this.retrievalChunks, workspaceId);
  }

  private get effectiveCitations(): readonly Citation[] {
    return firstByIdentityMemo(this.citations, workspaceId);
  }

  private get effectiveContextSegments(): readonly ContextInspectorSegment[] {
    return firstByIdentityMemo(this.contextSegments, workspaceId);
  }

  private messagesMemo?: { source: readonly ChatMessage[]; result: readonly EffectiveWorkspaceMessage[] };

  private get effectiveMessages(): readonly EffectiveWorkspaceMessage[] {
    const source = this.messages ?? NO_MESSAGES;
    if (this.messagesMemo?.source === source) return this.messagesMemo.result;
    const loss = publicCollectionTruncation(this, 'messages');
    const sourceOffset = loss?.kept === 'newest' ? loss.source - source.length : 0;
    // An unchanged message keeps its object, so only the message that grows renders again.
    const previous = new Map(this.messagesMemo?.result.map(({ message }) => [message.id, message]));
    const seen = new Set<string>();
    const messages: EffectiveWorkspaceMessage[] = [];
    for (let sourceIndex = 0; sourceIndex < source.length; sourceIndex++) {
      const message = source[sourceIndex];
      if (!message) continue;
      const id = message?.id;
      if (typeof id !== 'string' || id.trim() === '' || seen.has(id)) continue;
      seen.add(id);
      messages.push({ message: reuseSnapshot(previous.get(id), message), sourceIndex: sourceOffset + sourceIndex });
    }
    this.messagesMemo = { source, result: messages };
    return messages;
  }

  private get safeUnreadStartIndex(): number | null {
    if (this.unreadStartIndex == null) return null;
    const normalized = finiteCount(this.unreadStartIndex);
    if (this.slots.hasResolved('messages')) return normalized;
    const messages = this.effectiveMessages;
    if (messages.length === 0) return null;
    const effectiveIndex = messages.filter(({ sourceIndex }) => sourceIndex < normalized).length;
    return Math.max(0, effectiveIndex - this.messageWindowOffsetFor(messages));
  }

  private get safeComposerMinRows(): number {
    return Math.max(1, finiteCount(this.composerMinRows, 1));
  }

  private get safeComposerMaxRows(): number {
    return Math.max(this.safeComposerMinRows, finiteCount(this.composerMaxRows, 8));
  }

  private onRetrievalSelect = (
    event: CustomEvent<{ selectedChunkIds: string[]; chunks: RetrievalResultsSelectDetail['chunks'] }>
  ): void => {
    // `<lr-retrieval-results>`'s own selection events bubble/compose (LyraElement.emit()'s defaults),
    // so without stopping them here they would keep bubbling straight through this component under
    // the wrong, undocumented name -- this component's own contract is `lr-retrieval-select` below.
    event.stopPropagation();
    const prev = this.selectedRetrievalChunkIds;
    const results = event.currentTarget as (HTMLElement & { selectedChunkIds?: readonly string[] }) | null;
    this.emit('lr-retrieval-select', {
      chunkIds: event.detail.selectedChunkIds,
      chunks: event.detail.chunks,
    });
    queueMicrotask(() => {
      if (!this.isConnected || !results?.isConnected) return;
      if (this.selectedRetrievalChunkIds === prev && results.selectedChunkIds !== this.selectedRetrievalChunkIds) {
        this.requestUpdate();
      }
    });
  };

  private onFollowChange = (event: Event): void => {
    const prev = this.follow;
    const viewport = event.currentTarget as (HTMLElement & { follow?: boolean }) | null;
    queueMicrotask(() => {
      if (!this.isConnected || !viewport?.isConnected) return;
      if (this.follow === prev && viewport.follow !== this.follow) {
        this.requestUpdate();
      }
    });
  };

  private onComposerInput = (event: Event): void => {
    const prev = this.composerValue;
    const composer = event.currentTarget as (HTMLElement & { value?: string }) | null;
    queueMicrotask(() => {
      if (!this.isConnected || !composer?.isConnected) return;
      if (this.composerValue === prev && composer.value !== this.composerValue) {
        this.requestUpdate();
      }
    });
  };

  private onMessageRetry = (event: CustomEvent<{ messageId?: string }>): void => {
    event.stopPropagation();
    if (event.detail.messageId) this.emit('lr-message-retry', { messageId: event.detail.messageId });
  };

  protected stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  protected renderMessageBody(message: ChatMessage): TemplateResult {
    return message.parts?.length
      ? html`<lr-message-parts .strings=${this.strings} .parts=${message.parts} .streamingRender=${this.streamingRender} .withoutImages=${this.withoutImages} .fenceRenderers=${this.fenceRenderers}></lr-message-parts>`
      : html`<lr-markdown .strings=${this.strings} .withoutImages=${this.withoutImages} .fenceRenderers=${this.fenceRenderers}
          .content=${message.text ?? ''}
          .streaming=${message.status === 'streaming'}
          .streamingRender=${this.streamingRender}
          @lr-highlight-activate=${this.stopOwnedEvent}
          @lr-text-select=${this.stopOwnedEvent}
          @lr-anchor-result=${this.stopOwnedEvent}
        ></lr-markdown>`;
  }

  private renderMessage(message: ChatMessage): TemplateResult {
    return html`
      <lr-chat-message .strings=${this.strings}
        part="messages message"
        .messageRole=${message.role}
        .messageId=${message.id}
        .status=${message.status ?? 'sent'}
        .timestamp=${message.timestamp}
        @lr-message-retry=${this.onMessageRetry}
      >
        ${this.renderMessageBody(message)}
      </lr-chat-message>
    `;
  }

  private renderMessages(): TemplateResult {
    const effectiveMessages = this.effectiveMessages;
    if (effectiveMessages.length === 0) {
      return html`<lr-empty part="messages-empty" heading=${this.localize('agentWorkspaceEmpty')}></lr-empty>`;
    }
    const messages = effectiveMessages
      .slice(this.messageWindowOffsetFor(effectiveMessages))
      .map(({ message }) => message);
    return html`${repeat(messages, (message) => message.id, (message) => this.renderMessage(message))}`;
  }

  private messageWindowOffsetFor(messages: readonly EffectiveWorkspaceMessage[]): number {
    return Math.max(0, messages.length - MAX_RENDERED_MESSAGES);
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, childEvents);
    return root;
  }

  private renderHeading(text: string, section = false): TemplateResult {
    const level = resolveHeadingLevel(this.headingLevel, '2');
    return html`<div part=${section ? 'section-heading' : 'heading'} role=${level ? 'heading' : nothing}
      aria-level=${level ? Math.min(6, Number(level) + Number(section)) : nothing}>${text}</div>`;
  }

  private renderDetails(): TemplateResult {
    const tools = this.effectiveTools;
    const retrievalChunks = this.effectiveRetrievalChunks;
    const citations = this.effectiveCitations;
    const contextSegments = this.effectiveContextSegments;
    return html`
      <div part="details-content">
        ${this.run
          ? html`<section part="section">
              ${this.renderHeading(this.localize('agentWorkspaceRun'), true)}
              <lr-agent-run .strings=${this.strings} .run=${this.run} .metrics=${this.metrics}
                .withoutCancel=${this.runWithoutCancel} .withoutRetry=${this.runWithoutRetry}></lr-agent-run>
            </section>`
          : nothing}
        ${tools.length > 0
          ? html`<section part="section">
              ${this.renderHeading(this.localize('agentWorkspaceTools'), true)}
              <lr-tool-timeline .strings=${this.strings} .entries=${tools}></lr-tool-timeline>
            </section>`
          : nothing}
        ${this.showsRetrieval
          ? html`<section part="section">
              ${this.renderHeading(this.localize('agentWorkspaceRetrieval'), true)}
              <lr-retrieval-results .strings=${this.strings}
                .chunks=${retrievalChunks}
                .selectedChunkIds=${live(this.selectedRetrievalChunkIds)}
                .loading=${this.retrievalLoading}
                .hasMore=${this.retrievalHasMore}
                .errorText=${this.retrievalErrorText}
                @lr-selection-change=${this.onRetrievalSelect}
              ></lr-retrieval-results>
            </section>`
          : nothing}
        ${this.groundingAssessment || citations.length > 0
          ? html`<section part="section">
              ${this.renderHeading(this.localize('agentWorkspaceGrounding'), true)}
              <lr-grounding-summary .strings=${this.strings}
                .assessment=${this.groundingAssessment}
                .citations=${citations}
              ></lr-grounding-summary>
            </section>`
          : nothing}
        ${contextSegments.length > 0
          ? html`<section part="section">
              ${this.renderHeading(this.localize('agentWorkspaceContext'), true)}
              <lr-context-inspector .strings=${this.strings}
                .segments=${contextSegments}
                .total=${this.safeContextTotal}
              ></lr-context-inspector>
            </section>`
          : nothing}
      </div>
    `;
  }

  private get hasBuiltInDetails(): boolean {
    return Boolean(
      this.run ||
        this.effectiveTools.length > 0 ||
        this.effectiveRetrievalChunks.length > 0 ||
        this.retrievalLoading ||
        this.retrievalErrorText ||
        this.groundingAssessment ||
        this.effectiveCitations.length > 0 ||
        this.effectiveContextSegments.length > 0,
    );
  }

  constructor() {
    super();
    // The details pane keeps its own landmark and name, and takes a tab stop only while it scrolls.
    trackScrollRegions(this, () => {
      const el = this.renderRoot.querySelector<HTMLElement>('[part="details"]');
      return [el && { el, role: false }];
    });
  }

  override render(): TemplateResult {
    const heading = this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('agentWorkspaceLabel');
    const label = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel) ?? heading;
    const hasSlottedDetails = this.slots.has('details');
    const hasResolvedDetails = this.slots.hasResolved('details');
    const hasDetails = hasSlottedDetails || (!this.withoutDetails && this.hasBuiltInDetails);
    const hasSlottedComposer = this.slots.has('composer');
    const hasResolvedComposer = this.slots.hasResolved('composer');
    const hasResolvedMessages = this.slots.hasResolved('messages');
    const windowed = !hasResolvedMessages && this.messageWindowOffsetFor(this.effectiveMessages) > 0;
    const inputLimits = distinctNotices(this.inputLimitMessages(!hasResolvedMessages, windowed).map(({ text }) => text));
    const hasHeaderActions = this.slots.has('header-actions');
    return html`
      <div part="base" role="region" aria-label=${label}>
        <div part="header" ?hidden=${!heading && inputLimits.length === 0 && !hasHeaderActions && !hasMissingLazyChildren(this)}>
          ${heading ? this.renderHeading(heading) : nothing}
          ${inputLimits.map((notice) => html`<p part="input-limit" role="note">${notice}</p>`)}
          ${renderMissingNotice(this)}<span part="header-actions" ?hidden=${!hasHeaderActions} @lr-input=${this.stopOwnedEvent}
            ><slot name="header-actions"></slot
          ></span>
        </div>
        <div part="body" data-details=${hasDetails ? 'true' : 'false'}>
          <section part="conversation">
            <lr-chat-viewport .strings=${this.strings}
              part="viewport"
              .follow=${live(this.follow)}
              .unreadStartIndex=${this.safeUnreadStartIndex}
              aria-label=${this.localize('agentWorkspaceConversation')}
              @lr-follow-change=${this.onFollowChange}
            >
              <slot name="messages"
                >${hasResolvedMessages ? nothing : this.renderMessages()}</slot
              >
            </lr-chat-viewport>
          </section>
          <aside
            part="details"
            aria-label=${this.localize('agentWorkspaceDetails')}
            ?hidden=${!hasDetails}
          >
            <slot name="details"
              >${!this.withoutDetails && !hasResolvedDetails ? this.renderDetails() : nothing}</slot
            >
          </aside>
        </div>
        <div part="composer" ?hidden=${this.withoutComposer && !hasSlottedComposer}>
          <slot name="composer">
            ${!this.withoutComposer && !hasResolvedComposer
              ? html`<lr-chat-composer .strings=${this.strings}
                  part="composer-input"
                  frame="plain"
                  .value=${live(this.composerValue)}
                  .status=${this.composerStatus}
                  .minRows=${this.safeComposerMinRows}
                  .maxRows=${this.safeComposerMaxRows}
                  .submitDisabled=${this.composerSubmitDisabled}
                  .withoutStop=${this.composerWithoutStop}
                  .withoutEnterSubmit=${this.composerWithoutEnterSubmit}
                  .disabled=${this.composerDisabled}
                  .readonly=${this.composerReadonly}
                  .minlength=${this.composerMinlength}
                  .maxlength=${this.composerMaxlength}
                  .spellcheck=${this.composerSpellcheck}
                  .autocapitalize=${this.composerAutocapitalize}
                  autocorrect=${this.hasAttribute('composer-autocorrect')
                    ? (this.composerAutocorrect ? 'on' : 'off')
                    : nothing}
                  .autocorrect=${this.composerAutocorrect}
                  .wrap=${this.composerWrap}
                  .autocomplete=${this.composerAutocomplete}
                  .inputMode=${this.composerInputMode}
                  .enterKeyHint=${this.composerEnterKeyHint}
                  placeholder=${this.composerPlaceholder == null
                    ? this.localize('composerPlaceholder')
                    : this.composerPlaceholder}
                  @lr-input=${this.onComposerInput}
                ></lr-chat-composer>`
              : nothing}
          </slot>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-agent-workspace': LyraAgentWorkspace;
  }
}
