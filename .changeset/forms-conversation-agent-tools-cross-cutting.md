---
"@aceshooting/lyra-ui": major
---

Make the forms, conversation, agent-tools and utility components consistent on hydration, localization, accessibility and motion:

- **Breaking:** `lr-eval-dataset` `label`, `lr-eval-result` `label` and `lr-tool-timeline` `groupSummary` now default to `undefined` instead of `''`. Omitting them still localizes the default. An explicit empty string is now used as given: the grid is left unnamed, or the group shows no summary text. To keep the localized default, remove the attribute or set the property to `undefined` instead of `''`.
- **Breaking:** `lr-locale-picker` leaves `autocorrect` off its search field until you set it, so the browser default applies, as it does in the other pickers. `el.autocorrect = 'off'` now reads back as `false`.
- **Breaking:** the default `lr-prompt-input` entry no longer registers `lr-mention-popover` up front. The popup is rendered and registered once `mentionItems` or `commandItems` is set, and `updateComplete` waits for it. Import `lr-mention-popover.js` yourself if you rely on it being defined earlier.
- `lr-date-picker`, `lr-recurrence-input`, `lr-relative-time`, `lr-format-date`, `lr-conversation-item`, `lr-thread-list` and `lr-generation-metrics` no longer leave the server's clock or time zone on screen after hydration. Server-rendered `lr-thread-list` markup lists threads without date headings until the browser can group them, and a running `lr-generation-metrics` shows zero until it hydrates.
- `lr-markdown-editor`, `lr-rich-text-editor` and `lr-style-panel` read the platform and saved style after hydration, so a macOS browser or a saved theme no longer breaks it.
- A host `aria-label` names the `lr-tool-call-chip` button. A whitespace-only host `aria-label` no longer blanks the name of `lr-push-to-talk`, `lr-branch-picker`, `lr-suggestion-chips` or `lr-tool-param-form`.
- A disabled, read-only or fieldset-disabled `lr-emoji-picker` or `lr-chat-composer` no longer reports `aria-invalid="true"` for a custom error it keeps.
- `lr-rich-text-editor` content and `lr-copy-button` now state `aria-busy="false"` when they are not busy.
- Thirteen composite components (`lr-agent-eval-dashboard`, `lr-agent-question`, `lr-agent-run`, `lr-change-review`, `lr-confirm-bar`, `lr-context-inspector`, `lr-evaluation-run`, `lr-tool-approval-dialog`, `lr-agent-workspace`, `lr-message-actions`, `lr-model-settings-panel`, `lr-prompt-input`, `lr-realtime-session`) pass their `.strings` overrides to their localized children.
- `lr-button` publishes the `required`, `optional`, `valid`, `invalid`, `user-valid` and `user-invalid` custom states. `valid` and `invalid` are absent while it is disabled, loading or a link, and the `user-*` states start after a click or `reportValidity()`.
- `lr-color-picker` and `lr-time-input` expose a read-only `validationTarget`, the internal control the browser's validation message points at. A disabled `lr-time-input` always closes: its `lr-hide` is not cancelable then.
- `lr-known-date` shows `min` and `max` as localized dates in its validation messages.
- `lr-diff-view` and `lr-json-viewer` re-render when a catalog for a private-use locale is registered later.
- `lr-json-viewer` ignores already-handled, composing and modified arrow keys on provider rows.
- The `lr-color-picker` value field and the `lr-emoji-picker` search field turn autocorrect off, and the emoji search also turns spellcheck off.
- In a `data-lr-motion="reduce"` scope, a pressed `lr-button` no longer scales and the `lr-push-to-talk` ring keeps its still look.
- Under forced colours, the hover and state outlines of `lr-tool-call-block`, `lr-emoji-picker` and `lr-period-picker` no longer replace the keyboard focus ring.
- `lr-select` and `lr-combobox` options, the `lr-combobox` clear button and the `lr-color-picker` sliders now ease their pointer paint, and `lr-change-review`, `lr-test-results` and the `lr-color-picker` buttons follow `--lr-transition-interactive`.
- The native month, year and preset menus of `lr-date-picker` and `lr-recurrence-input` use the themed surface and text colours, so dark themes stay dark.
- The `lr-trace-tree` right-to-left chevron turn now applies to the `toggle` part, so a replaced glyph turns too.
- `lr-browser-frame` checks its URL against its own document. `lr-eval-result` no longer sends a second request when it moves to another document. `lr-style-panel` accepts a look loader that returns a promise from another window.
