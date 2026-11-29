---
"@aceshooting/lyra-ui": minor
---

Use `getLyraEventTarget(event, LyraInput)` from `@aceshooting/lyra-ui/utilities/event-target.js` to read a form control’s value in a Lit event handler. The helper returns the event target when it matches the supplied constructor and returns `null` otherwise. It also works with other control constructors such as `LyraSwitch`.

Applications using TypeScript’s `exactOptionalPropertyTypes` can pass `undefined` to optional configuration inputs, including `LyraToastOptions.icon` and the map attribution control’s `customAttribution`.

`virtualAnchorFromRect()` omits `contextElement` when no element is supplied, so a presence check on the returned anchor correctly narrows it to an `Element`.
