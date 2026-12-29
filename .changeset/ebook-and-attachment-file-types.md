---
"@aceshooting/lyra-ui": patch
---

Changed behavior: the Blob in `lr-attachment-open` of `lr-email-viewer` keeps its type only for raster images, audio and video. Any other attachment content has the type `application/octet-stream`; the declared type is in `detail.attachment.mimeType`, as before. `lr-ebook-viewer` treats the files of a book the same way, and its pictures and style sheets still show. SVG picture files of a book now use `data:` addresses, so a page with its own Content Security Policy needs `data:` in `img-src`. A chapter whose drawings copy themselves too often shows them empty instead of blocking the page.
