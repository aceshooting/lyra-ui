---
"@aceshooting/lyra-ui": minor
"@aceshooting/lyra-gen": patch
"@aceshooting/lyra-live": patch
---

- Forced colors follow one rule: an enabled selected or pressed control is filled with the selection color and draws its focus, hover and press outlines in the text color of that fill, and a disabled one has gray text and no fill. This now holds in `lr-compare-panel`, `lr-prompt-studio`, `lr-agent-eval-dashboard`, `lr-agent-trace`, `lr-approval-queue`, `lr-subagent-panel`, `lr-eval-dataset`, `lr-widget`, `lr-flow-canvas`, the playback control of `lr-map` and the `lr-gen-devtools` inspector. The color keys of the `lr-map` layer list stay visible.
- `lr-drilldown-panel`: new `without-focus`, the name `lr-entity-card` and `lr-entity-dossier` use. `without-focus-button` still works and is deprecated.
- Documented custom properties count when they are set with `::part()` on the part that uses them: in `lr-activity-feed`, `lr-code-block`, `lr-code-editor`, `lr-combobox`, `lr-flame-graph`, `lr-markdown`, `lr-message-actions`, `lr-reorder-item`, `lr-tree-select` and `lr-live-chat`.
- `lr-code-block`: in a dark theme, a block without syntax colors keeps the colors set on its parts.
- `lr-code-editor`: the line-number gutter has the same fill as the editor in every `appearance`, and covers the scrolled code with `appearance="plain"`.
- `lr-color-picker`: only a swatch that is not available is dimmed; the swatches of a read-only picker keep their real color.
- `lr-flame-graph`: the hover and focus outlines of the canvas are no longer cut off.
- `lr-masonry`: a nested masonry with an empty or invalid `gap` uses its own default instead of the gap of the one around it.
- `lr-subagent-panel`: hovering an action paints exactly `--lr-subagent-panel-hover-bg`, and pressing it goes one step further.
- `lr-tab-group`: a served tab link shows its pressed fill.
