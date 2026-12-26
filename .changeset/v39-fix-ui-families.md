---
"@aceshooting/lyra-ui": patch
---

- `lr-filter-bar`: relayed `focus` and `blur` events of its controls stay inside the bar; use `focusin` and `focusout`. Native `input` and `change` still leave it.
- `lr-step` and `lr-stepper`: when a prefixed and an unprefixed custom property are both set, the prefixed one (`--lr-stepper-marker-size`, `--lr-stepper-connector-*`, `--lr-stepper-step-gap`, `--lr-step-pulse-color`) now wins. Remove it where you want the unprefixed value.
- `lr-model-settings-panel`: a temperature corrected by a new range or step no longer emits `lr-change`. Read `temperature` after changing the range.
