---
"@aceshooting/lyra-cdn": minor
---

- `start()` of `lyra-ui.loader.js` loads the catalog of the page language and follows later changes of `lang`, as the automatic start does. A page that calls `start()` itself and sets another `lang` now shows translated texts; set `lang="en"` to keep English.
- `<lr-xlsx-editor>` loads when it first appears, and `lyra-docs-xlsx.js` exports the XLSX functions of `@aceshooting/lyra-docs`.
- New stylesheets, the same files as in `@aceshooting/lyra-ui`: `preferences.css`, `tokens-root.css`, `reservations.css`, `palette.css`, `looks/shadcn.css`, `looks/material.css`, `looks/data.css`, `looks/terminal.css`, `looks/high-contrast.css` and `surfaces/glass.css`.
- `start()` and `discover()` load companion elements, such as `<lr-live-chat>`, in the document of a frame too, and accept a document that is not HTML.
