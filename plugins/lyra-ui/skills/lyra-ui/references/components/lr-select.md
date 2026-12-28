<!-- GENERATED from llms/forms/lr-select.md -->

# `lr-select`

- **Import** `import '@aceshooting/lyra-ui/components/lr-select.js';` (stable alias, registers tag)
- **Class** `LyraSelect`, unregistered from `@aceshooting/lyra-ui/components/forms/select/select.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 36 parts, 64 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`; `listbox`: `--lr-theme-scrollbar-color`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-width`; `option-badge`: `--lr-select-option-badge-bg`; `tag`: `--lr-select-unknown-value-border-style`; `tag__remove-button`: `--lr-select-tag-remove-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-select`

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes). An unsupported `label-display` or `label-placement` value, and a removed attribute, resolve to `'visible'` and `'top'`; likewise `size` resolves to `m`.

Floating form-control panels follow the [shared surface treatment](../shared/styles-and-tokens.md).
Editing fields and inline color editors retain opaque interiors.

A plain closed-list dropdown — a direct `<lr-*>` counterpart to `<wa-select>`/`<wa-option>`.
**Form-associated**, with shared internals and validation plumbing. Like `lr-combobox`, it retains
its own single/multiple value, reset, and option synchronization. The trigger is a `<button>`, not a text
input: click/Enter/Space/ArrowDown opens it, and there's no typing-to-filter. Options are
`<lr-option value>` children — the same element `<lr-combobox>` uses — reconciled the same way
combobox does. The popup reuses `internal/positioner.ts` for placement and participates in Lyra's
shared nonmodal overlay stack. The trigger has an `aria-activedescendant` attribute only while
an option is active. Type-ahead accepts unaccented input for accented option labels. A single key
cycles from just after the current option; further keys typed within the buffer window narrow the
prefix starting at the current match, so typing "ba" keeps "Banana" ahead of "Bandana". Keys are
ignored while an ancestor `<fieldset disabled>` already disables the control, and option
availability (`disabled`, `hidden`, `inert`, `aria-disabled`, `aria-hidden`) is read live on every
key press.
Session-history/autofill restoration assigns the stored string through the same synchronous
value/form/validity path as a programmatic value write and does not emit `input`, `change`, or
`lr-change`.

**Selecting options in browser tests.** The light-DOM `<lr-option>` children supply option data;
the clickable rows are rendered inside `<lr-select>`'s shadow-root listbox as
`[part="option"][role="option"]`, each with a `data-value` matching its represented value. Rows
mount when the listbox opens and are removed after it closes, so a settled closed select has none.
Opening makes the committed
option (the first committed one in `multiple`) the active row and scrolls it into view; with
nothing committed no row is active until an arrow key.
Click the trigger to open the listbox, then target a rendered row. For example, in Playwright:

```ts
const select = page.locator('lr-select[name="country"]');
await select.getByRole('combobox').click();
await select.getByRole('option', { name: 'France' }).click();
// When the label is localized or otherwise variable, target its value instead:
await select.getByRole('combobox').click();
await select.locator('[part="option"][data-value="fr"]').click();
```

For an in-page component test with a `LyraSelect` element, the public
`@aceshooting/lyra-ui/testing` `chooseOption(selectElement, 'fr')` driver opens the listbox,
clicks its first rendered row with that value, and awaits the component update. It also works in
DOM test environments without Playwright; see [interaction drivers](../shared/testing-and-utilities.md#driving-a-components-real-activation-path-interaction-drivers).

Playwright's locators enter the open shadow root. A light-DOM `lr-option[value="fr"]` has no
clickable box in this picker. If multiple options share a value, `data-value` matches every
occurrence; narrow by accessible name or assert their order before choosing an occurrence.

Mounted `option.selected` assignments update the option immediately, including deselection and
equal-value writes. The owning select reconciles its value and form submission once in the next
microtask; await one microtask before reading settled parent state. Duplicate-valued options retain
their individual occurrence identities. These writes emit no user input/change event. Assign the
parent value array for a bulk replacement.

Host `aria-describedby` resolves external guidance onto the trigger before internal value, error,
and hint guidance. References track missing targets, replacement, removal/reinsertion, reconnect,
and adoption. Removing `label`, `hint`, `help-text`, or `error-text` omits the content; the
property then reads `''`.

There is no typing-to-filter and no `filter`/`source`/`empty-text` surface — reach for
`<lr-combobox>` whenever those apply. The popup has a bounded `max-render` surface. Other closed-list features include
`multiple`, `max-options-visible`, `with-clear`, `getTag`, `placement`, `appearance`, and `pill`.

The trigger and its overlaid multi-select tag row accept constrained allocation. Long selected
labels ellipsize; long built-in tags wrap and cap their labels, so single and multiple selections
stay inside exact-320px LTR and RTL containers alongside start/end adornments. In `multiple` mode
the tag row is inset past the measured `start`/`end` adornments, so chips never paint over them,
and the `end` adornment stays at the inline end beside the expand icon.

**Multi-select (`multiple`, default `false`).** Setting it re-shapes `value` from a
`string` into a `string[]` and renders one chip per selection. The `[part="tags"]` row is a sibling
overlaid on the real trigger, so every built-in tag remove button is valid independently-focusable
interactive content rather than a button nested inside another button. Picking a selected row,
Backspace/Delete on the focused trigger, and the `with-clear` action remain equivalent removal
paths. Selection identity is the option occurrence, not just its string: two same-valued rows may
both remain selected, render their own labels, submit duplicate entries, and be removed separately.
The trigger retains one genuinely visually-hidden current-value node containing **every**
selected label, even past `max-options-visible`; painted built-in chip labels and the overflow chip
are hidden from the accessibility tree so that value is announced once rather than truncated or
duplicated. Turning `multiple` back off collapses
the selection to its first entry, so the single-mode string and the submitted entry can never
disagree with what the trigger shows.

A `multiple` select submits **one form entry per selected value** under its `name`, so
`new FormData(form).getAll(name)` behaves like a native multi-value control rather than returning a
joined string. An unnamed multi-select contributes nothing to the form at all, matching a nameless
native `<select multiple>`. Session-history/autofill state is a JSON string array in `multiple` mode
and the plain submitted string in single mode; malformed state restores an empty selection. The
listbox renders `aria-multiselectable` in **both** states (`"true"` and `"false"`), never omitting it.

**Breaking in 8.0.0:** `value` is now typed `string | string[]` even in single mode. A TypeScript
consumer that read it as a plain string needs a narrowing step —
`const v = el.value; const single = typeof v === 'string' ? v : (v[0] ?? '');`

**Single-option auto-commit.** Opt-in via `autoCommitSingleOption` (default `false` — a select always
renders the normal combobox/listbox/chevron trigger unless enabled).
When exactly one option is available, the trigger commits it directly on click, Enter, Space,
ArrowDown or ArrowUp. Disabled, hidden, inert and `aria-disabled="true"` options are excluded, and
only authored options count: a `with-unknown-option` row or a `max-render` cap never changes it.
The trigger renders as a plain `role="button"` with no
chevron/`aria-haspopup`/`aria-expanded`/`aria-controls`/`aria-activedescendant` rather than a
combobox with a permanently inert popup state — opening a one-row list to pick the only available
choice is pure friction with no real decision behind it. It never changes `value`/validity defaults
on its own: an unselected single-option select stays unselected (and a `required` one stays invalid)
exactly like the multi-option case, until the trigger is actually activated.
In this button mode, a required field is described with the localized `fieldRequired` message;
the normal combobox trigger continues to expose `aria-required`.

**Properties:**

- `placeholder: string = ''` — text shown on the trigger while nothing is selected, and the
  trigger's accessible name when neither a host `aria-label` nor a `label` supplies one. One
  exception to "an empty selection always shows this": while `loading` is `true` the trigger shows
  the localized `loading` text instead — see `loading` below. The accessible name is unaffected
  either way
- `disabled: boolean = false` (reflected)
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `name: string = ''`
- `label: string = ''`
- `hint: string = ''`
- `errorText: string = ''` (attribute `error-text` — static error copy shown below the hint;
  overridden by slotted `error` content when provided)
- `open: boolean = false` (reflected). Direct or fieldset-cascaded disablement synchronously forces
  it closed; every later property or attribute attempt to open remains normalized to `false` until
  the control is enabled again
- `size: LyraSize = 'm'` (reflected — the shared control ladder, same scale as
  `lr-input`/`lr-combobox`/`lr-button`, for compact toolbar placements that don't fit the default
  trigger height. Both spellings of every tier are accepted: `2xs`/`xs`/`s`/`m`/`l`/`xl` and
  `small`/`medium`/`large`). Popup option rows, including options with a `group` heading,
  also follow the select's size. The medium tier keeps its original row geometry. Other tiers
  respect the library's minimum touch target on coarse pointers. The select owns the rendered rows, so style them
  through `lr-select::part(option)`. Individual `lr-option` elements have no size override.
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the library's shared field-surface vocabulary. `outlined` (the default) is a
  bordered surface; `filled` swaps the border for a raised fill; `filled-outlined` keeps both;
  `plain` drops both; `accent` paints the loud brand fill with on-brand text (the placeholder,
  expand icon, adornments, chips, chip remove buttons, the `with-clear` button and the "not in
  catalog" badge all ride that on-brand color rather than the quiet-text tokens). Every value keeps
  the same box, border width and radius, and each restates its own `:hover` feedback. Under
  `forced-colors: active` the transparent-edged treatments (`filled`, `accent`, `plain`) draw a
  `ButtonText` edge, and chips and option badges draw a `CanvasText` edge, since forced colors erase
  the fills that otherwise outline them. An unsupported value, and a removed attribute, resolve to
  `outlined`. `lr-input` and `lr-textarea` use the same mapped `outlined` default.
- `pill: boolean = false` (reflected) — fully-rounded trigger corners. It changes the private
  radius default to `--lr-radius-pill`, so an inherited or direct `--lr-select-radius` remains
  authoritative
- `placement: Placement = 'bottom'` (reflected) — preferred listbox placement, from the
  Floating UI vocabulary (`'top'`, `'bottom-end'`, …). `flip`/`shift` may still move the popup to
  keep it in view, and the `left`/`right` component is swapped under RTL. Assignment while open
  refreshes positioning in place without closing, firing lifecycle events, or changing stack order.
  An unsupported value, and a removed attribute, resolve to `'bottom'`
- `hoist: boolean = false` (reflected) — switches Floating UI from its mapped absolute strategy to
  fixed positioning, escaping clipping containers. It also switches live while open; an effective
  direction change refreshes logical left/right placement by the same path
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open listbox in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the top layer once it settles closed. Unset, promotion happens only
  when a trapping ancestor forces it.
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) —
  see `<lr-popover>` (`llms/components/lr-popover.md`). `hoist: boolean = false` is its retained
  exact alias; writing either spelling updates the other. This property always reports the
  instance's own authored value (or the mirrored `absolute` default); when neither spelling is
  authored, the listbox is actually placed with the cascading `--lr-positioning-strategy` custom
  property honored ahead of that default — see the listbox's own **Themeable custom properties**
  below
- `sync?: PlaceSync` (reflected) — copies the trigger's width, height, or both onto the listbox,
  spelled and typed the same as on `lr-popup`/`lr-popover`/`lr-dropdown`/`lr-combobox`
  (`'width' | 'height' | 'both'`). Unset (the default), the listbox sizes to its own content,
  clamped between `--lr-size-12rem` and `min(--lr-popover-viewport-clamp, --lr-size-28rem)`.
  `sync="width"` drops that content-based clamp so a full-width trigger with
  short option labels gets a listbox that aligns to its own edges instead of floating narrower in
  the middle. A synced listbox is capped on `--lr-positioner-available-inline-size` **alone** — the
  space the positioner actually measured beside the trigger, which still keeps an over-wide trigger
  from pushing it off-screen; `--lr-popover-viewport-clamp` does **not** apply to a synced listbox,
  and still does with `sync` unset. Assignment while open repositions in place without closing;
  unsetting it releases the inline width the positioner wrote. An unsupported value, and a removed
  attribute, leave it unset (`undefined`)
- `withUnknownOption: boolean = false` (attribute `with-unknown-option`, reflected) — appends every
  committed value that no `<lr-option>` claims to the end of the listbox as a synthetic, badged,
  keyboard-reachable, re-selectable row. Off by default.
- `getUnknownLabel?: (value: string) => string` (attribute: false) — renders the label for a
  committed value that matches no option, everywhere it appears (trigger, `multiple` tag, synthetic
  row). `getTag` cannot serve this case: it is handed a matched option and there is none. A blank
  return falls back to the raw value, as does a non-string return, a hook that throws, or a
  non-function assignment. Not consulted while `loading` suppresses that same value — see below
- `loading: boolean = false` (reflected) — whether a committed value's real label may still be
  pending because its `<lr-option>` catalog hasn't arrived yet (e.g. an async fetch still in
  flight). While `true`, a committed value that currently matches no option renders the localized
  `loading` placeholder in the trigger label or the relevant `multiple` tag instead of the raw
  value, with no `notInCatalog`/`[part='unknown-value']` badge and no synthetic
  `withUnknownOption` listbox row — "not yet resolved" is a different state from "known to be
  missing". It covers an **empty** selection too: with nothing selected — a create form whose
  catalogue is still being fetched, or an edit form whose saved selection is legitimately empty —
  the trigger renders that same localized text in place of `placeholder`, from the same `loading`
  message key, so both halves of a pending state read the same words and one
  `registerLyraLocale()` translation reaches both. Nothing to re-localize in the consuming app.
  With `loading` false an empty selection renders `placeholder`. The trigger's
  accessible name never changes for this: a host `aria-label` wins, then `label`, then
  `placeholder`, then the localized `select` fallback. A value already matching a live option is
  unaffected. Never mutates `value`/`selectedOptions` itself, and does not itself disable the
  trigger — pair it with `disabled` when the control should also be non-interactive while pending
- `filled: boolean = false` (reflected) — Shoelace alias for the filled trigger treatment
- `autofocus: boolean = false` / `title: string = ''` — forwarded to the internal trigger
- `multiple: boolean = false` (reflected) — several options selectable at once; see "Multi-select"
  above. Flipping it re-shapes `value` and the submitted form entry, so it is normally set once
  declaratively
- `maxOptionsVisible: number = 3` (attribute `max-options-visible`) — how many chips render in
  `multiple` mode before the rest collapse behind a localized "+N" chip. `0` removes the cap
  entirely. Sanitized to a finite, non-negative integer: a fractional value truncates, a negative
  one clamps to `0` (i.e. uncapped), and a non-finite one falls back to `3`
- `maxRender: number = 200` (attribute `max-render`) — ordinary popup prefix size, retaining
  selected and active options within an absolute 1,000-row ceiling. The active option has priority;
  oversized selections remain committed even when every selected row cannot mount. Zero omits
  the ordinary prefix while retaining selected/active rows; non-finite values use 200. Rows keep
  source order. `option-overflow` reports omitted rows, which cannot be reached by scrolling;
  set `virtualize` to scroll through catalogs larger than 1,000 rows, or use a filterable combobox
  or async source for larger searchable catalogs
- `virtualize: boolean = false` (reflected) — opt-in virtualized option rendering for large
  catalogs (including beyond 1,000 rows): exposes the full logical catalog while mounting only the
  visible scroll window plus overscan, preserving keyboard navigation, type-ahead, and
  `aria-setsize`/`aria-posinset`
- `withClear: boolean = false` (attribute `with-clear`, reflected) — renders a clear button while
  anything is selected (and nothing at all while the selection is empty). It sits in the trigger's
  inline-end band as a **sibling** of the trigger rather than a child of it — same nesting reason as
  the chips — so pressing it clears the selection without opening the listbox. When keyboard
  activation removes the focused clear button, focus returns to the trigger unless a listener
  moved it elsewhere.
- `clearable: boolean = false` — Shoelace's spelling of `withClear`, kept in sync without
  reflecting a second attribute; either one renders the same button. Present so a mechanical
  `sl-select` → `lr-select` rename keeps the clear control
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for `hint`; `hint` wins if both
  are present. `withLabel`/`withHint` (`with-label`/`with-hint`) are SSR slot-presence hints
- `getTag?: LyraSelectTagRenderer` (attribute: false) — `(option: LyraOption, index: number) =>
unknown`, exported under that name from the component's own module, renders one
  selected option's chip in `multiple` mode. Whatever it returns replaces the whole built-in
  `[part="tag"]` element, so re-declare `part="tag"` on your own root node to keep the default
  styling hooks. A returned **string renders as text, never as markup** (it lands in an ordinary
  Lit child position). A custom tag replaces the built-in remove control too, so it owns any custom
  removal affordance. Overflow past `max-options-visible` still collapses into the built-in "+N" chip.
  `index` is the chip's position in `value`. A renderer that throws, or a non-function assignment,
  falls back to the built-in chip for that option
- `autoCommitSingleOption: boolean = false` (attribute `auto-commit-single-option`) — opts in to the
  single-option auto-commit behavior described above
- `value: string | string[]` — a getter/setter: a plain `string` in single mode (empty when nothing
  is selected), a `string[]` in `multiple` mode
- `defaultValue: string | string[]` (attribute `default-value` accepts the single string form) —
  reset selection; changing it updates the live value only while the control is pristine. Assigning
  `undefined`/`null` to either clears the selection; every string, including `''`, is a candidate
  value resolved against the current `<lr-option>`s instead — an `<lr-option value="">` is a
  legitimate row and round-trips like any other value. A value matching no current option still
  commits — see "Unknown committed values" below. While no `<lr-option value="">` exists, a
  committed `''` means "nothing" and stays out of everything public: `value`, `selectedData`, the
  joined label, the chips (and which chip a remove button removes), Backspace/Delete, the
  `lr-change-request`/`lr-change` details, `with-clear`, and the entry kept when `multiple` turns
  off
- `selectedOptions: LyraOption[]` — a writable, fresh snapshot of the live selected occurrences.
  A committed value that matches no option has no entry here; read it from `value`.
  Assigning live child options commits their exact occurrences through the same event-silent path
  as `value`; foreign/detached options are ignored, and single mode keeps only the first. Mutating
  an array returned by the getter never mutates the control
- `selectedData: readonly unknown[]` (read-only) — the opaque `data` payload of each committed
  value, index-aligned with `value`: `selectedData[i]` describes `value[i]` (or `value` itself in
  single mode), and stays that value's own slot — `undefined`, never shifted or dropped — when
  that value currently matches no live option (see "Unknown committed values" below). Always one
  entry for each committed value, in both single and `multiple` mode. Reached by reference,
  never deep-cloned
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message

**Unknown committed values.** A committed value matching no current `<lr-option>` (a stale value
from a removed option, or a programmatic assignment with a typo) still commits — the raw string
stays fully reachable through `value` — but renders a dashed/italic
`[part='unknown-value']` badge next to the trigger label, or on the relevant `multiple`-mode tag,
instead of an unexplained bare label, mirroring `<lr-model-select>`'s synthetic "not in catalog"
stale-value row — see `--lr-select-unknown-value-border-style`/`-color` below. Set `loading` while
that same value's own `<lr-option>` catalog simply hasn't arrived yet (unlike `<lr-combobox>`,
`<lr-select>` has no async `source` of its own, so this is consumer-driven rather than automatic):
a still-unmatched value then renders the localized `loading` placeholder instead of the raw value,
with no `unknown-value` badge and no synthetic `withUnknownOption` row, since it is not yet known
to be missing. Once the matching option mounts, the real label renders on the next render with no
`value`/`selectedOptions` re-assignment needed, whether or not `loading` is also flipped back to
`false`. The same flag covers the other half of that state: with **nothing** selected the trigger
renders the same localized `loading` text in place of `placeholder`, so a consumer never has to
hand-write a conditional placeholder bound to the same flag and re-localize, in its own catalogue,
the string this control already owns.

When not loading, before the browser first reads the option slot, including during SSR, a committed
value renders as its raw code without an unavailable badge, synthetic unknown option, or custom unknown label.
After hydration observes the slot, real option labels and genuine unmatched-value feedback resolve
normally; an observed empty slot is an empty catalog. Server rendering does not inspect browser
slot assignments or provide an interactive popup without JavaScript.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal trigger button.
`show()` and `hide()` return `Promise<void>` and resolve after `lr-after-show`/`lr-after-hide` once
the matching transition settles. `getForm()` returns the browser-resolved form owner, including an
external owner selected by `form`.
`setCustomValidity(message)` carries a rejection no client-side constraint can express ("that option
is no longer available"): a non-empty message raises `customError`, becomes `validationMessage`, and
blocks submission; `''` clears it and restores the control's own computed validity, so a `required`
select with nothing chosen goes back to `valueMissing` rather than to valid. The message survives
every selection change and a `form.reset()` — like a native control, only another
`setCustomValidity('')` or `resetValidity()` clears it — and is used verbatim, never localized.
`resetValidity()` changes only that consumer error layer: it restores the current intrinsic
required/selection validity without changing the selection/default or clearing prior interaction
state.

**Selection veto:** `lr-change-request` is a bubbling, composed, cancelable event before a user
selection change. Its `{ value, previousValue, data }` describes the complete proposed selection,
with frozen arrays and opaque `data` identities preserved. Call `preventDefault()` to retain the
current selection, form value, validity, and popup state. Canceled requests produce no `input`,
`lr-input`, `change`, `lr-change`, `lr-activate`, or `lr-clear` notification. The same request covers
pointer and keyboard picks, closed-list type-ahead, single-option activation, chip removal, and
clear. A listener's synchronous `value`, `selectedOptions`, or option `selected` write supersedes
the proposal, including a same-value write; nested selection gestures during dispatch are ignored.
Removing or disabling the proposed option also prevents its commit. Programmatic writes,
reset/restoration, and a single-select re-pick of the current occurrence emit no request.

**Events:** each real selection change emits, in order, a native `InputEvent` named `input`,
`lr-input`, a native `Event` named `change`, then `lr-change`. The native events carry no detail;
read `event.target.value`. `lr-change-request` is the cancelable precommit proposal described
under Selection veto above; it precedes this sequence and suppresses it when canceled. Both
prefixed aliases carry `detail: { value: string | string[]; previousValue: string | string[]; data: readonly unknown[] }` — `value`
is the new committed selection, a string in single mode and a `string[]` in `multiple` mode,
`previousValue` the selection before this change in the same shape; `data`
is index-aligned with `value` exactly like `selectedData` above (the same reference, `undefined`
for a value matching no live option), reached by reference and never deep-cloned. The complete sequence is silent for a
programmatic `value` write, `form.reset()`, or session-state restoration. Plus
`lr-clear` (no detail; emitted by the `with-clear` button _after_ its
`input`/`lr-input`/`change`/`lr-change` run, and never when there was nothing to clear, so it never
announces a no-op),
`lr-show`, `lr-hide`, and bubbling, composed `focus`/`blur` events re-dispatched from the internal
trigger. `lr-show` is cancelable; `lr-hide` is cancelable while connected and
non-cancelable only for the disconnect-driven close, where a veto cannot be honoured. A direct or
fieldset-cascaded disablement is a policy closure rather than a user-requested transition: it
synchronously closes without the vetoable `lr-hide` or settled `lr-after-hide` lifecycle, and a
listener cannot hold a disabled popup open.
`lr-after-show` and `lr-after-hide` fire after the corresponding listbox transition has settled; an
interrupted transition drops its stale after-event.
`lr-invalid` (no detail, cancelable) fires when a validity check finds the control invalid.
`lr-activate` (`detail: { value: string }`, bubbling, composed, non-cancelable) fires on **every accepted**
activation of an available listbox row — a click, or Enter/Space on the active row — whether or not
the selection actually moved. Its `value` is the activated option's own value, **always a single
string**, even in `multiple` mode, where `lr-input`/`lr-change` carry the whole `string[]` instead.
It reports that the user picked a row and gates nothing. Use it for the single-select repeat pick
that `change`/`lr-change` deliberately stay silent for (matching a native `<select>`) — "re-run that
filter" is a real intent — which is otherwise unobservable, because the rows live in this shadow
root, so a retargeted `click` names no option and a keyboard commit produces no click at all. When
an activation _does_ move the selection, `input`/`lr-input`/`change`/`lr-change` are emitted first,
so either listener reads the settled selection. It is not fired by a programmatic `value`
assignment, nor by the `with-clear` button.

**Slots:** default (`<lr-option>` children), `label`, `hint`, `help-text` (alias), `error` (overrides
the `errorText` attribute when provided), `start`/`prefix` (aliases before the selected-value label),
`end`/`suffix` (aliases after the label), plus `clear-icon` and `expand-icon`. Because the adornments
live inside the native trigger `<button>`, both wrappers are unconditionally inert,
`aria-hidden="true"`, and non-hit-testable. The names remain mirrored for decorative glyphs and
text, but links, buttons, inputs, and other supplied controls cannot become nested interaction or
accessibility stops.

In populated multiple mode, the trigger's `aria-describedby` first references the complete
visually-hidden selected-value node. When hint/error content is present it then references stable
shadow-local IDs for both messages (error before hint), so the current value and visible supporting
text are part of the focused control's accessible description.

**CSS parts:** `form-control`, `form-control-label`, `label`, `form-control-input`, `combobox`,
`trigger`, `display-input`, `start`, `prefix`, `end`, `suffix`, `tags` (the legal sibling
`multiple`-mode chip row), `tag`/`tag__base` (one selected-value chip), `tag-label`/`tag__content`,
`tag__remove-button`/`tag__remove-button__base`/`tag__remove-button__button` (all on the same button), and `tag-overflow` (the "+N" chip standing in for the selections past
`max-options-visible` — it carries **both** `tag` and `tag-overflow`, so `::part(tag)` styles every
chip while `::part(tag-overflow)` reaches only that one; state after `::part()` never matches, so it
is encoded in the part name instead), `unknown-value` (the dashed/italic badge shown next to the
trigger label, or on a `multiple`-mode tag, when the committed value matches no current
`<lr-option>`), `clear-button` (the `with-clear` button, present only while
there is a selection to clear), `listbox` (the managed nonmodal popup, layered by
`--lr-overlay-stack-index` with `--lr-layer-dropdown` as its standalone fallback; its scrollbar
honors the theme-level `--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color`
hooks, each defaulting to `auto`),
`group-label` (a heading row emitted inside the listbox whenever an option's `group` differs from
the previous one's — its stable ID labels a `role="group"` wrapper that semantically owns the
following option rows; options with an empty `group` get no heading or group wrapper),
`option`, `option-dot` (the leading status dot, when a row's `dotColor` is set),
`option-start`/`option-end` (an option row's leading/trailing adornment, cloned from the source
`<lr-option>`'s `start`/`prefix`/`end`/`suffix` slot — inert and `aria-hidden`, exactly like
`lr-combobox`'s identical parts), `option-label`,
`option-sub` (a row's secondary line, when `sub` is set),
`option-badge` (the localized "not in catalog" badge on a synthetic unmatched-value row, rendered
only while `with-unknown-option` is set), `option-overflow` (the localized count of omitted popup
rows), `expand-icon`, `error`, and
`hint`/`form-control-help-text` (compatibility names on the same supporting-text node).

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**TypeScript:** `LyraSelect<Multiple extends boolean = boolean>` — `value`/`defaultValue` and the
`lr-change`/`lr-input` detail `value` narrow to `string` when `Multiple` is `false` and `string[]`
(`readonly string[]` in a detail) when `true`. Types only; the runtime and the mirrored surface are
unchanged, and an untyped `<lr-select>` keeps `string | string[]`.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described in [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-select-trigger-padding`, `--lr-select-trigger-min-height`,
`--lr-select-font-family` (default `inherit`, applied to both the trigger and listbox options),
`--lr-select-font-size`, `--lr-select-expand-size` — the sized four have private defaults that follow
`size` (`xs`…`xl`), while inherited or direct public values remain authoritative; the same pattern
`lr-toast-item`'s `--lr-toast-padding`/`--lr-toast-font-size` use. `--lr-select-gap` (default
`--lr-space-xs`, the gap inside `[part='trigger']`) is retunable without a `::part(trigger)` rule
and does not vary by `size` — the adornment gap a field wants is looser than the icon-beside-label
gap the ladder is tuned for. `--lr-select-radius` (default `--lr-form-control-radius`, the corner
radius) is retunable the same way but _does_ follow the tier: the two tightest tiers take a smaller
radius, since a 6px corner on a 20px-tall control reads as a lozenge. `pill` changes its private
default to `--lr-radius-pill`. `--lr-select-tag-padding`
and `--lr-select-tag-font-size` size a `multiple`-mode chip; their private defaults follow the
`size` tier with the same chip ladder `lr-combobox` uses (at `m`, `var(--lr-size-0-1rem)
var(--lr-size-0-4rem)` and `var(--lr-font-size-sm)`), and inherited or direct public values win.
`--lr-select-tag-bg` (default `var(--lr-color-brand-quiet)`), `--lr-select-tag-color` (default
`var(--lr-color-text)`, `var(--lr-color-on-brand)` under `appearance="accent"`) and
`--lr-select-tag-radius` (default `var(--lr-radius)`) paint the chip, with the same defaults as
`lr-combobox`'s `--lr-combobox-tag-*`.
Mapped hooks `--tag-max-size` (default `var(--lr-size-12rem)`), `--show-duration`, and
`--hide-duration` cap one tag and independently retime the two popup directions. A
`data-lr-motion="reduce"` scope (or `prefers-reduced-motion: reduce`) outranks both, and
`--lr-form-control-transition`, the same way it outranks the shared transition tokens.

The listbox is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`, which falls back to
`--lr-color-surface-overlay`), `--lr-overlay-border` (default
`var(--lr-color-border)`), `--lr-overlay-radius` (default `var(--lr-radius-container)`) and
`--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is declared on `:host`, so one
declaration on `:root` — or on any ancestor, to scope it — retints this listbox together with every
other floating surface; the trigger it drops from is untouched and keeps the hooks below.
The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this listbox belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` is the same cascading `absolute`/`fixed` override
`<lr-popover>` (`llms/components/lr-popover.md`) documents, read from computed style each time the
listbox is (re)positioned. An explicit `positioning-strategy`/`hoist` on the instance always wins
over it; otherwise it wins over this control's own mirrored `absolute` default. One declaration on
`:root`, a theme, or a single clipping ancestor (an `overflow: hidden` card or scroller) changes
every unset select beneath it instead of authoring `positioning-strategy`/`hoist` on each instance.

The trigger's own resting surface has hooks: `--lr-select-trigger-fill` (default
`var(--lr-color-surface)`) and `--lr-select-trigger-border-color` (default
`var(--lr-color-border)`). Both are read by **every** appearance, each falling back to that
appearance's own default (`var(--lr-color-surface-raised)` for `filled`/`filled-outlined`,
`transparent` for `plain`, `var(--lr-color-brand)` for `accent`), so one value retints the trigger
whichever treatment it is wearing. `--lr-select-trigger-hover-border-color` (default: the resting
`--lr-select-trigger-border-color`) moves the edge under the pointer; unset, the hovered border
stays exactly where the resting state left it, as it always has.

The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow`
while this control is focused — one name for every field-shaped control in the library, so a
halo is configured once instead of per component. It is additive: the focus outline and
border cue are the accessibility answer to focus and are never replaced by it.

The trigger's pointer/open states have component-scoped hooks too:
`--lr-select-trigger-hover-bg` (default `var(--lr-color-brand-quiet)` for the quiet appearances),
`--lr-select-trigger-active-bg` (default a deeper mix from the hover background), and
`--lr-select-open-border-color` (default `var(--lr-color-brand)`). Accent keeps its louder mixed
hover and pressed fallbacks when the hooks are unset, mixed from its own resting fill
(`--lr-select-trigger-fill`, else `--lr-color-brand`). These inline fallbacks let one select be rethemed without
changing the shared brand tokens used by other controls.

`--lr-select-trigger-min-height` is live at **every** tier, the default `m` included, where it is
`2.25rem` — byte-identical to `lr-input`'s and `lr-combobox`'s own `m` floor, so the three controls
agree at that tier. 

`--lr-select-trigger-height` pins an **exact** trigger height — both a floor and a cap — e.g. to
pixel-match a sibling text field in the same toolbar row. It is **undeclared by default**, which is
exactly what keeps the per-tier floor alive; see "exact-height hatches" under `lr-input`. Because
the component never declares it, it can be set inline, from an ancestor, or from an outer-tree
rule. One consequence worth knowing when testing:
`getComputedStyle(el).getPropertyValue('--lr-select-trigger-height')` now reads `''` rather than
`'auto'` — assert the rendered `min-block-size`/`block-size` instead of the property string.

The popup shares `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` across `lr-select`,
`lr-combobox` and `lr-model-select`. Unset, option spacing follows the component's usual size tier.
`--lr-select-option-font-size` (default `inherit`, or the active size tier when `size` is set)
sets font size on `[part='option']` rows without resizing the trigger.

`--lr-select-option-active-bg` (default `var(--lr-color-brand-quiet)`) recolors the background of a
hovered or keyboard-active `[part='option']` row. Not declared on `:host`, so a value set on any
ancestor is never shadowed — retheme just this row state without hijacking the shared
`--lr-color-brand-quiet` token every other component's own hover/active state also reads. Same
knob `lr-combobox`'s own `--lr-combobox-option-active-bg` provides.

The currently-**selected** row (`[part='option'][aria-selected='true']`) has its own matching set:
`--lr-select-option-selected-bg` (default `transparent`), `--lr-select-option-selected-border-color` and
`--lr-select-option-selected-color` (both default `var(--lr-color-brand)`), and
`--lr-select-option-selected-font-weight` (default `var(--lr-font-weight-semibold)`). Like the
active-bg knob these are inline `var()` fallbacks, not declared on `:host`, so a consumer can
retheme the selected row without hijacking `--lr-color-brand` library-wide. Note the shadow-parts
spec forbids an attribute selector after `::part()` — `::part(option)[aria-selected='true']` is
invalid CSS and never matches — which is exactly why these tokens exist.

`--lr-select-unknown-value-border-style` (default `dashed`) and
`--lr-select-unknown-value-border-color` (default `var(--lr-color-border)`) retheme the dashed border
of an unknown-value chip (a `tag` part whose committed value matches no option) and of the synthetic
`with-unknown-option` listbox row described above under "Unknown committed values"; the
`[part='unknown-value']` note inside them has no border of its own.
`--lr-select-option-badge-bg` (default `var(--lr-color-brand-quiet)`) retints the
`[part='option-badge']` "not in catalog" badge `with-unknown-option` renders on the synthetic
listbox row, independent of the unknown-value chip's border above.

`--lr-select-tag-remove-hover-bg` (default `color-mix(in srgb, currentColor 16%, transparent)`) retints a hovered
`[part='tag__remove-button']`'s background without a `::part(tag__remove-button)` rule; the pressed
state mixes from this same token. Scoped independently of `--lr-select-trigger-hover-bg` and
`--lr-select-option-active-bg` above.

**Optional peer deps:** none.

```html
<lr-select id="sel" label="Fruit" placeholder="Pick one…">
  <lr-option value="a">Apple</lr-option>
  <lr-option value="b" selected>Banana</lr-option>
</lr-select>
<script type="module">
  document
    .getElementById("sel")
    .addEventListener("change", (e) => console.log(e.target.value));
</script>
```

```html
<!-- Multi-select with chips, a cap, and a clear button: -->
<lr-select
  id="tags"
  label="Labels"
  multiple
  with-clear
  max-options-visible="2"
  appearance="filled"
  pill
>
  <lr-option value="bug">Bug</lr-option>
  <lr-option value="docs">Docs</lr-option>
  <lr-option value="perf">Performance</lr-option>
</lr-select>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-select.js";
  const sel = document.getElementById("tags");
  // A custom chip: return a node, and re-declare part="tag" to keep the built-in styling hooks.
  sel.getTag = (option, index) => `${index + 1}. ${option.label}`; // a string renders as text
  sel.addEventListener("change", (e) => console.log(e.currentTarget.value)); // string[] in multiple mode
  sel.addEventListener("lr-clear", () => console.log("selection emptied"));
</script>
```

**Known gotchas:**

- The trigger keeps real DOM focus throughout — the listbox's "active" row is conveyed via
  `aria-activedescendant`, never actual focus, matching the WAI-ARIA "select-only combobox" pattern
  (as opposed to `lr-combobox`'s editable-input pattern).
- While open, live option reorders preserve the active row by option identity. Removing or
  disabling/inerting that option rehomes activity to the nearest available survivor (preferring the
  following row on a tie); removing every available option clears `aria-activedescendant`.
- Keyboard navigation, type-ahead, single-option auto-commit and pointer selection skip disabled,
  hidden and `aria-disabled="true"` options, as well as options with explicit or inherited
  inertness. The corresponding popup rows expose `aria-disabled="true"`.
- The floating listbox participates in Lyra's shared nonmodal overlay stack. Its computed
  `--lr-overlay-stack-index`, Escape owner, capture-phase outside-pointer dismissal, and focus
  handoff follow the newest open overlay rather than DOM order. A single dismissal therefore closes
  only the visual top layer, even when target code stops pointer bubbling.
- No typing-to-filter, but a printable keypress still jumps to (while open) or directly selects
  (while closed) the next available option whose label starts with what's been typed, matching a
  native `<select>`'s own type-ahead; the buffer resets ~500ms after the last keystroke. In closed
  `multiple` mode the bounded search skips already-selected option occurrences and continues to a
  later unselected match, including a distinct row that carries the same public string value.
- `<lr-option value="b" selected>` sets that option's `defaultSelected`, seeds the live selection,
  and supplies the `form.reset()` baseline, mirroring native `<select><option selected>`. Later
  `defaultSelected`/attribute changes update that reset baseline without clobbering a dirty live
  selection; user picks and direct `option.selected` writes remain live-only and never rewrite the
  attribute/default.
- `aria-required` on the trigger reflects `required` immediately; `aria-invalid` and `data-invalid`
  reveal a constraint error after blur, `reportValidity()` or a native submission attempt.
  A silent `checkValidity()` leaves a pristine control unchanged; `form.reset()` restores that state.
  Blurring the trigger (Tab away) closes an open listbox, the same as a native `<select>`'s popup,
  without restoring focus and undoing the browser's native Tab/Shift+Tab destination.
- A failed initial or replacement popup placement closes and conceals the listbox. The next
  opening retries placement; a superseded failure leaves a newer opening intact.
- The trigger's accessible name now checks a host-level `aria-label` attribute first, before falling
  back to `label`/`placeholder`/`"Select"` — a plain `aria-label` on `<lr-select>` is no longer
  silently ignored. Precedence is presence-based: `aria-label=""` remains an explicit empty
  override rather than restoring any fallback; a whitespace-only value is ignored.
- With `autoCommitSingleOption` set, a select with exactly one available option never exposes
  `role="combobox"`/opens a listbox at all — see "Single-option auto-commit" above.
  Testing/automation code that always expects a `role="combobox"` trigger, or that opens the
  listbox before asserting on a row, either needs at least two available options or should leave
  `autoCommitSingleOption` unset to observe the normal dropdown chrome.

---

<a id="date-and-range-controls"></a>

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

`--lr-form-control-focus-outline` (default the standard focus ring) replaces the trigger's keyboard outline, `--lr-form-control-transition` (default `none`) is the shared opt-in border and halo `transition`, `--lr-select-open-shadow` (default `--lr-form-control-focus-shadow`) is the halo while the listbox is open, and `--lr-form-control-label-line-height` (default `inherit`) sets the label line height. Pair a replaced outline with `--lr-form-control-focus-shadow` or a border colour that still marks focus; forced colours always restore the standard ring.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
