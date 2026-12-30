---
"@aceshooting/lyra-ui": patch
---

Form controls now preserve native argument checks for `setAttribute`, `removeAttribute` and `toggleAttribute`. Calling `setAttribute('disabled')` without a value throws a `TypeError` and leaves the control unchanged.
