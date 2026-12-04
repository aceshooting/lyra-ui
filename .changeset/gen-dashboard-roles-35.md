---
'@aceshooting/lyra-gen': minor
---

The dashboard overlay reaches more of Lyra UI 35 (fr_TFeBBMk5vMvz9kJUQRTLgw). New roles `period-picker` (bind `value` and the resolved `period` `{ granularity, start, end }`), `description-list`, `format-duration` and `histogram-core`, outside the live preset. Added optional members: `stat` `sub`, `exactValue`, `rows` and a `sparkline` child in slot `spark` (dashboard overlay only; the reviewed base `stat` is unchanged); `scatter-chart` `colorScale`, `colorMin`, `colorMax`, `colorLabel` and point `colorValue`; `histogram` `zones` (theme-token colours) and `binEdges`; `gauge` `target`, `targetKind`, `showThresholds`; `panel` `sublabel`; `box-plot` `dataTableToggle`, `withLegend`. `time-range` bounds widen to ±9e12 so epoch milliseconds validate, and its new `format: { kind: 'date' | 'datetime', timeZone: 'UTC' }` labels the handles as dates. No published role gains a required property.
