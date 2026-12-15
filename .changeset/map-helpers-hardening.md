---
'@aceshooting/lyra-ui': patch
---

Harden the `<lr-map>` helper modules.

- `fitToData()` skips cyclic or self-referencing GeoJSON and unreadable nodes instead of walking
  them forever, and camera commands read each option once, ignoring options that cannot be read.
- Image export sanitizes every attribution credit before comparing credits by text, so the
  `'declared'` order no longer drops a credit that would fail sanitization.
- `anchorAvoid` measures overlaps in the map's own CSS pixels under an ancestor scale or zoom,
  and an invalid `anchorSafeArea` still hides the anchor when it is merged with avoided chrome.
- The layers control tolerates revoked arrays in its options, and its trigger shows the disabled
  affordance while the map is disabled.
- Control subpath modules that export both a named control and a `default` keep the named control.
- An unusable `canvasTarget` no longer polls every animation frame.
- A pressed control keeps `--lr-map-control-pressed-color` while hovered or pressed; icon close
  buttons, including popup close buttons, draw a complete inset pressed edge under forced colors;
  the hover readout keeps a border under forced colors and ignores non-finite points.
- Hit testing treats malformed zoom curves as unknown opacity instead of hiding the layer.
- Font faces reject wildcard `unicode-range` values that start beyond U+10FFFF, and a style without
  font providers is snapshotted once.
- Custom-scheme data-layer sources are vouched for by the map's own window origin.
- Category paint, dash, icon and thumbnail expressions accept category values named like
  `Object.prototype` members (`constructor`, `toString`, ...).
- Declarative images that displace provider images release the provider copies even when the
  update is cancelled just after the engine commits them.
- Point thumbnails retry after a transient disconnect or an image ID collision, refilter when the
  source starts or stops clustering, and keep a one-CSS-pixel border at high pixel densities.
- Drawing measurement labels reuse one measurement and one projection per vertex per frame.
- Retained feature state checks its budget against running totals instead of rescanning every
  entry on each write.
- Track playback and image decoding use the map's own window for frames and timers.
