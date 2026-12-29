import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { activeFocusFromHost, captureFocusContinuity } from '../../../internal/active-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { boundedAccessibleContext, normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { bdi } from '../../../internal/bidi.js';
import {
  collectionSupport,
  publicCollectionTruncation,
} from '../../../internal/collection-snapshot.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { blankNumberConverter, trueDefaultBooleanConverter, optionalStringConverter } from '../../../internal/converters.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  isComposedFocusAvailable,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { checkIcon, closeIcon } from '../../../internal/icons.js';
import { isHandledOrComposingKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraAliasMapping, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styleMap } from '../../../internal/style-map.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  DEFAULT_MAX_DEPTH,
  MAX_REACTIONS_PER_COMMENT,
  MAX_THREAD_DEPTH,
  buildCommentTree,
  formatCommentTimestamp,
  normalizeComments,
  type CommentThreadEntry,
  type LyraComment,
  type LyraCommentDeleteDetail,
  type LyraCommentEditDetail,
  type LyraCommentReactDetail,
  type LyraCommentReaction,
  type LyraCommentSubmitDetail,
  type LyraCommentThreadEventMap,
  type LyraThreadResolveDetail,
  type NormalizedComment,
  type NormalizedCommentReaction,
} from './comment-thread-model.js';
import { styles } from './comment-thread.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_commentThreadCancelReply, LYRA_DEFAULT_commentThreadCommentAdded, LYRA_DEFAULT_commentThreadCommentDeleted, LYRA_DEFAULT_commentThreadCommentEdited, LYRA_DEFAULT_commentThreadComposerPlaceholder, LYRA_DEFAULT_commentThreadDelete, LYRA_DEFAULT_commentThreadEditLabel, LYRA_DEFAULT_commentThreadEdited, LYRA_DEFAULT_commentThreadEmpty, LYRA_DEFAULT_commentThreadInputLimit, LYRA_DEFAULT_commentThreadLabel, LYRA_DEFAULT_commentThreadPost, LYRA_DEFAULT_commentThreadReactionLabel, LYRA_DEFAULT_commentThreadReactionsLabel, LYRA_DEFAULT_commentThreadReopen, LYRA_DEFAULT_commentThreadReopenedAnnounce, LYRA_DEFAULT_commentThreadReply, LYRA_DEFAULT_commentThreadReplyTo, LYRA_DEFAULT_commentThreadResolve, LYRA_DEFAULT_commentThreadResolved, LYRA_DEFAULT_commentThreadResolvedAnnounce, LYRA_DEFAULT_commentThreadResolvedCount, LYRA_DEFAULT_commentThreadSave, LYRA_DEFAULT_conversationActionWithTitle, LYRA_DEFAULT_feedbackCommentLabel } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_collapse, LYRA_DEFAULT_edit, LYRA_DEFAULT_expand, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraComment,
  LyraCommentDeleteDetail,
  LyraCommentEditDetail,
  LyraCommentReactDetail,
  LyraCommentReaction,
  LyraCommentSubmitDetail,
  LyraCommentThreadEventMap,
  LyraThreadResolveDetail,
};

function isModEnter(event: KeyboardEvent): boolean {
  return (
    event.key === 'Enter' &&
    !isHandledOrComposingKey(event) &&
    event.metaKey !== event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey
  );
}

interface PendingCommentFocusRepair {
  readonly snapshot: ComposedFocusRepairSnapshot;
  readonly commentId: string | null;
  readonly nextCommentId: string | null;
  readonly prevCommentId: string | null;
  readonly resolvedChanged: boolean;
}

const invert: LyraAliasMapping = (value) => !value;

/**
 * `<lr-comment-thread>` — a peer-free collaboration and review comment thread for pull requests,
 * documents, tickets, and dashboards.
 *
 * Accepts a flat array of `comments` linked by `parentId`, constructs a deterministic cycle-safe
 * thread hierarchy, and clamps visual indentation to `maxDepth` so deeply nested discussions stay
 * readable on narrow viewports. Renders plain text with preserved line breaks, validates avatar
 * URLs with automatic initials fallback, formats timestamps through the shared `Intl` cache, and
 * emits controlled events for submissions, inline edits, deletions, reactions, and thread
 * resolution.
 *
 * @customElement lr-comment-thread
 * @summary Threaded collaboration comments with replies, inline editing, reactions, and resolution.
 * @slot anchor - Optional quoted excerpt or file/line badge displayed at the top of the thread.
 * @slot empty - Custom empty state displayed when `comments` has no valid entries.
 * @slot header-actions - Additional controls placed at the end of the thread header.
 * @event lr-comment-submit-request - Cancelable. Fired before a new comment or reply is submitted. `detail: { body, parentId }`. `preventDefault()` keeps the text in the composer, and `lr-comment-submit` does not fire.
 * @event lr-comment-submit - Fired when the user submitted a new comment or reply. Not cancelable. `detail: { body, parentId }`.
 * @event lr-comment-edit-request - Cancelable. Fired before an inline edit is saved. `detail: { commentId, body }`. `preventDefault()` keeps the editor open with its text, and `lr-comment-edit` does not fire.
 * @event lr-comment-edit - Fired when the user saved an inline edit. Not cancelable. `detail: { commentId, body }`.
 * @event lr-comment-delete-request - Cancelable. Fired when the user activates Delete on a deletable comment, for example to ask for confirmation. `detail: { commentId }`. After `preventDefault()`, `lr-comment-delete` does not fire.
 * @event lr-comment-delete - Fired after a delete request that no listener canceled. Not cancelable. `detail: { commentId }`.
 * @event lr-comment-react - Fired when the user toggles a reaction pill. `detail: { commentId, emoji, reacted }`.
 * @event lr-thread-resolve-request - Cancelable. Fired before the user resolves or reopens the thread. `detail: { resolved }`. `preventDefault()` keeps `resolved` as it is, so the host can set it later.
 * @event lr-thread-resolve - Fired after the user resolved or reopened the thread. `detail: { resolved }`. Not cancelable, and not fired when the host sets `resolved`.
 * @csspart base - The outer thread container and region.
 * @csspart header - The top header bar holding the `anchor` slot, `header-actions` slot, and Resolve button.
 * @csspart resolved-banner - The resolved-thread summary banner with collapse/expand toggle and Reopen control.
 * @csspart list - The `role="list"` container of thread comments.
 * @csspart comment - An individual comment item (`role="listitem"`).
 * @csspart avatar - The author avatar image or initials badge.
 * @csspart author - The author display name.
 * @csspart timestamp - The formatted `<time>` element for a comment's timestamp.
 * @csspart body - The plain-text comment body (`white-space: pre-wrap`).
 * @csspart reactions - The group of reaction pills below a comment body.
 * @csspart reaction - An individual toggleable reaction pill button (`aria-pressed="true"|"false"`).
 * @csspart actions - The row of comment action controls (Reply, Edit, Delete).
 * @csspart edit-form - The inline editing container with textarea, Save, and Cancel buttons.
 * @csspart composer - The reply/new-comment composer region.
 * @csspart composer-input - The composer `<textarea>`.
 * @csspart submit-button - The composer submit button.
 * @cssprop [--lr-comment-thread-bg=var(--lr-color-surface)] - Outer thread container background.
 * @cssprop [--lr-comment-thread-border-color=var(--lr-color-border-subtle)] - Outer thread border color.
 * @cssprop [--lr-comment-thread-radius=var(--lr-radius-container)] - Outer thread corner radius.
 * @cssprop [--lr-comment-thread-padding=var(--lr-space-m)] - Outer thread padding.
 * @cssprop [--lr-comment-thread-gap=var(--lr-space-m)] - Vertical gap between major thread sections.
 * @cssprop [--lr-comment-thread-item-gap=var(--lr-space-m)] - Vertical gap between comments.
 * @cssprop [--lr-comment-thread-indent=var(--lr-space-l)] - Inline-start indentation per nesting level.
 * @cssprop [--lr-comment-thread-rail-color=var(--lr-color-border-subtle)] - Inline-start nesting rail color.
 * @cssprop [--lr-comment-thread-avatar-size=var(--lr-size-1-75rem)] - Avatar width and height.
 * @cssprop [--lr-comment-thread-avatar-bg=var(--lr-color-surface-raised)] - Avatar fallback background.
 * @cssprop [--lr-comment-thread-avatar-color=var(--lr-color-text)] - Avatar initials text color.
 * @cssprop [--lr-comment-thread-resolved-bg=var(--lr-color-surface-raised)] - Resolved banner background.
 * @cssprop [--lr-comment-thread-resolved-border-color=var(--lr-color-border-subtle)] - Resolved banner border color.
 * @cssprop [--lr-comment-thread-resolved-color=var(--lr-color-text)] - Resolved banner text color.
 * @cssprop [--lr-comment-thread-reaction-bg=var(--lr-color-surface-raised)] - Resting reaction pill background.
 * @cssprop [--lr-comment-thread-reaction-color=var(--lr-color-text)] - Resting reaction pill foreground.
 * @cssprop [--lr-comment-thread-reaction-border-color=var(--lr-color-border)] - Resting reaction pill border.
 * @cssprop [--lr-comment-thread-reaction-hover-bg] - Hovered reaction pill background.
 * @cssprop [--lr-comment-thread-reaction-active-bg] - Pressed reaction pill background.
 * @cssprop [--lr-comment-thread-reaction-reacted-bg=var(--lr-color-brand-quiet)] - Reacted (`aria-pressed="true"`) pill background.
 * @cssprop [--lr-comment-thread-reaction-reacted-color=var(--lr-color-brand)] - Reacted pill foreground.
 * @cssprop [--lr-comment-thread-reaction-reacted-border-color=var(--lr-color-brand)] - Reacted pill border.
 * @cssprop [--lr-comment-thread-input-bg=var(--lr-color-surface)] - Composer and edit textarea background.
 * @cssprop [--lr-comment-thread-input-color=var(--lr-color-text)] - Composer and edit textarea text color.
 * @cssprop [--lr-comment-thread-input-border-color=var(--lr-color-border)] - Composer and edit textarea border color.
 * @cssprop [--lr-comment-thread-input-hover-border-color=var(--lr-color-brand)] - Hovered textarea border color.
 * @cssprop [--lr-comment-thread-submit-bg=var(--lr-color-brand)] - Submit button fill.
 * @cssprop [--lr-comment-thread-submit-color=var(--lr-color-on-brand)] - Submit button foreground.
 * @cssprop [--lr-comment-thread-submit-border-color=var(--lr-color-border)] - Submit button border color.
 * @cssprop [--lr-comment-thread-submit-hover-bg] - Submit button hover fill.
 * @cssprop [--lr-comment-thread-submit-active-bg] - Submit button active fill.
 * @cssprop --lr-icon-button-bg - Resting background of the cancel-reply icon button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the cancel-reply icon button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the cancel-reply icon button.
 * @cssprop --lr-icon-button-border - Resting border of the cancel-reply icon button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the cancel-reply icon button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the cancel-reply icon button.
 * @cssprop --lr-icon-button-color - Resting color of the cancel-reply icon button.
 * @cssprop --lr-icon-button-hover-color - Hover color of the cancel-reply icon button.
 * @cssprop --lr-icon-button-active-color - Pressed color of the cancel-reply icon button.
 * @cssprop --lr-icon-button-radius - Corner radius of the cancel-reply icon button.
 * @status experimental
 * @since 38.3.0
 */
export class LyraCommentThread extends LyraElement<LyraCommentThreadEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
    collapse: LYRA_DEFAULT_collapse,
    commentThreadCancelReply: LYRA_DEFAULT_commentThreadCancelReply,
    commentThreadCommentAdded: LYRA_DEFAULT_commentThreadCommentAdded,
    commentThreadCommentDeleted: LYRA_DEFAULT_commentThreadCommentDeleted,
    commentThreadCommentEdited: LYRA_DEFAULT_commentThreadCommentEdited,
    commentThreadComposerPlaceholder: LYRA_DEFAULT_commentThreadComposerPlaceholder,
    commentThreadDelete: LYRA_DEFAULT_commentThreadDelete,
    commentThreadEditLabel: LYRA_DEFAULT_commentThreadEditLabel,
    commentThreadEdited: LYRA_DEFAULT_commentThreadEdited,
    commentThreadEmpty: LYRA_DEFAULT_commentThreadEmpty,
    commentThreadInputLimit: LYRA_DEFAULT_commentThreadInputLimit,
    commentThreadLabel: LYRA_DEFAULT_commentThreadLabel,
    commentThreadPost: LYRA_DEFAULT_commentThreadPost,
    commentThreadReactionLabel: LYRA_DEFAULT_commentThreadReactionLabel,
    commentThreadReactionsLabel: LYRA_DEFAULT_commentThreadReactionsLabel,
    commentThreadReopen: LYRA_DEFAULT_commentThreadReopen,
    commentThreadReopenedAnnounce: LYRA_DEFAULT_commentThreadReopenedAnnounce,
    commentThreadReply: LYRA_DEFAULT_commentThreadReply,
    commentThreadReplyTo: LYRA_DEFAULT_commentThreadReplyTo,
    commentThreadResolve: LYRA_DEFAULT_commentThreadResolve,
    commentThreadResolved: LYRA_DEFAULT_commentThreadResolved,
    commentThreadResolvedAnnounce: LYRA_DEFAULT_commentThreadResolvedAnnounce,
    commentThreadResolvedCount: LYRA_DEFAULT_commentThreadResolvedCount,
    commentThreadSave: LYRA_DEFAULT_commentThreadSave,
    conversationActionWithTitle: LYRA_DEFAULT_conversationActionWithTitle,
    edit: LYRA_DEFAULT_edit,
    expand: LYRA_DEFAULT_expand,
    feedbackCommentLabel: LYRA_DEFAULT_feedbackCommentLabel,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['comments']);

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = { allowReply: ['withoutReply', invert, invert] };

  static override styles = [LyraElement.styles, styles];

  /** Flat list of comments to display as a cycle-safe reply hierarchy. */
  @property({ attribute: false }) comments: readonly LyraComment[] = [];

  private _resolved = false;
  private readonly resolvedGuard = new VetoWriteGuard();

  /** Whether the thread is resolved. Resolved threads display a collapsible summary banner with a Reopen button. */
  @property({ type: Boolean, reflect: true })
  get resolved(): boolean {
    return this._resolved;
  }
  set resolved(value: boolean) {
    markVetoGuardWrite(this.resolvedGuard);
    const normalized = Boolean(value);
    const old = this._resolved;
    if (normalized === old) return;
    this._resolved = normalized;
    this.resolvedCollapsed = true;
    if (normalized) {
      this.editingCommentId = null;
      this.editDraft = '';
      this.replyToCommentId = null;
    }
    this.requestUpdate('resolved', old);
  }

  /** Removes the inline reply buttons and the comment composer. */
  @property({ type: Boolean, reflect: true, attribute: 'without-reply' })
  withoutReply = false;

  /** Whether readers can reply. @deprecated Use `without-reply`, which has the opposite meaning. */
  @property({
    type: Boolean,
    attribute: 'allow-reply',
    converter: trueDefaultBooleanConverter,
  })
  allowReply = true;

  /** Shows a Resolve action in the thread header while unresolved. */
  @property({ type: Boolean, reflect: true, attribute: 'allow-resolve' })
  allowResolve = false;

  /** Maximum visual nesting depth before deeper replies flatten at the deepest rail. */
  @property({ attribute: 'max-depth', converter: blankNumberConverter(3) })
  maxDepth = 3;

  /** Custom placeholder for the composer textarea. */
  @property({ converter: optionalStringConverter }) placeholder?: string;

  /** Disables all interactive controls in the thread. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Read-only viewing mode: hides mutating controls while allowing resolved threads to expand and collapse. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Accessible region label. A host `aria-label` attribute takes precedence. */
  @property({ converter: optionalStringConverter }) label?: string;

  @state() private resolvedCollapsed = true;
  @state() private composerDraft = '';
  @state() private replyToCommentId: string | null = null;
  @state() private editingCommentId: string | null = null;
  @state() private editDraft = '';
  @state() private failedAvatars: ReadonlySet<string> = new Set();

  @query('[part="base"]') private baseEl?: HTMLElement;
  @query('[part="composer-input"]') private composerInputEl?: HTMLTextAreaElement;

  private readonly slots = new SlotPresenceController(this);
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"]') ?? null,
  );
  private readonly bodyId = nextId('comment-thread-body');
  private lifecycleGeneration = 0;
  private pendingFocusRepair?: PendingCommentFocusRepair;

  private cachedRawComments: unknown = undefined;
  private cachedOwnerDoc: Document | null = null;
  private cachedNormalized: readonly NormalizedComment[] = Object.freeze([]);
  private cachedMaxDepth = -1;
  private cachedEntries: readonly CommentThreadEntry[] = Object.freeze([]);
  private cachedById: ReadonlyMap<string, NormalizedComment> = new Map();

  private get effectiveMaxDepth(): number {
    return finiteInteger(this.maxDepth, DEFAULT_MAX_DEPTH, 0, MAX_THREAD_DEPTH);
  }

  private get threadData(): {
    readonly entries: readonly CommentThreadEntry[];
    readonly byId: ReadonlyMap<string, NormalizedComment>;
  } {
    const ownerDoc = this.ownerDocument;
    const maxDepth = this.effectiveMaxDepth;
    if (this.cachedRawComments !== this.comments || this.cachedOwnerDoc !== ownerDoc) {
      this.cachedRawComments = this.comments;
      this.cachedOwnerDoc = ownerDoc;
      this.cachedNormalized = normalizeComments(this.comments, this);
      const map = new Map<string, NormalizedComment>();
      for (const comment of this.cachedNormalized) map.set(comment.id, comment);
      this.cachedById = map;
      this.cachedMaxDepth = -1;
    }
    if (this.cachedMaxDepth !== maxDepth) {
      this.cachedMaxDepth = maxDepth;
      this.cachedEntries = buildCommentTree(this.cachedNormalized, maxDepth);
    }
    return { entries: this.cachedEntries, byId: this.cachedById };
  }

  private contextualLabel(action: string, author: string): string {
    const title = boundedAccessibleContext(author);
    return title
      ? this.localize('conversationActionWithTitle', undefined, { action, title })
      : action;
  }

  override connectedCallback(): void {
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    this.lifecycleGeneration += 1;
    this.pendingFocusRepair = undefined;
    this.editingCommentId = null;
    this.editDraft = '';
    this.replyToCommentId = null;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.lifecycleGeneration += 1;
    this.pendingFocusRepair = undefined;
    this.cachedOwnerDoc = null;
    super.adoptedCallback();
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (
      this.hasUpdated &&
      (changed.has('resolved') ||
        changed.has('resolvedCollapsed') ||
        changed.has('readonly') ||
        changed.has('withoutReply') ||
        changed.has('disabled') ||
        changed.has('comments') ||
        changed.has('editingCommentId') ||
        changed.has('replyToCommentId'))
    ) {
      const repair = captureComposedFocusRepair(this, () => this.baseEl ?? null);
      if (repair) {
        const comments = Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part="comment"]'));
        const commentIndex = comments.findIndex(
          (el) => el === repair.activeElement || el.contains(repair.activeElement),
        );
        this.pendingFocusRepair = {
          snapshot: repair,
          commentId: commentIndex >= 0 ? (comments[commentIndex]!.dataset['commentId'] ?? null) : null,
          nextCommentId:
            commentIndex >= 0 ? (comments[commentIndex + 1]?.dataset['commentId'] ?? null) : null,
          prevCommentId:
            commentIndex > 0 ? (comments[commentIndex - 1]?.dataset['commentId'] ?? null) : null,
          resolvedChanged: changed.has('resolved'),
        };
      }
    }
    const { byId } = this.threadData;
    const isCollapsed = this.resolved && this.resolvedCollapsed;
    if (
      this.editingCommentId !== null &&
      (this.readonly || isCollapsed || !byId.get(this.editingCommentId)?.editable)
    ) {
      this.editingCommentId = null;
      this.editDraft = '';
    }
    if (
      this.replyToCommentId !== null &&
      (this.withoutReply || this.readonly || isCollapsed || !byId.has(this.replyToCommentId))
    ) {
      this.replyToCommentId = null;
    }
    if (changed.has('comments') && this.failedAvatars.size > 0) {
      this.failedAvatars = new Set();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const pending = this.pendingFocusRepair;
    this.pendingFocusRepair = undefined;
    if (!pending || !this.isConnected) return;
    const current = activeFocusFromHost(this);
    const stillValidInside =
      current !== null && composedContains(this, current) && isComposedFocusAvailable(current);
    if (!stillValidInside) {
      applyComposedFocusRepair(pending.snapshot, () => this.focusRepairTargets(pending));
    }
  }

  private focusRepairTargets(
    pending: PendingCommentFocusRepair,
  ): readonly (HTMLElement | null | undefined)[] {
    if (this.resolved && this.resolvedCollapsed) {
      return [this.findBannerControl(), this.baseEl];
    }
    if (pending.resolvedChanged && !this.resolved) {
      return [this.findHeaderResolveButton(), this.composerInputEl, this.baseEl];
    }
    if (pending.commentId !== null) {
      const sameEl = this.findCommentElement(pending.commentId);
      if (sameEl) {
        const sameControl = sameEl.querySelector<HTMLElement>(
          'textarea:not(:disabled), button:not(:disabled)',
        );
        return [
          sameControl,
          sameEl,
          this.composerInputEl,
          this.findBannerControl(),
          this.findHeaderResolveButton(),
          this.baseEl,
        ];
      }
      const nextEl = pending.nextCommentId ? this.findCommentElement(pending.nextCommentId) : null;
      const prevEl = pending.prevCommentId ? this.findCommentElement(pending.prevCommentId) : null;
      return [
        nextEl?.querySelector<HTMLElement>('button:not(:disabled)'),
        nextEl,
        prevEl?.querySelector<HTMLElement>('button:not(:disabled)'),
        prevEl,
        this.composerInputEl,
        this.findBannerControl(),
        this.findHeaderResolveButton(),
        this.baseEl,
      ];
    }
    return [this.composerInputEl, this.findBannerControl(), this.findHeaderResolveButton(), this.baseEl];
  }

  private findCommentElement(commentId: string): HTMLElement | null {
    const list = this.renderRoot.querySelectorAll<HTMLElement>('[part="comment"]');
    for (const el of list) {
      if (el.dataset['commentId'] === commentId) return el;
    }
    return null;
  }

  private findCommentEditButton(commentId: string): HTMLElement | null {
    return this.findCommentElement(commentId)?.querySelector<HTMLElement>('[data-action="edit"]') ?? null;
  }

  private findBannerControl(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(
      '[part="resolved-banner"] [data-action="toggle-resolved"]',
    );
  }

  private findHeaderResolveButton(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('[part="header"] [data-action="resolve"]');
  }

  private scheduleFocusRepair(
    repair: ComposedFocusRepairSnapshot | null,
    targets: () => readonly (HTMLElement | null | undefined)[],
    key: string,
  ): void {
    if (!repair) return;
    const generation = this.lifecycleGeneration;
    this.scheduleAfterUpdate(() => {
      if (this.lifecycleGeneration !== generation) return;
      applyComposedFocusRepair(repair, targets);
    }, key);
  }

  private onAvatarError(commentId: string, src: string): void {
    const key = `${commentId}\u0000${src}`;
    if (this.failedAvatars.has(key)) return;
    const next = new Set(this.failedAvatars);
    next.add(key);
    this.failedAvatars = next;
  }

  private onToggleResolvedCollapsed = (): void => {
    if (this.disabled) return;
    this.resolvedCollapsed = !this.resolvedCollapsed;
  };

  /** Whether the Resolve or Reopen action is offered now. A listener can withdraw it. */
  private canResolve(nextResolved: boolean): boolean {
    return !this.disabled && !this.readonly && (!nextResolved || this.allowResolve);
  }

  private requestResolve(nextResolved: boolean): void {
    if (!this.canResolve(nextResolved)) return;
    const owner = this.ownerDocument;
    const generation = this.lifecycleGeneration;
    const repair = captureComposedFocusRepair(this, () => this.baseEl!);
    const previousResolved = this.resolved;
    let committed = false;
    requestThenCommit({
      requestDetail: { resolved: nextResolved },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-thread-resolve-request', detail, init),
      guard: this.resolvedGuard,
      commit: () => {
        if (
          !this.isConnected ||
          this.ownerDocument !== owner ||
          this.lifecycleGeneration !== generation ||
          !this.canResolve(nextResolved)
        ) {
          return;
        }
        this.resolved = nextResolved;
        committed = true;
      },
    });
    if (this.resolved !== previousResolved) {
      this.announcements.announcePolite(
        this.localize(this.resolved ? 'commentThreadResolvedAnnounce' : 'commentThreadReopenedAnnounce'),
      );
      this.scheduleFocusRepair(
        repair,
        () =>
          this.resolved
            ? [this.findBannerControl(), this.baseEl]
            : [this.findHeaderResolveButton(), this.composerInputEl, this.baseEl],
        'resolve-focus-repair',
      );
    }
    if (committed) this.emit('lr-thread-resolve', { resolved: nextResolved });
  }

  private onResolveClick = (): void => {
    this.requestResolve(true);
  };

  private onReopenClick = (): void => {
    this.requestResolve(false);
  };

  private onReactionClick(commentId: string, reaction: NormalizedCommentReaction): void {
    if (this.disabled || this.readonly) return;
    this.emit('lr-comment-react', {
      commentId,
      emoji: reaction.emoji,
      reacted: !reaction.reacted,
    });
  }

  private onReplyClick(commentId: string): void {
    if (this.disabled || this.readonly) return;
    this.replyToCommentId = commentId;
    const generation = this.lifecycleGeneration;
    const mayFocus = captureFocusContinuity(this);
    this.scheduleAfterUpdate(() => {
      if (this.lifecycleGeneration !== generation || this.disabled || this.readonly
        || this.replyToCommentId !== commentId || !mayFocus()) return;
      this.composerInputEl?.focus();
    }, 'reply-focus');
  }

  private cancelReply = (): void => {
    const repair = captureComposedFocusRepair(this, () => this.composerInputEl!);
    this.replyToCommentId = null;
    this.scheduleFocusRepair(repair, () => [this.composerInputEl, this.baseEl], 'cancel-reply-focus');
  };

  private onStartEdit(comment: NormalizedComment): void {
    if (this.disabled || this.readonly) return;
    this.editingCommentId = comment.id;
    this.editDraft = comment.body;
    const targetId = comment.id;
    const generation = this.lifecycleGeneration;
    this.scheduleAfterUpdate(() => {
      if (this.lifecycleGeneration !== generation || this.disabled || this.editingCommentId !== targetId) {
        return;
      }
      const textarea = this.renderRoot.querySelector<HTMLTextAreaElement>('[part="edit-form"] .edit-input')!;
      textarea.focus();
      const end = textarea.value.length;
      textarea.setSelectionRange(end, end);
    }, 'edit-focus');
  }

  private onEditInput = (event: Event): void => {
    const target = event.target as HTMLTextAreaElement;
    this.editDraft = target.value;
  };

  private onEditKeydown = (event: KeyboardEvent): void => {
    if (this.disabled || this.readonly || event.defaultPrevented) return;
    if (isModEnter(event)) {
      event.preventDefault();
      this.saveEdit();
      return;
    }
    if (event.key === 'Escape' && !shouldIgnoreNavigationKey(event) && !event.shiftKey) {
      event.preventDefault();
      this.cancelEdit();
    }
  };

  private cancelEdit = (): void => {
    const editedId = this.editingCommentId!;
    const repair = captureComposedFocusRepair(this, () => this.baseEl!);
    this.editingCommentId = null;
    this.editDraft = '';
    this.scheduleFocusRepair(
      repair,
      () => [
        this.findCommentEditButton(editedId),
        this.findCommentElement(editedId),
        this.composerInputEl,
        this.baseEl,
      ],
      'edit-focus-repair',
    );
  };

  /** A request listener can move the thread, lock it or collapse its body. */
  private canChangeComments(generation: number): boolean {
    return this.isConnected && this.lifecycleGeneration === generation && !this.disabled && !this.readonly &&
      !(this.resolved && this.resolvedCollapsed);
  }

  private saveEdit = (): void => {
    const generation = this.lifecycleGeneration;
    const commentId = this.editingCommentId;
    const draft = this.editDraft;
    const body = draft.trim();
    if (commentId === null || body === '') return;
    const canSave = () => this.canChangeComments(generation) && this.editingCommentId === commentId &&
      this.editDraft === draft && this.threadData.byId.get(commentId)?.editable;
    if (!canSave()) return;
    if (this.emit('lr-comment-edit-request', { commentId, body }, { cancelable: true }).defaultPrevented) return;
    if (!canSave()) return;
    const repair = captureComposedFocusRepair(this, () => this.baseEl!);
    this.editingCommentId = null;
    this.editDraft = '';
    this.emit('lr-comment-edit', { commentId, body });
    this.announcements.announcePolite(this.localize('commentThreadCommentEdited'));
    this.scheduleFocusRepair(
      repair,
      () => [
        this.findCommentEditButton(commentId),
        this.findCommentElement(commentId),
        this.composerInputEl,
        this.baseEl,
      ],
      'edit-focus-repair',
    );
  };

  private onDeleteClick(commentId: string): void {
    const generation = this.lifecycleGeneration;
    const canDelete = () => this.canChangeComments(generation) && this.threadData.byId.get(commentId)?.deletable;
    if (!canDelete()) return;
    if (this.emit('lr-comment-delete-request', { commentId }, { cancelable: true }).defaultPrevented) return;
    if (!canDelete()) return;
    const { entries } = this.threadData;
    const entryIndex = entries.findIndex(entry => entry.comment.id === commentId);
    const neighborId =
      entries[entryIndex + 1]?.comment.id ?? entries[entryIndex - 1]?.comment.id ?? null;
    const repair = captureComposedFocusRepair(this, () => this.baseEl!);
    this.emit('lr-comment-delete', { commentId });
    this.announcements.announcePolite(this.localize('commentThreadCommentDeleted'));
    if (!this.threadData.byId.has(commentId)) {
      this.scheduleFocusRepair(
        repair,
        () => {
          const neighborEl = neighborId ? this.findCommentElement(neighborId) : null;
          const neighborAction = neighborEl?.querySelector<HTMLElement>('button:not(:disabled)') ?? null;
          return [neighborAction, neighborEl, this.composerInputEl, this.baseEl];
        },
        'delete-focus-repair',
      );
    }
  }

  private onComposerInput = (event: Event): void => {
    const target = event.target as HTMLTextAreaElement;
    this.composerDraft = target.value;
  };

  private onComposerKeydown = (event: KeyboardEvent): void => {
    if (this.disabled || this.readonly || event.defaultPrevented) return;
    if (isModEnter(event)) {
      event.preventDefault();
      this.submitComposer();
      return;
    }
    if (
      event.key === 'Escape' &&
      this.replyToCommentId !== null &&
      !shouldIgnoreNavigationKey(event) &&
      !event.shiftKey
    ) {
      event.preventDefault();
      this.cancelReply();
    }
  };

  private submitComposer = (): void => {
    const generation = this.lifecycleGeneration;
    const draft = this.composerDraft;
    const body = draft.trim();
    if (body === '') return;
    const parentId = this.replyToCommentId;
    const canSubmit = () => this.canChangeComments(generation) && !this.withoutReply &&
      this.composerDraft === draft && this.replyToCommentId === parentId &&
      (parentId === null || this.threadData.byId.has(parentId));
    if (!canSubmit()) return;
    if (this.emit('lr-comment-submit-request', { body, parentId }, { cancelable: true }).defaultPrevented) return;
    if (!canSubmit()) return;
    this.composerDraft = '';
    this.replyToCommentId = null;
    this.emit('lr-comment-submit', { body, parentId });
    this.announcements.announcePolite(this.localize('commentThreadCommentAdded'));
  };

  private renderAvatar(comment: NormalizedComment): TemplateResult {
    const avatarKey = comment.avatarSrc ? `${comment.id}\u0000${comment.avatarSrc}` : '';
    const showImage = comment.avatarSrc !== null && !this.failedAvatars.has(avatarKey);
    return html`<span part="avatar" aria-hidden="true">${showImage
      ? html`<img
          src=${comment.avatarSrc!}
          alt=""
          loading="lazy"
          @error=${() => this.onAvatarError(comment.id, comment.avatarSrc!)}
        />`
      : html`<span class="avatar-initials">${comment.avatarInitials}</span>`}</span>`;
  }

  private renderReactions(comment: NormalizedComment): TemplateResult | typeof nothing {
    const notice = comment.reactionsTruncated
      ? html`<p class="limit-notice">${this.localize('treeLimit', undefined, {
          count: this.formatLocaleNumber(MAX_REACTIONS_PER_COMMENT),
        })}</p>`
      : nothing;
    // The entries within the limit can all be unusable.
    if (comment.reactions.length === 0) return notice;
    return html`<div
      part="reactions"
      role="group"
      aria-label=${this.localize('commentThreadReactionsLabel')}
    >${repeat(comment.reactions, (reaction) => reaction.emoji, (reaction) => {
      const reactionCount = this.formatLocaleNumber(reaction.count);
      const reactionAria = this.localize('commentThreadReactionLabel', undefined, {
        label: reaction.label,
        count: reactionCount,
        pluralCount: reaction.count,
      });
      return html`<button
        part="reaction"
        type="button"
        aria-pressed=${reaction.reacted ? 'true' : 'false'}
        aria-label=${reactionAria}
        ?disabled=${this.disabled || this.readonly}
        @click=${() => this.onReactionClick(comment.id, reaction)}
      ><span class="reaction-emoji" aria-hidden="true">${reaction.emoji}</span><span class="reaction-count">${reactionCount}</span></button>`;
    })}</div>${notice}`;
  }

  private renderComment(entry: CommentThreadEntry): TemplateResult {
    const { comment, depth, flattened, parentAuthor } = entry;
    const isEditing = this.editingCommentId === comment.id;
    const showReply = !this.withoutReply && !this.readonly;
    const showEdit = comment.editable && !this.readonly;
    const showDelete = comment.deletable && !this.readonly;
    const showActions = !isEditing && (showReply || showEdit || showDelete);
    const formattedTs = comment.timestamp
      ? formatCommentTimestamp(comment.timestamp, this.effectiveLocale)
      : '';

    return html`<div
      part="comment"
      role="listitem"
      tabindex="-1"
      data-comment-id=${comment.id}
      data-depth=${String(depth)}
      style=${styleMap({ '--_lr-comment-depth': String(depth) })}
    ><div class="comment-header"
        >${this.renderAvatar(comment)}<span part="author">${bdi(comment.author)}</span
        >${comment.authorBadge
          ? html`<span class="author-badge">${bdi(comment.authorBadge)}</span>`
          : nothing}${comment.timestamp
          ? html`<time part="timestamp" dir="auto" datetime=${comment.timestamp.toISOString()}>${formattedTs}</time>`
          : nothing}${comment.edited
          ? html`<span class="edited-tag">${this.localize('commentThreadEdited')}</span>`
          : nothing}</div
      >${flattened && parentAuthor
        ? html`<div class="reply-context">${this.localize('commentThreadReplyTo', undefined, { author: parentAuthor })}</div>`
        : nothing}${isEditing
        ? html`<div part="edit-form">
            <textarea
              class="edit-input"
              rows="2"
              aria-label=${this.localize('commentThreadEditLabel')}
              .value=${live(this.editDraft)}
              ?disabled=${this.disabled}
              @input=${this.onEditInput}
              @keydown=${this.onEditKeydown}
            ></textarea>
            <div class="edit-actions">
              <button
                class="secondary-btn"
                type="button"
                data-action="cancel-edit"
                ?disabled=${this.disabled}
                @click=${this.cancelEdit}
              >${this.localize('cancel')}</button>
              <button
                class="primary-btn"
                type="button"
                data-action="save-edit"
                ?disabled=${this.disabled || this.editDraft.trim() === ''}
                @click=${this.saveEdit}
              >${this.localize('commentThreadSave')}</button>
            </div>
          </div>`
        : html`<div part="body" dir="auto">${comment.body}</div>`}${this.renderReactions(comment)}${showActions
        ? html`<div part="actions"
            >${showReply
              ? html`<button
                  class="comment-action-btn"
                  type="button"
                  data-action="reply"
                  aria-label=${this.contextualLabel(this.localize('commentThreadReply'), comment.author)}
                  ?disabled=${this.disabled}
                  @click=${() => this.onReplyClick(comment.id)}
                >${this.localize('commentThreadReply')}</button>`
              : nothing}${showEdit
              ? html`<button
                  class="comment-action-btn"
                  type="button"
                  data-action="edit"
                  aria-label=${this.contextualLabel(this.localize('edit'), comment.author)}
                  ?disabled=${this.disabled}
                  @click=${() => this.onStartEdit(comment)}
                >${this.localize('edit')}</button>`
              : nothing}${showDelete
              ? html`<button
                  class="comment-action-btn"
                  type="button"
                  data-action="delete"
                  data-danger
                  aria-label=${this.contextualLabel(this.localize('commentThreadDelete'), comment.author)}
                  ?disabled=${this.disabled}
                  @click=${() => this.onDeleteClick(comment.id)}
                >${this.localize('commentThreadDelete')}</button>`
              : nothing}</div
          >`
        : nothing}</div>`;
  }

  override render(): TemplateResult {
    const { entries, byId } = this.threadData;
    const hostLabel = hostAriaLabel(this);
    const regionLabel =
      hostLabel === ''
        ? ''
        : (normalizeLabel(hostLabel) ?? normalizeLabel(this.label) ?? this.localize('commentThreadLabel'));

    const showResolveInHeader = this.allowResolve && !this.resolved && !this.readonly;
    const hasAnchor = this.slots.has('anchor');
    const hasHeaderActions = this.slots.has('header-actions');
    const showHeader = hasAnchor || hasHeaderActions || showResolveInHeader;
    const isCollapsed = this.resolved && this.resolvedCollapsed;
    const showComposer = !this.withoutReply && !this.readonly;
    const replyTarget = this.replyToCommentId ? byId.get(this.replyToCommentId) : undefined;
    const effectivePlaceholder =
      normalizeLabel(this.placeholder) ?? this.localize('commentThreadComposerPlaceholder');
    const composerLabel = replyTarget
      ? this.localize('commentThreadReplyTo', undefined, { author: boundedAccessibleContext(replyTarget.author) })
      : this.localize('feedbackCommentLabel');
    const truncated = publicCollectionTruncation(this, 'comments') !== undefined;

    const resolvedSummary =
      entries.length > 0
        ? this.localize('commentThreadResolvedCount', undefined, {
            count: this.formatLocaleNumber(entries.length),
            pluralCount: entries.length,
          })
        : this.localize('commentThreadResolved');

    return html`<div
      part="base"
      role=${regionLabel ? 'region' : nothing}
      aria-label=${regionLabel || nothing}
      tabindex="-1"
    >
      <div part="header" ?hidden=${!showHeader}>
        <div class="anchor-wrap" ?hidden=${!hasAnchor}><slot name="anchor"></slot></div>
        <div class="header-controls">
          <div class="header-actions-wrap" ?hidden=${!hasHeaderActions}><slot name="header-actions"></slot></div>
          ${showResolveInHeader
            ? html`<button
                class="secondary-btn"
                type="button"
                data-action="resolve"
                ?disabled=${this.disabled}
                @click=${this.onResolveClick}
              >${this.localize('commentThreadResolve')}</button>`
            : nothing}
        </div>
      </div>
      ${this.resolved
        ? html`<div part="resolved-banner">
            <span class="resolved-summary">
              <span class="resolved-icon" aria-hidden="true">${checkIcon()}</span>
              <span>${resolvedSummary}</span>
            </span>
            <div class="resolved-controls">
              <button
                class="secondary-btn"
                type="button"
                data-action="toggle-resolved"
                aria-expanded=${isCollapsed ? 'false' : 'true'}
                aria-controls=${this.bodyId}
                ?disabled=${this.disabled}
                @click=${this.onToggleResolvedCollapsed}
              >${isCollapsed ? this.localize('expand') : this.localize('collapse')}</button>
              ${!this.readonly
                ? html`<button
                    class="secondary-btn"
                    type="button"
                    data-action="reopen"
                    ?disabled=${this.disabled}
                    @click=${this.onReopenClick}
                  >${this.localize('commentThreadReopen')}</button>`
                : nothing}
            </div>
          </div>`
        : nothing}
      <div class="thread-body" id=${this.bodyId} ?hidden=${isCollapsed}>
        ${truncated ? html`<p class="limit-notice">${this.localize('commentThreadInputLimit')}</p>` : nothing}
        <div part="list" role="list" ?hidden=${entries.length === 0}>
          ${repeat(entries, (entry) => entry.comment.id, (entry) => this.renderComment(entry))}
        </div>
        <div class="empty-state" ?hidden=${entries.length > 0}>
          <slot name="empty"><p class="empty-fallback">${this.localize('commentThreadEmpty')}</p></slot>
        </div>
        ${showComposer
          ? html`<div part="composer">
              ${replyTarget
                ? html`<div class="reply-banner">
                    <span class="reply-banner-text">${this.localize('commentThreadReplyTo', undefined, { author: replyTarget.author })}</span>
                    <button
                      class="reply-cancel-btn"
                      type="button"
                      data-action="cancel-reply"
                      aria-label=${this.localize('commentThreadCancelReply')}
                      ?disabled=${this.disabled}
                      @click=${this.cancelReply}
                    >${closeIcon()}</button>
                  </div>`
                : nothing}
              <textarea
                part="composer-input"
                rows="2"
                placeholder=${effectivePlaceholder}
                aria-label=${composerLabel}
                .value=${live(this.composerDraft)}
                ?disabled=${this.disabled}
                @input=${this.onComposerInput}
                @keydown=${this.onComposerKeydown}
              ></textarea>
              <div class="composer-footer">
                <button
                  part="submit-button"
                  type="button"
                  ?disabled=${this.disabled || this.composerDraft.trim() === ''}
                  @click=${this.submitComposer}
                >${replyTarget ? this.localize('commentThreadReply') : this.localize('commentThreadPost')}</button>
              </div>
            </div>`
          : nothing}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-comment-thread': LyraCommentThread;
  }
}
