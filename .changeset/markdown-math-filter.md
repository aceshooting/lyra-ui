---
'@aceshooting/lyra-ui': minor
---

`lr-markdown` with `math`: a `$` directly after a digit or a letter no longer starts a formula, so `10$ et 20$` and `US$5` stay text. A formula may still directly follow Chinese, Japanese, Thai or Arabic text. The new `mathFilter` property decides for each formula whether to keep its source text, for example for shell variables. `lr-markdown-core` and `lr-streaming-text` have it too.
