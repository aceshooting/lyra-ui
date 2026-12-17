## Currency catalog and rate helpers

- **`currency-helpers`** — Registration-free data helpers.
  Import: `@aceshooting/lyra-ui/currency.js`.
  `CURRENCY_CODES: readonly LyraCurrencyCode[]` is the frozen, pinned 178-code ISO catalog,
  including `XTS` and `XXX`; `LyraCurrencyCode` is its literal code union. The picker's omitted
  catalog excludes those two sentinel codes. Custom three-letter codes remain supported.
  `getCurrencyCatalog(locale: string, currencies?: LyraCurrencyCatalog): readonly LyraCurrencyDisplayEntry[]`
  returns frozen localized rows for the full catalog or a caller-ordered subset; `[]` stays empty.
  `LyraCurrencyCatalog` and `LyraCurrencyEntry` have the shapes documented under
  [`lr-currency-picker`](./lr-currency-picker.md#lr-currency-picker).
  `LyraCurrencyDisplayEntry { readonly code: string; readonly label: string; readonly symbol: string; readonly narrowSymbol: string; readonly disabled: boolean; readonly group?: string }`
  includes both ordinary and narrow symbols. Explicit caller labels/symbols take precedence;
  unsupported display data falls back to the code. Input catalogs use the picker's 1024-row bound.

  `LyraCurrencyRateSnapshot { readonly base: string; readonly date: string | null; readonly rates: Readonly<Partial<Record<string, number>>> }`
  stores units of each quoted currency per one unit of `base`. Missing quotes remain unavailable.
  `date` is provider as-of metadata: explicit `null` when unknown, otherwise a nonblank string of
  at most 128 UTF-16 code units. It is preserved, never replaced with a fetch timestamp.
  `LyraCurrencyRateLoadOptions { readonly signal?: AbortSignal }` controls one load.
  `LyraCurrencyRateLoader = (context: { readonly signal: AbortSignal }) => Promise<unknown>`
  is a caller-owned adapter returning the snapshot shape.
  `LyraCurrencyRateSource = LyraCurrencyRateSnapshot | LyraCurrencyRateLoader` accepts saved
  data or that adapter; there is no default exchange-rate service.

  `normalizeCurrencyRates(input: unknown): LyraCurrencyRateSnapshot` validates, clones and
  freezes the whole snapshot and its rate table. Codes are trimmed, uppercased three-letter
  ASCII identifiers, without requiring ISO membership. Records must have plain or null prototypes
  and own data fields; arrays, accessors, duplicate normalized codes and nonpositive/nonfinite
  quotes are rejected. At most 512 currencies are accepted, including the base. Only an omitted
  base quote is inserted as `1`; a supplied base quote must equal `1`. Malformed data throws
  `TypeError`, and an oversized table throws `RangeError`.

  `loadCurrencyRates(source: LyraCurrencyRateSource, options?: LyraCurrencyRateLoadOptions): Promise<LyraCurrencyRateSnapshot>`
  normalizes static data or invokes the loader once. A pre-aborted signal prevents invocation;
  aborting in flight rejects promptly with the signal's reason, even if the provider ignores it.
  Late results are discarded and provider failures otherwise retain their original identity.
  Calls are independent: the application owns transport, authentication, response-size limits,
  caching, persistence and protection against an older request replacing newer state.

  `convertCurrency(amount: number, from: string, to: string, snapshot: LyraCurrencyRateSnapshot): number`
  converts finite signed amounts using the shared base, without monetary rounding. Both quotes
  are required even for zero or same-currency requests. Malformed inputs throw `TypeError`;
  missing quotes, overflow or a nonzero result that underflows to zero throw `RangeError`.
  Keep original prices and historical snapshot policy in the application. Restrict a rate-backed
  picker's catalog to the snapshot's actual quote keys, rather than offering every ISO code.

```ts
import { convertCurrency, normalizeCurrencyRates } from '@aceshooting/lyra-ui/currency.js';

const snapshot = normalizeCurrencyRates({
  base: 'EUR',
  date: '2026-09-08',
  rates: { USD: 1.1, GBP: 0.85 }
});
const supportedCurrencies = Object.keys(snapshot.rates); // Includes the base EUR.
const displayedAmount = convertCurrency(100, 'EUR', 'USD', snapshot);
// Bind supportedCurrencies to the currency picker's currencies property.
```
