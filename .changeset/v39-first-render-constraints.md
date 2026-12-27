---
"@aceshooting/lyra-ui": patch
---

- A form submitted as soon as a field is added now checks limits such as `pattern`, `type`, `minlength` and `min` before the first render. A server-rendered `lr-input` also uses the limits and pattern hint set while the page loads. `lr-textarea`, `lr-chat-composer` and `lr-markdown-editor` do the same with `minlength` and `maxlength`.
- `lr-phone-input` validates and submits the number with the current adapter and country settings, even when the form is submitted in the same task that changes them.
