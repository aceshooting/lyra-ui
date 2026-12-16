---
'@aceshooting/lyra-translations': major
---

**Breaking:** the package exports only the catalogs and slices it ships, the ones `locales.json` in `@aceshooting/lyra-ui` lists. The `./*.js` and `./*.d.ts` wildcards are gone. Every shipped catalog and slice keeps its import path.

- Upgrade: replace an import of a `.d.ts` path with its `.js` catalog, for example `@aceshooting/lyra-translations/fr.js`. The declarations are found automatically.
- A misspelled or unshipped path, such as `en-GB/charts.js`, is now refused by Node and reported by TypeScript. For a bare `import '…/fr.js'`, TypeScript reports it only with `noUncheckedSideEffectImports`, which is on by default from TypeScript 6.
