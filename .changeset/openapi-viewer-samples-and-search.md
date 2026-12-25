---
'@aceshooting/lyra-ui': major
---

Added to `lr-openapi-viewer`:

- `focusSearch()` and `[part="search-input"]` for the search field. The search also covers the description of an operation and the names of the component schemas it refers to.
- Each entry of `OpenapiOperationRequest.parameters` carries the `schema`, `style` and `explode` of the document, with the defaults of the specification filled in. The type of an entry is now the exported `OpenapiOperationParameter`; code that names the type of an entry as `{ name, location, value }` keeps working.
- `indent-json` shows a complete JSON answer indented. Values stay as they were sent.
- `hash-history="push"` adds a history entry for each operation or tag the reader opens, so the Back button returns to the previous one.
- A generated `python` sample. JavaScript, Python and curl samples contain the server address, required query and header parameters, authorization headers with placeholders, and a request body. Without a server in the document they still target `example.invalid`.
