---
"@aceshooting/lyra-ui": patch
---

An empty required `lr-input`, `lr-number-input` or `lr-native-time-input` inside a `<fieldset>` that starts disabled now reports `valueMissing` as soon as the fieldset is enabled, so the enclosing form fails `checkValidity()` before any edit, as a native required input does. Every form-associated control now recomputes its validity once more after the render that follows a fieldset enabling or disabling it.
