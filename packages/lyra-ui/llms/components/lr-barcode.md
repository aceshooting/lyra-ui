<!-- GENERATED from llms/media/lr-barcode.md -->

# `lr-barcode`

- **Import** `import '@aceshooting/lyra-ui/components/lr-barcode.js';` (stable alias, registers tag)
- **Class** `LyraBarcode`, unregistered from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `displayValue` / `display-value` since `unreleased`; use property `without-value-text`; removal not before `41.0.0` — Booleans default to false, so an option that is on by default is turned off with a without-* attribute.
- **Optional peers** none
- **Themeable via** 6 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-barcode`

Zero-dependency pure-SVG 1D barcode generator (companion to `lr-qr-code`). Encodes `value`
synchronously into crisp SVG `<rect>` bars across seven standard symbologies and renders
identically in browser DOM and SSR Declarative Shadow DOM.

Invalid inputs fail closed with a localized `[part="error"]` state and emit `lr-error` rather than
drawing a corrupted, unscannable symbol. Empty values render `[part="empty"]`.

**Properties:**

- `value: string = ''` (attribute `value`) — data payload to encode. Finite numbers stringify;
  `null`, removed attributes, and other non-strings normalize to `''`.
- `format: LyraBarcodeFormat = 'code128'` (attribute `format`, reflected) — symbology used to encode
  `value`:
  - `'code128'` (default): printable ASCII (`0x20`–`0x7E`, up to 256 characters) with automatic
    Code B/C switching, standard start code, Modulo-103 checksum, and stop pattern.
  - `'ean13'`: 12 or 13 digits; computes or validates the GS1 Modulo-10 check digit with L/G/R
    parity encoding and guard bars.
  - `'ean8'`: 7 or 8 digits; computes or validates the GS1 Modulo-10 check digit with guard bars.
  - `'upca'`: 11 or 12 digits; computes or validates the GS1 Modulo-10 check digit with guard bars.
  - `'code39'`: uppercase `A`–`Z`, `0`–`9`, and `-. $/+%` (up to 256 characters) with `*` start/stop
    and optional Modulo-43 `check-digit`.
  - `'itf14'`: 13 or 14 digits; Interleaved 2 of 5 with GS1 Modulo-10 check digit and optional
    `bearer-bars`.
  - `'codabar'`: `0`–`9` and `-$:/.+` (up to 256 characters), with optional explicit `A`–`D`
    start/stop delimiters (defaults to `A`...`A` when omitted).
  Invalid format values normalize to `'code128'`.
- `label: string = ''` (attribute `label`) — accessible-name fallback when host `aria-label` is
  absent; falls back to the canonical encoded value (or uppercase format name for whitespace-only
  Code 128 payloads). Caller-supplied data, not routed through `localize()`.
- `withoutValueText: boolean = false` (attribute `without-value-text`, reflected) — hides the canonical
  human-readable encoded value below the bars. The inverse `displayValue: boolean = true` (attribute
  `display-value`) is deprecated; it shares the same state, so the last write wins.
- `width: number = 2` (attribute `width`) — single narrow module width in SVG user units (px),
  clamped to `1`–`20`. Blank attributes keep the default `2`.
- `height: number = 80` (attribute `height`) — standard bar height in SVG user units (px), clamped
  to `16`–`600`. Blank attributes keep the default `80`.
- `margin: number = 10` (attribute `margin`) — horizontal quiet zone on each side in module units,
  clamped to `0`–`50`. Blank attributes keep the default `10`.
- `checkDigit: boolean = false` (attribute `check-digit`, reflected) — appends a Modulo-43 check
  character when `format="code39"`.
- `bearerBars: boolean = false` (attribute `bearer-bars`, reflected) — draws protective bearer bars
  around the quiet zone when `format="itf14"`.
- `decorative: boolean = false` (attribute `decorative`, reflected) — hides the SVG from assistive
  technology (`aria-hidden="true"`). An explicit empty host `aria-label=""` has the same effect.
- `fill: string = ''` (attribute `fill`) — explicit bar and text color override taking precedence
  over `--lr-barcode-fill` outside forced-colors mode.
- `background: string = ''` (attribute `background`) — explicit SVG background color override
  taking precedence over `--lr-barcode-bg` outside forced-colors mode.

`type LyraBarcodeFormat = 'code128' | 'ean13' | 'ean8' | 'upca' | 'code39' | 'itf14' | 'codabar'`

`type LyraBarcodeErrorReason = 'empty' | 'invalid-characters' | 'invalid-length' | 'invalid-checksum'`

`LyraBarcodeErrorEventDetail {
  readonly reason: LyraBarcodeErrorReason;
  readonly value: string;
  readonly format: LyraBarcodeFormat;
}`

`LyraBarcodeEventMap {
  'lr-error': CustomEvent<LyraBarcodeErrorEventDetail>;
}`

`LyraBarcodeBarRun {
  readonly x: number;
  readonly width: number;
  readonly guard?: boolean;
}`
  (deprecated name with the same fields: `BarcodeBarRun {
  readonly x: number;
  readonly width: number;
  readonly guard?: boolean;
}`)

`LyraBarcodeEncodeOptions {
  readonly checkDigit?: boolean | undefined;
}`
  (deprecated name with the same fields: `BarcodeEncodeOptions {
  readonly checkDigit?: boolean | undefined;
}`)

`LyraBarcodeEncodeSuccess {
  readonly ok: true;
  readonly format: LyraBarcodeFormat;
  readonly widths: readonly number[];
  readonly bars: readonly LyraBarcodeBarRun[];
  readonly totalModules: number;
  readonly normalizedText: string;
}`
  (deprecated name with the same fields: `BarcodeEncodeSuccess {
  readonly ok: true;
  readonly format: LyraBarcodeFormat;
  readonly widths: readonly number[];
  readonly bars: readonly LyraBarcodeBarRun[];
  readonly totalModules: number;
  readonly normalizedText: string;
}`)

`LyraBarcodeEncodeError {
  readonly ok: false;
  readonly format: LyraBarcodeFormat;
  readonly reason: LyraBarcodeErrorReason;
}`
  (deprecated name with the same fields: `BarcodeEncodeError {
  readonly ok: false;
  readonly format: LyraBarcodeFormat;
  readonly reason: LyraBarcodeErrorReason;
}`)

**Pure helpers (granular import from `@aceshooting/lyra-ui/components/lr-barcode.js`):**

- `encodeBarcode(value: string, format?: LyraBarcodeFormat, options?: LyraBarcodeEncodeOptions): LyraBarcodeEncodeResult`
- `computeGs1CheckDigit(dataDigits: string): number`
- `computeCode39CheckChar(value: string): string`
- `BARCODE_FORMATS`, `MAX_BARCODE_VALUE_LENGTH`

**Events:**

- `lr-error` (`CustomEvent<LyraBarcodeErrorEventDetail>`) — bubbles and composes (non-cancelable)
  whenever a non-empty `value` fails validation for the active `format`. Not emitted for an empty
  value (`[part="empty"]`).

**Slots:** none.

**CSS parts:** `base`, `svg`, `bars`, `text`, `error`, `empty`.

**CSS custom properties:** `--lr-barcode-fill` (default `var(--lr-color-text)`),
`--lr-barcode-bg` (default `transparent`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-barcode.js';
</script>

<lr-barcode format="ean13" value="4006381333931" label="Product EAN-13"></lr-barcode>
<lr-barcode format="code128" value="INV-2026-0042"></lr-barcode>
<lr-barcode format="itf14" value="00012345600012" bearer-bars></lr-barcode>
```

**Known gotchas:**

- **Physical LTR orientation under RTL:** Barcodes are optical left-to-right symbols, so
  `[part="svg"]` and `[part="text"]` pin `direction: ltr` even inside a `dir="rtl"` document while
  localized `[part="empty"]` and `[part="error"]` text inherit RTL alignment.
- **Forced colors:** Under `@media (forced-colors: active)`, bars and text always paint
  `CanvasText` on `Canvas`, overriding custom `fill`/`background` values to preserve scannable
  contrast.
- **Error announcements:** `[part="error"]` is ordinary visible text, not a shadow live region.
  Post-mount transitions into an error state announce through the shared light-DOM
  `[data-lr-live-region="assertive"]` sink while initial mount remains silent.
- **Responsive scaling:** The SVG uses `max-inline-size: 100%; block-size: auto` with an exact
  `viewBox`, so wide barcodes scale smoothly inside narrow (320px) containers without overflowing.
