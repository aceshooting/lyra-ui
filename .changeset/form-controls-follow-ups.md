---
'@aceshooting/lyra-ui': patch
---

Fix state, focus and boundary edge cases in form controls:

- `lr-radio-group` again follows `hidden` and `disabled` changes on radios inside a wrapper with an empty `slot` attribute, and moves focus to a replacement radio that has not rendered yet. A selection request whose listener removes the group or radio, moves it to another document, or hands a standalone radio to a group no longer commits.
- Unsupported values of the closed-set attributes of `lr-radio`, `lr-radio-button`, `lr-radio-group` and `lr-select` are repaired as soon as they are set, also when they equal the default after repair. An unsupported `sync` on `lr-select` removes the attribute.
- Radios and `lr-signature-pad` drop their hover and pressed styles in the same task their fieldset becomes disabled.
- `lr-select` keeps multi-select chips clear of slotted adornments, also under an ancestor `transform: scale()`, reports only visible values in `previousValue`, and paints disabled edges in `GrayText` under forced colors.
- `lr-slider` no longer emits `focus` from a thumb its fieldset just disabled.
- `lr-token-input` applies `setRangeText()` to the emptied draft directly after a commit.
- `lr-textarea` selection properties act on a value assigned in the same task, and a form reset always cancels the pending `lr-input-settled`.
- `lr-otp-input` emits no `change` when disabling it drops an unfinished edit, and its focused segment keeps the active border while the field is invalid.
- `lr-signature-pad` discards a stroke when its fieldset is disabled in the same task, and its invalid border yields to focus like other fields. Setting `name`, `required`, `readonly` or `disabled` writes the attribute and updates validity once instead of twice.
- `lr-duration-input` rejects fractions of a second and step mismatches at any magnitude, updates validity as soon as `readonly` changes, and restores the default `size` and `label-placement` when the attribute is removed.
- `lr-period-picker` keeps the focus events of its custom endpoints inside the picker.
- `lr-emoji-picker` bounds its scan of sparse or malformed data. Locale tags longer than 512 characters are no longer kept in formatter caches.
- A localized `lr-number-input` no longer repeats `change` and `lr-change` on blur after typed text is stepped more than once or into a bound.
- `lr-textarea`, `lr-input`, `lr-number-input`, `lr-code-editor`, `lr-chat-composer` and `lr-markdown-editor` keep native text that has not sent its `input` event yet, for example from a password manager or a composition, when validity is checked or a selection or range method runs. A new `value` or a form reset still replaces it. In a read-only `lr-input` or `lr-code-editor`, `setRangeText()` now edits a value assigned earlier in the same task instead of losing it.
