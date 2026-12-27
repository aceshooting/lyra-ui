<!-- GENERATED from llms/agent-tools/lr-connector-manager.md -->

# `lr-connector-manager`

- **Import** `import '@aceshooting/lyra-ui/components/lr-connector-manager.js';` (stable alias, registers tag)
- **Class** `LyraConnectorManager`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/connector-manager/connector-manager.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-panel-frame-bg`, `--lr-panel-frame-border-color`, `--lr-panel-frame-padding`, `--lr-panel-frame-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-connector-manager`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

Set `--lr-decision-legend-font-size` to size the panel legend. Positive and negative statuses use `--lr-decision-positive-color` and `--lr-decision-negative-color`.

`lr-connector-manager` displays host-owned connector records and emits explicit requests through
`lr-connector-action` (`{ connectorId, action: 'connect' | 'disconnect' | 'retry' }`). A
disconnected connector offers Connect, a connected connector offers Disconnect, an errored
connector offers Retry, and a connecting connector has no available action. A row whose `status`
is outside that set (a newer server state) still renders, as a neutral localized "Unknown" status
with no action, and a `kind` outside `'mcp' | 'connector'` simply omits the kind label. The component never
reads credentials, starts a server, or makes network requests. Error text is caller-supplied text
that the host has already localized. Assign a new `.connectors` array after host updates; the
component takes an owned snapshot, keeps the first nonblank identity, and renders at most 100 rows
keyed by id. `disabled` gates every action. Host `aria-label` names the internal group. An acted-on
connector's status changes are announced, and focus on its vanished action waits on `status` until
the next action appears. A host-driven loss on any other existing connector (`connected` to
`disconnected`, or into `error`) is announced politely with its name (`connectorManagerStatusChanged`).
A blank `name` falls back to the connector `id`, shown isolated left-to-right in `name` and used in
action names and announcements. The 100-row limit is announced once when it first applies, not again
when only its localized text changes. Tab visits each
row's action in order; a `connecting` or unknown row has none.

**Properties:** `label?: string` (attribute `label`) — visible group legend; when omitted or
`null`, the component uses the localized `connectorManagerLabel`, while an explicit empty string
remains empty visually, but the group keeps the localized accessible name when the legend is blank.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the connectors. |
| `legend` | Visible component label. |
| `list` | Connector rows. |
| `connector` | One row, keyed by `data-connector-id`. |
| `connector-controls` | Action area for a row. |
| `connector-copy` | Connector name, kind and description. |
| `name` | Host-supplied connector name. |
| `kind` | Localized connector kind. |
| `description` | Optional host-supplied description. |
| `status` | Localized controlled connection status (`tabindex="-1"`). |
| `error` | Optional host-localized error text. |
| `action` | The action `<lr-button>`, themed through the shared `--lr-button-*` tokens. |
| `action-base` | The action button's internal control (forwarded from `<lr-button>`). |
| `action-label` | The action button's label wrapper (forwarded from `<lr-button>`). |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid connectors were supplied. |


**Events:** non-cancelable `lr-connector-action` (`detail: { connectorId, action }`) requests a connect, disconnect, or retry operation; the host owns the operation and updates `connectors`. The event is itself the request: a click changes no connector state, so there is nothing to veto. To refuse an action, leave the row's `status` unchanged.
```ts
import '@aceshooting/lyra-ui/components/lr-connector-manager.js';
import type { AgentConnector } from '@aceshooting/lyra-ui/components/agent-tools/connector-manager/connector-manager.class.js';

const connectors: AgentConnector[] = [
  { id: 'files', name: 'Project files', kind: 'mcp', status: 'disconnected' },
];
element.connectors = connectors;
element.addEventListener('lr-connector-action', (event) => {
  const { connectorId, action } = (event as CustomEvent).detail;
  // Perform the approved host operation, then reassign connector status.
});
```
