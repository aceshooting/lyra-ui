---
"@aceshooting/lyra-ui": patch
---

Harden the remaining form controls and the layout family:

- `lr-signature-pad`, `lr-slider`, `lr-swatch-picker`, `lr-switch`, `lr-textarea`, `lr-time-range`, `lr-time-zone-picker`, `lr-toggle`, `lr-toggle-group`, `lr-token-input` and `lr-unit-picker` fix fieldset cascades, vertical tooltips, blank attribute defaults, disabled `aria-invalid`, forced-colors states, plural messages, lean-entry picker loading and popup strategy forwarding.
- `lr-app-rail`, `lr-app-rail-item`, `lr-app-rail-group`, `lr-breadcrumb`, `lr-breadcrumb-item`, `lr-button-group`, `lr-card` and `lr-carousel` keep focus, names and descriptions current across replaced controls, slot changes and direction flips, and keep the active carousel slide when slides change.
- `lr-command-palette`, `lr-control-group`, `lr-dashboard-grid`, `lr-accordion`, `lr-details`, `lr-dock-panel`, `lr-drilldown-panel`, `lr-filter-bar`, `lr-dropdown-item`, menus, menubars, `lr-multi-split`, navigation menus, `lr-page` and `lr-reorder-item` fix keyboard, focus, reconnect, reduced-motion, forced-colors and narrow-layout edge cases.
- `lr-reorder-list`, `lr-responsive-panel`, `lr-scroller`, `lr-section-nav`, `lr-segmented`, `lr-split-panel`, `lr-step`, `lr-stepper`, `lr-tab-group` and `lr-tab-panel` handle hydration, hidden layouts, invalid attribute values and late element registration.
