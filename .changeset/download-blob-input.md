---
'@aceshooting/lyra-ui': minor
---

`downloadBlob()` (`utilities/download.js`) also accepts a `Blob`/`File` or a typed array, exported as the `DownloadContent` type; with a Blob, `mime` may be omitted to keep the Blob's own type. Applications with their own Blob download helper can switch to it.
