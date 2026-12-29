<!-- GENERATED from llms/agent-tools/lr-subagent-panel.md -->

# `lr-subagent-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-subagent-panel.js';` (stable alias, registers tag)
- **Class** `LyraSubagentPanel`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/subagent-panel/subagent-panel.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `cancel`: `--lr-subagent-panel-compact-action-padding`; `model`: `--lr-subagent-panel-compact-font-size`; `retry`: `--lr-subagent-panel-compact-action-padding`; `run-trigger`: `--lr-subagent-panel-compact-trigger-gap`, `--lr-subagent-panel-compact-trigger-padding`; `task`: `--lr-subagent-panel-compact-font-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-subagent-panel`

Controlled nested-agent hierarchy with lifecycle badges, task/model context, guarded progress,
selection, cancel, and retry intents. `SubagentRun.parentId` creates nesting; cycles and orphan
parents remain renderable instead of recursing forever.

Arrow keys navigate the tree from a row or its main trigger. Cancel and Retry keep native
button keyboard behavior. The displayed truncation notice has the `note` role.

**Properties:** `runs: readonly SubagentRun[] = []` (attribute: false);
`selectedRunId: string | null = null` (attribute `selected-run-id`); `label?: string` — an
accessible-name override for the tree or navigation list, where omission reads back `undefined` and
localizes the default while any supplied string, including `''`, renders verbatim; `size: LyraSize
= 'm'` (reflected) — density on the shared size scale: `s` (and the smaller `xs`/`2xs`) tightens
run-row padding/gaps and shrinks the task/model text, the same density convention
`lr-task-list`/`lr-stack-trace`/`lr-thinking-panel`/`lr-terminal` already pair with `frame`; purely a
density knob, since each run's own border stays, so reach for `frame="plain"` to drop the chrome
entirely. `frame: LyraFrame = 'card'` (reflected) — container treatment for each run
row, in the library-wide `frame` vocabulary (`'card' | 'plain'`). `'card'` keeps each run's own
border/radius; `'plain'` drops it, for a transcript or message-bubble context that already draws its
own border around a nested `<lr-subagent-panel>` and would otherwise double it.
`truncate: boolean = false` (reflected) — keeps each run's label or link on one line and ends it with
an ellipsis when it does not fit; the full label stays in the accessible name, and a cut label
shows it as a `title` under the pointer. It covers `runs` and `navigationRuns`. Without it a long
label wraps.
`SubagentRun = { id: string; parentId?: string; label: string; status: AgentStatusKind; task?:
string; model?: string; readonly progressRatio?: number; startedAt?: number; endedAt?: number;
metadata?: Record<string, unknown> }`. `progressRatio` represents completion from `0` to `1`,
inclusive.
Empty/blank run ids are omitted and later duplicate ids are ignored before hierarchy, focus,
counts, selection, and events.

**Events:** `lr-run-activate` (`{ runId, run }`), `lr-run-cancel` (`{ runId }`), and
`lr-run-retry` (`{ runId, attempt }`; `attempt` counts requests for that displayed run,
starting at 1. Removing a run from the displayed set resets its counter). Cancel and Retry check that the rendered run still exists and allows
that action before emitting.

**Keyboard, selection and events:** one tree item is in the tab order at a time, followed by that row's own trigger, cancel and retry buttons, and ArrowRight/ArrowLeft move to the first child / parent (swapped under RTL) beside ArrowUp/Down, Home/End and Enter/Space. The selected run is `aria-selected` on its tree item, and a selection made after mount is reserved inside the 500-row cap. `lr-run-cancel` (`detail: { runId }`) is the cancellation request. Unknown status kinds render title-cased.

**CSS parts:** `base`, `list`, `run`, `run-selected`, `run-row`, `run-trigger`, `label`, `status`,
`task`, `model`, `progress`, `actions`, `cancel`, `retry`, `limit`, `empty`, `run-link`, `detail`.

At most 500 runs render, and visual indentation is capped at 12 levels while ARIA hierarchy keeps
the logical depth. When `selectedRunId` names a run beyond the 500-run ceiling, that run and its
resolvable ancestor chain reserve positions inside the cap ahead of ordinary array order, so the
controlled selection remains visible. The visible `limit` text is ordinary and non-live; newly
reaching or changing the run ceiling after the initial baseline appends the localized message to the
shared polite light-DOM announcement sink, while initial and reconnect renders stay silent. The
roving treeitem accepts
Enter/Space as well as pointer activation for `lr-run-activate`; cancel/retry action names include the
run label so repeated row actions remain distinguishable to assistive technology. Progress is finite
and clamped. **Slots:** none.
**Optional peer deps:** none.

`navigationRuns: readonly SubagentNavigationRun[] | null = null` is a property-only input.
An array switches the panel to nested-list navigation, including `[]` for the empty state.
Assign `null` to return to the `runs` tree.

`SubagentNavigationRun` has `id: string`, `label: string`, and optional `parentId`, `task`,
`model`, `detail`, `href`, `target`, and `rel` strings, `status: AgentStatusKind`, and
`progressRatio: number`. A usable `href` renders a native link (`run-link`) with the run's visible
label. Omitted or rejected URLs render structural rows. Set the property-only
`navigationDetailRenderer: ((run: SubagentNavigationRun) => TemplateResult | undefined) | undefined`
to render inline content inside the row's `detail` part. An omitted renderer or an `undefined` return
uses the run's plain `detail` text. Links support normal browser link interactions and apply the
library's guarded `rel` when `target` is set. A matching `selectedRunId` sets `aria-current="page"`
on a linked row's link and `aria-current="true"` on a structural row's list item.
The application controls `selectedRunId` from its current route. Navigation uses the links'
native tab order and emits no run activation, cancellation, or retry events.

```ts
import '@aceshooting/lyra-ui/components/lr-subagent-panel.js';
import type { SubagentNavigationRun } from '@aceshooting/lyra-ui/components/lr-subagent-panel.js';
import { html } from 'lit';

const navigationRuns: readonly SubagentNavigationRun[] = [
  { id: 'report', label: 'Report preparation' },
  { id: 'research', parentId: 'report', label: 'Research', href: '/runs/research', detail: '12 sources' },
  { id: 'review', parentId: 'report', label: 'Review', href: '/runs/review', status: 'running' },
];

const panel = html`
  <lr-subagent-panel
    label="Report runs"
    selected-run-id="research"
    .navigationRuns=${navigationRuns}
  ></lr-subagent-panel>
`;
```

**Additional API surface:**

- `part="limit"` — Resource-ceiling status shown when additional runs are omitted.
- `--lr-subagent-panel-selected-border-color` — Selected run border; under `frame="plain"` it paints the
  selected row's inline-start rule instead. Default: `var(--lr-color-brand)`.
- `--lr-subagent-panel-progress-track` — Progress track. Default: `var(--lr-color-border)`.
- `--lr-subagent-panel-progress-fill` — Progress fill. Default: `var(--lr-color-brand)`.
- `--lr-subagent-panel-compact-trigger-padding` — `[part="run-trigger"]` padding while `size` is
  `s` or smaller. Default: `var(--lr-space-2xs) var(--lr-space-s)`.
- `--lr-subagent-panel-compact-trigger-gap` — Gap between `[part="run-trigger"]`'s
  label/status/task/model/progress at that size. Default: `var(--lr-space-2xs)`.
- `--lr-subagent-panel-compact-font-size` — `[part="task"]`/`[part="model"]` font size at that
  size. Default: `var(--lr-font-size-2xs)`.
- `--lr-subagent-panel-compact-action-padding` — `[part="cancel"]`/`[part="retry"]` padding at that
  size. Default: `var(--lr-space-2xs)`.
- `--lr-subagent-panel-bg` — Resting fill of each run row's trigger and action buttons.
  Hover and press follow `--lr-subagent-panel-hover-bg`, so retune both together.
  Default: `var(--lr-color-surface)`.
- `--lr-subagent-panel-hover-bg` — Hovered fill of each run row's trigger and action
  buttons. The pressed fill is this value mixed a further `--lr-color-mix-active` toward
  `--lr-color-mix-partner`, so retuning hover carries the press with it.
  Default: `var(--lr-color-surface-raised)`.
- `--lr-subagent-panel-border-color` — Each run row's border and its action divider. A selected row
  still uses `--lr-subagent-panel-selected-border-color`. Default: `var(--lr-color-border)`.
- `--lr-subagent-panel-radius` — Each run row's corner radius; `frame="plain"` still squares them.
  Default: `var(--lr-radius)`.
