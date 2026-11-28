---
"@aceshooting/lyra-ui": patch
---
The viewer, file-input, video, icon and code-block docs state the Content Security Policy directives each needs: `connect-src` for fetched sources, `img-src` for `blob:` and `data:` images, `worker-src` for the PDF.js worker, the ebook chapter resources, and `'wasm-unsafe-eval'` for the opt-in Oniguruma engine.
