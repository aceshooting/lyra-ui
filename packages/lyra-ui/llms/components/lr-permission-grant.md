<!-- GENERATED from llms/agent-tools/lr-permission-grant.md -->

# `lr-permission-grant`

- **Import** `import '@aceshooting/lyra-ui/components/lr-permission-grant.js';` (stable alias, registers tag)
- **Class** `LyraPermissionGrant`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/permission-grant/permission-grant.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 11 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-panel-frame-bg`, `--lr-panel-frame-border-color`, `--lr-panel-frame-padding`, `--lr-panel-frame-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-permission-grant`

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

`lr-permission-grant` presents one host-defined permission request using its `requestId`, optional
visible `label`, `description`, and caller-supplied `scope`. Its controlled `status` is `'pending'`,
`'approved'` (alias `'granted'`), or `'denied'`; unknown values read as `'pending'`. Only a pending
request displays actions; once settled, focus on a decision button moves to the `status` text. When
`requestId`, `label`, `description` or `scope` changes, the request gets new buttons: a press begun on
the old ones decides nothing, and focus on one of them moves to Deny. The buttons emit
`lr-permission-decision` with `{ requestId, decision }`, where decision is `'allow-once'`,
`'allow-session'`, or `'deny'`. A missing/blank identity and `disabled` state gate every action.
The host must validate the displayed scope, authorize the operation, persist any decision, and
update `status`; this presentation component does none of those things itself. Host `aria-label`
overrides the internal group name.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the permission request. |
| `legend` | Visible request label. |
| `description` | Host-supplied request description. |
| `scope-label` | Localized scope label. |
| `scope` | Host-supplied requested scope. |
| `scope-row` | Scope label and value row. |
| `status` | Localized controlled request status (`tabindex="-1"`). |
| `actions` | Decision buttons, shown only while pending. |
| `decision` | One `<lr-button>` decision control, themed through the shared `--lr-button-*` tokens. |
| `decision-base` | A decision button's internal control (forwarded from `<lr-button>`). |
| `decision-label` | A decision button's label wrapper (forwarded from `<lr-button>`). |


**Events:** non-cancelable `lr-permission-decision` (`detail: { requestId, decision }`) reports the host’s authorization choice; the component does not authorize or persist the operation. The event is itself the request: a click changes no state, so there is nothing to veto. To refuse or defer a decision, leave `status` at `pending`; to settle it, assign `status`.
```ts
import '@aceshooting/lyra-ui/components/lr-permission-grant.js';

element.addEventListener('lr-permission-decision', (event) => {
  const { requestId, decision } = (event as CustomEvent).detail;
  // Validate the host-owned request and scope, then authorize and persist as appropriate.
});
```
