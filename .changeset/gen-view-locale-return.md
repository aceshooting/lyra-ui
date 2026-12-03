---
"@aceshooting/lyra-gen": patch
---

`lr-gen-view` reformats table cells and other locale-formatted values when the inherited locale changes back to an earlier one, such as `ar` to `en`; previously a return to the first rendered locale kept the previous locale's formatting.
