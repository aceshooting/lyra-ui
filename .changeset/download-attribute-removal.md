---
'@aceshooting/lyra-ui': patch
---

`lr-button`, `lr-icon-button` and `lr-menu-item` leave download mode when the `download` attribute is removed: the rendered anchor drops its `download` attribute and the download-only URL policy, so a `mailto:` or other ordinary link renders again. Internal simplifications remove unreachable fallbacks without changing behavior.
