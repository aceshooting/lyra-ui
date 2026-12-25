---
"@aceshooting/lyra-ui": minor
---

New names. The old ones are deprecated and keep working until 40.0.0; `--origin=lyra-v38` rewrites them.

- `lr-sheet` has `without-handle`; `show-handle` is deprecated and keeps working until 40.0.0.
- `lr-action-bar` has `without-escape-clears`; `escape-clears` is deprecated and keeps working until 40.0.0.
- `lr-tool-approval-dialog` and `lr-tool-select-dialog` have a boolean autocorrect property that also accepts null for unset; the string `autoCorrect` property is deprecated until 40.0.0 and the autocorrect attribute is unchanged.
- `lr-country-picker`: `without-flags` hides the flags; flags is deprecated and keeps working until 40.0.0.
- `lr-transfer-list`: `without-counts` hides the counts in the pane headers; `show-counts` is deprecated and keeps working until 40.0.0.
- `lr-table` and `lr-document-library`: filter and query events carry query; `filterText` and `searchTerm` are deprecated copies.
- `lr-table` and `lr-data-grid`: autocorrect is a boolean property; the string property `autoCorrect` is deprecated, and the attribute is unchanged.
- `lr-calendar`: `with-week-numbers` replaces `show-week-numbers`, which is deprecated.
- `lr-waterfall-chart` and `lr-flame-graph`: `with-data-table` replaces `show-table`, which is deprecated.
- `lr-env-list`: `without-copy` replaces `without-copy-button`, which is deprecated.
- `lr-bar-list`: `selectedKey` (`selected-key`) replaces selected, which is deprecated, in the property and in the `lr-selection-change` detail.
- `lr-log-viewer`: `without-timestamps` and `without-sources` replace `show-timestamps` and `show-sources`, which are deprecated.
- `lr-waterfall-chart`: `without-values` and `without-connectors` replace `show-values` and `show-connectors`, which are deprecated.
- `lr-table`: `without-group-headers` replaces `group-headers`, which is deprecated.
- `lr-chat-composer` and `lr-prompt-input`: use the readonly, minlength and maxlength properties; `readOnly`, `minLength` and `maxLength` are deprecated.
- `lr-agent-workspace`: use `composerReadonly`, `composerMinlength` and `composerMaxlength`; `composerReadOnly`, `composerMinLength` and `composerMaxLength` are deprecated.
- `lr-thread-list`: `lr-filter-change` and `lr-query-change` carry query; text is deprecated.
- `lr-eval-dataset` and `lr-prompt-studio`: autocorrect is a boolean property (null leaves it to the browser); the string property `autoCorrect` is deprecated.
- `lr-artifact-panel`: use `without-restore`; `hide-restore` is deprecated.
- `lr-code-block`, `lr-code-block-core`, `lr-commit-card`, `lr-stack-trace` and `lr-terminal`: use `without-copy`; `without-copy-button` is deprecated.
- `lr-comment-thread`: use `without-reply`; `allow-reply` is deprecated and has the opposite meaning.
- `lr-chat-message`: use `without-announcements`; `announce-status` is deprecated and has the opposite meaning.
- `lr-entity-dossier`: the detail of `lr-tab-show` has name, as `lr-tab-hide` does; `tabId` is deprecated.
- `lr-knowledge-base-admin`: the detail of `lr-tab-change` has value, as `lr-activate` does; `activeTab` is deprecated.
- `lr-lite-chart`: use `scale-type` (`scaleType`); scale is deprecated.
- `lr-sequence-playback`: use `interval-ms` (`intervalMs`); `autoplay-interval` (`autoplayInterval`) is deprecated.
- `lr-barcode`: `without-value-text` hides the text below the bars; `display-value` is deprecated.
- `lr-diagram-viewer`: `without-toolbar` hides the toolbar; `show-toolbar` is deprecated.
