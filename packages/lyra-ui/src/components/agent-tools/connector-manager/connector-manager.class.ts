export type {} from '../../forms/button/button.class.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { contextualActionName, normalizeLabel } from '../../../internal/accessible-name.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isolateText } from '../../../internal/bidi.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { styles } from './connector-manager.styles.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_connectorManagerConnect, LYRA_DEFAULT_connectorManagerConnectFor, LYRA_DEFAULT_connectorManagerDisconnect, LYRA_DEFAULT_connectorManagerDisconnectFor, LYRA_DEFAULT_connectorManagerEmpty, LYRA_DEFAULT_connectorManagerKindConnector, LYRA_DEFAULT_connectorManagerKindMcp, LYRA_DEFAULT_connectorManagerLabel, LYRA_DEFAULT_connectorManagerLimit, LYRA_DEFAULT_connectorManagerRetryFor, LYRA_DEFAULT_connectorManagerStatusConnected, LYRA_DEFAULT_connectorManagerStatusConnecting, LYRA_DEFAULT_connectorManagerStatusDisconnected } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_connectorManagerStatusChanged, LYRA_DEFAULT_retry, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusUnknown } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type AgentConnectorKind = 'mcp' | 'connector';
export type AgentConnectorStatus = 'disconnected' | 'connecting' | 'connected' | 'error';
export type ConnectorAction = 'connect' | 'disconnect' | 'retry';

/** Host-owned connector metadata. `error`, when present, is already localized host text. */
export interface AgentConnector {
  id: string;
  name: string;
  description?: string;
  kind: AgentConnectorKind;
  status: AgentConnectorStatus;
  error?: string;
}

/** A rendered row: a foreign `status` becomes `'unknown'` and a foreign `kind` is dropped, so a
 * record from a newer server stays visible instead of vanishing. */
type NormalizedConnector = Omit<AgentConnector, 'kind' | 'status'> & {
  kind?: AgentConnectorKind;
  status: AgentConnectorStatus | 'unknown';
};

function admittedId(row: AgentConnector): string | undefined {
  return typeof row.name === 'string' ? row.id : undefined;
}

/** The name spoken for a connector: its visible name, or its id when that name is blank. */
function connectorName(connector: NormalizedConnector): string {
  return normalizeLabel(connector.name) ?? connector.id;
}

const normalizedByAdmitted = new WeakMap<readonly AgentConnector[], NormalizedConnector[]>();

function normalizeConnector(row: AgentConnector): NormalizedConnector {
  const { kind, status, ...rest } = row;
  return {
    ...rest,
    ...(KINDS.includes(kind) ? { kind } : {}),
    status: STATUSES.includes(status) ? status : 'unknown',
  };
}

export interface LyraConnectorManagerEventMap {
  'lr-connector-action': CustomEvent<{ connectorId: string; action: ConnectorAction }>;
}

const MAX_RENDERED_CONNECTORS = 100;
const KINDS: readonly AgentConnectorKind[] = ['mcp', 'connector'];
const STATUSES: readonly AgentConnectorStatus[] = ['disconnected', 'connecting', 'connected', 'error'];
const KIND_LABEL_KEY: Record<AgentConnectorKind, string> = {
  mcp: 'connectorManagerKindMcp',
  connector: 'connectorManagerKindConnector',
};
const STATUS_LABEL_KEY: Record<NormalizedConnector['status'], string> = {
  disconnected: 'connectorManagerStatusDisconnected',
  connecting: 'connectorManagerStatusConnecting',
  connected: 'connectorManagerStatusConnected',
  error: 'statusError',
  unknown: 'statusUnknown',
};
const ACTION_LABEL_KEY: Record<ConnectorAction, string> = {
  connect: 'connectorManagerConnect',
  disconnect: 'connectorManagerDisconnect',
  retry: 'retry',
};
const ACTION_ACCESSIBLE_LABEL_KEY: Record<ConnectorAction, string> = {
  connect: 'connectorManagerConnectFor',
  disconnect: 'connectorManagerDisconnectFor',
  retry: 'connectorManagerRetryFor',
};

/**
 * `<lr-connector-manager>` — a controlled, provider-neutral connector list. It emits explicit
 * connect/disconnect/retry requests and never reads credentials, starts a server, or performs
 * network work. A `connecting` record has no action until the host supplies a new status. Error
 * text is caller data that the host has already localized. A row whose `status` is outside the
 * known set still renders, as a neutral localized "Unknown" status with no action, and a foreign
 * `kind` omits `[part="kind"]`. Collections are detached snapshots;
 * blank ids are skipped, duplicate ids retain the first valid item, and at most 100 rows render.
 * Rows are keyed by id. An acted-on connector's status changes are announced, and focus on its
 * vanished action waits on its `status` until the next action appears. A host-driven loss on any
 * other existing connector (`connected` to `disconnected`, or into `error`) is announced with its name.
 * A blank `name` falls back to the connector `id`, shown isolated left-to-right in `name` and used
 * in action names and announcements.
 *
 * @customElement lr-connector-manager
 * @event lr-connector-action - A connector action was requested. `detail: { connectorId, action }`.
 *   Not cancelable, because the event is itself the request: a click changes no connector state. A
 *   host refuses an action by leaving that row's `status` unchanged in `connectors`.
 *   The host owns the operation and the controlled `connectors` array.
 * @csspart base - The labelled `role="group"` panel.
 * @cssprop [--lr-panel-frame-bg=var(--lr-color-surface)] - Fill of `[part='base']`. Shared by every
 *   group panel of this family, so one declaration retunes them together.
 * @cssprop [--lr-panel-frame-border-color=var(--lr-color-border)] - Border colour of `[part='base']`.
 * @cssprop [--lr-panel-frame-radius=var(--lr-radius-xs)] - Corner radius of `[part='base']`.
 * @cssprop [--lr-panel-frame-padding=var(--lr-space-s)] - Padding of `[part='base']`.
 * @cssprop --lr-decision-legend-font-size - Font size of the decision panel legend.
 * @cssprop --lr-decision-positive-color - Text color of a positive status.
 * @cssprop --lr-decision-negative-color - Text color of a negative status.
 * @csspart legend - The visible component label.
 * @csspart list - The connector rows.
 * @csspart connector - One connector row, keyed by `data-connector-id`.
 * @csspart connector-controls - The action area for one connector row.
 * @csspart connector-copy - Connector name, kind and description.
 * @csspart name - The host-supplied connector name.
 * @csspart kind - The localized connector kind.
 * @csspart description - Optional host-supplied description.
 * @csspart status - The localized controlled connection status (`tabindex="-1"`).
 * @csspart error - Optional host-localized error text.
 * @csspart action - The action `<lr-button>`, themed through the shared `--lr-button-*` tokens.
 * @csspart action-base - The action button's internal control (forwarded from `<lr-button>`).
 * @csspart action-label - The action button's label wrapper (forwarded from `<lr-button>`).
 * @csspart empty - The empty state.
 * @csspart limit - Localized notice shown when more than 100 valid connectors are supplied.
 * @status stable
 * @since 22.0.0
 */
export class LyraConnectorManager extends LyraElement<LyraConnectorManagerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    connectorManagerConnect: LYRA_DEFAULT_connectorManagerConnect,
    connectorManagerConnectFor: LYRA_DEFAULT_connectorManagerConnectFor,
    connectorManagerDisconnect: LYRA_DEFAULT_connectorManagerDisconnect,
    connectorManagerDisconnectFor: LYRA_DEFAULT_connectorManagerDisconnectFor,
    connectorManagerEmpty: LYRA_DEFAULT_connectorManagerEmpty,
    connectorManagerKindConnector: LYRA_DEFAULT_connectorManagerKindConnector,
    connectorManagerKindMcp: LYRA_DEFAULT_connectorManagerKindMcp,
    connectorManagerLabel: LYRA_DEFAULT_connectorManagerLabel,
    connectorManagerLimit: LYRA_DEFAULT_connectorManagerLimit,
    connectorManagerRetryFor: LYRA_DEFAULT_connectorManagerRetryFor,
    connectorManagerStatusChanged: LYRA_DEFAULT_connectorManagerStatusChanged,
    connectorManagerStatusConnected: LYRA_DEFAULT_connectorManagerStatusConnected,
    connectorManagerStatusConnecting: LYRA_DEFAULT_connectorManagerStatusConnecting,
    connectorManagerStatusDisconnected: LYRA_DEFAULT_connectorManagerStatusDisconnected,
    retry: LYRA_DEFAULT_retry,
    statusError: LYRA_DEFAULT_statusError,
    statusUnknown: LYRA_DEFAULT_statusUnknown,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['connectors']);

  static override styles = [LyraElement.styles, styles];

  /** Ordered host-owned connector records. The component never mutates this collection. */
  @property({ attribute: false }) connectors: readonly AgentConnector[] = [];
  /** Accessible group name and visible legend. */
  @property() label?: string;
  /** Disables every available connector action. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  private _frame: LyraFrame = 'card';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled, padded panel; `'plain'` removes the border, fill, padding and
   *  corner radius, so a panel nested in a container that already draws a border (a transcript
   *  bubble, a card) does not double it.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(next: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', next);
    const previous = this._frame;
    if (previous === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', previous);
  }

  constructor() {
    super();
    this.requestUpdate('frame', undefined);
  }

  private dispatchingAction = false;
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private actedConnectorId: string | null = null;
  private pendingAnnouncement = '';
  private hostAnnouncements: string[] = [];
  private focusedRowId: string | null = null;


  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.actedConnectorId = null;
    this.pendingAnnouncement = '';
    this.hostAnnouncements = [];
    this.focusedRowId = null;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
  }

  private rowPart(connectorId: string, part: 'status' | 'action'): HTMLElement | null {
    for (const row of this.renderRoot.querySelectorAll<HTMLElement>('[part~="connector"]')) {
      if (row.dataset['connectorId'] === connectorId) return row.querySelector<HTMLElement>(`[part~="${part}"]`);
    }
    return null;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated || !changed.has('connectors')) return;
    this.focusedRowId = shadowFocusTarget(this)?.closest<HTMLElement>('[part~="connector"]')?.dataset['connectorId'] ?? null;
    const acted = this.actedConnectorId;
    this.queueHostStatusAnnouncements(changed.get('connectors') as readonly AgentConnector[] | undefined, acted);
    if (acted === null) return;
    const previous = this.normalizedConnectorsFrom(changed.get('connectors')).find((item) => item.id === acted);
    const current = this.normalizedConnectors.find((item) => item.id === acted);
    if (!current) this.actedConnectorId = null;
    else if (previous?.status !== current.status || previous.error !== current.error) {
      const errorText = current.status === 'error' ? normalizeLabel(current.error) : undefined;
      this.pendingAnnouncement = errorText ?? this.localize(STATUS_LABEL_KEY[current.status]);
      if (current.status !== 'connecting') this.actedConnectorId = null;
    }
  }

  /** A host-driven loss on a connector nobody acted on here -- a connection dropping to
   *  `disconnected`, or any change into `error` -- is named and spoken; other transitions stay silent. */
  private queueHostStatusAnnouncements(source: readonly AgentConnector[] | undefined, acted: string | null): void {
    const previous = new Map(this.normalizedConnectorsFrom(source ?? []).map((item) => [item.id, item]));
    for (const current of this.normalizedConnectors) {
      const before = previous.get(current.id);
      if (current.id === acted || !before) continue;
      if (before.status === current.status && before.error === current.error) continue;
      const lost = current.status === 'error' || (before.status === 'connected' && current.status === 'disconnected');
      if (!lost) continue;
      const errorText = current.status === 'error' ? normalizeLabel(current.error) : undefined;
      this.hostAnnouncements.push(this.localize('connectorManagerStatusChanged', undefined, {
        name: connectorName(current),
        status: errorText ?? this.localize(STATUS_LABEL_KEY[current.status]),
      }));
    }
  }

  private limitText(): string {
    return this.normalizedConnectors.length > MAX_RENDERED_CONNECTORS
      ? this.localize('connectorManagerLimit', undefined, {
          count: getNumberFormat(this.effectiveLocale).format(MAX_RENDERED_CONNECTORS),
        })
      : '';
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const limit = this.limitText();
    this.sink.transition('limit', limit ? 'limited' : 'complete', limit, 'polite', true);
    for (const text of this.hostAnnouncements.splice(0)) this.sink.announcePolite(text);
    const id = this.focusedRowId;
    this.focusedRowId = null;
    if (id !== null) {
      const status = this.rowPart(id, 'status');
      const action = this.rowPart(id, 'action') as (HTMLElement & { disabled: boolean; updateComplete?: Promise<unknown> }) | null;
      if (mayRestoreHostFocus(this, status)) {
        const target = action && !action.disabled ? action : status;
        // A just-created `<lr-button>` renders its native control on its own first update, and focus
        // cannot land before that control exists.
        const moveFocus = (): void => {
          if (this.isConnected && target?.isConnected && !this.disabled && mayRestoreHostFocus(this, status)) {
            target.focus();
          }
        };
        if (target === action && action?.updateComplete) void action.updateComplete.then(moveFocus).catch(() => undefined);
        else moveFocus();
      }
    }
    if (this.pendingAnnouncement) {
      this.sink.announcePolite(this.pendingAnnouncement);
      this.pendingAnnouncement = '';
    }
  }

  private get normalizedConnectors(): NormalizedConnector[] {
    return this.normalizedConnectorsFrom(this.connectors);
  }

  private normalizedConnectorsFrom(source: readonly AgentConnector[]): NormalizedConnector[] {
    const admitted = firstByIdentityMemo(source, admittedId);
    let normalized = normalizedByAdmitted.get(admitted);
    if (!normalized) normalizedByAdmitted.set(admitted, (normalized = admitted.map(normalizeConnector)));
    return normalized;
  }

  private actionFor(connector: NormalizedConnector): ConnectorAction | null {
    if (connector.status === 'disconnected') return 'connect';
    if (connector.status === 'connected') return 'disconnect';
    if (connector.status === 'error') return 'retry';
    return null;
  }

  private requestAction(connector: NormalizedConnector, action: ConnectorAction): void {
    const current = this.normalizedConnectors.find((item) => item.id === connector.id);
    if (this.disabled || !current || this.actionFor(current) !== action || this.dispatchingAction) return;
    this.dispatchingAction = true;
    this.actedConnectorId = current.id;
    try {
      this.emit('lr-connector-action', { connectorId: current.id, action });
    } finally {
      this.dispatchingAction = false;
    }
  }

  private renderConnector(connector: NormalizedConnector): TemplateResult {
    const action = this.actionFor(connector);
    const actionText = action ? this.localize(ACTION_LABEL_KEY[action]) : '';
    return html`
      <div part="connector" role="listitem" data-connector-id=${connector.id}>
        <div part="connector-copy">
          <span part="name">${normalizeLabel(connector.name) === undefined ? isolateText(connector.id, 'ltr') : connector.name}</span>
          ${connector.kind ? html`<span part="kind">${this.localize(KIND_LABEL_KEY[connector.kind])}</span>` : nothing}
          ${connector.description ? html`<span part="description">${connector.description}</span>` : nothing}
          ${connector.error ? html`<span part="error">${connector.error}</span>` : nothing}
        </div>
        <div part="connector-controls">
          <span part="status" tabindex="-1" data-status=${connector.status}>${this.localize(STATUS_LABEL_KEY[connector.status])}</span>
          ${action
            ? html`<lr-button
                part="action"
                variant="neutral"
                appearance="outlined"
                type="button"
                exportparts="base:action-base, label:action-label"
                aria-label=${contextualActionName(actionText, this.localize(ACTION_ACCESSIBLE_LABEL_KEY[action], undefined, { name: connectorName(connector) }))}
                ?disabled=${this.disabled}
                @click=${() => this.requestAction(connector, action)}
              >${actionText}</lr-button>`
            : nothing}
        </div>
      </div>
    `;
  }

  override render(): TemplateResult {
    const connectors = this.normalizedConnectors;
    const limit = this.limitText();
    const visibleLabel = this.label == null ? this.localize('connectorManagerLabel') : this.label;
    const hostLabel = hostAriaLabel(this);
    // The legend names the group; a blank legend with no host name falls back to the localized default.
    const groupName = normalizeLabel(hostLabel) ?? (normalizeLabel(visibleLabel) === undefined ? this.localize('connectorManagerLabel') : undefined);
    return html`
      <div part="base" role="group"
        aria-label=${groupName ?? nothing}
        aria-labelledby=${groupName === undefined ? 'legend' : nothing}>
        <div part="legend" id="legend">${visibleLabel}</div>
        ${connectors.length === 0
          ? html`<p part="empty">${this.localize('connectorManagerEmpty')}</p>`
          : html`<div part="list" role="list">
              ${repeat(connectors.slice(0, MAX_RENDERED_CONNECTORS), (connector) => connector.id, (connector) => this.renderConnector(connector))}
            </div>`}
        ${limit
          ? html`<p part="limit" role="note">${limit}</p>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-connector-manager': LyraConnectorManager;
  }
}
