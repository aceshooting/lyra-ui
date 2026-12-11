---
'@aceshooting/lyra-ui': minor
---

`lr-date-picker` and `lr-date-input` are now stable. Their public API (attributes, properties, events, slots, CSS parts, custom properties and custom states) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release. Both components keep honouring `prefers-reduced-motion`: the date-input calendar popup opens and closes without its reveal transition, even when `--show-duration` or `--hide-duration` is set, and the calendar title stops easing its hover paint.
