---
'@aceshooting/lyra-ui': minor
---

Set `boundOnly: true` on a `timeComparison` series entry of `lr-lite-chart` to use it purely as a band edge: the band still fills, the edge draws no stroke or points and has no legend entry, readout row or keyboard stop, and its values remain in the accessible data list. The time-comparison guide now also states that a time inside a null gap reads as missing even when a neighbouring sample is within tolerance.
