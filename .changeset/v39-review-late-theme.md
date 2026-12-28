---
"@aceshooting/lyra-ui": patch
---

- `setLyraStyle()` no longer throws when the accent changes from a map with a `{ light, dark }` pair to a map with as many other roles.
- Without a static stylesheet, a second document that adopts the tokens while they are still loading gets them too.
- `lr-frame` utilities also size and crop the image inside a `<picture>`.
- `defineLyraLook()` keeps further data fields of the definition, such as `name`, as its return type says.
- `reservations.css` leaves undefined custom elements of other libraries alone when they have an `lr-` utility class.
- `design-tokens.json` lists the emphasized easing with the CSS type `string`, like the other easings.
