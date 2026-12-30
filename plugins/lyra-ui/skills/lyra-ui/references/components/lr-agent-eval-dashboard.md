<!-- GENERATED from llms/agent-tools/lr-agent-eval-dashboard.md -->

# `lr-agent-eval-dashboard`

- **Import** `import '@aceshooting/lyra-ui/components/lr-agent-eval-dashboard.js';` (stable alias, registers tag)
- **Class** `LyraAgentEvalDashboard`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `6.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 17 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-agent-eval-dashboard`

Controlled evaluation overview with metric cards, a dependency-free trend chart, and run-status
history. It never launches or scores evaluations.

The run history shares one Tab stop. ArrowUp, ArrowDown, Home and End move between runs.

**Properties:** `metrics: AgentEvaluationMetric[] = []` (attribute: false), where each metric is
`{ id, label, value, format?: 'number' | 'percent' | 'milliseconds' | 'currency' }`; `currency:
string = 'USD'` is the ISO 4217 code used by currency-formatted metrics (invalid codes safely fall
back to USD). `runs:
AgentEvaluationDashboardRun[] = []` (attribute: false), where each run is `{ id, label, status:
AgentStatusValue, metrics?: Record<string, number> }`. `AgentStatusValue` accepts either a compact
`AgentStatusKind` string or an `AgentStatusPresentation` object (`{ kind, message?, label?,
variant?, terminal?, active? }`), preserving explicit caller labels/messages and badge variants.
`metricId: string | null = null` (attribute `metric-id`) — `null`, `''` and an unmatched id select the first valid metric.
A non-empty unmatched id also shows the localized `metric-unavailable` note until the id matches
or is cleared. `label?: string` — omission localizes the heading while an
explicit empty string renders no heading/name; `withoutChart: boolean = false` (attribute
`without-chart`, reflected) suppresses the metric trend chart; `chartHeight: string =
'220px'` (attribute `chart-height`); `maxRenderedRuns: number = 100` (attribute `max-rendered-runs`, clamped to 1–500) bounds
both the run list and the chart projection.
Supply runs newest-first: when the list exceeds that window, `[part="limit"]` explains that the
displayed rows and chart show only the most recent runs.
Empty metric/run ids are omitted and later duplicates use deterministic first-occurrence-wins
normalization before cards, selectors, chart series, row lookup, and emitted events are derived.
At most the first 100 metrics render as cards (plus the active metric's card when it sits later);
`[part="metrics-limit"]` appears while some metrics
have no card and says how many are shown.

**Events:** `lr-metric-change-request` (`{ metricId }`, emitted when a metric selector is activated; the host decides whether to change `metricId`), and
`lr-run-activate` (`{ runId, run }`).

**Heading, events and window:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`) sets the title level, with the run history heading one level below (`'none'` drops heading semantics); an empty `label` renders no title. `lr-metric-change-request` (`detail: { metricId }`) is the request. `format: 'milliseconds'` metrics render as a localized short duration (`850ms`, `1.2s`). `max-rendered-runs` keeps the first N runs in input order, so pass newest-first history to chart the latest runs.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `heading`, `metrics`, `metric`, `chart`, `runs`, `runs-heading`, `run`,
`run-label`, `run-meta`, `run-status`, `run-status-message`, `metric-unavailable`, `limit` (shown when run history exceeds
`maxRenderedRuns`, or `runs` or `metrics` the collection input limit), `metrics-limit` (shown while some metrics have no card), `empty`.

**Additional API surface:**

- `--lr-agent-eval-dashboard-active-border-color` — Active metric border. Default: `var(--lr-color-brand)`.
- `--lr-agent-eval-dashboard-active-bg` — Active metric background, and the base its hover/press mixes from. Default: `var(--lr-color-brand-quiet)`.
