## Chart streaming and export

`lr-lite-chart` and `lr-chart` expose imperative helpers for live dashboards:
`appendData(label, values, maxPoints?)` appends one aligned category and keeps a rolling window of the
newest `maxPoints` points (at most 10,000 per series, also the default, so a stream never freezes on
its oldest data; `lr-lite-chart` uses its `datasets` bound, 200,000 per series while `zoomable` or
`with-overview`); when existing series lengths differ, missing cells are padded before the new
category so labels and values remain aligned. `lr-histogram.appendSamples(values, maxSamples?)`
appends finite raw samples and rebins the retained window of at most 10,000 samples. `lr-lite-chart.exportData('csv' | 'svg' | 'png')` returns a spreadsheet-safe CSV snapshot,
the current SVG markup or a PNG data URL. `lr-chart.exportData('csv' | 'png')` returns a CSV snapshot or Chart.js's
current PNG data URL when the optional peer is loaded; point datasets expand x/y and optional
radius/point-label columns. `lr-box-plot.exportData('csv'|'png')` exports all five summary values.
Its default CSV cells preserve numeric precision without display rounding or locale formatting.
An explicit `formatter` still receives the `export` surface and takes precedence over the legacy
`valueFormatter` (`table` context); returned text, including empty strings, is preserved and guarded
against spreadsheet formulas. Every CSV `exportData` takes an optional
`LyraCsvTextOptions { delimiter?: string; decimal?: '.' | ',' | 'auto'; lineEnding?: string }`:
`delimiter` defaults to `,` and `lineEnding` to CRLF (`\r\n`), an empty string keeps the default,
and a field containing the delimiter, a quote or a line break is quoted. `delimiter: 'auto'` picks
`;` when the element's effective locale writes a decimal comma, else `,`. `decimal` is the decimal
mark of finite numeric cells: `'auto'` uses the effective locale's, and it defaults to `'auto'` with
the auto delimiter, else `'.'` (the established output). Pass `{ delimiter: 'auto' }` for a file
that comma-decimal spreadsheets open with numbers as numbers (`fr-FR`: `1234,5` under `;`). Numbers
are never digit-grouped and stay unguarded numeric cells; formatter-supplied text is written as
given; a comma decimal under a comma delimiter is quoted.
Spatial CSV follows the same options; PNG/SVG ignore them.

Across `lr-chart`, `lr-lite-chart` and `lr-box-plot`, a caller formatter (`formatter`,
`valueFormatter`, `tooltipTitleFormatter`/`tooltipFooterFormatter`, and lite-chart's `pointText`,
`legendText`, `tableCellFormatter` and `tickFormat`) that throws or returns `null`/`undefined`
falls through to the next formatter in its chain and then to the built-in text; a non-string
result is converted to a string. A throwing formatter never breaks a render, tooltip or export.
These helpers do not download files; compose them with
`lr-export-button` so the host owns filenames and download policy.

For route-level warming, the side-effect-free chart preload entry exports
`preloadCharts({ zoom?, dataLabels?, annotations?, boxPlot? })`. Core Chart.js is always requested
and optional capabilities only when flagged; the result reports which requested capabilities are
available. `annotations` appears in the result only when requested, and is `true` only after the
optional annotation peer loads.
