---
"@aceshooting/lyra-ui": patch
---

- `lr-known-date`: a part with a space or a sign, such as `' 2026'`, keeps its text and is bad input. It no longer gives a `value`.
- `lr-animated-image`: assigning the same `src` loads the image again, as documented, so you can retry after `lr-error`.
- `lr-menu-item`: `--submenu-offset` counts away from the parent also when the submenu opens on the other side for lack of room.
- `lr-segmented`: `--lr-segmented-segment-min-inline-size` works with `label-break="word"`.
- `lr-scroller`, `lr-split-panel`, `lr-stepper` and `lr-tab-group`: keys and scroll buttons follow the CSS `direction` property when it differs from `dir`.
- `lr-multi-split`: a disabled split keeps the line between its other panes while one pane floats.
- `lr-rubric-form`: the space between fields is back, and `--lr-form-control-label-gap` sets the space under the main label.
- `lr-radio` keeps its invalid border under the pointer, and the selected button of `lr-period-picker` mixes its hover and pressed fill from `--lr-period-picker-pressed-bg`.
- `lr-locale-picker`, `lr-radio` and `lr-emoji-picker` read more of their tokens when you set them through `::part()`. A pressed plain locale picker follows `--lr-icon-button-hover-bg`.
- `lr-time-input`, `lr-key-value-input` and `lr-emoji-picker` dim their buttons once, not twice, while disabled.
- `lr-avatar-group`: the focus ring of the "+N" button encloses the whole disc.
- `lr-rich-text-editor`: the tick of a finished task looks the same in right-to-left text.
- With forced colors, selected, pressed, focused, invalid and disabled states are easier to tell apart in the emoji, time, code, phone, radio, key-value, Markdown, rich text, rubric and image editors.
