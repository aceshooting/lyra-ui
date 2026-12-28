export type {} from '../../utility/json-viewer/json-viewer.class.js';
export type {} from '../../forms/button/button.class.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { ApprovalArguments } from '../approval-arguments.js';
import { approvalArgumentsStyles } from '../approval-arguments.styles.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraButton } from '../../forms/button/button.class.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { renderApproveAction, renderDenyAction } from '../approval-action-buttons.js';
import type { LyraTextWrap } from '../../../internal/shared-unions.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { nextId } from '../../../internal/a11y.js';
import { resolveLocalizedParts } from '../../../internal/localization-runtime-parts.js';
import { styles } from './tool-approval-dialog.styles.js';
import {
  approvalDecision,
  type ApprovalAction,
  type ApprovalDecision,
} from '../approval-state.js';
import type { ApprovalWaitUntil } from '../../../internal/approval-wait-until.js';
import {
  declaredDefaultConverter,
  falseDefaultSpellcheckConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import { AutocorrectHint } from '../../../internal/autocorrect-hint.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ApprovalRequestController } from '../../../internal/approval-request-controller.js';
import { sameProposal, type ApprovalProposal } from '../../../internal/approval-args.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_approve, LYRA_DEFAULT_deny, LYRA_DEFAULT_toolApprovalArgsLabel, LYRA_DEFAULT_toolApprovalGenericTool, LYRA_DEFAULT_toolApprovalHeading, LYRA_DEFAULT_toolTimelineLoadError } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_cancel, LYRA_DEFAULT_edit, LYRA_DEFAULT_invalidJson } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Retained name for the shared native `<textarea wrap>` vocabulary. */
export type ToolApprovalDialogWrap = LyraTextWrap;

/**
 * Reason the dialog was dismissed, forwarded as `lr-close` detail.reason
 * -- mirrors `<lr-dialog>`'s own `DialogCloseReason` shape. `'escape'`/
 * `'backdrop'` come from the dialog's own built-in dismiss triggers,
 * `'approve'`/`'deny'` from the built-in action buttons (fired in addition
 * to, and immediately after, their own dedicated `lr-approve-request`/`lr-deny-request`
 * event -- see the class doc), and any other string is whatever a caller
 * passes to `close()` directly.
 */
export type ToolApprovalDialogCloseReason =
  | 'escape'
  | 'backdrop'
  | 'approve'
  | 'deny'
  | 'api'
  | (string & Record<never, never>);

/**
 * Which decision is awaiting host resolution, mirrors `ToolApprovalDialogCloseReason`'s own
 * present-tense `'approve'`/`'deny'` vocabulary (not `<lr-confirm-bar>`'s unrelated past-tense
 * `ConfirmBarDecision`).
 */
export type ToolApprovalDialogPending = ApprovalAction | null;

/** An unknown value reads as unset rather than inerting both actions. */
const TOOL_APPROVAL_PENDING_ACTION = optionalLiteralSetConverter<ApprovalAction>(['approve', 'deny']);

/** The accepted dismissal reason. */
export interface LyraToolApprovalDialogCloseDetail {
  reason: ToolApprovalDialogCloseReason;
}

/** The `waitUntil(promise)` resolver `lr-approve-request`/`lr-deny-request` carry, as on `<lr-confirm-bar>`. */
export type ToolApprovalDialogWaitUntil = ApprovalWaitUntil;

export interface LyraToolApprovalDialogEventMap {
  'lr-close-request': CustomEvent<{ reason: 'escape' | 'backdrop' }>;
  'lr-approve-request': CustomEvent<{ args: unknown; waitUntil: ToolApprovalDialogWaitUntil }>;
  'lr-deny-request': CustomEvent<{ waitUntil: ToolApprovalDialogWaitUntil }>;
  'lr-decision-settled': CustomEvent<{ decision: ApprovalDecision }>;
  'lr-close': CustomEvent<LyraToolApprovalDialogCloseDetail>;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * `<lr-tool-approval-dialog>` — a human-in-the-loop gate: presents one
 * proposed tool/function call (`toolName` + `args`) and blocks an agent from
 * executing it until a person explicitly approves or denies it, with an
 * optional inline "edit the arguments before approving" step.
 *
 * This renders its own dialog panel rather than nesting a `<lr-dialog>` in
 * its shadow template. Shared overlay infrastructure coordinates stacking,
 * focus trapping, Escape dismissal, optional backdrop dismissal, and focus
 * return with every other overlay in the same document.
 *
 * Approve/Deny/Edit are built-in chrome (not a `footer` slot a consumer must
 * assemble) — this component's interaction shape is fixed enough (there is
 * exactly one correct set of actions for "approve this call") that requiring
 * every consumer to re-build it would just be boilerplate. A `footer` slot is
 * still offered for *supplementary* content a consumer wants alongside those
 * buttons (e.g. a "remember this choice for this tool" checkbox) — its
 * content renders to the start of the action row, before Deny/Edit/Approve.
 *
 * Editing: unless `readonly` is set, an Edit button swaps the read-only
 * `<lr-json-viewer>` for a plain `<textarea>` pre-filled with
 * `JSON.stringify(args, null, 2)`. Every keystroke is re-validated with
 * `JSON.parse` — the Approve button is `disabled` for as long as the current
 * textarea content fails to parse, so a malformed edit can never be silently
 * approved as either the broken text or a stale copy of the original args.
 * The editor defaults to `spellcheck="false"`, `autocapitalize="off"`,
 * `autocorrect="off"`, and `autocomplete="off"` because its content is raw
 * JSON, never prose. The corresponding native editing properties remain
 * configurable for integrations that need different browser behavior.
 * The raw-JSON editor deliberately fixes native `resize` to `vertical`: a
 * user can make a long draft taller without changing the dialog's constrained
 * inline size. This focused approval flow exposes neither a generic `resize`
 * surface nor auto-grow behavior; consumers that need either compose a
 * dedicated editor around their approval UI.
 * The same button relabels to "Cancel" while editing; clicking it discards
 * the draft entirely and returns to the read-only view of the *original*
 * `args` — there is no separate "save" step independent of Approve itself.
 * Both `editing` and any in-progress draft reset back to the read-only view
 * whenever the dialog opens, closes, or its open proposal (`proposalKey`, `toolName`, or `args`)
 * changes, so a reused instance never leaks one proposal's half-finished edit into the next.
 * `close()`/`hide()` reset them synchronously, before `lr-close` is emitted; setting `open = false`
 * directly resets them in that update.
 * `readonly` turning on mid-edit does the same (see `willUpdate()`)
 * and, if the textarea it unmounts still held focus, `updated()` refocuses
 * Deny so the focus trap keeps engaging instead of silently letting focus
 * fall through to the document.
 *
 * Initial focus deliberately does *not* land on Approve:
 * approving a tool call is a consequential, potentially irreversible action,
 * so a user who opens this dialog and reflexively presses Enter/Space before
 * reading anything should deny, not approve. Deny gets the initial focus
 * instead — the same "focus the safe action" convention a native destructive-
 * confirmation dialog (delete, discard, etc.) typically follows for its own
 * Cancel button — rather than the inert dialog panel, which would need an
 * extra Tab press before *any* action is reachable at all.
 *
 * Deny/Approve are `<lr-button>`s. Deny is `variant="neutral" appearance="outlined"`, Approve is
 * `variant="brand"` at lr-button's default `appearance="accent"`, so the primary action is the loud
 * one and the safe action recedes. Both appearances are stated rather than inherited: a dialog whose
 * look depends on another component's default changes silently when that default does. Both are
 * composed children rendered by this component (which offers no `variant` knob of its own, unlike
 * `<lr-confirm-bar>`), each re-exporting `lr-button`'s own `base`/`label`/`start`/
 * `end`/`spinner` parts under `{deny,approve}-button-{base,label,start,end,spinner}`. An
 * `lr-approve-request`/`lr-deny-request` listener can call `preventDefault()` to keep the decision open while its
 * own async work (e.g. a network call) is in flight: `pendingAction` is set to `'approve'`/`'deny'`,
 * showing `loading` on that button and `disabled` on the other (and, for Approve, alongside the
 * existing invalid-JSON `disabled` gate), until the host finalizes by calling
 * `close('approve'|'deny')` or bounces back by clearing `.pendingAction` to `null`. A listener that
 * instead resolves the decision itself synchronously (calling `close('approve'|'deny')` or setting
 * `.pendingAction` directly before returning from the `preventDefault()`ed handler) wins outright:
 * `onApprove`/`onDeny` only fall back to their own `pendingAction` bookkeeping when the listener left both
 * `pendingAction` and `open` untouched. While `pendingAction` is
 * set, Escape and an enabled backdrop dismissal are suppressed -- a decision in flight should not
 * be abandonable out from under the host mid-request -- and `pendingAction` itself resets to `null`
 * whenever the dialog opens or closes (before `lr-close` for `close()`/`hide()`), together with
 * `editing` and the draft.
 *
 * When opened above a native modal, the dialog remains interactive without moving its host or slots.
 * Closing returns focus to the element that held it when the dialog opened, including an opener
 * the host re-shows only after the decision.
 *
 * Approve waits until the arguments are visible. When their JSON viewer cannot be loaded they appear
 * as plain text; arguments without a text form keep Approve disabled.
 *
 * @customElement lr-tool-approval-dialog
 * @slot footer - Optional supplementary content (e.g. a "remember this
 * choice" checkbox), rendered before the built-in Deny/Edit/Approve buttons.
 * @event lr-approve-request - The call was approved. `detail: { args, waitUntil }` — `args` is the
 * current, already-parsed arguments object: the original `args` prop, or (if
 * an edit was in progress) the user's edited-and-validated version. Cancelable: a listener
 * calling `preventDefault()` sets `pendingAction` to `'approve'` instead of closing. `waitUntil(promise)`
 * does the same declaratively, as on `<lr-confirm-bar>`: the dialog stays pending until the promise
 * settles, then closes with reason `'approve'` on resolution or bounces back on rejection. Otherwise
 * always followed by `lr-close` with reason `'approve'`.
 * @event lr-deny-request - The call was denied. `detail: { waitUntil }`. Cancelable, same `pendingAction`
 * and `waitUntil()` mechanism as `lr-approve-request` (`pendingAction` is set to `'deny'`). Otherwise
 * always followed by `lr-close` with reason `'deny'`.
 * @event lr-decision-settled - `detail: { decision }` (`'approved'` or `'denied'`). Emitted right after
 * the `lr-close` whose reason is `'approve'` or `'deny'`, on every path that reaches a decision.
 * @event lr-close-request - Cancelable before Escape or backdrop dismissal; `detail: { reason: 'escape' | 'backdrop' }`.
 * Not fired by a decision, `close()` or `hide()`.
 * @event lr-close - `detail: { reason: ToolApprovalDialogCloseReason }`. Fired exactly
 * once per dismissal — via Escape, an opted-in backdrop click, the Approve/Deny
 * buttons, or a `close()` call — so there is one consistent "this dialog is
 * now closed" signal regardless of which path triggered it. The name is not dialog-scoped in
 * this library: nesting this dialog inside a consumer's own `<lr-dialog>` means that dialog's
 * `lr-close` listener also observes this event. See `<lr-dialog>`'s own `lr-close` docs for the
 * full list of emitters and the `event.target !== event.currentTarget` guard.
 * @event {FocusEvent} focus - Re-dispatched when the raw-JSON editor receives focus.
 * @event {FocusEvent} blur - Re-dispatched when the raw-JSON editor loses focus.
 * @csspart backdrop - The full-viewport scrim behind the panel.
 * @csspart panel - The dialog panel itself.
 * @csspart header - The wrapper around the heading.
 * @csspart tool-name - The `toolName` text within the heading.
 * @csspart body - The wrapper around the args view/editor.
 * @csspart args-view - The read-only `<lr-json-viewer>` shown while not editing.
 * @csspart args-editor - The raw-JSON `<textarea>` shown while editing.
 * @csspart error - The inline "invalid JSON" message, shown only while editing with unparseable content.
 * @csspart footer - The action row wrapping the `footer` slot and the built-in buttons.
 * @csspart deny-button - The built-in Deny `<lr-button>`.
 * @csspart deny-button-base - Forwarded from the internal Deny `<lr-button>`'s same-node `base`
 * and `button` wrapper aliases.
 * @csspart deny-button-label - Forwarded from the internal Deny `<lr-button>`'s own `label` part.
 * @csspart deny-button-start - Forwarded from the internal Deny `<lr-button>`'s own `start` part.
 * @csspart deny-button-end - Forwarded from the internal Deny `<lr-button>`'s own `end` part.
 * @csspart deny-button-spinner - Forwarded from the internal Deny `<lr-button>`'s own `spinner`
 * part, present only while `pendingAction` is `'deny'`.
 * @csspart edit-button - The built-in Edit/Cancel `<lr-button>` (not rendered while `readonly`).
 * @csspart edit-button-base - The Edit/Cancel button's internal control.
 * @csspart edit-button-label - The Edit/Cancel button's label wrapper.
 * @csspart approve-button - The built-in Approve `<lr-button>` — `disabled` while an in-progress edit is invalid JSON, while Deny is pending, or while the arguments cannot be shown.
 * @csspart approve-button-base - Forwarded from the internal Approve `<lr-button>`'s same-node
 * `base` and `button` wrapper aliases.
 * @csspart approve-button-label - Forwarded from the internal Approve `<lr-button>`'s own `label` part.
 * @csspart approve-button-start - Forwarded from the internal Approve `<lr-button>`'s own `start` part.
 * @csspart approve-button-end - Forwarded from the internal Approve `<lr-button>`'s own `end` part.
 * @csspart approve-button-spinner - Forwarded from the internal Approve `<lr-button>`'s own
 * `spinner` part, present only while `pendingAction` is `'approve'`.
 * @cssprop [--lr-tool-approval-dialog-overlay-color=var(--lr-color-overlay)] - Backdrop scrim color.
 * @cssprop [--lr-tool-approval-dialog-mono-font=var(--lr-font-mono)] - Font family for the tool name and the raw-JSON args editor.
 * @cssprop [--lr-tool-approval-dialog-invalid-border-color=var(--lr-color-danger)] - Border color of an invalid raw-JSON editor.
 * @cssprop [--lr-tool-approval-dialog-hover-border-color=var(--lr-color-brand)] - Border color of a valid, editable raw-JSON args editor on hover. Invalid and pending states retain their semantic chrome.
 * @cssprop --lr-overlay-border - Shared floating-surface edge colour of the panel.
 * @cssprop --lr-overlay-radius - Shared floating-surface corner radius of the panel.
 * @cssprop --lr-overlay-surface - Shared floating-surface fill of the panel.
 * @status stable
 * @since 4.0.0
 */
export class LyraToolApprovalDialog extends LyraElement<LyraToolApprovalDialogEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    approve: LYRA_DEFAULT_approve,
    cancel: LYRA_DEFAULT_cancel,
    deny: LYRA_DEFAULT_deny,
    edit: LYRA_DEFAULT_edit,
    invalidJson: LYRA_DEFAULT_invalidJson,
    toolApprovalArgsLabel: LYRA_DEFAULT_toolApprovalArgsLabel,
    toolApprovalGenericTool: LYRA_DEFAULT_toolApprovalGenericTool,
    toolApprovalHeading: LYRA_DEFAULT_toolApprovalHeading,
    toolTimelineLoadError: LYRA_DEFAULT_toolTimelineLoadError,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  private emitApproveRequest(detail: LyraToolApprovalDialogEventMap['lr-approve-request']['detail']): CustomEvent {
    const request = this.emit('lr-approve-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  private emitDenyRequest(detail: LyraToolApprovalDialogEventMap['lr-deny-request']['detail']): CustomEvent {
    const request = this.emit('lr-deny-request', Object.freeze(detail), { cancelable: true });
    return request;
  }

  static override styles = [LyraElement.styles, sizes, nativeModalCarrierStyles, approvalArgumentsStyles, styles];

  private readonly autocorrectHint = new AutocorrectHint(this, 'off');
  private _open = false;
  private _pendingAction: ToolApprovalDialogPending = null;

  /** The proposal the rendered buttons ask about. */
  private shownProposal?: ApprovalProposal;
  /** Counts replaced proposals. Each gets new buttons, so a press begun on the old ones ends nowhere. */
  private proposalRevision = 0;
  private restartFocus = false;

  private readonly approval = new ApprovalRequestController<ApprovalAction>(this, {
    tag: 'tool-approval-dialog',
    pending: () => this.pendingAction,
    setPending: action => { this.pendingAction = action; },
    canRequest: () => this.open && !this.disabled,
    stillOpen: () => this.open,
    unchanged: () => this.proposalUnchanged,
    onDecide: action => this.close(action),
  });

  /** Outline level of the title. `none` preserves its text without a heading role. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';

  /** Prevents the reviewer from starting or editing a decision. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Whether the dialog is open. Set this directly or use `show()`/`hide()`/`close()`. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean { return this._open; }
  set open(value: boolean) {
    const previous = this._open;
    this._open = value;
    this.approval.markWrite();
    this.requestUpdate('open', previous);
  }

  /** Dismisses the dialog on a backdrop click. Opt-in and `false` by default, matching
   *  `<lr-dialog>`, `<lr-drawer>`, `<lr-lightbox>`, and the sibling tool dialogs. */
  @property({ type: Boolean, attribute: 'light-dismiss' }) lightDismiss = false;

  /** Stable identity/generation for the proposal. Changing it while open resets draft and pending
   *  state even when the replacement proposal happens to reuse the same visible name/arguments. */
  @property({ attribute: 'proposal-key', converter: declaredDefaultConverter('') }) proposalKey = '';

  /** The proposed tool/function's name, e.g. `web_search`. Drives the heading and the dialog's accessible name. */
  @property({ attribute: 'tool-name', converter: declaredDefaultConverter('') }) toolName = '';

  /** Accessible name for the dialog. A non-empty host `aria-label` takes precedence over a
   *  direct property value; without either, the visible heading names the dialog. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** The proposed call's arguments — any JSON-serializable value, rendered via `<lr-json-viewer>` (or, while editing, stringified into the textarea). */
  @property({ attribute: false }) args: unknown = {};

  /** Withholds the "Edit" affordance: `args` is always shown read-only and can never be changed
   *  before approval. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Which decision is awaiting host resolution, while an lr-approve-request/lr-deny-request listener has called
   *  preventDefault(). Host-writable: set back to null to bounce back to the undecided state (e.g.
   *  on failure, so the user can retry), or call `close('approve'|'deny')` to finalize. Also reset
   *  to `null`, together with `editing`/`draftText`/`draftInvalid`, whenever the dialog opens or
   *  closes (`close()`/`hide()` reset it before emitting `lr-close`; a direct `open = false` resets
   *  it in that update) or its open proposal changes, so a reused instance never leaks one
   *  proposal's stuck pending state into the next. While non-null, Escape and an
   *  enabled backdrop dismissal are suppressed (see `activateOverlay()`). Unknown values read as `null`. */
  @property({ attribute: 'pending-action', reflect: true, converter: TOOL_APPROVAL_PENDING_ACTION })
  get pendingAction(): ToolApprovalDialogPending { return this._pendingAction; }
  set pendingAction(value: ToolApprovalDialogPending) {
    const previous = this._pendingAction;
    this._pendingAction = TOOL_APPROVAL_PENDING_ACTION.normalizeReflected(this, 'pending-action', value) ?? null;
    this.approval.pendingChanged(previous, this._pendingAction);
    this.requestUpdate('pendingAction', previous);
  }

  /** Native editing-assistance attributes forwarded to the raw-JSON textarea. */
  @property({ converter: falseDefaultSpellcheckConverter }) override spellcheck = false;
  @property({ converter: declaredDefaultConverter('off') }) override autocapitalize = 'off';
  /** Native autocorrection of the raw-JSON textarea. Off by default; assign `null` to leave it to the
   *  browser, which reads back as `true`. Removing the attribute restores off.
   *  @default false */
  @property({ converter: declaredDefaultConverter('off') })
  override get autocorrect(): boolean { return this.autocorrectHint.enabled; }
  override set autocorrect(next: boolean | 'on' | 'off' | null) { this.autocorrectHint.set(next); }
  /** @deprecated Use the boolean `autocorrect` property. The `autocorrect` attribute is unchanged. */
  @property({ attribute: false })
  get autoCorrect(): string { return this.autocorrectHint.text; }
  set autoCorrect(next: string) {
    warnDeprecatedUsage(this, 'property', 'autoCorrect', 'autocorrect');
    this.autocorrectHint.set(next);
  }
  @property({ converter: declaredDefaultConverter('off') }) autocomplete = 'off';
  /** Native `wrap` mode of the arguments editor textarea: `soft` (default), `hard` or `off`. */
  @property({ converter: declaredDefaultConverter<ToolApprovalDialogWrap>('soft') }) wrap: ToolApprovalDialogWrap = 'soft';
  @property({ attribute: 'inputmode', converter: declaredDefaultConverter('') }) override inputMode = '';
  @property({ attribute: 'enterkeyhint', converter: declaredDefaultConverter('') }) override enterKeyHint = '';

  @state() private editing = false;
  /** The textarea's current raw text while editing — deliberately independent of `args` until Approve is pressed, so a malformed in-progress edit never overwrites it. */
  @state() private draftText = '';
  /** Whether the current draft failed JSON parsing. */
  @state() private draftInvalid = false;

  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => {
      if (!this.open || !this.overlay?.isTopmost() || this.pendingAction != null) return;
      this.requestClose('escape');
    },
    onUnexpectedClose: () => {
      if (!this.open) return;
      this.nativeModal.hide();
      this.close('api');
    },
  });
  private readonly modalSurface = new ModalSurfaceController(this, this.nativeModal);
  private overlay?: OverlayHandle;
  private hasOpened = false;
  private readonly errorAnnouncements = new AnnouncementSinkController(this, {eager: ['assertive']});
  private readonly shownArguments = new ApprovalArguments(
    this, 'tool-approval-dialog', () => this.localize('toolTimelineLoadError'),
    (message) => { this.errorAnnouncements.announceAssertive(message); },
  );
  private suppressNextErrorAnnouncement = true;
  private readonly titleId = nextId('tool-approval-dialog-title');
  private readonly errorId = nextId('tool-approval-dialog-error');

  constructor() {
    super();
    trackScrollRegions(this, () => {
      const body = this.open ? this.renderRoot.querySelector<HTMLElement>('[part="body"]') : null;
      if (!body) return [];
      const name = resolveAccessibleName(
        this,
        this.accessibleLabel,
        this.renderRoot.querySelector(`[id="${this.titleId}"]`)?.textContent,
        this.toolName,
        this.localize('toolApprovalGenericTool'),
      );
      return [{ el: body, name }];
    });
  }

  private get proposal(): ApprovalProposal {
    return { identity: [this.proposalKey, this.toolName], args: this.args };
  }

  private get proposalUnchanged(): boolean {
    return this.shownProposal !== undefined && sameProposal(this.shownProposal, this.proposal);
  }

  private resetProposalState(): void {
    this.editing = false;
    this.draftText = '';
    this.draftInvalid = false;
    this.pendingAction = null;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.open) this.hasOpened = true;
    if (
      this.hasUpdated &&
      !this.suppressNextErrorAnnouncement &&
      changed.has('draftInvalid') &&
      this.draftInvalid &&
      !changed.get('draftInvalid')
    ) {
      // Announce only the transition into an invalid edit. Further keystrokes that remain invalid
      // keep the visible description current without repeatedly interrupting the user.
      this.errorAnnouncements.announceAssertive(this.localize('invalidJson'));
    }
    if (changed.has('open')) {
      if (this.open) {
        this.modalSurface.open(() => this.activateOverlay());
        this.resetProposalState();
      } else {
        const hadOverlay = this.overlay !== undefined;
        this.modalSurface.close(hadOverlay, () => {
          this.overlay?.deactivate();
          this.overlay = undefined;
        }, () => !this.open);
        this.resetProposalState();
      }
    }
    const proposalChanged = changed.has('proposalKey') || changed.has('toolName') || changed.has('args');
    if (this.hasUpdated && proposalChanged && !this.proposalUnchanged) {
      this.proposalRevision += 1;
      this.restartFocus = this.open && /^(?:approve|deny|edit)-button$/.test(shadowFocusTarget(this)?.getAttribute('part') ?? '');
    }
    if (this.hasUpdated && proposalChanged && !(changed.has('open') && this.open)) {
      this.resetProposalState();
    }
    // A consumer turning readonly on mid-edit (e.g. a policy change
    // pushed while this dialog happens to be open) must not leave an
    // unreachable edit UI on screen with no Edit/Cancel button left to
    // dismiss it.
    if (changed.has('readonly') && this.readonly && this.editing) {
      this.editing = false;
      this.draftText = '';
      this.draftInvalid = false;
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.shownProposal = this.proposal;
    const restartFocus = this.restartFocus;
    this.restartFocus = false;
    this.shownArguments.sync(this.args, this.open);
    if (this.open) {
      this.modalSurface.show();
    }
    this.suppressNextErrorAnnouncement = false;
    if (changed.has('open') && this.open) {
      this.overlay?.focusInitial();
      const deny = this.shadowRoot?.querySelector<LyraButton>('[part="deny-button"]');
      if (deny && !deny.disabled && shadowFocusTarget(this) !== deny) {
        deny.focus();
        // Deny renders after this dialog, so one that a pending approval had disabled cannot take
        // focus yet. (A Deny that has never rendered queues the call itself.)
        if (deny.hasUpdated && shadowFocusTarget(this) !== deny) void this.focusDenyOnceEnabled(deny);
      }
      return;
    }
    if (restartFocus && this.open) {
      const deny = this.shadowRoot?.querySelector<LyraButton>('[part="deny-button"]');
      if (deny) void this.focusDenyOnceEnabled(deny);
      return;
    }
    if (changed.has('editing')) {
      if (this.editing) {
        this.shadowRoot?.querySelector<HTMLTextAreaElement>('[part="args-editor"]')?.focus();
      } else if (this.open && !shadowFocusTarget(this)) {
        // Removing the focused editor can leave focus outside the trap.
        this.shadowRoot?.querySelector<HTMLElement>('[part="deny-button"]')?.focus();
        if (!shadowFocusTarget(this)) this.overlay?.focusInitial();
        if (!shadowFocusTarget(this)) this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]')?.focus();
      }
    }
  }

  /** Holds focus on the panel, away from an Approve button still carrying the previous proposal's
   *  focus, until Deny's native button is enabled. Focus the user moves meanwhile is kept. */
  private async focusDenyOnceEnabled(deny: LyraButton): Promise<void> {
    const panel = this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]');
    panel?.focus({ preventScroll: true });
    await deny.updateComplete;
    if (this.isConnected && this.open && shadowFocusTarget(this) === panel) deny.focus();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.errorAnnouncements.adopted();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      // An invalid draft carried across reconnect is resting content.
      this.suppressNextErrorAnnouncement = true;
      this.requestUpdate();
    }
    this.modalSurface.reconnect({
      isOpen: () => this.open,
      overlay: () => this.overlay,
      activate: () => this.activateOverlay(),
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.modalSurface.disconnect();
    this.overlay?.suspend();
    this.suppressNextErrorAnnouncement = true;
  }

  private activateOverlay(): void {
    if (this.overlay?.isActive()) {
      this.overlay.resume();
      return;
    }
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => {
        if (this.pendingAction != null) return;
        this.requestClose('escape');
      },
      onBackdrop: () => {
        if (this.pendingAction != null || !this.lightDismiss) return;
        this.requestClose('backdrop');
      },
      preferredInitialFocus: () =>
        this.shadowRoot?.querySelector<HTMLElement>('[part="deny-button"]') ?? null,
      lockScroll: true,
      suspendWhenUnrendered: true,
    });
  }

  /**
   * Close the dialog and return focus to whatever had it before the dialog
   * opened. `reason` is forwarded as `lr-close` detail.reason — built-in
   * triggers pass `'escape'`/`'backdrop'`/`'approve'`/`'deny'` (`'backdrop'` only while
   * `lightDismiss` is enabled); a consumer's
   * own close affordance (e.g. a footer-slotted button) should call this
   * directly with its own reason string, so every dismissal path funnels
   * through the same event instead of the consumer having to also toggle
   * `open` itself.
   */
  close(reason: ToolApprovalDialogCloseReason = 'api'): void {
    if (!this.open) return;
    this.open = false;
    this.resetProposalState();
    this.emit('lr-close', { reason });
    // The close-reason union is open-ended (`string & {}`), which TypeScript cannot narrow by equality.
    if (reason === 'approve') this.emit('lr-decision-settled', { decision: approvalDecision('approve') });
    else if (reason === 'deny') this.emit('lr-decision-settled', { decision: approvalDecision('deny') });
  }

  /** Opens the dialog. No-op when already open. */
  show(): void {
    if (this.open) return;
    this.open = true;
  }

  /** Closes the dialog through the same reasoned lifecycle as `close()`. */
  hide(reason: ToolApprovalDialogCloseReason = 'api'): void {
    this.close(reason);
  }

  private requestClose(reason: 'escape' | 'backdrop'): void {
    requestThenCommit({
      requestDetail: { reason },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-close-request', detail, init),
      commit: () => this.close(reason),
    });
  }

  private onBackdropClick = (): void => {
    this.overlay?.dismissBackdrop();
  };

  private stringifyArgs(): string {
    try {
      // JSON.stringify(undefined, ...) returns the *value* undefined, not a
      // string -- the ?? covers that alongside the try/catch's circular-
      // reference case, so the textarea always opens with real text.
      return JSON.stringify(this.args, null, 2) ?? 'null';
    } catch {
      return 'null';
    }
  }

  private toggleEdit = (): void => {
    if (this.disabled || this.pendingAction != null) return;
    if (this.editing) {
      this.editing = false;
      this.draftText = '';
      this.draftInvalid = false;
    } else {
      this.editing = true;
      this.draftText = this.stringifyArgs();
      this.draftInvalid = false;
    }
  };

  private onDraftInput = (e: Event): void => {
    if (this.disabled || this.pendingAction != null) {
      e.stopPropagation();
      return;
    }
    const value = (e.target as HTMLTextAreaElement).value;
    this.draftText = value;
    try {
      JSON.parse(value);
      this.draftInvalid = false;
    } catch {
      // Never surface the engine's raw SyntaxError.message here -- it's
      // untranslated and wording differs across browsers (V8 vs.
      // SpiderMonkey vs. JavaScriptCore). Always show the localized message.
      this.draftInvalid = true;
    }
    e.stopPropagation();
  };
  private onEditorFocus = (event: FocusEvent): void => { relayNativeEvent(this, event); };
  private onEditorBlur = (event: FocusEvent): void => { relayNativeEvent(this, event); };

  private onApprove = (): void => {
    let args = this.args;
    this.approval.request('approve', waitUntil => this.emitApproveRequest({args, waitUntil}), () => {
      if (!this.editing) return !this.shownArguments.blocked(args);
      // The next update discards the draft.
      if (this.readonly) return false;
      try { args = JSON.parse(this.draftText); return true; }
      catch { return false; }
    });
  };

  private onDeny = (): void => {
    this.approval.request('deny', waitUntil => this.emitDenyRequest({waitUntil}));
  };

  override render(): TemplateResult {
    if (!this.open && !this.hasOpened) return html``;
    const hasError = this.editing && this.draftInvalid;
    const toolName = normalizeLabel(this.toolName) ?? this.localize('toolApprovalGenericTool');
    const headingTemplate = this.localize('toolApprovalHeading');
    // Resolve through the normal interpolation path while preserving a distinct, themeable node
    // for every translated occurrence of the tool name.
    const headingParts = resolveLocalizedParts(headingTemplate, (marker) =>
      this.localize('toolApprovalHeading', undefined, { tool: marker }),
    );
    const headingText = headingParts.join(toolName).trim();
    const level = headingText && resolveHeadingLevel(this.headingLevel, '2');
    const heading = headingParts.map((part, index) =>
      html`${index > 0 ? html`<span part="tool-name" dir="auto">${toolName}</span>` : nothing}${part}`,
    );
    const panelLabel = resolveAccessibleName(this, this.accessibleLabel, headingText ? undefined : toolName) ?? null;
    const panelSemantics = this.nativeModal.panelSemantics(this.open, panelLabel, this.titleId);
    return this.nativeModal.render(html`
      <div part="backdrop" @click=${this.onBackdropClick}></div>
      <div
        part="panel"
        role=${panelSemantics.role}
        aria-modal=${panelSemantics.modal}
        aria-label=${panelSemantics.label}
        aria-labelledby=${panelSemantics.labelledBy}
        tabindex="-1"
      >
        <div part="header">
          ${level ? html`<h2 aria-level=${level} id=${this.titleId}>${heading}</h2>`
            : html`<span id=${this.titleId}>${heading}</span>`}
        </div>
        <div part="body">
          ${this.editing
            ? html`
                <textarea
                  part="args-editor"
                  spellcheck=${this.spellcheck}
                  autocomplete=${this.autocomplete || nothing}
                  autocapitalize=${this.autocapitalize || nothing}
                  autocorrect=${this.autocorrectHint.text || nothing}
                  wrap=${this.wrap || 'soft'}
                  inputmode=${this.inputMode || nothing}
                  enterkeyhint=${this.enterKeyHint || nothing}
                  aria-label=${this.localize('toolApprovalArgsLabel')}
                  aria-invalid=${hasError ? 'true' : 'false'}
                  aria-describedby=${hasError ? this.errorId : nothing}
                  ?readonly=${this.disabled || this.pendingAction != null}
                  .value=${live(this.draftText)}
                  @input=${this.onDraftInput}
                  @focus=${this.onEditorFocus}
                  @blur=${this.onEditorBlur}
                ></textarea>
                <p part="error" id=${this.errorId} ?hidden=${!hasError}>${hasError ? this.localize('invalidJson') : nothing}</p>
              `
            : html`<lr-json-viewer .strings=${this.strings} part="args-view" .data=${this.args}></lr-json-viewer>${
                this.shownArguments.render(this.args, this.localize('toolApprovalArgsLabel'))}`}
        </div>
        <div part="footer">
          <slot name="footer"></slot>
          ${keyed(this.proposalRevision, html`${renderDenyAction({
            label: this.localize('deny'), loading: this.pendingAction === 'deny',
            disabled: this.disabled || this.pendingAction === 'approve', strings: this.strings, onClick: this.onDeny,
          })}
          ${!this.readonly
            ? html`<lr-button .strings=${this.strings}
                part="edit-button"
                variant="neutral"
                appearance="outlined"
                type="button"
                ?disabled=${this.disabled || this.pendingAction != null}
                exportparts="base:edit-button-base, button:edit-button-base, label:edit-button-label"
                @click=${this.toggleEdit}
              >${this.editing ? this.localize('cancel') : this.localize('edit')}</lr-button>`
            : nothing}
          ${renderApproveAction({
            label: this.localize('approve'), loading: this.pendingAction === 'approve',
            disabled: this.disabled || hasError || this.pendingAction === 'deny'
              || (!this.editing && this.shownArguments.blocked(this.args)), variant: 'brand',
            strings: this.strings, onClick: this.onApprove,
          })}`)}
        </div>
        ${this.nativeModal.renderHelperSlot()}
      </div>
    `, { label: panelLabel, labelledBy: panelLabel === null ? this.titleId : null });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tool-approval-dialog': LyraToolApprovalDialog;
  }
}
