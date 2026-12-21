---
'@aceshooting/lyra-ui': minor
---

Picking a gemstone accent now recolours charts as well. With `data-lr-accent` set to a gemstone other than the default Emerald (and `accents.css` loaded), series 1 is the accent's loud brand fill and the other seven are generated per accent and per mode: each is at least 3:1 against every built-in surface and stays separable under protanopia, deuteranopia and tritanopia. Apps that have not picked a gemstone keep their chart colours, because Emerald, `none` and custom accent colours leave the default series alone. An explicit `data-lr-chart-palette`, or chart inputs written through `setLyraStyle()` / `applyLyraStyleScope()`, wins over the accent on the same element and in every accent region inside it; forced colours keep their system colours. `lr-chart` and `lr-lite-chart` repaint on an accent change.
