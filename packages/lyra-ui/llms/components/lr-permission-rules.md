<!-- GENERATED from llms/agent-tools/lr-permission-rules.md -->

# `lr-permission-rules`

- **Import** `import '@aceshooting/lyra-ui/components/lr-permission-rules.js';` (stable alias, registers tag)
- **Class** `LyraPermissionRules`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/permission-rules/permission-rules.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 11 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-panel-frame-bg`, `--lr-panel-frame-border-color`, `--lr-panel-frame-padding`, `--lr-panel-frame-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-permission-rules`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

`lr-permission-rule-change-request` carries `{ ruleId, decision }`. Cancel it to suppress the subsequent `lr-permission-rule-change` notification.

Set `--lr-decision-legend-font-size` to size the panel legend.

`lr-permission-rules` presents an ordered, controlled set of host-defined permission rules. Each
rule has a stable `id`, visible `label`, optional `description`, visible caller-supplied `scope`,
and `decision: 'allow' | 'ask' | 'deny'`. The native select emits
`lr-permission-rule-change` with `{ ruleId, decision }`; the component never evaluates policy or
changes the supplied decision. Reassign a new `.rules` array after host updates. Blank identities
are skipped, duplicate identities retain the first valid item, and at most 100 rows are mounted;
reaching that cap after mount is announced politely and the `limit` notice is a `role="note"`. A rule
without a string `label` and `scope`, or whose `decision` is outside `allow | ask | deny`, is omitted.
Tab visits each decision select in rule order. When an update removes, disables or makes readonly
the focused select, focus moves to the same rule's select, then a neighbouring rule's, then the
legend while it has visible text, then the group itself (`base`), or the rule list while `disabled`;
these fallbacks carry `tabindex="-1"`. A locale or `.strings` change does not re-announce the limit.
`disabled` removes the decision selects from interaction; `readonly` renders each decision as plain
text (no select, so nothing reads as operable), and refuses every change. A blank rule `label` names its select from the
`scope`. `label` names the visible group; host `aria-label` overrides the internal group name.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the permission rules. |
| `legend` | Visible group label; while nonblank, the first focus fallback when no decision select remains operable. |
| `list` | Rendered rule rows. |
| `rule` | One rule row. |
| `rule-label` | Host-supplied rule label. |
| `rule-copy` | Rule label and description text. |
| `description` | Optional host-supplied description. |
| `scope` | Localized scope label and supplied scope. |
| `decision` | Native decision select, or plain text while `readonly`. |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid rules were supplied. |


**Events:** Cancelable `lr-permission-rule-change-request` (`detail: { ruleId, decision }`)
proposes a decision change. Unless vetoed, non-cancelable `lr-permission-rule-change` carries
the same detail. The host evaluates policy and updates the controlled collection.
```ts
import '@aceshooting/lyra-ui/components/lr-permission-rules.js';
import type { PermissionRule } from '@aceshooting/lyra-ui/components/agent-tools/permission-rules/permission-rules.class.js';

const rules: PermissionRule[] = [
  { id: 'read', label: 'Read records', scope: 'records:read', decision: 'ask' },
];
```

```html
<lr-permission-rules></lr-permission-rules>
```

```ts
element.addEventListener('lr-permission-rule-change', (event) => {
  const { ruleId, decision } = (event as CustomEvent).detail;
  // Validate/evaluate and apply the host's own policy, then reassign a new `rules` array.
});
```
