---
'@aceshooting/lyra-ui': patch
---

`lr-markdown` no longer freezes the page when a document's highlighted code is larger than the highlight cache, for example when a long answer is opened again or gets another code block. Code blocks that do not fit stay plain.
