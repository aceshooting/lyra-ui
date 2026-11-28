---
"@aceshooting/lyra-gen": patch
---
The devtools panel's highlight outline and tree indentation are written through the CSSOM, so they apply under a `style-src` Content-Security-Policy without `'unsafe-inline'`.
