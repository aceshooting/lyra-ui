<!-- GENERATED from llms/forms/lr-code-editor.md -->

# `lr-code-editor`

- **Import** `import '@aceshooting/lyra-ui/components/lr-code-editor.js';` (stable alias, registers tag)
- **Class** `LyraCodeEditor`, unregistered from `@aceshooting/lyra-ui/components/forms/code-editor/code-editor.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 20 parts, 37 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `editor`: `--lr-code-editor-radius`, `--lr-theme-scrollbar-width`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-code-editor`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Long translated form chrome wraps within the host, while long source stays reachable through the
editor's internal scroll extent instead of widening the page. The `Narrow RTL long content
(320px)` story covers both boundaries together.

`form.reset()` restores the default value and pristine interaction feedback. Required and custom
validity constraints remain; a required-empty editor is still invalid. Removing `label`, `hint`, or
`error-text` omits that content; the property then reads `''`.

Host `aria-describedby` references resolve in the host root onto the native textarea before its
local error/hint guidance. Target replacement, removal, reinsertion, unresolved IDs, reconnect, and
adoption keep that relationship current.

Dependency-free, form-associated multiline code editor built around a native textarea, with an
optional line-number gutter. Syntax highlighting is opt-in through `syntax-highlighting`;
without it `language` is metadata only and the optional `shiki` peer is never requested.

**Syntax highlighting (opt-in).** `syntax-highlighting` plus a `language` paints tokens from the
optional `shiki` peer on an `aria-hidden` layer behind the native textarea, whose own text becomes
transparent while the caret and selected text stay visible. The textarea stays the only editing,
focus and accessibility surface, so caret movement, selection, input methods, spellcheck and native
Undo/Redo behave exactly as without highlighting. Each edit is re-highlighted in the same update.
Grammars resolve from `languages` (pre-imported grammars) or `languageLoaders` (lazy loaders) when
either holds the language, which never reaches the peer's full language table; any other id
(`sql`, `json`, `yaml`, ...) loads from the peer's bundled set on first use. The highlighting code
itself is a lazily imported chunk, so an editor without `syntax-highlighting` carries none of it.
The editor falls back to the plain textarea, with no error state, when the peer is not installed
or fails to load, the language has no grammar, or the source exceeds 8,192 UTF-16 code units
(highlighting returns once it is back under the ceiling). Highlighting code that failed to load is
tried again on the next focus or reconnect. Token colors follow the GitHub light
theme and switch to its dark theme when the resolved `--lr-color-text`/`--lr-color-surface` palette
is dark. Under `forced-colors` the layer is hidden and the textarea paints system colors. While
highlighting, kerning and ligatures are disabled on the text layers so every glyph advance matches.
A consumer `::part(textarea)` `color` rule outranks the transparent text and shows both layers.

```html
<lr-code-editor label="Query" language="sql" syntax-highlighting></lr-code-editor>
<script type="module">
  import sql from 'shiki/langs/sql.mjs';
  // Optional: pin the grammar instead of shiki's dynamic language table.
  document.querySelector('lr-code-editor').languages = { sql };
</script>
```

Code and its caret measurements use left-to-right base direction. The surrounding frame and
gutter placement follow the application direction.

`appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`,
`'plain'` or `'accent'`, painting the editor frame exactly like `lr-input`'s `appearance`. The
property and the attribute are equivalent: `el.appearance = 'filled'` repaints the editor frame.

**Properties:**

- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — `'hidden'` removes the label visually while it stays the accessible name; hint, error and required semantics are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `'start'` puts the label in an inline-start column with hint and error under the field (see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement)).
- `language: string = ''` — reflected on the host and projected onto the `editor` part as
  `data-language`; a styling/metadata hook, and the grammar id while `syntax-highlighting` is set.
  A `null`/`undefined` write means no language and renders plain text. Moving the editor into a
  differently themed subtree re-resolves the highlight palette
- `syntaxHighlighting: boolean = false` (attribute `syntax-highlighting`, reflected) — paints
  `language` tokens through the optional `shiki` peer behind the native textarea; unset renders
  and loads nothing extra
- `languages?: Record<string, ShikiLanguageInput>` (property only) — pre-imported grammars by
  language id (for example `{ sql }` from `shiki/langs/sql.mjs`), used through a fine-grained
  highlighter instead of the peer's full table. Assign a new object after changing entries.
- `languageLoaders?: Record<string, ShikiLanguageLoader>` (property only) — lazy grammar loaders,
  run only when their language is requested; concrete `languages` entries win on duplicate keys
- `withoutLineNumbers: boolean = false` (attribute `without-line-numbers`, reflected) — omits the
  `gutter` part, which otherwise renders one row per `\n`-separated line.
- `diagnostics: readonly CodeEditorDiagnostic[] = []` (property only) — line-scoped diagnostics
  (`{ line: number, severity: 'error' | 'warning' | 'info', message: string }`, 1-based `line`)
  rendered as gutter severity markers (distinct shapes for error, warning, and info under both
  standard and `forced-colors` palettes) and an accessible list (`part="diagnostics"`) wired into
  the textarea's `aria-describedby`. Entries whose `line` is not a whole number from 1 up,
  unsupported severities, or blank messages are ignored; an entry past the last line stays in the
  list and has no gutter marker. Reassigning the same array reference after mutating it in place is ignored;
  assign a new array to update diagnostics. The list shows the first 50; a last row
  (`diagnostics-limit`) says so when there are more.
- `tabSize: number = 2` (attribute `tab-size`) — spaces inserted per Tab press and the tab width
  shared by the native textarea and text measurement. Explicit property/attribute assignment wins
  over `--lr-code-editor-tab-size`; otherwise the token controls the rendered tab width. Sanitized
  on assignment to a finite integer clamped to `1..16`, so a `NaN`/`Infinity` value can neither
  empty the insert nor throw out of `String.repeat()`.
  Tab indents the selected lines and preserves the selection within `maxlength`. Native Undo and Redo treat the indentation as one edit.
- `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute `error-text`),
  `placeholder: string = ''`
- `readonly: boolean = false` (reflected) — also disables Tab indentation. The attribute,
  validity and the textarea's `aria-invalid` follow the write itself, like `minlength`/`maxlength`
  writes, whose `tooShort`/`tooLong` validity updates synchronously
- `rows: number = 4`, `cols: number = 20`, `minlength?: number`, `maxlength?: number` — native
  textarea geometry and code-unit length constraints. `rows` and `cols` are sanitized to finite
  integers of at least `1`; a `cols` change re-serializes a `wrap="hard"` submission immediately. Programmatic/restored values receive the
  same supplemental length validity as user edits.
- `resize: 'none' | 'both' | 'horizontal' | 'vertical' | 'auto' = 'both'` (reflected) — written as the
  textarea's inline `resize`; `auto` grows the owned surface to its content without a manual drag
  handle. A consumer `max-block-size` on the `textarea` part caps that growth and restores vertical
  scrolling; changing away from `auto` clears its inline block-size and overflow state. An invalid
  runtime value falls back to `'both'`
- `size: LyraSize = 'm'` (reflected) — visual size on the shared control ladder, the same scale as
  `lr-textarea`/`lr-input`/`lr-select`, accepting both spellings of every tier (`2xs`/`xs`/`s`/`m`/
  `l`/`xl` and `small`/`medium`/`large`). Governs the gutter's and textarea's padding and font size,
  plus the editor frame's minimum block size.
- `wrap: 'off' | 'soft' | 'hard' = 'off'` — native textarea wrapping. `'off'` (the default) makes
  the `editor` part the single horizontal scroll viewport. Soft/hard text wraps within the editor
  allocation, with the caret and logical line-number gutter following the wrapped lines as the
  allocation changes; the editor frame owns scrolling. `hard` uses the owner realm's native
  textarea serializer, so FormData receives platform-equivalent `cols` wrapping while the live
  `value` remains unwrapped.
- `spellcheck: boolean = false` — off by default for code, and parsed ASCII case-insensitively
  so `spellcheck="false"` really is `false` and `spellcheck="TRUE"` is `true`
- `autofocus: boolean = false`, `title: string = ''`, `autocomplete: string = ''`,
  `inputMode`/`inputmode: string = ''`, `enterKeyHint`/`enterkeyhint: string = ''`,
  `autocapitalize: string = 'off'`, and `autocorrect: boolean = false` (attribute vocabulary
  `on`/`off`; boolean and string writes normalize through the shared native converter; removing
  the attribute or writing `null` restores the `false` default)
- `accessibleLabel: string = ''` (attribute `aria-label`) — an explicitly empty attribute clears the name. Whitespace alone falls back to the visible label or localized
  `codeEditorLabel` fallback on the internal textarea
- The shared form surface adds `value`, `defaultValue`, `customError` (`custom-error`), `name`,
  `disabled`, `required`, `form`, `getForm()`, `checkValidity()`, `reportValidity()`, and
  `setCustomValidity()` / `resetValidity()`. The latter clears only consumer custom validity and
  restores current intrinsic constraints; it does not change the value/default or prior
  interaction state.

**Methods:** `focus(options?)`, `blur()`, `select()`, `setSelectionRange(start, end, direction?)`,
`setRangeText(replacement, start?, end?, selectMode?)` (writes the result back into `value` without
emitting an event; omitting `start` or `end` replaces the current selection, like the native
one-argument form), and `scrollPosition()` / `scrollPosition({top?,left?})`. The `input` getter
returns the owned native textarea after render. `selectionStart`, `selectionEnd`, and
`selectionDirection` use native nullable sentinels before that surface exists.
`scrollPosition()` reads or writes `[part="editor"]`'s top/left offsets: the gutter and caret share
that single scroll owner rather than a private textarea scroll position. The one exception is a
consumer `max-block-size` on the `textarea` part under `resize="auto"`: the capped textarea then
scrolls its own overflow, which `scrollPosition()` does not read or write.
The native textarea receives the actual `required` state. Its `aria-invalid` is true whenever
visible property/slotted error chrome exists, or after interaction (an edit, a blur,
`reportValidity()` or a submission attempt) while validity fails and the editor is neither disabled
nor readonly; showing error chrome alone does not mutate `ElementInternals` validity.

**Events:** exactly one realm-correct native `input`, `change`, `focus`, and `blur` is relayed from
the internal textarea; native payload such as `InputEvent.inputType` and
`FocusEvent.relatedTarget` is preserved. Typed `lr-input`/`lr-change` aliases carry
`detail: { value }`. `lr-invalid`
(no detail) fires once when validity fails.

**Slots:** `label`, `hint`, `error`.

**CSS parts:** `form-control`, `label` / `form-control-label` (both tokens sit on the same `<label>`
element — `label` is the historical name, `form-control-label` the one every other form component
in this family uses), `editor` (the bordered frame and the single scroll viewport), `gutter` (line
numbers, `aria-hidden`, omitted while `withoutLineNumbers`), `diagnostic-marker` /
`diagnostic-marker-error` / `diagnostic-marker-warning` / `diagnostic-marker-info` (gutter
markers), `diagnostics` / `diagnostic` / `diagnostic-error` / `diagnostic-warning` /
`diagnostic-info` / `diagnostic-line` / `diagnostic-message` / `diagnostics-limit` (accessible
diagnostic list),
`textarea`, `hint`, `error`.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
that label element — the one `::after` rule described under [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not
a copy of it, so `--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the element is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-code-editor-min-block-size` (default `--lr-size-8rem`, the
frame's and textarea's height floor), `--lr-code-editor-max-block-size` (default `none`, caps the
editor scroll viewport above its height floor), `--lr-code-editor-padding` (default `--lr-form-control-padding-inline`, the
scalar fallback for the text surfaces and the gutter's block padding), and `--lr-code-editor-font-size`
(default `--lr-form-control-font-size`, the gutter's and textarea's font size) — all three come from the active
`size` tier by default, and assigning one directly overrides that tier's value.
Use `--lr-code-editor-padding-block-start`, `--lr-code-editor-padding-block-end`,
`--lr-code-editor-padding-inline-start`, and `--lr-code-editor-padding-inline-end` to set each edge
of the native textarea and its measuring layer. Unset edges use the scalar padding. The gutter
follows the block edges and keeps its compact inline spacing. Inline start and end follow the
code's left-to-right direction, while the gutter stays at the surrounding frame's inline start.
`--lr-code-editor-font-family` (default `var(--lr-font-mono)`) sets the gutter's, measuring layer's and
textarea's font family together so line numbers keep the text's metrics. Also
`--lr-code-editor-line-height` (default `1.5`, applied to both gutter and textarea so line numbers
stay aligned with their lines).
`--lr-code-editor-tab-size` (default `2`) is read by the `textarea` part's rule and drives both the
rendered tab stops and the number of spaces Tab inserts. Precedence, highest first: an explicitly
assigned `tabSize` (property or `tab-size` attribute) > a host-level `--lr-code-editor-tab-size` >
the `:host` default of `2`. The component writes the token inline on the wrapper shared by the
`textarea` part and its text measurement only while `tabSize` has been assigned, so an untouched `tabSize` leaves your override in charge; removing the
`tab-size` attribute hands control back to the token. A length-valued override (`40px`, `2ch`, …)
still sets the visual tab stops for literal tab characters, but is not reinterpreted as a count of
spaces — the Tab key keeps inserting `tabSize` spaces in that case.
`--lr-code-editor-border` (default `var(--lr-color-border)`) and `--lr-code-editor-fill` (default
`var(--lr-color-surface)`) retint the frame's resting border and background. Setting the fill also
colors the line-number gutter during scrolling.
`--lr-code-editor-gutter-bg` (default: the fill), `--lr-code-editor-gutter-color` (default
`var(--lr-color-text-quiet)`) and `--lr-code-editor-gutter-border-color` (default
`var(--lr-color-border)`) retint the gutter alone without a `::part(gutter)` rule.
`--lr-code-editor-hover-border-color` (default `var(--lr-color-brand)`) and
`--lr-code-editor-invalid-border-color` retint those frame states. The invalid border falls back to
`--lr-form-control-invalid-border-color`, then `--lr-color-danger`.
`--lr-code-editor-radius` (default `var(--lr-form-control-radius)`, from the active `size` tier)
retunes the editor frame's corner radius without a `::part(editor)` rule.
The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow` on
the editor frame once its textarea is focused — one name for every field-shaped control in the
library, so a halo is configured once instead of per component. It is additive: the focus outline
is the accessibility answer to focus and is never replaced by it.
The `editor` scroll frame also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks
(defaults `auto`/`auto`/`auto`) — set any
of them on `:root` or any ancestor for one declaration to retheme every internal scroll container in
the library, including `lr-table`,
`lr-virtual-list`, `lr-scroller`, `lr-carousel`, and `lr-code-block`.

**Known gotchas:**

- Keyboard contract (no keyboard trap, WCAG 2.1.2): Tab inserts one indent unit of spaces at the
  caret (see the tab-width precedence above);
  Shift+Tab and Alt/Ctrl/Meta+Tab are never captured, so reverse focus traversal and browser or
  system shortcuts always work; pressing a bare Escape releases
  the _next_ Tab for forward traversal instead, and any other keypress (or focus leaving the
  editor) re-arms Tab indentation.
- The host gets a `data-invalid` attribute once the field has been interacted with (an edit, a
  blur, `reportValidity()` or a submission attempt) and validity fails while it is neither disabled
  nor readonly, in step with `:state(user-invalid)`; the styles hang the danger border off it.
- Public/default/restored CR and CRLF sequences normalize once to LF, matching the native
  textarea's value, gutter line count, selection offsets and ordinary FormData state.

**Additional API surface:** `click()` activates the internal editing surface.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
