---
'@aceshooting/lyra-ui': major
---

Clearer values and events in the form controls.

- **`lr-tree-select`: `value` holds the whole selection with `multiple`.** It is now an array there, as on `lr-select` and `lr-combobox`; before, it was only the first selected value, and assigning an array cleared the selection. `defaultValue` and `detail.value` of `lr-input` and `lr-change` follow the same rule. Both properties accept a string or an array. In single mode, `value`, `defaultValue` and `detail.value` still read as a string, and `values` is unchanged. In TypeScript, `value` in `LyraTreeSelectValueDetail` is now `string | readonly string[]`: check for an array before you use it as a string, or read `detail.values`, which is always an array.

  ```ts
  // before, with a, b and c selected
  tree.value; // 'a'
  // after
  tree.value; // ['a', 'b', 'c']
  tree.value[0]; // 'a'
  ```

- **`lr-editable`: `lr-cancel` has `detail.draft` instead of `detail.previousValue`.** The field held the text that the user discarded, not an earlier value, so a shared undo or audit handler recorded text that was never saved. `detail.value` is the restored value, and `lr-submit` is unchanged. The new type is `LyraEditableCancelDetail`.

  ```ts
  // before
  el.addEventListener('lr-cancel', (event) => keepDraft(event.detail.previousValue));
  // after
  el.addEventListener('lr-cancel', (event) => keepDraft(event.detail.draft));
  ```

- **`lr-transfer-list` fires each native event before its `lr-` event**, as the other form controls do. The order was `lr-transfer`, `lr-input`, `input`, `lr-change`, `change`; it is now `lr-transfer`, `input`, `lr-input`, `change`, `lr-change`. Only code that listens to both events of a pair can notice.

- **`lr-file-input`: `label` and `hint` are strings with the default `''`**, as on the other form controls. The default of `label` was `undefined`. TypeScript no longer accepts `null` for either, nor `undefined` for `label`. Set `''` to clear them.

  ```ts
  // before
  if (input.label === undefined) input.label = 'Files';
  // after
  if (!input.label) input.label = 'Files';
  ```

- **`lr-native-time-input`: `min` and `max` accept only strings in TypeScript.** A number was never a valid time limit.

  ```ts
  // before: compiled, without a valid limit
  field.min = 9;
  // after
  field.min = '09:00';
  ```

- **`lr-known-date`: `hint` and `error-text` are shown together with content in the `hint` and `error` slots.** Before, slotted content replaced them. A field that fills a slot must leave the matching property unset. The browser's own validation message still gives way to slotted error text.
