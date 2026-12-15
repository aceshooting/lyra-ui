---
'@aceshooting/lyra-ui': patch
---

Harden `lr-select`, `lr-radio`, `lr-radio-button` and `lr-radio-group`.

`lr-select`: a committed `''` that no `<lr-option value="">` claims now stays out of every public
reading, so chip removal, Backspace, `selectedData`, the joined label, `getTag` indexes, the
`multiple`-off collapse and the `lr-change-request`/`lr-change` details all stay aligned with the
visible selection. In `multiple` mode the chip row is inset past the `start`/`end` adornments, and
the `end` adornment stays at the inline end. Under `appearance="accent"` chips, remove buttons, the
clear button and the unknown-value badge use the on-brand color. Type-ahead narrows from the current
match on multi-key prefixes, reads option availability live, and is inert under an ancestor
`<fieldset disabled>`. A throwing or non-function `getTag`/`getUnknownLabel` falls back to the
built-in rendering. Unsupported `size`, `appearance`, `placement`, `sync`, `label-display` and
`label-placement` values resolve to their defaults. Reduced motion now also stops the popup and
field transitions, and forced colors keep visible edges on filled, accent and plain triggers, chips
and badges. A disabled control's `reportValidity()` no longer leaves it in `user-invalid` once
re-enabled.

`lr-radio-group`: `null` clears the selection while `''` selects an `<lr-radio value="">`, an
authored `value=""` default survives `form.reset()`, the Shoelace `default-value` attribute applies
on upgrade, `checkValidity()` reflects same-task child changes, focus moves to the current tab stop
when the focused radio is removed, disabled, hidden or inerted, and a request listener that changes
the acted-on radio's value cancels the commit. Unsupported `orientation`, `size`, `label-display`
and `label-placement` values resolve to their defaults, and membership observation ignores
unrelated attribute churn in named slots.

`lr-radio` and `lr-radio-button`: `null` or a removed `value` attribute restores `'on'` without
materializing the attribute, unsupported `size`/`appearance` values resolve to their defaults,
fieldset-disabled styling applies in the same task, and disabled controls use `GrayText` under
forced colors.
