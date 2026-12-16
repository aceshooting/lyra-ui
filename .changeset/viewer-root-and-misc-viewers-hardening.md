---
'@aceshooting/lyra-ui': patch
---

Harden the shared viewer modules and several smaller viewers.

- The passive markup profile now counts `<use>` expansion reached through patterns, markers, clips,
  masks and gradients, and applies the SVG element, depth and `<use>` ceilings to SVG embedded in
  HTML, email, DOCX and included documents. It removes image-map `<area>` elements, unwraps
  `<slot>` and `<marquee>`, drops `slot` and `inert` attributes, and keeps transclusion fragment
  links only on HTML `<a>` elements.
- A viewer named only by a programmatic `accessibleLabel` property keeps a named shadow owner
  instead of an unnamed host landmark; a host that cannot expose a role through `ElementInternals`
  keeps the role and name in its shadow tree.
- The shared loading ring stays visible under forced colors, live-region state survives a
  same-task DOM move so the next transition still announces, and pager focus is restored when the
  focused button unmounts, is disabled, hidden or inert, without taking focus the user moved
  elsewhere.
- Table viewers draw the highlighted-cell focus ring inside the cell, stop repainting on every
  page scroll when a limited column window is unchanged, and emit a valid grid template for a table
  without columns. Model-backed search reserves folded output against the work that remains.
- Region highlight actions render flush text under preserved white space and skip claimed keys and
  unavailable actions; the shared download link uses the icon-button hit area.
- `lr-svg-viewer` and `lr-html-viewer` never commit a response for a `src` that has since changed,
  and `lr-svg-viewer` draws an inset focus ring on its scrollable body.
- `lr-include` loads a source once when `reload()` follows a property change, trims padded local
  links, and rebases ids through the shared generated-id sequence.
- `lr-calendar-viewer` reads `events` without running array accessors or re-reading the length.
- `lr-openapi-viewer` snapshots `clients` on assignment, keeps internal `input` events inside,
  moves focus between Try it and Cancel, rejects non-integer response statuses, announces repeated
  failures, keeps its state across a same-task DOM move, listens for `hashchange` only with a
  `hash-prefix`, and keeps a local pointer to an array as a literal reference.
- vCard parameters with escaped quotes parse, and ASCII quoted-printable text decodes without
  per-character encoding.
