---
'@aceshooting/lyra-ui': major
---

Clearer values and events in the form controls.

- **`lr-tree-select`: `value` holds the whole selection with `multiple`.** It is now an array there, as on `lr-select` and `lr-combobox`; before, it was only the first selected value, and assigning an array cleared the selection. `defaultValue` and `detail.value` of `lr-input` and `lr-change` follow the same rule. Both properties accept a string or an array. Single mode, `values` and `defaultValues` are unchanged.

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

- **`lr-file-input`: `label` and `hint` are strings with the default `''`**, as on the other form controls. An unset `label` was `undefined`, and both accepted `null`.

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

- **`lr-known-date`: the native `input` and `change` events have a `detail`.** It is the same `{ value, day, month, year, field }` as on `lr-input` and `lr-change`; before, it was missing although it was documented.
