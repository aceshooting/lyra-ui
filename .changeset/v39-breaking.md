---
"@aceshooting/lyra-ui": major
---

Breaking changes. Run `npx --package @aceshooting/lyra-ui@39 lyra-ui-migrate --origin=lyra-v38` after upgrading; it reports every use of these.

- `lr-sheet`, `lr-tool-approval-dialog`, `lr-tool-result-dialog` and `lr-tool-select-dialog` dispatch `lr-close-request` with `{ reason }` instead of `lr-request-close` with `{ source }`; reasons are 'escape', 'backdrop', 'close-button' (sheet and result dialog) and 'drag' (sheet). `lr-dialog` and `lr-drawer` keep `lr-request-close`.
- The exported type `LyraSheetCloseSource` has the values 'escape', 'backdrop', 'close-button' and 'drag', and `LyraSheetRequestCloseDetail` has the field reason.
- `lr-checkbox`, `lr-checkbox-group`, `lr-chip`, `lr-radio`, `lr-radio-button`, `lr-switch`, `lr-toggle` and `lr-toggle-group` dispatch the cancelable `lr-change-request`, with the same detail, instead of an event named after each component.
- A checkbox or toggle inside its group asks the group directly, so one user action raises one `lr-change-request`, from the group, also for a capturing listener on an ancestor.
- The password reveal members, icon slots and parts exist on `lr-input` only; `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input` no longer have them.
- type is fixed on `lr-number-input` (number), `lr-native-time-input` (time) and `lr-recurrence-input` (text): an assigned value is ignored, with one development warning when it differs, and the type attribute is no longer reflected, so select these fields by tag name in CSS instead of by [type].
- `LyraNumberInput` and `LyraRecurrenceInput` no longer extend `LyraInput`, so instanceof `LyraInput` is false for them and they no longer load the `lr-input` class.
- `lr-recurrence-input` also loses keypad, `keypadCommit` (`keypad-commit`), mask, `formatValue`, `parseValue` and `noSpinButtons` (`no-spin-buttons`), which worked there before; use `lr-input` if a text field needs them. `lr-number-input` loses `keypadCommit`, mask, `formatValue` and `parseValue`, which had no effect there, and keeps keypad and `noSpinButtons`.
- `lr-scheduler`: `lr-range-change` carries start and end as Date values with an exclusive end, plus `startDay` and `endDay` as ISO dates of the same bounds (`endDay` is the day after the last visible one).
- `lr-table`: `selectedRowKeys` and `expandedRowKeys` read as frozen arrays instead of Sets and accept any iterable.
- `lr-data-grid`, `lr-env-list` and `lr-pivot-table`: a failed copy fires only `lr-copy-error`, no longer `lr-error` as well.
- `lr-data-grid`: a failure to load the editing module fires the new `lr-editing-error` event instead of `lr-error`.
- `lr-diff-view`, `lr-json-viewer`, `lr-xml-viewer`, `lr-diagram-viewer` and `lr-document-compare`: a failed copy fires only `lr-copy-error`, no longer `lr-error` as well. `lr-copy-button` and `lr-code-block` keep both events.
- `lr-tool-timeline` and `lr-agent-workspace`: approve and deny proposals fire `lr-approval-decision-request`, the event `lr-approval-queue` already uses, instead of `lr-tool-approval-decide-request`; `preventDefault()` on the old name no longer holds a decision.
- `lr-eval-run`: approve and deny proposals in a tool trace fire `lr-approval-decision-request` with `exampleId` in the detail, instead of `lr-example-tool-approval-decide-request`.
- `lr-artifact-panel`, `lr-commit-card`, `lr-context-inspector`, `lr-markdown`, `lr-markdown-core`, `lr-message-actions`, `lr-selection-toolbar`, `lr-stack-trace`, `lr-terminal`, `lr-tool-call-block` and `lr-tool-result-view`: a failed copy fires only `lr-copy-error`, no longer `lr-error` as well. `lr-code-block` and `lr-code-block-core` still fire both.
- `lr-dock-panel` no longer fires `lr-resize-input`; `lr-resize` fires at the same moment with the same detail.
- `lr-split-panel` no longer fires `lr-reposition-request`; veto a step with `preventDefault()` on `lr-resize-request`. `lr-reposition` is unchanged.
- The event classes of the removed events are gone from `@aceshooting/lyra-ui/events` and `/event-classes`: LyraCheckboxGroupToggleRequestEvent, LyraCheckboxToggleRequestEvent, LyraChipToggleRequestEvent, LyraExampleToolApprovalDecideRequestEvent, LyraRadioSelectRequestEvent, LyraRepositionRequestEvent, LyraResizeInputEvent, LyraSwitchToggleRequestEvent, LyraToggleGroupToggleRequestEvent, LyraToggleToggleRequestEvent, LyraToolApprovalDecideRequestEvent. Import the class of the event that replaces each one, such as `LyraChangeRequestEvent`.
- The optional-peer loader subpaths chart-core-loader, chart-feature-loader, code-loader, markdown-loader, map-loader, graph-loader and pptx-loader are no longer exported; use `preloadCharts()` or `preloadMarkdown()`, or import the peer package itself.
- `lr-markdown`, `lr-markdown-core` and the package root export the types MarkdownDeps and MarkedModule, the result of `preloadMarkdown()`; the Markdown class modules export the Marked types of the marked property.
- `lr-box-plot`, its class module and the package root export the type ChartJsModule, which `loadBoxPlotAndRegister()` names.
- `lr-map` and its class module export the type MapLibreGeoJsonDiff beside MapLibreSourceDataDiff.
