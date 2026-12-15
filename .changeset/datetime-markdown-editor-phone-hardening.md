---
'@aceshooting/lyra-ui': patch
---

Harden `<lr-date-time-input>`, `<lr-markdown-editor>`, `<lr-period-picker>`, `<lr-phone-input>` and
`<lr-time-range>`.

- `<lr-date-time-input>`, `<lr-markdown-editor>` and `<lr-phone-input>` revalidate as soon as
  `readonly` is written, so `checkValidity()`, `aria-invalid` and error text no longer lag a render
  behind. The Markdown editor also paints `minlength`/`maxlength` validity in the same render.
- `<lr-date-time-input>` writes an assigned `value` to both editors immediately, so a controlled
  write from an `lr-input` listener survives the same gesture's `lr-change`, and both editors now
  receive a registered custom message locale.
- `<lr-markdown-editor>` forwards its message locale and `strings` to the preview renderer and no
  longer reports a preview failure after adoption into another document. `applyFormat()` makes no
  edit when the action would not change the text, or when a `beforeinput` listener locks, disables
  or previews the editor, and keeps an `input` listener's rewrite instead of re-applying the edit.
- `<lr-period-picker>` restores declared defaults when configuration attributes are removed,
  commits nothing when a request listener removes or adopts it, keeps the built-in label when
  `formatLabel` throws, keeps its custom endpoint fields' `lr-invalid` inside, and
  includes the date picker's first registration in `updateComplete`.
- `<lr-phone-input>` restores `label-display`, `label-placement` and `appearance` defaults on
  attribute removal, tolerates an adapter whose `countries` getter throws, and keeps a pristine
  control following its default value when a configuration change re-reads its text.
- `<lr-time-range>` keeps `aria-invalid="false"` on its handles while barred from validation,
  restores `size` to `m` when the attribute is removed, and skips a preset's change when an
  `input` listener disables, removes, adopts or resets the control.
