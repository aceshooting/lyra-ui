<!-- GENERATED from llms/forms/lr-markdown-editor.md -->

# `lr-markdown-editor`

- **Import** `import '@aceshooting/lyra-ui/components/lr-markdown-editor.js';` (stable alias, registers tag)
- **Class** `LyraMarkdownEditor`, unregistered from `@aceshooting/lyra-ui/components/forms/markdown-editor/markdown-editor.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `36.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 18 parts, 46 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-markdown-editor`

A lightweight, form-associated Markdown editor between `lr-textarea` and a full document editor. The
source is a native `<textarea>` (input methods, native undo, spellcheck and autofill work as in any
text field); a toolbar and keyboard shortcuts write Markdown syntax into it, and `mode` switches
between the source, a rendered preview and both side by side. Form participation, the
`label`/`hint`/`errorText` chrome, host `aria-label` forwarding and the native passthrough
(`spellcheck`, `autocapitalize`, `autocorrect`, `wrap`, `autofocus`, `minlength`, `maxlength`)
match `lr-textarea`. `appearance`, `size`, `pill`, the character count and
`debounce` are not offered.

`LyraMarkdownEditorMode` accepts `'write' | 'preview' | 'split'`. `LyraMarkdownEditorAction` accepts `'heading' | 'bold' | 'italic' | 'code' | 'link' | 'quote' | 'bulleted-list' | 'numbered-list'`.

The preview is always `lr-markdown` with `html-mode="sanitize"`; there is no trusted mode. The
component entry registers `lr-markdown` on the first preview, so a write-only editor never loads it.
Until it is defined the preview shows the value as plain text. If it cannot be registered or its
optional `marked`/`dompurify` peers are missing, the plain text stays with a localized
`preview-error` notice, and the editor announces the failure once and fires `lr-preview-error`. Events from the internal renderer do not
leave the editor. The renderer receives the editor's message locale and `strings`, and an editor
adopted into another document keeps an already upgraded renderer. Validity and `aria-invalid`
follow `readonly`, `minlength` and `maxlength` changes in the same render.

Toolbar actions (`Mod` is Ctrl, or Command on Apple platforms):

| Action | Shortcut | Markdown |
| --- | --- | --- |
| `heading` | — | toggles `## ` on the selected lines |
| `bold` | `Mod+B` | `**text**` (toggles) |
| `italic` | `Mod+I` | `_text_` (toggles) |
| `code` | `Mod+E` | `` `text` ``, or a fenced block for a multi-line selection |
| `link` | `Mod+K` | `[text](https://)`; a selected URL becomes the destination |
| `quote` | `Mod+Shift+.` | `> ` on the selected lines (toggles) |
| `bulleted-list` | `Mod+Shift+8` | `- ` on the selected lines (toggles) |
| `numbered-list` | `Mod+Shift+7` | `1. `, `2. `, … on the selected lines (toggles) |

Shortcuts are ignored during composition, for a key an earlier listener already handled (an open
`lr-mention-popover`), and while read-only or disabled. The toolbar is one tab stop; arrow keys
(mirrored right-to-left), Home and End move inside it. Formatting buttons are hidden while
`readonly` and in preview mode; the mode switch stays.

Split mode stacks the panes when the editor is narrower than 36rem.

```html
<form>
  <lr-markdown-editor name="body" label="Description" hint="Markdown is supported" required></lr-markdown-editor>
</form>
<lr-markdown-editor mode="split" actions="bold italic link" modes="write split" resize="auto"></lr-markdown-editor>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-markdown-editor.js';
</script>
```

Mentions and a selection toolbar compose through the public surface:

```js
import { attachMentionTrigger } from '@aceshooting/lyra-ui/components/lr-mention-popover.js';
import '@aceshooting/lyra-ui/components/lr-selection-toolbar.js';

const editor = document.querySelector('lr-markdown-editor');
attachMentionTrigger(editor, document.querySelector('lr-mention-popover'), { trigger: '@' });

const toolbar = document.querySelector('lr-selection-toolbar');
editor.addEventListener('lr-selection-change', ({ detail }) => {
  toolbar.text = detail.text;
  toolbar.rect = editor.selectionRect();
  toolbar.open = detail.text !== '';
});
// A slotted action button: <button slot="actions" data-format="bold">Bold</button>
toolbar.addEventListener('click', (event) => {
  const action = event.target.closest('[data-format]')?.dataset.format;
  if (action) editor.applyFormat(action);
});
```

### Properties

| Property | Attribute | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `value` | `value` | `string` | `''` | The Markdown source. |
| `mode` | `mode` | `'write' \| 'preview' \| 'split'` | `'write'` | Shown surfaces; reflected. An unknown value renders as `'write'`. |
| `actions` | `actions` | `string` | `'heading bold italic code link quote bulleted-list numbered-list'` | Space-separated toolbar actions in order; unknown tokens are ignored, empty hides the formatting buttons. |
| `modes` | `modes` | `string` | `'write preview split'` | Space-separated modes offered by the mode switch; fewer than two hides it. |
| `rows` | `rows` | `number` | `6` | Visible text rows. |
| `resize` | `resize` | `'none' \| 'vertical' \| 'horizontal' \| 'both' \| 'auto'` | `'vertical'` | Native resize, or `'auto'` to grow up to `--lr-markdown-editor-max-block-size`. |
| `placeholder` | `placeholder` | `string` | `''` | Placeholder of the source. |
| `readonly` | `readonly` | `boolean` | `false` | Bars edits and validation; hides the formatting buttons. |
| `label` / `hint` / `errorText` | `label` / `hint` / `error-text` | `string` | `''` | Form-control chrome. |
| `labelDisplay` | `label-display` | `'visible' \| 'hidden'` | `'visible'` | `hidden` keeps the label as the accessible name only. |
| `labelPlacement` | `label-placement` | `'top' \| 'start'` | `'top'` | `start` puts the label in an inline-start column beside the editor; reflected. |
| `minlength` / `maxlength` | same | `number \| undefined` | `undefined` | Length constraints. |
| `defaultValue` | `value` | `string` | `''` | Reset value. |
| `accessibleLabel` | `aria-label` | `string \| null` | `null` | Accessible name of the source; wins over label and placeholder. An empty value is preserved. |
| `withLabel` / `withHint` | `with-label` / `with-hint` | `boolean` | `false` | SSR slot-presence hints. |
| `customError` | `custom-error` | `string \| null` | `null` | Reflected consumer validation message. |
| `selectionStart` / `selectionEnd` / `selectionDirection` | — | native | — | Selection of the internal textarea. |

Plus `name`, `required`, `disabled`, `spellcheck`, `autocapitalize`, `autocorrect`, `wrap` and `autofocus`.

**Methods:** `applyFormat(action)` (returns whether an edit was made; an action that would leave the
text unchanged, or one a `beforeinput` listener answers by disabling, locking or previewing the
editor, makes none; an `input` listener's rewrite of the edit is kept), `selectionRect()`, `focus()`,
`blur()`, `click()`, `select()`, `setSelectionRange()`, `setRangeText()`, `checkValidity()`,
`reportValidity()`, `setCustomValidity()`, `resetValidity()`, `getForm()`, and the `input` getter (the
internal textarea).

Formatting buttons are named by their action; their tooltip shows only the shortcut (platform
glyphs on Apple platforms, localized key names elsewhere) and `aria-keyshortcuts` carries it for
assistive technology. The scrollable preview is a named region and one tab stop. Moving focus from
the source to the toolbar by keyboard blurs the source like any native field (firing `blur`, and
`change` when the value was edited); pressing a formatting button with a pointer keeps focus in the
source. Formatting dispatches a cancelable `beforeinput` first: calling `preventDefault()` on it
vetoes the edit.

**Events:** `input`, `change`, `focus`, `blur`, `lr-input`/`lr-change` (`{ value }`), `lr-invalid`,
`lr-mode-change` (`{ mode }`, user switches only), `lr-selection-change` (`{ start, end, text }`),
`lr-preview-error` (`{ error }`).

**CSS parts:** `form-control`, `form-control-label`, `label`, `base`, `header`, `toolbar`,
`formatting`, `toolbar-button` (+ `toolbar-button-<action>`), `toolbar-icon` (the glyph wrapper,
mirrored under RTL for quote and bulleted list), `mode-switch`, `mode-button`
(+ `mode-button-<mode>`, `mode-button-current`), `body`, `textarea`, `preview`, `preview-fallback`,
`preview-error`, `hint`, `error`.

**Tokens:** `--lr-markdown-editor-fill`, `--lr-markdown-editor-border-color`,
`--lr-markdown-editor-hover-border-color`, `--lr-markdown-editor-focus-border-color`,
`--lr-markdown-editor-radius`, `--lr-markdown-editor-padding`, `--lr-markdown-editor-preview-padding`,
`--lr-markdown-editor-preview-hover-bg`,
`--lr-markdown-editor-font-family`, `--lr-markdown-editor-font-size`,
`--lr-markdown-editor-max-block-size`, `--lr-markdown-editor-toolbar-fill`,
`--lr-markdown-editor-toolbar-gap`, `--lr-markdown-editor-mode-fill`,
`--lr-markdown-editor-mode-current-bg`, `--lr-markdown-editor-mode-current-color`,
`--lr-markdown-editor-split-gap` and `--lr-markdown-editor-placeholder-color`. Formatting buttons
follow the shared `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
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

Import `@aceshooting/lyra-ui/components/lr-markdown-editor.js`.
