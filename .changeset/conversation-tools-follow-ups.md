---
"@aceshooting/lyra-ui": patch
---

Fix focus, controlled-value and large-input edge cases in conversation and agent-tools components:

- `lr-tool-param-form` replaces the partial number being typed when a new `value` brings the field's schema `default` back or cannot be retained, and its text, choice and boolean controls show a `value` that a listener assigns to reject an edit.
- `lr-json-schema-viewer` reads a sparse constraint array once, however many nodes share it, instead of walking its empty positions on every render.
- `lr-agent-workspace` accepts `composer-spellcheck="FALSE"` in any letter case, like the composer itself.
- `lr-permission-rules` and `lr-prompt-studio` announce a newly crossed size limit when the new data is assigned just before, or during, a move in the document.
- `lr-tool-call-block` keeps everything masked when an unreadable `redactedFields` list is read and written back, always reports the list it masks with, and keeps the rendered payload when the same paths are assigned again.
- `lr-tool-approval-dialog` focuses Deny, not Approve, when a listener opens the next proposal while an approval is settling.
- `lr-chat-viewport` finishes a keyboard scroll that returns to where it started and drops the key once the scrollbar is grabbed, so a later programmatic scroll no longer stops following.
- `lr-prompt-input` and `lr-prompt-queue` keep keyboard focus inside the component when read-only mode hides the focused button.
- `lr-model-select` and `lr-voice-picker` hide a custom error while they are disabled or read-only, and ignore interaction as soon as their fieldset is disabled.
- `lr-thread-list` no longer collapses a group that a `lr-group-toggle-request` listener removed, and no longer fires `lr-source-page-change` for a page the host assigned itself.
