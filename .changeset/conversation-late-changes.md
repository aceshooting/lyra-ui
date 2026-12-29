---
"@aceshooting/lyra-ui": patch
---

- `lr-conversation-item`: a rename is dropped when the row is given another conversation before the draft is saved. Before, the draft could be reported for the new conversation.
- `lr-chat-viewport`: a transcript with a form whose fields are named like DOM members, such as `hasAttribute`, renders. The number on the jump button follows a message that leaves or joins the transcript by its `slot` alone.
- `lr-code-block` and `lr-code-block-core`: a grammar registered for another language no longer discards one that is still loading, which left `lr-code-block-core` on its skeleton. Edits inside a `<template>` and a changed `slot` of a child are followed.
- `lr-agent-workspace`: two tool calls whose `sourceKey` and `id` only look alike when joined are both shown.
- `lr-audio-visualizer`: audio tracks that a stream gains or loses later are picked up.
- `lr-model-select` and `lr-voice-picker`: a `label` or `placeholder` of spaces no longer leaves the field without an accessible name.
- `lr-chat-composer`: a changed `wrap` fits the height to the draft again.
- `lr-chat-message`: focus moves to the message also when a failure form with a field named `contains` disappears.
- In `lr-comment-thread`, an `lr-thread-resolve-request` listener can stop a thread from being resolved or reopened by disabling the thread or making it read-only. Clearing `allowResolve` prevents resolving the thread but still allows reopening it.
- `lr-generation-metrics`: removing `startedAt` during a run no longer loses the time since the last tick.
- `lr-model-settings-panel`: a temperature too small for 20 decimals is shown in scientific notation instead of as 0.
