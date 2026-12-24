---
'@aceshooting/lyra-ui': minor
---

- `lr-openapi-viewer` shows what an operation needs for authorization (scheme, type, scopes, alternatives, or none), the headers of each response, and the description of each tag. Operation, parameter, header, response and tag descriptions render as sanitized Markdown.
- `lr-openapi-viewer` shows large schemas part by part behind "Show more".
- `lr-openapi-viewer` keeps the slashes of `hash-prefix`, so `hash-prefix="/reference"` works beside a hash router; links in the earlier encoded form still open. Closing an operation now restores the prefix as the fragment instead of clearing it, opening a link scrolls to its operation, and tag headings are links.
- With `with-navigation`, `lr-openapi-viewer` lists the operations of each tag, keeps the list in view with its own scrolling, marks the entry the page is scrolled to, and becomes a disclosure in a narrow container. New custom properties: `--lr-openapi-viewer-scroll-offset` and `--lr-openapi-viewer-navigation-max-block-size`.
- **Try it** in `lr-openapi-viewer` offers choices for enum and boolean parameters, schema defaults, a body prefilled from an example, a media type choice, and form and file fields. The request passed to `operationFetcher` gains the optional `contentType` and `data` (`FormData` or `Blob`); `body` stays a string. When the document describes the fields of a `multipart/form-data` body, they arrive in `data` and `body` is empty: an `operationFetcher` that parsed typed multipart text from `body` should send `data` instead.
- **Try it** results show response headers, event streams as they arrive, and a download for binary, attached or long answers. Text over the limit is now cut with a note instead of failing; set the limit with `max-response-bytes`, and the length of the text body with `max-body-length`.
