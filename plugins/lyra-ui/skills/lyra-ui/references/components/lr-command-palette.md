<!-- GENERATED from llms/layout/lr-command-palette.md -->

# `lr-command-palette`

- **Import** `import '@aceshooting/lyra-ui/components/lr-command-palette.js';` (stable alias, registers tag)
- **Class** `LyraCommandPalette`, unregistered from `@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 17 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-command-palette`

With `manual-filter`, set the boolean `loading` property or attribute while fetching results for `lr-query-change.detail.query`. Set the boolean `error` property or attribute after a failure and listen for `lr-retry-request` to repeat the current query. Loading takes priority over error. Both states replace previous results and announce their localized status. The host owns request cancellation and should discard superseded responses.

Set a command's `href` to render a native anchor. Plain activation selects the command and navigates. Modifier-click and middle-click preserve browser behavior and leave the palette open. A command may also specify `target` and `rel`. To offer “See all” in a group, append a link command with the same `group`, a unique `commandId`, and an explicit label such as “See all files”. It participates in the same keyboard order as the other results.

A command palette opened outside an existing native `dialog.showModal()` stays interactive through an internal native modal surface. Its host keeps its authored parent; Escape, close vetoes, and focus return retain their normal behavior.

Searchable application command menu. Renders nothing at all while closed. Uses the same shared
overlay infrastructure as `lr-dialog` (focus-trapping Tab, Escape dismissal, backdrop-click
dismissal, ref-counted document scroll lock).

Closing returns focus to the element that held it when the palette opened, including an opener the host re-shows only after the close.

Hotkeys share last-connected eligible ownership with `lr-app-rail` in the same window. An empty
`hotkey` switches the chord off, removing the attribute restores `mod+k`, and key-less browser autofill events are ignored. Non-ASCII
layout keys may match a single ASCII letter/digit chord through `event.code`; printed ASCII keys
remain authoritative.

Valid string keywords still participate in search alongside the command's label, description, and
group. Matching is case-, accent- and Unicode-normalization-insensitive in the effective locale
(`cafe` finds "Café"). Unsafe keyword entries are skipped without invoking accessors, and selection returns the
original command object.

`commands` admits the first 10,000 input positions; invalid or duplicate records inside that prefix
do not extend the admission window. In the open dialog, `part="limit"` shows the localized
`commandPaletteInputLimit` notice when the original assignment lost entries. This is independent
of the search-result count and the virtual result window. Assigning the retained snapshot again
changes nothing; a new array updates the commands, and clears the notice when it is below the limit. Initial mounting and reconnecting are quiet. Later changed input loss is politely announced
while open; changes made while closed remain quiet, and the notice appears on the next opening.

**Properties:**

- `open: boolean = false` (reflected) — after the initial silent render, property and attribute
  writes use the same synchronous cancelable transaction as `openPalette()`/`close()`; a veto
  restores reflection and prevents query/active-row opening side effects
- `query: string = ''` — current search text. Set it before opening to prefill the input or while
  open to update the results. An accepted close clears it. Typing and the clear button emit a
  bubbling, composed `lr-query-change` with `detail.query`. Programmatic writes are silent, and
  the search field always shows the current value, including when an `lr-query-change` listener
  reverts it. A non-string write is treated as an empty query. The field turns spelling checks,
  autocorrection, capitalization and autocomplete off.
- `manualFilter: boolean = false` (attribute: `manual-filter`) — display the supplied commands
  in their original order regardless of the query. Listen for `lr-query-change` and assign
  `commands` when ranked results arrive. When `commands` is replaced after a query change
  (synchronously or asynchronously), the first enabled row becomes active so Enter selects the top
  match unless the user explicitly moved the highlight first, in which case `commandId`
  preservation still holds. An empty array shows the empty state.
- `commands: readonly LyraCommand[] = []` (attribute: false) — `{ commandId, label, description?, group?,
href?, target?, rel?, shortcut?, keywords?: readonly string[], disabled?, icon?, onSelect? }`. The sequence is copied,
  bounded, and frozen while each command object's identity is retained for `onSelect`; create and
  reassign a new command array after sequence or row changes. `commandId` is a stable business identity and
  must be nonempty and unique; invalid rows are omitted and the first duplicate wins. Replacing or
  reordering the array preserves the active command by `commandId`. `icon` is an optional leading glyph (a `TemplateResult`,
  an emoji string, etc. — not restricted to a square icon) rendered in the `icon` part before the
  label; a command with no `icon` renders no `icon` part at all. Only text, a finite number, an
  element, or a Lit template/directive result read through own data properties renders; any other
  icon (a symbol, a proxy or accessor-backed template, a plain object) is ignored and the command
  renders without it. A runtime `keywords` value that is
  not an array is ignored, as are non-string members, without dropping otherwise-valid commands.
  Filtering is case-insensitive
  substring matching over `label` + `description` + `group` + `keywords` joined together (not
  fuzzy/subsequence), memoized per `commands` array identity — assign a new array, never mutate it
  in place (assigning the same mutated array is ignored). Consecutive commands sharing a `group` render one `[part='group']` heading, so pre-sort
  by group yourself. Assign a new array to update; mutating an array and assigning it again does not.
- `hotkey: string = 'mod+k'` — exact global activation chord parsed as `+`-separated parts; `mod`
  resolves to Cmd on Mac and Ctrl elsewhere. Detection prefers Client Hints, then falls back to
  the legacy platform string and reduced user-agent string rather than trusting
  `navigator.platform` alone. Repeats, composition keys, and extra modifiers do not match. A
  chord without a Ctrl, Cmd, Alt or `mod` modifier (`/`, `shift+?`) is ignored while focus is in a
  text input, textarea or contenteditable, so the character stays typeable; every chord is ignored
  while the palette is in a hidden or inert subtree. If several connected palettes use the same
  chord, the last connected palette owns it; activation is idempotently open rather than a toggle.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the localized dialog name.
  Omitting it reads back `null` and uses the localized `commandPaletteLabel` default; an
  explicitly empty value is used as-is. Whitespace alone uses the localized default. The search
  combobox also has its own name and announces its active listbox option.
- `loading: boolean = false` (reflected) — with `manual-filter`, replaces the results with a localized busy
  status (`aria-busy` on the list) while the host fetches them. Takes priority over `error`.
- `error: boolean = false` — with `manual-filter`, replaces the results with a localized failure
  status and a `retry-button` that emits `lr-retry-request`.

**Methods:** `openPalette()` (after an accepted open, keeps any prefilled `query` and resets the
active row; no-op if already open),
`close()`, `show()`/`hide()` (aliases of `openPalette()`/`close('api')`, the surface every Lyra
overlay exposes), `registerCommand(command)` — queues an addition to `commands` and returns an
unregister function. Calls in the same turn are admitted together in a microtask; await
`updateComplete` after that turn before inspecting rendered commands. The disposer also cancels a
pending registration. Assign `commands` for an immediate bulk update; replacing it before a queued
batch flush supersedes that older batch.

**Keyboard:** ArrowUp/ArrowDown move between enabled options and stop at the ends. Home/End move
the search caret to the start/end of the query. When the caret is already at that boundary, the
key jumps to the first/last enabled option. PageUp/PageDown move by one visible page, stopping on
the farthest enabled option when the rest of the way is disabled, and scroll the active option
into view. Enter selects the keyboard-active command once per press. These keys
act only while the search field (or the dialog surface) has focus: Enter or Space on the focused
clear button clears the query instead of running a command.
Shift, Alt, Ctrl, and Meta chords, IME composition, and previously handled keys pass through.
Pointer hover highlights a row visually. Click selects the hovered row. A non-empty query announces its localized result
count through the shared polite announcement sink, which the palette mounts when it opens so the
first announcement is not lost; a query matching nothing announces
`commandPaletteEmpty`. Unchanged results and the initial render are silent.

**Events:** `lr-retry-request` (null detail) requests another attempt at the current manual query. Cancelable `lr-show` (`detail: null`) before opening; single cancelable `lr-close-request`
with `{ reason: 'api' | 'escape' | 'backdrop' | 'select' }` before dismissal; non-cancelable
`lr-hide` and `lr-close` with `{ reason }` emitted after the close commits (and on lasting unmount
with `{ reason: 'unmount' }`); no-detail `lr-after-show` / `lr-after-hide`
once the palette has rendered open / closed (or unmounted); `lr-select`
(`detail: { command }`, fired before invoking the command’s `onSelect` and closing the palette);
non-cancelable `lr-query-change` (`detail: { query }`) when typing or the clear button changes the
search text, never for programmatic `query` writes.
A synchronous listener on `lr-select` can assign a new commands array to remove, replace or disable the command
or replace its `onSelect` callback. Any of those changes stops the pending action.
The host re-dispatches no-detail `focus`/`blur` events whenever the search input
gains or loses focus. `lr-close` is not dialog-scoped: nesting this palette inside a consumer's own
`<lr-dialog>` means that dialog's `lr-close` listener also observes this event — see
`<lr-dialog>`'s `lr-close` section (in `overlays.md`) for the full list of emitters and the
target-filtering guard.

**Slots:** none.

**CSS parts:** `status` (loading or failure message), `retry-button` (manual-search retry), `backdrop`, `dialog` (the `role="dialog" aria-modal="true"` panel), `search` (the
input row), `input` (the `type="search"` field), `clear-button` (clears the search field,
replacing the native search-cancel glyph the component resets; rendered only while it has a
value), `list` (the `role="listbox"`), `group` (a group
heading), `command-group` (a labeled ARIA group of commands), `command` (a `role="option"` button, or a
native link when the command has a safe `href`),
`icon` (a command's leading icon glyph; only rendered when the command has one), `label`,
`description`, `shortcut`, `list-spacer` (the virtual result extent), `empty`, `limit` (original
command input-loss notice).

The palette dialog paints with the shared overlay-surface family, like `lr-dialog`:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-highest)`), `--lr-overlay-border`,
`--lr-overlay-radius`, and `--lr-overlay-shadow-modal` (default `var(--lr-shadow-xl)`).

**Themeable custom properties:** `--lr-command-palette-z-index` (default
`var(--lr-overlay-stack-index, var(--lr-layer-modal))`), `--lr-command-palette-offset-block-start`
(default `12vh` — how far down the viewport the dialog sits; a larger top safe-area inset wins, and
the backdrop is padded by the other safe-area insets), `--lr-command-palette-max-inline-size`
(default `var(--lr-size-48rem)`), `--lr-command-palette-max-block-size` (default `70vh`),
`--lr-command-palette-list-max-block-size` (default `50vh` — the scrolling result list), and
`--lr-command-palette-active-bg` (default `var(--lr-color-brand-quiet)` — the background of the
active, keyboard-highlighted command row). That last one is an inline `var()` fallback at the point
of use rather than a `:host` declaration, so it can be set on the element _or on any ancestor_:
`::part(command)[data-active='true']` is invalid CSS (Shadow Parts forbids an attribute selector
after `::part()`). `--lr-command-palette-search-padding` (default
`var(--lr-space-m)`) and `--lr-command-palette-search-gap` (default `var(--lr-space-s)`) size the
query row; `--lr-command-palette-search-min-height` (default `auto`) and
`--lr-command-palette-search-font-size` (default `inherit`) size the field itself. Point the height
at `--lr-form-control-height-s` (or any tier of that ladder) to match the palette's query field to a
themed search field elsewhere in the application.

**Additional API surface:**

- `part="command-group"` — A labeled ARIA group containing visible command options.
- `part="list-spacer"` — Virtual result extent inside the scrolling list.
- `--lr-command-palette-row-height` — Virtual command-row height. Default: `var(--lr-size-3rem)`.
  Its live resolved value drives the painted height, row transforms, keyboard-scroll coordinates,
  and result extent together.
- `--lr-command-palette-group-height` — Virtual group-heading height. Default:
  `var(--lr-size-2rem)`. Its live resolved value drives heading/row transforms and the result extent
  together.

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.
