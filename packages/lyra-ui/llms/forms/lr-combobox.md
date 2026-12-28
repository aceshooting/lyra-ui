<a id="popup-selection-keyboard"></a>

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
