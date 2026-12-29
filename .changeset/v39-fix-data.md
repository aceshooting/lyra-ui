---
"@aceshooting/lyra-ui": major
---

- **Breaking:** `lr-log-viewer`: with `regex`, a search pattern may now hold one open-ended quantifier (`+`, `*` or `{n,}`) instead of three, because several of them can freeze the page on a long line. A pattern over the limit shows the invalid-pattern notice and is searched as plain text. Bound the others: write `user=\w{1,40} status=\d+` instead of `user=\w+ status=\d+`. Check saved searches too.
