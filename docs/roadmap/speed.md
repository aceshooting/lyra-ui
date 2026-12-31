# Speed after 39.0.0

`39.0.0` already reduces the work of tables, grids, charts and generated views. This page lists what was studied
and left out. Every item is measured again before work starts and is kept only for a clear gain. Results of the public
comparison are in the [benchmark repository](https://github.com/aceshooting/lyra-ui-benchmarks).

## Possible in a minor release

- [ ] **Late starters:** read the text direction without forcing a style calculation when a chart or another
  late-loading component starts.
- [ ] **Tab strips:** measure overflow once after layout instead of during the first update.
- [ ] **Chart data:** copy and check large inputs with less work. The checks against accessors and changed prototypes
  stay. Preparing long series can create less garbage.
- [ ] **Code highlighting:** build lines straight from tokens, without the intermediate tree and HTML text.
- [ ] **Generated views:** skip repeated checks of catalogs that are already verified and frozen.
- [ ] **Read-only tables:** a simpler cell update that keeps focus when a column becomes editable.
- [ ] **Paged data grid:** find the cause of a 4% longer page change than in `38.4.0`.
- [ ] **Dialogs:** no background blur while a dialog moves, if it looks the same in every browser.

## Needs a major release

These change what a page can style, query or see, so each needs a decision first.

- [ ] Create empty parts of buttons and inputs only when they get content.
- [ ] Stop writing default attributes on dividers and callouts.
- [ ] Draw dense bars and lines without rounded corners, borders and points.
- [ ] Return promises from chart export and grid state, which would allow a smaller first download.

## Where most time is left

First display of `lr-chart` with very long series, code highlighting, tables with thousands of rows, callouts,
menus, drawers and tooltips; memory of popups, code highlighting and charts.
