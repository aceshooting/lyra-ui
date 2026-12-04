---
'@aceshooting/lyra-gen': minor
---

The `table` and `data-grid` roles gain the bounded members a generated panel needs
(fr_CbYGsyebzNMCf8zyRcOpUg). `table` columns take `align` (`start` or `end`) and `priority` (`medium`
or `low`); the table takes `sortKey` (a column key) and `sortDir` (`asc` or `desc`) as an initial
sort, `emptyHeading` and `emptyDescription` for the no-rows state, and `errorHeading` and
`errorDescription` for the failed-load state (labels up to 256 and descriptions up to 512 characters).
An explicit column `align` now wins over the end alignment a styled number column gets.
`data-grid` takes `sortKey` (a column `field`) and `sortDir`, which the host maps to the grid's
controlled `sort` (an unknown column is ignored), and `errorHeading` and `errorDescription`. The
grid has no column `priority` or `wrap` and its empty text is slot-only, so those are not exposed.
All new members are optional, so stored boards stay valid.

`LyraGenComponent` gains `initialProperties`, a list of generated or host-only properties the
renderer assigns when the node is created or their authored value changes (all of them together),
then leaves to the control, so a column the reader sorts survives later renders of the view. The
roles above declare their sort that way; other roles keep re-applying every property on each
render. `createCatalog()` rejects an `initialProperties` entry that is neither a property nor a host
property, and `exportCatalogArtifact()` omits the member.

`buildCatalogPrompt()` text changes: the `table` role's column signature gains `align?:start|end`
and `priority?:medium|low`, and its props gain `sortKey?`, `sortDir?`, `emptyHeading?`,
`emptyDescription?`, `errorHeading?` and `errorDescription?`; the `data-grid` role's props gain
`sortKey?`, `sortDir?`, `errorHeading?` and `errorDescription?`, and its `useWhen` gains the
sentence "sortKey (a column field) and sortDir set the initial sort the reader may change;
errorHeading and errorDescription replace the failed-load text shown while error is true."
