# @aceshooting/lyra-translations

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-translations.json)](https://codecov.io/gh/aceshooting/lyra-ui)

[![npm](https://img.shields.io/npm/v/%40aceshooting%2Flyra-translations)](https://www.npmjs.com/package/@aceshooting/lyra-translations)
[![Node.js](https://img.shields.io/node/v/%40aceshooting%2Flyra-translations)](https://www.npmjs.com/package/@aceshooting/lyra-translations)

The built-in locale catalogs for [`@aceshooting/lyra-ui`](https://github.com/aceshooting/lyra-ui/tree/main/packages/lyra-ui).
English is built into `lyra-ui`; every other locale is an opt-in, side-effect-only import from this package.

## Install

```bash
pnpm add @aceshooting/lyra-ui @aceshooting/lyra-translations
```

Use the same version as the required `@aceshooting/lyra-ui` peer. Lyra UI declares this package as
optional, so install it only when your app needs a non-English locale or `loadLyraLocale()`.

## Usage

Import a locale to register it, then select it:

```js
import '@aceshooting/lyra-translations/fr.js';
import { setLyraLocale } from '@aceshooting/lyra-ui/localization.js';

setLyraLocale('fr');
```

Each locale also has one slice per component family for smaller bundles, for example
`@aceshooting/lyra-translations/fr/forms.js`. `locales.json` in `@aceshooting/lyra-ui` lists every
locale with its exact import specifiers, direction and coverage. A regional catalog that only
records its differences from English ships only the core slices that differ: `en-GB` has no
`layout` or `overlays` slice, so import `en-GB.js` or a slice that `locales.json` lists.
Standalone companion slices (`docx-editor`, `xlsx-editor`, `live-chat`) are always emitted for
every shipped locale — including `en-GB` even when a companion currently has no British spelling
overrides — so importing `<locale>/<companion>.js` works uniformly and registers the regional
delta.
The package exports only the paths that `locales.json` lists, so TypeScript reports any other
locale or slice. For a bare `import '…/fr.js'` that needs `noUncheckedSideEffectImports`, which is on by
default from TypeScript 6.

The `docx-editor` slice translates the toolbar, dialogs, status messages and accessible
names of `lr-docx-editor` from `@aceshooting/lyra-docs`. Import
`@aceshooting/lyra-translations/fr/docx-editor.js` to load just the French editor
messages, or import `fr.js` for all families. English defaults ship with the editor.
The `xlsx-editor` slice does the same for `lr-xlsx-editor`.

The `live-chat` slice translates the top bar, composer, dialogs, status messages and accessible
names of `lr-live-chat` from `@aceshooting/lyra-live`. Import
`@aceshooting/lyra-translations/fr/live-chat.js` to load just the French live-chat messages (plus
`shared.js` and the slices used by rendered controls), or import `fr.js` for all families. English
defaults ship with `@aceshooting/lyra-live`.

The `conversation` slice also includes the `genView*` renderer and panel-editing messages and the
`genExport*` data-export column labels used by the optional `@aceshooting/lyra-gen` companion. Full locale
imports include them automatically. With slices,
load `conversation.js` for generated-view empty/loading/error and action messages, plus the
families and `shared.js` used by the generated controls. Gen keeps English fallbacks locally;
translations still use the matching **Lyra UI** package version. Registered messages update mounted
views, while `.strings` can override renderer copy per instance. Generated prose and caller labels
are application content and are not translated by these catalogs. Locale selection does not set
text direction: set an inherited `dir` for RTL content.

To load catalogs lazily instead, use `loadLyraLocale()` from `@aceshooting/lyra-ui/locale-loader.js`;
it imports from this package.

Upgrading from lyra-ui 26 or earlier: the catalogs moved to this package in [v27](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v27.md#2700); the
[upgrade table](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/README.md#upgrading) covers v28 onward.

## Versioning

This package is versioned together with `@aceshooting/lyra-ui`; use matching versions.

MIT licensed.
