# @aceshooting/lyra-cdn

## 35.4.0

### Patch Changes

- 92840a8: Update the DOCX editor’s ZIP reader and writer to fflate 0.8.4. This fixes a decompression hang and improves compatibility with archives opened in Windows Explorer.

  The CDN bundle includes the updated DOCX engine, Chart.js 4.6.3 and Shiki 4.6.1. Its archive measures 17,575,087 bytes compressed and 66,245,669 bytes unpacked across 2,780 files.

## 35.3.1

No changes in this release.

## 35.3.0

No changes in this release.

## 35.2.0

No changes in this release.

## 35.1.0

No changes in this release.

## 35.0.0

No changes in this release.

## 34.0.0

### Patch Changes

- 124c34c: Discover companion elements in open shadow roots through the same autoloader that upgrades core components. A companion load failure leaves other elements usable. Flag assets load when discovery finds a flag, so text-only locale pickers skip the flag resolver.
- 1675eb5: Document the utility stylesheet and class required to hide a container until its custom elements upgrade, and clarify how the loader clears cloak markers.

## 33.11.0

No changes in this release.

## 33.10.0

No changes in this release.

## 33.9.0

No changes in this release.

## 33.8.1

No changes in this release.

## 33.8.0

No changes in this release.

## 33.7.0

No changes in this release.

## 33.6.0

No changes in this release.

## 33.5.0

No changes in this release.

## 33.4.0

### Patch Changes

- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 33.3.0

### Minor Changes

- 8da89aa: The single-script-tag build now bundles everything: every optional peer (Chart.js and its plugins, PDF.js, MapLibre, Shiki, KaTeX, marked, DOMPurify, SheetJS, mammoth, PapaParse, ical.js, postal-mime, epub.js, the PowerPoint renderer, d3, qrcode, the emoji data and `libphonenumber-js`), the 80 locale catalogs, and the `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-map`, `@aceshooting/lyra-3d` and `@aceshooting/lyra-flags` companions. Every component works from one script tag with no import map, and a page still fetches only the chunks it renders. The PDF.js, lyra-map, MapLibre and lyra-3d workers ship beside their chunks and are configured automatically, including cross-origin. The catalog for the document's `lang` (or its base language) loads automatically, `<lr-gen-view>`, `<lr-gen-devtools>` and `<lr-docx-editor>` load on first sight, and `<lr-flag>` resolves flags without a separate registration. New modules beside the loader: `dist/lyra-gen.js`, `dist/lyra-docs.js` and `dist/phone-numbers.js`, plus `docx-editor.css`. Bundled peers are enabled by default; `data-lyra-optional-peers` now narrows them (`none` disables them all). `THIRD_PARTY_NOTICES.md` is generated from the bundle graph.

## 33.2.0

No changes in this release.

## 33.1.0

No changes in this release.

## 33.0.0

### Minor Changes

- 6dc25b2: Ship the opt-in `accent-roles.css` stylesheet (per-role `data-lr-accent-*` remapping) alongside the other CDN stylesheets, exported as `@aceshooting/lyra-cdn/accent-roles.css`.

## 32.1.0

### Minor Changes

- cd597ad: Add `@aceshooting/lyra-cdn`: a companion package with a pre-bundled build of `@aceshooting/lyra-ui`. One `<script type="module">` tag loads Lyra with lit, tslib and Floating UI inlined into code-split chunks, no import map or build step required. The loader starts the autoloader on `DOMContentLoaded`, honours `data-lyra-autoload="false"`, reveals `lr-cloak` content once the first scan settles (cap: `data-lyra-cloak-timeout`, default 2000 ms), and ships the theme, density, accents, native and utilities stylesheets beside it. Optional peers and translation catalogs stay unbundled and fail closed.
