<!-- GENERATED from llms/forms/lr-rich-text-editor.md -->

# `lr-rich-text-editor`

- **Import** `import '@aceshooting/lyra-ui/components/lr-rich-text-editor.js';` (stable alias, registers tag)
- **Class** `LyraRichTextEditor`, unregistered from `@aceshooting/lyra-ui/components/forms/rich-text-editor/rich-text-editor.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `37.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `inputRules` / `input-rules` since `unreleased`; use property `without-input-rules`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** `dompurify`, `prosemirror-commands`, `prosemirror-history`, `prosemirror-inputrules`, `prosemirror-keymap`, `prosemirror-model`, `prosemirror-schema-list`, `prosemirror-state`, `prosemirror-view` — see `llms/peers.md`
- **Themeable via** 19 parts, 46 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-rich-text-editor`

A form-associated WYSIWYG field whose value is a sanitized, semantic HTML fragment: the
rich counterpart of `<lr-textarea>` and `<lr-markdown-editor>` for comments, descriptions and short
documents. It is not a document editor: colours, fonts, alignment and embeds are out of scope,
and its value never carries a `style` attribute. Semantic task lists (`task-list`) and tables (`table`)
are opt-in. For DOCX documents use `lr-docx-editor` from `@aceshooting/lyra-docs`.

**Optional peers.** Editing runs on ProseMirror, loaded on first connection: install
`prosemirror-model`, `prosemirror-state`, `prosemirror-view`, `prosemirror-commands`,
`prosemirror-history`, `prosemirror-keymap`, `prosemirror-inputrules`, `prosemirror-schema-list` and
`dompurify`. Pages that never render the editor load none of them. While they load the field matches
`:state(loading)`. If any is missing it fails closed: it shows the value as plain text with a
localized notice, matches `:state(unavailable)`, fires `lr-editor-error`, announces once, and still
submits the value unchanged; removing and adding the element again starts a new attempt. There is no unsanitized editing mode.

**Value.** The canonical HTML the editor serializes, using only `p`, `h1`–`h6`, `blockquote`, `ul`,
`ol`, `li`, `pre`, `code`, `hr`, `br`, `img`, `strong`, `em`, `u`, `s`, `a` and the attributes `href`,
`target`, `rel`, `start`, `src` and `alt` (plus `ul[data-type="task-list"]` and `li[data-checked]` when
`task-list` is set, and `table`, `tbody`, `tr`, `th`, `td` with `colspan`/`rowspan` when `table` is
set). An empty document is `''`. Every `value` write, paste, drop
and `insertContent(..., { as: 'html' })` is sanitized, parsed into the content model and serialized
again, so `editor.value = x; editor.value === x` does not always hold (`<b>` becomes `<strong>`, an
`h1` outside `heading-levels` moves to the nearest offered level, and a `<div>` or another block outside
this list becomes a paragraph). A write that changes the content
clears undo history; writing the current value back keeps the caret, selection and history, so a
controlled binding may echo every `input`. Neither fires `input` or `change`. The view gives each block
`dir="auto"`; the value does not, so render it with `dir="auto"` or `unicode-bidi: plaintext` per block. Render the value through a
sanitizer of your own (for example `<lr-markdown>` or DOMPurify) wherever it is displayed; never trust
a stored value.

**Attributes:**

| Attribute | Default | Description |
| --- | --- | --- |
| `name`, `value`, `required`, `disabled` | | Form participation, as for `<lr-textarea>`. `value` is the initial and reset value. |
| `rows` | `6` | Minimum block size of the content, in lines. |
| `resize` | `'auto'` | `'auto'` grows with the content up to `--lr-rich-text-editor-max-block-size`; `'vertical'` adds a resize handle; `'none'` keeps the size. |
| `actions` | `'heading bold italic underline link quote bulleted-list numbered-list code clear-formatting undo redo'` | Toolbar actions in display order. Also available: `strikethrough`, `code-block`, `horizontal-rule`, plus `task-list` (when `task-list` is set) and `table` (when `table` is set). When `actions` is at its default, setting `task-list` or `table` adds its toolbar button automatically. An empty list hides the toolbar. |
| `task-list` | `false` | Opt-in semantic task lists (`<ul data-type="task-list"><li data-checked="true\|false">`), checkbox toggle, `[ ] ` / `[x] ` input rules, `Mod+Enter` item toggle, and `task-list` toolbar action. |
| `table` | `false` | Opt-in semantic tables (`<table><tbody><tr><th>/<td>`), `Tab`/`Shift+Tab` cell navigation (appending a row at the last cell), and `table` insert/row/column/header/delete operations. A merged cell across an added or deleted row or column grows or shrinks and keeps its text. |
| `heading-levels` | `'2 3'` | Levels the heading action cycles through after a paragraph. |
| `placeholder` | `''` | Shown while empty; the accessible-name fallback without a label. |
| `readonly` | `false` | Content stays focusable, selectable and submitted; the toolbar hides and validation is barred. |
| `label`, `hint`, `error-text`, `label-display`, `label-placement`, `with-label`, `with-hint` | | Form chrome, as for `<lr-select>` (`label-placement` defaults to `'top'`). |
| `minlength`, `maxlength` | | Limits on the plain text from `getText()` (`tooShort`/`tooLong`, using localized `inputTooShort`/`inputTooLong` messages). An image alone satisfies `required`. |
| `images` | `'none'` | `'remote'` keeps images whose source is an absolute `https:` URL; `data:` and `blob:` never pass. Pasted and dropped files are never inserted. |
| `link-target` | `''` | `'_blank'` gives every link `target="_blank"`. |
| `link-rel` | `''` | Author `rel` tokens; `opener` is stripped and `noopener noreferrer` is always added while a target is set. |
| `link-schemes` | unset (`https http mailto relative`) | Link schemes to admit; other links lose their `href`. |
| `without-input-rules` | `false` | Disables Markdown-style prefix conversion (`# `–`###### `, `> `, `- `, `1. `, three backticks) at the start of a paragraph. Deprecated inverse alias: `input-rules` (`inputRules: boolean = true`). |
| `spellcheck`, `autocapitalize`, `autocorrect`, `autofocus` | | Forwarded to the content. |
| `aria-label` | | Accessible name of the content; wins over the label (property `accessibleLabel`). |
| `custom-error` | | Reflected consumer validation message (property `customError`), as for `<lr-textarea>`. |

Property names for the dashed attributes: `headingLevels`, `labelDisplay`, `labelPlacement`, `errorText`, `withLabel`,
`withHint`, `linkTarget`, `linkRel`, `linkSchemes`, `withoutInputRules` (deprecated inverse alias `inputRules`), `taskList`, `accessibleLabel`, `customError`.
`defaultValue` is the reset value (the `value` attribute).

`appearance`, `size`, `pill`, a character count and `debounce` are not offered.

**Keyboard.** `Mod` is Ctrl, or Command on Apple platforms. Bold `Mod+B`, italic `Mod+I`, underline
`Mod+U`, strikethrough `Mod+Shift+X`, code `Mod+E`, link `Mod+K`, quote `Mod+Shift+.`, bulleted list
`Mod+Shift+8`, numbered list `Mod+Shift+7`, task list `Mod+Shift+9` (when `task-list` is set), code block `Mod+Alt+C`, clear formatting `Mod+\`, undo
`Mod+Z`, redo `Mod+Shift+Z` (also `Ctrl+Y` outside Apple platforms). Chords act only for offered
actions, except undo and redo. `Shift+Enter` inserts a line break; `Mod+Enter` toggles the active
task item's checked state when `task-list` is set; `Tab`/`Shift+Tab` indent and
outdent inside a list or task item, move between table cells when `table` is set (appending a row at
the end of a table), and otherwise move focus as usual; `Alt+F10` moves focus to the toolbar.
The toolbar is one tab stop; arrow keys (mirrored right-to-left), Home and End move between its
buttons and any buttons slotted into `toolbar-start`/`toolbar-end`. Disabling, hiding or enabling a
slotted item moves the tab stop with it. Links never navigate on click;
`Mod+click` opens one in a new tab without an opener.

**Methods:** `applyFormat(action, { level?, href?, rows?, columns?, headerRow?, operation? })` (returns whether it edited; dispatches a
cancelable `beforeinput` first; `link` without `href` opens the inline link editor; `table` accepts
`operation`: `'insert' | 'add-row-before' | 'add-row-after' | 'delete-row' | 'add-column-before' | 'add-column-after' | 'delete-column' | 'toggle-header-row' | 'delete-table'`),
`isFormatActive(action)`, `canApplyFormat(action, options?)`, `insertContent(content, { as?: 'text' | 'html' })`,
`getText()`, `undo()`, `redo()`, `select()`, `selectionRect()`, `textBeforeCaret(max)`, `textAfterCaret(max)`, `caretRect()`,
`replaceBeforeCaret(length, text, lengthAfter?)`, `focus()`, `blur()`, `click()`, plus `checkValidity()`,
`reportValidity()`, `setCustomValidity()`, `resetValidity()` and `getForm()`. `editorReady` resolves `true` once the engine runs (also while `readonly` or `disabled`: check those yourself), or `false`
when it failed closed or the editor was disconnected first (reconnecting starts a new promise).

**Events:** `input` and `change` (native-style; `change` on blur after an edit) with the
`lr-input`/`lr-change` aliases (`detail: { value }`), `lr-invalid`, `lr-selection-change`
(`detail: { text, empty, active }`), `lr-paste` (`detail: { text, html, files }`; cancel it to insert
the content yourself with `insertContent()`, which splits plain text into paragraphs at its line breaks; several line breaks in a row count as one, and the first line keeps the kind of block it is inserted into, such as a heading; code keeps every line break), `lr-content-filtered` (`detail: { source, removed }`,
`source` is `'paste'`, `'drop'`, `'value'` or `'insert'`; for a paste, drop or insertion it fires before
that edit's `input`), `lr-editor-error` (`detail: { error }`),
`focus` and `blur`.

**Slots:** `label`, `hint`, `error`, `toolbar-start`, `toolbar-end`.

**CSS parts:** `form-control`, `form-control-label`, `label`, `base`, `header`, `toolbar`,
`formatting`, `toolbar-button` (+ `toolbar-button-<action>`, `toolbar-button-pressed`), `toolbar-icon`
(the glyph wrapper, mirrored under RTL for undo, redo, quote and bulleted list), `body`,
`content`, `link-editor`, `link-input`, `link-apply`, `link-remove`, `fallback`, `fallback-notice`,
`hint`, `error`.

**Custom states:** `blank`, `disabled`, `required`, `optional`, `valid`, `invalid`, `user-valid`,
`user-invalid`, `readonly`, `loading`, `unavailable`.

**Tokens:** `--lr-rich-text-editor-fill`, `--lr-rich-text-editor-border-color`,
`--lr-rich-text-editor-hover-border-color`, `--lr-rich-text-editor-focus-border-color`,
`--lr-rich-text-editor-radius`, `--lr-rich-text-editor-padding`, `--lr-rich-text-editor-font-family`,
`--lr-rich-text-editor-font-size`, `--lr-rich-text-editor-line-height`,
`--lr-rich-text-editor-max-block-size`, `--lr-rich-text-editor-placeholder-color`,
`--lr-rich-text-editor-toolbar-fill`, `--lr-rich-text-editor-toolbar-gap`,
`--lr-rich-text-editor-button-pressed-bg`, `--lr-rich-text-editor-button-pressed-color`,
`--lr-rich-text-editor-link-color`, `--lr-rich-text-editor-code-fill` and
`--lr-rich-text-editor-quote-border-color`. Formatting buttons follow the shared
`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border` and
`--lr-icon-button-radius`. The label and field chrome follow `--lr-form-control-height`,
`--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`,
`--lr-form-control-label-collapse-inline-size`,
`--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height`,
`--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`,
`--lr-form-control-radius`, `--lr-form-control-focus-shadow`, `--lr-form-control-transition`,
`--lr-form-control-invalid-border-color`, `--lr-form-control-touch-font-size-min`,
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset`.

**Composition.** Pair `lr-selection-change`, `selectionRect()` and `applyFormat()` with
`<lr-selection-toolbar>` for a floating toolbar. For mentions, pass the editor itself to
`attachMentionTrigger()`: it implements `LyraMentionTextSurface` (`textBeforeCaret(max)` and
`textAfterCaret(max)`, which are `''` while a range is selected, `caretRect()` and
`replaceBeforeCaret(length, text, lengthAfter?)`), so
`<lr-mention-popover>` opens at the caret, ArrowUp/ArrowDown move focus into its list, Enter or Tab
inserts the chosen label, or its `insertText`, after the trigger as plain text in one undoable edit, and Escape closes it.
Those keys never reach the editor's own handlers while the popover consumes them. Server rendering
emits the label, hint and frame with a busy, non-editable content region; the value renders once
the editor mounts.

```ts
import { attachMentionTrigger } from '@aceshooting/lyra-ui/components/lr-mention-popover.js';

const dispose = attachMentionTrigger(editor, popover, {
  trigger: '@',
  items: [{ suggestionId: 'ada', label: 'Ada' }],
});
```

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-rich-text-editor.js';
</script>

<form>
  <lr-rich-text-editor name="notes" label="Release notes" required maxlength="2000"
    link-target="_blank" value="<p>The <strong>importer</strong> now keeps links.</p>"></lr-rich-text-editor>
</form>
```

Import `@aceshooting/lyra-ui/components/lr-rich-text-editor.js`.
