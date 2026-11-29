---
"@aceshooting/lyra-ui": patch
---

`lr-navigation-menu` with `mobile-breakpoint="auto"` measures its one-row size as the bar layout draws it, without the `collapsed` custom state, so application styles keyed on `:state(collapsed)` (icons shown only in the folded list, for example) no longer keep a menu folded once its expanded row fits.
