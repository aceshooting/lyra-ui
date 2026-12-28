---
"@aceshooting/lyra-ui": major
---

`AgUiStreamAdapter` shows the output of AG-UI tool calls: it reads `content` of `TOOL_CALL_RESULT`, and `result` when there is no `content`. In a `MESSAGES_SNAPSHOT`, messages with the role `developer` now have the role `system`, no longer `assistant`. Tool messages are no longer messages of the assistant: they become the result or error of the call with the same id, and are left out without one. The calls of an assistant message are `tool-call` parts, with the status `pending` while the snapshot has no result, and user messages with several entries keep their texts.
