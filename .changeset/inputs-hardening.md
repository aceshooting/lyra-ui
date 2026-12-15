---
'@aceshooting/lyra-ui': patch
---

Harden the text, number, time and duration inputs:

- `lr-number-input` (localized) repaints its text when a programmatic `value` write or form reset discards typed text without changing the value, and keeps the spoken value text in step with an unparsed draft. ArrowUp/ArrowDown on a readonly or disabled field keep the text field's own caret movement. A step taken after typing commits that text once, so leaving the field no longer commits it a second time, and a step that changes nothing at a bound no longer becomes the origin of a later edit.
- `lr-time-input` clears its pending digit entry on Home/End, repaints a discarded partial draft on a same-value write, and no longer treats `reportValidity()` on a disabled or readonly field as interaction. An outside press now closes the picker through the overlay stack, so a press inside a higher stacked surface leaves it open and one press closes only the topmost picker. A `step` too large to express in milliseconds offers the step base instead of empty columns, and the hidden autofill field returns to the committed value after a rejected or rewritten edit.
- `lr-duration-input` restores the `false`, `false` and `'off'` defaults when the `spellcheck`, `autocorrect` or `autocomplete` attribute is removed (and on a `null` `autocorrect` write). Large minute amounts of whole seconds no longer report `badInput` or `stepMismatch` from binary rounding, and a step too small for the value-to-step ratio to stay finite reports `stepMismatch`.
- `lr-input` repairs an unsupported `type` attribute to the reflected `text` even when the type was already `text`.
- The opt-in `--lr-form-control-transition` on the shared field surface now also stops under a `data-lr-motion="reduce"` scope, not only under the operating-system reduced-motion setting.
- Docs: `lr-time-input` Left/Right move through the segments in their rendered order, which stays left-to-right under RTL.
