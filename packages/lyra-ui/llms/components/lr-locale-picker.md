<!-- GENERATED from llms/forms/lr-locale-picker.md -->

# `lr-locale-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-locale-picker.js';` (stable alias, registers tag)
- **Class** `LyraLocalePicker`, unregistered from `@aceshooting/lyra-ui/components/forms/locale-picker/locale-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `6.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 48 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `trigger`: `--lr-locale-picker-trigger-shadow`; `trigger-flag`: `--lr-locale-picker-trigger-flag-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-locale-picker`

The locale search field uses native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

`--lr-locale-picker-trigger-radius` rounds the trigger only; unset it follows `--lr-locale-picker-radius`, which keeps rounding the listbox and options.

`--lr-locale-picker-listbox-min-inline-size` (default `var(--lr-size-12rem)`) is the options
popover's minimum inline size, still capped by the viewport, the space beside the trigger and the
popover's `28rem` maximum. Additional chrome custom properties: `--lr-locale-picker-color`,
`--lr-locale-picker-font-family`, `--lr-locale-picker-shadow`, `--lr-locale-picker-trigger-shadow`
(default `none`), `--lr-locale-picker-trigger-flag-size` (default `inherit`),
`--lr-locale-picker-listbox-bg`, `--lr-locale-picker-listbox-border-color`, and
`--lr-locale-picker-listbox-padding`.

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A closed-list locale switcher over the library's own locale registry. First-party invention (no
Web Awesome equivalent). With `locales` unset (the default), the offered rows are exactly
`getRegisteredLyraLocales()` — every locale with strings registered via `registerLyraLocale()`,
plus `en` — kept live via `subscribeLyraLocaleRegistry()`. Built directly on `lr-select`'s
trigger-button/`aria-activedescendant` listbox technique, not composed from it. Opening makes the
committed locale the active row and scrolls it into view (nothing is active while no locale is
committed); the active row is revealed by scrolling only the listbox, below the sticky search field.
Optional `searchable` adds a text filter; free text never becomes a locale selection.

Host `aria-describedby` references resolve onto the role=combobox trigger before its local error and
hint guidance. The relationship tracks missing IDs, target replacement, removal/reinsertion,
reconnect, and document adoption. Removing `label`, `hint`, or `error-text` omits that content;
the property then reads `''`, and later supplied text renders normally.

Public `--lr-locale-picker-*` theme inputs stay undeclared on the host, so an ancestor theme
wrapper can override size-tier fallbacks; a value set directly on the element still wins.
The listbox retains its 12rem baseline minimum when space permits, but caps that minimum by its
existing viewport limit so enlarged text cannot force the menu beyond the viewport. Long option
labels keep their full accessible text while the visible label truncates within the bounded menu.

**Properties:**

- `locales?: LyraLocaleCatalog` (attribute: false) — `LyraLocaleCatalog = readonly string[] |
readonly LyraLocaleEntry[]`, `LyraLocaleEntry { tag: string; label?: string; country?: string }`.
  `undefined` (the default) auto-discovers the registry; every supplied array (either form),
  including an authoritative `[]`, overrides it entirely — a curated subset, custom order,
  custom labels, or a locale offered before its strings are registered. An entry's `label` overrides
  the derived `languageNativeName(tag)` endonym only when it is non-blank; an explicitly blank (or
  whitespace-only) `label` is treated the same as an omitted one and still falls back to
  `languageNativeName(tag)`. The pinned endonym table is read by own key only, so a tag such as
  `constructor` or `__proto__` falls back to the tag itself. Derived endonyms resolve lazily: a closed picker resolves only the
  locale its trigger shows (nothing when that row has a non-blank `label`), and the other rows
  resolve when the listbox opens, or when closed typeahead or the search filter needs them, then
  stay cached until `locales` or the registry changes. Supplying `{ tag, label }` rows therefore
  keeps `Intl.DisplayNames` out of the closed first render entirely. Names never reorder rows; the
  catalog order is the displayed order. Explicit catalogs are
  capped at the first 512 source entries, cloned and frozen at assignment; mutate a new array/entry
  and reassign it to update the list. The localized `limit` part reports omitted input through
  `localePickerInputLimit`. Closed listboxes contain no option rows after their exit transition;
  the trigger still resolves the selected label. `country` (ISO 3166-1 alpha-2 or alpha-3) overrides a row's derived flag — e.g.
  showing Lebanon's flag for an `'ar'` row instead of the library's default Saudi Arabia mapping;
  only available on the `{tag,label,country}` object form, not the bare `string[]` form. Replacing
  the catalog while the listbox is open keeps keyboard navigation valid: an active row beyond the
  new end is rehomed to the last remaining row. Arrow/Home/End/typeahead changes scroll the active
  owned option into nearest view after render; replacement and disconnect cancel stale scrolls.
- `searchable: boolean = false` (reflected) — add a search field inside the open menu. Substring matching
  ignores case and accents across language tags, native names, English names, localized names and
  caller labels; for example, `german` finds Deutsch even in a French interface, where `allemand`
  also matches. Filtering emits no selection events and does not invoke a
  locale loader. A printable key on the closed trigger opens the menu with that character as the
  filter and its first match active, so Enter commits it; if a listener vetoes that `lr-show`, the
  typed filter is discarded. Arrow keys and Enter select an offered match; ordinary text editing and IME
  composition remain native. Escape clears any nonempty filter first, including whitespace, while
  keeping the menu open and preserving focus. Escape with an empty filter closes and restores
  trigger focus. Composing Escape leaves the filter and menu unchanged. Empty results show
  localized guidance. Closing, disabling, resetting,
  reconnecting or turning search off clears unfinished filtering. The default keeps the existing
  compact list without an input.
- `autocomplete: string = 'off'`, `inputMode: string = ''` (attribute `inputmode`),
  `enterKeyHint: string = ''` (attribute `enterkeyhint`), `spellcheck: boolean = false`,
  `autocapitalize: string = ''`, `autocorrect: boolean = true` — native guidance for the filter. The
  filter carries no `autocorrect` hint until one is set, and writes also take the
  `'off'`/`'false'` strings.
  The readonly `input: HTMLInputElement | null` exposes it in searchable mode. After directly
  editing `input.value`, dispatch a native `input` event to update the matches.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open listbox in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the top layer once it settles closed. Unset, promotion happens only
  when a trapping ancestor forces it.
- `withoutFlags: boolean = false` (attribute `without-flags`) — omits each row's leading
  `<lr-flag language={tag} fidelity="compact">` (or `<lr-flag country={country} fidelity="compact">`
  when the entry sets `country`) and the trigger flag entirely (not just visually).
- `triggerDisplay: LyraLocaleTriggerDisplay = 'flag-label'` (attribute `trigger-display`) —
  `'flag' | 'label' | 'flag-label'`. The default keeps the flag, label and chevron. `label`
  omits only the trigger flag; the menu keeps its flags and endonyms. `flag` centers the flag in
  a square and hides the visible label and chevron. The `trigger-label` remains available to
  assistive technology and describes the trigger's current language; its accessible name still
  follows `label`/the host `aria-label`. The square uses the shared/scoped trigger height with a
  24px floor; when there is no flag to show, the label shows in its place. `withoutFlags` retains visible text in every mode. Selection, keyboard navigation,
  form values and the uncommitted effective-locale preview keep their usual behavior.
- `optionDisplay: LyraLocaleOptionDisplay = 'label-tag'` (attribute `option-display`) —
  `'label' | 'label-tag'`. The default renders each option row as the locale's label above its raw
  BCP-47 tag. `'label'` renders the label alone and **omits the `option-tag` element from the DOM**
  rather than hiding it with CSS — a visually hidden tag would still join the row's accessible name
  and would still be matched by `::part(option-tag)`, so under `'label'` that part matches nothing
  at all. The trigger, the row flags, `withoutFlags`, selection, keyboard navigation and form values
  are identical in both modes; only the option rows change.
- `value: string = ''` — the **committed** selection (form value, drives `lr-change`). While `''`
  and untouched, the trigger _displays_ `effectiveLocale` as a preview label, but
  `checkValidity()`/`required` are governed by the real `value`, which stays `''` until a real
  commit — mirrors a native `<select>` showing its first option's text without that being a
  committed selection.
- `defaultValue: string = ''` (attribute `value`, reflected) — the current reset default. Live
  `value` writes are non-reflecting and dirty; later default/attribute changes cannot overwrite
  them until `form.reset()` restores the current default.
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message.
- `required: boolean = false`, `disabled: boolean = false`, `name: string = ''` — standard
  form-associated properties. Clearing `name` removes the attribute. `checkValidity()` and
  `reportValidity()` recompute validity first; `reportValidity()` counts as interaction only while
  the picker is not barred (own `disabled` or a disabled ancestor fieldset).
- `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute `error-text`) —
  same opt-in form-control chrome as `lr-select` (props + matching named slots + parts); unset
  renders none of it.
- `open: boolean = false` (reflected).
- `size: LyraSize = 'm'` (reflected) — the same full scale as `lr-select`, accepting
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`.
- `appearance: LyraAppearance = 'outlined'` (reflected once set; the default stays absent from
  markup) — the shared fill vocabulary. Unset, the trigger keeps its bordered surface.
  `'plain'` drops the fill and edge and paints rest, hover, press and the keyboard focus ring
  exactly like a plain `lr-icon-button`, reading the same `--lr-icon-button-bg`,
  `--lr-icon-button-hover-bg` and `--lr-icon-button-active-bg` theme inputs, so a flag-only trigger
  shares one resting look with neighbouring icon launchers. `'filled'`/`'filled-outlined'` use the
  raised surface and `'accent'` the brand fill with on-brand text, as on `lr-select`. The
  `--lr-locale-picker-trigger-fill`, `-border-color`, `-hover-bg` and `-hover-border-color` hooks
  still win in every appearance; the open border and disabled treatment are unchanged.

  ```html
  <lr-locale-picker appearance="plain" trigger-display="flag" aria-label="Language"></lr-locale-picker>
  ```

**Lazy catalogs:** `localeLoader?: LyraLocaleLoader` is an optional, property-only callback. When
unset, selection commits synchronously without loading a catalog. Set it to `loadLyraLocale` from
`@aceshooting/lyra-ui/locale-loader.js` to import the selected built-in catalog before committing.
The loader accepts exact shipped canonical tags (equivalent casing/underscores normalize), shares
concurrent requests, and clears its promise cache after rejection. `en` needs no import; an unshipped
regional tag rejects instead of claiming a translation. Importing the helper does not load a catalog
or select the page locale. Supply an explicit `locales` list to offer catalogs before registration.

```js
import { loadLyraLocale } from "@aceshooting/lyra-ui/locale-loader.js";
import "@aceshooting/lyra-ui/components/lr-locale-picker.js";
const picker = document.querySelector("lr-locale-picker");
picker.locales = ["en", "fr", "de"];
picker.localeLoader = loadLyraLocale;
```

The unset callback preserves synchronous selection. A vetoed request never invokes the loader.
While loading, the previous value stays committed and the trigger exposes `aria-busy`; a visible
localized status and light-DOM announcement explain progress. Failure retains the value, emits
`lr-load-error` with `detail: { value, error }` (the failed locale and the rejection reason), and offers
Retry through a fresh callback invocation. Browsers may cache failed native module fetches, so
Retry does not guarantee another network request. Retain the current locale and failure guidance;
if a native import remains failed after connectivity returns, offer a user-initiated page reload
after preserving unsaved work, or use an application-owned recoverable `localeLoader` transport.
The picker never reloads automatically. An open listbox places above or below the full control and its
failure guidance, including when `top-layer` is enabled, so it cannot cover Retry. Dismissing and
reopening the listbox retains the failure guidance and the reachable retry action.
New selection, host value/catalog/loader writes, reset, disablement,
disconnect or adoption cancel ownership of an old completion. Dynamic imports themselves may still
finish and register messages. No raw loader error is shown. Style the status with `load-status` and
the retry button with `load-retry`.

**Popup lifecycle:** `lr-show` and `lr-hide` announce an ordinary change to `open` before
rendering and are cancelable; preventing one retains the previous popup state. `lr-after-show`
follows successful placement and the opening transition; `lr-after-hide` follows closing and
removal from layout. All four carry `null` detail and bubble across shadow roots. Initial markup
emits no lifecycle events. Rapid reversals suppress obsolete after-events. Disabling or removing
an open picker forces its close: `lr-hide` is then non-cancelable. Removal cancels pending
after-events and emits no detached `lr-after-hide`; reconnection starts closed.
These notifications report popup visibility independently of locale value changes.

**Events:** popup visibility emits `lr-show`, `lr-after-show`, `lr-hide` and `lr-after-hide`
as described above. `lr-change-request` is cancelable and carries `{ value, previousValue, direction }`
before the selected value, popup, or global locale changes. Prevent it to keep all three unchanged;
a synchronous host value assignment also takes precedence. On acceptance, the component sets
`value`, closes the popup, applies `setLyraLocale(value)`, then emits non-cancelable native `input`,
`lr-input`, native `change` and `lr-change` (the prefixed pair carries the captured values and the
direction resolved after any catalog load). Preventing the notifications has no effect. Picking the
locale that is already committed and already the page locale only closes the popup: no request,
event or `setLyraLocale()` call. `focus`/`blur` relay once from the
trigger as native `FocusEvent`s preserving `relatedTarget`. `lr-invalid` is the single
bubbling/composed, cancelable alias of a failed native validity check. `lr-load-error`
(`{ value, error }`) reports a `localeLoader` rejection for a picked locale; the previous value
stays committed and a retry control is shown.

`direction` (`'ltr' | 'rtl'`, typed as `LyraLocaleDirection`) is the picked locale's writing
direction, resolved through `getLyraLocaleDirection(value)` — a catalog's declared
`registerLyraLocale(tag, strings, { dir })` first, then `Intl.Locale`'s text-info surface where the
engine has it, then `'ltr'`. It is present on both `lr-change-request` and `lr-change`, and it is carried
precisely so applying the direction is a one-liner instead of an application-maintained table of RTL
tags:

```js
picker.addEventListener("lr-change", (e) => {
  document.documentElement.lang = e.detail.value;
  document.documentElement.dir = e.detail.direction;
});
```

The component still never writes `lang`/`dir` itself — a picker does not own the page — but it no
longer leaves the host to work the direction out. `getLyraLocaleDirection()` is exported from
`@aceshooting/lyra-ui/localization.js` for the same lookup outside an event handler (a persisted
choice applied on boot).

**Methods:** `focus(options?)`, `blur()`, and `click()` — `focus()` and `click()` forward to the
internal trigger button and synchronously no-op under direct or fieldset disablement, and `blur()`
blurs whichever internal control holds focus (trigger, search input or Retry). `setCustomValidity(message)` sets or clears
a consumer-supplied error ("that locale is not enabled for your account"): a non-empty message
raises `customError` and blocks submission, `''` restores the picker's own computed validity so a
required picker with nothing committed goes back to `valueMissing`. It survives every
`value`/`required` change and a form reset. `resetValidity()` clears the custom error and
recomputes intrinsic constraints. `getForm()` returns the browser-resolved owning form.

The open list is a nonmodal overlay: only its topmost owner handles Escape and outside pointer
dismissal; Escape clears an unfinished search first, then closes and restores the trigger, while
Tab keeps ordinary document navigation. Disconnect or
cross-document adoption closes it. A required, uncommitted value recomputes its intrinsic localized
message when `.strings` or the effective locale changes; an author custom-validity message retains
priority until cleared.

Failed positioning closes the list with a non-cancelable `lr-hide` notification, then
`lr-after-hide` once it leaves layout. This includes replacement positioning after the list has
opened. A fresh opening retries positioning; an obsolete failure preserves newer geometry.
Ordinary connected closes remain cancelable.

**Slots:** `label`, `hint`, `error`.

**CSS parts:** `limit` (input-loss notice), `form-control`, `form-control-label`, `trigger`,
`trigger-flag` (the trigger's leading `<lr-flag>` for the current value, present only while
`withoutFlags` is off and `triggerDisplay` is not `label`), `trigger-label` (the current language,
visually hidden in flag-only mode), `listbox`, `option`, `option-flag` (present only while `withoutFlags` is off),
`option-label`, `option-tag` (the row's secondary line — the raw BCP-47 tag; rendered only while
`optionDisplay` is `label-tag`, and absent from the DOM entirely under `optionDisplay="label"`),
`expand-icon`,
`hint`, `error`, `load-status` (the optional localized loading or failure message), and
`load-retry` (the retry button shown after a locale load fails), `search-input` (the opt-in
filter) and `empty` (the no-match message). Search uses the localized `localePickerSearchLabel`
and `localePickerEmpty` string keys.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker),
not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. The part is hidden unless there is label text, so an
unlabelled picker paints no stray glyph.

**Themeable custom properties:** `--lr-locale-picker-trigger-padding`,
`--lr-locale-picker-trigger-min-height`, `--lr-locale-picker-trigger-height` (unset by default, a
floor-only escape hatch — set a length to both floor and cap the trigger),
`--lr-locale-picker-font-size`, `--lr-locale-picker-expand-size` (all scaled by `size`), and
`--lr-locale-picker-trigger-hover-bg`, `--lr-locale-picker-open-border-color`,
`--lr-locale-picker-option-active-bg`, `--lr-locale-picker-option-selected-border-color`,
`--lr-locale-picker-option-selected-color`, and
`--lr-locale-picker-option-selected-font-weight`. The state hooks fall back to the previous brand,
quiet-brand, and semibold semantic tokens.

The listbox is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`), none of
them declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints
this listbox together with every other floating surface. `--lr-overlay-radius` reaches the listbox
only as the middle arm of this component's own `--lr-locale-picker-radius`, which still wins when
set: a component-scoped override outranks the shared family, never the other way round.
The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this listbox belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` — the listbox reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when it is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on
`<lr-locale-picker>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset locale picker beneath it.

More themeable custom properties: `--lr-form-control-label-line-height` (default `inherit`): Line
height of the field label.

**Optional peer deps:** none directly. Without a registered flag resolver (the optional
`@aceshooting/lyra-flags` package) the rows and the trigger show their names alone, without error text
or a gap, and `lr-flag` logs one warning in development builds. When only some flags are missing, their
rows keep an empty box so that the names stay in line.

A compact header can set `trigger-display="flag"` and
`--lr-locale-picker-trigger-height: 2.25rem` for a 36px square at the usual 16px root size.
Import `@aceshooting/lyra-ui/components/media/flag/flag-peer.js` to register the optional flag
resolver. Menu labels stay visible; a per-entry `country` override also reaches the compact trigger.

Option rows keep at least `--lr-size-3rem` (normally `3rem`, or 48px at a 16px root size),
including `option-display="label"`, compact density, and a small flag trigger. Block padding is
`--lr-space-s`; long native labels wrap and rows grow with the text. Larger medium/current control
height tokens and the optional tag line can also grow rows beyond that floor. The listbox keeps
its scrolling height limit; `size` controls the trigger rather than shrinking language choices.

```html
<lr-locale-picker label="Language"></lr-locale-picker>
<script type="module">
  import { registerLyraLocale } from "@aceshooting/lyra-ui/localization.js";
  registerLyraLocale("fr", { close: "Fermer" });
  document
    .querySelector("lr-locale-picker")
    .addEventListener("lr-change", (e) => console.log(e.detail.value));
</script>
```

**Known gotchas:**

- selecting a row applies `setLyraLocale()` itself unless the listener calls
  `event.preventDefault()` on `lr-change-request` — it does not touch
  `document.documentElement.lang`/`dir`. Applying those is still the host's job, but the direction
  is no longer the host's to _derive_: read `event.detail.direction` (or call
  `getLyraLocaleDirection(tag)`), rather than keeping a hand-maintained list of RTL tags.
- search filters the offered catalog only; it never creates a locale from free text. Enable
  `searchable` for long language lists.
- arrow-key navigation is vertical-only (Home/End/ArrowUp/ArrowDown); there is no
  ArrowLeft/ArrowRight remap under RTL, since there is no horizontal axis to remap.

**Applying a successfully loaded locale to the document.** Use the `localeLoader` example above
for catalog loading, failure and retry. The successful `lr-change` notification can synchronize
the document's language and direction after the picker commits:

```js
picker.addEventListener("lr-change", (event) => {
  document.documentElement.lang = event.detail.value;
  document.documentElement.dir = event.detail.direction;
});
```

Application-authored catalogs can supply their own `localeLoader` callback. It should resolve
only once it has registered the requested messages; it must not change the active locale itself.

**Additional API surface:**

- `--lr-locale-picker-gap` — Trigger and option child gap. Default: `var(--lr-space-xs)`.
- `--lr-locale-picker-radius` — Trigger/listbox/option corner radius. Default: `var(--lr-form-control-radius)`.
- `--lr-locale-picker-trigger-hover-bg` — Trigger hover background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-locale-picker-open-border-color` — Open trigger border color. Default: `var(--lr-color-brand)`.
- `--lr-locale-picker-trigger-fill` — Resting trigger background. Default: `var(--lr-color-surface)`.
- `--lr-locale-picker-trigger-border-color` — Resting trigger border color. Default:
  `var(--lr-color-border)`.
- `--lr-locale-picker-trigger-hover-border-color` — Trigger border color under the pointer. Default:
  the resting `--lr-locale-picker-trigger-border-color`, so an unset hook leaves the hovered border
  exactly where it has always been.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  trigger is focused or open. Default: `none`. Additive — the focus outline and the open border are
  never replaced by it.
- `--lr-locale-picker-option-selected-border-color` — Selected option border. Default: `var(--lr-color-brand)`.
- `--lr-locale-picker-option-selected-color` — Selected option text. Default: `var(--lr-color-brand)`.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
