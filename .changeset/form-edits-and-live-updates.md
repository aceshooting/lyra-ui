---
"@aceshooting/lyra-ui": patch
---

- If a new row and its defaults would exceed the form limit, `lr-tool-param-form` keeps existing entries, shows an error and sends no edit events.
- A disabled approval queue or tool timeline no longer leaves the approval dialog waiting for a decision.
- `lr-comment-thread` checks that an action is still allowed after the request. Disabling the thread for a moment keeps unsent drafts. A Restore button for a previous checkpoint cannot open confirmation for its replacement.
- `lr-chat-viewport` and `lr-rubric-form` follow controls registered later in their own scope. Replacing a swatch palette no longer drops an immediate focus or click.
- In dark mode, highlighted code lines keep their background behind the text in both code block variants. Charts ignore activation when the data has changed since the displayed marks were drawn.
- `lr-data-grid` updates row keys, replaces formatted content with plain text and refreshes visible columns backed by the same data as a hidden column.
- After server rendering, gauges preserve the supplied role and accessible name, and emoji grids reflow when shown or resized.
- Org charts honor branch commands issued with new data or a new expansion depth.
- Date changes report the value from before the pick even when an input listener writes a new value. The keypad ignores extra digits in a full masked field.
- Labels referenced by `aria-labelledby` include hidden details when an ancestor hides the label. A picker's own hidden option slot leaves its labels unchanged.
