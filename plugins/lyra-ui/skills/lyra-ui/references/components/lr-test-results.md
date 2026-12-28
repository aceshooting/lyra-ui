<!-- GENERATED from llms/agent-tools/lr-test-results.md -->

# `lr-test-results`

- **Import** `import '@aceshooting/lyra-ui/components/lr-test-results.js';` (stable alias, registers tag)
- **Class** `LyraTestResults`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 21 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `filter-toggle`: `--lr-test-results-filter-active-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-test-results`

A pass/fail suite summary with per-status counts, status filter toggles, and per-test rows whose
failures auto-expand by default and can host rich slotted detail (e.g. a diff or code block)
alongside the plain failure message.

The default entry registers the source pager the first time the results page renders a `dataSource`.

Visible test-name buttons share one Tab stop across suites. ArrowUp, ArrowDown, Home and End move
between them. Detail toggles and other controls have their own Tab stops.

Direction: a failure message (`::part(failure-message)`) uses `unicode-bidi: plaintext`, so each line takes the direction of its own first strong character — assertion text reads left-to-right and a translated message right-to-left. WebKit resolves this once per block from its first strong character rather than per line.

**Full-source paging:** `dataSource: TestResultsSource | undefined` (attribute:
false) takes display precedence over `suites`; invalid defined providers fail visibly.
Setting `undefined` restores the current legacy suites. `sourcePageNumber: number = 1` (`source-page-number`)
is one-based; `sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500.
Readonly `sourceTotal: number | null` is the exact filtered record count after success, and `null`
while unavailable or without a source. Filter/page-size changes return to page 1; an out-of-range
page receives at most one corrective last-page request.

```ts
import type {
  TestResultsSource, TestResultsSourceQuery, TestResultsSourceRow, TestResultsSourceSummary,
} from "@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`TestResultsSource` is `LyraPageSource<TestResultsSourceRow, TestResultsSourceQuery,
TestResultsSourceSummary>`. The provider has immutable `revision` (nonempty string or finite
number), `query({ revision, locale, signal, pageNumber, pageSize, query })`, `lookup(keys, context)` and
`locate(key, query, context)`. Ordinary paging uses only `query`; it does not lookup or locate
records. Query contains `{ statuses: readonly TestStatus[] }`, empty for all statuses, and returns
`{ rows, total, summary }`. Each row is `{ key, order, value: { suiteId, suiteName, test } }`, with
`key === JSON.stringify([suiteId, test.id])`, nonblank original suite/test IDs and safe canonical
`order`. Page keys/orders are unique; the response must contain exactly the requested in-bounds
records. The provider applies filtering to the complete logical result set before paging.

Required `TestResultsSourceSummary` is `{ total, passed, failed, skipped, running }` for the complete
unfiltered run, regardless of the current page/filter. All counts are safe nonnegative integers
and status counts sum to summary total. Page `total` equals the selected status counts' sum, or
summary total for an empty filter. Admitted rows must match the filter and cannot exceed the full
summary's per-status counts. Pending/error states show unknown counts, never a partial page count
as a complete summary. Complete-source truth remains provider-owned beyond these consistency checks.

At most 500 source records are admitted and mounted per page, with suite headings following
provider order even when suites interleave. Closed own-data row fields exclude arbitrary provider
output/attachments. `suiteId`, `suiteName`, test ID/name/message share a 65,536 UTF-16-unit bound;
oversized or accessor-backed records reject atomically. Record keys are at most 65,536 units and
share the page helper's 2,000,000-unit key budget. Source mode retains bounded page/in-progress
results and current-page expansion rather than flattening the complete run. It does not run the
legacy projection when filters change. Each page/lookup/locate lane allows one physical provider
call plus only the latest queued intent; ignored aborts occupy their permit until settlement.

Source name activation and toggle events preserve exact original `{ suiteId, testId }` values;
the canonical JSON key is navigation identity rather than a replacement event ID. Existing
suite-scoped detail slots and cancelable toggle-request contracts apply. Source expansion resets
with the current page binding and remains separate from legacy manual expansion. Explicit
`runState` completion waits for a current authoritative full summary; resuming the run, changing
run/source or lifecycle revocation cancels obsolete deferred completion announcements.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Named presentation updates reuse accepted data; source/lifecycle/locale changes revoke obsolete
requests, controls and announcements. Source-only parts are `source-retry` and
`source-pagination`; `source-status` also shows while a large assigned array is prepared; existing summary/filter/test/detail parts remain applicable. A failed page
has a localized retry and light-DOM announcement. The following `suites` behavior describes the
legacy route.

**Exported test-results source declarations:**

These types use the existing `TestStatus` and `TestCaseResult` declarations.

`TestResultsSourceQuery { readonly statuses: readonly TestStatus[]; }`

`TestResultsSourceRow { readonly suiteId: string; readonly suiteName: string; readonly test: TestCaseResult; }`

`TestResultsSourceSummary { readonly total: number; readonly passed: number; readonly failed: number; readonly skipped: number; readonly running: number; }`

**Properties:** `suites: readonly TestSuiteResult[] = []` (attribute: false) — `TestSuiteResult { id: string;
name: string; tests: readonly TestCaseResult[] }` and `TestCaseResult { id: string; name: string; status:
TestStatus; durationMs?: number; message?: string }`, with `TestStatus = 'passed' | 'failed' |
'skipped' | 'running'` (all three exported here). `statusFilter: readonly TestStatus[] =
[]` (attribute: false) — empty shows every status. `runId: string | null = null` (attribute
`run-id`) identifies the source run, and `runState: TestRunState = 'idle'` (attribute `run-state`,
reflected) exposes its lifecycle. `withoutAutoExpandFailures: boolean = false`
(attribute `without-auto-expand-failures`) keeps failed rows collapsed until the user expands them.
A duration renders only when it is finite and non-negative;
invalid/negative values are omitted rather than reaching `Intl.NumberFormat`. Empty/blank suite and
test ids are omitted; retained suite ids, then test ids within each suite, use deterministic
first-wins identity. The vocabulary is deliberately a test runner's four outcomes: `error`,
`timedOut` and `broken` count as `failed`, and every other runtime status — including the
`pending`, `incomplete` and `cancelled` states of `lr-task-list`, `lr-research-progress` and the
agent-run family — normalizes once to the localized neutral `skipped` state, so every accepted row
contributes to one coherent summary count and renders a label/glyph.

Legacy normalization retains the complete canonical input once with O(n) rows/indexes, yielding
after at most 500 combined suite/test positions. It normalizes status once per corpus; filtering
may still traverse O(n) records. New input/source entry cancels older staged work, and
`updateComplete` waits for the current normalization and render. Oversized aggregate row text or
identity fails visibly with unknown counts in `input-error`; caller arrays and slotted DOM remain
host-owned. Summary counts cover the complete normalized input. At most 1,000 rows mount for the active filter;
manually expanded identities reserve positions first, failed rows next, then ordinary input-order
rows. A localized `[part="limit"]` note exposes truncation without losing the complete counts.

**Slots:** `detail-{encodedSuiteId}:{encodedTestId}` — collision-free suite-scoped rich detail for
a test. Derive the complete name with the exported
`testResultDetailSlotName(suiteId, testId)` helper. Well-formed ids use `encodeURIComponent`
segments; isolated UTF-16 surrogates, which that built-in rejects, use deterministic uppercase
`%uXXXX` code-unit escapes. It renders after the plain `message` once expanded (for example, suite
`unit` and test `same` use `slot="detail-unit:same"`). This is the only detail slot the component
reads, and exactly one is mounted per row. Other `detail-*` spellings are never slotted. Slot listeners remain mounted while detail is absent,
so appending matching slotted content after the component's first render immediately enables the
row's disclosure.

**Events:** cancelable `lr-toggle-request` (`detail: { suiteId, testId, expanded }`, the requested state), `lr-test-select` (`detail: { suiteId: string; testId: string }`, a test row's name was
activated), cancelable `lr-filter-request` (`detail: { statuses: TestStatus[] }`, the requested filter set; `preventDefault()` keeps the current filter), `lr-filter-change` (`detail: { statuses: TestStatus[] }` — the complete next filter set; the
component updates its own `statusFilter` first, then emits). A filter change announces how many tests remain shown
(with `dataSource`, once the filtered page settles: its `total` out of the whole-run `summary.total`),
and `lr-toggle` (`detail: { suiteId: string; testId: string; expanded: boolean }`, a row's failure
detail was expanded/collapsed). The suite-scoped identity shape is invariant even when `testId` is
globally unique. Manual expansion state is keyed by that same suite+test pair.
Each expand/collapse action's localized accessible name includes both suite and test names, so
repeated row controls remain distinguishable. The name is the constant `testResultsToggleTest`
(`Details: {name}`) in both states while `aria-expanded` carries the state, and the visible label
reads `details`; override the visible word and its contextual name together so the visible words
stay inside the accessible name. Neighboring provider rows of one suite share
one named list; a suite whose rows are interleaved with others gets one list per run of rows.

Passed, failed, and skipped rows use language-neutral decorative marks (`✓`, `×`, and `–`); the
adjacent localized status word carries the meaning. Running rows use the decorative spinner.

**Statuses, durations and toggles:** a result whose `status` is `error`, `timedOut` or `broken` counts as `failed` (other unknown values stay `skipped`), and durations use the shared short format (`850ms`, `65.4s`). `lr-toggle-request` (`detail: { suiteId, testId, expanded }`) is a cancelable proposal dispatched before a failure detail toggles; preventing it keeps the row unchanged.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `summary` (the status-count strip), `count` (carries `data-status`), `filter`,
`filter-toggle` (carries `data-status`/`aria-pressed`), `suite`, `suite-header`, `test` (carries
`data-status`), `test-status`, `test-name`, `test-duration`, `test-expand-toggle`, `failure`
(hidden while collapsed), `failure-message`, `limit`, `input-error` (rejected legacy snapshot), and `empty`.

`source-status` is the loading or failure text, for a provider and for a large assigned array still
being prepared. With `dataSource` set, additional CSS parts are `source-retry` (retry
the current failed provider request), and `source-pagination` (provider page controls).

**Themeable custom properties:** `--lr-test-results-filter-active-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-test-results-filter-active-border-color` (default
`var(--lr-color-brand)`) and `--lr-test-results-filter-active-color` (default
`var(--lr-color-brand)`) — the background, border color and text color of a pressed (active) status
filter toggle. The background is also the base its hover/press mixes from. All three follow the state-scoped-property convention described under
`lr-span-waterfall`: inline `var()` fallbacks rather than `:host` declarations, so each can be set on
the element or on any ancestor. They exist because
`::part(filter-toggle)[aria-pressed='true']` is invalid CSS — Shadow Parts forbids an attribute
selector after `::part()` — so restyling the pressed state otherwise meant overriding the
library-wide brand tokens. Per-result status foregrounds are independently exposed through
`--lr-test-results-passed-color` (default `var(--lr-color-success)`),
`--lr-test-results-failed-color` (default `var(--lr-color-danger)`),
`--lr-test-results-skipped-color` (default `var(--lr-color-text-quiet)`), and
`--lr-test-results-running-color` (default `var(--lr-color-brand)`).
`--lr-test-results-spinner-size` (default `var(--lr-size-1em)`) controls the composed spinner's
diameter in a running test row without requiring an override of `lr-spinner`'s token.
