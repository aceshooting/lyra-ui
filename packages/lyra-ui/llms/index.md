<!-- GENERATED from custom-elements.json + llms/<family>/*.md -->

# Component index

367 lyra-ui custom elements plus 5 companion-package elements (`lr-docx-editor` from `@aceshooting/lyra-docs`, `lr-xlsx-editor` from `@aceshooting/lyra-docs`, `lr-gen-view` from `@aceshooting/lyra-gen`, `lr-gen-devtools` from `@aceshooting/lyra-gen`, `lr-live-chat` from `@aceshooting/lyra-live`), grouped by the source family they live in.

**Reading one component.** Its reference file path is derived from the tag — no search needed:
`llms/components/<tag>.md` (e.g. `llms/components/lr-table.md`): import path, optional peers,
properties, events, slots, CSS parts, themeable custom properties, a usage snippet, and known
gotchas — a few hundred tokens instead of the whole catalog. A tag documented together with
siblings (e.g. `lr-combobox` / `lr-option`) still gets its own generated facts (import path,
class, status, deprecations, optional peers), but the properties, events, slots, usage snippet,
and gotchas live once in the primary sibling's file; the secondary tag's file carries a one-line
pointer to it instead of a duplicated copy.

**Importing.** Registration paths are stable aliases derived from the tag:
`import '@aceshooting/lyra-ui/components/lr-table.js';` registers `<lr-table>` and remains
valid if its internal family folder moves. Class-only `.class.js` entries intentionally keep
their owning family path and do not register the tag. Companion-package elements list their
full package import specifier instead of a `lyra-ui` alias.

## Library-wide topics

- Imports and registration (`llms/shared/imports-and-registration.md`)
- Upgrading from v29 to v30 (`llms/shared/v29-to-v30-migration.md`)
- Upgrading from v36 to v37 (`llms/shared/v36-to-v37-migration.md`)
- Upgrading from v38 to v39 (`llms/shared/v38-to-v39-migration.md`)
- Events and TypeScript (`llms/shared/events-and-types.md`)
- Data, preparation and AI contracts (`llms/shared/data-and-ai-contracts.md`)
- Runtime, theme, testing and component contracts (`llms/shared/runtime-and-component-contracts.md`)
- Forms and accessibility (`llms/shared/forms-and-accessibility.md`)
- Styles and tokens (`llms/shared/styles-and-tokens.md`)
- Token contracts and cascade layers (`llms/shared/token-contracts.md`)
- Theme runtime and CSP (`llms/shared/theme-runtime.md`)
- Native styles and CSS utilities (`llms/shared/native-styles-and-utilities.md`)
- Localization and RTL (`llms/shared/localization-and-rtl.md`)
- Frameworks and SSR (`llms/shared/frameworks-and-ssr.md`)
- AI types and optional peers (`llms/shared/ai-and-peers.md`)
- Testing and utilities (`llms/shared/testing-and-utilities.md`)
- Shared utilities (`llms/shared/utilities.md`)

Old links to
`llms/shared.md` still work: it lists every shared heading with its guide. Design tokens: `llms/tokens.md`.
Optional peers: `llms/peers.md`. Safe `wa-*`/`sl-*` migration: `llms/migration.md`.

**Size.** `~N KiB gzip` is the measured standalone cost of importing that one registration entry
by itself, rounded to whole KiB. The shared Lit and Lyra layers are counted again in every entry
and optional peers are excluded, so a second component usually costs much less than its number.

## Form controls & inputs — `components/forms/` (47)

- `lr-combobox` · lr-combobox.js · `stable` since `4.0.0` · ~144 KiB gzip — a filterable single/multi select that combines a text input with a listbox.
- `lr-option` · lr-option.js · `stable` since `4.0.0` · ~49 KiB gzip — a selectable option for `<lr-combobox>` and `<lr-select>`.
- `lr-select` · lr-select.js · `stable` since `4.0.0` · ~124 KiB gzip — a plain closed-list dropdown: a direct `<lr-*>` counterpart to `<wa-select>`/`<wa-option>`.
- `lr-date-picker` · lr-date-picker.js · `stable` since `4.0.0` · ~139 KiB gzip — an inline month-grid calendar for picking a single date or a date range.
- `lr-date-input` · lr-date-input.js · `stable` since `4.0.0` · ~158 KiB gzip — a date field with an attached calendar popover.
- `lr-date-time-input` · lr-date-time-input.js · `experimental` since `35.0.0` · ~161 KiB gzip — Edits one date and time with a localized calendar and segmented clock.
- `lr-textarea` · lr-textarea.js · `stable` since `4.0.0` · ~69 KiB gzip — a multiline plain-text input primitive, form-associated via the `FormAssociated` mixin (see `<lr-chat-composer>`/`<lr-date-input>` for...
- `lr-button` · lr-button.js · `stable` since `4.0.0` · ~55 KiB gzip — a generic action-button primitive.
- `lr-icon-button` · lr-icon-button.js · `stable` since `4.0.0` · ~65 KiB gzip — an accessible icon-only action button.
- `lr-input` · lr-input.js · `stable` since `4.0.0` · ~80 KiB gzip — a single-line plain-text input primitive, the `lr-*` equivalent of a plain `wa-input`, form-associated via the `FormAssociated` mixin...
- `lr-number-input` · lr-number-input.js · `stable` since `4.0.0` · ~79 KiB gzip — a numeric field with the `lr-input` form, validation, and native editing contract, plus its own increment/decrement stepper pair.
- `lr-time-input` · lr-time-input.js · `stable` since `4.0.0` · ~101 KiB gzip — a locale-aware segmented time field with an attached column picker.
- `lr-native-time-input` · lr-native-time-input.js · `stable` since `8.0.0` · ~70 KiB gzip — the browser-native time field preserved from Lyra 7.
- `lr-phone-input` · lr-phone-input.js · `stable` since `4.0.0` · ~80 KiB gzip — a country-aware telephone field whose form value is canonical E.164.
- `lr-time-range` · lr-time-range.js · `stable` since `4.0.0` · ~56 KiB gzip — a two-handle brush/scrubber over a numeric domain.
- `lr-swatch-picker` · lr-swatch-picker.js · `stable` since `4.0.0` · ~44 KiB gzip — a single-select picker over a small, fixed set of color swatches with the WAI-ARIA APG `radiogroup` contract built in...
- `lr-checkbox` · lr-checkbox.js · `stable` since `4.0.0` · ~62 KiB gzip — a boolean form control.
- `lr-switch` · lr-switch.js · `stable` since `4.0.0` · ~60 KiB gzip — a boolean toggle-switch form control.
- `lr-slider` · lr-slider.js · `stable` since `4.0.0` · ~71 KiB gzip — a numeric range control (e.g. an LLM "temperature" setting), form-associated.
- `lr-radio` · lr-radio.js · `stable` since `4.0.0` · ~61 KiB gzip — a form-associated single-choice control.
- `lr-radio-button` · lr-radio-button.js · `stable` since `8.0.0` · ~61 KiB gzip — a single-choice control rendered as a button rather than a circle.
- `lr-otp-input` · lr-otp-input.js · `stable` since `8.0.0` · ~66 KiB gzip — a form-associated one-time-code field: several character segments that together hold one value.
- `lr-radio-group` · lr-radio-group.js · `stable` since `4.0.0` · ~69 KiB gzip — a labeled, keyboard-navigable group of radios.
- `lr-checkbox-group` · lr-checkbox-group.js · `stable` since `4.0.0` · ~66 KiB gzip — a form-associated group of `<lr-checkbox>` elements.
- `lr-token-input` · lr-token-input.js · `stable` since `4.0.0` · ~71 KiB gzip — an editable, form-associated list of removable tokens.
- `lr-code-editor` · lr-code-editor.js · `stable` since `4.0.0` · ~80 KiB gzip — dependency-free multiline code editing surface with optional line numbers.
- `lr-color-picker` · lr-color-picker.js · `stable` since `4.0.0` · ~100 KiB gzip — a form-associated colour picker: a compact swatch trigger that opens a popover with a saturation/brightness grid, a hue slider, an...
- `lr-emoji-picker` · lr-emoji-picker.js · `stable` since `4.0.0` · ~75 KiB gzip — a searchable, keyboard-navigable, form-associated emoji picker.
- `lr-rubric-form` · lr-rubric-form.js · `stable` since `4.0.0` · ~177 KiB gzip — a configurable annotation rubric (LangSmith annotation-queue style): score, category, and freeform-comment keys with a submit-and-next...
- `lr-locale-picker` · lr-locale-picker.js · `stable` since `6.0.0` · ~111 KiB gzip — a closed-list locale switcher over the library's own locale registry.
- `lr-toggle` · lr-toggle.js · `stable` since `21.0.0` · ~47 KiB gzip — a two-state button that owns its `pressed` state.
- `lr-toggle-group` · lr-toggle-group.js · `stable` since `21.0.0` · ~54 KiB gzip — a set of `<lr-toggle>` children behind one tab stop.
- `lr-currency-picker` · lr-currency-picker.js · `stable` since `25.5.0` · ~176 KiB gzip — a form-associated currency-code selector.
- `lr-country-picker` · lr-country-picker.js · `stable` since `25.5.0` · ~176 KiB gzip — a form-associated country and territory selector.
- `lr-time-zone-picker` · lr-time-zone-picker.js · `stable` since `25.5.0` · ~176 KiB gzip — a form-associated time-zone identifier selector.
- `lr-unit-picker` · lr-unit-picker.js · `stable` since `25.5.0` · ~176 KiB gzip — a form-associated measurement-unit identifier selector.
- `lr-signature-pad` · lr-signature-pad.js · `stable` since `26.0.0` · ~67 KiB gzip — a form control that captures a drawn signature with a pointer, touch or the keyboard, and submits it as a PNG data URL.
- `lr-period-picker` · lr-period-picker.js · `experimental` since `34.0.0` · ~158 KiB gzip — a dashboard period navigator: previous and next buttons around a trigger that names the current period (`‹ November 2026 ›`).
- `lr-recurrence-input` · lr-recurrence-input.js · `experimental` since `35.0.0` · ~75 KiB gzip — Edits a five-field cron expression and submits the original text as its form value.
- `lr-duration-input` · lr-duration-input.js · `experimental` since `35.0.0` · ~63 KiB gzip — Edits elapsed time in hours, minutes and optional seconds.
- `lr-markdown-editor` · lr-markdown-editor.js · `experimental` since `36.2.0` · ~149 KiB gzip — a lightweight, form-associated Markdown editor between `<lr-textarea>` and a full document editor.
- `lr-rich-text-editor` · lr-rich-text-editor.js · `experimental` since `37.0.0` · ~110 KiB gzip — a form-associated WYSIWYG field whose value is a sanitized, semantic HTML fragment for comments, descriptions and short documents.
- `lr-tree-select` · lr-tree-select.js · `experimental` since `38.3.0` · ~114 KiB gzip — a form-associated hierarchical tree selector supporting single and multiple selection, optional descendant/ancestor cascade with...
- `lr-search-query-input` · lr-search-query-input.js · `experimental` since `38.3.0` · ~113 KiB gzip — a form-associated tokenized facet search query bar supporting structured `facet:op:value` chips (such as `status:open`, `-level:debug`...
- `lr-key-value-input` · lr-key-value-input.js · `experimental` since `38.3.0` · ~85 KiB gzip — a form-associated editable key-value pair editor for environment variables, HTTP headers, MCP configuration, and metadata records.
- `lr-transfer-list` · lr-transfer-list.js · `experimental` since `38.3.0` · ~82 KiB gzip — a form-associated dual-pane shuttle transfer picker for assigning items between Available and Selected lists.
- `lr-editable` · lr-editable.js · `experimental` since `38.3.0` · ~70 KiB gzip — a form-associated inline display-to-edit text primitive for renaming titles, headings, labels, and table cells without heavy form chrome.

## Data display, dashboards & flow canvas — `components/data/` (46)

- `lr-sparkline` · lr-sparkline.js · `stable` since `4.0.0` · ~48 KiB gzip — a zero-dependency inline SVG trend chart.
- `lr-stat` · lr-stat.js · `stable` since `4.0.0` · ~53 KiB gzip — a KPI/stat card.
- `lr-data-grid` · lr-data-grid.js · `stable` since `4.0.0` · ~259 KiB gzip — a virtualized data grid for client or server data, with sorting, filtering, grouping, trees, paging, pinning, resizing, reordering...
- `lr-table` · lr-table.js · `stable` since `4.0.0` · ~148 KiB gzip — a sort/select-aware data table.
- `lr-pagination` · lr-pagination.js · `stable` since `4.0.0` · ~94 KiB gzip — controlled, server-friendly page navigation: a numbered page list with elided gaps, optional first/last controls, an optional item-range...
- `lr-gauge` · lr-gauge.js · `stable` since `4.0.0` · ~43 KiB gzip — a radial, full-circle ring, or linear meter.
- `lr-funnel` · lr-funnel.js · `stable` since `12.0.0` · ~44 KiB gzip — a dependency-free conversion funnel: an ordered set of stages, each drawn as a bar whose length is that stage's share of the FIRST stage...
- `lr-word-cloud` · lr-word-cloud.js · `stable` since `4.0.0` · ~57 KiB gzip — a zero-dependency SVG word/tag cloud.
- `lr-heatmap` · lr-heatmap.js · `stable` since `4.0.0` · ~110 KiB gzip — a Canvas heatmap with a DPR-aware, resize-aware redraw loop.
- `lr-sequence-strip` · lr-sequence-strip.js · `stable` since `4.0.0` · ~62 KiB gzip — a compact, one-thin-cell-per-item strip visualizing a sequence of categorical states, with an optional secondary per-cell marker.
- `lr-tree` · lr-tree.js · `stable` since `4.0.0` · ~143 KiB gzip — an expand/collapse hierarchy for graph/document navigation.
- `lr-tree-item` · lr-tree-item.js · `stable` since `8.0.0` · ~60 KiB gzip — one row of `<lr-tree>`, in either of two child models.
- `lr-flow-canvas` · lr-flow-canvas.js · `stable` since `4.0.0` · ~116 KiB gzip — a pannable/zoomable DAG workflow canvas: positions HTML node cards, draws SVG edges between their handles, runs a shared layered...
- `lr-flow-node` · lr-flow-node.js · `stable` since `4.0.0` · ~42 KiB gzip — the card a workflow node renders as: header/body/toolbar chrome, tool-lifecycle status tones, and the named connection-handle elements...
- `lr-flow-minimap` · lr-flow-minimap.js · `stable` since `4.0.0` · ~51 KiB gzip — a corner overview map of a `lr-flow-canvas`: scaled node rectangles plus a draggable viewport rectangle, for orientation and fast...
- `lr-flow-controls` · lr-flow-controls.js · `stable` since `4.0.0` · ~43 KiB gzip — the canvas's button cluster: zoom in/out, fit, and interaction lock, so every flow surface ships the same affordances without hosts...
- `lr-flow-run-status` · lr-flow-run-status.js · `stable` since `9.0.0` · ~48 KiB gzip — execution-state presentation for a `lr-flow-canvas`: pushes a `FlowRunDecorations` map into the resolved canvas (the canvas itself...
- `lr-context-meter` · lr-context-meter.js · `stable` since `4.0.0` · ~53 KiB gzip — a segmented bar or ring showing either fixed capacity usage or each category's share of the observed total.
- `lr-calendar` · lr-calendar.js · `stable` since `4.0.0` · ~65 KiB gzip — responsive calendar with month, agenda, and year views.
- `lr-timeline` · lr-timeline.js · `stable` since `4.0.0` · ~59 KiB gzip — an ordered, connected sequence of past-event rows (an audit trail, an agent action history, a changelog) composed from...
- `lr-timeline-item` · lr-timeline-item.js · `stable` since `4.0.0` · ~42 KiB gzip — one marker + title + optional timestamp + optional description row inside `<lr-timeline>`'s default slot.
- `lr-file-tree` · lr-file-tree.js · `stable` since `4.0.0` · ~154 KiB gzip — a file-explorer preset over `<lr-tree>` + `<lr-file-icon>`: path-keyed nodes with git-status/diff-count badges, lazy directory loading...
- `lr-env-list` · lr-env-list.js · `stable` since `4.0.0` · ~59 KiB gzip — masked key/value list for environment variables and secrets, with per-row reveal and copy.
- `lr-description-list` · lr-description-list.js · `experimental` since `35.0.0` · ~65 KiB gzip — A semantic description list for the facts in a detail panel.
- `lr-document-library` · lr-document-library.js · `stable` since `4.1.0` · ~263 KiB gzip — a searchable, filterable inventory of documents with versions, tags, owners, freshness, and bulk selection.
- `lr-graph-query-builder` · lr-graph-query-builder.js · `stable` since `4.1.0` · ~165 KiB gzip — an editor for a single typed relationship/path filter (`GraphQuery`) over a knowledge graph: start/end entity anchors, relationship-type...
- `lr-condition-builder` · lr-condition-builder.js · `stable` since `9.0.0` · ~269 KiB gzip — a composable structured-condition builder for tabular/dashboard data: a flat list of field/operator/value condition rows combined with...
- `lr-treemap` · lr-treemap.js · `experimental` since `32.0.0` · ~67 KiB gzip — A peer-free SVG treemap.
- `lr-sankey` · lr-sankey.js · `experimental` since `32.0.0` · ~67 KiB gzip — A peer-free SVG Sankey chart for weighted flows across stages.
- `lr-chord` · lr-chord.js · `experimental` since `32.0.0` · ~66 KiB gzip — A peer-free SVG chord chart for symmetric co-occurrence data.
- `lr-choropleth` · lr-choropleth.js · `experimental` since `32.0.0` · ~64 KiB gzip — A peer-free SVG choropleth for caller-supplied GeoJSON or TopoJSON.
- `lr-bar-list` · lr-bar-list.js · `experimental` since `33.2.0` · ~62 KiB gzip — a ranked list of horizontal bars rendered as plain DOM, each row carrying its real label over the bar and its formatted value at the...
- `lr-radial-bar` · lr-radial-bar.js · `experimental` since `33.2.0` · ~44 KiB gzip — concentric progress arcs, one ring per category, drawn as SVG from design tokens and read as a plain list.
- `lr-category-bar` · lr-category-bar.js · `experimental` since `33.2.0` · ~48 KiB gzip — one horizontal bar split into consecutive threshold ranges, with an optional marker pointing at a value on the same scale.
- `lr-todo-list` · lr-todo-list.js · `experimental` since `33.9.0` · ~70 KiB gzip — A disclosure listing actionable items in priority order, with completed items last.
- `lr-time-strip` · lr-time-strip.js · `experimental` since `33.10.0` · ~61 KiB gzip — Displays intervals on a continuous numeric axis.
- `lr-tile-map` · lr-tile-map.js · `experimental` since `35.0.0` · ~42 KiB gzip — Peer-free geographic comparison using equal-sized tiles, a sequential legend and a ranked native data table.
- `lr-pivot-table` · lr-pivot-table.js · `experimental` since `36.2.0` · ~71 KiB gzip — a read-only cross-tab that aggregates host records into row and column dimensions and measures, with subtotals, grand totals, collapsible...
- `lr-data-view` · lr-data-view.js · `experimental` since `36.2.0` · ~338 KiB gzip — a titled panel that shows one dataset as a table, a bar chart or a pie chart, switched from icon-only header toggles, with a value-column...
- `lr-kanban` · lr-kanban.js · `experimental` since `36.2.0` · ~58 KiB gzip — An accessible multi-column board of cards with optional swimlanes, work-in-progress limits, keyboard and pointer card movement, and...
- `lr-scheduler` · lr-scheduler.js · `experimental` since `36.2.0` · ~74 KiB gzip — day, week and work-week time-grid views of the same events `lr-calendar` shows by month.
- `lr-gantt` · lr-gantt.js · `experimental` since `37.0.0` · ~84 KiB gzip — a horizontal time chart of hierarchical tasks beside a task table, with a resource timeline view of the same records.
- `lr-log-viewer` · lr-log-viewer.js · `experimental` since `38.3.0` · ~80 KiB gzip — peer-free virtualized structured log viewer for observability, CI pipelines, and AI agent runtime logs.
- `lr-waterfall-chart` · lr-waterfall-chart.js · `experimental` since `38.3.0` · ~59 KiB gzip — peer-free inline SVG waterfall bridge chart for financial variance, budget attribution, and cumulative feature-contribution breakdowns.
- `lr-flame-graph` · lr-flame-graph.js · `experimental` since `38.3.0` · ~66 KiB gzip — a peer-free Canvas 2D and accessible overlay flame graph for CPU/latency profiling and recursive AI agent token, cost, or latency...
- `lr-org-chart` · lr-org-chart.js · `experimental` since `unreleased` · ~73 KiB gzip — A peer-free org chart for reporting hierarchies with vertical and horizontal tidy tree layouts.

## Layout, navigation & structure — `components/layout/` (44)

- `lr-multi-split` · lr-multi-split.js · `stable` since `9.0.0` · ~86 KiB gzip — resizable panels for dashboard layouts.
- `lr-split-panel` · lr-split-panel.js · `stable` since `8.0.0` · ~49 KiB gzip — an accessible, draggable two-pane layout.
- `lr-widget` · lr-widget.js · `stable` since `4.0.0` · ~82 KiB gzip — a titled panel shell with an optional collapse toggle and an optional fullscreen-expand toggle.
- `lr-carousel` · lr-carousel.js · `stable` since `4.0.0` · ~62 KiB gzip — a scroll-snap carousel for arbitrary slotted content.
- `lr-carousel-item` · lr-carousel-item.js · `stable` since `4.0.0` · ~34 KiB gzip — an optional semantic wrapper for one child of `<lr-carousel>`.
- `lr-button-group` · lr-button-group.js · `stable` since `4.0.0` · ~38 KiB gzip — a responsive grouping primitive for related actions.
- `lr-scroller` · lr-scroller.js · `stable` since `4.0.0` · ~44 KiB gzip — a responsive overflow surface with optional previous and next controls.
- `lr-tab-group` · lr-tab-group.js · `stable` since `8.0.0` · ~117 KiB gzip — a tab strip composed from direct `<lr-tab panel="x">` and `<lr-tab-panel name="x">` children.
- `lr-stepper` · lr-stepper.js · `stable` since `4.0.0` · ~63 KiB gzip — ordered multi-step wizard/form navigation: label + index per step, current/completed/locked/error state, click-to-jump.
- `lr-tab` · lr-tab.js · `stable` since `8.0.0` · ~36 KiB gzip — one tab in a `<lr-tab-group>`'s strip.
- `lr-step` · lr-step.js · `experimental` since `32.1.0` · ~41 KiB gzip — one stage inside a child-driven `<lr-stepper>`: its position marker, label, optional description and completion status.
- `lr-tab-panel` · lr-tab-panel.js · `stable` since `8.0.0` · ~34 KiB gzip — the content revealed by the `<lr-tab>` whose `panel` matches this element's `name`.
- `lr-control-group` · lr-control-group.js · `stable` since `4.0.0` · ~38 KiB gzip — a responsive layout primitive for a row of mixed form controls and action buttons (e.g. a segmented metric switcher beside a compact...
- `lr-reorder-list` · lr-reorder-list.js · `stable` since `6.0.0` · ~65 KiB gzip — a generic vertical list of `<lr-reorder-item>` rows, reorderable via per-row move-up/move-down buttons (always available) or...
- `lr-reorder-item` · lr-reorder-item.js · `stable` since `6.0.0` · ~53 KiB gzip — one row inside `<lr-reorder-list>`.
- `lr-segmented` · lr-segmented.js · `stable` since `4.0.0` · ~50 KiB gzip — a single-select button row with the WAI-ARIA APG `radiogroup` contract built in: `role="radiogroup"`/`role="radio"`, roving tabindex...
- `lr-virtual-list` · lr-virtual-list.js · `stable` since `4.0.0` · ~67 KiB gzip — a generic windowed/virtualized list host.
- `lr-app-rail` · lr-app-rail.js · `stable` since `4.0.0` · ~115 KiB gzip — the library's application sidebar, a responsive navigation rail across three presentations as the *viewport* narrows (not this element's...
- `lr-app-rail-item` · lr-app-rail-item.js · `stable` since `4.0.0` · ~74 KiB gzip — an explicit icon/label navigation item for `<lr-app-rail>`.
- `lr-app-rail-group` · lr-app-rail-group.js · `stable` since `16.0.0` · ~47 KiB gzip — a titled section of navigation items inside `<lr-app-rail>`.
- `lr-bottom-nav` · lr-bottom-nav.js · `experimental` since `38.4.0` · ~78 KiB gzip — the navigation bar at the bottom edge of a phone screen: three to five `<lr-app-rail-item>` links that share the width equally, each with...
- `lr-responsive-panel` · lr-responsive-panel.js · `stable` since `4.0.0` · ~91 KiB gzip — the same slotted content either docked inline in the page's normal layout flow (desktop) or presented as a full-screen/ bottom-sheet...
- `lr-menu-label` · lr-menu-label.js · `stable` since `8.0.0` · ~34 KiB gzip — a non-interactive section heading inside `<lr-menu>`'s default slot.
- `lr-menu` · lr-menu.js · `stable` since `4.0.0` · ~94 KiB gzip — the inline semantic controller mapped from `<sl-menu>`.
- `lr-menu-item` · lr-menu-item.js · `stable` since `4.0.0` · ~53 KiB gzip — a single action row inside `<lr-menu>`'s default slot.
- `lr-dropdown-item` · lr-dropdown-item.js · `stable` since `4.0.0` · ~95 KiB gzip — the Web Awesome-compatible name for a menu item.
- `lr-menubar` · lr-menubar.js · `stable` since `21.0.0` · ~99 KiB gzip — Horizontal application menubar with roving focus, RTL-aware arrow navigation, typeahead and hover switching.
- `lr-menubar-item` · lr-menubar-item.js · `stable` since `21.0.0` · ~97 KiB gzip — A menu title or plain action in an application menubar.
- `lr-dock-panel` · lr-dock-panel.js · `stable` since `4.0.0` · ~49 KiB gzip — a single panel docked to one edge of whatever contains it, resizable by dragging its inner edge.
- `lr-card` · lr-card.js · `stable` since `4.0.0` · ~52 KiB gzip — a generic, styled bordered content container: the "small bordered surface with padding" idiom common to hero highlights, clickable grid...
- `lr-command-palette` · lr-command-palette.js · `stable` since `4.0.0` · ~83 KiB gzip — searchable application command menu with keyboard navigation.
- `lr-details` · lr-details.js · `stable` since `4.0.0` · ~49 KiB gzip — an accessible disclosure panel.
- `lr-accordion` · lr-accordion.js · `stable` since `4.0.0` · ~42 KiB gzip — coordinates accessible, vertically stacked expandable sections.
- `lr-accordion-item` · lr-accordion-item.js · `stable` since `4.0.0` · ~47 KiB gzip — an accessible expandable section for `<lr-accordion>`.
- `lr-breadcrumb` · lr-breadcrumb.js · `stable` since `4.0.0` · ~39 KiB gzip — a responsive navigation trail.
- `lr-breadcrumb-item` · lr-breadcrumb-item.js · `stable` since `4.0.0` · ~38 KiB gzip — one link, button, or current-page label in a breadcrumb.
- `lr-dashboard-grid` · lr-dashboard-grid.js · `stable` since `4.1.0` · ~212 KiB gzip — a responsive, keyboard-accessible widget grid: positions `layout` entries (`LyraDashboardCell`: `x`/`y`/`w`/`h` grid units + a widget...
- `lr-drilldown-panel` · lr-drilldown-panel.js · `stable` since `4.1.0` · ~196 KiB gzip — a controlled navigation and category shell for related evidence, documents, entities, and host-rendered agent runs.
- `lr-filter-bar` · lr-filter-bar.js · `stable` since `4.1.0` · ~302 KiB gzip — a row of dashboard filters, each declared by the host (`filters`) rather than invented by this component: every filter composes an...
- `lr-page` · lr-page.js · `stable` since `8.0.0` · ~73 KiB gzip — a semantic application/page shell that derives its mobile or desktop presentation from its own allocated inline size.
- `lr-navigation-menu` · lr-navigation-menu.js · `stable` since `21.0.0` · ~90 KiB gzip — a site-header navigation bar following the WAI-ARIA disclosure navigation pattern: a `nav` landmark holding a list of...
- `lr-navigation-menu-item` · lr-navigation-menu-item.js · `stable` since `21.0.0` · ~74 KiB gzip — one entry of an `<lr-navigation-menu>` bar: a link, a disclosure trigger with a flyout panel, or a plain button.
- `lr-section-nav` · lr-section-nav.js · `experimental` since `35.0.0` · ~40 KiB gzip — A sticky navigation landmark for sections in a same-root container.
- `lr-masonry` · lr-masonry.js · `experimental` since `38.3.0` · ~45 KiB gzip — a responsive variable-height masonry/waterfall layout container.

## Overlays, status & feedback — `components/overlays/` (26)

- `lr-toast` · lr-toast.js · `stable` since `4.0.0` · ~61 KiB gzip — one placement-specific stacking toast region.
- `lr-toast-item` · lr-toast-item.js · `stable` since `4.0.0` · ~56 KiB gzip — a single toast notification.
- `lr-empty` · lr-empty.js · `stable` since `4.0.0` · ~50 KiB gzip — a generic empty/no-data state.
- `lr-skeleton` · lr-skeleton.js · `stable` since `4.0.0` · ~41 KiB gzip — a loading placeholder mirroring the public Web Awesome/Shoelace skeleton surface under the `lr-` prefix.
- `lr-drawer` · lr-drawer.js · `stable` since `4.0.0` · ~77 KiB gzip — a modal panel anchored to one logical edge of the viewport.
- `lr-dialog` · lr-dialog.js · `stable` since `4.0.0` · ~76 KiB gzip — a general-purpose modal/overlay.
- `lr-chip` · lr-chip.js · `stable` since `4.0.0` · ~52 KiB gzip — a small, content-agnostic pill for a short label: a tag, an active-filter/scope indicator, etc. Distinct from `<lr-attachment-chip>`...
- `lr-chip-group` · lr-chip-group.js · `stable` since `4.0.0` · ~46 KiB gzip — a flex-wrap container for a set of `<lr-chip>` children (plain light-DOM composition — direct children are the chips, the same shape...
- `lr-kbd` · lr-kbd.js · `stable` since `4.0.0` · ~38 KiB gzip — a small chip representing a keyboard shortcut, rendering the platform-appropriate glyph for cross-platform modifier keys (⌘ on macOS...
- `lr-popup` · lr-popup.js · `stable` since `8.0.0` · ~53 KiB gzip — the low-level anchored-positioning primitive.
- `lr-popover` · lr-popover.js · `stable` since `4.0.0` · ~83 KiB gzip — a light-dismiss floating surface, click-triggered by default.
- `lr-tooltip` · lr-tooltip.js · `stable` since `4.0.0` · ~84 KiB gzip — a localized tooltip for a consumer-owned trigger.
- `lr-dropdown` · lr-dropdown.js · `stable` since `4.0.0` · ~115 KiB gzip — a trigger-owned action menu.
- `lr-context-menu` · lr-context-menu.js · `stable` since `21.0.0` · ~118 KiB gzip — turns any slotted region into a context-menu target.
- `lr-spinner` · lr-spinner.js · `stable` since `4.0.0` · ~43 KiB gzip — an indeterminate busy indicator.
- `lr-progress-bar` · lr-progress-bar.js · `stable` since `4.0.0` · ~46 KiB gzip — a determinate or indeterminate progress indicator.
- `lr-progress-ring` · lr-progress-ring.js · `stable` since `4.0.0` · ~46 KiB gzip — a circular determinate or indeterminate progress indicator.
- `lr-badge` · lr-badge.js · `stable` since `4.0.0` · ~39 KiB gzip — a compact status label.
- `lr-tag` · lr-tag.js · `stable` since `4.0.0` · ~53 KiB gzip — the compact badge treatment with tag semantics: the same `variant`/`size`/ `appearance`/`pill`/`attention` surface as `<lr-badge>`, plus...
- `lr-alert` · lr-alert.js · `stable` since `8.0.0` · ~71 KiB gzip — a closed-by-default inline alert that can also move into the shared toast stack.
- `lr-callout` · lr-callout.js · `stable` since `4.0.0` · ~64 KiB gzip — an inline message surface for status, warning, and error content.
- `lr-rating` · lr-rating.js · `stable` since `4.0.0` · ~55 KiB gzip — a keyboard-accessible star rating control.
- `lr-help` · lr-help.js · `experimental` since `32.0.0` · ~114 KiB gzip — a compact "?" explanation disclosure: an `<lr-icon-button>` trigger that opens an `<lr-popover>` holding the slotted explanation.
- `lr-notification-list` · lr-notification-list.js · `experimental` since `35.0.0` · ~100 KiB gzip — Displays an inbox of controlled notification records in their supplied order.
- `lr-action-bar` · lr-action-bar.js · `experimental` since `38.3.0` · ~68 KiB gzip — a floating or sticky contextual bulk-action toolbar for multi-selection workflows (`"N selected"`, primary slotted actions, optional...
- `lr-sheet` · lr-sheet.js · `experimental` since `38.3.0` · ~72 KiB gzip — An interactive bottom sheet with multiple snap positions (detents) that can attach to any logical viewport edge.

## Utilities, formatting & observers — `components/utility/` (26)

- `lr-export-button` · lr-export-button.js · `stable` since `4.0.0` · ~80 KiB gzip — a CSV/JSON download button, single-format or a format-choice menu.
- `lr-copy-button` · lr-copy-button.js · `stable` since `4.0.0` · ~101 KiB gzip — a standalone icon-only copy-to-clipboard affordance for a plain single/multi-line text value in a layout the consumer controls (e.g....
- `lr-resize-observer` · lr-resize-observer.js · `stable` since `4.0.0` · ~38 KiB gzip — observes the first-party or consumer-owned elements in its default slot and emits typed resize entries.
- `lr-intersection-observer` · lr-intersection-observer.js · `stable` since `4.0.0` · ~41 KiB gzip — observes slotted targets entering or leaving a viewport and emits the native intersection entries without adding layout or requiring...
- `lr-mutation-observer` · lr-mutation-observer.js · `stable` since `4.0.0` · ~39 KiB gzip — observes element children in the default slot and forwards native mutation records as a composed event.
- `lr-json-viewer` · lr-json-viewer.js · `stable` since `4.0.0` · ~110 KiB gzip — a collapsible, copyable tree view for an arbitrary JSON-serializable value (object/array/string/number/boolean/null/ undefined).
- `lr-live-region` · lr-live-region.js · `stable` since `4.0.0` · ~39 KiB gzip — a visually-hidden ARIA live region that throttles and coalesces announcements instead of relaying every call verbatim.
- `lr-poll-status` · lr-poll-status.js · `stable` since `4.0.0` · ~43 KiB gzip — a "next scheduled refresh" countdown with a built-in pause control: a ticking `M:SS` display counting down to the next scheduled action...
- `lr-mention-popover` · lr-mention-popover.js · `stable` since `4.0.0` · ~77 KiB gzip — a caret-anchored, keyboard-navigable popover for `@`-mention and `/`-slash-command autocomplete inside a plain-text...
- `lr-diff-view` · lr-diff-view.js · `stable` since `4.0.0` · ~101 KiB gzip — a real two-string line diff (Myers' algorithm in linear space), rendered as interleaved unified-diff output -- not diff-flavored syntax...
- `lr-icon` · lr-icon.js · `stable` since `4.0.0` · ~56 KiB gzip — an SVG icon primitive.
- `lr-visually-hidden` · lr-visually-hidden.js · `stable` since `8.0.0` · ~34 KiB gzip — hides its content from sight while leaving it in the accessibility tree, so screen readers still announce it.
- `lr-divider` · lr-divider.js · `stable` since `4.0.0` · ~46 KiB gzip — a themeable semantic separator.
- `lr-format-number` · lr-format-number.js · `stable` since `4.0.0` · ~37 KiB gzip — locale-aware `Intl.NumberFormat` output.
- `lr-format-date` · lr-format-date.js · `stable` since `4.0.0` · ~36 KiB gzip — locale-aware `Intl.DateTimeFormat` output.
- `lr-format-bytes` · lr-format-bytes.js · `stable` since `4.0.0` · ~36 KiB gzip — locale-aware byte-size formatting.
- `lr-format-duration` · lr-format-duration.js · `experimental` since `35.0.0` · ~36 KiB gzip — Displays an elapsed duration in the effective locale.
- `lr-relative-time` · lr-relative-time.js · `stable` since `4.0.0` · ~36 KiB gzip — locale-aware relative time that can refresh automatically.
- `lr-known-date` · lr-known-date.js · `stable` since `4.0.0` · ~77 KiB gzip — a date a user already knows (a birthdate, a passport issue/expiry date) collected as three plain, labeled day/month/year number fields in...
- `lr-random-content` · lr-random-content.js · `stable` since `4.0.0` · ~55 KiB gzip — displays a randomly (or sequentially) chosen subset of its slotted children and hides the rest, for A/B copy testing, testimonial/quote...
- `lr-tour` · lr-tour.js · `stable` since `4.0.0` · ~79 KiB gzip — a spotlight-and-step guided walkthrough for first-run onboarding.
- `lr-style-panel` · lr-style-panel.js · `experimental` since `32.0.0` · ~257 KiB gzip — ready-made appearance controls bound to the document style runtime (`setLyraStyle()`/`getLyraStyle()` from `theme.js`): colour mode...
- `lr-counter` · lr-counter.js · `experimental` since `32.1.0` · ~41 KiB gzip — counts down to a date (or for a duration) or up from one, ticking through years, months, days, hours, minutes and seconds with...
- `lr-number-ticker` · lr-number-ticker.js · `experimental` since `32.1.0` · ~43 KiB gzip — counts to `value` when it scrolls into view, formatting every frame with `Intl.NumberFormat` in the effective locale.
- `lr-transfer-manager` · lr-transfer-manager.js · `experimental` since `33.3.0` · ~128 KiB gzip — Displays caller-controlled transfers, per-item and overall progress, throughput and remaining time.
- `lr-element-picker` · lr-element-picker.js · `experimental` since `34.0.0` · ~55 KiB gzip — lets a user pick an element on the page, the way browser developer tools do.

## Media, files & maps — `components/media/` (29)

- `lr-flag` · lr-flag.js · `stable` since `4.0.0` · ~47 KiB gzip — a country/language flag.
- `lr-sequence-playback` · lr-sequence-playback.js · `stable` since `9.0.0` · ~47 KiB gzip — steps a current index through `[0, itemCount)` on a fixed interval (play/pause), the common building block behind ad-hoc play-timers in...
- `lr-map` · lr-map.js · `stable` since `4.0.0` · ~341 KiB gzip — modular MapLibre-compatible web-component map with declarative legend, choropleth, markers, `dataLayers`, overlays, anchors, drawing...
- `lr-map-anchor` · lr-map-anchor.js · `stable` since `30.1.0` · ~40 KiB gzip — rich, interactive content anchored to a coordinate of its `<lr-map>`.
- `lr-drop-zone` · lr-drop-zone.js · `stable` since `16.0.0` · ~49 KiB gzip — a drag-and-drop region wrapper with no file input of its own.
- `lr-file-input` · lr-file-input.js · `stable` since `4.0.0` · ~78 KiB gzip — a drag-drop + click-to-browse file dropzone.
- `lr-image-comparer` · lr-image-comparer.js · `stable` since `4.0.0` · ~46 KiB gzip — compares two slotted surfaces with a keyboard- accessible range divider.
- `lr-zoomable-frame` · lr-zoomable-frame.js · `stable` since `4.0.0` · ~51 KiB gzip — a sandboxed iframe preview with discrete zoom controls.
- `lr-pan-zoom` · lr-pan-zoom.js · `stable` since `8.0.0` · ~50 KiB gzip — a scrollable frame for inspecting slotted or image content at a bounded zoom level.
- `lr-attachment-chip` · lr-attachment-chip.js · `stable` since `4.0.0` · ~47 KiB gzip — a compact chip representing one file queued for (or already part of) a chat message: a composer's pre-send attachment tray, or a sent...
- `lr-file-icon` · lr-file-icon.js · `stable` since `4.0.0` · ~40 KiB gzip — Displays a file-format badge from a MIME type: an unlocalized format token or generic glyph, with a localized accessible name.
- `lr-media-card` · lr-media-card.js · `stable` since `4.0.0` · ~45 KiB gzip — a lightweight inline preview for one already-sent, already-available attachment inside a rendered chat message body (e.g. plugged into...
- `lr-attachment-trigger` · lr-attachment-trigger.js · `stable` since `4.0.0` · ~137 KiB gzip — a compact attach affordance designed for a chat composer's start slot (see `<lr-chat-composer>`'s own `start` slot, which this drops...
- `lr-avatar` · lr-avatar.js · `stable` since `4.0.0` · ~37 KiB gzip — a small, fixed-size identity marker: an image, an `icon`-slotted fallback glyph, or an initials fallback, in that priority order.
- `lr-animated-image` · lr-animated-image.js · `stable` since `4.0.0` · ~39 KiB gzip — displays an animated GIF/APNG/WebP with a play/pause control, defaulting to a frozen first frame both at rest and automatically under...
- `lr-animation` · lr-animation.js · `stable` since `4.0.0` · ~41 KiB gzip — `<lr-animation>` declaratively animates its single slotted child through the native Web Animations API: a small curated preset catalog...
- `lr-avatar-group` · lr-avatar-group.js · `stable` since `4.0.0` · ~43 KiB gzip — stacks a set of slotted `<lr-avatar>` children into a single overlapping row (negative-margin overlap, ring border so each circle reads...
- `lr-lightbox` · lr-lightbox.js · `stable` since `4.0.0` · ~98 KiB gzip — a full-screen, modal, click-to-enlarge image and video viewer with prev/next navigation across an ordered set of media.
- `lr-lightbox-item` · lr-lightbox-item.js · `stable` since `32.1.0` · ~38 KiB gzip — one image or video of an `<lr-lightbox>`, wrapping the thumbnail that opens it.
- `lr-qr-code` · lr-qr-code.js · `stable` since `4.0.0` · ~49 KiB gzip — encodes `value` as a QR symbol with the optional `qrcode` peer dependency (Reed-Solomon error correction and every other algorithmic step...
- `lr-image-viewer` · lr-image-viewer.js · `stable` since `4.0.0` · ~89 KiB gzip — full pan/zoom raster-image viewer with labeled region highlights and opt-in region annotation, the landing surface for `region`-anchored...
- `lr-av-player` · lr-av-player.js · `stable` since `4.0.0` · ~121 KiB gzip — audio/video player built on a native `<audio>`/`<video>` element, plus a cue transcript synced to `currentTime`, `time-range`...
- `lr-video` · lr-video.js · `experimental` since `8.0.0` · ~100 KiB gzip — a native, inline video player with three custom-control presets, selectable captions, fullscreen and picture-in-picture capability gates...
- `lr-video-playlist` · lr-video-playlist.js · `experimental` since `8.0.0` · ~107 KiB gzip — a direct-child `<lr-video>` playlist with a navigable current-item list.
- `lr-image-editor` · lr-image-editor.js · `experimental` since `33.3.0` · ~111 KiB gzip — Edits a photo locally and exports the edited crop at its original pixel density.
- `lr-audio-waveform` · lr-audio-waveform.js · `experimental` since `36.2.0` · ~68 KiB gzip — a compact player for one audio clip: its waveform, a play/pause button, seeking along the waveform, and an optional trim selection whose...
- `lr-barcode` · lr-barcode.js · `experimental` since `38.3.0` · ~48 KiB gzip — zero-dependency, pure-SVG 1D barcode generator, companion to `<lr-qr-code>`.
- `lr-barcode-scanner` · lr-barcode-scanner.js · `experimental` since `unreleased` · ~58 KiB gzip — peer-free live camera and image-file barcode scanner, companion to `<lr-barcode>` and `<lr-qr-code>`.
- `lr-audio-player` · lr-audio-player.js · `experimental` since `unreleased` · ~64 KiB gzip — peer-free accessible audio player with custom Lyra controls and built-in playlist support for audiobooks, podcasts, courses, and spoken...

## Charts — `components/charts/` (14)

- `lr-chart` · lr-chart.js · `stable` since `4.0.0` · ~144 KiB gzip — Core Chart.js wrapper supporting simplified `datasets`/`labels`/`type` inputs, prepared and spatial summaries, and a raw `config`...
- `lr-lite-chart` · lr-lite-chart.js · `stable` since `4.0.0` · ~155 KiB gzip — Peer-free SVG chart rendering grouped or stacked bars, multi-series lines, scatter plots, and single-series pie or doughnut charts with...
- `lr-line-chart` · lr-line-chart.js · `stable` since `4.0.0` · ~145 KiB gzip — `<lr-chart>` with a `"line"` default and the mirrored writable type.
- `lr-bar-chart` · lr-bar-chart.js · `stable` since `4.0.0` · ~144 KiB gzip — `<lr-chart>` with a `"bar"` default.
- `lr-pie-chart` · lr-pie-chart.js · `stable` since `4.0.0` · ~145 KiB gzip — `<lr-chart>` with a `"pie"` default and the mirrored writable type.
- `lr-doughnut-chart` · lr-doughnut-chart.js · `stable` since `4.0.0` · ~145 KiB gzip — `<lr-chart>` with a `"doughnut"` default and the mirrored writable type.
- `lr-radar-chart` · lr-radar-chart.js · `stable` since `4.0.0` · ~145 KiB gzip — `<lr-chart>` with a `"radar"` default and the mirrored writable type.
- `lr-polar-area-chart` · lr-polar-area-chart.js · `stable` since `4.0.0` · ~145 KiB gzip — `<lr-chart>` with a `"polarArea"` default and the mirrored writable type.
- `lr-bubble-chart` · lr-bubble-chart.js · `stable` since `4.0.0` · ~145 KiB gzip — `<lr-chart>` with a `"bubble"` default and the mirrored writable type.
- `lr-scatter-chart` · lr-scatter-chart.js · `stable` since `4.0.0` · ~148 KiB gzip — `<lr-chart>` with a `"scatter"` default and the mirrored writable type.
- `lr-histogram` · lr-histogram.js · `stable` since `4.0.0` · ~228 KiB gzip — `<lr-histogram>` counts numeric observations in automatic equal-width bins or fixed intervals from `binEdges`.
- `lr-histogram-core` · lr-histogram-core.js · `experimental` since `35.1.0` · ~166 KiB gzip — `<lr-histogram-core>` is the builtin-only variant of `<lr-histogram>`.
- `lr-box-plot` · lr-box-plot.js · `stable` since `4.0.0` · ~80 KiB gzip — a box-and-whisker chart from precomputed five-number summaries (no raw sample data is shipped to the browser).
- `lr-chart-3d` · lr-chart-3d.js · `stable` since `30.0.0` · ~59 KiB gzip — a bounded three-dimensional scatter, bubble or source-order line chart over immutable typed columns, with an always-available accessible...

## Document & file viewers — `components/viewers/` (25 + 2 companions)

- `lr-document-preview` · lr-document-preview.js · `stable` since `4.0.0` · ~72 KiB gzip — a format-dispatching viewer for one document/ attachment, plus the visual state machine for an async server-side conversion a host app...
- `lr-document-viewer` · lr-document-viewer.js · `stable` since `4.0.0` · ~122 KiB gzip — An embedded viewer for documents with inline or modal presentation and pluggable MIME-type renderers.
- `lr-docx-viewer` · lr-docx-viewer.js · `stable` since `4.0.0` · ~119 KiB gzip — Renders a DOCX document as sanitized semantic HTML using the optional `mammoth` converter and `dompurify` sanitizer peers.
- `lr-email-viewer` · lr-email-viewer.js · `stable` since `4.0.0` · ~92 KiB gzip — Parses `.eml` messages with the optional `postal-mime` peer and Outlook `.msg` (OLE2/CFBF) messages with a built-in lazy parser...
- `lr-calendar-viewer` · lr-calendar-viewer.js · `stable` since `4.0.0` · ~74 KiB gzip — Parses `.ics` calendars with the optional `ical.js` peer and renders each VEVENT as plain text, preserving summaries, DATE/DATE-TIME...
- `lr-archive-viewer` · lr-archive-viewer.js · `stable` since `4.0.0` · ~106 KiB gzip — Lists names and declared uncompressed sizes in a ZIP archive without rendering entry contents or loading an archive parser.
- `lr-ebook-viewer` · lr-ebook-viewer.js · `stable` since `4.0.0` · ~88 KiB gzip — Renders an EPUB with the optional `epubjs` peer.
- `lr-pptx-viewer` · lr-pptx-viewer.js · `stable` since `4.0.0` · ~132 KiB gzip — Best-effort client-side PPTX viewer with optional `@aiden0z/pptx-renderer`.
- `lr-svg-viewer` · lr-svg-viewer.js · `stable` since `4.0.0` · ~111 KiB gzip — Fetches and safely renders an inline SVG document.
- `lr-html-viewer` · lr-html-viewer.js · `stable` since `4.0.0` · ~81 KiB gzip — Fetches and safely renders an inline HTML document.
- `lr-dataset-viewer` · lr-dataset-viewer.js · `stable` since `4.0.0` · ~115 KiB gzip — Fetches delimited text or Apache Parquet datasets and renders a virtualized, accessible data table: a `role="table"` container with a...
- `lr-contact-viewer` · lr-contact-viewer.js · `stable` since `4.0.0` · ~76 KiB gzip — Fetches a vCard document and renders one accessible card per contact.
- `lr-pdf-viewer` · lr-pdf-viewer.js · `stable` since `4.0.0` · ~202 KiB gzip — Fetches PDF bytes and renders their pages with the optional `pdfjs-dist` peer.
- `lr-spreadsheet-viewer` · lr-spreadsheet-viewer.js · `stable` since `4.0.0` · ~208 KiB gzip — Fetches and renders Excel workbooks (`.xlsx`, `.xlsm`, `.xlsb`, legacy `.xls`) and `.ods` files with virtualized rows and sheet tabs.
- `lr-csv-viewer` · lr-csv-viewer.js · `stable` since `4.0.0` · ~106 KiB gzip — Fetches CSV text, parses quoted fields with PapaParse, and virtualizes its rows.
- `lr-include` · lr-include.js · `stable` since `4.0.0` · ~71 KiB gzip — `<lr-include>` loads an HTML fragment from `src` and transcludes it into the page as sanitized light-DOM content, so the fragment...
- `lr-highlight-layer` · lr-highlight-layer.js · `stable` since `4.0.0` · ~46 KiB gzip — a presentational overlay that paints highlight rectangles (percent-of-box coordinates) over positioned content and owns their activation...
- `lr-page-rail` · lr-page-rail.js · `stable` since `4.0.0` · ~87 KiB gzip — a virtualized vertical thumbnail rail for page-addressed documents, with per-page highlight heat markers.
- `lr-notebook-viewer` · lr-notebook-viewer.js · `stable` since `4.0.0` · ~226 KiB gzip — read-only Jupyter notebook (nbformat 4.x) renderer, composing existing components per cell.
- `lr-xml-viewer` · lr-xml-viewer.js · `stable` since `4.0.0` · ~121 KiB gzip — collapsible, copyable, `DOMParser`-based tree view for XML documents, supporting elements with attributes, text, comments, CDATA...
- `lr-document-compare` · lr-document-compare.js · `stable` since `4.1.0` · ~133 KiB gzip — side-by-side or inline comparison of two document versions, composed entirely from two existing primitives rather than reimplementing...
- `lr-geojson-viewer` · lr-geojson-viewer.js · `stable` since `9.0.0` · ~428 KiB gzip — document-registry bridge rendering a fetched GeoJSON file, or already-parsed host `data` under the same validation and ceilings, through...
- `lr-model-viewer` · lr-model-viewer.js · `stable` since `30.0.0` · ~60 KiB gzip — Bounded static 3D model and point-cloud viewer with a persistent text alternative.
- `lr-docx-editor` · @aceshooting/lyra-docs/docx/editor · `experimental` since `0.1.0` — Experimental DOCX editing surface.
- `lr-xlsx-editor` · @aceshooting/lyra-docs/xlsx/editor · `experimental` since `unreleased` — Experimental spreadsheet editor for `.xlsx`, `.xlsm`, `.xltx` and `.xltm` files.
- `lr-openapi-viewer` · lr-openapi-viewer.js · `experimental` since `35.0.0` · ~194 KiB gzip — OpenAPI 3 JSON reference with searchable operations grouped by their first tag.
- `lr-diagram-viewer` · lr-diagram-viewer.js · `experimental` since `38.3.0` · ~69 KiB gzip — sanitized diagram viewer for Mermaid-style flowcharts and sequence diagrams with live light/dark/accent token sync, pan/zoom toolbar...

## Conversation & chat UI — `components/conversation/` (36)

- `lr-markdown` · lr-markdown.js · `stable` since `4.0.0` · ~111 KiB gzip — sanitized Markdown-to-HTML rendering (GFM tables, fenced code blocks, links, blockquotes) built on the optional peer dependencies...
- `lr-markdown-core` · lr-markdown-core.js · `stable` since `4.0.0` · ~109 KiB gzip — a build-lean variant of `<lr-markdown>` for a consumer whose `languages` map already covers every language it will ever render.
- `lr-chat-message` · lr-chat-message.js · `stable` since `4.0.0` · ~46 KiB gzip — a role-based message bubble *shell* for a chat/ agent conversation surface.
- `lr-typing-indicator` · lr-typing-indicator.js · `stable` since `4.0.0` · ~40 KiB gzip — a purely presentational "assistant is responding" presence cue.
- `lr-chat-composer` · lr-chat-composer.js · `stable` since `4.0.0` · ~92 KiB gzip — the message input for a chat/agent conversation surface: an auto-resizing textarea plus a send/stop button.
- `lr-stream-status` · lr-stream-status.js · `stable` since `4.0.0` · ~68 KiB gzip — a compact status indicator for a single streaming connection (SSE, WebSocket, long-poll, …), with built-in heartbeat-aware stall detection.
- `lr-conversation-item` · lr-conversation-item.js · `stable` since `4.0.0` · ~49 KiB gzip — a selectable row representing one chat session in a history sidebar list.
- `lr-model-select` · lr-model-select.js · `stable` since `4.0.0` · ~106 KiB gzip — a provider/model picker that renders as a closed dropdown when a fixed `catalog` is available, or as a filterable free-text combobox when...
- `lr-streaming-text` · lr-streaming-text.js · `stable` since `4.0.0` · ~115 KiB gzip — a token-coalescing incremental text renderer for streaming assistant output, with an optional blinking cursor and auto-detected Markdown...
- `lr-streaming-text-core` · lr-streaming-text-core.js · `stable` since `16.0.0` · ~114 KiB gzip — a build-lean `<lr-streaming-text>` variant for a consumer whose `languages` and `languageLoaders` maps cover the fenced-code languages it...
- `lr-generation-metrics` · lr-generation-metrics.js · `stable` since `9.0.0` · ~38 KiB gzip — a compact, ticking status readout shown alongside an in-progress AI response: elapsed time, token count, and token-throughput, plus a...
- `lr-code-block` · lr-code-block.js · `stable` since `4.0.0` · ~88 KiB gzip — fenced code display with optional lazy syntax highlighting and a copy button.
- `lr-code-block-core` · lr-code-block-core.js · `stable` since `4.0.0` · ~85 KiB gzip — a build-lean variant of `<lr-code-block>` for a consumer whose `languages` map already covers every language it will ever render.
- `lr-model-settings-panel` · lr-model-settings-panel.js · `stable` since `4.0.0` · ~125 KiB gzip — a fixed composition of `<lr-model-select>` and `<lr-slider>` into one agent-configuration card: pick a provider's model, then tune its...
- `lr-audio-visualizer` · lr-audio-visualizer.js · `stable` since `4.0.0` · ~44 KiB gzip — a presentational, canvas-drawn voice-activity visualization.
- `lr-branch-picker` · lr-branch-picker.js · `stable` since `4.0.0` · ~44 KiB gzip — the "‹ Version 2 of 5 ›" navigator across regenerated/edited variants of one message.
- `lr-message-actions` · lr-message-actions.js · `stable` since `4.0.0` · ~138 KiB gzip — the per-message action toolbar for `<lr-chat-message>`'s `actions` slot: opt-in built-ins (copy / regenerate / edit / feedback) that emit...
- `lr-message-feedback` · lr-message-feedback.js · `stable` since `4.0.0` · ~78 KiB gzip — thumbs up/down for one assistant message, with an optional inline detail step (categorical reason chips + a free-text comment) that opens...
- `lr-push-to-talk` · lr-push-to-talk.js · `stable` since `4.0.0` · ~50 KiB gzip — a mic capture button owning the full `getUserMedia` + `MediaRecorder` lifecycle: permission request, recording, optional chunked...
- `lr-transcript-feed` · lr-transcript-feed.js · `stable` since `4.0.0` · ~58 KiB gzip — live captions for an in-progress voice session: speaker-grouped entries, interim-vs-final styling with in-place upgrades keyed by `id`...
- `lr-handoff-divider` · lr-handoff-divider.js · `stable` since `4.0.0` · ~36 KiB gzip — a labeled semantic separator marking control transfer between agents in a transcript ("Transferred to Research Agent"), with an optional...
- `lr-chat-viewport` · lr-chat-viewport.js · `stable` since `4.0.0` · ~61 KiB gzip — the transcript scroll container: owns stick-to-bottom behavior while an answer streams, the "jump to latest" pill, and the unread divider.
- `lr-suggestion-chips` · lr-suggestion-chips.js · `stable` since `4.0.0` · ~80 KiB gzip — starter prompts (empty thread) and follow-up suggestions (after a response) as a horizontally scrollable chip row; activation hands the...
- `lr-thread-list` · lr-thread-list.js · `stable` since `4.0.0` · ~164 KiB gzip — the conversation sidebar: a grouped, searchable list of chat sessions with pin/archive/delete/rename affordances.
- `lr-checkpoint` · lr-checkpoint.js · `stable` since `4.0.0` · ~39 KiB gzip — an inline conversation restore point: a labeled marker between messages whose Restore affordance confirms inline, then hands the host a...
- `lr-usage-badge` · lr-usage-badge.js · `stable` since `4.0.0` · ~71 KiB gzip — a compact, static resource strip for one message or run: tokens in/out, cost, latency, with a hover or keyboard-focus tooltip breakdown.
- `lr-widget-renderer` · lr-widget-renderer.js · `stable` since `4.0.0` · ~171 KiB gzip — renders an agent-streamed declarative JSON widget tree through an allowlisted `type -> lyra tag` registry (see `registry.ts`/`resolve.ts`...
- `lr-voice-picker` · lr-voice-picker.js · `stable` since `4.0.0` · ~109 KiB gzip — a TTS voice selector over a host-supplied `catalog`, mirroring `lr-model-select`'s closed-dropdown/free-text-combobox dual mode...
- `lr-agent-workspace` · lr-agent-workspace.js · `stable` since `4.2.0` · ~470 KiB gzip — a responsive, controlled shell for an AI conversation and its supporting agent state.
- `lr-message-parts` · lr-message-parts.js · `stable` since `7.0.0` · ~307 KiB gzip — renders ordered, interleavable provider-neutral AI message parts.
- `lr-prompt-input` · lr-prompt-input.js · `stable` since `7.0.0` · ~254 KiB gzip — a composed AI prompt surface combining the chat composer with attachments, model and voice selection, retrieval sources, mentions, slash...
- `lr-prompt-queue` · lr-prompt-queue.js · `stable` since `7.0.0` · ~94 KiB gzip — a controlled queue of follow-up prompts that can be edited, reordered, removed, or sent immediately while another agent turn is active.
- `lr-selection-toolbar` · lr-selection-toolbar.js · `stable` since `7.0.0` · ~89 KiB gzip — a nonmodal action toolbar positioned above selected text.
- `lr-realtime-session` · lr-realtime-session.js · `stable` since `7.0.0` · ~83 KiB gzip — a provider-neutral voice-session shell composing connection status, live activity, transcript, native capture, mute, interruption, and...
- `lr-comment-thread` · lr-comment-thread.js · `experimental` since `38.3.0` · ~65 KiB gzip — a peer-free collaboration and review comment thread for pull requests, documents, tickets, and dashboards.
- `lr-transcript-minimap` · lr-transcript-minimap.js · `experimental` since `unreleased` · ~95 KiB gzip — a narrow column of marks beside an `<lr-chat-viewport>`, one for each turn of a long conversation.

## Agent tooling, tool calls & evaluation — `components/agent-tools/` (43 + 3 companions)

- `lr-tool-call-chip` · lr-tool-call-chip.js · `stable` since `4.0.0` · ~61 KiB gzip — a compact inline pill representing one tool/ function call an agent made mid-conversation, e.g. `web_search: Searching web…` with a...
- `lr-tool-result-view` · lr-tool-result-view.js · `stable` since `4.0.0` · ~176 KiB gzip — renders a tool call's result via whichever custom renderer a host app has registered for it (see `registerToolRenderer()` in...
- `lr-tool-result-dialog` · lr-tool-result-dialog.js · `stable` since `4.0.0` · ~63 KiB gzip — a full tool-call detail overlay: a status/ duration header plus a `body` slot where a consumer typically places a `<lr-tab-group>` with...
- `lr-tool-select-dialog` · lr-tool-select-dialog.js · `stable` since `4.0.0` · ~104 KiB gzip — a category-grouped, filterable, searchable tool-enablement dialog for picking which agent tools are available in a conversation.
- `lr-thinking-panel` · lr-thinking-panel.js · `stable` since `4.0.0` · ~42 KiB gzip — a collapsible panel for an AI agent's intermediate reasoning/"thinking" transcript, kept visually and semantically distinct from its...
- `lr-stack-trace` · lr-stack-trace.js · `stable` since `4.0.0` · ~48 KiB gzip — parses common V8/JS-TS, Firefox/Safari, and Python stack traces into a leading message plus activatable frames, splitting...
- `lr-tool-approval-dialog` · lr-tool-approval-dialog.js · `stable` since `4.0.0` · ~161 KiB gzip — a human-in-the-loop gate: presents one proposed tool/function call (`toolName` + `args`) and blocks an agent from executing it until a...
- `lr-tool-param-form` · lr-tool-param-form.js · `stable` since `4.0.0` · ~171 KiB gzip — renders one form control per top-level property of a JSON Schema object, for ad hoc tool invocation or approval-editing UIs (e.g. "the...
- `lr-result-card` · lr-result-card.js · `stable` since `4.0.0` · ~36 KiB gzip — a small bordered card shell for a custom tool-result renderer's body (see `<lr-tool-result-view>`'s `registerToolRenderer()` in...
- `lr-result-field` · lr-result-field.js · `stable` since `4.0.0` · ~35 KiB gzip — a single label/value row, meant for use inside a `<lr-result-card>` body (though it works standalone too).
- `lr-compare-panel` · lr-compare-panel.js · `stable` since `4.0.0` · ~52 KiB gzip — side-by-side A/B output comparison with a winner vote (LMSYS-arena / LangSmith-pairwise style): two slotted panes, a vote bar...
- `lr-span-waterfall` · lr-span-waterfall.js · `stable` since `4.0.0` · ~119 KiB gzip — the horizontal-timeline projection of the same `LyraSpan[]` `<lr-trace-tree>` consumes: a time axis, one row per span in start order...
- `lr-task-list` · lr-task-list.js · `stable` since `4.0.0` · ~106 KiB gzip — a live, collapsible tracker for an agent's plan: ordered steps with per-step lifecycle status and one level of nested sub-steps, embedded...
- `lr-terminal` · lr-terminal.js · `stable` since `4.0.0` · ~87 KiB gzip — read-only ANSI console for streamed agent/tool output.
- `lr-trace-tree` · lr-trace-tree.js · `stable` since `4.0.0` · ~121 KiB gzip — a collapsible span hierarchy for one agent/LLM trace (Langfuse/LangSmith run-tree style): kind icon, name, status, an inline duration bar...
- `lr-activity-feed` · lr-activity-feed.js · `stable` since `4.0.0` · ~93 KiB gzip — an append-only streaming log of granular agent actions ("Searching the web…", "Read src/index.ts"), collapsing to a localized "Completed...
- `lr-commit-card` · lr-commit-card.js · `stable` since `4.0.0` · ~54 KiB gzip — compact commit summary (subject, author/time, diffstat, per-file changes) that links file rows out to a diff view.
- `lr-test-results` · lr-test-results.js · `stable` since `4.0.0` · ~127 KiB gzip — a pass/fail suite summary with per-status counts, status filter toggles, and per-test rows whose failures auto-expand by default and can...
- `lr-confirm-bar` · lr-confirm-bar.js · `stable` since `4.0.0` · ~150 KiB gzip — an inline, non-modal approve/deny block for one proposed action: the in-flow sibling of `<lr-tool-approval-dialog>` for confirmations...
- `lr-browser-frame` · lr-browser-frame.js · `stable` since `4.0.0` · ~51 KiB gzip — presentational "agent computer" viewport: a screenshot/frame stream (or slotted live media), read-only URL display, action-ping overlays...
- `lr-artifact-panel` · lr-artifact-panel.js · `stable` since `4.0.0` · ~57 KiB gzip — shell around one agent-generated artifact: a title/kind header, a preview<->code toggle, version navigation with restore, a streaming...
- `lr-agent-run` · lr-agent-run.js · `stable` since `4.1.0` · ~159 KiB gzip — the top-level shell for one `AgentRun`: lifecycle-status badge, elapsed time, current step, model/cost summary, and built-in Cancel/Retry...
- `lr-agent-trace` · lr-agent-trace.js · `stable` since `4.1.0` · ~128 KiB gzip — a provider-neutral agent/LLM trace view: a span-kind filter row, a handoff quick-jump list, and the full trace hierarchy, all driven by...
- `lr-context-inspector` · lr-context-inspector.js · `stable` since `4.1.0` · ~141 KiB gzip — an inspection view of the exact context assembled for a model call: per-segment token estimates via `<lr-context-meter>`, source...
- `lr-eval-dataset` · lr-eval-dataset.js · `stable` since `4.1.0` · ~225 KiB gzip — dataset management for an evaluation suite: a filterable/taggable list of `EvalExample` rows, plus add/remove/import/export affordances.
- `lr-eval-result` · lr-eval-result.js · `stable` since `4.1.0` · ~308 KiB gzip — rubric scoring, human review, and comparison across a single evaluation example's runs (one per model or prompt version)...
- `lr-eval-run` · lr-eval-run.js · `stable` since `9.0.0` · ~335 KiB gzip — an evaluation batch's live progress: an overall `<lr-progress-bar>` counting terminal (done/error/cancelled) examples against the batch...
- `lr-policy-summary` · lr-policy-summary.js · `stable` since `4.1.0` · ~78 KiB gzip — a read-only list of guardrail, permission, privacy, and tool-policy decisions, each carrying an `allow` / `deny` / `needs-review` state...
- `lr-tool-timeline` · lr-tool-timeline.js · `stable` since `4.1.0` · ~234 KiB gzip — a chronological list of an agent run's tool/function calls, each rendered through `<lr-tool-call-chip>` (name/status/duration) and...
- `lr-agent-eval-dashboard` · lr-agent-eval-dashboard.js · `stable` since `6.2.0` · ~177 KiB gzip — a controlled evaluation overview with metric cards, a trend chart, and run-status history.
- `lr-approval-queue` · lr-approval-queue.js · `stable` since `6.2.0` · ~171 KiB gzip — a controlled queue of tool calls that need human approval, with a keyboard-accessible request list and a single reused...
- `lr-mcp-app` · lr-mcp-app.js · `stable` since `7.0.0` · ~53 KiB gzip — hosts an MCP App-style executable UI resource in a uniquely-origin sandbox.
- `lr-prompt-studio` · lr-prompt-studio.js · `stable` since `7.0.0` · ~60 KiB gzip — a provider-neutral prompt-development workbench for ordered role messages, `{{variable}}` substitution, version selection, preview, save...
- `lr-json-schema-viewer` · lr-json-schema-viewer.js · `stable` since `9.0.0` · ~72 KiB gzip — a recursive, selectable JSON Schema inspector with required-state, constraints, composition branches, `$ref` display, validation issues...
- `lr-subagent-panel` · lr-subagent-panel.js · `stable` since `7.0.0` · ~70 KiB gzip — a controlled hierarchy of nested agent runs with lifecycle status, task/model context, progress, selection, cancellation, and retry intents.
- `lr-tool-call-block` · lr-tool-call-block.js · `stable` since `21.0.0` · ~183 KiB gzip — one tool call shown inline as a collapsed-by-default disclosure.
- `lr-change-review` · lr-change-review.js · `stable` since `22.0.0` · ~107 KiB gzip — Multi-file change review with host-owned per-hunk keep/discard decisions.
- `lr-agent-question` · lr-agent-question.js · `stable` since `22.0.0` · ~175 KiB gzip — A structured agent question with accept, decline and cancel responses compatible with MCP form elicitation actions.
- `lr-permission-rules` · lr-permission-rules.js · `stable` since `22.0.0` · ~50 KiB gzip — a controlled list of host-defined permission rules with a native keyboard-operable decision select for each rule.
- `lr-permission-grant` · lr-permission-grant.js · `stable` since `22.0.0` · ~58 KiB gzip — a provider-neutral view of one permission request with explicit allow-once, allow-for-session, and deny request events.
- `lr-connector-manager` · lr-connector-manager.js · `stable` since `22.0.0` · ~68 KiB gzip — a controlled, provider-neutral connector list.
- `lr-background-runs` · lr-background-runs.js · `stable` since `22.0.0` · ~52 KiB gzip — a bounded, controlled list of background run states.
- `lr-budget-meter` · lr-budget-meter.js · `stable` since `22.0.0` · ~44 KiB gzip — a presentation-only view of a host-supplied quantity and limit.
- `lr-gen-view` · @aceshooting/lyra-gen/gen-view.js · `stable` since `1.0.0` — Render a validated, bounded generated view using a host-owned component catalog.
- `lr-gen-devtools` · @aceshooting/lyra-gen/devtools.js · `stable` since `1.0.0` — A read-only developer inspector for one `lr-gen-view`: its view tree, current and last ready revision, binding state with dirty pointers...
- `lr-live-chat` · @aceshooting/lyra-live/live-chat.js · `experimental` since `0.1.0` — a chat beside a live dashboard canvas, in three modes: `scripted` (a host `scriptedTransport` answers from a choice tree), `browser`...

## Retrieval, knowledge graph & grounding — `components/retrieval/` (31)

- `lr-graph` · lr-graph.js · `stable` since `4.0.0` · ~200 KiB gzip — a force-directed node-link diagram with pan/zoom/drag.
- `lr-node-palette` · lr-node-palette.js · `stable` since `4.0.0` · ~51 KiB gzip — the searchable, categorized node library for workflow editors: drag an item onto a canvas, or place it by keyboard.
- `lr-graph-legend` · lr-graph-legend.js · `stable` since `4.0.0` · ~49 KiB gzip — a node-type legend for a paired `lr-graph`: one swatch + label + count row per `lr-graph` node type, doubling as visibility filters.
- `lr-entity-card` · lr-entity-card.js · `stable` since `4.0.0` · ~96 KiB gzip — a dossier card for one `LyraEntity`: type badge, description, key/value property rows, degree, community chip, plus a built-in "focus in...
- `lr-entity-chip` · lr-entity-chip.js · `stable` since `4.0.0` · ~57 KiB gzip — an inline `@entity` mention for agent prose: flow content, keyboard-focusable, with a hover or keyboard-focus preview popover (the...
- `lr-neighbor-list` · lr-neighbor-list.js · `stable` since `4.0.0` · ~150 KiB gzip — one entity's relationship rows: relation, direction, neighbor, with per-row navigate and expand-in-graph affordances.
- `lr-path-strip` · lr-path-strip.js · `stable` since `4.0.0` · ~52 KiB gzip — a linear node -> relation -> node chain rendering "why A connects to B" (GraphRAG local-search reasoning paths) as a compact...
- `lr-community-card` · lr-community-card.js · `stable` since `4.0.0` · ~86 KiB gzip — a cluster/community summary card (GraphRAG community report): label, LLM summary excerpt, member count, member chips with overflow, and a...
- `lr-chunk-inspector` · lr-chunk-inspector.js · `stable` since `4.0.0` · ~96 KiB gzip — a ranked retrieved-chunks list: relevance score bars with tier tones, expandable chunk text, and the deep-link event that lands a chunk...
- `lr-source-picker` · lr-source-picker.js · `stable` since `4.0.0` · ~119 KiB gzip — a checkbox tree/list scoping which sources ground the next answer: tri-state folders, select-all, type icons, search.
- `lr-provenance-panel` · lr-provenance-panel.js · `stable` since `4.0.0` · ~155 KiB gzip — the grounding breakdown for one answer: a sectioned disclosure panel (Entities / Relationships / Communities / Text chunks) composing...
- `lr-mind-map` · lr-mind-map.js · `stable` since `4.0.0` · ~99 KiB gzip — a radial expandable topic tree (NotebookLM Mind Maps): a spatial overview of a topic hierarchy where activating a topic drills in or...
- `lr-citation-badge` · lr-citation-badge.js · `stable` since `4.0.0` · ~57 KiB gzip — an inline `[n]` citation marker with a hover/ focus preview popover and confidence/verification-status coloring.
- `lr-source-list` · lr-source-list.js · `stable` since `4.0.0` · ~39 KiB gzip — a collapsible "Sources" panel for one chat message, grouping a set of `<lr-source-card>` children (its default-slot light-DOM children...
- `lr-source-card` · lr-source-card.js · `stable` since `4.0.0` · ~38 KiB gzip — one citation/source entry, meant to be a direct light-DOM child of `<lr-source-list>` (though it renders and functions fine standalone).
- `lr-entity-dossier` · lr-entity-dossier.js · `stable` since `4.1.0` · ~259 KiB gzip — a full entity detail surface: a persistent header (`lr-entity-card` plus an optional confidence `lr-stat`) above a `lr-tab-group` strip...
- `lr-grounding-summary` · lr-grounding-summary.js · `stable` since `4.1.0` · ~102 KiB gzip — the claim-level scorecard for one generated answer: supported/ unsupported claim counts, citation coverage, an optional confidence score...
- `lr-ingestion-queue` · lr-ingestion-queue.js · `stable` since `4.1.0` · ~153 KiB gzip — a controlled list of documents moving through an ingestion pipeline (upload → text extraction → chunking → embedding → indexing), each...
- `lr-knowledge-base` · lr-knowledge-base.js · `stable` since `4.1.0` · ~240 KiB gzip — a source list for a retrieval knowledge base: sync status, indexing health, permissions, and per-row create/sync/pause/delete affordances.
- `lr-knowledge-graph-explorer` · lr-knowledge-graph-explorer.js · `stable` since `4.1.0` · ~330 KiB gzip — an orchestration-level surface for exploring a knowledge graph: the `lr-graph` canvas plus entity search, type filters, neighborhood...
- `lr-memory-panel` · lr-memory-panel.js · `stable` since `4.1.0` · ~206 KiB gzip — an agent's working memory surface: short-term context and long-term memories, each item's confidence and (optional) grounding provenance...
- `lr-retrieval-results` · lr-retrieval-results.js · `stable` since `4.1.0` · ~166 KiB gzip — the orchestration-level ranked-chunk-list surface: takes raw `RetrievalChunk[]` (the shared retrieval-and-grounding type from...
- `lr-retrieval-search` · lr-retrieval-search.js · `stable` since `4.1.0` · ~122 KiB gzip — the query bar for a retrieval/RAG surface: query text, an active- filter/scope chip row, a vector/keyword/hybrid mode selector, and...
- `lr-retrieval-trace` · lr-retrieval-trace.js · `stable` since `4.1.0` · ~132 KiB gzip — a retrieval pipeline's stage timeline (query rewriting, embedding, retrieval, reranking, filtering), rendered through...
- `lr-rag-answer` · lr-rag-answer.js · `stable` since `6.2.0` · ~195 KiB gzip — a controlled grounded-answer surface combining sanitized Markdown, citation badges, a grounding assessment, and source previews.
- `lr-embedding-explorer` · lr-embedding-explorer.js · `stable` since `6.2.0` · ~74 KiB gzip — an accessible embedding projection viewer with a dependency-free builtin SVG renderer and an optional WebGL point renderer.
- `lr-knowledge-base-admin` · lr-knowledge-base-admin.js · `stable` since `6.2.0` · ~278 KiB gzip — a responsive operations shell composing the existing controlled source inventory and ingestion queue into one tabbed knowledge-base view.
- `lr-claim-evidence` · lr-claim-evidence.js · `stable` since `7.0.0` · ~89 KiB gzip — a controlled claim-by-claim grounding audit.
- `lr-retrieval-compare` · lr-retrieval-compare.js · `stable` since `7.0.0` · ~65 KiB gzip — a side-by-side retrieval/reranking workbench that makes rank, overlap, and dense/sparse/rerank/final score changes inspectable.
- `lr-rag-eval-dashboard` · lr-rag-eval-dashboard.js · `stable` since `7.0.0` · ~183 KiB gzip — a controlled RAG quality overview with current metric cards, per-metric trends, evaluation slices, and run history.
- `lr-research-progress` · lr-research-progress.js · `stable` since `22.0.0` · ~59 KiB gzip — an ordered, read-only view of host-owned research steps with a completion summary.

## Deprecated package exports

These package exports, stylesheets and global DOM contracts still work but are deprecated. Each names its
replacement and the earliest release that may remove it, under the deprecation policy in
`llms/shared/imports-and-registration.md`.

- **Deprecated type** `GanttColumn` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttColumn`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttColumnField` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttColumnField`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttDependency` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttDependency`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttDependencyType` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttDependencyType`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttMoveDetail` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttMoveDetail`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttResizeDetail` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttResizeDetail`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttResource` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttResource`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttScale` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttScale`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttTask` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttTask`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `GanttView` from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js` since `unreleased`; use type `LyraGanttView`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `SchedulerChangeDetail` from `@aceshooting/lyra-ui/components/data/scheduler/scheduler.class.js` since `unreleased`; use type `LyraSchedulerChangeDetail`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `SchedulerCreateDetail` from `@aceshooting/lyra-ui/components/data/scheduler/scheduler.class.js` since `unreleased`; use type `LyraSchedulerCreateDetail`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `SchedulerEvent` from `@aceshooting/lyra-ui/components/data/scheduler/scheduler.class.js` since `unreleased`; use type `LyraSchedulerEvent`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `SchedulerView` from `@aceshooting/lyra-ui/components/data/scheduler/scheduler.class.js` since `unreleased`; use type `LyraSchedulerView`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `LyraSparklineAppearance` from `@aceshooting/lyra-ui/components/data/sparkline/sparkline.class.js` since `unreleased`; use type `LyraSparklineFillStyle`; removal not before `41.0.0` — appearance is reserved for the shared surface vocabulary; sparkline area treatment uses LyraSparklineFillStyle.
- **Deprecated type** `TileMapLayout` from `@aceshooting/lyra-ui/components/data/tile-map/tile-map.class.js` since `unreleased`; use type `LyraTileMapLayout`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TileMapPosition` from `@aceshooting/lyra-ui/components/data/tile-map/tile-map.class.js` since `unreleased`; use type `LyraTileMapPosition`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TileMapRegion` from `@aceshooting/lyra-ui/components/data/tile-map/tile-map.class.js` since `unreleased`; use type `LyraTileMapRegion`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripAnnotation` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripAnnotation`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripBandPlacement` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripBandPlacement`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripEdge` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripEdge`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripHatch` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripHatch`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripKind` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripKind`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripLaneMode` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripLaneMode`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripMark` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripMark`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripMarkLabelPlacement` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripMarkLabelPlacement`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripPositionFormatter` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripPositionFormatter`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripPositionRole` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripPositionRole`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripSegment` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripSegment`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripStyle` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripStyle`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripTable` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripTable`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `TimeStripTick` from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js` since `unreleased`; use type `LyraTimeStripTick`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `MasonryColumns` from `@aceshooting/lyra-ui/components/layout/masonry/masonry.class.js` since `unreleased`; use type `LyraMasonryColumns`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `MasonryItemPlacement` from `@aceshooting/lyra-ui/components/layout/masonry/masonry.class.js` since `unreleased`; use type `LyraMasonryItemPlacement`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `MasonryLayoutInput` from `@aceshooting/lyra-ui/components/layout/masonry/masonry.class.js` since `unreleased`; use type `LyraMasonryLayoutInput`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `MasonryLayoutResult` from `@aceshooting/lyra-ui/components/layout/masonry/masonry.class.js` since `unreleased`; use type `LyraMasonryLayoutResult`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `MasonryPacking` from `@aceshooting/lyra-ui/components/layout/masonry/masonry.class.js` since `unreleased`; use type `LyraMasonryPacking`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeBarRun` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeBarRun`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeEncodeError` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeEncodeError`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeEncodeOptions` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeEncodeOptions`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeEncodeResult` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeEncodeResult`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeEncodeSuccess` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeEncodeSuccess`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeErrorReason` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeErrorReason`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `BarcodeFormat` from `@aceshooting/lyra-ui/components/media/barcode/barcode.class.js` since `unreleased`; use type `LyraBarcodeFormat`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `LyraImageEditorDensity` from `@aceshooting/lyra-ui/components/media/image-editor/image-editor.class.js` since `unreleased`; use type `LyraSize`; removal not before `41.0.0` — Component footprint uses the shared LyraSize vocabulary with size instead of a component-local density type.
- **Deprecated type** `VideoState` from `@aceshooting/lyra-ui/components/media/video/video.class.js` since `unreleased`; use type `LyraVideoState`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `ActionBarClearReason` from `@aceshooting/lyra-ui/components/overlays/action-bar/action-bar.class.js` since `unreleased`; use type `LyraActionBarClearReason`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `ActionBarCloseReason` from `@aceshooting/lyra-ui/components/overlays/action-bar/action-bar.class.js` since `unreleased`; use type `LyraActionBarCloseReason`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `ActionBarPlacement` from `@aceshooting/lyra-ui/components/overlays/action-bar/action-bar.class.js` since `unreleased`; use type `LyraActionBarPlacement`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `NotificationListItem` from `@aceshooting/lyra-ui/components/overlays/notification-list/notification-list.class.js` since `unreleased`; use type `LyraNotificationListItem`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `NotificationOpenDetail` from `@aceshooting/lyra-ui/components/overlays/notification-list/notification-list.class.js` since `unreleased`; use type `LyraNotificationOpenDetail`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `NotificationReadRequestDetail` from `@aceshooting/lyra-ui/components/overlays/notification-list/notification-list.class.js` since `unreleased`; use type `LyraNotificationReadRequestDetail`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `OpenapiHashHistory` from `@aceshooting/lyra-ui/components/viewers/openapi-viewer/openapi-viewer.class.js` since `unreleased`; use type `LyraOpenapiHashHistory`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `OpenapiOperationFetcher` from `@aceshooting/lyra-ui/components/viewers/openapi-viewer/openapi-viewer.class.js` since `unreleased`; use type `LyraOpenapiOperationFetcher`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `OpenapiOperationParameter` from `@aceshooting/lyra-ui/components/viewers/openapi-viewer/openapi-viewer.class.js` since `unreleased`; use type `LyraOpenapiOperationParameter`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
- **Deprecated type** `OpenapiOperationRequest` from `@aceshooting/lyra-ui/components/viewers/openapi-viewer/openapi-viewer.class.js` since `unreleased`; use type `LyraOpenapiOperationRequest`; removal not before `41.0.0` — Public component types use the Lyra* prefix; this unprefixed alias remains available through the deprecation window.
