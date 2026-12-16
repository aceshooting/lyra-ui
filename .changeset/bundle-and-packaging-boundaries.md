---
'@aceshooting/lyra-ui': major
---

Smaller bundles and a closed theme export.

**Breaking: `./theme/*` is closed.** Only these theme modules can still be imported:
`theme/chart-palette.js`, `theme/gemstones.js`, `theme/gemstones-data.js`, `theme/look-css.js`,
`theme/looks/{shadcn,material,data,terminal,high-contrast}.js`,
`theme/options/{charts,elevation,shape,typography}.js`, `theme/preferences.js` and
`theme/optional-look-bootstrap.mjs`. Import the style runtime from `@aceshooting/lyra-ui/theme.js`
and the startup scripts from `theme-bootstrap.js` and `theme-color-bootstrap.js`, as before. Imports
of other files under `theme/` (for example `theme/theme.js`, `theme/style-ownership.js` or
`theme/look-inputs.js`) now fail to resolve. To migrate, replace `theme/theme.js` with `theme.js`.
The other files were internal and have no replacement. `optional-look-bootstrap.mjs` is now kept
by bundlers that honor `sideEffects`.

**Breaking: the autoloader loads tags whose optional peers only add features.** By default it now
defines `lr-icon`, `lr-icon-button`, `lr-combobox`, `lr-description-list`, `lr-help`,
`lr-image-viewer`, `lr-video`, `lr-video-playlist`, `lr-data-view`, the code and diff viewers,
`lr-chart-3d`, `lr-dashboard-grid` and `lr-widget-renderer`, which it used to skip. Chart tags need
only `chart.js`, Markdown tags only `marked` and `dompurify`, `lr-graph` only the `d3-*` peers,
`lr-map` either `@aceshooting/lyra-map` or `maplibre-gl`, and `lr-geojson-viewer` only
`maplibre-gl`. The generated `AUTOLOADER_OPTIONAL_PEER_ALTERNATIVES` table is now
`AUTOLOADER_MINIMUM_PEERS`. An application that relied on a skipped tag staying undefined should
pass a narrower `optionalPeers` list or import the tags it wants.

**Breaking: event class names are getters.** Each per-event class from `event-classes.js` now
defines `eventName` as a static getter with its literal type (for example `'lr-change'`). A
subclass that assigned its own `eventName` must declare it with `static override get eventName()`.
In exchange, importing one event class no longer keeps the other 527 in a bundle.

Bundles also keep every lazy loader the package marks as pure, so importing one map runtime or one
optional-peer loader no longer retains its siblings. `input-shared.js` is no longer listed in
`sideEffects`, so the text input base tree-shakes when unused. The development-only table that
quiets locale fallback warnings is about eight times smaller.

**Breaking: the lean `prompt-input-register.js` entry no longer registers `lr-mention-popover`.**
It was larger than the default `lr-prompt-input.js` entry, which loads the popover only once
suggestions are set. An application that uses the lean entry with `mentionItems` or `commandItems`
must also import `@aceshooting/lyra-ui/components/lr-mention-popover.js`.
