import { installServerControlSupport } from '../../../internal/server-control-edits.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { ltrIsolate } from '../../../internal/bidi.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { styles } from './permission-rules.styles.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_deny, LYRA_DEFAULT_permissionRulesAllow, LYRA_DEFAULT_permissionRulesAsk, LYRA_DEFAULT_permissionRulesDecisionFor, LYRA_DEFAULT_permissionRulesEmpty, LYRA_DEFAULT_permissionRulesLabel, LYRA_DEFAULT_permissionRulesLimit, LYRA_DEFAULT_permissionRulesScope } from '../../../internal/default-strings/agent-tools.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type PermissionRuleDecision = 'allow' | 'ask' | 'deny';

/** One host-defined permission rule. The component presents this data and requests a decision
 *  change; it never evaluates or applies a policy. */
export interface PermissionRule {
  id: string;
  label: string;
  description?: string;
  scope: string;
  decision: PermissionRuleDecision;
}

function admittedId(row: PermissionRule): string | undefined {
  return typeof row.label === 'string' && typeof row.scope === 'string' && DECISIONS.includes(row.decision) ? row.id : undefined;
}

export interface LyraPermissionRulesEventMap {
  'lr-permission-rule-change-request': CustomEvent<{ ruleId: string; decision: PermissionRuleDecision }>;
  'lr-permission-rule-change': CustomEvent<{ ruleId: string; decision: PermissionRuleDecision }>;
}

/** Ceiling on rule rows mounted into the DOM. */
const MAX_RENDERED_RULES = 100;
const DECISIONS: readonly PermissionRuleDecision[] = ['allow', 'ask', 'deny'];
const DECISION_LABEL_KEY: Record<PermissionRuleDecision, string> = {
  allow: 'permissionRulesAllow',
  ask: 'permissionRulesAsk',
  deny: 'deny',
};


/**
 * `<lr-permission-rules>` — a controlled list of host-defined permission rules with a native
 * keyboard-operable decision select for each rule. It emits `lr-permission-rule-change` requests
 * and never evaluates policy or applies the selected decision. Reassign a new `rules` array after
 * host changes; assigned collections are detached snapshots. Blank identities and duplicate ids
 * are omitted with the first valid occurrence winning, and at most 100 rows are rendered; a rule
 * without a string `label` and `scope`, or whose `decision` is outside `allow | ask | deny`, is
 * omitted too. Reaching the render cap after mount is announced politely. When an update removes,
 * disables or makes readonly the focused decision select, focus moves to the same rule's select,
 * then a neighbouring rule's, then the visible legend, then the group itself (or, while disabled,
 * the rule list).
 *
 * @customElement lr-permission-rules
 * @event lr-permission-rule-change-request - A decision change is about to be reported.
 *   `detail: { ruleId, decision }`. Cancelable: `preventDefault()` restores the select to the
 *   controlled decision and suppresses `lr-permission-rule-change`.
 * @event lr-permission-rule-change - A decision change was requested. `detail: { ruleId, decision }`.
 *   The collection remains controlled by the host; programmatic assignment is silent.
 * @csspart base - The labelled `role="group"` panel (`tabindex="-1"`, a focus fallback).
 * @cssprop [--lr-panel-frame-bg=var(--lr-color-surface)] - Fill of `[part='base']`. Shared by every
 *   group panel of this family, so one declaration retunes them together.
 * @cssprop [--lr-panel-frame-border-color=var(--lr-color-border)] - Border colour of `[part='base']`.
 * @cssprop [--lr-panel-frame-radius=var(--lr-radius-xs)] - Corner radius of `[part='base']`.
 * @cssprop [--lr-panel-frame-padding=var(--lr-space-s)] - Padding of `[part='base']`.
 * @cssprop --lr-decision-legend-font-size - Font size of the decision panel legend.
 * @csspart legend - The visible group label; while nonblank, the first focus fallback
 *   (`tabindex="-1"`) when no decision select remains operable.
 * @csspart list - The rendered rule rows.
 * @csspart rule - One rule row.
 * @csspart rule-label - The host-supplied rule label.
 * @csspart rule-copy - The text area containing the rule label and description.
 * @csspart description - Optional host-supplied rule description.
 * @csspart scope - The localized scope label and host-supplied scope.
 * @csspart decision - The native decision select, or the decision as plain text while `readonly`.
 * @csspart empty - The empty state.
 * @csspart limit - Localized notice shown when more than 100 valid rules are supplied.
 * @status stable
 * @since 22.0.0
 */
export class LyraPermissionRules extends LyraElement<LyraPermissionRulesEventMap> {
  static {
    installServerControlSupport();
  }

  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    deny: LYRA_DEFAULT_deny,
    permissionRulesAllow: LYRA_DEFAULT_permissionRulesAllow,
    permissionRulesAsk: LYRA_DEFAULT_permissionRulesAsk,
    permissionRulesDecisionFor: LYRA_DEFAULT_permissionRulesDecisionFor,
    permissionRulesEmpty: LYRA_DEFAULT_permissionRulesEmpty,
    permissionRulesLabel: LYRA_DEFAULT_permissionRulesLabel,
    permissionRulesLimit: LYRA_DEFAULT_permissionRulesLimit,
    permissionRulesScope: LYRA_DEFAULT_permissionRulesScope,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['rules']);

  static override styles = [LyraElement.styles, styles];

  /** Ordered host-defined rules. Controlled and never mutated; blank ids are skipped and duplicate
   *  ids retain their first valid occurrence. */
  @property({ attribute: false }) rules: readonly PermissionRule[] = [];
  /** Accessible group name and visible legend. */
  @property() label?: string;
  /** Disables all decision controls. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Presents each decision as plain text instead of a select, so nothing looks operable. */
  @property({ type: Boolean, reflect: true }) readonly = false;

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

  private get normalizedRules(): readonly PermissionRule[] {
    return firstByIdentityMemo(this.rules, admittedId);
  }

  private decisionDispatching = false;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  /** The decision select focused before an update, with its rule id and row position. */
  private focusedDecision?: { control: HTMLElement; ruleId: string; index: number };

  override connectedCallback(): void {
    super.connectedCallback();
    // Seeds from the committed render, so a crossing still waiting to render is announced.
    if (this.hasUpdated) {
      const limited = this.renderRoot.querySelector('[part="limit"]') !== null;
      this.announcements.transition('limit', limited ? 'limited' : 'complete', '', 'polite', true);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.focusedDecision = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const active = shadowFocusTarget(this);
    const row = isHtmlElement(active) && active.matches('select[part="decision"]')
      ? active.closest<HTMLElement>('[part="rule"]')
      : null;
    this.focusedDecision = row && isHtmlElement(active)
      ? {
          control: active,
          // Every rendered rule part carries data-rule-id.
          ruleId: row.dataset['ruleId']!,
          index: [...this.renderRoot.querySelectorAll('[part="rule"]')].indexOf(row),
        }
      : undefined;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const focused = this.focusedDecision;
    this.focusedDecision = undefined;
    if (focused) {
      const rows = [...this.renderRoot.querySelectorAll<HTMLElement>('[part="rule"]')];
      const select = (row: HTMLElement | undefined): HTMLElement | null | undefined =>
        row?.querySelector<HTMLElement>('select[part="decision"]');
      repairUnavailableControlFocus(focused.control, [
        select(rows.find((row) => row.dataset['ruleId'] === focused.ruleId)),
        select(rows[focused.index]),
        select(rows[Math.min(focused.index - 1, rows.length - 1)]),
        this.renderRoot.querySelector<HTMLElement>('[part="legend"][tabindex]'),
        // While disabled the group is skipped, as the disabled fieldset it replaced was.
        this.disabled ? null : this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
        this.renderRoot.querySelector<HTMLElement>('[part="list"], [part="empty"]'),
      ]);
    }
    const limited = this.normalizedRules.length > MAX_RENDERED_RULES;
    this.announcements.transition('limit', limited ? 'limited' : 'complete', limited ? this.limitText() : '', 'polite', true);
  }

  private limitText(): string {
    return this.localize('permissionRulesLimit', undefined, {
      count: this.formatLocaleNumber(MAX_RENDERED_RULES),
    });
  }

  private onDecisionChange(rule: PermissionRule, event: Event): void {
    const select = event.currentTarget as HTMLSelectElement;
    const decision = select.value as PermissionRuleDecision;
    const current = this.normalizedRules.find((candidate) => candidate.id === rule.id);
    if (this.decisionDispatching || this.disabled || this.readonly || current !== rule || !DECISIONS.includes(decision)) {
      select.value = current?.decision ?? rule.decision;
      return;
    }
    this.decisionDispatching = true;
    try {
      const detail = Object.freeze({ ruleId: rule.id, decision });
      const request = this.emit('lr-permission-rule-change-request', detail, { cancelable: true });
      if (
        !request.defaultPrevented
        && this.isConnected
        && !this.disabled
        && !this.readonly
        && this.normalizedRules.find((candidate) => candidate.id === rule.id) === rule
      ) {
        this.emit('lr-permission-rule-change', detail);
      }
    } finally {
      this.decisionDispatching = false;
      // A host may acknowledge synchronously while the native select still owns its changed value.
      const latest = this.normalizedRules.find((candidate) => candidate.id === rule.id);
      select.value = latest?.decision ?? rule.decision;
    }
  }

  private renderRule(rule: PermissionRule): TemplateResult {
    return html`
      <div part="rule" data-rule-id=${rule.id}>
        <div part="rule-copy">
          <span part="rule-label">${rule.label}</span>
          ${rule.description ? html`<span part="description">${rule.description}</span>` : nothing}
          <span part="scope">${this.localize('permissionRulesScope', undefined, { scope: ltrIsolate(rule.scope) })}</span>
        </div>
        ${this.readonly
          ? html`<span part="decision" data-readonly>${this.localize(DECISION_LABEL_KEY[rule.decision])}</span>`
          : html`<select
              part="decision"
              aria-label=${this.localize('permissionRulesDecisionFor', undefined, { label: normalizeLabel(rule.label) ?? normalizeLabel(rule.scope) ?? rule.id })}
              ?disabled=${this.disabled}
              @change=${(event: Event) => this.onDecisionChange(rule, event)}
            >
              ${DECISIONS.map((decision) => html`<option value=${decision} .selected=${liveBooleanProperty(rule.decision === decision)}>${this.localize(DECISION_LABEL_KEY[decision])}</option>`)}
            </select>`}
      </div>
    `;
  }

  override render(): TemplateResult {
    const rules = this.normalizedRules;
    const visibleLabel = this.label ?? this.localize('permissionRulesLabel');
    const hostLabel = hostAriaLabel(this);
    // The legend names the group; a blank legend with no host name falls back to the localized default.
    const groupName = normalizeLabel(hostLabel) ?? (normalizeLabel(visibleLabel) === undefined ? this.localize('permissionRulesLabel') : undefined);
    const truncated = rules.length > MAX_RENDERED_RULES;
    const visibleRules = truncated ? rules.slice(0, MAX_RENDERED_RULES) : rules;
    return html`
      <div part="base" role="group" tabindex="-1"
        aria-label=${groupName ?? nothing}
        aria-labelledby=${groupName === undefined ? 'legend' : nothing}>
        <div part="legend" id="legend" tabindex=${normalizeLabel(visibleLabel) === undefined ? nothing : '-1'}>${visibleLabel}</div>
        ${rules.length === 0
          ? html`<p part="empty" tabindex="-1">${this.localize('permissionRulesEmpty')}</p>`
          : html`<div part="list" tabindex="-1">${repeat(visibleRules, (rule) => rule.id, (rule) => this.renderRule(rule))}</div>`}
        ${truncated
          ? html`<p part="limit" role="note">${this.limitText()}</p>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-permission-rules': LyraPermissionRules;
  }
}
