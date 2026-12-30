---
"@aceshooting/lyra-ui": patch
---

- `lr-chat-composer`: disabling it while the focus is in its "More" popup moves the focus to the nearest control instead of losing it.
- `lr-agent-question`: a key still held from the previous question no longer types into the next one.
- `lr-style-panel`: the popover of `openAccentPicker(anchor)` always closes when its anchor is removed; `lr-hide` cannot be cancelled then.
- `lr-checkbox-group`: an option leaves the value at once when an element around it moves out of the options.
- `lr-radio`: a change of its `slot` attribute puts it into or out of its group at once.
- `lr-accordion`: `collapseAll()` asks each open item once, also right after items were added.
- `lr-subagent-panel`: the `title` of a cut label follows a new width while the pointer rests on it.
- `lr-condition-builder` and `lr-graph-query-builder` name their limit also when no entry of a cut list could be used, and a later field no longer hides an earlier cut.
