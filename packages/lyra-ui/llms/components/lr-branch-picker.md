<!-- GENERATED from llms/conversation/lr-branch-picker.md -->

# `lr-branch-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-branch-picker.js';` (stable alias, registers tag)
- **Class** `LyraBranchPicker`, unregistered from `@aceshooting/lyra-ui/components/conversation/branch-picker/branch-picker.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 6 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-branch-picker`

For the previous and next buttons, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

Set `disabled` to disable both chevrons and their toolbar actions while preserving the current position.

The "‹ Version 2 of 5 ›" navigator across regenerated/edited variants of one message. Pure controlled: it
never mutates its own `index` — the same contract `<lr-pagination>` already establishes for
`page`. The host listens for `lr-branch-change`, swaps the displayed branch content, and applies
the new `index` back. Renders nothing at all while `count < 2`, so a host can bind it unconditionally
on every message regardless of whether that message actually has multiple branches yet.

**Properties:** `index: number = 0` (reflected) and `count: number = 1` (reflected) — the current
0-based branch and the total branch count. `disabled: boolean = false` (reflected) — disables both
chevrons and toolbar actions while preserving position. `label?: string` — accessible name for the group.
Omitting it localizes the default `branchPickerLabel` message; an explicit empty string suppresses
that default and renders no label.

**Methods:** `focus(options?)` forwards to the currently enabled chevron (falling back to the first
rendered chevron), `blur()` blurs both chevrons, `click()` activates that same enabled target, and
`getToolbarActions()` returns the ordered logical actions used by an enclosing message toolbar.

**Events:** `lr-branch-change` — a branch navigation was requested. `detail: { index }`, always a
valid target (never past either bound); the consumer applies `index` after switching the displayed
branch content. When an applied index disables the focused chevron, the opposite chevron takes
focus. `lr-toolbar-actions-change` is the no-detail coordination event emitted when the
provider's logical toolbar actions change availability or order.

**CSS parts:** `base` (the group wrapper, `role="group"`), `previous-button`, `next-button`,
`previous-glyph` and `next-glyph` (the chevron inside each button — target these to swap the
arrow without restyling the button), and `position` (the visible "Version 2 of 5" text).
