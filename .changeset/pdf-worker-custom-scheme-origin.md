---
"@aceshooting/lyra-ui": patch
---
`lr-pdf-viewer` now accepts a `workerSrc` (or resolved worker module) on the page's own custom-scheme origin, so a bundler-emitted worker URL works in a desktop shell served from `app://host/`.
