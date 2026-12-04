---
'@aceshooting/lyra-ui': minor
---

Form controls that project a host `aria-describedby` onto their inner control (`lr-input`, `lr-number-input`, `lr-textarea`, `lr-select`, `lr-combobox` and the others sharing that layer) now also forward host `ariaDescribedByElements` where the browser supports ARIA element reflection, so a description in an enclosing tree an IDREF cannot reach applies ahead of the control's own hint and error. Without element reflection the hint and error descriptions are unchanged.
