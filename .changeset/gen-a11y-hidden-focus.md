---
'@aceshooting/lyra-gen': minor
---

Validation no longer lets `a11y.hidden` hide keyboard-focusable content from assistive technology.
When a node is, or contains, an interactive role, an action or binding, or a role whose element
renders its own controls (`panel`, `tabs`, `tab`, `details`, `accordion`, `data-grid`, `table`,
`tree`, `map` and similar), the accepted view drops `a11y.hidden` from that node and reports an
`a11y.hidden-focus` warning. Stored views that set it keep validating; decorative content without
controls stays hidden.
