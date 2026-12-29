<!-- GENERATED from llms/utility/lr-mention-popover.md -->

# `lr-mention-popover`

- **Import** `import '@aceshooting/lyra-ui/components/lr-mention-popover.js';` (stable alias, registers tag)
- **Class** `LyraMentionPopover`, unregistered from `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-mention-popover`

Connect a native text field, `lr-input`, `lr-textarea`, `lr-markdown-editor` or `lr-rich-text-editor` with
`attachMentionTrigger(field: LyraMentionField, popover: LyraMentionPopover, options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[]): () => void`.
The binding accepts `LyraMentionTriggerOptions { trigger: string; closing?: string | undefined;
terminators?: readonly string[] | undefined; wordStart?: boolean | undefined;
escape?: string | undefined; escapeDoubling?: boolean | undefined; requireMatches?: boolean | undefined;
items?: readonly LyraMentionItem[] | (() => readonly LyraMentionItem[]) | undefined }`.

```ts
import { attachMentionTrigger } from '@aceshooting/lyra-ui/components/lr-mention-popover.js';

const dispose = attachMentionTrigger(field, popover, {
  trigger: '[[',
  closing: ']]',
  terminators: ['\n', ']]'],
  items: [{ suggestionId: 'notes', label: 'Meeting notes' }],
});
```

Typing `[[Meet` filters the popover. Choosing the item inserts `[[Meeting notes]]` and places the caret after the closing token. When the closing token already follows the caret, as in `[[Meet|]]`, it is reused instead of inserted twice; a part of it, such as a single `]`, stays as it is after the inserted token. The binding preserves surrounding text, forwards keyboard navigation and pauses during input composition. While the binding is attached, `lr-mention-select` is cancelable so a listener can veto insertion or supply its own edit. A standalone popover emits a noncancelable selection notification. Assign a new `popover.items` array to change candidates. Call `dispose()` on teardown.

Pass a list to share one popover between several triggers. The trigger nearest before the caret opens
the list with its own candidates, terminators and closing text; of two that end together, such as `[`
and `[[`, the longer one wins:

```ts
const dispose = attachMentionTrigger(field, popover, [
  { trigger: '{{', closing: '}}', items: variables },
  { trigger: '/', wordStart: true, terminators: [' ', '\n'], items: commands },
  { trigger: '@', wordStart: true, items: () => { void loadPeople(); return people; } },
]);
```

`wordStart` opens the list only where the trigger starts a word: at the start of the text, or after a
space, an opening bracket or quote, or text in a script written without spaces. `/` and `@` then stay
plain text inside links, paths and addresses. An `items` list is assigned when its trigger takes over,
so a later direct assignment to `popover.items` stays. An `items` function is called each time its
trigger opens the list: return what you have, start loading the rest, and assign `popover.items` when
it arrives. Leaving the field and list, or switching windows, ends the current session. Returning to
the field with the trigger still active asks the function again, even if the previous list was
waiting for matches. Moving focus to an option keeps the session.

A trigger such as `/` or `{{` is often ordinary text. `requireMatches` keeps the list closed while no
candidate matches, instead of showing the "no matches" message, and opens it once one does, also when
`popover.items` arrives later; Enter, Tab and Escape stay with the field meanwhile. `escape` names the
text that turns a trigger into plain text: with `escape: '\\'`, `\{{` never opens the list, while a
doubled `\\{{` is a literal backslash followed by a working trigger. Set `escapeDoubling: false` for a
syntax in which any escape right before the trigger makes it plain text. The escape stays in the field for
your parser to read.

An item inserts its `label`. Set `insertText` to insert something else, and `replaceTrigger: true` to
replace the trigger too, in which case the closing token is left out:

```ts
const dispose = attachMentionTrigger(field, popover, [
  { trigger: '{{', closing: '}}', escape: '\\', requireMatches: true,
    items: [{ suggestionId: 'input', label: 'Workflow input', insertText: 'input' }] },
  { trigger: '/', wordStart: true, requireMatches: true,
    items: [{ suggestionId: 'sign', label: 'signature', insertText: 'Kind regards,', replaceTrigger: true }] },
]);
```

Choosing `Workflow input` after `{{wor` gives `{{input}}`; choosing `signature` after `/sig` gives
`Kind regards,`. Each completion is one undo step. The detail of `lr-mention-select` is unchanged: read
the item from `popover.items[event.detail.index]` when you insert the text yourself.

A field without a native text control, such as `lr-rich-text-editor`, connects through
`LyraMentionTextSurface { textBeforeCaret(max: number): string; caretRect(): DOMRect | null;
replaceBeforeCaret(length: number, text: string, lengthAfter?: number): boolean;
textAfterCaret?(max: number): string }`: the binding reads the trigger and query
from the text before a collapsed caret, the popover positions at `caretRect()`, and the completion is
inserted as plain text through `replaceBeforeCaret()`. A surface that implements the optional
`textAfterCaret()` also lets the binding reuse a closing token after the caret, passed as `lengthAfter`. Navigation keys move real focus into the list,
as for a textarea.

The composing text control owns the insertion range. Recheck the live caret and query before applying a selected
suggestion if the user can move the caret while the list stays open.

The `more-results` CSS part exposes the additional-results message.

Suggestion listboxes follow the [shared surface treatment](../shared/styles-and-tokens.md);
the caller-owned message field retains its fill.

A caret-anchored, keyboard-navigable popover for `@`-mention and `/`-slash-command autocomplete
inside a plain-text `<textarea>`/`<input>` the host owns. First-party invention (no Web Awesome
equivalent). A textarea keeps its native textbox semantics while open and, after a consumed
navigation key, `focusActiveOption()` moves real focus to the active option in the shadow listbox.
A single-line text input retains its active-descendant element-reference route; only that route
uses `syncActiveDescendant()`, which returns `false` for a textarea.
Textarea ARIA/AOM values are restored on close, anchor replacement, disconnect, or adoption; a
cross-root string IDREF is never left behind. Later localized result-count and active-position
changes are announced once through the shared polite region; opening markup and unchanged state are
silent.

Forward native input keydown events to `handleKeyDown()` as usual. Events with `isComposing` or
legacy `keyCode === 229` return false without preventing default, moving the active suggestion,
selecting, or closing the popover. Removing `query` restores `''`, the unfiltered behavior.

**Properties:**

- `anchor?: HTMLElement` (attribute: false) — the element to position the popup relative to. A
  plain `<textarea>` or single-line text `<input type="text"|"search">` gets caret-precise
  positioning; any other element anchors the whole popup under that element's own box.
- `items: readonly Readonly<LyraMentionItem>[] = []` (attribute: false) — the full candidate set,
  pre-`query`-filtering. Assignment admits the first 10,000 array positions into a shallow frozen
  snapshot; `items` readback exposes that admitted prefix. Additional input is omitted with a
  localized notice in `part="limit"`. Runtime rows without a string
  `label` remain in that diagnostic snapshot but are omitted from filtering/rendering before the
  built-in or custom predicate runs, so one malformed provider row cannot take down valid siblings.
  An entry's `disabled` marks that row non-actionable: `aria-disabled="true"` replaces its
  selected/active affordances, activating it (click, or Enter/Tab while highlighted) commits
  nothing and emits no `lr-mention-select`, and ArrowDown/ArrowUp highlighting -- including the
  default pre-highlighted first row -- steps past it instead of landing on it. Omitted or `false`
  renders the row normally.
- `query: string = ''` — the text typed since the trigger character; drives the built-in filtering
  (see `filter`).
- `open: boolean = false` (reflected)
- `filter: LyraMentionFilter | null = null` (attribute: false) — overrides the built-in
  case-insensitive `label`/`description` substring match entirely. Replacing `items` refreshes
  candidate search text; an explicit `requestUpdate()` refreshes a filter whose closure changed.
- `emptyText?: string` (attribute `empty-text`) — `undefined` uses localized `noMatches`; every
  supplied string, including `''` and `'No matches'`, is caller-owned
- `label?: string` — accessible name for the `role="listbox"` popup. `undefined` or a whitespace-only string uses localized
  `mentionSuggestions`; every other supplied string, including `''` and `'Suggestions'`, is
  caller-owned. A host-level plain `aria-label` attribute on `<lr-mention-popover>` itself takes
  priority over this property when present (checked via a plain `getAttribute()` read, not a
  reactive property) — matches the same fallback on `<lr-combobox>`/`<lr-table>`.
- `filteredItems: readonly Readonly<LyraMentionItem>[]` — read-only getter; label-valid `items`
  filtered by `query` via `filter` (or the built-in default). An empty `query` skips the query
  predicate but still omits malformed-label rows. This getter retains every match; the popup
  renders and navigates the first 50, then adds a localized count of remaining matches as a disabled,
  non-selectable option row (`role="option"`, `aria-disabled="true"`) that also describes the listbox. This visible-match limit is separate from source admission. Closed
  popups contain no suggestion rows after their exit transition settles.
- `activeDescendantId: string | null` — read-only getter; the `id` of the currently-highlighted
  internal row, or `null` while closed or when `filteredItems` is empty. Useful for diagnostics and
  same-tree consumers; do not copy it to an external control as a string IDREF.
- `activeDescendantElement: HTMLElement | null` — read-only getter; the highlighted shadow option
  for the platform's element-reference ARIA API.
- `listboxId: string` — read-only getter; the internal `id` of the `role="listbox"` element. Like
  `activeDescendantId`, it cannot form a cross-shadow string IDREF from a host input.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  shows the open listbox in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in. No DOM node moves; it leaves the top
  layer once it settles closed, applies live while open, and without Popover API support keeps its
  ordinary `z-index`. The listbox
  stacks at an enclosing overlay's `--lr-overlay-stack-index`, falling back to `--lr-layer-dropdown`.

**Methods:**

- `handleKeyDown(e: KeyboardEvent): boolean` — the host's own text-control `keydown` handler calls
  this while the popover is open. Handles `ArrowDown`/`ArrowUp` (moves the highlight),
  `Home`/`End` (first/last row, only once `focusActiveOption()` has moved focus into the list, so the
  text control keeps its caret keys) and
  `Enter`/`Tab` (commits the highlighted row) — both pairs return `false` with no
  `preventDefault()` when `filteredItems` is empty, letting the keystroke fall through to the
  host's own control unchanged. `Escape` closes with no selection. Returns `true` whenever the key
  was intercepted and `false` for keys the method does not recognize.
- `syncActiveDescendant(control: HTMLElement): boolean` — applies
  `ariaActiveDescendantElement` only for a retained single-line input route. For a textarea it
  returns `false` without mutating `aria-activedescendant`; the managed textarea session clears that
  value separately.
- `focusActiveOption(options?: LyraMentionFocusOptions): Promise<boolean>` — same-tree fallback
  after a consumed navigation key when `syncActiveDescendant()` returns `false`. Focuses the active
  option, lets the popover handle subsequent navigation, and restores focus to `anchor` when the
  popover closes. Pass `ownsFocus: () => boolean` when the caller has its own suggestion-session
  generation/disabled/focus-exit state; the predicate is rechecked immediately before transfer and
  during later fallback navigation. Close, candidate/query/filter/anchor replacement,
  disconnect/adoption, a newer transfer, or failed ownership resolves `false` without moving focus.

**Exported types:** `LyraMentionItem { suggestionId: string; label: string; description?: string;
icon?: string; disabled?: boolean; insertText?: string; replaceTrigger?: boolean }`; `LyraMentionFilter = (item: LyraMentionItem, query: string) => boolean`;
`LyraMentionFocusOptions { ownsFocus?: () => boolean }`;
`LyraMentionSelectDetail { suggestionId: string; index: number; label: string }`.

**Events:** `lr-mention-select` (`detail: LyraMentionSelectDetail`; `index` is the occurrence in
the assigned `items` collection before filtering and disambiguates repeated `suggestionId` values),
`lr-mention-close` (no detail payload —
`this.emit('lr-mention-close')` is called with no second argument, so `event.detail` is `null`,
not `undefined`; fires on Escape, on a popup that cannot be positioned against its anchor, or on any
other `open: true -> false` transition, but never for the
close that immediately follows a `lr-mention-select` commit, and never for markup that simply
renders `open="false"` on first paint)

**Slots:** none.

**CSS parts:** `listbox`, `option`, `option-icon` (when `icon` is set), `option-label`,
`option-description` (when `description` is set), `empty`, `more-results` (the localized count
shown when more suggestions match than the list renders), and `limit` (localized disabled option
row rendered inside the open listbox when source admission omits candidates).

**Themeable custom properties:** `--lr-mention-popover-option-active-bg` (default
`var(--lr-color-brand-quiet)`) — background of the hovered or `[data-active]`
(keyboard-highlighted) suggestion row. Component-scoped indirection over the shared
`--lr-color-brand-quiet` token, so a consumer can retheme just this highlighted/active row without
repainting every other component that reuses the same shared token.
`--lr-mention-popover-option-disabled-opacity` (default `var(--lr-opacity-disabled)`) — opacity of a row whose `items`
entry sets `disabled`. `--lr-mention-popover-option-active-color` (default `var(--lr-color-brand)`)
— text color of the `aria-selected="true"` (keyboard-highlighted) suggestion row, independent of
`--lr-mention-popover-option-active-bg`: the same component-scoped indirection over
`--lr-color-brand`, applied to the row's own sibling text-color rule. Plus shared tokens —
`--lr-space-xs`/`-s`/`-m` (popup padding,
row padding/gap), `--lr-radius`
(row corners — the popup's own corner is the overlay family's, below),
`--lr-transition-fast` (open/close
transition), `--lr-transition-interactive` (row paint),
`--lr-color-text-quiet`/`--lr-color-text` (description text, full-contrast on the active
row), and `--lr-popover-viewport-clamp` (default `92vw`) — the shared narrow-viewport ceiling the
popup's max-inline-size is `min()`ed against, alongside its own `24rem` cap and the positioner's
available space. See `lr-tour` for the shared-clamp note.

The popup is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.
The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: the listbox completes the
value of the text field it is bound to and keeps that field's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` — the popup reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when it is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on
`<lr-mention-popover>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset mention popover beneath it.

**Optional peer deps:** none.

```html
<textarea id="composer"></textarea>
<lr-mention-popover
  id="mentions"
  label="People"
  empty-text="No matches"
></lr-mention-popover>
<script type="module">
  const textarea = document.getElementById("composer");
  const popover = document.getElementById("mentions");
  let suggestionGeneration = 0;

  textarea.addEventListener("keydown", (e) => {
    if (popover.open && popover.handleKeyDown(e)) {
      if (
        !popover.syncActiveDescendant(textarea) &&
        (e.key === "ArrowDown" || e.key === "ArrowUp")
      ) {
        const generation = suggestionGeneration;
        void popover.focusActiveOption({
          ownsFocus: () =>
            generation === suggestionGeneration &&
            (document.activeElement === textarea ||
              document.activeElement === popover),
        });
      }
      return;
    }
  });
  textarea.addEventListener("input", () => {
    suggestionGeneration += 1;
    popover.anchor = textarea;
    popover.items = [
      {
        suggestionId: "ada",
        label: "Ada Lovelace",
        description: "Engineering",
        icon: "👩‍💻",
      },
      {
        suggestionId: "grace",
        label: "Grace Hopper",
        description: "Engineering",
      },
    ];
    popover.query = "a"; // detected since the trigger character
    popover.open = true;
    popover.updateComplete.then(() => popover.syncActiveDescendant(textarea));
  });
  textarea.addEventListener("blur", (event) => {
    if (event.relatedTarget !== popover) {
      suggestionGeneration += 1;
      popover.open = false;
    }
  });

  popover.addEventListener("lr-mention-select", (e) => {
    // splice `${e.detail.label}` into the textarea at the trigger offset
  });
</script>
```

For manual integration, detect a mention/command trigger in the host's
own `input` handling, set `anchor`/`items`/`query` and flip `open = true`, and forward every
`keydown` through `handleKeyDown()` while open. Anchor relationship and active-descendant syncing
are automatic; if an explicit `syncActiveDescendant()` check returns `false`, call
`focusActiveOption()` after the first consumed ArrowUp/ArrowDown so the fallback owns navigation
from then on. Setting `open = false` whenever the
query stops looking like an active mention context (a space typed, the trigger deleted, the input
blurred, …) is also the host's job — `lr-mention-close` fires automatically from that.

Positioning measures exactly where the caret currently paints via a hidden-mirror-element technique
(`caretClientRect()`) and positions against that single point with the shared anchored positioner, so the popup tracks the caret rather than sitting under the whole textarea. Re-measures
automatically only on an `anchor` or `query` change while open (a keystroke moves the caret, so a
fresh `query` is the proxy for "the caret may have moved").

**Known gotchas:**

- a host-level `aria-label` attribute on `<lr-mention-popover>` takes priority over `label`
  (and its localized default) when resolving `[part="listbox"]`'s accessible name. Matches the same fallback on `<lr-combobox>`/`<lr-table>`.
- Never copy `activeDescendantId` or `listboxId` onto a document-owned control as a string ARIA
  IDREF; shadow-root IDs are outside that control's tree scope. Use `syncActiveDescendant()` and its
  `focusActiveOption()` fallback.
- The popover opens pre-highlighted on the top match (index 0), unlike `<lr-combobox>`'s own
  listbox which opens with nothing highlighted (`-1`) — a bare Enter right after opening commits
  immediately.
- Caret-precise positioning only applies to a plain `<textarea>`, a single-line text
  `<input type="text"|"search">` or an element with a `caretRect()` method; any other `anchor` element, or a text control whose caret rect
  can't be measured (e.g. `display: none`), silently falls back to whole-element anchoring against
  `anchor` itself.
- A caret that moves for a reason other than typing (e.g. a mouse click elsewhere in the text while
  the popover happens to still be open) is not separately tracked — force a re-measure by toggling
  `open` or reassigning `anchor`.
- Changing `query`, `filter`, or the candidate data resets the highlight to the first match
  before the next key is handled. You can press an arrow key as soon as the list opens.
  Replacing `anchor` alone or supplying the same candidates in a new array keeps the highlight.
  Rows must be in the same order with the same own fields and shallow values, including custom
  filter data. Nested objects compare by reference. If
  fallback focus currently lives in the listbox and filtering removes every option, closing,
  emptying, or disconnecting the popover returns focus to the connected anchor before removing the
  active option.
- There's no persisted "selection" the way `<lr-combobox>`'s own listbox has one — a mention is
  either committed (closing the popover) or dismissed with nothing chosen. `aria-selected="true"`
  here marks whichever row is currently _active_ (what Enter/Tab would commit right now, per the
  WAI-ARIA combobox-with-list-autocomplete pattern), not a separate persisted value.

---
