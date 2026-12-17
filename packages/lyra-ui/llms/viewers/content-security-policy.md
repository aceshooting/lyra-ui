## Content Security Policy

Merge these directives into the application's policy; list only the viewers you use.

- For viewers that load `src` with `fetch()`, list the source origin in `connect-src`. Allow
  `connect-src blob:` when passing an app-created `blob:` URL to those viewers, or
  `connect-src data:` for a fetched `data:` URL. Direct local bytes in the document preview,
  document viewer, PDF viewer, and DOCX viewer use the in-memory path.
- `lr-document-preview` loads image sources through `img-src`. Displaying a local raster image
  needs `img-src blob:` even when the input is supplied as `data`.
- `lr-notebook-viewer` renders `image/png` and `image/jpeg` outputs as `data:` images, and
  `lr-docx-viewer` shows the images mammoth inlines as `data:` URIs: both need `img-src data:`.
- `lr-pdf-viewer` runs PDF.js in a worker, so the `worker-src` URL's origin (or `blob:` for a
  bundler-emitted `blob:` worker) needs `worker-src` (falls back to `child-src`, then `script-src`).
  PDF.js also probes eval support with `new Function`, which this component leaves at the PDF.js
  default: without `'unsafe-eval'` the probe reports a violation and PDF.js falls back to its
  non-eval path, so the document still renders.
- `lr-ebook-viewer` renders each chapter in an epub.js iframe that inherits the page policy and
  adds its own (`default-src 'none'`, so a book can reach no network). The page must therefore
  allow what the book's archived resources become: `img-src blob: data:`, `media-src blob: data:`,
  `font-src blob: data:` and `style-src 'unsafe-inline' blob:`.
