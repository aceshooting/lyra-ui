---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-live': patch
---

- Setting a checkbox group's value after removing its last option clears the former selection from form submission immediately. A color picker ignores presses on an outdated set of enabled swatches.
- The migration tool flags direct writes such as `popover['anchor'] = point` for review. It now reuses the line index when reporting many collection or theme warnings in a file.
- The weather history tool describes its daily limit consistently in Node and Rust. Start and end dates can be up to 92 days apart, which gives up to 93 daily rows including both dates.
