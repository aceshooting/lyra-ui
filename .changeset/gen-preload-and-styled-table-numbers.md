---
'@aceshooting/lyra-gen': minor
---

Add `preloadCatalog(catalog, roles?)` to `catalog.js` and the package root. It warms the lazy
component modules a catalog's roles declare, for every role or only the named ones, before any
generated view connects. `lr-gen-view` does not call a loader a preload completed again and shares
a preload still in flight, so nothing loads twice. The returned promise never rejects: it resolves to the `loaded`, `failed` and
`unknown` roles, and a failed load is retried by the next preload or render.

Table column number formats accept a `style` of `decimal`, `currency`, `percent` or `unit`, with
`currency`, `currencyDisplay`, `unit`, `unitDisplay`, `notation` and minimum/maximum fraction
digits. `currencyKey` reads each row's ISO 4217 currency from another row field, falling back to
the column `currency` and then to a plain number. Values stay numbers and display in the view's
locale; styled number columns align at the inline end. Formatted table columns now sort by their
raw number or date instead of the displayed text.
