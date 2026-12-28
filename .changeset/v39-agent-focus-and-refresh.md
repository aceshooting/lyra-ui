---
'@aceshooting/lyra-ui': patch
---

Approvals and lists stay with what the user saw when the content changes:

- `lr-confirm-bar` with `escape-denies` denies one proposal per press of Escape, even if the key is held while the next one appears.
- `lr-agent-question` gives the focus to Decline when a question that arrived as submitted becomes answerable, and `lr-change-review` gives it to the file header when the whole file is replaced.
- `lr-todo-list` runs the item that was pressed when a refresh reorders items that look alike, and keeps the focus when another item with the same command arrives.
- `lr-message-feedback` keeps edited reasons, and does not bring back cleared ones, when the reason labels change while the panel is closed.
- Copy buttons in `lr-markdown` keep the focus on their own block when another block arrives above it, and report success only for the text that the block still has.
- `lr-diff-view` shows a diff that replaced another one while its list was failing to load.
- `lr-split-panel` no longer saves a drag under the `storage-key` of the next view.
- `lr-tab-group` follows label text inside open shadow roots.
- `lr-transcript-feed` stays in a long last entry when the feed grows past 200 entries, and `lr-chat-viewport` opens at the first unread message also when `lr-virtual-list` is defined later.
- The AG-UI adapter completes the tool calls of a message snapshot when their results arrive as later events.
