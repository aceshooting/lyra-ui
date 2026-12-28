## Country, time-zone and unit catalog helpers

These granular modules register no custom elements. Country/unit name resolution returns frozen
rows with `code`, resolved `label`, `searchText`, optional `symbol`, `group` and `disabled`.
Their `SelectionCatalogRow` return type is also available as a type-only package-root export.
Both helpers use the shared 1024-row bound, preserve order and explicit empty display overrides,
and skip invalid or duplicate rows. Pass the application's locale explicitly.

- **`selection-catalog-types`** — Type-only import: `@aceshooting/lyra-ui`.
  `SelectionCatalogEntry { readonly code: string; readonly label?: string; readonly symbol?: string;
  readonly group?: string; readonly disabled?: boolean }` is the shared caller-row shape.
  `SelectionCatalogRow extends SelectionCatalogEntry { readonly label: string; readonly searchText: string;
  readonly code: string; readonly symbol?: string; readonly group?: string; readonly disabled?: boolean }`
  is the resolved display row; its signature includes the inherited fields. The country and unit
  name helpers return readonly arrays of these frozen rows.

- **`catalog-picker-events`** — Type-only import: `@aceshooting/lyra-ui`.
  `LyraCatalogPickerChangeDetail { readonly value: string; readonly previousValue: string }`
  is the shared committed-selection detail. `LyraCountryChangeDetail`, `LyraTimeZoneChangeDetail`
  and `LyraUnitChangeDetail` name this same shape from their respective component modules.
  `LyraCatalogPickerEventMap { 'lr-input': CustomEvent<LyraCatalogPickerChangeDetail>;
  'lr-change': CustomEvent<LyraCatalogPickerChangeDetail>;
  'lr-change-request': CustomEvent<LyraCatalogPickerChangeDetail>; 'lr-invalid': CustomEvent<null>;
  'lr-load-error': CustomEvent<{ error: unknown }>; input: Event; change: Event; focus: FocusEvent; blur: FocusEvent }`
  plus the popup's `lr-show`, `lr-after-show`, `lr-hide`, `lr-after-hide`, `lr-activate` and
  `lr-clear` entries from `LyraSelectEventMap`, is the shared event contract extended by each
  picker-specific event map.

- **`country-catalog`** — Import: `@aceshooting/lyra-ui/countries.js`.
  `COUNTRY_CODES: readonly LyraCountryCode[]` is the frozen ISO alpha-2 list;
  `LyraCountryCode` is its literal code union.
  `LyraCountryEntry { readonly code: string; readonly label?: string | undefined; readonly group?: string | undefined; readonly disabled?: boolean | undefined }`
  and `LyraCountryCatalog = readonly string[] | readonly LyraCountryEntry[]` describe caller rows.
  `resolveCountryNames(countries: LyraCountryCatalog, locale: string): readonly SelectionCatalogRow[]`
  trims/uppercases two-letter codes and resolves localized region names with code fallbacks.

- **`time-zone-catalog`** — Import: `@aceshooting/lyra-ui/time-zones.js`.
  `LyraTimeZoneEntry { readonly code: string; readonly label?: string | undefined; readonly group?: string | undefined; readonly disabled?: boolean | undefined }`
  and `LyraTimeZoneCatalog = readonly string[] | readonly LyraTimeZoneEntry[]` describe caller rows.
  `getTimeZoneCodes(): readonly string[]` returns a frozen list of `UTC` followed by the runtime's
  sorted primary IANA identifiers, capped at 1024 entries. The fallback is `['UTC']`; it does not
  inspect or select the user's current zone.

- **`unit-catalog`** — Import: `@aceshooting/lyra-ui/units.js`.
  `UNIT_CODES: readonly LyraUnitCode[]` is the frozen standard simple-unit list;
  `LyraUnitCode` is its literal code union.
  `LyraUnitEntry { readonly code: string; readonly label?: string | undefined; readonly symbol?: string | undefined; readonly group?: string | undefined; readonly disabled?: boolean | undefined }`
  and `LyraUnitCatalog = readonly string[] | readonly LyraUnitEntry[]` describe caller rows.
  `resolveUnitNames(units: LyraUnitCatalog, locale: string): readonly SelectionCatalogRow[]`
  resolves localized singular names and short symbols, retaining caller overrides and using the
  identifier when `Intl` cannot format it. It never converts a measurement.
