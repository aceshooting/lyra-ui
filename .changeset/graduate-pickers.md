---
'@aceshooting/lyra-ui': minor
---

`lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker`, `lr-unit-picker` and `lr-signature-pad` are now stable. Their public API (attributes, properties, events, slots, CSS parts, custom properties and custom states) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release.

`lr-signature-pad` fixes:

- A stroke whose pointer the browser cannot capture, such as a synthetic or already-ended pointer, now ends wherever the pointer is released, or, when released outside the page, on its next buttonless move or the next pointer press. Before, the pad stayed mid-stroke and ignored every later stroke.
- Points are measured against the surface's current position, so scrolling the page during a stroke keeps the ink under the pointer.
- When emptying the pad (`clear()`, a form reset or restore, or assigning empty `strokes`) or setting `readonly` disables a focused Clear button, focus now moves to the drawing surface instead of dropping to the page.

Catalog picker fixes:

- In the compact (non-searchable) mode of the four catalog pickers, the "not in catalog" badge on a committed `disabled` entry is now the trigger's accessible description, so screen readers announce it as well as showing it.
- Toggling an ancestor `<fieldset disabled>`, or the first user interaction, no longer re-resolves and re-renders every localized catalog row.
- `lr-time-zone-picker` now documents the `--lr-positioning-strategy`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align` and `--lr-form-control-label-text-transform` custom properties, and `lr-unit-picker` the last three. Both already supported them, as the other catalog pickers do.
