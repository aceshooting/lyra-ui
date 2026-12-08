---
"@aceshooting/lyra-ui": patch
---

Harden the form controls:

- `lr-button`, `lr-checkbox`, `lr-checkbox-group` and `lr-code-editor`: author `aria-label`s survive external labels, safe `href`s act as links immediately, checkboxes in a disabled group look disabled, groups adopt late-defined options, disabled controls never report `aria-invalid`, and the code editor leaves modifier+Tab to the browser.
- `lr-color-picker`, `lr-combobox`, `lr-option`, `lr-country-picker` and `lr-currency-picker`: stale readonly and validity states, tag focus, duplicate-valued rows, slotted label/hint/error precedence and currency sub-lines are fixed.
- `lr-date-input`, `lr-date-picker`, `lr-date-time-input`, `lr-emoji-picker` and `lr-icon-button`: typed drafts, RTL carets, relative presets, contained events, native validity anchoring, visual-row arrow keys, SVG naming and the badge pulse are fixed.
- `lr-input`, `lr-number-input`, `lr-duration-input`, `lr-native-time-input` and `lr-recurrence-input`: invalid styling, empty state, stepper/keypad/preset edits, vetoable preset picks, negative zero, word time separators, RTL durations and evening daylight-saving transitions are fixed.
- `lr-time-input`, `lr-locale-picker`, `lr-otp-input`, `lr-period-picker` and `lr-phone-input`: focus, tab stops, active rows and native control text stay in step with state.
- `lr-radio`, `lr-radio-button`, `lr-radio-group`, `lr-select` and `lr-rubric-form`: button-style labels follow `size`, cleared custom errors stay cleared, select chips and restore state match the selection, and the rubric form re-localizes its messages and contains child events.
