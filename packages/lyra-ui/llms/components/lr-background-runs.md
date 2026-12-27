<!-- GENERATED from llms/agent-tools/lr-background-runs.md -->

# `lr-background-runs`

- **Import** `import '@aceshooting/lyra-ui/components/lr-background-runs.js';` (stable alias, registers tag)
- **Class** `LyraBackgroundRuns`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/background-runs/background-runs.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-panel-frame-bg`, `--lr-panel-frame-border-color`, `--lr-panel-frame-padding`, `--lr-panel-frame-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-background-runs`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

`lr-background-runs` displays controlled run records with statuses `queued`, `running`,
`collecting`, `waiting-input`, `waiting-approval`, `completed`, `failed`, and `cancelled`. Open
buttons emit `lr-run-activate` (`{ runId, run }`); active (queued, running, collecting and waiting)
records also offer Cancel and emit `lr-run-cancel` (`{ runId }`). Terminal runs cannot
request cancellation. The component does not poll, schedule timers, start runs, or change status.
Assign a new `.runs` array after host updates; collection snapshots keep the first nonblank identity
and mount no more than 100 rows. `disabled` gates every action. Host `aria-label` names the group.

Set `--lr-decision-legend-font-size` to size the panel legend, as on the sibling panels.

Tab enters the current row's actions. Up, Down, Home and End move between rows and keep the
same action when available. A narrow layout stacks status and actions below the run label.
A polite announcement accompanies the first transition past the 100-row display limit; a later
locale or `.strings` change does not repeat it.

**Statuses and events:** the shared active `AgentStatusKind` states `collecting`, `waiting-input`
and `waiting-approval` render with the agent-run labels and, like `queued` and `running`, offer
Cancel. The shared agent spellings `done`/`success`/`complete` render as `completed` and `error` as
`failed`. An explicit foreign status keeps its row and shows localized
neutral `Unknown`, without a Cancel action. Existing component-specific status translations and
`.strings` overrides still name recognized states. `lr-run-activate` (`detail: { runId, run }`) requests
opening a run; `run` is a frozen snapshot of the assigned record for that id, original `status`
spelling included, the same shape `lr-subagent-panel` emits.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the runs. |
| `legend` | Visible component label. |
| `list` | Run rows. |
| `run` | One row, keyed by `data-run-id`. |
| `run-copy` | Run label and description. |
| `label` | Host-supplied run label. |
| `description` | Optional host-supplied run description. |
| `status` | Localized controlled status. |
| `actions` | Open and optional cancel controls. |
| `open` | Native open button. |
| `cancel` | Cancel button, present only for active (queued, running, collecting or waiting) runs. |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid runs were supplied. |


**Events:** non-cancelable `lr-run-activate` (`detail: { runId, run }`) requests opening a run. Non-cancelable `lr-run-cancel` (`detail: { runId }`) requests cancellation and is emitted only for active runs; terminal runs cannot emit it. The host performs the operation and publishes updated state.
```ts
import '@aceshooting/lyra-ui/components/lr-background-runs.js';
import type { BackgroundRun } from '@aceshooting/lyra-ui/components/agent-tools/background-runs/background-runs.class.js';

const runs: BackgroundRun[] = [
  { id: 'index', label: 'Index the project', status: 'running' },
];
element.runs = runs;
element.addEventListener('lr-run-cancel', (event) => {
  const { runId } = (event as CustomEvent).detail;
  // Request cancellation from the host's run service and publish its new status.
});
```
