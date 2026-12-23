---
'@aceshooting/lyra-ui': minor
---

`lr-agent-workspace` loads its message, composer, empty-state and Markdown parts when it first renders. Importing the workspace therefore no longer registers `lr-chat-message`, `lr-chat-composer`, `lr-message-parts`, `lr-empty`, `lr-markdown` or `lr-markdown-core` at once: a page that also uses one of these tags in its own markup imports that tag's entry.
