<!-- GENERATED from llms/retrieval/lr-source-picker.md -->

# `lr-source-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-source-picker.js';` (stable alias, registers tag)
- **Class** `LyraSourcePicker`, unregistered from `@aceshooting/lyra-ui/components/retrieval/source-picker/source-picker.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 15 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `checkbox`: `--lr-source-picker-checked-bg`, `--lr-source-picker-mixed-bg`; `item`: `--lr-source-picker-depth`, `--lr-source-picker-indent-size`, `--lr-source-picker-item-hover-bg`; `select-all`: `--lr-source-picker-checked-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-source-picker`

A checkbox tree/list scoping which sources ground the next answer: tri-state folders, select-all,
type icons, search. **Not `FormAssociated`, deliberately**: this is a scoping panel, not a form
control — the selection is immediate app state consumed by the next retrieval call, exactly the
stance `lr-tool-select-dialog` already takes.

Toggling search retains the query and selected source IDs. Re-enabling a retained filter repairs the
active tree row so one visible usable Tab stop remains whenever rows are visible; focus already in
the tree follows that repair, while focus outside is preserved. The default entry registers
`lr-input`, `lr-checkbox`, and `lr-empty` lazily on first render of the state that uses them;
`updateComplete` waits for that registration and each child's first render. For server-rendered
child markup, import those child entries before rendering.

**Properties:**

- `sources: LyraSourceEntry[] = []` (attribute: false) — `LyraSourceEntry { id: string; label:
string; mimeType?: string; name?: string; children?: LyraSourceEntry[] }`; flat (no `children`) or
  a tree — presence of `children` makes a row a group/folder with tri-state select. Input is
  rendered with a file badge for leaf rows only: a leaf without `name` uses its `label` as the
  filename fallback, while group rows pass no filename. Set `name: ''` on a leaf to suppress a
  label-derived badge token.
  Input is normalized once into a deterministic nonblank first-id-wins model with identity/cycle detection,
  a depth ceiling of 64 and a 2,000-node ceiling; blank/whitespace ids, duplicate ids, and other
  rejected/truncated input fail closed with localized visible status rather than recursing or
  exposing ambiguous controls. A nonempty raw payload with no valid root entries renders a localized
  invalid-value error rather than the ordinary no-data state
- `selectedSourceIds: string[] = []` (attribute: false) — controlled; blank ids, duplicates, and ids
  that are not leaves in the current `sources` tree are pruned, and the host assigns updates back from
  `lr-selection-change`
- `withoutSelectAll: boolean = false` (attribute `without-select-all`) — omits the header control
  that otherwise selects or clears every leaf source — only the leaves matching the filter while one
  is active, leaving hidden selections untouched.
- `withoutSearch: boolean = false` (attribute `without-search`) — omits the built-in source filter.
- `readonly: boolean = false` (reflected) — locks selection changes while keeping search, folder
  expansion, and keyboard inspection usable; disables the built-in select-all checkbox and
  suppresses `lr-selection-change-request` and `lr-selection-change` from user toggles. While set,
  `[part="tree"]` gets `aria-describedby` pointing at visually hidden text (localized
  `sourcePickerReadonlyDescription`, English "Read-only. Selection cannot be changed.") so assistive
  technology announces that the still-checkable rows cannot be changed; the description is absent
  otherwise.
- `label?: string` — fallback name for the source tree; omission uses the localized picker label,
  while an empty or whitespace-only string falls back to the localized name too
- `accessibleLabel: string | null = null` (attribute `aria-label`) — as a JS-only property while
  the host attribute is absent, overrides the tree name. Authored host `aria-label` instead names
  the picker as a whole (including explicit-empty/dynamic values) and is not cloned onto the tree,
  which retains the distinct `label`/localized name
- `size?: LyraSize` (reflected) — opt-in density tier forwarded to the composed filter `lr-input`,
  on the library's one six-step ladder (`2xs`/`xs`/`s`/`m`/`l`/`xl`, or `small`/`medium`/`large`).
  Forwarding is the only way to reach that field, which resolves its tier inside its own shadow
  root. With no `size` the field keeps its own `m` default; an unsupported value normalizes to the
  omitted state and removes the attribute

**Events:** `lr-selection-change-request` (`detail: { selectedSourceIds, previousSelectedSourceIds }`)
is dispatched before a user toggle (row click, Space or Enter, or select-all) commits; toggling an
empty folder, select-all with no target leaf, or any control while `readonly` is set changes nothing
and dispatches neither event. Cancelable:
`preventDefault()` keeps the current selection, select-all checkbox included, and emits no
`lr-selection-change`; a listener may instead resolve it by assigning a new `selectedSourceIds`
array itself, which also suppresses the built-in commit. A `sources` reassignment that prunes the
selection does not ask. `lr-selection-change` (`detail: { selectedSourceIds }`, the complete updated leaf-id
array, fired after every toggle including select-all. Also fired when a `sources` reassignment
prunes a previously-selected id that is no longer a valid leaf. Not fired when a consumer sets
`selectedSourceIds` directly; that assignment is normalized silently). The select-all checkbox's and the filter field's
`lr-change-request`, native `input`/`change`, `lr-input`/`lr-change`, the filter's
`lr-clear`/`lr-input-settled`, `lr-invalid`, and both controls' relayed
bubbling `focus`/`blur` stay inside the component, so an ancestor cannot veto the filter's commit
and desynchronize it from the tree; `lr-selection-change` is the host-level report.

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `search` (the built-in filter `lr-input`, omitted while `without-search` is
set), `select-all` (omitted while `without-select-all` is set), `select-all-control` (the shared `lr-checkbox` semantic
owner), `summary` ("{selected} of {total} selected"), `tree`
(`role="tree"`), `item` (`role="treeitem"`; selection appears only through tri-state
`aria-checked` — `"true"`, `"false"`, or `"mixed"` — and intentionally has no duplicate
`aria-selected` state), `disclosure` (a folder row's pointer-only expand/collapse chevron, rotated when expanded and
mirrored under RTL; the surrounding treeitem owns keyboard expansion),
`checkbox` (tri-state box: a check when selected, a dash when mixed), `icon` (the `lr-file-icon` type
badge), `label`, `empty` (an `lr-empty`: `noData` when `sources` is empty, `noMatches` when a filter
empties the tree), `error` (a nonempty raw
payload containing no valid roots), `limit` (`role="note"`; localized `sourcePickerLimit` message when the bounded
normalizer omitted sources or the public `sources` snapshot dropped entries — for example a folder
whose `children` exceed the 10,000-entry snapshot ceiling — also announced politely once it appears
after mount; when nothing renderable survived it replaces the `empty`/`error` state). Post-mount no-match and recovery transitions announce through the shared
light-DOM polite sink; positive matches announce a localized count. The shadow messages are visible
mirrors, never live regions.

**Themeable custom properties:** `--lr-source-picker-checked-bg` — the background of a fully-checked
selection control: the `select-all` pill (whose resting default is `var(--lr-color-brand-quiet)`) and
a fully-selected entry's `[part='checkbox']` (whose resting default is `var(--lr-color-brand)`). The
two keep their distinct defaults while it is unset; setting it unifies both.
`--lr-source-picker-checked-border-color` (default `var(--lr-color-brand)`) — the border color of every
checked _or_ mixed selection control. `--lr-source-picker-mixed-bg` (default
`color-mix(in srgb, var(--lr-color-brand) 50%, var(--lr-color-surface))`) — the background of a
partially-selected entry's `[part='checkbox']`, so a tri-state folder reads as distinct from a fully
selected one. All three are inline `var()` fallbacks at the point of use rather than `:host`
declarations, so each can be set on the element _or on any ancestor_. `--lr-source-picker-indent-size`
(default `var(--lr-size-1-25rem)`) — the indent step added to `[part='item']`'s
`padding-inline-start` per nesting level; the total indent is capped at `--lr-size-8rem` so a deeply
nested tree cannot push its labels out of view. The component writes each row's own depth inline as
the plain number `--lr-source-picker-depth`, which is indent plumbing rather than a retheming knob —
set the step, not the depth. Plus shared tokens otherwise.

**Optional peer deps:** none.

```html
<lr-source-picker></lr-source-picker>
<script>
  const picker = document.querySelector("lr-source-picker");
  picker.sources = [
    {
      id: "folder-1",
      label: "Reports",
      children: [{ id: "doc-1", label: "Q3.pdf", mimeType: "application/pdf" }],
    },
  ];
  picker.addEventListener(
    "lr-selection-change",
    (e) => (retrievalScope = e.detail.selectedSourceIds)
  );
</script>
```

**Known gotchas:**

- Deliberately not form-associated — `lr-selection-change` is the only wiring; there's no
  `name`/`value`/`FormData` participation the way a genuine form control would have.
- Selection, filtering and projection all consume the same bounded normalized tree. Repeated ids
  use the first depth-first occurrence; cyclic/repeated object identities are skipped.
- An active filter shows every matching folder open whatever its stored expansion: the expand key
  moves into a shown folder's first child, the collapse key moves to the parent, and the disclosure
  chevron does nothing until the filter is cleared, which restores the stored expansion.
- When the focused search field or select-all control is removed (`without-search`,
  `without-select-all`, or a `sources` change), focus moves to the next remaining control, then to
  `[part="base"]`, which shows a focus ring for keyboard users.

**Pointer-state tokens:** `--lr-source-picker-item-hover-bg`, `--lr-source-picker-item-active-bg`.

---
