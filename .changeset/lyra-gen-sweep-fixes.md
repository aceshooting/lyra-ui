---
"@aceshooting/lyra-gen": minor
---

Dashboard tool input, data export, scripted conversation, chat and repair fixes.

- `describeDashboardInputOutcome(result, { show?, renderTool?, docsTool? })` (`dashboard-input.js`) returns the model-facing `{ text, isError, shown, provisional }` for a rejected, isolated, layout-advice or accepted dashboard, so hosts share one wording.
- `validateDashboardInput()` accepts `revision` as a function, called once and only for an accepted board, and stamps both `view` and `storable` with it. Its `warnings` now carry every `planDashboard()` warning with a `blocking` flag (`true` for `layout.last-row`), so hosts no longer match codes. The 120-character title bound now applies after trimming, as documented. `maxLength` and `maxIsolated` clamp to hard ceilings (1,000,000 and 32); a NaN, infinite or negative value keeps the default.
- `toCsvBundle(tables, { titles?, ...csvOptions })` writes several tables into one CSV with shared formula neutralization, locale, delimiter, byte order mark and size bound.
- `exportableNodes()` file names stay unique when a title slugs to an already numbered name (`Sales`, `Sales`, `Sales 2` no longer repeat `sales-2.csv`) and avoid Windows device stems (`con`, `nul`, `com1`...). Export caps (`maxTables`, `maxCells`, `maxLength`, `maxBytes`) clamp to hard ceilings; NaN, Infinity, zero or a negative value keeps the default.
- `exportPrintableHtml()` documents that a string input is markup, not text.
- `connectScriptedConversation()` takes `assign: false` for hosts that render the document themselves; readiness then follows a matching `lr-gen-ready` event. A render report for a document committed before the latest navigation no longer takes that navigation's focus hint.
- `requestSuggestion()` releases the activation id of a `'failed'` request so the same activation can be tried again.
- `repairView()` measures its elapsed-time budget on the monotonic clock.
