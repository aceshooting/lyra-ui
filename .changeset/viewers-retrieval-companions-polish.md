---
"@aceshooting/lyra-ui": major
"@aceshooting/lyra-gen": minor
"@aceshooting/lyra-docs": patch
---

Viewer, retrieval and companion fixes:

- **Breaking:** `lr-document-preview` `errorText` now defaults to `undefined`. Unset still shows the localized generic error; an explicit empty `error-text=""` now shows no message instead of the generic one. Migration: remove `error-text=""` where the generic message is wanted.
- `lr-spreadsheet-viewer` names a sheet without a visible name from the host `aria-label`, in source and workbook mode.
- `lr-embedding-explorer` re-applies the current theme and size when a lost WebGL context is restored, and a context restored while the renderer is still mounting no longer marks it ready early.
- `lr-embedding-explorer`, `lr-neighbor-list`, `lr-email-viewer` and `lr-xml-viewer` refresh memoized text when a private-use or custom locale catalog is registered again.
- `lr-source-picker` turns and mirrors its `disclosure` part instead of the icon inside it, so a replaced glyph follows too.
- `lr-entity-chip` keeps its keyboard focus ring while pressed in forced-colors mode.
- `lr-graph` joins its renderer fallback announcement through the localized `sentencePair` message.
- The search fields of `lr-node-palette`, `lr-graph` and `lr-openapi-viewer`, and the request fields of `lr-openapi-viewer`, turn spelling checks and autocorrection off.
- `lr-document-preview` checks URLs against its own document, also when that document has no window.
- `@aceshooting/lyra-gen`: `bindDashboardSelection()` is also exported from the new registration-free `dashboard-selection.js` entry, and `dashboard-binding.js` imports the grid class as a type only. `lr-gen-view` forwards its `strings` overrides to the generated Lyra components. Number roles without a view locale format in English instead of the platform default, and negative durations let the locale place the sign.
- `@aceshooting/lyra-docs`: `lr-docx-editor` loads its command palette on first use, uses the extra-small radius for search results and document targets, and its scrolling toolbars follow the theme scrollbar width and colour.
