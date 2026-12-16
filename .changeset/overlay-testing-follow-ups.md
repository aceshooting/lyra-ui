---
'@aceshooting/lyra-ui': patch
---

Fix defects in overlays, testing helpers, unit names, the simulation clock and utility styles:

- `lr-popover`, `lr-dropdown`, `lr-tooltip`, `lr-popup` and `lr-context-menu` no longer render blank lines or stray spaces from their own templates inside `white-space: pre` or `pre-wrap` content. In normal text, the space they added beside an inline trigger is gone too.
- `openPopover()` and `closePopover()` wait for the popover's own `lr-after-show` or `lr-after-hide`, not one that bubbles from an overlay nested in its content.
- `@aceshooting/lyra-ui/testing` exports the `StubElementInternals` type that `installStubInternalsForTest()` returns.
- `resolveUnitNames()` and `lr-unit-picker` join unit names that a locale writes around the number without doubled spaces or stray direction marks, such as `摂氏度` in Japanese and `aunsi ya ujazo` in Swahili.
- A simulation clock keeps a subscriber that was added during a delivery when the next frame cannot be scheduled. It starts once scheduling recovers, and `dispose()` removes its abort listener.
- `.lr-button` and linked `.lr-card` stop their transitions under `data-lr-motion="reduce"` with only `utilities.css` and `preferences.css` loaded, and a custom `--lr-card-transition` no longer overrides that preference.
- A synchronized `lr-lite-chart` or `lr-histogram` moved into another shadow root keeps clearing the shared crosshair when its new container scrolls.
- `lr-popover`, `lr-tooltip`, `lr-page`, `lr-app-rail` and `lr-multi-split` restore a trigger's own `aria-*` values when the trigger is a custom element that removes the component in response to the ARIA change itself. Before, a generated value such as `aria-expanded` could stay on the trigger.
