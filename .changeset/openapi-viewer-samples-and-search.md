---
'@aceshooting/lyra-ui': major
---

Added to `lr-openapi-viewer`:

- `focusSearch()` and `[part="search-input"]` for the search field. The search also covers the description of an operation and the names of the component schemas it refers to.
- **Breaking (types):** each entry of `LyraOpenapiOperationRequest.parameters` now carries the `schema`, `style` and `explode` of the document, with the defaults of the specification filled in, typed as the exported `LyraOpenapiOperationParameter` instead of the inline `{ name, location, value }` object. The deprecated aliases `OpenapiOperationRequest` and `OpenapiOperationParameter` remain exported, and code that reads only `{ name, location, value }` keeps working.
- `indent-json` shows a complete JSON answer indented. Values stay as they were sent.
- `hash-history="push"` adds a history entry for each operation or tag the reader opens, so the Back button returns to the previous one.
- A generated `python` sample. JavaScript, Python and curl samples contain the server address, required query and header parameters, authorization headers with placeholders, and a request body. Without a server in the document they still target `example.invalid`.
