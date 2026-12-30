---
'@aceshooting/lyra-ui': patch
---

Markdown and highlighted code appear faster. `lr-markdown` and `lr-markdown-core` place the cleaned content directly in the page and keep focus and open details when a new render gives the same result. `lr-code-block` and `lr-code-block-core` read each line at most twice instead of four times.
