---
"@aceshooting/lyra-ui": minor
---

`lr-pptx-viewer` accepts local presentation bytes through the property-only `data` (a Blob, File or ArrayBuffer), with the same contract as `lr-pdf-viewer`: local data takes precedence over `src`, passes the same 25 MiB, archive and renderer checks, supersedes a pending load, and clearing it with `null` resumes the current URL. `lr-document-viewer` now forwards its local `data` to the presentation viewer. The viewer also adds `fit` (`'width'` by default, or `'none'` for the intrinsic slide size) and a `zoom` multiplier of that baseline (`1` by default, clamped to 0.25–4); unset, presentations render exactly as before.
