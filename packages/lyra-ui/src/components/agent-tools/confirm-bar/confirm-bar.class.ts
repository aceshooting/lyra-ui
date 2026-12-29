export type {} from '../../utility/live-region/live-region.class.js';
export type {} from '../../forms/button/button.class.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { statusErrorIcon, statusSuccessIcon } from '../../../internal/icons.js';
import { property, query } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { renderDenyAction } from '../approval-action-buttons.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraVariant, type LyraSize } from '../../../internal/variants.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import {
  deferComposedFocusRepair,
  focusFirstAvailable,
  repairComposedFocus,
} from '../../../internal/focus-navigation.js';
import { ApprovalRequestController } from '../../../internal/approval-request-controller.js';
import { sameProposal, type ApprovalProposal } from '../../../internal/approval-args.js';
import { resolveLocalizedParts } from '../../../internal/localization-runtime-parts.js';
import { declaredDefaultConverter, literalSetConverter, optionalLiteralSetConverter } from '../../../internal/converters.js';
import type { ButtonAppearance, LyraButton } from '../../forms/button/button.class.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import { styles } from './confirm-bar.styles.js';
import {
  approvalAction,
  type ApprovalAction,
  type ApprovalDecision,
} from '../approval-state.js';
import type { ApprovalWaitUntil } from '../../../internal/approval-wait-until.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { preventHeldPress, shouldIgnoreActivationKey } from '../../../internal/key-guards.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { ApprovalArguments } from '../approval-arguments.js';
import { approvalArgumentsStyles } from '../approval-arguments.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_approve, LYRA_DEFAULT_confirmApproved, LYRA_DEFAULT_confirmApprovedAnnounce, LYRA_DEFAULT_confirmDenied, LYRA_DEFAULT_confirmDeniedAnnounce, LYRA_DEFAULT_deny, LYRA_DEFAULT_toolApprovalArgsLabel, LYRA_DEFAULT_toolApprovalGenericTool, LYRA_DEFAULT_toolApprovalHeading, LYRA_DEFAULT_toolTimelineLoadError } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type ConfirmBarDecision = ApprovalDecision | null;

/** A genuine two-member subset of the shared `LyraVariant` vocabulary: a confirmation is either
 *  routine or destructive, and `brand`/`success`/`warning` have no meaning for a proposal awaiting
 *  a yes/no. Spelled as an `Extract` of the shared union rather than a re-declared literal pair so
 *  the two can never drift apart. */
export type ConfirmBarVariant = Extract<LyraVariant, 'neutral' | 'danger'>;

const CONFIRM_BAR_VARIANT = literalSetConverter<ConfirmBarVariant>(['neutral', 'danger'], 'neutral');

/**
 * Where the bar hands focus once a decision lands. An element, `null` for "no preference", or a
 * thunk -- called at handoff time and, only if that first call does not yet name a live,
 * focusable control, called again once the host has had a chance to react to the decision. A host
 * that swaps a focused control out for this bar often re-creates that control on the way back,
 * asynchronously, so the element it wants focus returned to does not necessarily exist yet at the
 * moment the decision is made; the second call is what lets that motivating case actually work. A
 * plain element value is resolved once, synchronously, and never retried -- it names something
 * that either already exists or never will.
 */
export type ConfirmBarReturnFocusTarget = HTMLElement | null | (() => HTMLElement | null);

/**
 * The ExtendableEvent-style resolver carried by `lr-approve-request`/`lr-deny-request`'s detail. Calling it during
 * the dispatch holds the bar in its `pendingAction` presentation until the promise settles: a resolution
 * finalizes the decision, a rejection restores the undecided state. Calling it more than once (from
 * one listener or several) waits for all of them.
 */
export type ConfirmBarWaitUntil = ApprovalWaitUntil;

export interface LyraConfirmBarEventMap {
  'lr-approve-request': CustomEvent<{ args: unknown; waitUntil: ConfirmBarWaitUntil }>;
  'lr-deny-request': CustomEvent<{ waitUntil: ConfirmBarWaitUntil }>;
  'lr-decision-settled': CustomEvent<{ decision: ApprovalDecision }>;
}

/** Unknown values read as unset rather than inerting both actions. */
const CONFIRM_BAR_DECISION = optionalLiteralSetConverter<ApprovalDecision>(['approved', 'denied']);
const CONFIRM_BAR_PENDING_ACTION = optionalLiteralSetConverter<ApprovalAction>(['approve', 'deny']);

/**
 * `<lr-confirm-bar>` — an inline, non-modal approve/deny block for one proposed action: the
 * in-flow sibling of `<lr-tool-approval-dialog>` for confirmations that should sit in the
 * transcript instead of hijacking focus. It raises the dialog's `lr-approve-request`/`lr-deny-request`
 * events (both carrying `waitUntil()`) and shares the dialog's
 * `toolApprovalHeading`/`toolApprovalArgsLabel`/`deny`/`approve` localization keys.
 *
 * Non-modal by contract: no focus trap, no scroll lock, no Escape/backdrop semantics, and it never
 * steals focus when it appears in the transcript. DOM and tab order put Deny before Approve (the
 * dialog's safe-action-first rationale). On activation, focus moves synchronously to the first
 * available of `returnFocusTo` and `[part="status"]` (an always-rendered, `tabindex="-1"` element)
 * *before* the Deny/Approve buttons unmount, so focus never has a gap where it would otherwise fall
 * back to `<body>`. `returnFocusTo` is the opt-in half: unset, the handoff lands on `[part="status"]`
 * exactly as it always has, which keeps the decided status reachable but is a dead end for a host
 * that is about to unmount the bar. Set it to the control the bar replaced (or a thunk resolving to
 * it) and the same handoff returns focus there instead, falling back to `[part="status"]` whenever
 * the named element is missing, detached, `inert` or otherwise refuses focus -- an `inert` element
 * refuses `focus()` silently, so an unchecked handoff would strand the user on `<body>` at exactly
 * the moment a decision was announced. When `returnFocusTo` is a thunk and that immediate call
 * fails, the same handoff quietly retries once more after the host has had a real chance to react
 * (see `ConfirmBarReturnFocusTarget`'s doc comment) -- the case a thunk exists for in the first
 * place is a host that has not re-created its control yet at the instant the decision lands, and
 * every supported host framework re-renders asynchronously relative to this synchronous handoff.
 *
 * "Never steals focus" and "no Escape semantics" describe the bar's behavior when `autofocus` and
 * `escape-denies` are both left unset (the default). A host that swaps a focused control out for
 * this bar -- the case those two properties exist for -- can opt into either or both instead of
 * hand-rolling them: `autofocus` moves focus into the bar after its own first render (the Deny
 * control when it's present and enabled, matching the safe-action-first DOM order above, else the
 * always-present `[part="status"]`), and `escape-denies` maps Escape on `[part="base"]` to the same
 * outcome as clicking Deny, unless a popup inside the bar handles it.
 * `escape-denies` is scoped to this element's own `[part="base"]`, never `document`: this bar is
 * inline and non-modal, not a member of the shared `activateOverlay()` Escape/stacking contract
 * (`src/internal/overlay-manager.ts`) that real overlays use, so it must not swallow Escape intended
 * for an unrelated enclosing dialog or popover. Neither property traps focus or locks scrolling.
 *
 * No argument editing (escalate to `<lr-tool-approval-dialog>` without `readonly` when edit-before-approve
 * matters); no blocking/modality guarantee (a user can scroll past); no decision persistence or
 * "remember choice" logic (the `footer` slot + host own that).
 *
 * Density and chrome are two knobs, not one: `size="s"` tightens the bar into a single dense inline
 * row and `frame="plain"` removes the card border/radius/background/padding, exactly as they do on
 * `<lr-agent-run>`, `<lr-commit-card>`, `<lr-result-card>`, `<lr-task-list>`, `<lr-terminal>` and
 * `<lr-thinking-panel>`.
 *
 * The heading labels the `role="group"` and is not a document heading by default; set
 * `heading-level` from `1`–`6` to expose it to heading navigation.
 *
 * Deny and Approve are composed `<lr-button>`s. Deny uses `variant="neutral"` and Approve
 * uses `variant="brand"` (`"danger"` under `variant="danger"`). Their appearances are set by
 * `denyAppearance` (default `outlined`) and `approveAppearance` (default `accent`). Each
 * re-exporting `lr-button`'s own `base`/`label`/`start`/`end`/`spinner` parts under
 * `{deny,approve}-button-{base,label,start,end,spinner}` so `--lr-button-*` theming and a consumer's
 * existing `lr-button` style fragments reach them like every other button in an app.
 *
 * Async decisions have two entry points, and the declarative one is preferred. `lr-approve-request`/
 * `lr-deny-request`'s detail carries `waitUntil(promise)`, ExtendableEvent-style: calling it during the
 * dispatch puts the bar into `pendingAction` (showing `loading` on the activated button and `disabled` on
 * the other) and the promise's settlement finalizes the decision or bounces it back for a retry, so
 * the component owns the whole state machine and no listener has to cast its `currentTarget`, write
 * `pendingAction`, and remember to await `updateComplete` before unmounting. Several `waitUntil()` calls
 * from several listeners are awaited together. The imperative path it replaces still works and is
 * unchanged: `preventDefault()` alone sets `pendingAction` to the action being persisted until the host
 * finalizes by setting `.decision` or bounces back by clearing `.pendingAction` to `null`. A listener that
 * instead resolves the decision itself synchronously (setting `.decision` or `.pendingAction` directly
 * during the dispatch) wins outright over both -- `decide()` only applies its own `pendingAction`
 * bookkeeping, `waitUntil()`'s included, when the listener left both untouched, because `emit()` is
 * synchronous and a write that lands during it would otherwise be silently clobbered.
 *
 * `lr-decision-settled` fires after the decided status has rendered and been announced, on every
 * path that reaches a decision -- the bar's own, a `waitUntil()` settlement, and a host writing
 * `.decision` directly. It exists so a host can unmount the bar on that signal instead of guessing
 * whether the announcement has already happened.
 *
 * The host-writable `disabled` independently blocks both Deny and Approve and makes `decide()` a
 * no-op, without discarding any in-flight `decision`/`pendingAction` state.
 *
 * @customElement lr-confirm-bar
 * @slot - Supplementary body content between the heading and the actions (e.g. a `lr-diff-view` of
 *   the proposed change).
 * @slot footer - Extra content at the start of the action row (e.g. a "remember this choice"
 *   checkbox), mirroring `lr-tool-approval-dialog`'s own `footer` slot.
 * @slot approve-disabled-reason - Custom explanation shown when `approve-disabled` is set and
 *   undecided (replaces `approve-disabled-reason`), linked to the Approve button via
 *   `aria-describedby`.
 * @event lr-approve-request - `detail: { args, waitUntil }` — `args` is the `args` prop as-is (no editing in
 *   the bar), matching `lr-tool-approval-dialog`'s own `args` detail. Cancelable: a listener calling
 *   `preventDefault()` sets `pendingAction` to `'approve'` instead of finalizing synchronously; set
 *   `.decision` (or clear `.pendingAction` back to `null`) once your async work settles. `waitUntil(promise)`
 *   does the same thing declaratively and needs no `preventDefault()`: the bar stays pending until
 *   the promise settles, then finalizes on resolution or bounces back on rejection.
 * @event lr-deny-request - `detail: { waitUntil }`, the same resolver `lr-approve-request` carries and no other data,
 *   matching `<lr-tool-approval-dialog>`'s `lr-deny-request`. Cancelable, same `pendingAction` mechanism as `lr-approve-request`.
 * @event lr-decision-settled - `detail: { decision }`. Emitted after the decided `[part="status"]`
 *   has rendered and its live-region announcement has been made, on every path that reaches a
 *   decision, including a host writing `.decision` directly. Non-cancelable: the decision is already
 *   final. A host that replaces the bar with its own result UI can do it on this event without
 *   awaiting `updateComplete` itself.
 * @csspart base - The root (`role="group"`).
 * @csspart heading - The heading.
 * @csspart tool-name - The tool-name span within the heading. Only rendered when `heading` is unset.
 * @csspart body - The default-slot wrapper.
 * @csspart args - The `lr-details` + `lr-json-viewer` wrapper. Only rendered when `args` is
 *   defined.
 * @csspart footer - The action row.
 * @csspart deny-button - The built-in Deny `<lr-button>`. Named identically to the dialog's part.
 * @csspart deny-button-base - Forwarded from the internal Deny `<lr-button>`'s same-node `base`
 *   and `button` wrapper aliases.
 * @csspart deny-button-label - Forwarded from the internal Deny `<lr-button>`'s own `label` part.
 * @csspart deny-button-start - Forwarded from the internal Deny `<lr-button>`'s own `start` part.
 * @csspart deny-button-end - Forwarded from the internal Deny `<lr-button>`'s own `end` part.
 * @csspart deny-button-spinner - Forwarded from the internal Deny `<lr-button>`'s own `spinner`
 *   part, present only while `pendingAction` is `'deny'`.
 * @csspart approve-button - The built-in Approve `<lr-button>`. Named identically to the dialog's
 *   part.
 * @csspart approve-button-base - Forwarded from the internal Approve `<lr-button>`'s same-node
 *   `base` and `button` wrapper aliases.
 * @csspart approve-button-label - Forwarded from the internal Approve `<lr-button>`'s own `label`
 *   part.
 * @csspart approve-button-start - Forwarded from the internal Approve `<lr-button>`'s own `start`
 *   part.
 * @csspart approve-button-end - Forwarded from the internal Approve `<lr-button>`'s own `end` part.
 * @csspart approve-button-spinner - Forwarded from the internal Approve `<lr-button>`'s own
 *   `spinner` part, present only while `pendingAction` is `'approve'`.
 * @csspart approve-disabled-reason - Visible explanation for why Approve is disabled, linked to
 *   `[part="approve-button"]` via `aria-describedby`.
 * @csspart status - The decided-state text. Always present in the DOM (`tabindex="-1"`) so focus has
 *   a stable, synchronous landing spot on activation.
 * @cssprop [--lr-confirm-bar-border-color=var(--lr-color-border-subtle)] - Frame border color. Defaults to `var(--lr-color-danger)` in the danger variant.
 * @cssprop [--lr-confirm-bar-radius=var(--lr-radius)] - Frame corner radius.
 * @cssprop [--lr-confirm-bar-heading-font-size=inherit] - Heading font size.
 * @cssprop [--lr-confirm-bar-heading-font-weight=var(--lr-font-weight-semibold)] - Heading font weight.
 * @cssprop [--lr-confirm-bar-justify=flex-end (footer) | normal (compact row)] - `justify-content` of the
 *   buttons in `[part='footer']`, and of the whole row while `size` is `s` or smaller. In a narrow bar
 *   the buttons fill the footer instead.
 * @cssprop [--lr-confirm-bar-bg=var(--lr-color-surface)] - Resting background of `[part='base']`.
 * `frame="plain"` still paints transparent.
 * @cssprop [--lr-confirm-bar-compact-padding=var(--lr-space-s)] - Padding of `[part='base']` while
 * `size` is `s` or smaller. Accepts any padding shorthand. Overridden entirely by `frame="plain"`.
 * @cssprop [--lr-confirm-bar-compact-gap=var(--lr-space-s)] - Gap between the row's items while
 * `size` is `s` or smaller.
 * @cssprop [--lr-confirm-bar-compact-inline-size=auto] - Inline size of `[part='base']` while `size` is
 *   `s` or smaller; `100%` fills a host that is wider than its content.
 * @cssprop --lr-decision-positive-color - Shared approved status color.
 * @cssprop --lr-decision-negative-color - Shared denied status color.
 * @cssprop [--lr-confirm-bar-approved-color=var(--lr-color-success)] - `[part='status']` text/icon
 * color once `decision` is `'approved'`.
 * @cssprop [--lr-confirm-bar-denied-color=var(--lr-color-danger)] - `[part='status']` text/icon
 * color once `decision` is `'denied'`.
 * @status stable
 * @since 4.0.0
 */
export class LyraConfirmBar extends LyraElement<LyraConfirmBarEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    approve: LYRA_DEFAULT_approve,
    confirmApproved: LYRA_DEFAULT_confirmApproved,
    confirmApprovedAnnounce: LYRA_DEFAULT_confirmApprovedAnnounce,
    confirmDenied: LYRA_DEFAULT_confirmDenied,
    confirmDeniedAnnounce: LYRA_DEFAULT_confirmDeniedAnnounce,
    deny: LYRA_DEFAULT_deny,
    toolApprovalArgsLabel: LYRA_DEFAULT_toolApprovalArgsLabel,
    toolApprovalGenericTool: LYRA_DEFAULT_toolApprovalGenericTool,
    toolApprovalHeading: LYRA_DEFAULT_toolApprovalHeading,
    toolTimelineLoadError: LYRA_DEFAULT_toolTimelineLoadError,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private emitApproveRequest(detail: LyraConfirmBarEventMap['lr-approve-request']['detail']): CustomEvent {
    const request = this.emit('lr-approve-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  private emitDenyRequest(detail: LyraConfirmBarEventMap['lr-deny-request']['detail']): CustomEvent {
    const request = this.emit('lr-deny-request', Object.freeze(detail), { cancelable: true });
    return request;
  }

  static override styles = [LyraElement.styles, approvalArgumentsStyles, styles];

  /** Drives the default heading through the existing dialog keys. */
  @property({ attribute: 'tool-name', converter: declaredDefaultConverter('') }) toolName = '';

  /** Free-form heading override for non-tool proposals. Wins over `toolName` when set. */
  @property({ converter: declaredDefaultConverter('') }) heading = '';

  /** Semantic level of `[part="heading"]`. The default `none` keeps it a plain label of the
   *  `role="group"`; `1`–`6` also exposes it to heading navigation at that level. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('none') }) headingLevel: LyraHeadingLevel = 'none';

  /** Shown read-only inside a collapsed `lr-details` + `lr-json-viewer` when defined, or as plain
   *  text when the viewer cannot be loaded. Approve waits until they can be shown. */
  @property({ attribute: false }) args: unknown = undefined;

  private _decision: ConfirmBarDecision = null;
  private _pending: ApprovalAction | null = null;
  private focusHandedOff = false;
  /** The proposal the rendered buttons ask about. */
  private shownProposal?: ApprovalProposal;
  /** Counts replaced proposals. Each gets new buttons, so a press begun on the old ones ends nowhere. */
  private proposalRevision = 0;
  private restartFocus = false;
  private readonly approval = new ApprovalRequestController<ApprovalAction>(this, {
    tag: 'confirm-bar',
    pending: () => this.pendingAction,
    setPending: action => { this.pendingAction = action; },
    canRequest: () => !this.disabled && this.decision == null,
    stillOpen: () => this.decision == null,
    unchanged: () => this.proposalUnchanged,
    onDecide: (action) => {
      if (this.isConnected) {
        const pending = this.pendingAction;
        this.focusHandedOff = true;
        this.handOffDecidedFocus();
        // Returning focus can replace the proposal or settle it, even after waitUntil.
        if (!this.proposalUnchanged || this.decision != null || this.pendingAction !== pending) {
          this.focusHandedOff = false;
          return;
        }
      }
      this.decision = action === 'approve' ? 'approved' : 'denied';
    },
    onVeto: () => this.statusEl?.focus(),
    onBounce: action => this.returnFocusAfterBounce(action),
  });

  /** Decided state. Set by the component on activation *and* host-writable (an externally-resolved
   *  decision -- timeout, another reviewer -- renders identically and emits no `lr-approve-request`/`lr-deny-request`
   *  of its own; the settled notification still fires, because the status really did render). */
  @property({ reflect: true, converter: CONFIRM_BAR_DECISION })
  get decision(): ConfirmBarDecision { return this._decision; }
  set decision(value: ConfirmBarDecision) {
    const previous = this._decision;
    this._decision = CONFIRM_BAR_DECISION.normalizeReflected(this, 'decision', value) ?? null;
    this.approval.markWrite();
    this.requestUpdate('decision', previous);
  }

  /** Which action is awaiting host resolution, while an lr-approve-request/lr-deny-request listener has called
   *  preventDefault(). Host-writable: set back to null to bounce back to the undecided state (e.g.
   *  on failure, so the user can retry), or set `decision` to finalize. */
  @property({ attribute: 'pending-action', reflect: true, converter: CONFIRM_BAR_PENDING_ACTION })
  get pendingAction(): ApprovalAction | null { return this._pending; }
  set pendingAction(value: ApprovalAction | null) {
    const previous = this._pending;
    this._pending = CONFIRM_BAR_PENDING_ACTION.normalizeReflected(this, 'pending-action', value) ?? null;
    this.approval.pendingChanged(previous, this._pending);
    this.requestUpdate('pendingAction', previous);
  }

  /** Disables both Deny and Approve and makes `decide()` a no-op, without discarding any
   *  in-flight `decision`/`pendingAction` state. Distinct from `pendingAction`, which marks one
   *  specific action as awaiting the host (`loading` on the activated button and `disabled` on
   *  the other), while `disabled` blocks both regardless of `pendingAction`. Reflects as an attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Disables only the Approve button while leaving Deny, `escape-denies`, and focus management
   *  available. Useful when a prerequisite check must pass before approval is allowed. */
  @property({ type: Boolean, reflect: true, attribute: 'approve-disabled' }) approveDisabled = false;

  /** Optional visible explanation shown while `approveDisabled` is true and undecided (overridden
   *  by the `approve-disabled-reason` slot), linked to the Approve button via `aria-describedby`. */
  @property({ attribute: 'approve-disabled-reason' }) approveDisabledReason: string | null = '';

  /** Fill treatment of the Deny button. */
  @property({ attribute: 'deny-appearance', converter: declaredDefaultConverter<ButtonAppearance>('outlined') })
  denyAppearance: ButtonAppearance = 'outlined';

  /** Fill treatment of the Approve button. */
  @property({ attribute: 'approve-appearance', converter: declaredDefaultConverter<ButtonAppearance>('accent') })
  approveAppearance: ButtonAppearance = 'accent';

  /** Token-mapped emphasis for destructive proposals.
   *  @default 'neutral' */
  @property({ reflect: true, converter: CONFIRM_BAR_VARIANT })
  variant: ConfirmBarVariant = 'neutral';

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) collapses the bar from a
   * stacked `display: block` card to a single tightly-padded inline row, for a confirmation that has
   * to live inside an existing container -- a table cell, a card's action row, a toolbar. The host
   * becomes `inline-flex`, and the narrow-allocation `@container` treatment is switched off (a dense
   * bar is *expected* to be narrow, so stretching the buttons to fill would be exactly wrong). `m`
   * (the default) and larger keep the stacked card. Purely a density/layout knob -- same convention
   * as `<lr-agent-run>`'s `size`: the border, corner radius and background stay, so use
   * `frame="plain"` to drop the chrome. Retune the density through
   * `--lr-confirm-bar-compact-padding`/`-gap`. Everything else -- the event shapes, the
   * focus-to-`[part='status']`-before-unmount contract, `role="group"` and its heading label --
   * is unchanged.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled, padded box. `'plain'` removes the border, background, padding and
   *  corner radius, so a bar nested inside a host container that already draws a border (a table
   *  cell, an `<lr-result-card>` action row) doesn't double it. `plain` wins over the dense `size`
   *  tier when both are set -- there is no padding left to tighten. The Deny/Approve `<lr-button>`s keep
   *  their own border/background either way, so a chrome-less bar still has a visible interactive
   *  affordance.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  /** Opt-in focus-on-mount: moves focus into the bar after its own first render, once this
   *  element and (when present) the Deny `<lr-button>` have both completed it. Named after the
   *  native global attribute it stands in for -- the platform's own `autofocus` algorithm only
   *  fires for an element already in the document when it finishes parsing, never for one a host
   *  swaps in afterward (this bar's primary use, per the class doc), so this implements the same
   *  intent explicitly instead. Defaults to `false`: nothing here steals focus from a host that
   *  doesn't ask for it. */
  @property({ type: Boolean, reflect: true }) override autofocus = false;

  /** Opt-in: maps Escape on `[part="base"]` to the same outcome as clicking Deny. See the class
   *  doc for why this is scoped to this element's own base rather than `document`. A no-op while
   *  `disabled`, already decided, or `pendingAction`, exactly like clicking Deny itself. Defaults to
   *  `false` -- an unlabelled Escape denying a proposal is a real behavior change a host must
   *  choose explicitly. */
  @property({ type: Boolean, reflect: true, attribute: 'escape-denies' }) escapeDenies = false;

  /** Where focus goes once a decision lands, instead of parking on `[part="status"]`. Property-only
   *  (an element reference has no attribute form), and a thunk is accepted so the lookup happens at
   *  handoff time rather than at assignment time -- and, if that first lookup does not yet name a
   *  live control, is repeated once more after the host has had a chance to react (see
   *  `ConfirmBarReturnFocusTarget`). The motivating case is the one the class doc opens with: a
   *  host swaps a focused control out for this bar, and once the decision is made focus belongs
   *  back on that control (or on whatever replaced it), not on a status line the host is about to
   *  unmount -- and that replacement control is typically re-created asynchronously, after the
   *  decision has already landed. Unset (`null`) keeps the shipped behavior exactly. A named
   *  target that is missing, detached, `inert` or otherwise refuses focus falls back to
   *  `[part="status"]` rather than to `<body>`. */
  @property({ attribute: false }) returnFocusTo: ConfirmBarReturnFocusTarget = null;

  @query('[part="status"]') private statusEl?: HTMLElement;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;

  private readonly announcements = new AnnouncementSinkController(this);
  private readonly shownArguments = new ApprovalArguments(
    this, 'confirm-bar', () => this.localize('toolTimelineLoadError'),
    (message) => { announceVia(this.liveRegion, this.announcements, message); },
  );
  private readonly slotPresence = new SlotPresenceController(this);

  private readonly headingId = nextId('confirm-bar-heading');
  private readonly approveDisabledReasonId = nextId('confirm-bar-approve-disabled-reason');

  private get proposal(): ApprovalProposal {
    return { identity: [this.toolName, this.heading], args: this.args };
  }

  private get proposalUnchanged(): boolean {
    return this.shownProposal !== undefined && sameProposal(this.shownProposal, this.proposal);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this.args !== undefined) {
      const hasUndefined = this.renderRoot.querySelector(':not(:defined)') !== null;
      this.loadChildren();
      if (hasUndefined) this.requestUpdate();
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.focusHandedOff = false;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('decision')) {
      const handedOff = this.focusHandedOff;
      this.focusHandedOff = false;
      if (changed.get('decision') !== undefined && this.decision != null) {
        if (!handedOff && (this.pendingAction != null || shadowFocusTarget(this) !== null)) {
          this.handOffDecidedFocus();
        }
        if (this.pendingAction != null) this.pendingAction = null;
      }
    }
    // A replacement proposal must acquire its own approval.
    if (
      this.hasUpdated &&
      this.decision == null &&
      (changed.has('toolName') || changed.has('heading') || changed.has('args'))
    ) {
      const held = this.pendingAction != null;
      if (held) this.pendingAction = null;
      if (!this.proposalUnchanged) {
        this.proposalRevision += 1;
        const focused = shadowFocusTarget(this)?.getAttribute('part');
        this.restartFocus = focused === 'approve-button' || focused === 'deny-button' || (held && focused === 'status');
      }
    }
    if (changed.has('pendingAction') && this.pendingAction != null && this.decision == null) {
      const focused = shadowFocusTarget(this);
      if (focused !== null && focused !== this.statusEl) {
        this.statusEl?.focus();
      }
    }
    if (
      this.hasUpdated &&
      changed.has('approveDisabled') &&
      this.approveDisabled &&
      this.decision == null &&
      this.pendingAction == null
    ) {
      const approveEl = this.renderRoot.querySelector<HTMLElement>('[part="approve-button"]');
      if (approveEl && shadowFocusTarget(this) === approveEl) {
        const denyEl = this.renderRoot.querySelector<HTMLElement>('[part="deny-button"]');
        focusFirstAvailable([denyEl, this.statusEl]);
      }
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.autofocus) this.focusInitial();
  }

  /**
   * `autofocus`'s implementation: the Deny control when it's present and actually focusable, else
   * `[part="status"]` -- the same fallback `decide()` itself already leans on when Deny is
   * unavailable. Awaits this element's own first update (already true by the time `firstUpdated()`
   * calls this, but `updateComplete` also resolves once any update it scheduled settles) and, when
   * a Deny `<lr-button>` exists, its own first update too: whenever a host mounts this bar in place
   * of a control it just removed (the motivating case in the class doc), that button is brand new
   * and has not necessarily rendered its own focusable internals yet.
   */
  private focusInitial(): void {
    const initialDoc = this.ownerDocument;
    const initialActive = activeFocusFromHost(this);
    void this.updateComplete.then(async () => {
      if (!this.isConnected || !this.autofocus || this.ownerDocument !== initialDoc) return;
      const deny = this.renderRoot.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(
        '[part="deny-button"]',
      );
      try {
        await deny?.updateComplete;
      } catch {
        // Fall through to focusability check and status fallback.
      }
      if (!this.isConnected || !this.autofocus || this.ownerDocument !== initialDoc) return;
      const currentActive = activeFocusFromHost(this);
      if (
        currentActive !== initialActive &&
        currentActive !== null &&
        currentActive !== initialDoc.body &&
        currentActive !== initialDoc.documentElement &&
        !composedContains(this, currentActive)
      ) {
        return;
      }
      focusFirstAvailable([deny, this.statusEl]);
    }, () => undefined);
  }

  /** `escape-denies`'s implementation, bound to `[part="base"]` -- see the class doc for why this
   *  is not routed through `activateOverlay()`. Stops propagation only when Escape actually denied
   *  something: `decide()` is a no-op
   *  while `disabled`, already decided, or `pendingAction`, and swallowing Escape in that case would
   *  refuse to close an unrelated enclosing dialog for no reason. A held key denies once, not also the
   *  proposal that a host shows next. */
  private onBaseKeyDown = (event: KeyboardEvent): void => {
    if (!this.escapeDenies || event.key !== 'Escape' || shouldIgnoreActivationKey(event)) return;
    // An open popup inside the bar owns this Escape; expanded details disclosures do not.
    const path = event.composedPath();
    const hostIndex = path.indexOf(this);
    const detailsTag = tag('details');
    const inOpenPopup = (hostIndex >= 0 ? path.slice(0, hostIndex) : path).some(
      (node) =>
        isElementNode(node) &&
        node.hasAttribute('open') &&
        node.localName !== 'details' &&
        node.localName !== detailsTag,
    );
    if (inOpenPopup) return;
    const decisionBefore = this.decision;
    const pendingBefore = this.pendingAction;
    this.decide('denied');
    if (this.decision !== decisionBefore || this.pendingAction !== pendingBefore) {
      event.stopPropagation();
    }
  };

  private get argumentsHidden(): boolean {
    return this.args !== undefined && this.shownArguments.blocked(this.args);
  }

  private decide(next: 'approved' | 'denied'): void {
    if (next === 'approved' && (this.approveDisabled || this.argumentsHidden)) return;
    this.approval.request(approvalAction(next), waitUntil => next === 'approved'
      ? this.emitApproveRequest({args: this.args, waitUntil})
      : this.emitDenyRequest({waitUntil}));
  }

  /**
   * A rejection restores the bar, and focus is part of it: the handoff into the pending state
   * parked focus on `[part="status"]` because the activated button was about to become `disabled`,
   * so leaving it there would hand a retryable bar back to a keyboard user with focus on a static
   * line of text. `repairComposedFocus()` rather than an unconditional move: if focus has since
   * gone somewhere else entirely, it belongs to whatever the user is doing now. The button is only
   * focusable again once `loading`/`disabled` have actually come off it, hence the awaited update.
   */
  private returnFocusAfterBounce(action: ApprovalAction): void {
    void this.updateComplete.then(() => {
      if (!this.isConnected || this.decision != null || this.pendingAction != null) return;
      repairComposedFocus(this, () => {
        const target =
          action === 'approve' && this.approveDisabled
            ? this.renderRoot.querySelector<HTMLElement>('[part="deny-button"]')
            : this.renderRoot.querySelector<HTMLElement>(`[part="${action}-button"]`);
        return target ?? this.statusEl ?? null;
      });
    });
  }

  /** The focused button belonged to the replaced question. Deny, the safe answer, takes the focus. */
  private async focusReplacedQuestion(): Promise<void> {
    const deny = this.renderRoot.querySelector<LyraButton>('[part="deny-button"]');
    this.statusEl?.focus();
    await deny?.updateComplete;
    if (this.isConnected && shadowFocusTarget(this) === this.statusEl) focusFirstAvailable([deny, this.statusEl]);
  }

  /** Resolves `returnFocusTo`, which may be a thunk, at the moment focus is actually handed over. */
  private resolvedReturnFocusTarget(): HTMLElement | null {
    const target = this.returnFocusTo;
    if (typeof target !== 'function') return target;
    try {
      return target();
    } catch {
      return null;
    }
  }

  // Focus the status when the opener is unavailable. A callback can find an opener
  // recreated by the host after the decision.
  private handOffDecidedFocus(): void {
    const target = this.resolvedReturnFocusTarget();
    if (target && focusFirstAvailable([target])) return;
    focusFirstAvailable([this.statusEl]);
    if (typeof this.returnFocusTo === 'function' && this.statusEl) {
      deferComposedFocusRepair(this, this.statusEl, () => this.resolvedReturnFocusTarget());
    }
  }

  private loadChildren(): void {
    this.shownArguments.sync(this.args, this.isConnected && this.args !== undefined);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.shownProposal = this.proposal;
    this.loadChildren();
    if (this.restartFocus) {
      this.restartFocus = false;
      void this.focusReplacedQuestion();
    }
    const decision = this.decision;
    if (changed.has('decision') && changed.get('decision') !== undefined && decision != null) {
      const key = decision === 'approved' ? 'confirmApprovedAnnounce' : 'confirmDeniedAnnounce';
      announceVia(this.liveRegion, this.announcements, this.localize(key));
      // A listener can remove the bar as soon as settlement fires.
      this.emit('lr-decision-settled', { decision });
    }
  }

  private renderHeading(): TemplateResult {
    const heading = normalizeLabel(this.heading);
    if (heading) return html`${heading}`;
    const toolName = normalizeLabel(this.toolName) ?? this.localize('toolApprovalGenericTool');
    const template = this.localize('toolApprovalHeading');
    const pieces = resolveLocalizedParts(template, (marker) =>
      this.localize('toolApprovalHeading', undefined, { tool: marker }),
    );
    return html`${pieces.map((piece, index) =>
      index < pieces.length - 1
        ? html`${piece}<span part="tool-name" dir="auto">${toolName}</span>`
        : piece,
    )}`;
  }

  private statusText(): string {
    return this.decision === 'approved' ? this.localize('confirmApproved') : this.localize('confirmDenied');
  }

  private stopNestedLifecycle(event: Event): void {
    event.stopPropagation();
  }

  override render(): TemplateResult {
    const decided = this.decision != null;
    const hostLabel = hostAriaLabel(this);
    const headingLevel = resolveHeadingLevel(this.headingLevel, 'none');
    const hasReasonSlot = this.slotPresence.has('approve-disabled-reason');
    const hasApproveDisabledReason = hasReasonSlot || Boolean(normalizeLabel(this.approveDisabledReason));
    const showApproveDisabledReason = !decided && this.approveDisabled && hasApproveDisabledReason;
    return html`<div
        part="base"
        role="group"
        aria-label=${hostLabel ?? nothing}
        aria-labelledby=${hostLabel === null ? this.headingId : nothing}
        @keydown=${this.onBaseKeyDown}
        ><div
          part="heading"
          id=${this.headingId}
          role=${headingLevel ? 'heading' : nothing}
          aria-level=${headingLevel ?? nothing}
        >${this.renderHeading()}</div
        ><div part="body" ?hidden=${!this.slotPresence.has('')}><slot></slot></div
        >${this.args !== undefined
          ? html`<lr-details .strings=${this.strings} part="args" summary=${this.localize('toolApprovalArgsLabel')}
              @lr-toggle=${this.stopNestedLifecycle}
              @lr-show=${this.stopNestedLifecycle}
              @lr-after-show=${this.stopNestedLifecycle}
              @lr-hide=${this.stopNestedLifecycle}
              @lr-after-hide=${this.stopNestedLifecycle}
              ><lr-json-viewer .strings=${this.strings}
                .data=${this.args}
                @lr-copy=${this.stopNestedLifecycle}
                @lr-error=${this.stopNestedLifecycle}
                @lr-copy-error=${this.stopNestedLifecycle}
                @lr-search-change=${this.stopNestedLifecycle}
              ></lr-json-viewer
              >${this.shownArguments.render(this.args, this.localize('toolApprovalArgsLabel'))}</lr-details>`
          : nothing
        }<div part="footer" ?hidden=${decided && !this.slotPresence.has('footer')}
          ><slot name="footer"></slot
          >${decided
            ? nothing
            : keyed(this.proposalRevision, html`${renderDenyAction({
                  label: this.localize('deny'), loading: this.pendingAction === 'deny',
                  disabled: this.disabled || this.pendingAction === 'approve',
                  appearance: this.denyAppearance,
                  strings: this.strings,
                  onClick: () => this.decide('denied'),
                })
                }<lr-button
                  .strings=${this.strings}
                  part="approve-button"
                  variant=${this.variant === 'danger' ? 'danger' : 'brand'}
                  appearance=${this.approveAppearance ?? nothing}
                  type="button"
                  aria-describedby=${showApproveDisabledReason ? this.approveDisabledReasonId : nothing}
                  ?loading=${this.pendingAction === 'approve'}
                  ?disabled=${this.disabled || this.approveDisabled || this.argumentsHidden || this.pendingAction === 'deny'}
                  exportparts="base:approve-button-base, button:approve-button-base, label:approve-button-label, start:approve-button-start, end:approve-button-end, spinner:approve-button-spinner"
                  @keydown=${preventHeldPress}
                  @click=${() => this.decide('approved')}
                >${this.localize('approve')}</lr-button>`)
        }</div
        ><div
          part="approve-disabled-reason"
          id=${this.approveDisabledReasonId}
          ?hidden=${!showApproveDisabledReason}
        >${hasReasonSlot ? nothing : this.approveDisabledReason}<slot name="approve-disabled-reason"></slot></div
        ><div part="status" tabindex="-1"
          >${decided
            ? html`${this.decision === 'approved' ? statusSuccessIcon() : statusErrorIcon()}<span>${this.statusText()}</span>`
            : nothing
        }</div
        ><lr-live-region mode="polite"></lr-live-region
      ></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-confirm-bar': LyraConfirmBar;
  }
}
