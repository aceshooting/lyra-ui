---
'@aceshooting/lyra-ui': patch
---

- `lr-confirm-bar`, `lr-tool-approval-dialog` and `lr-tool-timeline`: an answer counts only for the proposal that was on screen. When the tool name, heading, key or arguments change, the question starts over with new buttons, and focus moves from the old button to Deny. A decision is no longer taken over for a proposal that replaced the shown one, also when a `waitUntil()` promise settles later.
- `lr-agent-question`, `lr-permission-grant`, `lr-compare-panel` and `lr-browser-frame`: a press on a question, permission, pair or controller that the page has just replaced does nothing until the new one is shown.
- `lr-agent-question`: in a scoped registry without `lr-tool-param-form` it shows its notice and no longer updates without end. A `value` or `status` assigned without a change no longer counts for a later `request-id`.
- `lr-context-inspector`: the text for the copy button is joined only when somebody copies.
- `lr-approval-queue`: when the collection limits leave requests out, it shows and announces how many are shown, and no longer says that the queue is empty.
- `lr-eval-dataset`: when an `lr-example-select-request` listener replaces the source, the old row is not selected.
- `lr-activity-feed`, `lr-agent-run`, `lr-artifact-panel`, `lr-compare-panel`, `lr-confirm-bar`, `lr-task-list`, `lr-test-results` and `lr-trace-tree` in a scoped registry without `lr-live-region` still announce and no longer throw. `lr-eval-run` without `lr-tool-timeline` ignores `finalizePendingApproval()` and `revertPendingApproval()`.
- `lr-budget-meter`: with `reached-at-limit`, whole numbers above 2^53 that differ are no longer taken as equal.
- `lr-compare-panel`: a new `item-id` set by an `lr-vote-change` listener starts without the vote of the former pair.
- `lr-result-card`, `lr-result-field`, `lr-tool-call-chip` and `lr-agent-run` notice when the text of a slotted text node changes.
- `lr-prompt-studio`: events carry the full `messages` and `variables` also when both lists together are very large; the detail was `null` before.
- `lr-json-schema-viewer`: a reference that passes through a schema with its own limits is no longer labelled "Any value allowed".
- `lr-mcp-app`: metadata that changes from a map or set into an array of the same entries reloads the app.
- `lr-span-waterfall`: a long list fills a tall, resized or already scrolled container before the first scroll.
- `lr-stack-trace`: a frame whose end was cut off by a size limit appears as plain text, not with a shortened location.
