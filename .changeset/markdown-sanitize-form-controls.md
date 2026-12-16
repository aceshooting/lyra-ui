---
'@aceshooting/lyra-ui': major
---

**Breaking:** `lr-markdown` and `lr-markdown-core` in the default `html-mode="sanitize"` remove authored form controls (`form`, `button`, `select`, `option`, `optgroup`, `datalist`, `textarea`) and the `form`/`formaction`/`formenctype`/`formmethod`/`formnovalidate`/`formtarget` attributes, keeping their text content. Authored `<input>` elements are removed except checkboxes, which are forced disabled like GFM task items; an `<input type="image">` becomes its alt text. Untrusted content can no longer present a button that submits a request to the host page's origin. Upgrade: render trusted content that needs forms with `html-mode="trusted"`.
