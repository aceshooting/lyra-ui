<!-- GENERATED from llms/forms/lr-combobox.md -->

# `lr-combobox`

- **Import** `import '@aceshooting/lyra-ui/components/lr-combobox.js';` (stable alias, registers tag)
- **Class** `LyraCombobox`, unregistered from `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 43 parts, 62 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `combobox`: `--lr-combobox-gap`, `--lr-combobox-radius`, `--lr-combobox-trigger-shadow`; `combobox-input`: `--lr-combobox-input-text-align`; `form-control-label`: `--lr-form-control-required-content`; `listbox`: `--lr-theme-scrollbar-color`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-width`; `option-badge`: `--lr-combobox-option-badge-bg`
- **Documented with** `lr-option` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-combobox` / `lr-option`

The trigger takes its vertical inset from `--lr-form-control-padding-block` at each size. Additional
styling hooks include `--lr-combobox-font-family` (default `inherit`), `--lr-combobox-input-text-align`
(default `start`, including populated auto-directed inputs), `--lr-combobox-trigger-shadow` (default
`none`), and `--lr-combobox-shadow`
(default `var(--lr-overlay-shadow-anchored, var(--lr-shadow-m))`). Under `commit="text"`, dismissing
the suggestion list without selecting preserves the typed draft in the input until Enter or blur
commits it.

The editable combobox uses native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

Style the `lr-combobox` label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

Filterable single/multi-select combining a text input with a listbox. Mirrors the core
`<wa-combobox>` API under the `lr-` prefix. **Form-associated**, with shared internals and validation plumbing while retaining its own
single/multiple value and option synchronization.

Programmatic `option.selected` writes update the option immediately, including deselection and
equal-value writes. The owning combobox reconciles selection and form state once in the next
microtask; await one microtask before reading settled parent state. These writes do not change the
reset default or emit picker input/change events. Assign the parent value array for a bulk
replacement. Owner synchronization does not echo as a consumer selected write.

When `multiple` becomes false, the public value, live option flags, popup `aria-selected`,
`selectedRows`, event `data` and `with-unknown-option` rows expose one selected occurrence. The
retained multiple-selection history returns if multiple is enabled again without another selection
write. A populated `multiple` combobox describes its input by every committed label (visually
hidden), so the tags collapsed behind "+N" are announced too.
Activating an equal-valued suggestion in multiple mode toggles the shared value. A chosen row
supplies its label and data. Programmatically supplied repeated values can be read with
`FormData#getAll()` until a suggestion activation replaces the selection.

Composing keyboard events (`isComposing` or legacy key code 229) remain with filter editing; they do
not navigate, select/create a value, or dismiss the popup.

The popup marks options with `disabled`, `aria-disabled="true"`, `hidden`, or inherited or explicit
`inert` or `aria-hidden="true"` as unavailable. Changing an option's availability, including
`aria-hidden` on the option or an ancestor, updates its open row. Removing an option's `value`,
`search-text`, `title`, `group`, `sub` or `dot-color` attribute restores `''`. Text, insertion, replacement, removal, slot
reassignment/removal, and relevant attributes of `start`/`end`/`prefix`/`suffix` adornments refresh
the corresponding cloned presentation; unchanged presentation retains its clone identity while
filtering.

Host `aria-describedby` resolves external descriptions onto the native combobox filter before local
error/hint guidance. References track missing targets, replacement, removal/reinsertion, reconnect,
and adoption. Removing `label`, `hint`, or `error-text` omits the content; the property then
reads `''`.

**First-interaction registration.** Where initial-route weight is stricter than a static combobox
registration allows, keep a labelled native `<input list>` as the working pre-JavaScript control
and import only the granular combobox registration on its first focus. Copy the native value after
the import resolves so typing that happens while the chunk is in flight is not lost, then transfer
focus explicitly — the browser does not replay the focus event after custom-element upgrade:

```html
<div id="country-fallback">
  <label for="country-native">Country</label>
  <input id="country-native" name="country" list="country-options">
  <datalist id="country-options"><option value="France"></option></datalist>
</div>
<lr-combobox id="country-enhanced" name="country" label="Country" hidden disabled>
  <lr-option value="France">France</lr-option>
</lr-combobox>
<script type="module">
  const fallback = document.querySelector("#country-fallback");
  const input = document.querySelector("#country-native");
  const combobox = document.querySelector("#country-enhanced");
  let registration;
  input.addEventListener("focus", async () => {
    if (!combobox.hidden) return;
    registration ??= import(
      "@aceshooting/lyra-ui/components/lr-combobox.js"
    ).catch((error) => {
      registration = undefined; // let a later interaction retry
      console.error(error);
    });
    if (!(await registration)) return;
    combobox.value = input.value;
    input.disabled = true; // only one of the two fields may submit "country"
    combobox.disabled = false;
    fallback.hidden = true;
    combobox.hidden = false;
    combobox.focus();
  });
</script>
```

Leave the native control in place if registration fails. This pattern preserves the initial shell;
the full form-label, option, overlay, and first-open positioning contracts arrive in deferred
chunks instead of being weakened in a separate partial combobox implementation.

An `lr-option` row remains bounded by its owning listbox: the default label ellipsizes and each
`start`/`end` (or `prefix`/`suffix`) adornment is capped at 40% of the row, where a long slotted text adornment truncates with an
ellipsis. Unbroken metadata
therefore cannot widen a 320px LTR or RTL picker.

The adornment nodes are **cloned** into the row
(`option-start` / `option-end` parts, inert and `aria-hidden`, so they never join the option's
accessible name), which means the author's own `<lr-option>` subtree is left exactly where they put
it rather than being moved into a shadow root as a side effect of opening a dropdown:

```html
<lr-combobox label="Country">
  <lr-option value="fr"><lr-flag slot="start" country="fr"></lr-flag>France</lr-option>
  <lr-option value="mt"><lr-flag slot="start" country="mt"></lr-flag>Malta</lr-option>
</lr-combobox>
```

An async `source` row can carry the same two fields (`start`, `end`) alongside its existing `icon`.
`icon`/`start`/`end` accept text, a DOM node, a Lit template result or a flat list of those; any
other value (a plain object, a function) is dropped from the row instead of reaching the renderer.
Text over 4,096 UTF-16 code units and lists over 64 items are dropped the same way, and adornment
text counts toward the row's share of the 250,000-unit text ceiling.

### `lr-combobox`

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

**Properties:**

- `multiple: boolean = false` (reflected)
- `size: LyraSize = 'm'` (reflected — the shared control ladder, so both `2xs`/`xs`/`s`/`m`/`l`/`xl`
  and the `small`/`medium`/`large` spellings are accepted). The tier also scales the "+N" overflow
  tag and decorative expand icon. Non-medium tiers size ordinary and grouped popup options, with
  the touch target floor on coarse pointers. `size="s"` shares its outer control height with
  `lr-input`, `lr-select`, and `lr-segmented` without part overrides.
- `pill: boolean = false` (reflected) — rounds the trigger row's corners to a full pill, mirroring
  `lr-input`'s own `pill`. It changes the private radius default to `--lr-radius-pill`, so an
  inherited or direct `--lr-combobox-radius` remains authoritative
- `placeholder: string = ''`
- `disabled: boolean = false` (reflected)
- `readonly: boolean = false` (reflected) — the committed value stays fixed and still submits; the
  control stays focusable, selectable and copyable, but no popup opens and no typed text, pick,
  tag removal or clear can change it. Bars constraint validation like `disabled`: a
  `setCustomValidity()` error is kept but not enforced until `readonly` is cleared, and
  `reportValidity()` while barred does not mark the control interacted.
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`; also reflected as
  `aria-required` on `<input part="combobox-input">` immediately. That semantic input exposes
  `aria-invalid="true"` whenever visible error chrome is present, or after interaction while
  intrinsic/custom validity fails; it explicitly returns to `"false"` when neither applies)
- `name: string = ''`
- `label: string = ''`
- `hint: string = ''`
- `errorText: string = ''` (attribute `error-text` — static error copy shown below the hint;
  overridden by slotted `error` content when provided)
- `open: boolean = false` (reflected). Rows mount when the listbox opens and are removed after it
  closes; reopening restores them. Disabling the
  combobox, making it `readonly` or disabling its fieldset closes an open listbox at once; that
  close is policy, so it emits no `lr-hide`/`lr-after-hide` and cannot be vetoed.
- `allowCreate: boolean = false` (attribute `allow-create`) — a nonmatching query renders a
  localized create row. Activating it emits cancelable `lr-create`. After listeners return, the
  combobox appends and selects the option if creation is still enabled, the field is editable,
  and the request was accepted. This also applies in `multiple` mode. When the application later
  slots its own option with the same value, for example after saving, the appended one is removed and
  the selection keeps the value.
- `allowCustomValue: boolean = false` (attribute `allow-custom-value`) — single-select only;
  commits arbitrary text on Enter without creating an option. A pick still commits the option's
  `value`; for a free-text field use `commit="text"`
- `commit: 'value' | 'text' = 'value'` (attribute `commit`, reflected; an unsupported value normalizes to `value`) — single-select only. `text`
  makes a free-text field with suggestions: picking an option writes its **label** into `value` (so
  the form value is the text) and reports the option's `data` in the `lr-change` /
  `lr-change-request` detail; typed text commits on Enter (consumed while the list is open,
  otherwise followed by implicit form submission) and when focus leaves; the text stays after blur,
  and reopening edits it in place instead of blanking the field. Escape closes the list and drops
  an uncommitted edit. No `allow-custom-value` is needed, and no unknown-value badge is shown.
  `value = ''` means no value here, like clearing the text: the placeholder shows and `required`
  reports `valueMissing`.
  The list opens on focus in every mode, and a press on the already-focused input reopens it:

  ```html
  <lr-combobox label="Description" name="description" commit="text">
    <lr-option value="art-1">Steel bracket</lr-option>
    <lr-option value="art-2">Steel bolt</lr-option>
  </lr-combobox>
  ```
- `withUnknownOption: boolean = false` (attribute `with-unknown-option`, reflected) — appends every
  committed value that no option or async row claims to the end of the listbox as a synthetic,
  badged, keyboard-reachable, re-selectable row. Off by default. The synthetic row is filtered by
  the active query exactly like the `allow-create` row is, so a query it does not match neither
  shows it nor suppresses the "no matches" copy; re-picking it re-commits the same value and
  deliberately does **not** reclassify it as known — the badge and the row both survive, and the row
  never appears in `selectedRows`.
- `getUnknownLabel?: (value: string) => string` (attribute: false) — renders the label for a
  committed value that matches no option or async row, everywhere it appears (trigger, `multiple`
  tag, synthetic row). `getTag` cannot serve this case: it is handed a matched option and there is
  none. A blank or non-string return, or a throw, falls back to the raw value. Not consulted while an async `source` fetch has
  never yet resolved for this element — see "Unknown committed values" below; `loadingText` covers
  that window instead, since the value is not yet known to be unmatched at all
- `loading: boolean = false` (reflected) — mirrors `lr-select`'s own `loading`: whether a
  committed value's real label may still be pending because its `<lr-option>` catalog hasn't
  arrived yet (e.g. mounted asynchronously with no `source` involved). While `true`, a committed
  value that currently matches no option/row renders the localized `loadingText` placeholder in the
  trigger label or the relevant `multiple` tag instead of the raw value, with no
  `notInCatalog`/`[part='unknown-value']` badge, and the open listbox shows the same loading row a
  `source` fetch in flight shows. Independent of `source`'s own async lifecycle — either condition
  alone suppresses the unknown-value presentation. Never mutates `value`/`selectedOptions` itself,
  and does not itself disable the trigger
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the library's shared field-surface vocabulary, matching `lr-select`'s trigger.
  `outlined` (the default) is a bordered surface; `filled` swaps the border for a raised fill;
  `filled-outlined` keeps both; `plain` drops both; `accent` paints the loud brand fill with
  on-brand text (the placeholder, expand icon, adornments and `multiple` tags all ride that
  on-brand color rather than the quiet-text tokens). An unsupported value, including a raw
  attribute/property write outside this type, clamps to the `'outlined'` default
- `placement: 'top' | 'bottom' = 'bottom'` (reflected; flip/shift can still keep the listbox in view;
  an unsupported value or attribute removal restores `bottom`). Removing the `size`,
  `label-display`, `label-placement` or `stale-results` attribute likewise restores `m`, `visible`,
  `top` or `keep`
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open listbox in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the top layer once it settles closed. Unset, promotion happens only
  when a trapping ancestor forces it.
- `positioningStrategy: PlaceStrategy = 'fixed'` (attribute `positioning-strategy`, reflected) —
  the CSS positioning scheme the listbox is laid out with, spelled the same as on `lr-select`,
  `lr-popover`, `lr-dropdown`, `lr-tooltip` and `lr-color-picker`. `fixed` is this control's
  default and what it has always rendered: it positions against the viewport and escapes most
  clipping ancestors, which suits a typeahead list that usually sits inside a scrollable region;
  under a transformed, filtered or contained ancestor the listbox is promoted into the browser top
  layer where the native Popover API exists (otherwise, as before, that ancestor clips it).
  `absolute` positions against the nearest containing block and scrolls with it. An unsupported
  value resolves to the default. Like `placement`, a change takes effect the next time the listbox
  opens. When the instance sets nothing, the cascading `--lr-positioning-strategy` custom property
  (`absolute`/`fixed`, set on `:root`, a theme, or one clipping ancestor) is honoured ahead of the
  default; an explicit instance value always wins. There is deliberately no `hoist` alias here:
  unlike on `lr-select`, where it is Shoelace's established spelling, it would be a boolean
  defaulting to `true`, so its attribute could only ever express the value the control already has
- `sync?: PlaceSync` (reflected) — copies the trigger's width, height, or both onto the listbox,
  spelled the same as on `lr-dropdown`/`lr-popup`/`lr-popover`. Unset (the default), the listbox
  sizes to its own content, clamped between `--lr-size-12rem` and `--lr-size-28rem`, exactly as
  before. `sync="width"` drops that content-based clamp so a full-width trigger with short option
  labels gets a listbox that aligns to its own edges instead of floating narrower in the middle.
  A synced listbox is capped on `--lr-positioner-available-inline-size` **alone** — the space the
  positioner actually measured beside the anchor, which still keeps an over-wide trigger from
  pushing it off-screen. `--lr-popover-viewport-clamp` does **not** apply to a synced listbox — its
  92vw default used to shorten the listbox against its own trigger in exactly the full-width case
  `sync` exists for, and `lr-popup` never applied it either. It still applies with `sync` unset.
  A change applies live while the listbox is open: setting it sizes the open listbox, and unsetting
  it releases the copied width. An unsupported value, or removing the attribute, unsets it
- `withClear: boolean = false` (attribute `with-clear`, reflected) — displays the clear button
  while there is something to clear on **either** axis this control owns: a committed selection, or
  _visible_ filter text. See "the clear button covers two axes" below
- `clearable: boolean = false` — Shoelace's spelling of `withClear`, kept in sync without
  reflecting a second attribute; either one enables the same clear button. Not deprecated: Web
  Awesome names this attribute `with-clear` and Shoelace names it `clearable`, so honouring both is
  what keeps a mechanical tag rename from silently dropping the control
- `withoutExpandIcon: boolean = false` (attribute `without-expand-icon`, reflected) — omits the
  trailing `[part="expand-icon"]` dropdown chevron from the combobox row
- `selectedOptions: ComboboxSourceRow[]` (attribute: false) — pre-selected `{ value, label, ... }`
  row snapshots used to display labels for committed values immediately before or outside async
  `source` responses without showing the unknown-value badge
- `resolveSelectedLabel?: (value: string) => string | undefined` (attribute: false) — synchronous
  label resolver for committed values whose rows are not currently in the loaded catalog; a
  non-blank string renders immediately and suppresses the unknown-value badge
- `withLabel: boolean = false` and `withHint: boolean = false` (attributes `with-label` and
  `with-hint`) — SSR slot-presence hints
- `getTag: ((option: LyraOption, index: number) => unknown) | undefined` (attribute: false) —
  replaces a built-in multiple-selection tag with consumer Lit/DOM/text output; strings render as
  text, never as HTML
- `validators: LyraComboboxValidator[] = []` (attribute: false) — extra JavaScript validators run
  after the intrinsic `required` constraint, the same contract `lr-date-input` implements. Each
  entry may be a `(value, input) => void | boolean | string | ValidityStateFlags` function (`value`
  is the live `string | string[]`), an object with `validate(value, input)` returning that same
  vocabulary, or a Web Awesome-compatible object with `checkValidity(input)` returning
  `{ isValid, message, invalidKeys }`, where `invalidKeys` names `ValidityState` flags; that object
  may also expose `observedAttributes` and a string or callback `message`. Changing any listed host
  attribute revalidates automatically. `isValid: true` (or `true`/`undefined` from a function)
  passes; otherwise the listed flags are set (`customError` when the list maps to nothing) and the
  returned message wins over the validator-level fallback. A throwing validator fails closed with
  the localized generic message. `disabled` bars them exactly as it bars `required`
- `validationTarget: HTMLElement | undefined` — writable native-validity focus anchor. After the
  first render it defaults to the internal filter input; assign another element to override it, or
  assign `undefined` to restore that input. It is `undefined` before the input exists
- `autocomplete: string = 'off'`, `inputMode: string = ''` (attribute `inputmode`),
  `enterKeyHint: string = ''` (attribute `enterkeyhint`), `spellcheck: boolean = false`,
  `autocapitalize: string = ''`, and `autocorrect: boolean = true` (attribute values `on`/`off`) —
  native editing-assistance properties forwarded to the internal filter input. Removing a
  `spellcheck` attribute after an override restores this component's declared `false` default.
  The lowercase
  mapped IDLs `inputmode` and `enterkeyhint` delegate to the corresponding camel-case native
  properties
- `inputValue: string` — the live filter input text; programmatic writes are event-silent
- `minQueryLength: number = 0` (attribute `min-query-length`) — opt-in minimum Unicode code
  points in the trimmed query before suggestions can open or `source` can be called. The actual
  displayed and provider query is preserved verbatim; counting is not grapheme segmentation.
  Negative values clamp to zero, fractional values truncate, and non-finite values fall back to
  zero. Unset or zero preserves unrestricted opening and current source behavior.
- `maxOptionsVisible: number = 3` (attribute `max-options-visible` — caps how many selected **tags**
  show before collapsing to `+N`; nothing to do with the suggestion list, see the three-caps note
  below)
- `visibleOptions?: number` (attribute `visible-options`) — bounds the popup to about
  this many suggestion rows, leaving the rest reachable by scrolling. Purely presentational: every
  row is still rendered. Measured from where row N actually starts rather than computed from a
  token, because a row's height varies with `sub` lines, adornments and group labels; re-measured
  when async rows are revealed and when late rich `html` markup arrives. Unset imposes
  no bound of its own and the listbox keeps exactly its previous max-height behavior; zero,
  negative, and non-finite values normalize to unset rather than collapsing the popup

**The three caps, which are easy to confuse.** `visibleOptions` caps how many suggestion rows are
*visible* (presentation; the rest scroll). `maxRender` caps how many suggestion rows are *rendered
at all* (performance; the rest do not exist and are summarized by `option-overflow`).
`maxOptionsVisible` caps how many *selected tags* show in multi-select and never touches the
suggestion list.
- `emptyText?: string` (attribute `empty-text`) — omission displays localized `noMatches` (`"No
matches"` in the built-in English locale); any supplied string, including `''`, renders verbatim
- `loadingText?: string` (attribute `loading-text`) — shown while a `source` fetch is in flight,
  and in place of the raw value on the trigger/tag for a committed value the fetch has never yet
  resolved (see "Unknown committed values" below); omission displays localized `loading`
  (`"Loading…"` in English), while any supplied string, including `''`, renders verbatim
- `overflowText?: string` (attribute `overflow-text`) — shown when `maxRender` caps the rows;
  omission displays localized `comboboxOverflow` (`"+{n} more — refine your search"` in English).
  A supplied template wins verbatim over `.strings`, including when it equals that English
  template or is empty; `{n}` is still replaced with the locale-formatted hidden count
- `filter: OptionFilter | null = null` (attribute: false — `(option, query) => boolean`; default
  matches `label`/`searchText` case-insensitively; ignored while `source` is set or `server` is on)
- `lr-filter` (`detail: { query }`) reports filter text the user typed or cleared; the deprecated
  `detail.value` repeats `query`
- `source: ComboboxSource | null = null` (attribute: false — `(query: string, options: { signal:
AbortSignal; limit: number }) => Promise<readonly ComboboxSourceRow[] | { rows, total? }>`; when set, replaces the light-DOM `<lr-option>`
  list with an async lookup, debounced by `sourceDelay` ms after each keystroke and re-run on
  clear/pick. Forward `options.signal` to `fetch(url, { signal })` to cancel the request when a
  newer query supersedes it or the element disconnects. `loadingText` is shown while a call is in
  flight; a stale in-flight call that resolves after a newer one (or after disconnect) is dropped
  via a monotonic token. The exported type requires the `options` parameter; an existing
  one-parameter `(query) => …` function remains assignable under TypeScript's ordinary function
  parameter compatibility, but consumers that need cancellation should accept and forward
  `options.signal`; honor `options.limit` when practical and return `{ rows, total }` to report the
  provider-side match count. The component independently clone-normalizes the result, retains at
  most 2,000 rows/250,000 aggregate text units, skips malformed or hostile rows, and never trusts a
  provider to enforce the ceiling. A current rejection clears stale rows and renders a localized
  failed-source dialog with a retry control in place of the listbox; Tab from the input reaches the
  retry control without closing the popup, focus leaving the popup closes it (committing typed text
  under `commit="text"`), and a keyboard retry returns focus to the input. Replacement
  `source-error` content counts as part of the popup, also when a wrapper forwards it through a slot. That visible state is not a shadow live region. The same localized message is appended
  to `[data-lr-live-region="assertive"]` in the document for each fresh post-mount rejection,
  including an identical retry, while raw caught error text stays out of the UI.)
- `sourceDelay: number = 200` (attribute `source-delay` — debounce in ms between the last keystroke
  and the `source` call; `0` fires on every keystroke. Sanitized to a finite non-negative duration,
  falling back to `200` for a non-finite value). `filterDebounce` (attribute `filter-debounce`) is the
  same setting under its upstream name.
  Unset, it stays `200`, where Web Awesome's `filter-debounce` defaults to `250`; write
  `filter-debounce="250"` to match that timing.
- `staleResults: 'keep' | 'loading' = 'keep'` (attribute `stale-results`) — with `source` or
  `dataSource`, set `loading` to replace the previous query's suggestions with the localized
  loading row as soon as the query changes. The previous suggestions cannot be selected by
  click or keyboard while the new query is debouncing or in flight. Closing the listbox
  cancels the pending request in this mode. Queries below the configured minimum do not
  leave the loading row visible. The default `keep` retains previous suggestions during debounce.
- `dataSource: ((request: ComboboxRequest) => Promise<ComboboxOptions> | ComboboxOptions) | null = null`
  (attribute: false) — the single-argument provider shape: it receives `{ query, signal }` and returns
  option objects (`{ value, label, disabled? }` plus any `source` row field), option elements, a
  `{ rows, total }` envelope, or a string of option markup, directly or as a promise. Elements and
  markup contribute only their `value` attribute, label text and `disabled` state; markup is parsed
  into an inert document and never inserted, so nothing in it runs; only its top-level `<option>` or
  `*-option` elements become rows. Only the first 2,000 elements or markup options are read
  (the reported total still counts them all), and one element that throws drops only its own row.
  It drives the same pipeline as
  `source` (debounce, `lr-options-request`, cancellation, loading and failed states, row ceilings).
  An option object may carry `html` (rich row content, see `ComboboxSourceRow.html` below).
  Assigning either provider replaces the other, and `dataSource` reads `null` once `source` is
  assigned; `source` keeps its `(query, { signal, limit })` shape.
- `server: boolean = false` (attribute `server`, reflected) — server mode without a provider:
  client-side filtering is off (`filter` is ignored and every `<lr-option>` child shows), and each
  request is announced through `lr-options-request` instead. Typing requests after the
  `source-delay`/`filter-debounce` wait; opening the listbox and `reload()` request at once.
  Scheduling a request sets `loading`; the host replaces the `<lr-option>` children for
  `detail.query`, then sets `loading = false`, and drops an answer whose `detail.signal` has aborted.
  Closing the listbox cancels a waiting or running request and sets `loading = false`.
  Options already shown stay visible while `loading` is set, with the in-field `spinner`; the
  `loading` row appears only while no option is shown. A `source`/`dataSource` provider takes
  precedence over the flag.
- `currentOption: LyraOption | undefined` — the `<lr-option>` behind the keyboard-active
  row, or `undefined` while none is active, the listbox is closed, or the active row is an async or
  synthetic row with no option element. It clears as soon as that option stops being available. Assigning a shown, available option moves
  the highlight to it (selecting nothing, emitting nothing); any other value clears the highlight.
- `maxRender: number = 200` (attribute `max-render`) — ordinary suggestion-prefix size, retaining
  active and selected options within an absolute 1,000-row ceiling. The active option has priority;
  selections remain committed even when every selected row cannot mount. Zero omits the ordinary
  prefix while retaining active/selected rows; non-finite values use 200. Rows keep source order,
  and excess options are summarized by `overflowText`. See "Large option lists" below for sizing
  and the async `source` alternative
- `sourceTotal: number` (read-only) — provider-side total for the latest accepted response
- `sourceTruncated: boolean` (read-only) — whether the response reported or contained more rows
  than the bounded retained snapshot; the overflow row includes that hidden count
- `value: string | string[]` — a getter/setter: plain `string` in single mode, `string[]` in
  `multiple` mode. Assigning `undefined` or `null` clears the selection. In single mode, `''`
  selects an `<lr-option value="">` or a matching async row, including one supplied after the
  binding. Until there is a match, the placeholder is visible and a required field is missing
  its value. Nonempty unmatched strings still commit. See "Unknown committed values" below
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message
- `selectedRows` (read: `ComboboxSourceRow[]`; write: `readonly ComboboxSourceRow[]`) — structured
  rows for the current selection, including any opaque `data` payload supplied by an async source
  row or a light-DOM `<lr-option data>`, reached by reference and never deep-cloned.
  Reads return detached row snapshots. Writes select stable row values resolved against the
  current or deferred source, dropping duplicate and detached values without emitting selection
  events. A write still waiting for its rows is dropped by a later `value` write, a user commit or a
  form reset. Selected async rows remain available after the query changes or a later source result
  no longer contains them
- `selectionStart`, `selectionEnd`, and `selectionDirection` — selection getters/setters forwarded
  to the internal input

**Unknown committed values.** A committed value matching no current option/row (a stale value from
a removed option, or a programmatic assignment with a typo) still commits — the raw string stays
fully reachable through `value`, while `selectedRows` leaves it out — but renders a dashed/italic
`[part='unknown-value']` badge next to the closed single-select input, or on the relevant
`multiple`-mode tag, instead of an unexplained bare label, mirroring `<lr-model-select>`'s synthetic
"not in catalog" stale-value row — see `--lr-combobox-unknown-value-border-style`/`-color` below.
The badge is suppressed while an async `source` fetch has never yet resolved for this element —
from mount through the debounce delay and the in-flight call itself — and never shown for an
`allowCustomValue` commit, which is a sanctioned unmatched value, not a stale one. Over that same
unresolved window the raw value itself is also withheld: the trigger (and any `multiple`-mode tag
for the same value) shows the `loadingText` placeholder instead, so a value seeded before its async
catalogue has ever answered never flashes an unexplained, unbadged machine key. Once the fetch
settles — success or failure — the raw value returns, badged if it still matches nothing.

With local options and no loading state, before the browser first reads the option slot,
including during SSR, a committed value renders as its raw code without an unavailable badge,
synthetic unknown option or custom unknown label. Once the slot has been observed, even when
empty, ordinary matched/unmatched presentation applies.

**Minimum query length:** a positive `minQueryLength` applies to local suggestions and every
source/opening path, including focus, input, arrow keys, `show()`, direct `open`, public text edits,
refresh, clear/pick resets and reconnect. A rejected `show()` resolves immediately without
show/after-show events. Below the minimum the popup and its expanded/active-descendant ARIA state
stay closed. Typing a qualifying query follows the normal opening/debounce behavior.

When editing falls below the minimum, the popup closes without clearing the typed draft, moving
focus or changing the committed selection. This threshold-forced close is non-cancelable and
reports hide/after-hide only if the popup was already open; it emits no selection or clear events.
Ordinary explicit dismissal keeps its existing query-reset contract. Armed searches are canceled,
in-flight searches are aborted, and obsolete results/errors cannot restore suggestions. Already
known selected-row labels/data are retained. Raising the minimum reconciles the current query;
lowering it does not independently reopen or fetch before another normal query/open/refresh action.

A positive minimum also suppresses the closed selected-value `source('')` warmup: no short-query
metadata exception invokes the provider. A newly assigned async selection whose label has never
been resolved keeps the existing unresolved-selection presentation until a qualifying response can
resolve it. This does not change `selectedRows`' current/deferred resolution contract. Leave the
minimum at zero when empty-query label lookup or immediate catalog browsing is required.

**Methods:** `focus(options?)`, `blur()`, `select()`, `setSelectionRange()`, and `setRangeText()`
forward to the internal input. `setRangeText()` synchronizes the filter query and visible options.
`show(): Promise<void>` and `hide(): Promise<void>` settle after `lr-after-show` and
`lr-after-hide`, respectively. `reload(): void` is an alias of `refresh()`; in `server` mode both
announce a fresh `lr-options-request`. `refresh(): void` re-runs the current `source` query without changing
the source's identity, its debounce controller, or its delay. Reassigning `source` is a provider
change and clears the fetched rows and pending-selection cache; `refresh()` does not. It queues for
the next open while the listbox is closed, and is a no-op without a `source` or `server` mode. `resetValidity()`
clears consumer custom validity and restores the current intrinsic constraints. `getForm()` returns the owning form, including an external owner
selected by the `form` attribute.
`setCustomValidity(message)` carries a rejection no client-side constraint can express ("that option
is no longer available"): a non-empty message raises `customError`, becomes `validationMessage`, and
blocks submission; `''` clears it and restores the control's own computed validity, so a `required`
combobox with nothing chosen goes back to `valueMissing` rather than to valid. The message survives
every selection change and a `form.reset()` — like a native control, only another
`setCustomValidity('')` or `resetValidity()` clears it — and is used verbatim, never localized.

**8.0 migration:** the former camel-case string property `autoCorrect` is not retained as a public
alias. Set the boolean `autocorrect` IDL, or use `autocorrect="on"` / `autocorrect="off"` in markup.

`ComboboxSourceRow = { readonly value: string; readonly label: string; readonly sub?: string; readonly html?: string; readonly icon?: unknown; readonly start?: unknown;
readonly end?: unknown; readonly badge?: string |
number; readonly title?: string; accessibleLabel?: string; data?: unknown; dotColor?: string; group?: string; disabled?:
boolean }` — the row shape used by the async `source` path. `start` and `end` are
the async counterparts of `<lr-option>`'s `start`/`end` adornment slots and render as the
`option-start` / `option-end` parts, inert and aria-hidden exactly like `icon`. A string or number `start`/`end` truncates with an ellipsis when it outgrows the part; template content should render an element at its top level to do the same. `icon` renders as a decorative leading
visual whose rendered subtree stays visible but is inert and hidden from assistive technology;
put independent actions outside it. `badge` renders as trailing metadata, `accessibleLabel` can
provide richer spoken text than the visible label, `title` is the row's tooltip text (never part
of the accessible name), and `data` is retained without being rendered
for retrieval through `selectedRows`.
`dotColor` accepts a valid CSS `color`; invalid values, declaration-breaking input, and `url()`
render a transparent dot.
`html` is optional rich markup shown in place of the label text, as the `option-html`
part. It always passes through the optional `dompurify` peer (install it to use this field) and then a
passive-content pass: script, event handlers, `style`, `part`, network attributes (`src`, `href`, …),
iframes and media are removed, and links, buttons, form controls and custom elements are replaced by
their text. A result superseded by a newer query is never applied. The row's text `label` remains its
accessible name, filter text and committed text, and the rich content is `aria-hidden`; use
`accessibleLabel` for a fuller spoken name as usual. While the peer loads, every row shows its plain
label. If the peer is missing, unusable or throws, rows stay on their plain labels (raw markup is never
rendered), the listbox shows the localized `comboboxRichContentUnavailable` message as
`option-html-fallback` (plain text, not a live region), and the same message is announced once to
`[data-lr-live-region="polite"]`. Markup longer than 4,096 UTF-16 code units, or markup that sanitizes
to nothing, leaves the plain label. Style the content through `::part(option-html)` and inherited properties.
Because the markup renders inside the component's shadow root, `id`, `class`, `slot`, `name` and
id-reference attributes (`for`, `headers`, `aria-labelledby`, `aria-describedby`, `aria-controls`,
`aria-owns` and the like) are removed too, so row markup can never retarget the field's own
descriptions or match its shadow styles.
The light-DOM `<lr-option>` path normalizes its supported label/sub/dot/group/data fields to the
same internal row model — `<lr-option data>` is the light-DOM counterpart of an async row's own
`data` field, reached by reference through `selectedRows` exactly the same way.

ArrowDown/ArrowUp on a closed combobox opens it with the committed row (the first committed row in
`multiple`; with `commit="text"`, the row whose label equals the committed text) keyboard-active and
scrolled into view; opening by focus or typing leaves no row active, so Enter still submits the form.
Shift with ArrowDown/ArrowUp/Home/End is left to the filter input's text selection, and a
non-primary mouse button on the trigger neither opens the listbox nor cancels the press. Removing
the last tag returns focus to the input without opening a closed listbox. The active row is revealed by scrolling only the listbox, never the
page.

When a local option is removed or becomes disabled, or an async response shrinks, an existing
keyboard-active row clamps to the nearest enabled survivor. If every row is disabled or removed,
`aria-activedescendant` clears; an untouched list with no active row remains untouched.

**Events:** typing in the filter exposes the original bubbling/composed, non-cancelable `InputEvent`
as exactly one host `input` event (no `value` detail) and does not fire `change`. An actual user
selection mutation first proposes `lr-change-request` with `detail: { value; previousValue; data }`.
A listener can veto it with `preventDefault()` or assign the controlled value. An accepted
mutation — pointer or keyboard selection, multiple-value toggle, tag/Backspace removal, or
clear — emits one native `input` Event, then `lr-input`, one native `change` Event, then
`lr-change`. The native events have no detail. Both typed events carry
`detail: { value; previousValue; data: readonly unknown[] }` — `value` is the
new committed selection (a string in single mode, a `string[]` in `multiple` mode), `previousValue`
the selection before this change in the same shape; `data` is index-aligned with `value`: `data[i]`
describes `value[i]` — the opaque `data` payload of a light-DOM `<lr-option data>` or an async
source row's own `data`, reached by reference and never deep-cloned — or `undefined` in that
value's own slot when it currently matches no live row/option (see "Unknown committed values"
above; unlike `selectedRows`, which drops that entry instead). `lr-change` mirrors `<lr-checkbox>`'s namespaced alias; subscribe to it when you
want a `lr-`-prefixed event, or to the native-style `input`/`change` for parity with a native
control. Re-picking the current single value and programmatic/default/reset/restore writes are
silent (including on `lr-change`). The clear button emits one `lr-clear` after its
`input`/`lr-input`/`change`/`lr-change` sequence.
`lr-activate` (`detail: { value: string }`, bubbling/composed, non-cancelable) fires on **every**
activation of an available listbox row — a click, or Enter on the active row — whether or not the
selection actually moved. Its `value` is the activated option's own value, **always a single
string**, even in `multiple` mode, where the `input`/`lr-input`/`change`/`lr-change` sequence carries
the whole `string[]` instead. It reports that the user picked a row and gates nothing. Use it for the
single-select repeat pick that `change`/`lr-change` deliberately stay silent for — "re-run that
filter" is a real intent — which is otherwise unobservable, because the rows live in this shadow
root, so a retargeted `click` names no option and a keyboard commit produces no click at all. When
an activation _does_ move the selection, `input`/`lr-input`/`change`/`lr-change` are emitted first, so
either listener reads the settled selection. Not fired for typing, for a committed custom value matching no
row, for the clear button, or for a programmatic `value` assignment.
`lr-filter` (`detail: { query: string }`) reports the in-progress filter text on every user-driven
keystroke — the live as-you-typed search string, deliberately _not_ `value`, which is the committed
selection. It is the supported way to read that text; reaching into the shadow root for
`[part="combobox-input"]`'s value is not. Named `lr-filter` rather than `lr-input` precisely because
`lr-input` carries the committed value (as on `<lr-input>` and `<lr-select>`), and the two must not
share a name while carrying different strings. It fires for user edits only. Picking a row, `form.reset()`, dismissing
the listbox, and a programmatic `value` write blank the filter silently. `setRangeText()` silently
replaces the requested or selected native text range, synchronizes the resulting query and visible
options, and refreshes an async source when present; it preserves the committed selection.
Activating the clear button is a user edit: when a query existed it emits `lr-filter` with
`query: ''` before the clear transaction finishes.
`lr-show` and `lr-hide` report the start of listbox visibility transitions. `lr-show` is a
cancelable veto point; `lr-hide` is cancelable for ordinary connected dismissal, but closes after
disconnect or a positioning runtime failure are non-cancelable because they cannot honour a veto.
Vetoing an ordinary connected close
is atomic: the filter query, active option, async result rows, reflected `open` state, and overlay
ownership remain unchanged, so the host can defer dismissal without reconstructing the search.
A minimum-query-length forced close is also non-cancelable because an ineligible query cannot
keep suggestions open. `lr-after-show` and
`lr-after-hide` fire when the corresponding transition settles. `lr-create` carries
`detail: { inputValue }` and is also cancelable: preventing it suppresses the default append/select
action so the host can normalize and commit its own option.
The internal input's `focus` and `blur` are relayed exactly once from the host as owner-realm
native `FocusEvent`s. Both bubble, cross the shadow boundary, and preserve `relatedTarget`.
`lr-invalid` (no detail) is emitted once as a bubbling/composed, **cancelable** alias when native
validity fails — see [The validity alias is cancelable in 8.0.0](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-validity-alias-is-cancelable-in-800).
`lr-source-error` is non-cancelable, `detail: { error, query }` carrying the raw rejection from an
async `source` call plus the exact query string that call was made with (the rejected call's own
query, not necessarily the live `query`/`inputValue`, which may have moved on — or been cleared by
closing the listbox — by the time the rejection settles). The rendered copy stays localized and
never shows the raw error. A current request that rejects with `AbortError` (one this component did
not abort itself) is a failure like any other rejection; the previous query's results are not kept
as its answer.
Rejections from superseded or disconnected requests are ignored.
`lr-options-request` fires before each `source`/`dataSource` call and for each `server`-mode request (after the debounce, only while the call is still
current): `detail: { query, signal }`, where `signal` is the `AbortSignal` the source receives, aborted
when a newer request supersedes it, `source` is reassigned, or the control disconnects. It is bubbling,
composed and not cancelable. `lr-options-error` fires with `lr-source-error` for the same rejection with
`detail: { error, request: { query } }`; both events stay.
`lr-retry-request` is cancelable; the built-in failed-load action calls `refresh()`, and `preventDefault()`
leaves the failure on screen. While the failure state is the only popup content, the popup swaps
`role="listbox"` for `role="dialog"` (the input gains the matching `aria-haspopup="dialog"` and
drops `aria-activedescendant`, and the popup carries the localized failure heading as its accessible
name). `dialog` is one of the four popup roles WAI-ARIA lets a `role="combobox"` own, so the still
expanded `aria-controls` target keeps a valid owner while holding a retry `button` that is not a
legal listbox child. A successful retry restores `role="listbox"`.

For a search-and-jump command, set `clearOnSelect` (`clear-on-select`) on a single `lr-combobox`.
An accepted row pick closes the list and clears the query, selection and submitted
value. Read the pick from `lr-change.detail` even when the same row is used
repeatedly. With `commit="text"`, its value is the label. The subsequent
`lr-select` detail contains the original row's `value`, `row`, and `data`;
`lr-activate` follows. A canceled `lr-change-request` preserves the edit.
Multiple selection, typed custom values and programmatic writes retain their usual behavior.

**The clear button covers two axes, and announces only the one that moved.** A combobox owns both a
committed selection and an in-progress filter query, so the button renders whenever either has
something to clear, and one press clears both:

- Clearing a selection emits `input`, `lr-input`, `change`, `lr-change`, then `lr-clear` — and, if the
  query was also non-empty, `lr-filter` with an empty `query`.
- A **query-only** clear (nothing selected, just typed text) emits `lr-filter` with an empty
  `query` and deliberately **no** `change` and **no** `lr-clear`. There was no selection
  transition to report, so announcing one would be a lie. Don't listen for `lr-clear` to detect
  "the user emptied the field" — listen for `lr-filter` when you care about the query.
- The query half of the render gate is scoped to states where the query is actually _visible_: an
  open listbox in single-select, or any time in `multiple` mode. A closed single-select shows the
  selected label rather than the query, so a stale query alone never surfaces a button offering to
  clear text the user cannot see.

**Large option lists: sizing `maxRender`, and why the listbox is not windowed.** Every row that
survives the filter and fits under `maxRender` is a real DOM element — the listbox renders its rows
in full rather than recycling a small window of them across a scroll. That is a deliberate
accessibility constraint, not an omission: the filter input carries `aria-activedescendant`, which
is an **IDREF**, and an IDREF only resolves within its own tree scope. Moving the rows into the
library's windowing primitive (`<lr-virtual-list>`) would place them one shadow root deeper than the
input that has to point at them, where neither the attribute nor its `ariaActiveDescendantElement`
element-reflection replacement can reach — element reflection resolves same-root or upward only. So
`<lr-virtual-list>` stays `role="list"`/`role="listitem"` and is the right tool for feeds and
viewers, not for a listbox whose active row must stay addressable.

A remote `source` can search a backend containing millions of records without supplying that entire
collection to the component. Keep the search index on the host or server, return at most
`options.limit` candidate rows, and include `total` to disclose omitted matches. A discriminating
query can select an identity anywhere in the backend; selected labels and data survive later
result windows. This is bounded search, with no paging or cursor for traversing every match of a
broad query. Refine the query to reach the desired record, or use a paged or indexed data browser
when complete match traversal is required.

What that means in practice:

- **Up to a few hundred rows, raise `maxRender` and move on.** A few hundred flex rows is an
  unremarkable amount of DOM; a country, currency, or time-zone list (typically 200–450 entries)
  renders comfortably with `max-render` set to cover it. The cap exists to bound pathological
  cases, not to make lists of that size expensive.
- **Past roughly a thousand rows, reach for `source` instead of a larger cap.** An async source
  narrows the candidate set before it ever becomes DOM, which is a categorically better trade than
  rendering everything and asking the browser to lay it out. Pair it with `sourceDelay` to debounce.
- **Leave the overflow row doing its job.** When the cap does bite, the excess collapses into one
  `overflowText` row (default `"+{n} more — refine your search"`) rather than disappearing
  silently. Active and selected rows reserve space inside the absolute 1,000-row ceiling;
  oversized selections remain selected even when some selected rows cannot mount.
  Increasing `maxRender` can expose more rows only within the absolute 1,000-row ceiling;
  use filtering or `source` to narrow larger catalogs.

**Slots:** default (`<lr-option>` children), `label`, `hint`, `help-text`, `error` (overrides the `errorText`
attribute when provided), plus two adornment slots:

- `start` — content at the inline-start of the trigger row, before the selected-value tags and the
  filter input. It is decorative chrome, **not** an option: only `<lr-option>` elements in the
  default slot are ever collected into the option list.
- `end` — content after the filter input and the built-in clear action, and before the expand icon,
  so consumer content never sits outboard of the dropdown chevron.
- `clear-icon` and `expand-icon` replace the corresponding built-in glyphs.
- `source-error` — replaces the built-in failed-`source` state, retry control included. Deliberately
  named apart from the form-control `error` slot: they are different failures and a field has to be
  able to show both.
- `empty`, `no-results` and `loading` — replace the listbox status row shown while no option is
  available and nothing is typed, while the typed query matches nothing, and while options load.
  Each falls back to `empty-text`/`loading-text`, else the localized `noMatches`/`loading` copy.

**CSS parts:** `form-control`, `form-control-label`, `label`, `form-control-input`, `combobox`,
`start` and `end` (the two
adornment-slot wrappers, each `hidden` while nothing is slotted into it), `tags`, `tag`,
`tag-overflow` (the "+N" indicator, carried alongside `tag` past `max-options-visible`,
mirroring `lr-select`'s identical two-part overflow chip), `tag-label`, `tag__content`,
`tag__remove-button`, `tag__remove-button__base`, `tag__remove-button__button` (an alias on the
same remove button), `combobox-input`,
`clear-button`, `unknown-value` (the dashed/italic badge shown next to the closed single-select
input, or on a `multiple`-mode tag, when the committed value matches no current option/row),
`expand-icon`, `listbox` (the scrolling popup; it honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks, each
defaulting to `auto`),
`group-label` (the heading of an option group — rows sharing a `group` — named as on `lr-select` and
`lr-emoji-picker` so one rule styles every grouped list; it labels the `role="group"` wrapper here),
`option`,
`option-dot` (the leading status dot, when a row's `dotColor` is set), `option-icon` (the inert,
aria-hidden decorative leading visual for an async row), `option-start` and `option-end` (the inert,
aria-hidden adornments cloned from the source option's `start`/`prefix` and `end`/`suffix` slots, or
from an async row's `start`/`end`), `option-label`, `option-sub` (a row's
secondary line, when `sub` is set), `option-badge` (an async row's trailing metadata),
`option-overflow` (the "+N more" indicator from `maxRender`),
`option-html` (the sanitized rich content of an async row carrying `html`, hidden from assistive
technology), `option-html-fallback` (the localized note shown when the `dompurify` peer is unavailable),
`source-error-row` (the listbox row holding the failed-`source` state), `source-error` (the shared
failed-load state itself, with `source-error-base`, `source-error-icon`, `source-error-heading`,
`source-error-description` and `source-error-actions` forwarded from the composed `<lr-empty>`),
`retry-button`, `status` (the listbox status row, which also carries `empty`, `no-results` or
`loading`), `empty`, `no-results`, `loading`, `spinner` (the decorative in-field spinner shown while
options load and the listbox is not showing its loading row), `error`, `hint`

**Custom states** add `:state(loading)` (`loading` is set or a `source`/`dataSource` request is in
flight) and `:state(showing-loading-row)` (the open listbox shows its loading row, so the in-field
spinner is hidden) to `blank`, `disabled` and the shared validity states.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

The `help-text` attribute, `helpText` property and `help-text` slot supply supporting text.
The hint container also exposes the `form-control-help-text` part.
`selectionStart` and `selectionEnd` return `null` before the input renders; `selectionDirection`
returns `undefined` until then.

A pristine combobox follows its `defaultValue` property or `default-value` attribute. Form reset restores
that default after a user or programmatic edit. Assign an array for multiple selections.

`lr-change-request` carries the proposed `value`, the `previousValue`, and the aligned row `data`.
Calling `preventDefault()` or assigning `value` during the request suppresses the built-in selection change.

**TypeScript:** `LyraCombobox<Multiple extends boolean = boolean>` — `value`/`defaultValue` and the
`lr-input`/`lr-change` event detail `value` and `previousValue` narrow to `string` when
`Multiple` is `false` and `string[]` (`readonly string[]` in a detail) when `true`. Types only; the
runtime and the mirrored surface are unchanged, and an untyped `<lr-combobox>` keeps
`string | string[]`. The exported `LyraComboboxChangeEvent`/`LyraComboboxInputEvent` aliases type
`lr-change` and the native `input` listener respectively; the latter is an `Event` without detail.
`lr-input` shares `lr-change`'s detail.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described in [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-combobox-trigger-padding`,
`--lr-combobox-trigger-min-height`, `--lr-combobox-font-size`, `--lr-combobox-tag-padding`,
`--lr-combobox-tag-font-size`, `--tag-max-size` (default `var(--lr-size-12rem)`), `--show-duration`,
`--hide-duration`, and `--lr-combobox-expand-size` (the decorative icon box; each
standard size supplies an aligned default), plus shared tokens. `--lr-combobox-gap` (default
`--lr-space-xs`, the gap inside `[part='combobox']`) and `--lr-combobox-radius` (default
`var(--lr-form-control-radius)`, its corner radius) are both retunable without a `::part(combobox)`
rule. The gap does not vary by `size`; the radius follows the shared form-control radius, which the
`2xs`/`xs` tiers tighten — the same `--lr-button-gap`/`-radius` pattern.
`--lr-combobox-tag-bg` (default `var(--lr-color-brand-quiet)`), `--lr-combobox-tag-color` (default
`var(--lr-color-text)`) and `--lr-combobox-tag-radius` (default `var(--lr-radius)`) retint a
selected tag's background, text color and corner radius without a `::part(tag)` rule; `-tag-bg` is
scoped independently of `--lr-combobox-option-active-bg`/`-option-badge-bg` below, which already
scope the same shared `--lr-color-brand-quiet` token for their own purposes.

The trigger row's own surface became public in 16.0.0, having been a private pair until then:
`--lr-combobox-fill` (default `var(--lr-color-surface)`) and `--lr-combobox-border-color` (default
`var(--lr-color-border)`). The `filled`/`filled-outlined` treatments default the fill to
`var(--lr-color-surface-raised)` and `filled` defaults the border to `transparent`; a value set
here wins over every treatment. `--lr-combobox-open-border-color` (default
`var(--lr-color-brand)`) recolors the row's edge while it holds focus. Read the name as the state the listbox opens in rather than as a synonym for `open`:
it is bound to `:focus-within`, so it also paints on a focused row whose listbox is closed — after
an Escape dismissal, say. It is named for symmetry with `lr-select`'s
`--lr-select-open-border-color`, which really is gated on `open`. `--lr-combobox-color`
(default `inherit`) recolors the trigger's own text the same way; `appearance="accent"` defaults it
instead to `var(--lr-color-on-brand)`, keeping placeholder, adornments and tag text readable on the
loud brand fill.

The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow`
while this control is focused — one name for every field-shaped control in the library, so a
halo is configured once instead of per component. It is additive: the focus outline and
border cue are the accessibility answer to focus and are never replaced by it.

The popup shares `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` across `lr-select`,
`lr-combobox` and `lr-model-select`. Unset, option spacing follows the component's usual size tier.

`--lr-combobox-option-active-bg` (default `var(--lr-color-brand-quiet)`) recolors the background of
a hovered or keyboard-active `[part='option']` row — the same per-component indirection
`lr-select`'s identical `--lr-select-option-active-bg` uses, so a consumer can retheme just this
row state without hijacking the shared `--lr-color-brand-quiet` token library-wide.

The currently-**selected** row (`[part='option'][aria-selected='true']`) has its own matching set:
`--lr-combobox-option-selected-bg` (default `transparent`), `--lr-combobox-option-selected-border-color`
and `--lr-combobox-option-selected-color` (both default `var(--lr-color-brand)`), and
`--lr-combobox-option-selected-font-weight` (default `var(--lr-font-weight-semibold)`) — the same
four-token indirection `lr-select`/`lr-model-select` already provide for their own selected row.
Like the active-bg knob these are inline `var()` fallbacks, not declared on `:host`, so a consumer
can retheme the selected row without hijacking `--lr-color-brand` library-wide.

The listbox popup itself is a floating surface and paints from the **shared overlay-surface family**,
not from the page surface every card and input reads: `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default `var(--lr-color-border)`),
`--lr-overlay-radius` (default `var(--lr-radius-container)`) and `--lr-overlay-shadow-anchored` (default
`var(--lr-shadow-m)`). None is declared on `:host`, so one declaration on `:root` — or on any
ancestor, to scope it — retints this popup together with every other floating surface, and none of
it touches the trigger row the popup drops from. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this popup belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-combobox-unknown-value-border-style` (default `dashed`) and
`--lr-combobox-unknown-value-border-color` (default `var(--lr-color-border)`) retheme the border of the tag or
option that carries the `[part='unknown-value']` badge.
`--lr-combobox-option-badge-bg` (default `var(--lr-color-brand-quiet)`) retints the
`[part='option-badge']` trailing metadata badge on an async row, and the "not in catalog" badge
`with-unknown-option` renders on the synthetic unmatched-value listbox row — the same
per-component indirection `lr-select`'s `--lr-select-option-badge-bg` uses.

`--lr-combobox-trigger-height` pins an **exact** input-container height (both floors and caps it),
for pixel-matching an `<lr-input>` or `<lr-select>` in the same toolbar row. It is **undeclared by
default**, leaving `--lr-combobox-trigger-min-height` as a floor only and the row free to grow —
see "exact-height hatches" under `lr-input` for why `auto` is not a way to opt back out. Intended
for a single-row combobox: in `multiple` mode, a tag row long enough to wrap overflows the pinned
box visibly (nothing is clipped or made unreachable), so leave it unset there.

More themeable custom properties: `--lr-form-control-label-line-height` (default `inherit`): Line
height of the field label.

**CSS custom states:** `blank`, `disabled`, `loading`, `showing-loading-row`, `required`,
`optional`, `valid`, `invalid`, `user-valid`, and `user-invalid`.

**Optional peer deps:** `dompurify` — sanitizes async-row `html` before it renders; without it the
row shows its plain `label`.

### `lr-option`

**Properties:**

- `value: string = ''`
- `disabled: boolean = false`
- `defaultSelected: boolean = false` (attribute `selected`; property writes do not reflect) — the
  declarative and `form.reset()` default. Changing it after mount updates the parent's reset
  baseline without overwriting a dirty live selection
- `selected: boolean = false` (property only) — live selectedness. The parent combobox/select
  updates it as the current value changes; those live writes never rewrite the `selected`
  attribute or `defaultSelected`. Consumer writes update the option immediately and reconcile
  parent selection/form state once in the next microtask, without parent input/change events.
  Writing `selected = true` after changing a selected option's value replaces that occurrence's
  submitted value in place, including when another option shares its old value
- `title: string = ''` — tooltip text forwarded to the row the owning `lr-select`/`lr-combobox` renders
  for this option and to its multiple-mode tag; never part of the accessible name; omitted when empty
- `group: string = ''` (attribute `group`, not reflected) — the group heading this option belongs
  under. The owning `lr-select`/`lr-combobox` renders a `group-label` heading row, wrapped with the
  following rows in a `role="group"` it labels, whenever an option's `group` differs from the
  previous option's. Consecutive options sharing a value form one group (keep each group's options
  adjacent; a repeated value later in the list starts a second group). Empty means no heading:

  ```html
  <lr-select label="Model">
    <lr-option group="Hosted" value="large">Large</lr-option>
    <lr-option group="Hosted" value="small">Small</lr-option>
    <lr-option group="Local" value="local">On device</lr-option>
  </lr-select>
  ```
- `searchText: string = ''` (attribute `search-text` — extra text the filter matches beyond the
  visible label). Removing the `value`, `title`, `group`, `search-text`, `sub` or `dot-color`
  attribute restores `''`
- `sub: string = ''` (optional secondary line rendered under the label, e.g. a status/date summary)
- `dotColor: string = ''` (attribute `dot-color` — optional CSS color for a small leading status
  dot; invalid values, declaration-breaking input, and `url()` render the dot transparently)
- `data?: unknown` (attribute: false) — opaque application payload, e.g. the backend record this
  option represents. Never read or rendered by this component; retained by reference, never
  deep-cloned, through the owning `lr-combobox`'s `selectedRows` and the owning `lr-select`'s
  `selectedData`, and in both controls' `lr-input`/`lr-change` event details.
  Assigning it notifies the owning picker with `lr-option-change`, like `sub`/`dotColor`/`group`
- `label: string` — settable WA-compatible plain-text label. A non-empty property/attribute wins;
  otherwise it resolves to `defaultLabel`. Property writes stay property-only (no reflection)
- `defaultLabel: string` (read-only) — normalized accessibility-visible text generated from the
  flattened default slot. Hidden subtrees are excluded, visible nested `aria-label` values replace
  their descendants, and `start`/`end`/`prefix`/`suffix` adornments are excluded. Direct and
  forwarding-slot mutations update the value and notify the owning picker

**Method:** `getTextLabel(): string` returns `defaultLabel`, preserving Shoelace's content-derived
plain-text contract even when a separate WA `label` override is present.

**Events:** `lr-option-change` — bubbles when the option's label or selectable data changes so
its parent `lr-combobox` or `lr-select` can refresh its normalized option rows. It is a private
child-to-parent refresh signal, not a picker event: the owning `lr-combobox`/`lr-select` consumes
it and stops it, so it never reaches a listener on the picker host (whose own contract is
`lr-change`/`lr-input`/`change`/`input`). Listen on the `<lr-option>` itself to observe it.

**Slots:** default (visible label), `start`/`end` (WA adornments), and `prefix`/`suffix` (Shoelace
aliases). `start` and `prefix` project into one leading wrapper; `end` and `suffix` project into one
trailing wrapper.

**CSS parts:** `base`, `checked-icon`, `label`, `start`/`prefix` (same node), and `end`/`suffix`
(same node). **CSS custom property:** `--current-text-color` (default `var(--lr-color-text)`) colors
the keyboard-current row. **CSS custom states:** `current` (the host is the roving-focus target),
`selected`, `disabled`, and `hover` (pointer presence, including drag sessions).

Own-anatomy state hooks are `--lr-option-hover-bg`, `--lr-option-active-bg`,
`--lr-option-current-bg`, `--lr-option-current-color`, `--lr-option-selected-font-weight`, and
`--lr-option-checked-icon-color`. Their defaults preserve brand-quiet hover/current paint, the
shared active mix, semibold selected text, and the brand checkmark. The current-color hook falls
back through upstream `--current-text-color`, so existing themes keep working.

The stock `lr-combobox` and `lr-select` intentionally treat each option as light-DOM data and
render normalized rows in their own shadow roots. Style those rows through the parent's `option`,
`option-label`, and related parts; the parts above style an option's own anatomy when it is rendered
by a custom owner.

```html
<lr-combobox id="cb" label="Country" placeholder="Search…" with-clear>
  <lr-option value="fr">France</lr-option>
  <lr-option value="de" search-text="deutschland">Germany</lr-option>
</lr-combobox>
<script type="module">
  document
    .getElementById("cb")
    .addEventListener("change", (e) => console.log(e.target.value));
</script>
```

```html
<!-- Async data source instead of light-DOM <lr-option> children: -->
<lr-combobox id="cb2" label="Fruit (async)" with-clear></lr-combobox>
<script type="module">
  document.getElementById("cb2").source = async (query) => {
    const rows = await fetchFruit(query); // your own lookup
    return rows.map((r) => ({
      value: r.id,
      label: r.name,
      icon: renderFruitIcon(r), // decorative; hidden from assistive technology
      badge: r.category,
      accessibleLabel: `${r.name}, ${r.category}`,
      data: r, // retained in cb2.selectedRows after selection
    }));
  };
</script>
```

Multi-select submits as **repeated `FormData` entries** (not a joined string) —
`new FormData(form).getAll(name)` behaves like a native multi-value control. An unnamed multi-select
(`multiple` with no `name`) contributes nothing to the form at all, matching a nameless native
`<select multiple>`, rather than falling back to a shared literal key that could collide with
another unnamed combobox in the same form.
Session-history/autofill state is stored as a name-independent JSON string array. A valid string
array restores the selection (single mode keeps its first entry); malformed or wrong-shape state
restores an empty selection. Restored state wins even when it arrives before the first option
collection, while `form.reset()` still returns to the declarative selected default. Restoration is
synchronous and fires no `input`/`change`/`lr-change` event.

**Known gotchas:**

- `with-clear` and `clearable` are equivalent and both are supported indefinitely; prefer
  `with-clear` in new code. `lr-input` and `lr-select` accept both spellings too.
- a host-level `aria-label` attribute on `<lr-combobox>` now takes priority over `label`/
  `placeholder`/`"Combobox"` when resolving the accessible name on `[part="combobox-input"]`. Matches the same fallback on `<lr-select>`.
- `aria-required` reflects `required` immediately. Visible authored error content sets
  `aria-invalid="true"` immediately. Native constraint failures appear after interaction. Moving focus outside the combobox trigger (Tab away) closes an open listbox,
  the same as a native `<select>`'s popup. Moving from the input to its clear button retains the
  filter until the button activates; clearing returns focus to the input without changing whether
  the listbox is open.
- `dotColor`/`sub`/`group` are read from light-DOM `<lr-option>` children as before, but are also
  first-class fields on `ComboboxSourceRow` for the async `source` path — an async lookup can drive
  the same grouped/dot/sub-text rendering a static option list can.
- `icon`, `badge`, and `accessibleLabel` are async-source row features rather than `<lr-option>`
  properties. Icons are decorative (`aria-hidden`); use `accessibleLabel` when the visible
  label/sub/badge combination needs a fuller spoken name. `data`, by contrast, is a first-class
  `<lr-option>` property too (the light-DOM counterpart of the async row's own `data`): it is
  deliberately opaque, never rendered, and reachable through the read-only `selectedRows` getter
  (combobox), the read-only `selectedData` getter (select), and both controls' `lr-input`/
  `lr-change` event details.
- Full ARIA 1.2 combobox pattern (`role=combobox`, roving `aria-activedescendant`, real DOM focus
  kept on the input) is implemented correctly.
  `<lr-option value="b" selected>` sets that option's `defaultSelected`, seeds the live selection,
  and supplies the `form.reset()` baseline, mirroring native `<select><option selected>`. A
  later-slotted option or post-mount `defaultSelected` change updates that baseline and updates the
  live selection only while it is pristine. A user pick or direct `option.selected` write makes the
  live selection dirty and never rewrites the declarative `selected` attribute/reset default.
- The floating listbox participates in Lyra's shared nonmodal overlay stack. Its computed
  `--lr-overlay-stack-index`, Escape owner, outside-pointer dismissal, and focus handoff follow the
  newest open Lyra overlay. Opening it above a color picker (or vice versa) therefore closes only
  the visual top layer per Escape/pointer action rather than both popups.

**Additional API surface:**

- `part="tag-label"` — The selected-tag label. Kept on one line and truncated with an ellipsis at `--tag-max-size` (default `var(--lr-size-12rem)`, the same as `lr-select`), rather than wrapped.

---

<a id="popup-select-keyboard"></a>

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

`--lr-form-control-transition` (default `none`) is the shared opt-in `transition` for the field's border and halo; see the shared form-control tokens.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
