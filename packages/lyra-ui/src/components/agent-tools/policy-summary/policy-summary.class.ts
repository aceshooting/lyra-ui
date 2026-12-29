export type {} from '../../overlays/badge/badge.class.js';
export type {} from '../../layout/details/details.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import type { BadgeVariant } from '../../overlays/badge/badge.class.js';
import { styles } from './policy-summary.styles.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_policySummaryAllowCount, LYRA_DEFAULT_policySummaryCategoryGuardrail, LYRA_DEFAULT_policySummaryCategoryPermission, LYRA_DEFAULT_policySummaryCategoryPrivacy, LYRA_DEFAULT_policySummaryCategoryTool, LYRA_DEFAULT_policySummaryDenyCount, LYRA_DEFAULT_policySummaryDetailLabel, LYRA_DEFAULT_policySummaryLabel, LYRA_DEFAULT_policySummaryLimit, LYRA_DEFAULT_policySummaryNeedsReviewCount, LYRA_DEFAULT_policySummaryStateAllow, LYRA_DEFAULT_policySummaryStateDeny, LYRA_DEFAULT_policySummaryStateNeedsReview } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Outcome of one guardrail/permission/privacy/tool-policy decision. */
export type PolicyDecisionState = 'allow' | 'deny' | 'needs-review';

/** The domain a decision came from — the four kinds this component is built to summarize. */
export type PolicyDecisionCategory = 'guardrail' | 'permission' | 'privacy' | 'tool';

/**
 * One resolved policy decision. Read-only, display-only data -- this component never mutates a
 * decision or offers a "resolve"/"acknowledge" action; see `<lr-tool-approval-dialog>`/
 * `<lr-confirm-bar>` for an actual approve/deny gate.
 */
export interface PolicyDecision {
  id: string;
  category: PolicyDecisionCategory;
  /** The rule/policy's display name, e.g. "Read customer records" or a tool name for `category:
   *  'tool'`. Rendered as-is, not localized (host-supplied data). */
  label: string;
  state: PolicyDecisionState;
  /** Always-visible plain-text reason for the decision -- never conveyed by `state`'s color alone. */
  explanation: string;
  /** Optional richer detail (matched rule text, policy id, cited evidence), revealed through
   *  progressive disclosure instead of always rendering alongside `explanation`. */
  detail?: string;
}

function admittedId(row: PolicyDecision): string | undefined {
  return STATE_SET.has(row.state) && CATEGORY_SET.has(row.category) ? row.id : undefined;
}

/** `allow` -> success, `deny` -> danger, `needs-review` -> warning for the state badge. */
const STATE_VARIANT: Record<PolicyDecisionState, BadgeVariant> = {
  allow: 'success',
  deny: 'danger',
  'needs-review': 'warning',
};

const STATE_LABEL_KEY: Record<PolicyDecisionState, string> = {
  allow: 'policySummaryStateAllow',
  deny: 'policySummaryStateDeny',
  'needs-review': 'policySummaryStateNeedsReview',
};


const STATE_COUNT_KEY: Record<PolicyDecisionState, string> = {
  allow: 'policySummaryAllowCount',
  deny: 'policySummaryDenyCount',
  'needs-review': 'policySummaryNeedsReviewCount',
};

const CATEGORY_LABEL_KEY: Record<PolicyDecisionCategory, string> = {
  guardrail: 'policySummaryCategoryGuardrail',
  permission: 'policySummaryCategoryPermission',
  privacy: 'policySummaryCategoryPrivacy',
  tool: 'policySummaryCategoryTool',
};

/** Ceiling on decision rows actually mounted into the DOM, matching this family's established
 *  `MAX_RENDERED_*` convention (`trace-tree`/`span-waterfall`'s `MAX_RENDERED_LYRA_SPANS`,
 *  `subagent-panel`'s `MAX_RENDERED_RUNS`, `tool-timeline`'s `MAX_RENDERED_ENTRIES`). The
 *  allow/deny/needs-review summary counts still derive from every decision in `decisions`, not
 *  just the rendered subset -- only the decision row DOM is capped. */
const MAX_RENDERED_DECISIONS = 500;

const STATES: PolicyDecisionState[] = ['allow', 'deny', 'needs-review'];
const STATE_SET = new Set<PolicyDecisionState>(STATES);
const CATEGORY_SET = new Set<PolicyDecisionCategory>([
  'guardrail',
  'permission',
  'privacy',
  'tool',
]);

/**
 * `<lr-policy-summary>` — a read-only list of guardrail, permission, privacy, and tool-policy
 * decisions, each carrying an `allow` / `deny` / `needs-review` state and an always-visible,
 * accessible explanation of why that decision was made -- never conveyed by color alone.
 *
 * Composes `<lr-badge>` for the compact per-decision state indicator and renders the historical
 * explanation as ordinary text, so mounting an existing policy record does not announce it as a
 * fresh alert or status change. `<lr-details>` renders a decision's optional richer `detail` (matched rule text,
 * policy id, cited evidence) behind progressive disclosure, collapsed by default, instead of
 * always showing it alongside the shorter `explanation`.
 *
 * `decisions` is controlled and never mutated by this component -- pass a new array (e.g. as a
 * guardrail pipeline resolves) to update it. This is a summary surface, not an approval gate:
 * there is no per-decision action here, and a decision's `state` is fixed data, not something a
 * viewer can change from this component.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-policy-summary
 * @csspart base - The root wrapper, only rendered while `decisions` is non-empty.
 * @csspart summary - The always-visible allow/deny/needs-review count row.
 * @csspart count - One state's localized count text; carries `data-state`.
 * @csspart list - The `role="list"` wrapper around every decision row. A nonblank host aria-label overrides its localized name.
 * @csspart decision - One decision row (`role="listitem"`); carries `data-state` and `data-category`.
 * @csspart decision-header - The row's category/label/state-badge line.
 * @csspart category - The decision's localized category text.
 * @csspart label - The decision's `label` text.
 * @csspart state-badge - The resolved `<lr-badge>` state indicator.
 * @csspart explanation - The always-visible historical `explanation` text.
 * @csspart detail - The `<lr-details>` progressive-disclosure panel for `detail`, only rendered
 *   when a decision defines one.
 * @csspart empty - The `<lr-empty>` shown when `decisions` is empty.
 * @csspart limit - Localized notice shown when `decisions` exceeds the 500-row render ceiling, or when an input limit cut `decisions`.
 * @cssprop [--lr-policy-summary-count-allow-color=var(--lr-color-success)] - Text color of the
 *   `allow` count.
 * @cssprop [--lr-policy-summary-count-deny-color=var(--lr-color-danger)] - Text color of the `deny`
 *   count.
 * @cssprop [--lr-policy-summary-count-needs-review-color=var(--lr-color-warning)] - Text color of the
 *   `needs-review` count. Restyling a state count otherwise requires overriding the library-wide
 *   status tokens, since `::part(count)[data-state]` is invalid CSS.
 * @status stable
 * @since 4.1.0
 */
export class LyraPolicySummary extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    noData: LYRA_DEFAULT_noData,
    policySummaryAllowCount: LYRA_DEFAULT_policySummaryAllowCount,
    policySummaryCategoryGuardrail: LYRA_DEFAULT_policySummaryCategoryGuardrail,
    policySummaryCategoryPermission: LYRA_DEFAULT_policySummaryCategoryPermission,
    policySummaryCategoryPrivacy: LYRA_DEFAULT_policySummaryCategoryPrivacy,
    policySummaryCategoryTool: LYRA_DEFAULT_policySummaryCategoryTool,
    policySummaryDenyCount: LYRA_DEFAULT_policySummaryDenyCount,
    policySummaryDetailLabel: LYRA_DEFAULT_policySummaryDetailLabel,
    policySummaryLabel: LYRA_DEFAULT_policySummaryLabel,
    policySummaryLimit: LYRA_DEFAULT_policySummaryLimit,
    policySummaryNeedsReviewCount: LYRA_DEFAULT_policySummaryNeedsReviewCount,
    policySummaryStateAllow: LYRA_DEFAULT_policySummaryStateAllow,
    policySummaryStateDeny: LYRA_DEFAULT_policySummaryStateDeny,
    policySummaryStateNeedsReview: LYRA_DEFAULT_policySummaryStateNeedsReview,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['decisions']);

  static override styles = [LyraElement.styles, styles];

  /** The decisions to render, in the given order. Controlled and never mutated by this component
   *  -- pass a new array to update it. Empty/blank ids are omitted, duplicates normalize
   *  first-wins before counts/rendering, and a decision with an out-of-union `category`/`state`
   *  is dropped rather than rendered. */
  @property({ attribute: false }) decisions: readonly PolicyDecision[] = [];

  private get normalizedDecisions(): readonly PolicyDecision[] {
    return firstByIdentityMemo(this.decisions, admittedId);
  }


  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const decisions = this.normalizedDecisions;
    const limit = Math.min(decisions.length, MAX_RENDERED_DECISIONS);
    for (let index = 0; index < limit; index += 1) {
      if (decisions[index]?.detail) {
        ensureLazyChildren(this, 'policy-summary');
        break;
      }
    }
  }

  private renderDecision(decision: PolicyDecision): TemplateResult {
    const variant = STATE_VARIANT[decision.state];
    return html`
      <div part="decision" role="listitem" data-state=${decision.state} data-category=${decision.category}>
        <div part="decision-header">
          <span part="category">${this.localize(CATEGORY_LABEL_KEY[decision.category])}</span>
          <span part="label">${decision.label}</span>
          <lr-badge part="state-badge" variant=${variant}>${this.localize(STATE_LABEL_KEY[decision.state])}</lr-badge>
        </div>
        <div part="explanation" data-state=${decision.state}>${decision.explanation}</div>
        ${decision.detail
          ? html`<lr-details part="detail" .strings=${this.strings} summary=${this.localize('policySummaryDetailLabel')}
              @lr-toggle=${stopChildEvent}
              @lr-show=${stopChildEvent}
              @lr-after-show=${stopChildEvent}
              @lr-hide=${stopChildEvent}
              @lr-after-hide=${stopChildEvent}
              >${decision.detail}</lr-details
            >`
          : nothing}
      </div>
    `;
  }

  override render(): TemplateResult {
    const decisions = this.normalizedDecisions;
    const limit = renderInputLimit(this, 'decisions', () => this.localize('policySummaryLabel'));
    if (decisions.length === 0) {
      return html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>${limit}`;
    }
    const truncated = decisions.length > MAX_RENDERED_DECISIONS;
    const visibleDecisions = truncated ? decisions.slice(0, MAX_RENDERED_DECISIONS) : decisions;
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    const counts: Record<PolicyDecisionState, number> = { allow: 0, deny: 0, 'needs-review': 0 };
    for (const decision of decisions) counts[decision.state] += 1;
    return html`
      <div part="base">
        <div part="summary">
          ${STATES.map((state) => {
            const count = counts[state];
            const formattedCount = numberFormat.format(count);
            return html`<span part="count" data-state=${state}
              >${this.localize(STATE_COUNT_KEY[state], undefined, { count: formattedCount })}</span
            >`;
          })}
        </div>
        <div
          part="list"
          role="list"
          aria-label=${resolveAccessibleName(this, this.localize('policySummaryLabel'))}
        >
          ${repeat(visibleDecisions, (decision) => decision.id, (decision) => this.renderDecision(decision))}
        </div>
        ${truncated
          ? html`<p part="limit">${this.localize('policySummaryLimit', undefined, {
                count: numberFormat.format(MAX_RENDERED_DECISIONS),
              })}</p>`
          : nothing}
        ${limit}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-policy-summary': LyraPolicySummary;
  }
}
