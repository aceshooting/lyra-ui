<!-- GENERATED from llms/agent-tools/lr-agent-run.md -->

# `lr-agent-run`

- **Import** `import '@aceshooting/lyra-ui/components/lr-agent-run.js';` (stable alias, registers tag)
- **Class** `LyraAgentRun`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 28 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-agent-run-bg`, `--lr-agent-run-compact-gap`, `--lr-agent-run-compact-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-agent-run`

The header keeps the model and metrics together while the current step label ellipsizes.
When the summary no longer fits beside the status it moves below it, following the run's
inline direction.

Top-level shell for one agent run: status, elapsed time, current step, model/cost summary, arbitrary
metrics, and Cancel/Retry actions. Built-in and application-defined lifecycle statuses are supported;
`statusLabels` and `statusVariants` customize unknown status kinds. Named `header` and `summary` slots
replace the corresponding built-in chrome, while `tasks`, `tools`, `reasoning`, `output`, and
`actions` support host-controlled composition.

The nine built-in status kinds are `idle`, `queued`, `collecting`, `running`, `waiting-input`,
`waiting-approval`, `done`, `error`, and `cancelled`; arbitrary application-defined string kinds are
also accepted. Live elapsed time and Cancel are available for `running`, `collecting`,
`waiting-input`, and `waiting-approval`. `queued` is pending rather than actively ticking or
cancelable. Retry is available for `error` and `cancelled`.

The default `tasks` slot maps each step's `done` to task status `success`, `error` to `error`, and
`cancelled` to `incomplete`. A cancelled step uses a neutral glyph and the localized Incomplete
label, and its transition is announced politely. It does not count as completed. The run's own
status badge still reads Cancelled.

**Properties:**

- `run: AgentRun | null = null` (attribute: false) — **`AgentRun`, imported from
  `@aceshooting/lyra-ui/ai`**: `{ id: string; status: AgentStatus; startedAt?:
number; endedAt?: number; model?: string; costEstimate?: number; steps: readonly AgentStep[] }`, where
  `AgentStatus { kind: AgentStatusKind; message?: string }` and `AgentStep { id: string; kind:
string; label: string; status: AgentStatus; startedAt?: number; endedAt?: number }`. All timestamps
  are epoch milliseconds; `AgentStep.kind` is deliberately free-form (an agent's own step taxonomy is
  application-defined) — unlike `LyraSpan['kind']`'s closed union. The record and its nested step
  collection are clone-owned, bounded, and frozen; pass a new object to update it. `null` renders
  the shared `lr-empty` `noData` state. A runtime summary record that has not loaded `steps` yet
  renders with an empty task slot, and a step whose status has not arrived yet renders as pending
- `metrics: readonly AgentRunMetric[] = []` (attribute: false) — `AgentRunMetric { id: string; label: string;
value: string | number | bigint; format?: Intl.NumberFormatOptions; variant?: BadgeVariant }` (exported here).
  Finite numbers and bigint counts use the effective locale; strings keep their supplied text.
  Use `format: { style: 'percent' }` for a ratio. Invalid format options use the default locale format.
  `variant` tones `[part="metric-value"]` via `data-variant`, including the full
  `neutral`/`brand`/`success`/`warning`/`danger` badge vocabulary; `primary` renders as `brand`. Empty/blank ids and later duplicates are omitted
  before metric rendering
- `formatCost?: (cost: number) => string` (attribute: false) — overrides the default plain
  `Intl.NumberFormat` rendering of `run.costEstimate` fed to the composed `lr-usage-badge`'s
  `cost-text`; use it to add a currency symbol, which this library never assumes on a host's behalf.
  A formatter that throws, or returns `null`/`undefined`, falls back to the default
- `statusLabels: Readonly<Record<string, string>> = {}` (attribute: false) — clone-owned label
  overrides keyed by `AgentStatusKind` (including built-in and application-defined kinds)
- `statusVariants: Readonly<Record<string, BadgeVariant>> = {}` (attribute: false) — clone-owned
  badge variants for application-defined kinds; unknown kinds default to `neutral`

The collection and status-map properties above are bounded frozen snapshots. Mutating a previously
assigned array or record has no effect; create and reassign a new value after changes.

- `withoutCancel: boolean = false` (attribute `without-cancel`) / `withoutRetry: boolean = false`
  (attribute `without-retry`) — suppress the built-in buttons, which otherwise render while the
  run's own status allows them (a read-only viewer sets both).
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and header/body gap for dense contexts (a run rendered as a
  row in a list, or in a side panel); `m` and larger keep the full padding. Purely a density knob:
  the border and background stay, so reach for `frame="plain"` instead when the goal is to drop the
  chrome entirely.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`), the same property `<lr-card>` and every other card-shaped
  component carries. `'card'` keeps the bordered, filled, padded box; `'plain'` removes the
  border, background, padding and corner radius, so a run nested inside a host container that
  already draws a border doesn't double it. `plain` wins over the dense `size` tier when both are set
  — there is no padding left to tighten. The built-in Cancel/Retry buttons draw their own border and background
  and stay visibly interactive either way. The exported alias `AgentRunAppearance` is retained as a
  name for the same union

**Events:** `lr-run-cancel` (`detail: { runId }`, extending `CancelEventDetail` = `{ reason?: string }` from
`@aceshooting/lyra-ui/ai`; `reason` is `undefined` from the built-in button), `lr-run-retry`
(`detail: AgentRunRetryDetail` = `{ runId: string; attempt: number; messageId?: string }`, extending
`RetryEventDetail` — `attempt` is this component's own retry counter, reset when `run.id` changes). A visible action belongs to
the run that rendered it. Replacing the run before the click handler runs discards that action.

**Slots:** `header` and `summary` replace the corresponding built-in chrome; a `header` replaces the
whole header, so `summary` and `actions` then do not render. `tasks`, `tools`, `reasoning`, `output`, and `actions` are host-controlled composition regions.

The fallback task list keeps its state across equivalent step updates and handles its toggle events internally. Cancel applies to in-progress runs. A queued subagent can also be cancelled from its panel.

**Events and status:** `lr-run-cancel` (`detail: { runId }`) and `lr-run-retry` (`detail: { runId, attempt }`) carry the run id. A run whose `status` is missing or the compact string form renders through the same status normalizer as its steps.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `header`, `status`, `status-badge`, `status-message`,
`elapsed` (the live ticker), `elapsed-time` (forwarded from the ticker's own `elapsed` part),
`elapsed-static` (a terminal run's frozen duration), `summary`, `model`,
`usage`, `cost` (forwarded from `lr-usage-badge`'s own `cost` part), `current-step`, `current-step-icon`, `current-step-label`, `body`, `tasks`, `tools`,
`reasoning`, `output`, `actions`, `cancel-button`, `retry-button`, `metric-label`, `metric-value`
(carries `data-variant`), `metric` (one metric label/value pair), `empty`.

**Themeable custom properties:** `--lr-agent-run-spin` (default `var(--lr-duration-ambient) linear`, i.e.
`1.8s linear`, collapsing to `0.001ms linear` under `prefers-reduced-motion`) — the
current-step icon's rotation duration/timing. `--lr-agent-run-compact-padding` (default
`var(--lr-space-s)`) and `--lr-agent-run-compact-gap` (default `var(--lr-space-s)`) — `[part="base"]`'s
padding, and the gap between its header and body, while `size` is `s` or smaller; both are ignored
at `m` and larger. Like the other density/state properties in this family they are inline `var()`
fallbacks at their point of use rather than `:host` declarations, so either can be set on the element
_or on any ancestor_ — one rule on a run list retunes every dense run inside it.
`--lr-agent-run-bg` (default `var(--lr-color-surface)`), `--lr-agent-run-border-color`
(default `var(--lr-color-border-subtle)`) and `--lr-agent-run-radius` (default `var(--lr-radius)`) retune
`[part="base"]`'s card chrome without a `::part(base)` override; `frame="plain"` still removes all
three outright.

**Additional API surface:**

- `--lr-agent-run-metric-brand-color` — Brand metric value. Default: `var(--lr-color-brand)`.
- `--lr-agent-run-metric-danger-color` — Danger metric value. Default: `var(--lr-color-danger)`.
- `--lr-agent-run-metric-success-color` — Success metric value. Default: `var(--lr-color-success)`.
- `--lr-agent-run-metric-warning-color` — Warning metric value. Default: `var(--lr-color-warning)`.
