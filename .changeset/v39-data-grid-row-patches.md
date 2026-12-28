---
"@aceshooting/lyra-ui": major
---

Fixes in `lr-data-grid`, `lr-document-library` and elements with a page source.

Change that can need an edit in your application:

- `lr-data-grid`: groups whose value or column id contains `:` or `\`, and groups of symbols, have new keys in `expandedRowKeys` and `getState()`. Two different groups could share one key and opened together. Drop such saved keys; all others still match.

Fixes:

- `lr-data-grid`: `updateCells()` writes to the row it patched, also when `rowKey` changes right after, when two rows share a key, after `requestUpdate()` and after a reconnect. The change was lost or reached another row.
- `lr-data-grid`: after `updateCells()`, other cells of the row that read the patched field are up to date: computed values, `cellAlign`, `cellTitle`, formatters, the row class, footers and the sort order.
- `lr-data-grid`: `updateCells()` skips nested tree rows, which it never could write, and no longer counts them.
- `lr-data-grid`: `copySelectedRows()` copies nothing and returns 0 when all selected rows are on other server pages. It copied the whole loaded page.
- `lr-document-library`: a checkbox that would select more than 10,000 documents stays unchecked and says why. In a library with a provider the loaded rows were replaced by an error.
- Elements with a page source, such as `lr-document-library`, `lr-knowledge-base` and `lr-eval-dataset`: a request that is rejected without a reason shows the error and the retry button. It looked like an empty result.
