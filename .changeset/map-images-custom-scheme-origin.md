---
"@aceshooting/lyra-ui": patch
---
`lr-map` image URL sources now load from the page's own custom-scheme origin (such as `app://host/sprites/pin.svg` in a desktop shell); other origins and credentialed URLs stay refused.
