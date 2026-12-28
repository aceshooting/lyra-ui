# @aceshooting/lyra-cdn

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-cdn.json)](https://codecov.io/gh/aceshooting/lyra-ui)

The single-script-tag build of [`@aceshooting/lyra-ui`](https://www.npmjs.com/package/@aceshooting/lyra-ui).
Everything is bundled into relative, code-split chunks: Lit, tslib, Floating UI, every optional peer
(Chart.js, PDF.js, MapLibre, Shiki, KaTeX, SheetJS, mammoth, DOMPurify and the rest), the locale
catalogs, and the `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-live`,
`@aceshooting/lyra-map`, `@aceshooting/lyra-3d` and `@aceshooting/lyra-flags` companions. One tag is
the whole install: no build step and no import map. Only the chunks of the components the page renders are fetched.

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/theme.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/lyra-ui.loader.js"></script>

<lr-button variant="brand">Save</lr-button>
<lr-chart type="bar" label="Sales"></lr-chart>
<lr-pdf-viewer src="/report.pdf"></lr-pdf-viewer>
```

Pin an exact `VERSION` in production; this package versions together with `@aceshooting/lyra-ui`.
`https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn` alone resolves to the loader.

## What works without setup

- **Every component**, including the ones that need an optional peer when installed from npm.
- **Workers.** PDF.js, lyra-map, MapLibre and lyra-3d workers ship beside the chunks and are configured
  automatically, also from a cross-origin CDN. lyra-3d's layout and model workers run on the main
  thread when a module worker cannot start, which is the case cross-origin.
- **Locales.** The catalog for the document's `lang` loads automatically, and again when it changes:
  the exact tag when one ships, otherwise the closest shipped tag in the same script (`fr-FR` uses
  `fr`, `no`/`no-NO` uses `nb`, `sr-Latn-RS` uses `sr-Latn`, `zh-Hant-TW` uses `zh-TW`, `zh` uses
  `zh-CN`, `pt` uses `pt-BR`). Manual `start()` loads and observes the document's `lang` too.
- **Companion elements.** `<lr-gen-view>`, `<lr-gen-devtools>`, `<lr-docx-editor>`, `<lr-xlsx-editor>`
  and `<lr-live-chat>` load when they first appear, including in an open shadow root. `<lr-flag>` loads
  its country and language artwork resolver on first discovery, unless the page registered a flag
  resolver first. A text-only locale picker does not need it.

## Modules beside the loader

| File | Exports |
| --- | --- |
| `dist/lyra-ui.loader.js` | `start`, `stop`, `discover`, `loadLyraLocale` |
| `dist/lyra-gen.js` | the `@aceshooting/lyra-gen` root, with `<lr-gen-view>` and `<lr-gen-devtools>` registered |
| `dist/lyra-docs.js` | the `@aceshooting/lyra-docs/docx` contracts, with `<lr-docx-editor>` registered |
| `dist/lyra-docs-xlsx.js` | the `@aceshooting/lyra-docs/xlsx` contracts, with `<lr-xlsx-editor>` registered |
| `dist/lyra-live.js` | the `@aceshooting/lyra-live` root, with `<lr-live-chat>` registered |
| `dist/phone-numbers.js` | `loadPhoneNumberAdapter()`: `el.adapter = await loadPhoneNumberAdapter()` for `<lr-phone-input>`, and `loadLibphonenumberAdapter(importer)` to supply another `libphonenumber-js` metadata build |

They share the loader's chunks, so a page still has one Lit and one element registry:

```html
<script type="module">
  import { initialCatalog, subsetCatalog, validateView } from 'https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/lyra-gen.js';
</script>
```

## Script attributes

- `data-lyra-optional-peers="dompurify,marked"`: enable only these peers' components (`none` disables
  them all). The default is every bundled peer, also for a value that names none. The list governs the
  companion entries too: `@aceshooting/lyra-gen` for `<lr-gen-view>` and `<lr-gen-devtools>`,
  `@aceshooting/lyra-docs` for `<lr-docx-editor>` and `<lr-xlsx-editor>`, `@aceshooting/lyra-live` for
  `<lr-live-chat>` and `@aceshooting/lyra-flags` for flag artwork.
- `data-lyra-autoload-events`: emit the autoloader's lifecycle events.
- `data-lyra-autoload="false"` (alias `data-lyra-no-autoload`): load the module without starting it;
  it re-exports `start`, `stop` and `discover` for manual control, and the companion elements and
  flag artwork still load when a manual scan discovers them, also before the document is ready. A
  scan's own `optionalPeers` option replaces the script's list for that scan only. `stop()`
  ends the language watch too. Both also scan the document of a same-origin frame, or an element in
  it: the loader appends its own script to that frame, with the `integrity`, `crossorigin` and
  `nonce` of its tag, so the elements get classes of the frame's window. A frame that already loads
  this file keeps its one copy. The call fails with a message when the frame's
  `Content-Security-Policy` or `sandbox` refuses the script, and resolves to an empty list when the
  frame is removed or navigates. `stop()` in the page ends only the watch that the page started; a
  watch that the frame runs itself continues, and each of the two uses its own options. When both
  watch with `events: true`, the frame's document gets each loading event twice, once from each
  watch. WebKit runs no module scripts in an XHTML or SVG frame and cannot check `integrity` there,
  so with that attribute the call fails with a message; without it, the loader adds an inline script to
  such a frame, and a frame whose policy refuses inline scripts must accept the `nonce` of the
  loader's tag. `null`, the `contentDocument` of a frame of
  another origin, gives an empty list and changes no watch. Give elements in a frame objects of that frame:
  `<lr-gen-view>` accepts only plain JSON of its own window, so pass
  `frame.contentWindow.JSON.parse(JSON.stringify(value))`.
- `data-lyra-cloak-timeout="2000"`: maximum time in milliseconds before the loader clears cloak
  markers. The default is 2000; a blank or invalid value keeps it.
- `data-lyra-loader`: marks the loader's own tag. The loader finds its tag by URL, also when the
  CDN redirects an unpinned URL; of several tags for the same URL the one that configures the loader
  is used. Add the marker when that choice would be ambiguous.

Link `dist/utilities.css` and add `class="lr-cloak"` to hide a container while any descendant is
undefined. The sheet also reveals the container after `--lr-cloak-timeout` (3s by default).
The loader starts on `DOMContentLoaded`, injects no styles, adds an inline script only to an XHTML or
SVG frame in WebKit (see above), and clears both the
class and attribute markers after the first scan settles. The attribute alone needs an application
stylesheet to hide content. Pages with a strict `Content-Security-Policy` need no `'unsafe-inline'`
for `script-src` or `style-src`; when loading PDF.js or MapLibre workers from a cross-origin CDN,
allow `worker-src 'self' blob:` for the same-origin worker shim.

## Also published

`dist/` mirrors every public `@aceshooting/lyra-ui` stylesheet — `theme.css`, `theme-core.css`,
`density.css`, `accents.css`, `accent-roles.css`, `preferences.css`, `design-tokens.css`,
`tokens-root.css`, `native.css`, `reservations.css`, `utilities.css`, `palette.css`,
`looks/{shadcn,material,data,terminal,high-contrast}.css`, and `surfaces/glass.css` — plus
`docx-editor.css` (link it on pages that render `<lr-docx-editor>`; `<lr-xlsx-editor>` needs no
separate stylesheet).

## Limits

The archive is large because it carries every peer, but no page downloads it whole: a CDN serves files
individually and the loader fetches only what the page renders. Bundler users should install
`@aceshooting/lyra-ui` and the peers they use instead. No source maps are shipped.

MIT. Bundled third-party licenses: [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md), plus the
companions' own notices under `dist/licenses/`.
