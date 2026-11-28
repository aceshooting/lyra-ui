---
"@aceshooting/lyra-ui": patch
---
`lr-map` external data-layer tile, TileJSON and image URLs, relative or absolute, now resolve on the page's own custom-scheme origin (such as `app://host/tiles/{z}/{x}/{y}.pbf`); other origins and credentialed URLs stay refused.
