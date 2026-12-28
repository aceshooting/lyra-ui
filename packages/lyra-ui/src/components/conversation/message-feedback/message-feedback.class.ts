import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { normalizeLengthLimit } from '../../../internal/length-constraints.js';
import { AutocorrectState, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import {
  html,
  nothing,
  type ComplexAttributeConverter,
  type PropertyDeclaration,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { thumbIcon } from '../../../internal/icons.js';
import { nextId } from '../../../internal/a11y.js';
import { activeFocusFromHost, activeElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isObjectValue } from '../../../internal/data-descriptors.js';
import {
  autocorrectConverter,
  blankNumberConverter,
  declaredDefaultConverter,
  omittedEmptyStringConverter,
  repairReflectedAttribute,
  trueDefaultSpellcheckConverter,
} from '../../../internal/converters.js';
import type { LyraTextWrap } from '../../../internal/shared-unions.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { waitForTransitionSettle } from '../../../internal/css-motion-time.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import {
  EMPTY_FEEDBACK_DETAIL_PROJECTION,
  hasFeedbackDetailContent,
  ownFeedbackDetail,
  projectFeedbackDetail,
  type FeedbackDetailProjection,
} from './feedback-detail-projection.js';
import { styles } from './message-feedback.styles.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import { leaseTabIndex } from '../../../internal/roving-toolbar.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_feedbackCommentLabel, LYRA_DEFAULT_feedbackCommentPlaceholder, LYRA_DEFAULT_feedbackCommentTooLong, LYRA_DEFAULT_feedbackNegative, LYRA_DEFAULT_feedbackPositive, LYRA_DEFAULT_feedbackReasonsLabel, LYRA_DEFAULT_feedbackSingleReasonDescription, LYRA_DEFAULT_feedbackSubmit, LYRA_DEFAULT_feedbackSubmitted } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_close, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_remove, LYRA_DEFAULT_textareaCharacterCount, LYRA_DEFAULT_textareaCharactersRemaining, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

// Feedback reason choices register their chips the first time they render.
const MESSAGE_FEEDBACK_CHILDREN = { chip: () => import('../../lr-chip.js') };

export interface MessageFeedbackReason {
  readonly id: string;
  readonly label: string;
}

export type MessageFeedbackRating = 'up' | 'down';
export type MessageFeedbackValue = MessageFeedbackRating | null;

const RATING_CONVERTER: ComplexAttributeConverter<MessageFeedbackValue> = Object.freeze({
  fromAttribute: (value: string | null): MessageFeedbackValue =>
    value === 'up' || value === 'down' ? value : null,
  toAttribute: (value: MessageFeedbackValue): string | null =>
    value === 'up' || value === 'down' ? value : null,
});

export type MessageFeedbackDetailFor = 'none' | 'up' | 'down' | 'both';

/** Optional toggle-chip cardinality; single mode still permits no selected reason. */
export type MessageFeedbackReasonSelection = 'multiple' | 'single';

export interface MessageFeedbackDetailConfiguration {
  readonly reasons?: readonly MessageFeedbackReason[] | undefined;
  readonly commentable?: boolean | undefined;
  /** Defaults to multiple; single keeps the latest selected reason and permits clearing it. */
  readonly reasonSelection?: MessageFeedbackReasonSelection | undefined;
  /** Raw UTF-16 draft limit, normalized to a nonnegative integer. Invalid/omitted is unbounded.
   * Oversized drafts survive policy changes and must be corrected before submitting. */
  readonly commentMaxLength?: number | undefined;
}

/** One detail configuration per rating. A rating without an entry uses the shared `detail`. */
export interface MessageFeedbackDetailByRating {
  readonly up?: MessageFeedbackDetailConfiguration | undefined;
  readonly down?: MessageFeedbackDetailConfiguration | undefined;
}

/** What an `immediate-rating` submit request carries: the rating alone, or the later details. */
export type MessageFeedbackSubmitStage = 'rating' | 'details';

/** Native `<textarea wrap>` values accepted by the optional comment field. */
export type MessageFeedbackWrap = LyraTextWrap;

export interface MessageFeedbackSubmitDetail {
  rating: MessageFeedbackValue;
  reasonIds: string[];
  comment: string;
  /** Present only while `immediate-rating` is set. `rating` is sent as soon as a thumb changes the
   *  rating: its `reasonIds` and `comment` are always empty and say nothing about details saved
   *  earlier. `details` is sent by the panel's submit button and carries the complete feedback. */
  readonly stage?: MessageFeedbackSubmitStage;
  /** Opaque, nonblank correlation identity for this one feedback persistence transaction. */
  readonly submissionId: string;
}

export interface MessageFeedbackWithdrawDetail {
  /** The persisted rating being withdrawn. */
  readonly rating: MessageFeedbackRating;
  /** Opaque, nonblank correlation identity for this withdrawal persistence transaction. */
  readonly submissionId: string;
}

export interface LyraMessageFeedbackEventMap {
  'lr-feedback-change': CustomEvent<{ rating: MessageFeedbackValue }>;
  'lr-feedback-submit-request': CustomEvent<LyraEventDetailSnapshot<MessageFeedbackSubmitDetail>>;
  'lr-feedback-withdraw-request': CustomEvent<LyraEventDetailSnapshot<MessageFeedbackWithdrawDetail>>;
  'lr-toolbar-actions-change': Event;
  blur: FocusEvent;
  focus: FocusEvent;
}

type PendingSubmissionSettlement = 'finalize' | 'revert';

interface PendingMessageFeedbackSubmission {
  readonly kind: 'submit' | 'withdraw';
  readonly submissionId: string;
  readonly sequence: number;
  readonly lifecycleGeneration: number;
  readonly rating: MessageFeedbackValue;
  readonly detail: MessageFeedbackDetailConfiguration | undefined;
  readonly detailByRating: MessageFeedbackDetailByRating | undefined;
  readonly detailFor: MessageFeedbackDetailFor;
  /** The rating was sent ahead of its details, so success leaves the open panel in place. */
  readonly keepsPanel: boolean;
  readonly previousRating: MessageFeedbackValue;
  readonly previousReasonIds: readonly string[];
  readonly previousReasonDraftDirty: boolean;
  readonly previousCommentDraft: string;
  readonly panelWasOpen: boolean;
  settlement?: PendingSubmissionSettlement;
}

/**
 * `<lr-message-feedback>` — thumbs up/down for one assistant message, with an optional inline
 * detail step (categorical reason chips + a free-text comment) that opens as a disclosure directly
 * below the thumbs. `rating` is the current presentation state; every terminal persistence request
 * uses the same cancelable `lr-feedback-submit-request` transaction.
 *
 * Activating the pressed thumb while its detail panel is open toggles it off to `null` (mirrors
 * `<lr-rating>`'s re-activate-to-clear contract). If that applicable panel was closed without
 * changing the rating (for example with Escape), activating the still-pressed thumb reopens it with
 * the surviving draft. A thumbs-only configuration (no `detail`, e.g.
 * `<lr-message-actions>`'s embedded built-in) never has a panel to reopen, so its thumbs always
 * behave as a plain toggle.
 * The detail record and its reasons are a bounded clone-owned readonly snapshot. Create and
 * reassign a new detail record after changes. When the detail record enables a comment textarea,
 * its native `spellcheck`, `autocapitalize`, `autocorrect`, and `wrap` properties forward from
 * this element; no textarea exists, and those values have no rendered target, otherwise.
 *
 * With `immediate-rating`, pressing a thumb that opens a panel submits the rating at once
 * (`stage: 'rating'`) and keeps the panel open; its submit button then sends the complete feedback
 * as an update (`stage: 'details'`). `keep-comment` carries the comment draft, and the reasons the
 * new rating also offers, over to the other thumb. `detailByRating` gives each rating its own
 * reasons and comment policy, and `with-close` adds a visible button that closes the panel like
 * Escape does, without submitting.
 *
 * Asynchronous finalization or reversion preserves focus on an outside control. Settlement retains the existing thumb/submit fallback when focus remains within the feedback or was lost as its pending controls became disabled.
 *
 * @customElement lr-message-feedback
 * @event lr-feedback-change - `detail: { rating }`. Fires whenever thumb interaction changes the
 *   provisional rating, including clearing it to `null`.
 * @event lr-feedback-submit-request - Frozen `detail: { rating, reasonIds, comment, submissionId }`, fired
 *   immediately for a thumbs-only terminal choice or by the detail panel's submit button. While
 *   `immediate-rating` is set, `detail.stage` is also present: `'rating'` or `'details'`.
 *   `submissionId` is a nonblank, never-reused transaction identity. Cancelable:
 *   `preventDefault()` holds the panel in its reflected `pending` state until the host calls
 *   `finalizePendingSubmit(submissionId)` after persistence succeeds or
 *   `revertPendingSubmit(submissionId)` after it fails. The legacy no-argument settle form works
 *   only for this instance's first never-invalidated transaction; later calls fail closed. An
 *   uncanceled submit retains the synchronous close/announce/focus behavior.
 * @event lr-feedback-withdraw-request - Frozen `detail: { rating, submissionId }`, fired when
 *   `withdrawable` is enabled and the user requests withdrawal of an active rating (via the panel's
 *   withdraw button or by re-activating the active thumb). Cancelable: `preventDefault()` holds the
 *   control in `pending` until `finalizePendingSubmit(submissionId)` or
 *   `revertPendingSubmit(submissionId)` resolves it.
 * @event {FocusEvent} blur - Re-dispatched from the comment `<textarea>`'s own native `blur` -- bubbling and
 *   composed (unlike the native event, which is neither), so a listener above the shadow boundary
 *   can observe it. Mirrors `<lr-model-select>`'s identical re-dispatch for its own free-text
 *   `<input>`.
 * @event {FocusEvent} focus - Re-dispatched from the comment `<textarea>`'s own native `focus`, for the same
 *   reason as `blur`.
 * @event lr-toolbar-actions-change - No-detail coordination event emitted when the logical
 *   toolbar actions exposed by this provider change availability or order.
 * @slot comment-hint - Custom helper text below the optional comment `<textarea>` (replaces
 *   `comment-hint`).
 * @slot error - Custom inline error message (replaces `error-text`).
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The root.
 * @csspart thumbs - The wrapper around both thumb buttons.
 * @csspart up-button - The thumbs-up toggle button.
 * @csspart down-button - The thumbs-down toggle button.
 * @csspart panel - The inline detail disclosure. Only rendered for a non-empty `detail`.
 * @csspart reasons - The reason-chip group. Only rendered when `detail.reasons` is non-empty.
 * @csspart comment - The comment `<textarea>`. Only rendered when `detail.commentable` is true.
 * @csspart comment-hint - Optional helper text below the comment `<textarea>`.
 * @csspart comment-count - Live character count below the comment `<textarea>` when `with-count` is set.
 * @csspart comment-error - The localized oversized-comment error.
 * @csspart error - Inline error message from `error-text` or the `error` slot.
 * @csspart withdraw-button - The panel's withdrawal button, rendered when `withdrawable` is set and a rating is active.
 * @csspart close-button - The panel's button that closes it without submitting, rendered when
 *   `with-close` is set.
 * @csspart submit-button - The panel's submit button.
 *
 * @cssprop [--lr-message-feedback-up-active-color=var(--lr-color-success)] - Glyph color of the
 *   pressed thumbs-up button. Not declared on `:host`, so it can be set on the element or any
 *   ancestor; scoped to the pressed state, unlike overriding the shared `--lr-color-success`.
 * @cssprop [--lr-message-feedback-up-active-bg=var(--lr-color-success-quiet)] - Background of the
 *   pressed thumbs-up button.
 * @cssprop [--lr-message-feedback-up-active-border-color=var(--lr-color-success)] - Border color of the
 *   pressed thumbs-up button.
 * @cssprop [--lr-message-feedback-down-active-color=var(--lr-color-danger)] - Glyph color of the
 *   pressed thumbs-down button.
 * @cssprop [--lr-message-feedback-down-active-bg=var(--lr-color-danger-quiet)] - Background of the
 *   pressed thumbs-down button.
 * @cssprop [--lr-message-feedback-down-active-border-color=var(--lr-color-danger)] - Border color of the
 *   pressed thumbs-down button.
 * @cssprop --lr-icon-button-bg - Resting background of the rating buttons when unselected.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the rating buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the rating buttons.
 * @cssprop --lr-icon-button-border - Resting border of the rating buttons when unselected.
 * @cssprop --lr-icon-button-active-border - Pressed border of the rating buttons when unselected.
 * @cssprop --lr-icon-button-hover-border - Hover border of the rating buttons when unselected.
 * @cssprop --lr-icon-button-color - Resting foreground of the rating buttons when unselected.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the rating buttons when unselected.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the rating buttons when unselected.
 * @cssprop --lr-icon-button-radius - Corner radius of the rating buttons.
 * @cssprop [--lr-message-feedback-submit-bg=var(--lr-color-brand)] - Background of
 *   `[part="submit-button"]`.
 * @cssprop [--lr-message-feedback-submit-color=var(--lr-color-on-brand)] - Text color of the submit
 *   button.
 * @cssprop [--lr-message-feedback-submit-border-color=var(--lr-color-border)] - Border color of the
 *   submit button.
 * @cssprop --lr-message-feedback-submit-hover-bg - Hover background of the submit button. Defaults
 *   to its fill mixed by the hover step.
 * @cssprop --lr-message-feedback-submit-active-bg - Pressed background of the submit button.
 *   Defaults to its fill mixed by the press step.
 * @cssprop [--lr-message-feedback-comment-hover-border-color=var(--lr-color-brand)] - Border color
 *   of the hovered `[part="comment"]` field.
 * @status stable
 * @since 4.0.0
 */
export class LyraMessageFeedback extends LyraElement<LyraMessageFeedbackEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    close: LYRA_DEFAULT_close,
    feedbackCommentLabel: LYRA_DEFAULT_feedbackCommentLabel,
    feedbackCommentPlaceholder: LYRA_DEFAULT_feedbackCommentPlaceholder,
    feedbackCommentTooLong: LYRA_DEFAULT_feedbackCommentTooLong,
    feedbackNegative: LYRA_DEFAULT_feedbackNegative,
    feedbackPositive: LYRA_DEFAULT_feedbackPositive,
    feedbackReasonsLabel: LYRA_DEFAULT_feedbackReasonsLabel,
    feedbackSingleReasonDescription: LYRA_DEFAULT_feedbackSingleReasonDescription,
    feedbackSubmit: LYRA_DEFAULT_feedbackSubmit,
    feedbackSubmitted: LYRA_DEFAULT_feedbackSubmitted,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    remove: LYRA_DEFAULT_remove,
    textareaCharacterCount: LYRA_DEFAULT_textareaCharacterCount,
    textareaCharactersRemaining: LYRA_DEFAULT_textareaCharactersRemaining,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  private emitFeedbackSubmitRequest(detail: LyraMessageFeedbackEventMap['lr-feedback-submit-request']['detail']): CustomEvent {
    const request = this.emit('lr-feedback-submit-request', Object.freeze(detail), { cancelable: true });
    return request;
  }

  private emitFeedbackWithdrawRequest(detail: LyraMessageFeedbackEventMap['lr-feedback-withdraw-request']['detail']): CustomEvent {
    return this.emit('lr-feedback-withdraw-request', Object.freeze(detail), { cancelable: true });
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['detail', 'detailByRating', 'reasonIds']);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-feedback-submit-request',
    'lr-feedback-withdraw-request',
  ]);

  private _rating: MessageFeedbackValue = null;

  /** Current provisional or persisted rating. Host-writable for controlled restoration;
   *  unrecognized values normalize to `null` and clear the reflected attribute. */
  @property({ reflect: true, converter: RATING_CONVERTER })
  get rating(): MessageFeedbackValue {
    return this._rating;
  }
  set rating(value: MessageFeedbackValue) {
    const normalized: MessageFeedbackValue = value === 'up' || value === 'down' ? value : null;
    repairReflectedAttribute(this, 'rating', normalized ?? undefined);
    const previous = this._rating;
    if (previous === normalized) return;
    this._rating = normalized;
    this.requestUpdate('rating', previous);
  }

  /** Controlled selected reason identifiers restored from persisted feedback. Assigning a new array
   *  replaces the active draft selection without emitting events. */
  @property({ attribute: false }) reasonIds: readonly string[] = [];

  /** Controlled feedback comment restored from persisted feedback. Assigning a new value replaces
   *  the active draft comment without emitting events. */
  @property({ converter: declaredDefaultConverter('') }) comment = '';

  /** Enables explicit feedback withdrawal via `lr-feedback-withdraw-request` (renders a withdraw
   *  button in the detail panel and routes clearing an active rating through withdrawal). */
  @property({ type: Boolean, reflect: true }) withdrawable = false;

  /** One clone-owned explicit detail configuration. Omit it for a thumbs-only control; reassign a
   *  new record after changing its reasons. */
  @property({ attribute: false }) detail?: MessageFeedbackDetailConfiguration;

  /** Separate detail configurations for the two ratings. A rating with an entry here opens a panel
   *  with that entry, whatever `detailFor` selects apart from `'none'`; an entry without reasons and
   *  comment keeps that rating thumbs-only. A rating without an entry uses `detail` and `detailFor`. */
  @property({ attribute: false }) detailByRating?: MessageFeedbackDetailByRating;

  /** Submits a new rating at once instead of waiting for the panel's submit button, which then sends
   *  the details as an update. `detail.stage` of `lr-feedback-submit-request` tells the two apart. */
  @property({ type: Boolean, reflect: true, attribute: 'immediate-rating' }) immediateRating = false;

  /** Keeps the comment draft when the user switches to the other rating, and the selected reasons
   *  that rating also offers. Removing the rating still clears both. */
  @property({ type: Boolean, reflect: true, attribute: 'keep-comment' }) keepComment = false;

  /** Adds a visible, localized button that closes the detail panel without submitting and returns
   *  focus to the active thumb. The rating and the draft stay, as with Escape. */
  @property({ type: Boolean, reflect: true, attribute: 'with-close' }) withClose = false;

  /** Which rating opens the configured detail panel. `'none'` explicitly makes even a populated
   *  configuration thumbs-only; `'up'`, `'down'` (default), and `'both'` select ownership. */
  @property({ attribute: 'detail-for', converter: declaredDefaultConverter('down') }) detailFor: MessageFeedbackDetailFor = 'down';

  /** Read-only display of a recorded rating -- both thumbs become inert. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** A canceled `lr-feedback-submit-request` is awaiting host persistence. While true, every feedback control is
   *  disabled and the open panel is busy. Resolve through `finalizePendingSubmit()` or
   *  `revertPendingSubmit()`; the component sets this state automatically. */
  @property({ type: Boolean, reflect: true }) pending = false;

  /** Native spellcheck state for the optional comment textarea. `spellcheck="false"` parses false. */
  @property({ converter: trueDefaultSpellcheckConverter }) override spellcheck = true;

  /** Native autocapitalization hint for the optional comment textarea. Empty preserves its default. */
  @property({ converter: omittedEmptyStringConverter }) override autocapitalize = '';

  private readonly autocorrectState = new AutocorrectState(this, true);

  /** Native autocorrect state for the optional comment textarea. Reads are boolean; writes also
   *  accept the legacy `'off'` and `'false'` string forms.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }

  /** Optional helper text shown beneath the comment textarea when `detail.commentable` is true
   *  (overridden by slotted `comment-hint` content). Unset: no hint chrome renders. */
  @property({ attribute: 'comment-hint' }) commentHint: string | null = '';

  /** Shows a localized live character count beneath the comment textarea when `detail.commentable`
   *  is true, reporting remaining characters when a max length is configured. */
  @property({ type: Boolean, reflect: true, attribute: 'with-count' }) withCount = false;

  /** Optional raw UTF-16 character limit for the comment textarea. When set to a valid nonnegative
   *  integer, takes precedence over `detail.commentMaxLength`. */
  @property({ attribute: 'max-comment-length', converter: blankNumberConverter(undefined) })
  maxCommentLength?: number;

  /** Inline error message shown beneath the feedback control (overridden by slotted `error`
   *  content). An error set after mount is announced. Unset: no error chrome renders. */
  @property({ attribute: 'error-text' }) errorText: string | null = '';

  /** Native wrapping mode for the optional comment textarea. Removing `wrap` restores `'soft'`. */
  @property({ converter: declaredDefaultConverter<MessageFeedbackWrap>('soft') })
  wrap: MessageFeedbackWrap = 'soft';

  @state() private panelOpen = false;
  @state() private panelHidden = true;
  @state() private selectedReasonIds: string[] = [];
  @state() private commentDraft = '';
  @state() private commentLengthError = false;
  private panelHideToken = 0;
  private panelHideSettle?: { cancel(): void };
  /** The user chose or cleared the current reasons, so `reasonIds` no longer decides them. */
  private reasonDraftDirty = false;
  private readonly detailProjections = new WeakMap<object, FeedbackDetailProjection>();
  private pendingInternalRating: { rating: MessageFeedbackValue } | undefined;
  private submissionSequence = 0;
  private submissionCount = 0;
  private legacyNoArgumentSettlementInvalidated = false;
  private lifecycleGeneration = 0;
  private focusGeneration = 0;
  private settingPending = false;
  private dispatchingSubmission?: PendingMessageFeedbackSubmission;
  private pendingSubmission?: PendingMessageFeedbackSubmission;

  @query('[part="up-button"]') private upButtonEl?: HTMLButtonElement;
  @query('[part="down-button"]') private downButtonEl?: HTMLButtonElement;
  @query('[part="submit-button"]') private submitButtonEl?: HTMLButtonElement;
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  /** The error text last seen; unset until the first render, whose error is not announced. */
  private announcedError?: string;
  private readonly slots = new SlotPresenceController(this, { observeLightDom: true });
  /** Content that a wrapper forwards can change without a render of this component. */
  private readonly errorTextObserver = new AccessibleTextController(this, ['error'], () => this.announceError(), ['slot'], false);
  private readonly countAnnounceTimer = new OwnedTimeout(this);

  private readonly panelId = 'message-feedback-panel';
  private readonly reasonDescriptionId = 'message-feedback-reason-description';
  private readonly commentHintId = 'message-feedback-comment-hint';
  private readonly commentErrorId = 'message-feedback-comment-error';
  private readonly errorId = 'message-feedback-error';
  private readonly upToolbarAction = this.createToolbarAction('up');
  private readonly downToolbarAction = this.createToolbarAction('down');

  private createToolbarAction(direction: MessageFeedbackRating): LyraToolbarAction {
    const host = this;
    const button = () => direction === 'up' ? host.upButtonEl : host.downButtonEl;
    const tabIndexLease = leaseTabIndex();
    return {
      id: direction,
      get disabled() {
        return !button() || button()!.disabled;
      },
      focus(options) {
        button()?.focus(options);
      },
      setTabIndex(tabIndex) {
        tabIndexLease.set(button(), tabIndex);
      },
      releaseTabIndex: () => tabIndexLease.release(),
      matchesEventPath(path) {
        const target = button();
        return target !== undefined && path.includes(target);
      },
    };
  }

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string {
    return this.commentDraft;
  }

  /** Ordered logical actions exposed to an enclosing toolbar without exposing shadow nodes.
   *  A parent releases its optional lease when this provider leaves, restoring an untouched
   *  authored thumb tabindex without replacing a later consumer value. */
  getToolbarActions(): readonly LyraToolbarAction[] {
    return [this.upToolbarAction, this.downToolbarAction];
  }

  /** Focuses the thumb matching the current `rating` (the up thumb when `rating` is `null`) --
   *  lets a toolbar embedding this component (e.g. `<lr-message-actions>`) treat it as one
   *  arrow-key stop. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    (this.rating === 'down' ? this.downButtonEl : this.upButtonEl)?.focus(options);
  }

  /** Blurs whichever internal thumb or open-panel control currently holds focus. */
  override blur(): void {
    const active = this.isConnected ? activeElementIn(this.shadowRoot) : null;
    if (active && 'blur' in active && typeof active.blur === 'function') {
      (active as HTMLElement).blur();
      return;
    }
    super.blur();
  }

  /** Activates the thumb matching the current rating (the up thumb when unset). */
  override click(): void {
    if (this.disabled || this.pending || deferClick(this)) return;
    (this.rating === 'down' ? this.downButtonEl : this.upButtonEl)?.click();
  }

  private get detailReasons(): readonly MessageFeedbackReason[] {
    return this.currentDetailProjection.reasons;
  }

  private get detailCommentable(): boolean {
    return this.currentDetailProjection.commentable;
  }

  /** The record that configures `rating`: its own entry, else the shared `detail`. */
  private detailSource(rating: MessageFeedbackRating = this.rating ?? 'down'): unknown {
    return ownFeedbackDetail(this.detailByRating, rating) ?? this.detail;
  }

  private projectionOf(source: unknown): FeedbackDetailProjection {
    if (!isObjectValue(source)) return EMPTY_FEEDBACK_DETAIL_PROJECTION;
    let projection = this.detailProjections.get(source);
    if (!projection) this.detailProjections.set(source, (projection = projectFeedbackDetail(source)));
    return projection;
  }

  private get currentDetailProjection(): FeedbackDetailProjection {
    return this.projectionOf(this.detailSource());
  }

  private detailApplies(direction: MessageFeedbackRating): boolean {
    return this.detailFor === 'both' || this.detailFor === direction ||
      (this.detailFor !== 'none' && ownFeedbackDetail(this.detailByRating, direction) !== undefined);
  }

  /** Whether `direction` opens a panel that has something to show. */
  private expands(direction: MessageFeedbackRating): boolean {
    return this.detailApplies(direction) && hasFeedbackDetailContent(this.projectionOf(this.detailSource(direction)));
  }

  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration,
  ): void {
    const currentValue =
      name === 'rating'
        ? this.rating
        : name === 'detail'
        ? this.detail
        : name === 'detailByRating'
        ? this.detailByRating
        : name === 'detailFor'
        ? this.detailFor
        : name === 'pending'
        ? this.pending
        : undefined;
    const changed = oldValue !== currentValue;
    const internalRatingWrite =
      name === 'rating' && this.pendingInternalRating?.rating === this.rating;
    if (
      changed &&
      (name === 'rating' || name === 'detail' || name === 'detailByRating' || name === 'detailFor' || name === 'pending') &&
      !(name === 'rating' && internalRatingWrite)
    ) {
      if (name === 'rating') this.pendingInternalRating = undefined;
      this.focusGeneration = (this.focusGeneration ?? 0) + 1;
      if (
        this.pendingSubmission &&
        (name !== 'pending' || (!this.settingPending && this.pending === false))
      ) {
        this.invalidatePendingSubmission();
      }
    }
    super.requestUpdate(name, oldValue, options);
  }

  private resetTransientState(): void {
    this.lifecycleGeneration += 1;
    this.countAnnounceTimer.cancel();
    this.invalidatePendingSubmission();
    this.panelOpen = false;
    this.panelHideToken++;
    this.cancelPanelHideSettle();
    this.panelHidden = true;
    this.commentLengthError = false;
    this.upToolbarAction.releaseTabIndex?.();
    this.downToolbarAction.releaseTabIndex?.();
  }

  override disconnectedCallback(): void {
    this.resetTransientState();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
    this.errorTextObserver.adopted();
    this.resetTransientState();
  }

  private normalizedControlledReasonIds(): string[] {
    if (!isRuntimeArray(this.reasonIds)) return [];
    const validIds = new Set(this.detailReasons.map((reason) => reason.id));
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const raw of this.reasonIds as readonly unknown[]) {
      if (typeof raw !== 'string' || seen.has(raw)) continue;
      if (validIds.size > 0 && !validIds.has(raw)) continue;
      seen.add(raw);
      ids.push(raw);
    }
    return this.currentDetailProjection.reasonSelection === 'single' ? ids.slice(-1) : ids;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    const controlledComment = typeof this.comment === 'string' ? this.comment : '';
    if (changed.has('rating')) {
      const internal = this.pendingInternalRating?.rating === this.rating;
      this.pendingInternalRating = undefined;
      if (!internal) {
        this.invalidatePendingSubmission();
        this.setPending(false);
        this.panelOpen = false;
        this.reasonDraftDirty = false;
        this.selectedReasonIds = this.rating ? this.normalizedControlledReasonIds() : [];
        this.commentDraft = this.rating ? controlledComment : '';
      }
    }
    if (changed.has('reasonIds')) {
      this.reasonDraftDirty = false;
      this.selectedReasonIds = this.normalizedControlledReasonIds();
    }
    if (changed.has('comment')) {
      this.commentDraft = controlledComment;
    }
    // A rating without a panel only keeps the draft: the panel it was made in fits it to its reasons.
    if ((changed.has('detail') || changed.has('detailByRating')) && (!this.rating || this.expands(this.rating))) {
      if (!this.reasonDraftDirty && isRuntimeArray(this.reasonIds) && this.reasonIds.length > 0) {
        this.selectedReasonIds = this.normalizedControlledReasonIds();
      } else {
        const validIds = new Set(this.detailReasons.map((reason) => reason.id));
        this.selectedReasonIds = this.selectedReasonIds.filter((id) => validIds.has(id));
        if (this.currentDetailProjection.reasonSelection === 'single') {
          this.selectedReasonIds = this.selectedReasonIds.slice(-1);
        }
      }
      if (!this.detailCommentable && !this.keepComment) this.commentDraft = '';
    }
    if (!this.commentExceedsLimit) this.commentLengthError = false;
    if (!this.withCount || !this.panelOpen || !this.detailCommentable) {
      this.countAnnounceTimer.cancel();
    }
    if (this.panelOpen && (!this.rating || !this.expands(this.rating))) {
      this.invalidatePendingSubmission();
      this.setPending(false);
      this.panelOpen = false;
      if (changed.has('detailFor')) {
        this.reasonDraftDirty = false;
        this.selectedReasonIds = [];
        this.commentDraft = '';
      }
    }
    if (this.panelOpen) {
      this.panelHideToken++;
      this.cancelPanelHideSettle();
      this.panelHidden = false;
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.detailReasons.length > 0) {
      ensureLazyChildren(this, MESSAGE_FEEDBACK_CHILDREN, true);
    }
    if (!this.panelOpen && !this.panelHidden) {
      if (this.isConnected) void this.settlePanelHidden();
      else this.panelHidden = true;
    }
    this.errorTextObserver.setEnabled(this.slots.has('error'));
    this.announceError();
    if (changed.has('disabled') || changed.has('pending')) {
      this.emit('lr-toolbar-actions-change');
    }
  }

  private async settlePanelHidden(): Promise<void> {
    const token = ++this.panelHideToken;
    this.cancelPanelHideSettle();
    await this.updateComplete;
    if (token !== this.panelHideToken || this.panelOpen) return;
    const settle = waitForTransitionSettle(
      this.renderRoot.querySelector<HTMLElement>('[part="panel"]'),
      this,
      { reducedMotion: prefersReducedMotion(this) },
    );
    this.panelHideSettle = settle;
    await settle.finished;
    if (this.panelHideSettle === settle) this.panelHideSettle = undefined;
    if (token !== this.panelHideToken || this.panelOpen) return;
    this.panelHidden = true;
  }

  private cancelPanelHideSettle(): void {
    const settle = this.panelHideSettle;
    this.panelHideSettle = undefined;
    settle?.cancel();
  }

  /** Announces an error that appears or changes after mount; the thumbs, the comment and the submit
   *  button only refer to it, which is heard when one of them takes focus. */
  private announceError(): void {
    const slot = this.slots.has('error') ? this.renderRoot.querySelector<HTMLSlotElement>('slot[name="error"]') : null;
    const text = (slot ? composedAccessibilityText(slot.assignedNodes()) : normalizeLabel(this.errorText) ?? '').trim();
    const previous = this.announcedError;
    this.announcedError = text;
    if (previous === undefined || !text || text === previous || !isAccessibilityVisible(this)) return;
    this.sink.announceAssertive(text);
  }

  /** A synchronous `lr-feedback-change` listener may rewrite the rating, disable or detach this
   *  control; a follow-on persistence request must not act on that stale interaction. */
  private feedbackIsCurrent(rating: MessageFeedbackValue): boolean {
    return this.isConnected && !this.disabled && !this.pending && this.rating === rating;
  }

  private setRatingFromInteraction(rating: MessageFeedbackValue): void {
    if (rating === this.rating) {
      if (this.pendingInternalRating?.rating !== rating) this.pendingInternalRating = undefined;
      return;
    }
    this.pendingInternalRating = { rating };
    this.rating = rating;
  }

  private activateThumb(next: MessageFeedbackRating): void {
    if (this.disabled || this.pending) return;
    const previousRating = this.rating;
    const previousPanelOpen = this.panelOpen;
    const previousReasonIds = [...this.selectedReasonIds];
    const previousReasonDraftDirty = this.reasonDraftDirty;
    const previousCommentDraft = this.commentDraft;
    if (this.rating === next) {
      if (this.panelOpen) {
        if (this.withdrawable) {
          this.requestWithdraw();
          return;
        }
        this.setRatingFromInteraction(null);
        this.panelOpen = false;
        this.reasonDraftDirty = true;
        this.selectedReasonIds = [];
        this.commentDraft = '';
        this.emit('lr-feedback-change', { rating: null });
        if (!this.feedbackIsCurrent(null)) return;
        this.requestSubmission(
          { rating: null, reasonIds: [], comment: '', ...this.submitStage('rating') },
          previousRating,
          true,
          previousReasonIds,
          previousReasonDraftDirty,
          previousCommentDraft,
        );
        return;
      }
      if (this.expands(next)) {
        // Panel was closed (Escape, or a prior submit) without clearing `rating` -- re-open it
        // showing whatever draft survived. Nothing about `rating` changed, so no change event.
        this.panelOpen = true;
        return;
      }
      if (this.withdrawable) {
        this.requestWithdraw();
        return;
      }
      this.setRatingFromInteraction(null);
      this.reasonDraftDirty = true;
      this.selectedReasonIds = [];
      this.commentDraft = '';
      this.emit('lr-feedback-change', { rating: null });
      if (!this.feedbackIsCurrent(null)) return;
      this.requestSubmission(
        { rating: null, reasonIds: [], comment: '', ...this.submitStage('rating') },
        previousRating,
        false,
        previousReasonIds,
        previousReasonDraftDirty,
        previousCommentDraft,
      );
      return;
    }
    if (!this.keepComment) {
      this.reasonDraftDirty = true;
      this.selectedReasonIds = [];
      this.commentDraft = '';
    }
    this.setRatingFromInteraction(next);
    this.panelOpen = this.expands(next);
    if (this.keepComment && this.panelOpen) this.reconcileReasons();
    this.emit('lr-feedback-change', { rating: next });
    if ((!this.panelOpen || this.immediateRating) && this.feedbackIsCurrent(next)) {
      this.requestSubmission(
        { rating: next, reasonIds: [], comment: '', ...this.submitStage('rating') },
        previousRating,
        previousPanelOpen,
        previousReasonIds,
        previousReasonDraftDirty,
        previousCommentDraft,
      );
    }
  }

  /** The `stage` field of a submit detail; absent unless `immediateRating` splits the submission. */
  private submitStage(stage: MessageFeedbackSubmitStage): { stage?: MessageFeedbackSubmitStage } {
    return this.immediateRating ? { stage } : {};
  }

  private focusActiveThumb(): void {
    (this.rating === 'down' ? this.downButtonEl : this.upButtonEl)?.focus();
  }

  /** @internal Whether the detail panel is open, for a toolbar that must stay visible meanwhile. */
  get detailOpen(): boolean {
    return this.panelOpen;
  }

  private closePanel(): void {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.focusActiveThumb();
  }

  private onClose = (): void => {
    if (!this.disabled && !this.pending) this.closePanel();
  };

  private onPanelKeyDown = (e: KeyboardEvent): void => {
    if (this.disabled || this.pending || !this.panelOpen || e.key !== 'Escape' || shouldIgnoreNavigationKey(e)) return;
    e.stopPropagation();
    this.closePanel();
  };

  private stopReasonChipEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private toggleReason(id: string, event: Event, detail: unknown): void {
    const vetoed = event.defaultPrevented;
    event.stopPropagation();
    event.preventDefault();
    if (this.disabled || this.pending || vetoed || detail !== this.detailSource() || !this.panelOpen ||
      !this.detailReasons.some(reason => reason.id === id)) {
      return;
    }
    this.reconcileReasons();
    this.reasonDraftDirty = true;
    this.selectedReasonIds = this.selectedReasonIds.includes(id)
      ? this.selectedReasonIds.filter((r) => r !== id)
      : this.currentDetailProjection.reasonSelection === 'single' ? [id] : [...this.selectedReasonIds, id];
  }

  private reconcileReasons(): void {
    const validIds = new Set(this.detailReasons.map(reason => reason.id));
    const selected = this.selectedReasonIds.filter(id => validIds.has(id));
    this.selectedReasonIds = this.currentDetailProjection.reasonSelection === 'single' ? selected.slice(-1) : selected;
  }

  private get effectiveCommentMaxLength(): number | undefined {
    return normalizeLengthLimit(this.maxCommentLength) ?? this.currentDetailProjection.commentMaxLength;
  }

  private get commentExceedsLimit(): boolean {
    const limit = this.effectiveCommentMaxLength;
    return this.detailCommentable && limit !== undefined && this.commentDraft.length > limit;
  }

  // Shown only while commentExceedsLimit holds (willUpdate clears the error otherwise), so the
  // effective max length is defined.
  private get commentErrorText(): string {
    const max = this.effectiveCommentMaxLength!;
    return this.localize('feedbackCommentTooLong', undefined, {
      max: this.formatLocaleNumber(max),
      pluralCount: max,
    });
  }

  private commentCountText(): string {
    const format = getPlainNumberFormat(this.effectiveLocale);
    const max = this.effectiveCommentMaxLength;
    if (max !== undefined) {
      const remaining = Math.max(0, max - this.commentDraft.length);
      return this.localize('textareaCharactersRemaining', undefined, {
        count: format.format(remaining),
        pluralCount: remaining,
      });
    }
    const length = this.commentDraft.length;
    return this.localize('textareaCharacterCount', undefined, {
      count: format.format(length),
      pluralCount: length,
    });
  }

  private scheduleCountAnnouncement(): void {
    this.countAnnounceTimer.cancel();
    if (!this.withCount || !this.isConnected || !this.panelOpen || !this.detailCommentable) return;
    this.countAnnounceTimer.schedule(600, () => {
      if (!this.withCount || !this.panelOpen || !this.detailCommentable) return;
      if (!isAccessibilityVisible(this)) return;
      this.sink.announcePolite(this.commentCountText());
    });
  }

  private onCommentInput = (e: Event): void => {
    if (this.disabled || this.pending || !this.panelOpen || !this.detailCommentable) return;
    this.commentDraft = (e.target as HTMLTextAreaElement).value;
    if (!this.commentExceedsLimit) this.commentLengthError = false;
    this.scheduleCountAnnouncement();
  };

  private onCommentFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onCommentBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private setPending(pending: boolean): void {
    this.settingPending = true;
    this.pending = pending;
    this.settingPending = false;
  }

  /** Retires a transaction synchronously so a later same-turn settlement cannot affect it. */
  private invalidatePendingSubmission(): void {
    const transaction = this.pendingSubmission;
    if (!transaction) return;
    this.pendingSubmission = undefined;
    if (this.dispatchingSubmission === transaction) {
      this.dispatchingSubmission = undefined;
    }
    this.legacyNoArgumentSettlementInvalidated = true;
    this.focusGeneration += 1;
    this.setPending(false);
  }

  private isCurrentPendingSubmission(
    transaction: PendingMessageFeedbackSubmission,
  ): boolean {
    if (
      this.pendingSubmission === transaction &&
      this.pending &&
      this.isConnected &&
      transaction.lifecycleGeneration === this.lifecycleGeneration &&
      transaction.rating === this.rating &&
      transaction.detail === this.detail &&
      transaction.detailByRating === this.detailByRating &&
      transaction.detailFor === this.detailFor
    ) {
      return true;
    }
    if (this.pendingSubmission === transaction) this.invalidatePendingSubmission();
    return false;
  }

  private canSettleWithoutSubmissionId(
    transaction: PendingMessageFeedbackSubmission,
  ): boolean {
    return (
      !this.legacyNoArgumentSettlementInvalidated &&
      this.submissionCount === 1 &&
      transaction.sequence === 1
    );
  }

  private scheduleSettlementFocus(
    transaction: PendingMessageFeedbackSubmission,
    destination: 'thumb' | 'submit',
  ): void {
    const focusGeneration = ++this.focusGeneration;
    const lifecycleGeneration = transaction.lifecycleGeneration;
    if (!this.ownsSettlementFocus()) return;
    void this.updateComplete.then(() => {
      if (
        focusGeneration !== this.focusGeneration ||
        lifecycleGeneration !== this.lifecycleGeneration ||
        !this.isConnected ||
        this.pending ||
        this.pendingSubmission ||
        !this.ownsSettlementFocus()
      )
        return;
      if (destination === 'submit' && this.panelOpen) this.submitButtonEl?.focus();
      else this.focusActiveThumb();
    });
  }

  private ownsSettlementFocus(): boolean {
    const doc = this.ownerDocument;
    const active = activeFocusFromHost(this);
    return active === null || active === doc.body || active === doc.documentElement || composedContains(this, active);
  }

  private settlePendingSubmission(
    settlement: PendingSubmissionSettlement,
    submissionId?: string,
  ): boolean {
    const transaction = this.pendingSubmission;
    if (!transaction || !this.isCurrentPendingSubmission(transaction)) return false;
    if (submissionId === undefined) {
      if (!this.canSettleWithoutSubmissionId(transaction)) return false;
    } else if (submissionId !== transaction.submissionId) {
      return false;
    }
    if (transaction.settlement) return false;
    // Synchronous listeners choose the first matching outcome but leave the transaction installed
    // until dispatch unwinds. That makes veto/listener ordering deterministic and prevents a later
    // synchronous callback from observing a half-completed panel.
    if (this.dispatchingSubmission === transaction) {
      transaction.settlement = settlement;
      return true;
    }
    this.commitSettlement(transaction, settlement);
    return true;
  }

  private commitSettlement(
    transaction: PendingMessageFeedbackSubmission,
    settlement: PendingSubmissionSettlement,
  ): void {
    if (!this.isCurrentPendingSubmission(transaction)) return;
    // Never the dispatching transaction: settlements arriving during dispatch are only recorded,
    // and both request paths release it before committing.
    this.pendingSubmission = undefined;
    this.setPending(false);
    if (settlement === 'finalize') {
      if (transaction.kind === 'withdraw') {
        this.setRatingFromInteraction(null);
        this.panelOpen = false;
        this.reasonDraftDirty = true;
        this.selectedReasonIds = [];
        this.commentDraft = '';
        this.emit('lr-feedback-change', { rating: null });
        this.scheduleSettlementFocus(transaction, 'thumb');
        return;
      }
      if (!transaction.keepsPanel) this.panelOpen = false;
      this.sink.announcePolite(this.localize('feedbackSubmitted'));
      this.scheduleSettlementFocus(transaction, 'thumb');
      return;
    }
    this.setRatingFromInteraction(transaction.previousRating);
    this.selectedReasonIds = [...transaction.previousReasonIds];
    this.reasonDraftDirty = transaction.previousReasonDraftDirty;
    this.commentDraft = transaction.previousCommentDraft;
    this.panelOpen = transaction.panelWasOpen;
    this.scheduleSettlementFocus(
      transaction,
      transaction.panelWasOpen && !transaction.keepsPanel ? 'submit' : 'thumb',
    );
  }

  /** Completes a live held submit. Pass its event `submissionId`; a no-argument call is retained
   *  only for this instance's never-invalidated first transaction. Returns whether this call won. */
  finalizePendingSubmit(submissionId?: string): boolean {
    return this.settlePendingSubmission('finalize', submissionId);
  }

  /** Reverts a live held submit to the rating and draft preceding it. Pass its event `submissionId`; the
   *  restricted legacy no-argument form follows `finalizePendingSubmit()`. Returns whether it won. */
  revertPendingSubmit(submissionId?: string): boolean {
    return this.settlePendingSubmission('revert', submissionId);
  }

  private submissionRequestDispatching = false;
  private requestSubmission(
    detail: Omit<MessageFeedbackSubmitDetail, 'submissionId'>,
    previousRating: MessageFeedbackValue,
    panelWasOpen: boolean,
    previousReasonIds: readonly string[],
    previousReasonDraftDirty: boolean,
    previousCommentDraft: string,
  ): void {
    if (this.submissionRequestDispatching) return;
    this.submissionRequestDispatching = true;
    try {
      this.focusGeneration += 1;
      const sequence = ++this.submissionSequence;
      this.submissionCount += 1;
      const transaction: PendingMessageFeedbackSubmission = {
        kind: 'submit',
        submissionId: nextId('message-feedback-submission'),
        sequence,
        lifecycleGeneration: this.lifecycleGeneration,
        rating: this.rating,
        detail: this.detail,
        detailByRating: this.detailByRating,
        detailFor: this.detailFor,
        keepsPanel: detail.stage === 'rating' && this.panelOpen,
        previousRating,
        previousReasonIds: [...previousReasonIds],
        previousReasonDraftDirty,
        previousCommentDraft,
        panelWasOpen,
      };
      // Install before dispatch: a listener can synchronously select the first matching outcome.
      this.pendingSubmission = transaction;
      this.setPending(true);
      this.dispatchingSubmission = transaction;
      const event = this.emitFeedbackSubmitRequest({ ...detail, submissionId: transaction.submissionId });
      if (this.dispatchingSubmission === transaction) {
        this.dispatchingSubmission = undefined;
      }
      if (!this.isCurrentPendingSubmission(transaction)) return;
      if (transaction.settlement) {
        this.commitSettlement(transaction, transaction.settlement);
        return;
      }
      if (!event.defaultPrevented) this.commitSettlement(transaction, 'finalize');
    } finally {
      this.submissionRequestDispatching = false;
    }
  }

  private requestWithdraw(): void {
    if (this.submissionRequestDispatching || this.disabled || this.pending || !this.withdrawable || !this.rating) {
      return;
    }
    const activeRating = this.rating;
    const panelWasOpen = this.panelOpen;
    const previousReasonIds = [...this.selectedReasonIds];
    const previousReasonDraftDirty = this.reasonDraftDirty;
    const previousCommentDraft = this.commentDraft;
    this.submissionRequestDispatching = true;
    try {
      this.focusGeneration += 1;
      const sequence = ++this.submissionSequence;
      this.submissionCount += 1;
      const transaction: PendingMessageFeedbackSubmission = {
        kind: 'withdraw',
        submissionId: nextId('message-feedback-submission'),
        sequence,
        lifecycleGeneration: this.lifecycleGeneration,
        rating: activeRating,
        detail: this.detail,
        detailByRating: this.detailByRating,
        detailFor: this.detailFor,
        keepsPanel: false,
        previousRating: activeRating,
        previousReasonIds,
        previousReasonDraftDirty,
        previousCommentDraft,
        panelWasOpen,
      };
      this.pendingSubmission = transaction;
      this.setPending(true);
      this.dispatchingSubmission = transaction;
      const event = this.emitFeedbackWithdrawRequest({
        rating: activeRating,
        submissionId: transaction.submissionId,
      });
      if (this.dispatchingSubmission === transaction) {
        this.dispatchingSubmission = undefined;
      }
      if (!this.isCurrentPendingSubmission(transaction)) return;
      if (transaction.settlement) {
        this.commitSettlement(transaction, transaction.settlement);
        return;
      }
      if (!event.defaultPrevented) this.commitSettlement(transaction, 'finalize');
    } finally {
      this.submissionRequestDispatching = false;
    }
  }

  private onWithdraw = (): void => {
    this.requestWithdraw();
  };

  private onSubmit = (): void => {
    if (this.disabled || this.pending || !this.rating || !this.panelOpen) return;
    if (this.commentExceedsLimit) {
      this.commentLengthError = true;
      this.sink.announcePolite(this.commentErrorText);
      return;
    }
    this.reconcileReasons();
    const reasonIds = [...this.selectedReasonIds];
    this.requestSubmission(
      {
        rating: this.rating,
        reasonIds,
        comment: this.detailCommentable ? this.commentDraft.trim() : '',
        ...this.submitStage('details'),
      },
      this.rating,
      true,
      reasonIds,
      this.reasonDraftDirty,
      this.commentDraft,
    );
  };

  private renderThumb(direction: MessageFeedbackRating, hasError: boolean): TemplateResult {
    const pressed = this.rating === direction;
    const canExpand = this.expands(direction);
    return html`
      <button
        part=${direction === 'up' ? 'up-button' : 'down-button'}
        type="button"
        aria-pressed=${pressed ? 'true' : 'false'}
        aria-label=${this.localize(direction === 'up' ? 'feedbackPositive' : 'feedbackNegative')}
        aria-expanded=${canExpand ? (pressed && this.panelOpen ? 'true' : 'false') : nothing}
        aria-controls=${canExpand ? this.panelId : nothing}
        aria-describedby=${hasError ? this.errorId : nothing}
        ?disabled=${this.disabled || this.pending}
        @click=${() => this.activateThumb(direction)}
      >
        ${thumbIcon(direction, pressed)}
      </button>
    `;
  }

  override render(): TemplateResult {
    const selectedReasons = new Set(this.selectedReasonIds);
    const renderedDetail = this.detailSource();
    const hasPanel = hasFeedbackDetailContent(this.projectionOf(this.detail)) || this.expands('up') || this.expands('down');
    const singleReason = this.currentDetailProjection.reasonSelection === 'single';
    const hasCommentHintSlot = this.slots.has('comment-hint');
    const hasCommentHint = hasCommentHintSlot || Boolean(normalizeLabel(this.commentHint));
    const hasErrorSlot = this.slots.has('error');
    const hasError = hasErrorSlot || Boolean(normalizeLabel(this.errorText));
    const commentDescribedBy = [
      hasCommentHint ? this.commentHintId : '',
      this.commentLengthError ? this.commentErrorId : '',
      hasError ? this.errorId : '',
    ]
      .filter(Boolean)
      .join(' ');
    return html`
      <div part="base">
        <div part="thumbs">${this.renderThumb('up', hasError)}${this.renderThumb('down', hasError)}</div>
        ${hasPanel
          ? html`
              <div
                part="panel"
                id=${this.panelId}
                ?hidden=${this.panelHidden}
                ?data-open=${this.panelOpen}
                ?inert=${!this.panelOpen}
                aria-hidden=${this.panelOpen ? 'false' : 'true'}
                aria-busy=${this.pending ? 'true' : 'false'}
                @keydown=${this.onPanelKeyDown}
              >
                <div class="panel-inner">
                  ${renderMissingNotice(this)}
                  ${this.detailReasons.length > 0
                    ? html`
                        ${singleReason ? html`<span id=${this.reasonDescriptionId} class="reason-description">${this.localize('feedbackSingleReasonDescription')}</span>` : nothing}
                        <div part="reasons" role="group" aria-label=${this.localize('feedbackReasonsLabel')}
                          aria-describedby=${singleReason ? this.reasonDescriptionId : nothing}>
                          ${this.detailReasons.map(
                            (reason) => html`
                              <lr-chip
                                .strings=${this.strings}
                                toggleable
                                .selected=${live(selectedReasons.has(reason.id))}
                                .disabled=${this.disabled || this.pending}
                                @lr-change-request=${(event: Event) => {
                                  this.toggleReason(reason.id, event, renderedDetail);
                                }}
                                @lr-change=${this.stopReasonChipEvent}
                                >${reason.label}</lr-chip
                              >
                            `
                          )}
                        </div>
                      `
                    : nothing}
                  ${this.detailCommentable
                    ? html`
                        <textarea
                          part="comment"
                          aria-label=${this.localize('feedbackCommentLabel')}
                          placeholder=${this.localize('feedbackCommentPlaceholder')}
                          spellcheck=${this.spellcheck}
                          autocapitalize=${this.autocapitalize || nothing}
                          autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
                          wrap=${this.wrap}
                          maxlength=${this.effectiveCommentMaxLength ?? nothing}
                          aria-invalid=${this.commentLengthError ? 'true' : 'false'}
                          aria-describedby=${commentDescribedBy || nothing}
                          dir=${this.commentDraft ? 'auto' : nothing}
                          .value=${live(this.commentDraft)}
                          ?disabled=${this.disabled || this.pending}
                          @input=${this.onCommentInput}
                          @focus=${this.onCommentFocus}
                          @blur=${this.onCommentBlur}
                        ></textarea>
                        <div class="comment-footer" ?hidden=${!hasCommentHint && !this.withCount}>
                          <div part="comment-hint" id=${this.commentHintId} ?hidden=${!hasCommentHint}
                            >${hasCommentHintSlot ? nothing : this.commentHint}<slot name="comment-hint"></slot
                          ></div>
                          ${this.withCount
                            ? html`<div part="comment-count" aria-hidden="true">${this.commentCountText()}</div>`
                            : nothing}
                        </div>
                        ${this.commentLengthError ? html`<div part="comment-error" id=${this.commentErrorId}>${this.commentErrorText}</div>` : nothing}
                      `
                    : nothing}
                  <div class="panel-actions">
                    ${this.withdrawable && this.rating
                      ? html`<button
                          part="withdraw-button"
                          type="button"
                          ?disabled=${this.disabled || this.pending}
                          @click=${this.onWithdraw}
                        >
                          ${this.localize('remove')}
                        </button>`
                      : nothing}
                    ${this.withClose
                      ? html`<button
                          part="close-button"
                          type="button"
                          ?disabled=${this.disabled || this.pending}
                          @click=${this.onClose}
                        >
                          ${this.localize('close')}
                        </button>`
                      : nothing}
                    <button
                      part="submit-button"
                      type="button"
                      aria-describedby=${hasError ? this.errorId : nothing}
                      ?disabled=${this.disabled || this.pending}
                      @click=${this.onSubmit}
                    >
                      ${this.localize('feedbackSubmit')}
                    </button>
                  </div>
                </div>
              </div>
            `
          : nothing}
        <div part="error" id=${this.errorId} ?hidden=${!hasError}
          >${hasErrorSlot ? nothing : this.errorText}<slot name="error"></slot
        ></div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-message-feedback': LyraMessageFeedback;
  }
}
