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
`lr-filter` (`detail: { value: string }`) reports the in-progress filter text on every user-driven
keystroke — the live as-you-typed search string, deliberately _not_ `value`, which is the committed
selection. It is the supported way to read that text; reaching into the shadow root for
`[part="combobox-input"]`'s value is not. Named `lr-filter` rather than `lr-input` precisely because
`lr-input` carries the committed value (as on `<lr-input>` and `<lr-select>`), and the two must not
share a name while carrying different strings. It fires for user edits only. Picking a row, `form.reset()`, dismissing
the listbox, and a programmatic `value` write blank the filter silently. `setRangeText()` silently
replaces the requested or selected native text range, synchronizes the resulting query and visible
options, and refreshes an async source when present; it preserves the committed selection.
Activating the clear button is a user edit: when a query existed it emits `lr-filter` with
`value: ''` before the clear transaction finishes.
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
  query was also non-empty, `lr-filter` with an empty `value`.
- A **query-only** clear (nothing selected, just typed text) emits `lr-filter` with an empty
  `value` and deliberately **no** `change` and **no** `lr-clear`. There was no selection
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
