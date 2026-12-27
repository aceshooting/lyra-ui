<!-- GENERATED from llms/forms/lr-search-query-input.md -->

# `lr-search-query-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-search-query-input.js';` (stable alias, registers tag)
- **Class** `LyraSearchQueryInput`, unregistered from `@aceshooting/lyra-ui/components/forms/search-query-input/search-query-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated slot** `error-text` since `unreleased`; use slot `slot="error"`; removal not before `41.0.0` — Every form control takes custom error content in the error slot.
- **Optional peers** none
- **Themeable via** 20 parts, 52 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-search-query-input`

A form-associated tokenized facet search query bar supporting structured `facet:op:value` chips
(`status:open`, `-level:debug`, `latency:>=250`, `author:"Ada Lovelace"`, escaped quotes) alongside
free-text terms and contextual autocomplete — designed to pair with `lr-data-grid`, `lr-table`,
and `lr-log-viewer`.

`value` (the full serialized query string submitted in `FormData`) and `tokens` (the parsed frozen
`readonly LyraSearchQueryToken[]` snapshot) stay synchronously aligned. Programmatic writes to
`value` or `tokens` remain silent. User edits emit native `input`/`change` paired with typed
`lr-input`/`lr-change` events, and Enter (when no autocomplete suggestion is active) or clicking the
submit button emits `lr-search`.

**Properties:**

- `value: string = ''` — Full serialized query string, synced synchronously with `FormAssociated` and `FormData`.
- `defaultValue: string = ''` (attribute `value`, reflected) — Reset default restored by `form.reset()`.
- `tokens: readonly LyraSearchQueryToken[]` — Reactive frozen array of parsed facet and free-text tokens; assigning `tokens` serializes synchronously to `value`.
- `facets: readonly LyraSearchFacet[]` — Facet schema definitions powering contextual autocomplete, operator validation, and negation rules. Sanitized through the shared bounded collection snapshot boundary.
- `placeholder?: string` — Placeholder displayed in the inline draft `<input>`.
- `withClear: boolean = false` (attribute `with-clear`, reflected) / `clearable: boolean = false` (synced non-reflected alias) — Shows a clear button while the query is non-empty and editable.
- `size: LyraSize = 'm'` (reflected) — Shared `2xs`–`xl` size ladder (`small`, `medium`, `large` accepted).
- `appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`, `'plain'`, or `'accent'`.
- `pill: boolean = false` (reflected) — Rounds the query bar and facet chips into pill shapes.
- `readonly: boolean = false` (reflected) — Prevents editing, chip removal, clearing, and autocomplete while keeping the control focusable and submittable.
- `maxTokens: number = 50` (attribute `max-tokens`) — Upper bound on retained tokens per query; terms past it are dropped from `value` too, and from the field on Enter, search or blur (clamped to `[1, 1000]`; blank or non-finite values default to `50`).
- `name: string = ''` (reflected), `required: boolean = false` (reflected), `disabled: boolean = false` (reflected), `customError: string | null = null` (attribute `custom-error`, reflected), `form`, `labels`, `validity`, `validationMessage`, `willValidate`, `effectiveDisabled` — Standard `FormAssociated` surface.
- `label: string = ''`, `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected), `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected), `hint: string = ''`, `errorText: string = ''` (attribute `error-text`), `accessibleLabel: string = ''` (attribute `aria-label`).
- Native text passthrough: `autocomplete: string = 'off'`, `inputMode` / `inputmode` (`inputmode`), `enterKeyHint` / `enterkeyhint` (`enterkeyhint`, default `'search'`), `spellcheck: boolean = false`, `autocapitalize: string = 'none'`, `autocorrect: boolean = false`.

**Methods:** `focus(options?)`, `blur()`, `click()`, `select()`, `setSelectionRange(start, end, direction?)`, `setRangeText(replacement, start?, end?, selectionMode?)`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, `resetValidity()`, `getForm()`, `setFormValue(value)`, plus `static validators`. Selection getters/setters: `selectionStart`, `selectionEnd`, `selectionDirection`.

**Helper functions (exported from `@aceshooting/lyra-ui/components/lr-search-query-input.js`):**

- `parseSearchQuery(raw: string, facets?: readonly LyraSearchFacet[], maxTokens?: number): readonly LyraSearchQueryToken[]` — Pure linear-time parser turning a query string into frozen `LyraSearchQueryToken` entries (`facet` or `text`).
- `serializeSearchQuery(tokens: readonly LyraSearchQueryToken[]): string` — Deterministic serializer round-tripping through `parseSearchQuery`.

**TypeScript contracts:**

`LyraSearchFacetOption {
  readonly value: string;
  readonly label?: string;
  readonly description?: string;
}`

`LyraSearchFacet {
  readonly key: string;
  readonly label?: string;
  readonly description?: string;
  readonly operators?: readonly LyraSearchOperator[];
  readonly options?: readonly LyraSearchFacetOption[];
  readonly negated?: boolean;
}`

`LyraSearchQueryEventDetail {
  readonly value: string;
  readonly tokens: readonly LyraSearchQueryToken[];
}`

`LyraSearchQuerySearchDetail extends LyraSearchQueryEventDetail {
  readonly query: string;
  readonly value: string; // deprecated, repeats query
  readonly tokens: readonly LyraSearchQueryToken[];
}`

**Slots:** `label`, `hint`, `error`, `start`, `end`, `clear-icon`, `submit-icon`. The deprecated slot
`error-text` is shown only while `error` is empty.

**Events:**

- `input` (`Event`) — Native bubbling, composed notification on live edits and chip changes.
- `change` (`Event`) — Native bubbling, composed notification on committed changes.
- `focus` (`FocusEvent`) / `blur` (`FocusEvent`) — Relayed native focus events from the internal combobox input.
- `lr-invalid` (`CustomEvent<null>`, cancelable) — Fired when constraint validation fails; `preventDefault()` cancels the native `invalid` event.
- `lr-input` (`CustomEvent<{ value: string; tokens: readonly LyraSearchQueryToken[] }>`) — Fired on live edits with a frozen token snapshot.
- `lr-change` (`CustomEvent<{ value: string; tokens: readonly LyraSearchQueryToken[] }>`) — Fired on committed query changes.
- `lr-search` (`CustomEvent<{ query: string; tokens: readonly LyraSearchQueryToken[]; value: string }>`; `value` is a deprecated copy of `query`) — Fired on Enter (when no autocomplete suggestion is active) or clicking the submit button.
- `lr-clear` (`CustomEvent<null>`) — Fired after the clear button empties the query.

**CSS parts:** `form-control`, `form-control-label`, `input-wrapper`, `tokens`, `token`, `token-key`, `token-value`, `token-remove`, `input`, `start`, `end`, `clear-button`, `submit-button`, `listbox`, `option`, `option-label`, `option-description`, `option-meta`, `hint`, `error`.

**CSS custom properties:** `--lr-search-query-input-fill`, `--lr-search-query-input-border-color`, `--lr-search-query-input-focus-border-color`, `--lr-search-query-input-invalid-border-color`, `--lr-search-query-input-radius`, `--lr-search-query-input-padding`, `--lr-search-query-input-gap`, `--lr-search-query-input-font-size`, `--lr-search-query-input-control-min-height`, `--lr-search-query-input-control-height`, `--lr-search-query-input-input-inline-size`, `--lr-search-query-input-min-input-inline-size`, `--lr-search-query-input-placeholder-color`, `--lr-search-query-input-token-bg`, `--lr-search-query-input-token-color`, `--lr-search-query-input-token-key-color`, `--lr-search-query-input-negated-token-bg`, `--lr-search-query-input-negated-token-color`, `--lr-search-query-input-token-padding`, `--lr-search-query-input-token-gap`, `--lr-search-query-input-token-radius`, `--lr-search-query-input-action-hover-bg`, `--lr-search-query-input-option-hover-bg`, `--lr-search-query-input-shadow`, `--lr-form-control-font-size`, `--lr-form-control-height`, `--lr-form-control-padding-block`, `--lr-form-control-focus-shadow`, `--lr-form-control-transition`, `--lr-form-control-focus-outline`, `--lr-form-control-invalid-border-color`, `--lr-form-control-required-content`, `--lr-form-control-required-color`, `--lr-form-control-required-offset`, `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, `--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`, `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`, `--lr-form-control-label-collapse-inline-size`, `--lr-form-control-touch-font-size-min`, `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`, `--lr-overlay-shadow-anchored`, `--lr-select-listbox-padding`, `--lr-select-option-min-block-size`, `--lr-select-option-padding`, `--lr-select-option-radius`.

**CSS states:** `:state(disabled)`, `:state(blank)`, `:state(readonly)`, `:state(required)`, `:state(optional)`, `:state(valid)`, `:state(invalid)`, `:state(user-valid)`, `:state(user-invalid)`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-search-query-input.js';

  const input = document.querySelector('lr-search-query-input');
  input.facets = [
    {
      key: 'status',
      label: 'Status',
      options: [{ value: 'open' }, { value: 'closed' }],
    },
    {
      key: 'latency',
      label: 'Latency',
      operators: [':', '>', '>=', '<', '<=', '!='],
    },
  ];
  input.addEventListener('lr-search', (event) => {
    console.log(event.detail.query, event.detail.tokens);
  });
</script>

<lr-search-query-input
  name="q"
  label="Filter records"
  placeholder="status:open latency:>=250"
  with-clear
></lr-search-query-input>
```
