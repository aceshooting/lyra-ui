export type {} from '../../forms/button/button.class.js';
import type { LyraButton } from '../../forms/button/button.class.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { styles } from './permission-grant.styles.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { focusFirstAvailable } from '../../../internal/focus-navigation.js';
import { preventHeldPress } from '../../../internal/key-guards.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_approvalQueuePending, LYRA_DEFAULT_confirmApproved, LYRA_DEFAULT_confirmDenied, LYRA_DEFAULT_deny, LYRA_DEFAULT_permissionGrantAllowOnce, LYRA_DEFAULT_permissionGrantAllowSession, LYRA_DEFAULT_permissionGrantLabel, LYRA_DEFAULT_permissionGrantScopeLabel } from '../../../internal/default-strings/agent-tools.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** `granted` is an alias of the shared `approved` spelling. */
export type PermissionGrantStatus = 'pending' | 'approved' | 'granted' | 'denied';
export type PermissionGrantDecision = 'allow-once' | 'allow-session' | 'deny';

export interface LyraPermissionGrantEventMap {
  'lr-permission-decision': CustomEvent<{ requestId: string; decision: PermissionGrantDecision }>;
}

/** What the pressed button asked about. */
type RenderedGrant = Pick<LyraPermissionGrant, 'scope' | 'label' | 'description'>;

const PERMISSION_GRANT_STATUS = literalSetConverter<PermissionGrantStatus>(
  ['pending', 'approved', 'granted', 'denied'],
  'pending',
);

const DECISION_LABEL_KEY: Record<PermissionGrantDecision, string> = {
  'allow-once': 'permissionGrantAllowOnce',
  'allow-session': 'permissionGrantAllowSession',
  deny: 'deny',
};

/**
 * `<lr-permission-grant>` — a provider-neutral view of one permission request with explicit
 * allow-once, allow-for-session, and deny request events. The host validates the visible scope,
 * authorizes the action, and persists any decision. This component has no network or persistence
 * behavior and does not infer permission from the request text.
 * When the host settles the request, focus on a decision button moves to the `status` text. When it
 * replaces the request, a press begun on the old one decides nothing and focus moves to Deny.
 *
 * @customElement lr-permission-grant
 * @event lr-permission-decision - A permission decision was requested. `detail: { requestId,
 *   decision }`. The host owns authorization and the controlled `status` value. Not cancelable,
 *   because the event is itself the request: a click changes no state. A host refuses or defers a
 *   decision by leaving `status` at `pending`, and settles it by assigning `status`.
 * @csspart base - The labelled `role="group"` request panel.
 * @cssprop [--lr-panel-frame-bg=var(--lr-color-surface)] - Fill of `[part='base']`. Shared by every
 *   group panel of this family, so one declaration retunes them together.
 * @cssprop [--lr-panel-frame-border-color=var(--lr-color-border)] - Border colour of `[part='base']`.
 * @cssprop [--lr-panel-frame-radius=var(--lr-radius-xs)] - Corner radius of `[part='base']`.
 * @cssprop [--lr-panel-frame-padding=var(--lr-space-s)] - Padding of `[part='base']`.
 * @cssprop --lr-decision-legend-font-size - Font size of the decision panel legend.
 * @cssprop --lr-decision-positive-color - Text color of a positive status.
 * @cssprop --lr-decision-negative-color - Text color of a negative status.
 * @csspart legend - The visible request label.
 * @csspart description - The host-supplied request description.
 * @csspart scope-label - The localized scope label.
 * @csspart scope - The host-supplied requested scope.
 * @csspart scope-row - The row grouping the scope label and requested scope text.
 * @csspart status - The localized controlled request status (`tabindex="-1"`).
 * @csspart actions - The decision button group, rendered only while pending.
 * @csspart decision - One decision `<lr-button>`, themed through the shared `--lr-button-*` tokens.
 * @csspart decision-base - The decision button's internal control (forwarded from `<lr-button>`).
 * @csspart decision-label - The decision button's label wrapper (forwarded from `<lr-button>`).
 * @status stable
 * @since 22.0.0
 */
export class LyraPermissionGrant extends LyraElement<LyraPermissionGrantEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    approvalQueuePending: LYRA_DEFAULT_approvalQueuePending,
    confirmApproved: LYRA_DEFAULT_confirmApproved,
    confirmDenied: LYRA_DEFAULT_confirmDenied,
    deny: LYRA_DEFAULT_deny,
    permissionGrantAllowOnce: LYRA_DEFAULT_permissionGrantAllowOnce,
    permissionGrantAllowSession: LYRA_DEFAULT_permissionGrantAllowSession,
    permissionGrantLabel: LYRA_DEFAULT_permissionGrantLabel,
    permissionGrantScopeLabel: LYRA_DEFAULT_permissionGrantScopeLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Stable identity supplied by the host. Decision events are suppressed for blank identities. */
  @property({ attribute: 'request-id', converter: declaredDefaultConverter('') }) requestId = '';
  /** Visible request label; defaults to the localized generic permission-request label. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Host-supplied explanation of the requested operation. */
  @property({ converter: declaredDefaultConverter('') }) description = '';
  /** Host-supplied scope that must be validated by the host before authorization. */
  @property({ converter: declaredDefaultConverter('') }) scope = '';
  private statusValue: PermissionGrantStatus = 'pending';

  /** Controlled host-owned status; an unknown value reads as `pending`. */
  @property({ converter: PERMISSION_GRANT_STATUS })
  get status(): PermissionGrantStatus {
    return this.statusValue;
  }
  set status(next: PermissionGrantStatus) {
    const old = this.statusValue;
    this.statusValue = PERMISSION_GRANT_STATUS.normalize(next);
    this.requestUpdate('status', old);
  }
  /** Disables every available decision action. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled, padded panel; `'plain'` removes the border, fill, padding and
   *  corner radius, so a panel nested in a container that already draws a border (a transcript
   *  bubble, a card) does not double it.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  private dispatchingDecision = false;
  private moveDecisionFocusToStatus = false;
  /** Another request gets new buttons, so a press begun on the old ones ends nowhere. */
  private requestRevision = 0;
  private restartFocus = false;

  @query('[part="status"]') private statusEl?: HTMLElement;

  override disconnectedCallback(): void {
    this.moveDecisionFocusToStatus = false;
    this.restartFocus = false;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Move focus off a decision button when the actions unmount or become disabled.
    const focused = Boolean(shadowFocusTarget(this)?.matches('[part~="decision"]'));
    this.moveDecisionFocusToStatus = focused &&
      (this.status !== 'pending' || this.disabled || this.identifiedRequestId === null);
    if (this.hasUpdated && ['requestId', 'scope', 'label', 'description'].some((name) => changed.has(name))) {
      this.requestRevision += 1;
      this.restartFocus = focused && !this.moveDecisionFocusToStatus;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const shouldMoveFocus = this.moveDecisionFocusToStatus;
    this.moveDecisionFocusToStatus = false;
    if (shouldMoveFocus) focusFirstAvailable([this.statusEl]);
    if (this.restartFocus) {
      this.restartFocus = false;
      void this.focusReplacedRequest();
    }
  }

  /** The focused button belonged to the replaced request. Deny, the safe answer, takes the focus. */
  private async focusReplacedRequest(): Promise<void> {
    const deny = this.renderRoot.querySelector<LyraButton>('[data-decision="deny"]');
    this.statusEl?.focus();
    await deny?.updateComplete;
    if (this.isConnected && shadowFocusTarget(this) === this.statusEl) focusFirstAvailable([deny, this.statusEl]);
  }

  private get identifiedRequestId(): string | null {
    return typeof this.requestId === 'string' && this.requestId.trim().length > 0
      ? this.requestId
      : null;
  }

  private requestDecision(renderedRequestId: string, rendered: RenderedGrant, decision: PermissionGrantDecision): void {
    if (
      this.disabled ||
      this.status !== 'pending' ||
      this.identifiedRequestId !== renderedRequestId ||
      this.scope !== rendered.scope ||
      this.label !== rendered.label ||
      this.description !== rendered.description ||
      this.dispatchingDecision
    ) return;
    this.dispatchingDecision = true;
    try {
      this.emit('lr-permission-decision', { requestId: renderedRequestId, decision });
    } finally {
      this.dispatchingDecision = false;
    }
  }

  override render(): TemplateResult {
    const visibleLabel = this.label == null ? this.localize('permissionGrantLabel') : this.label;
    const hostLabel = hostAriaLabel(this);
    // The legend names the group; a blank legend with no host name falls back to the localized default.
    const groupName = normalizeLabel(hostLabel) ?? (normalizeLabel(visibleLabel) === undefined ? this.localize('permissionGrantLabel') : undefined);
    const rendered: RenderedGrant = { scope: this.scope, label: this.label, description: this.description };
    const status = this.status;
    const statusLabel = status === 'approved' || status === 'granted'
      ? this.localize('confirmApproved')
      : status === 'denied'
        ? this.localize('confirmDenied')
        : this.localize('approvalQueuePending');
    const pending = this.status === 'pending';
    const requestId = this.identifiedRequestId;
    const identified = requestId !== null;
    return html`
      <div part="base" role="group"
        aria-label=${groupName ?? nothing}
        aria-labelledby=${groupName === undefined ? 'legend' : nothing}>
        <div part="legend" id="legend">${visibleLabel}</div>
        ${this.description ? html`<p part="description">${this.description}</p>` : nothing}
        <div part="scope-row">
          <span part="scope-label">${this.localize('permissionGrantScopeLabel')}</span>
          <span part="scope" dir="ltr">${this.scope}</span>
        </div>
        <p part="status" tabindex="-1" data-status=${status}>${statusLabel}</p>
        ${pending
          ? html`<div part="actions" @keydown=${preventHeldPress}>
              ${keyed(this.requestRevision, (['allow-once', 'allow-session', 'deny'] as const).map((decision) => html`
                <lr-button
                  .strings=${this.strings}
                  part="decision"
                  variant="neutral"
                  appearance="outlined"
                  type="button"
                  exportparts="base:decision-base, label:decision-label"
                  data-decision=${decision}
                  ?disabled=${this.disabled || !identified}
                  @click=${() => {
                    if (requestId !== null) this.requestDecision(requestId, rendered, decision);
                  }}
                >${this.localize(DECISION_LABEL_KEY[decision])}</lr-button>
              `))}
            </div>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-permission-grant': LyraPermissionGrant;
  }
}
