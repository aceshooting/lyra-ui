---
'@aceshooting/lyra-ui': patch
---

Fix state, search and loading edge cases in the document viewers:

- `lr-pdf-viewer` returns focus to the signature field after Cancel, Place or Escape, and a dismissed signature dialog places nothing while it closes. A disconnected viewer, or one whose source was just replaced, no longer answers searches, search steps or outline reads from the old document. The page holding the active match keeps its search marks after a zoom and when many matches compete for them.
- `lr-pdf-viewer` keeps its pages in place when you switch the annotation tool, add or remove an annotation, or change a radio button or checkbox. The pages used to overlap for a moment in documents with several pages, and a highlight made then could land on the wrong page.
- `lr-pptx-viewer` applies `fit` and `zoom` to a replacement presentation even when the previous renderer never finished a view change.
- `lr-docx-viewer` empties `getHeadingTree()` as soon as its source is replaced, before it reports a failure, and after a disconnect.
- `lr-archive-viewer` finds a long text quote in a late entry, because the quote's own cost no longer counts against every entry, and reads each anchor field once per pass.
- `lr-document-viewer` no longer runs a search or search step requested for a replaced document against its successor.
- `lr-geojson-viewer` ignores a map canvas that belongs to replaced or cleared host data.
- `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer` drop matches together with the content they describe and search again after the next load, release the loaded document to a `dataSource` and on a disconnect, let the newest jump or `clearSearch()` win, scroll to a far column even when the jump comes before the first render, and resolve only own `cell-range` anchor fields. A provider's `search` capability is read once per binding instead of on every repaint.
- `lr-xml-viewer` releases its fetched document when a `treeSource` takes over and its rendered caches on a disconnect. XML and workbook inputs are measured without allocating an encoded copy.
- `lr-xml-viewer`, `lr-email-viewer` (with `fold-quotes`) and `lr-diff-view` treat a non-string `search()` query as empty.
- `lr-highlight-layer` re-measures crowded targets as soon as it moves to another container.
- `lr-document-compare` reports no jump or search step that a disconnect interrupted, and tolerates calls before its diff view has loaded.
- `lr-include` stops a superseded load as soon as its source changes, loads again after a swap back to the first source, and fetches once when `reload()` follows a reconnect.
- Sanitized SVG counts every rendered paint reference, refuses reference cycles and over-deep chains that use no `<use>`, measures every element that shares a referenced id, and applies the SVG ceilings inside nested templates. A `<use>` that copies a gradient is charged in full. Definitions that nothing renders and page links beside an SVG icon are no longer counted, and a small gradient costs each shape it paints one element. Both `href` and `xlink:href` are followed, a marker counts once per vertex it is drawn on, and `lr-include` checks the fragment it actually inserts, reporting an over-limit SVG as `resource-too-large` (previously `network`).
- `revealSourceKey()` on the tree, file tree, JSON, XML, mind map, trace tree, span waterfall and task list components succeeds while the first render is still waiting for its token styles. On the JSON and XML viewers it also survives a source replacement or a cleared search pending in the same task.
- A live region moved to another document in one task starts silent there.
- A search in the HTML, email, contact, calendar, archive, GeoJSON, presentation and include viewers settles in a window without `MutationObserver`. Before, the viewer rendered again without end and could hang the page. A change to the viewer's own content is still searched again.
