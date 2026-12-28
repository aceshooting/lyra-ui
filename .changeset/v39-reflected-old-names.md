---
"@aceshooting/lyra-ui": major
---

- **Breaking:** a property set from code no longer writes the attribute of its old name; only the new name is reflected. An attribute that you write yourself stays. Change CSS selectors and `hasAttribute()` checks that use an old name:
  - `lr-sheet`: `modal`, `dismissible` and `show-handle` (now `non-modal`, `without-dismiss` and `without-handle`, with the opposite meaning).
  - `lr-dialog`, `lr-drawer` and `lr-app-rail`: `without-close-button` (now `without-close`).
  - `lr-action-bar`: `escape-clears` (now `without-escape-clears`, with the opposite meaning).
  - `lr-chat-message`: `announce-status` (now `without-announcements`, opposite); `lr-comment-thread`: `allow-reply` (now `without-reply`, opposite).
  - `lr-key-value-input` and `lr-transfer-list`: `allow-reorder` (now `reorderable`).
  - `lr-calendar`: `show-week-numbers` (now `with-week-numbers`); `lr-flame-graph` and `lr-waterfall-chart`: `show-table` (now `with-data-table`); `lr-waterfall-chart`: `show-values` and `show-connectors` (now `without-values` and `without-connectors`, opposite).
  - `lr-editable`: `show-controls` (now `with-controls`) and `select-on-focus` (now `without-select-on-focus`, opposite).
  - `lr-diagram-viewer`: `show-source` (now `with-source`); `lr-pptx-viewer`: `show-notes` (now `with-notes`).
  - `lr-pagination`: `hide-single-page` (now `without-single-page`); `lr-page`: `disable-navigation-toggle` (now `without-navigation-toggle`).
  - `lr-image-editor`: `density` (now `size`); `lr-sparkline`: `appearance` (now `fill-style`); `lr-bar-list`: `selected` (now `selected-key`).
  - `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`: `clearable` (now `with-clear`); `lr-number-input`: `without-spin-buttons` (now `with-native-spin-buttons`, opposite).
- `without-copy-button` on `lr-code-block`, `lr-code-block-core`, `lr-commit-card`, `lr-env-list`, `lr-stack-trace` and `lr-terminal`, and `hide-restore` on `lr-artifact-panel`, still follow the state of an element that uses the old property or attribute. Selectors for them keep working until the old names are removed; an element that uses only `without-copy` or `without-restore` does not get them. The same holds for `show-counts` on `lr-transfer-list`, `show-toolbar` on `lr-diagram-viewer` and `display-value` on `lr-barcode` beside `without-counts`, `without-toolbar` and `without-value-text`.
