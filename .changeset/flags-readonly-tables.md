---
"@aceshooting/lyra-flags": major
---

The types of `FLAG_LOADERS`, `FLAG_LOADERS_DETAILED`, `FLAG_LOADERS_COMPACT` and the result of `flagUrls()` are now readonly, and a lookup can be `undefined`. The tables were already frozen, and the detailed and compact ones hold only 65 codes, so such writes and calls compiled and then threw. Nothing changes at runtime.

- Copy a table before you edit it: `const urls = { ...await flagUrls(), fr: '/local.svg' };`
- Instead of `FLAG_LOADERS_COMPACT[code]()`, call `flagUrl(code, { variant: 'compact' })`, which falls back to the standard flag, or check the loader first: `await FLAG_LOADERS_COMPACT[code]?.()`.

`@aceshooting/lyra-flags/flags/*` now serves only the `.svg` and `.webp` files. The generated loader modules in that folder were never documented: import from `@aceshooting/lyra-flags` or its `/standard`, `/compact` and `/detailed` entries.
