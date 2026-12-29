---
"@aceshooting/lyra-ui": major
---

Event names and safer defaults in the agent, conversation, viewer and media components:

- **Breaking:** `lr-tool-timeline` reports an opened and a closed review as `lr-approval-open` and `lr-approval-close`, the names `lr-approval-queue` already uses. `lr-tool-approval-open` and `lr-tool-approval-close` never fire any more. The details are the same, and `reason` has the exported type `ToolTimelineApprovalCloseReason`. Reason: a page with both elements needs one listener.
  - Before: `timeline.addEventListener('lr-tool-approval-close', save)`
  - After: `timeline.addEventListener('lr-approval-close', save)`
- **Breaking:** `lr-tool-call-chip` fires only `lr-tool-call-chip-select` when it is activated, no longer `lr-tool-activate` as well. Its detail still includes `invocationId`. `lr-tool-timeline` keeps its own `lr-tool-activate`. Reason: one activation is one event.
  - Before: `chip.addEventListener('lr-tool-activate', (event) => open(event.detail.invocationId))`
  - After: `chip.addEventListener('lr-tool-call-chip-select', (event) => open(event.detail.invocationId))`
- **Breaking:** `lr-tool-result-dialog` reports a committed maximize or restore as `lr-maximize-change` instead of `lr-after-maximize-change`, with the same detail. The cancelable `lr-maximize-change-request` is unchanged. Reason: `lr-after-*` means the end of a show or hide transition everywhere else.
  - Before: `dialog.addEventListener('lr-after-maximize-change', save)`
  - After: `dialog.addEventListener('lr-maximize-change', save)`
- **Breaking:** `lr-mcp-app` speaks the public MCP Apps protocol by default: `protocol` is `'mcp-apps'` instead of `'legacy'`. An app written against Lyra's own envelope gets no answer until you set `protocol="legacy"`, which keeps the old behavior: `lr-mcp-tool-call`, `lr-mcp-send-message` and `postToolResult()`. With the default, the app asks through `lr-mcp-request`, limited to the grants in `hostCapabilities`. Reason: an app built with the public SDK works without a setting.
  - Before: `<lr-mcp-app></lr-mcp-app>`
  - After, to keep the old protocol: `<lr-mcp-app protocol="legacy"></lr-mcp-app>`
- **Breaking:** `lr-agent-workspace` loads no images in its built-in messages. The new `withoutImages` property (`without-images`) has the meaning it has on `lr-message-parts` and `lr-markdown`, and is on by default here: an image shows as its alternative text. Reason: text written by a model could make the page request any address, for example one that carries data from the conversation.
  - Before: `<lr-agent-workspace></lr-agent-workspace>`
  - After, to load images in messages you trust: `<lr-agent-workspace without-images="false"></lr-agent-workspace>`
- **Breaking:** `lr-comment-thread` fires a cancelable `lr-thread-resolve-request` before the user resolves or reopens the thread, and `lr-thread-resolve` after it happened. A listener that calls `preventDefault()` on `lr-thread-resolve` no longer stops the change. Reason: a listener for the plain name could save a state that another listener then refused.
  - Before: `thread.addEventListener('lr-thread-resolve', (event) => event.preventDefault())`
  - After: `thread.addEventListener('lr-thread-resolve-request', (event) => event.preventDefault())`
- **Breaking:** `lr-pdf-viewer` fires its cancelable annotation events as `lr-annotation-create-request`, `lr-annotation-update-request` and `lr-annotation-delete-request` instead of `lr-annotation-create`, `lr-annotation-update` and `lr-annotation-delete`. The details are the same. A listener on an old name is never called, so its `preventDefault()` silently stops working and the viewer applies the change: rename every such listener. `lr-annotation-change`, and `lr-annotation-create` of `lr-image-viewer`, are unchanged. Reason: the same name was a request in one viewer and a finished change in the other.
  - Before: `viewer.addEventListener('lr-annotation-create', (event) => event.preventDefault())`
  - After: `viewer.addEventListener('lr-annotation-create-request', (event) => event.preventDefault())`
- The new `lr-audio-player` uses the names of `lr-audio-waveform`: `lr-time-change`, `lr-render-error` (`{ error, code }`) and `toggle()`, and reports `lr-rate-change` with `{ rate }`. The new cancelable seek event of `lr-audio-waveform` is `lr-seek-request`.
- The new `lr-barcode-scanner` takes its durations as `scanIntervalMs` (`scan-interval-ms`) and `cooldownMs` (`cooldown-ms`).
- `without-images` on `lr-markdown`, `lr-markdown-core`, `lr-streaming-text`, `lr-streaming-text-core` and `lr-message-parts` also drops the `background` attribute of a table and SVG attributes that name an external resource, such as `mask`. On `lr-message-parts` it also covers image widgets, which show their file name.
