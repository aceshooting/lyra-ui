---
"@aceshooting/lyra-cdn": minor
---

- `start()` of `lyra-ui.loader.js` loads the catalog of the page language and follows later changes of `lang`, as the automatic start does. A page that calls `start()` itself and sets another `lang` now shows translated texts; set `lang="en"` to keep English.
- `<lr-xlsx-editor>` loads when it first appears, and `lyra-docs-xlsx.js` exports the XLSX functions of `@aceshooting/lyra-docs`.
- New stylesheets, the same files as in `@aceshooting/lyra-ui`: `preferences.css`, `tokens-root.css`, `reservations.css`, `palette.css`, `looks/shadcn.css`, `looks/material.css`, `looks/data.css`, `looks/terminal.css`, `looks/high-contrast.css` and `surfaces/glass.css`.
- `start()` and `discover()` also accept a document that is not HTML, such as an XHTML or SVG page.
- The `data-lyra-*` options of the loader's script tag also apply in an XHTML or SVG page.

`start()` and `discover()` work for the document of a same-origin frame in every browser, for core components and companion elements: the loader runs a copy of itself in the frame. Before, the elements stayed empty in Chromium. A frame whose `Content-Security-Policy` or `sandbox` refuses the script is reported with a clear message. A frame that is removed during a scan gives an empty list, and `stop()` in the page leaves a watch that the frame runs itself alone; each of the two watches uses its own options, also for elements that are added later. Frames with XHTML or SVG content work in WebKit too, unless the loader's tag has `integrity`: that call fails with a message. There the loader adds an inline script, so a frame whose policy refuses inline scripts must accept the `nonce` of the loader's tag. A frame of another origin, whose `contentDocument` is `null`, gives an empty list and leaves the page and its watch alone.
