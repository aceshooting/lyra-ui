---
"@aceshooting/lyra-ui": patch
---

- `lr-docx-viewer`: the size limits now also apply to the converted document. A note, link address, style name or picture counts at every place that uses it, and a document over the limit shows the message that it is too large to preview. A Mammoth style map embedded in a file is no longer applied.
- `lr-pdf-viewer`: images of more than 160,000,000 pixels are left out of their page. An A0 scan at 300 dpi is still shown. A picture is kept at up to 67,108,864 pixels, four times the largest page; a larger one is scaled down.
