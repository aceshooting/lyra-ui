<!-- GENERATED from llms/agent-tools/lr-eval-run.md -->

# `lr-eval-run`

- **Import** `import '@aceshooting/lyra-ui/components/lr-eval-run.js';` (stable alias, registers tag)
- **Class** `LyraEvalRun`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `9.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 26 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-eval-run`

Evaluation-batch progress view with overall progress and one disclosure per example. Inputs and
outputs may render as Markdown or code, with optional grounding and tool-trace sections.

**Properties:**

- `examples: readonly EvalExampleResult[] = []` (attribute: false) — `EvalExampleResult { id:
string; label?: string; status: AgentStatusPresentation; input: EvalContent; output:
EvalContent; grounding?: GroundingAssessment; citations?: readonly Citation[]; toolTrace?:
readonly ToolTimelineEntry[] }`
  (exported here). `AgentStatusPresentation` extends the shared **`AgentStatus` from
  `@aceshooting/lyra-ui/ai`** with optional caller presentation `{ label?, variant?, terminal?,
active? }`. `label` and `variant` customize application-defined lifecycle display, `message`
  renders as status detail, and `terminal` controls completion counting (falling back to the built-in
  `done`/`error`/`cancelled` map). This preserves the shared run-lifecycle vocabulary rather than
  inventing a parallel pass/fail enum; rubric scoring is `lr-eval-result`'s job, not this one's.
  `EvalContent { text: string; format?: EvalContentFormat; language?: string }` keeps
  each payload's rendering metadata together. `EvalContentFormat = 'markdown' | 'code'` —
  `'markdown'` (the default when unset) renders via `lr-markdown`; `'code'` uses `lr-code-block`
  and consults that payload's `language` for shiki.
  `grounding`/`citations` (both from `@aceshooting/lyra-ui/ai`) compose directly into
  `lr-grounding-summary`'s `assessment`/`citations`, and `toolTrace` directly into
  `lr-tool-timeline.entries` — no adapters. `citations` is consulted only while `grounding` is also
  set; an omitted `grounding` or empty `toolTrace` renders no such section for that example. `label`
  falls back to a localized "Example {index}" (1-based, array order). Controlled and never mutated;
  empty/blank ids and later duplicate example ids are omitted before progress, disclosure state, and correlated child
  events are derived. A valid-id streaming example whose `status`, `input`, or `output` has not
  arrived yet remains visible: status defaults to idle and either missing content payload renders
  as empty Markdown until the host replaces the collection. Assign a new array to update; mutating an array and assigning it again does not.
- `total: number | null = null` — the batch's expected total example count. `null` derives it from
  `examples.length`; set it explicitly while a batch is still streaming and the eventual total is
  already known. An explicit total below the current observed count is raised to `examples.length`,
  so progress never reports an impossible total
- `label?: string` — header label and accessible-name source; omission localizes "Evaluation run",
  and an explicit `''` is kept
- `headingLevel: LyraHeadingLevel = '4'` (attribute `heading-level`) — level of each example's
  section headings (input, output, grounding, tool trace); `'none'` drops heading semantics

**Announcements:** nothing is announced for the first render. After it, a change of an example's status
is announced politely, and `error` assertively. `running`, `done`, `error`, `cancelled`, `waiting-input`
and `waiting-approval` have their own localized sentence ("{label} started", "{label} needs input", ...);
`queued`, `collecting` and application-defined statuses announce "{label}: {status}" using the status's
localized name or its `label`; `idle` is silent.

**Events:** cancelable `lr-toggle-request` (`detail: EvalExampleToggleDetail`, the proposed state)
before a summary activation expands or collapses an example — preventing it keeps the example as is
and no `lr-example-toggle` fires; `lr-example-toggle` (`detail: EvalExampleToggleDetail` =
`{ exampleId: string; expanded: boolean }`), `lr-example-citation-select` (`detail: EvalCitationSelectDetail` = `{ exampleId:
string; citation: Citation }` — the nested `lr-grounding-summary`'s own `{ citation }` correlated
with the example it came from, so a host needn't walk the DOM), `lr-example-citation-open` (same
detail, for a citation's full-preview request), `lr-approval-decision-request`
(`detail: EvalToolApprovalDetail` = `ToolTimelineApprovalDetail & { exampleId: string }` =
`{ invocationId: string; approved: boolean; args?: unknown; sourceKey?: string; waitUntil?: ApprovalWaitUntil; exampleId: string
}`). It has the same name as on `lr-tool-timeline` and `lr-approval-queue`; `exampleId` tells an
evaluation decision apart. Listeners on or above the component, capturing ones included, get exactly
one request per decision. It is cancelable: `preventDefault()` stops the decision and keeps the
nested dialog pending with its current edited arguments while the host resolves asynchronous
validation. The component also contains and correlates other composed
child events as `lr-example-claim-select` (`{ exampleId, claim }`),
`lr-example-tool-activate` (`{ exampleId, invocationId, sourceKey? }`), and
`lr-example-tool-render-error` (`{ exampleId, invocationId, sourceKey?, toolName, error }`).

**Methods:** `finalizePendingApproval(exampleId: string): void` closes the vetoed approval of that
example's nested timeline after the host persisted it, and `revertPendingApproval(exampleId: string):
void` releases it for a retry; both are no-ops while the example is collapsed or gone.

**Registration:** an expanded example registers only the views it uses. Markdown and code follow
the input and output formats. Grounding and the tool timeline load only with their corresponding
data. If a download fails, expanded examples that need that view show `part="load-error"`
(`evaluationRunDetailsLoadError`). Other examples continue rendering. The failure is announced,
and reopening an affected example retries it. The render-limit notice is a `role="note"` and
is announced when it first appears.


**CSS parts:** `base`, `header`,
`header-label`, `progress`, `summary`, `counts`, `count`, `examples`, `example`, `example-summary`,
`example-label`, `example-status`, `example-status-message`, `input-section`, `input`, `output-section`, `output`,
`grounding-section`, `grounding-summary`, `tool-trace-section`, `tool-trace`, `section-heading`,
`live-region`, `empty`, `limit` (localized notice shown when `examples` exceeds the 500-row render
ceiling). Also `load-error` (the localized notice for views that failed to load, above the examples or in an expanded example).
