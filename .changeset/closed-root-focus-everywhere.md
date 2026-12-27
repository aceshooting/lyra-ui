---
'@aceshooting/lyra-ui': patch
---

More components keep, move and return the focus correctly when an application places them inside its own closed shadow root, among them `lr-menu`, `lr-menubar`, `lr-data-grid`, `lr-timeline`, `lr-navigation-menu`, `lr-context-menu`, `lr-tree`, `lr-accordion`, `lr-carousel`, `lr-chip-group`, `lr-tour`, `lr-toast-item`, `lr-app-rail`, `lr-date-input`, `lr-time-input`, `lr-color-picker` and `lr-widget`. They also no longer take the focus from a control the user chose meanwhile. `focus` and `blur` of `lr-zoomable-frame` name the related control there.
