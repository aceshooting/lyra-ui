---
'@aceshooting/lyra-ui': patch
---

Components that read back their own CSS custom states (such as `lr-navigation-menu`'s `collapsed` and the form controls' `user-invalid`) keep the right answer in WebKit after garbage collection. WebKit could replace an unreferenced state set with one that reads back empty while `:state()` still matched, which left an auto-collapsing `lr-navigation-menu` stuck collapsed.
