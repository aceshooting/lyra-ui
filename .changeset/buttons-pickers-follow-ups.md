---
'@aceshooting/lyra-ui': patch
---

Fix focus, draft and boundary edge cases in buttons and pickers:

- A disabled link-mode `lr-icon-button` stays unfocusable while a toolbar manages its tab stop; the toolbar's value applies again once the button is enabled.
- The `lr-rich-text-editor` toolbar moves its tab stop when a slotted item is disabled, hidden or enabled, so the toolbar always stays reachable with Tab.
- A link-mode `lr-button` swallows clicks in the same task its fieldset becomes disabled. `lr-button` and `lr-icon-button` relay no `focus` in the task that disables them.
- The country, currency, time-zone and unit pickers treat a choice withdrawn by a listener or a disabled fieldset as a veto: the popup stays open and the filter text is kept, instead of closing with `lr-hide`.
- `lr-combobox` with `commit="text"` commits typed text when focus leaves through the failed-source retry control, and stays open while focus is in `source-error` content that a wrapper forwards through a slot.
- Removing the `lr-combobox` `sync` attribute, or writing an unsupported value, unsets it and removes the attribute. A `sync` or `top-layer` change made together with a vetoed close now applies. `visible-options` shows the requested number of rows under an ancestor `transform: scale()`, and the closing popup honours a reduced-motion scope even with a custom `--hide-duration`.
- An `lr-option` that forwards its label through a slot follows `aria-hidden` on its ancestors.
- `lr-date-input` keeps a week shortened at `0000-01-01` or `9999-12-31` a single week when the first day of the week changes. A week selected in single mode becomes its first day when `granularity` returns to `day`, instead of an invalid value.
- `lr-date-picker` shows the full focus ring on a focused today month, year or decade, and no longer searches for a focusable day when every date is disabled.
- `lr-color-picker` discards a half-typed colour when the current value is assigned or its swatch is picked again, and arrow keys in the palette move focus to the swatch a listener selected instead, including black after it clears the value, and stay put when it makes the picker read-only.
- `lr-swatch-picker` ignores entries an `items` array only inherits at a sparse index, and stops reading an array as soon as one of its getters assigns `items` again.
