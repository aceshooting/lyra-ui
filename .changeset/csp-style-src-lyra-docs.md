---
"@aceshooting/lyra-docs": patch
---
The DOCX editor's image layers, frames and tool swatches are positioned through the CSSOM from their first render, so they apply under a `style-src` Content-Security-Policy without `'unsafe-inline'`.
