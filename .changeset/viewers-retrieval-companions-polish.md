---
"@aceshooting/lyra-ui": major
---

Viewer, retrieval and form-control fixes:

- **Breaking:** `lr-document-preview` `errorText` now defaults to `undefined`. Unset still shows the localized generic error; an explicit empty `error-text=""` now shows no message instead of the generic one. Migration: remove `error-text=""` where the generic message is wanted.
- **Breaking (types):** `LyraDocumentCompareEventMap` no longer lists `lr-text-select`. `lr-document-compare` never fired that event, so nothing changes at runtime. Migration: remove listeners for it.
- `lr-spreadsheet-viewer` names a sheet without a visible name from the host `aria-label`, in source and workbook mode.
- `lr-embedding-explorer` re-applies the current theme and size when a lost WebGL context is restored, and a context restored while the renderer is still mounting no longer marks it ready early.
- `lr-embedding-explorer`, `lr-neighbor-list`, `lr-email-viewer` and `lr-xml-viewer` refresh memoized text when a private-use or custom locale catalog is registered again.
- `lr-source-picker` turns and mirrors its `disclosure` part instead of the icon inside it, so a replaced glyph follows too.
- `lr-entity-chip` keeps its keyboard focus ring while pressed in forced-colors mode.
- `lr-graph` joins its renderer fallback announcement through the localized `sentencePair` message.
- The search fields of `lr-node-palette`, `lr-graph` and `lr-openapi-viewer`, and the request fields of `lr-openapi-viewer`, turn spelling checks and autocorrection off.
- `lr-document-preview` checks URLs against its own document, also when that document has no window.
- The DOCX, PPTX, XLSX and EPUB viewers refuse a ZIP whose layout sequential and directory-based readers could read differently: the first entry must start at byte zero, each entry and its data descriptor must be followed directly by the next and the last by the central directory, local flags must equal the central ones, and a data-descriptor entry needs a descriptor that restates its central record. `lr-archive-viewer` still lists archives with a gap before the directory, such as signed Android or Java archives.
- `lr-image-viewer` and `lr-video` panoramas and `lr-chart-3d` re-apply the current size when a lost WebGL context is restored, and a panorama context restored while still mounting no longer marks it ready early.
- `lr-eval-result` keeps its accepted page across a same-task DOM move instead of requesting it again.
- `lr-tab-group`, `lr-toast-item` and `lr-tooltip` refresh a referenced label that left the observed roots, and references spread over several roots no longer refresh on every unrelated removal.
- `lr-checkbox-group`, `lr-token-input`, `lr-tool-param-form` and `lr-graph-query-builder` keep the `name` attribute absent after `name` is cleared, instead of writing back `name=""`.
- `lr-document-library` drops the previous rows, tag options and limit notice when a reconnect or adoption requests its source page again, so they no longer stay on screen while that page is pending or after it fails.
