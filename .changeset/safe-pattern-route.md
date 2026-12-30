---
"@aceshooting/lyra-ui": minor
"@aceshooting/lyra-gen": patch
---

`@aceshooting/lyra-ui/utils/safe-pattern.js` exports `compileSafePattern()`, the pattern matcher behind the form checks. Its cost stays proportional to the text, whatever the pattern. The schema checks of `@aceshooting/lyra-gen` now use it instead of a copy of their own.
