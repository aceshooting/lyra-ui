---
'@aceshooting/lyra-ui': patch
---

`lr-input` documentation now states that a native commit (`change`, Enter or blur) flushes a pending `debounce`, while each on-screen keypad tap feeds the debounce like a keystroke and settles after it even though the tap fires `change`. Behavior is unchanged.
