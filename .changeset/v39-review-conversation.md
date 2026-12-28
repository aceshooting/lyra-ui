---
"@aceshooting/lyra-ui": major
---

Breaking change in the types: `LyraMessagePartsEventMap` no longer has the key `lr-error`, which it took over from the Markdown event map. For a failed copy use `lr-copy-error`, whose detail has the text, the reason and the error, where `lr-error` had null.

Fixes in the conversation components:

- `lr-prompt-input`: typing in a field that you slot into `toolbar`, `start`, `chips` or `end` no longer overwrites the unsent prompt or submits it. The events of such a field now reach your listeners as its own, so check `event.target` when you listen for `lr-input` or `input` on the prompt.
- `lr-prompt-input`: `setRangeText()` and the selection methods work on a `value` that you set just before.
- `lr-prompt-input` and `lr-chat-composer`: when a listener for the native `input` or `change` event replaces the value, the value stays and `lr-input` or `lr-change` still reports the text of the user.
- `lr-message-actions`: a failed copy no longer sends `lr-error` to capturing listeners either, and settling feedback returns false while the feedback control is still loading.
- `lr-message-feedback`: with `keep-comment`, removing a rating without a panel clears the kept comment and reasons.
- `lr-markdown` and `lr-markdown-core`: the copy button of a code block that is still arriving keeps tabs, a missing part for the code headers fires `lr-render-error` once instead of being requested with every streamed update, a fence shows its code while a replacement renderer is pending, and changing an object from `getHeadingTree()` no longer affects navigation.
