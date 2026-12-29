<!-- GENERATED from llms/agent-tools/lr-policy-summary.md -->

# `lr-policy-summary`

- **Import** `import '@aceshooting/lyra-ui/components/lr-policy-summary.js';` (stable alias, registers tag)
- **Class** `LyraPolicySummary`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/policy-summary/policy-summary.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `count`: `--lr-policy-summary-count-needs-review-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-policy-summary`

A nonblank host `aria-label` names the decision list. Omit it to use the localized `policySummaryLabel`.

Read-only list of guardrail, permission, privacy, and tool-policy decisions with accessible
allow, deny, or needs-review explanations.

**Properties:** `decisions: PolicyDecision[] = []` (attribute: false) — `PolicyDecision { id: string;
category: PolicyDecisionCategory; label: string; state: PolicyDecisionState; explanation: string;
detail?: string }`, with `PolicyDecisionCategory = 'guardrail' | 'permission' | 'privacy' | 'tool'`
and `PolicyDecisionState = 'allow' | 'deny' | 'needs-review'` (all three exported here). `label` is
host-supplied data rendered as-is, never localized (a rule name, or a tool name for `category:
'tool'`). `explanation` is an **always-visible** plain-text reason — `state` is never conveyed by
color alone; it tones the badge as `allow` → success, `deny` → danger, `needs-review` → warning,
while the always-visible explanation remains plain text. `detail` is optional richer evidence
(matched rule text, policy id) revealed through
progressive disclosure. Controlled and never mutated — pass a new array to update it.
`id` is the stable decision identity; empty/blank ids and later duplicates are omitted before counts, disclosure state,
and rows are derived.

**Events:** none. Read-only and display-only: this component never mutates a decision and offers no
resolve/acknowledge action — see `lr-tool-approval-dialog`/`lr-confirm-bar` for a real approve/deny
gate.

**CSS parts:** `base`, `empty`, `summary`, `count`, `state-badge`,
`list`, `decision`, `decision-header`, `category`, `label`, `detail`, `explanation`, `limit`
(localized notice shown when `decisions` exceeds the 500-row render ceiling or the
collection input limit).

**Themeable custom properties:** `--lr-policy-summary-count-allow-color` (default
`var(--lr-color-success)`), `--lr-policy-summary-count-deny-color` (default
`var(--lr-color-danger)`) and `--lr-policy-summary-count-needs-review-color` (default
`var(--lr-color-warning)`) — the text color of each state's count in the summary strip. All three
follow the state-scoped-property convention described under `lr-span-waterfall`: inline `var()`
fallbacks rather than `:host` declarations, so each can be set on the element or on any ancestor.
They exist because `::part(count)[data-state='deny']` is invalid CSS — Shadow Parts forbids an
attribute selector after `::part()` — so retoning one state's count otherwise meant overriding the
library-wide status tokens and repainting every other surface reading them.
