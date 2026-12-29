# Request-specific catalog presets

Five named presets select existing reviewed roles for one request. Each contains its declared child dependencies and a common layout/status vocabulary. A node cannot use an omitted role, and unrestricted children remain limited to the active preset. Presets add no runtime imports beyond their existing lazy component loaders.

```ts
import { dataCatalog, selectCatalogPreset } from '@aceshooting/lyra-gen/catalog.js';
import { buildCatalogPrompt } from '@aceshooting/lyra-gen/prompts.js';

const prompt = buildCatalogPrompt(dataCatalog);
const selected = selectCatalogPreset('forms');
if (!selected.ok) throw new Error('The requested preset is unavailable.');
const formCatalog = selected.value;
```

The direct exports are `chatCatalog`, `formsCatalog`, `dataCatalog`, `retrievalCatalog`, and `agentOpsCatalog`. `catalogPresets[name]` exposes the same frozen values, `catalogPresetNames` lists the five supported names, and `catalogPresetRoles[name]` lists each preset's closed role inventory.

| Name | Added roles beyond common layout/status roles | Intended use |
| --- | --- | --- |
| `chat` | `chat-viewport`, `chat-message`, `chat-composer`, `citation`, `source-card`, `source-list` | Conversations with plain content and host-resolved source references. |
| `forms` | `form`, `input`, `textarea`, `select`, `option`, `checkbox`, `switch`, `slider` | Host-approved fields with native validation and explicit submission. |
| `data` | `stat`, `table`, `chart` | Metrics and structured numeric/tabular answers. |
| `retrieval` | `citation`, `source-card`, `source-list`, `search` | Search and host-resolved sources. |
| `agent-ops` | `stat`, `table`, `chart`, `chat-message` | Generic operation status, metrics and messages. It does not introduce tool-call, workflow or terminal components. |

Common roles are `stack`, `row`, `text`, `heading`, `card`, `badge`, `alert`, `empty`, `skeleton`, and `button`. The role lists are explicit; no unreviewed roles are substituted when a host source catalog lacks one of them.

Generated `alert` nodes open by default. Set `open: false` for an alert that starts closed, and
`closable: true` to let the reader dismiss it. A dismissed alert stays closed while live data, state
or other nodes change; a revision opens it again only by changing its `open` value.

### Companion roles for `subsetCatalog()`

`subsetCatalog()` refuses a role whose required child role is not selected (`catalog.dependency`). A parent can declare some child roles optional with `optionalChildren`; leaving one out is accepted and the role is removed from that parent's allowed children, so a generated `button` under `alert` in a read-only subset is rejected by `validateView()` (`children.type`, or `children.forbidden` when no child remains) instead of being accepted as an unknown role.

| Parent role | Required companions | Optional companions |
| --- | --- | --- |
| `alert` | none | `text`, `button` |
| `empty` | none | `button` |
| `source-card` | none | `text` |
| `source-list` | `source-card` | none |
| `select` | `option` | none |
| `chat-viewport` | `chat-message` | none |

A host catalog declares `optionalChildren` as a subset of `children`; `createCatalog()` rejects an optional entry that is not also a listed child.

Each preset identity is `${source.id}/${name}` and retains `source.version`. The built-in data preset is therefore `lyra-reviewed/data` version `1`. Use that selected catalog reference in the generated view and retain it with stored answers. A preset is not interchangeable with the full catalog or another preset. Selecting a preset does not qualify a new A2UI catalog identity.

`selectExamples()` from `examples.js` accepts the five exact built-in preset references and validates every candidate against the active preset's actual roles and schemas. Missing roles are skipped. Compatibility does not rely on an ID prefix or automatically extend to future versions. A custom host catalog identity requires host-authored examples; the built-in example selector refuses it.

Actions are closed by default, including when the source catalog defines actions. Hosts must explicitly name the source actions permitted for the request:

```ts
import { createCatalog, initialCatalog, selectCatalogPreset } from '@aceshooting/lyra-gen/catalog.js';

const hostCatalog = createCatalog({
  ...initialCatalog,
  id: 'app-reviewed',
  actions: { refresh: { payload: { type: 'null' } } },
});
const selected = selectCatalogPreset('agent-ops', hostCatalog, ['refresh']);
if (!selected.ok) throw new Error('The requested roles or actions are unavailable.');
// selected.value.actions contains only refresh.
```

An unknown preset, absent role/dependency, or undeclared action yields diagnostics. Component event declarations alone grant no action authority. Presets also grant no permission to collect fields, resolve sources, access data, or execute tools; those remain host policies. Keep the renderer's authorization and confirmation controls in place.

## CLI and request context

The CLI defaults to the full catalog. Use the same preset for generation, schema, validation,
recording and replay so catalog identities match:

```sh
pnpm exec lyra-gen prompt --preset data
pnpm exec lyra-gen schema --preset data
pnpm exec lyra-gen validate answer.json --preset data
```

`record` and `replay` also accept `--preset`; the benchmark retains its full-catalog fixtures.
Unknown presets reject. `buildCatalogPrompt()` already embeds `exportCatalogArtifact()`; do not
append that identical artifact again. Task-specific composed examples can still provide useful
context; select only examples supported by the active catalog.

The repository-only measurement script records the emitted prompt and schema content:

```sh
node packages/lyra-gen/scripts/report-catalog-presets.mjs --check
node packages/lyra-gen/scripts/report-catalog-presets.mjs --write
```

Build the package first. The [checked report](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/scripts/fixtures/catalog-preset-prompts.json) includes prompt UTF-16/code-point counts, UTF-8 bytes and SHA-256; compact serialized-schema bytes and SHA-256; and their combined content bytes. Trailing newlines, provider wrappers and request metadata are excluded. Provider tokens and model error rates remain unmeasured; smaller content does not establish token, quality, latency, caching or cost improvements.

## Find a role on demand

An interactive agent can list roles and retrieve one reference through tools. Use the same
host-owned catalog for discovery, generation and validation so that a role the agent finds is
available to render.

```ts
import { dashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { describeCatalogRole, listCatalogRoles } from '@aceshooting/lyra-gen/prompts.js';

const catalog = dashboardCatalog();
const roles = listCatalogRoles(catalog);
const match = roles.find(role => role.aliases.includes('pie'));
const reference = match && describeCatalogRole(catalog, match.role, { maxCharacters: 8192 });
```

The sorted index gives each enabled role's name, summary and aliases. Aliases are string values
accepted by the role's `type` property, so the agent can find `series-chart` by searching
for `pie`. Use the canonical role name to request its reference. The reference gives exact
property schemas and limits, required properties, child rules, slots, text support, bindable names
and authored examples. Renderer tags, callbacks and adapter properties stay private to the host.
An unknown role or a reference longer than the character budget throws a `RangeError`. The
default budget is 16,384 characters of compact JSON.

`describeCatalogRole(catalog, 'donut')` also takes a `type` alias, case-insensitively (a role name
wins over an alias): the reference of the canonical role comes back with `requestedType: 'donut'`.
An alias several roles accept returns `{ requestedType, ambiguous: true, candidates: [...] }` instead
of a guess. `listCatalogRoles(catalog, { query: 'calendar heat', limit: 5 })` ranks roles by name,
alias and summary matches (adding `matchedBy`) and omits non-matches, so a "look up a component" tool
needs no host-written search; without options the list is the alphabetical index above.
`lookupCatalogDocs()` from `dashboard-input.js` wraps both behind one bounded `{ element, query? }`
request for such a tool ([dashboard tool input](structured-input.md#dashboard-tool-input)).

## Prompt profiles and size

`buildCatalogPrompt()` sends only what a model must respect. It leaves out renderer-only metadata
(`tag`, `documentation`, `minimumBlockSize`, `optionalChildren`), the implicit
`additionalProperties: false` and the default `-1e12..1e12` number range, and states both defaults
once in the instructions. Every other bound stays: string lengths, item and key counts, enums,
non-default ranges, required members, accessible-name sources and bindable properties.
`exportCatalogArtifact()` is unchanged and still carries the full metadata.

```ts
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { buildCatalogPrompt } from '@aceshooting/lyra-gen/prompts.js';

const prompt = buildCatalogPrompt(liveDashboardCatalog);
const signature = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature' });
const withExamples = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', examples: true });
const markup = buildCatalogPrompt(liveDashboardCatalog, { format: 'markup' });
```

`examples` takes a role list as well as a boolean: `examples: ['board', 'panel', 'series-chart']`
keeps the examples of those roles only (an unknown role throws a `RangeError`, an empty list means
none), so a large catalog can show the shape of its complex roles without paying for every example.

`fullRoles` tiers a large catalog: the listed roles are described in full and every other role
moves to a short index under `Also available (valid roles; read a role's full description before
using it):`. Index roles that share a `family` are listed on one line, such as
`Charts: bar-list (ranked bars), box-plot, chord (two-way flows), ...`, with an `indexHint` gloss
only on non-obvious names; a role without a family gets its own `role -- summary` line, from its
one-line `summary` or else the first sentence of `useWhen` shortened to about 80 characters.
`indexStyle: 'summaries'` lists every index role as `role -- summary` instead. Every published role
carries a `family`, a `summary` and, where useful, an `indexHint`; a host role sets its own. An
unknown `fullRoles` entry throws a `RangeError` that names it. Index roles stay in the catalog, so they remain valid output, and
`validateView()` and the exported schemas are unchanged. Required child roles of a full role (the
ones `subsetCatalog()` would demand) and roles named in `examples` are promoted to full; `examples`
applies to full roles only. Pair it with a docs tool that returns `describeCatalogRole(catalog, role)`
so the model can read an index role before using it:

```ts
const prompt = buildCatalogPrompt(catalog, {
  profile: 'signature',
  fullRoles: ['board', 'metric-row', 'panel', 'stat', 'series-chart', 'table'],
});
```

`profile: 'signature'` (opt in) writes one line per role after a notation legend, for example
`gauge(label!@:str(1..256), value!:num, thresholds:{at:num, variant:E0}[..8]) -- Show one measured value...`,
where `!` marks a required property, `@` an accessible-name source, `~` a bindable property and
`E0` a repeated enum spelled once. It keeps every bound of the compact profile, and leaves examples
out unless `examples: true`. It has not yet been evaluated against model output quality; measure it
with your model before making it a default. `format: 'markup'` asks for one Lyra Markup root and
renders the examples in Markup.

`exportCatalogJsonSchema()` hoists repeated sub-schemas (the shared node members such as `visible`,
`a11y`, `checks`, `computes`, `reads` and `repeat`, and repeated property shapes) into `$defs`
entries named `_0`, `_1`, ... and references them with `$ref`. Expanding those references yields
exactly the schema `exportCatalogJsonSchema(catalog, { inline: true })` returns; pass
`inline: true` for a consumer that cannot resolve local references.

Approximate sizes from the repository benchmark's `heuristic-v1` counter (not a provider tokenizer;
use it only to compare variants of the same content). The full dashboard overlay exceeds the default
65,536-character prompt budget and is measured with a raised `maxCharacters`:

| Catalog | Compact prompt | Signature | Signature + examples | Schema with `$defs` | Schema with `inline: true` |
| --- | ---: | ---: | ---: | ---: | ---: |
| full reviewed | 12,566 | 4,134 | 6,085 | 32,312 | 204,145 |
| `chat` | 4,728 | 1,951 | 3,019 | 15,086 | 73,420 |
| `forms` | 6,148 | 2,381 | 3,435 | 18,606 | 112,930 |
| `data` | 7,012 | 2,629 | 3,481 | 14,982 | 75,384 |
| `retrieval` | 3,990 | 1,728 | 2,605 | 12,760 | 58,690 |
| `agent-ops` | 7,350 | 2,753 | 3,674 | 16,063 | 82,120 |
| answer blocks | 14,526 | 4,710 | 7,071 | 36,248 | 222,158 |
| `liveDashboardCatalog` | 21,482 | 6,528 | 10,145 | 48,134 | 326,033 |
| full dashboard overlay | 61,084 | 17,034 | 28,110 | 129,732 | 880,736 |

`estimatePromptTokens()` from `@aceshooting/lyra-gen/provider-tools.js` applies the same counter.

## Composite answer blocks (opt-in overlay)

`answerBlocksCatalog(base = initialCatalog)` returns a new catalog with id `${base.id}+blocks` (built-in: `lyra-reviewed+blocks`) and the base version. It adds three compact roles that let a model express common answer patterns in one node. Nothing changes for existing catalogs or stored views, and the overlay is a different catalog identity: retain its reference with the answer. It throws a `TypeError` when the base lacks `row`, `stat` or `table`, or already defines one of the added roles.

| Role | Props | Expands to |
| --- | --- | --- |
| `kpi-row` | `items`: 1-6 of `label`, `value` (number or string), optional `format` (number format), `caption`, `deltaPercent`, `goodDirection` (`up`/`down`) | `row` of `stat`, children `<id>--<index>` |
| `comparison` | `caption`, optional `rowLabel` (first column header, default: the `caption`), `columns`: 2-6 labels, `rows`: 1-50 of `label` and `values` (one scalar per column) | `table`; column keys `c0` (row label), `c1`... |
| `steps` | `label`, `items`: 1-12 of `label`, optional `description`; optional zero-based `current` | read-only `stepper` (`lr-stepper`); earlier steps completed, later pending |

The overlay also adds the `stepper` primitive role. The reviewed `stat` role already accepts optional `frame` (`card`/`plain`), `deltaPercent` and `goodDirection` (`up`/`down`); the overlay guarantees the two trend props on a custom base that omits them. A `comparison` row whose `values` length differs from `columns` is rejected at that row. Expansion happens during validation, so renderers and stored output only ever contain primitive nodes; an expanded id that collides with an existing id is a duplicate-identity failure.

```ts
import { answerBlocksCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { buildCatalogPrompt } from '@aceshooting/lyra-gen/prompts.js';

const catalog = answerBlocksCatalog();
const prompt = buildCatalogPrompt(catalog);
```

## Host-owned defaults, child bounds and ancestor names

Five role members let a host move rules out of prompt prose. All are opt in per role; roles that set
none behave as before and stored views keep validating.

- `defaults: { rowLabelWidth: 'auto' }` fills a property the model omitted, under the node's own
  `props` and before bindings, reads and `prepareProperties`; each value must satisfy its property
  schema. A default shows as the property's `default` in prompts and the JSON Schema.
  `hostOwned: ['withDataTable', 'dataTableToggle']` (a subset of `defaults`, never required or bound)
  makes the host value always win and removes those properties from prompts, `describeCatalogRole()`
  and the exported schema, so they cost no tokens.
- `hostState: ['loading', 'error']` marks properties that carry host runtime state with no fixed
  value (a loading flag, a failed-load message, a server validation error). They stay declared, so
  stored views and hosts that set them keep validating, but `buildCatalogPrompt()`,
  `buildRefinementPrompt()`, `describeCatalogRole()`, `exportCatalogArtifact()`, the exported JSON
  Schemas and provider tools leave them out unless called with `includeHostState: true`. A
  host-state property must not be required, bound or `hostOwned`. The published roles mark
  `table` and `data-grid` `loading`, `error`, `errorHeading` and `errorDescription`; `button`
  `loading`; `input`, `textarea` and `select` `errorText`; and `search` `loading`, `empty` and
  `errorText`. Authored configuration such as an initial sort, paging, a fixed search term and
  selection bindings stays model-facing.
- `displayData: ['data']` marks properties the element only shows as data, so the keys of their open
  maps may be named like a URL (`url`, `href`). `json-viewer` and `openapi-viewer` use it; see
  [security](security.md) for the conditions.
- `minChildren`, `maxChildren` and `childLimits: { panel: { min: 1, max: 5 } }` bound how many
  children a node has and how many of one role. `validateView()` reports `children.min`,
  `children.max`, `children.role-min` and `children.role-max` at `/children` (repairable), the JSON
  Schema gets `minItems`/`maxItems` and `contains` with `minContains`/`maxContains`, and prompts show
  the bounds (signature profile: `children:panel[1..5] count:1..6`). A repeat's template child is not
  counted.
- `accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] }` accepts a
  node without its own name when its nearest `panel` ancestor is named, and `lr-gen-view` assigns that
  name to the node's first name property. Outside a named listed ancestor the usual `a11y.name` error
  stands. Static export writes the inherited name into the node, so its mapping has to list that
  property and the policy has to allow it; a name the policy withholds from the ancestor is not passed on.

## Live dashboard roles (opt-in overlay)

Use a `board` to arrange panels in one, two or three columns as the board's container grows.
A `metric-row` occupies the full board width and gives its `stat` children equal tracks that
wrap as needed. Place metric rows before the panels to make a KPI strip. A panel accepts an
optional `span` of `1` (the default), `2` or `'full'`. A two-column panel collapses to a single
track on narrow boards. Set the span when building the document for a wide chart or table.

```js
const board = {
  id: 'activity', type: 'board', children: [
    { id: 'metrics', type: 'metric-row', children: [
      { id: 'visits', type: 'stat', props: { label: 'Visits', value: 1204 } },
      { id: 'alerts', type: 'stat', props: { label: 'Alerts', value: 6 } },
    ] },
    { id: 'latest', type: 'panel', props: { label: 'Latest activity', span: 2 },
      children: [{ id: 'activity-note', type: 'text', text: 'Traffic increased this week.' }] },
  ],
};
```

`dashboardCatalog(base = initialCatalog)` returns a new catalog with id `${base.id}+dashboard`
(built-in: `lyra-reviewed+dashboard`) and the base version, adding reviewed roles for live
dashboards. Every role renders from plain bounded JSON; formatters, callbacks, colors, server modes
and row hooks stay host-owned and unreachable from generated content. It throws a `TypeError` when the
base already defines one of the added roles. Your own role stays when its name is `waterfall-chart`,
`flame-graph`, `log-viewer`, `diagram-viewer`, `barcode`, `masonry`, `comment-thread`, `tree-select`,
`search-query-input`, `key-value-input` or `transfer-list`.

`panel` is the titled dashboard card (`lr-widget`): generated content supplies a one-line `label`, an optional
`sublabel` and `span` (`1`, `2` or `'full'`), and its children. Every panel gets a maximize toggle that opens it fullscreen and
restores it in place (Escape and the backdrop also restore it); the collapse toggle is off. Both are
host policy: `dashboardCatalog(base, { panel: { expandable, collapsible } })` changes them for every
panel, and generated content can neither set them nor see them in the prompt. `dashboardPanelRole()`
returns the same role for a host-assembled catalog.

| Group | Roles |
| --- | --- |
| Metrics and status | `gauge` (up to 8 `thresholds`), `sparkline` (1-500 `values`), `progress-bar`, `progress-ring`, `budget-meter`, `number-ticker`, `funnel` (1-12 `stages`, optional `comparison`), `poll-status` |
| Structure | `panel` (titled card, maximize on by default), `tabs` with `tab` (slot `nav`, `panel`) and `tab-panel` (`name`), `details`, `timeline` with `timeline-item` (ISO `timestamp`) |
| Charts | `series-chart` (`lr-chart`: up to 8 series over 200 categories, stacked, area, horizontal, pie, radar or a second axis), `treemap` (three levels), `sankey` (50 nodes, 200 links), `word-cloud` (200 words), `tile-map` (up to 256 named values on Europe, world, US state or custom grids) |
| Data and controls | `heatmap` (matrix up to 50 by 50), `data-grid` (16 columns `c0`-`c15`, 500 rows, client-side only), `time-range` (binds `start`/`end`), `filter-bar` (up to 12 select filters, binds `value`) |
| Values and status | `format-number`, `format-date` (a date-only `YYYY-MM-DD` shows that calendar day in UTC, like a table date column; optional `timeZone` `'UTC'` or `'local'`), `relative-time`, `format-bytes` (raw values, reader-locale formatting), `callout`, `tag`, `chip`, read-only `rating`, `kbd`, `divider`, `avatar`, `avatar-group` (initials only; images are never generated) |
| More charts | `donut-chart`, `radial-chart`, `radial-bar`, `radar-chart`, `horizontal-bar` (orientation fixed by the trusted adapter), `bar-list`, `bubble-chart`, `category-bar`, `tracker` (theme colour tokens only), `chord` |
| Rich answers and controls | `markdown` (raw HTML shown as text, links and images as plain text), `context-meter`, `stream-status`, `generation-metrics`, bounded `graph` (200 nodes, 400 edges) and `mind-map`, and state-bound controls `segmented`, `toggle-group`, `checkbox-group`, `radio-group`, `number-input`, `date-input` |
| Technical answers | `code-block`, `json-viewer` (bounded JSON), `diff-view`, `test-results`, `trace-tree`, `span-waterfall` (500 spans) |
| Structure and statistics | `accordion` with `accordion-item`, read-only `tree` (three levels), `box-plot`, `histogram` (2000 values), `scatter-chart` (1000 points per series) |
| Specialized displays | `waterfall-chart` (200 `steps`), `flame-graph` (four levels), `log-viewer` (500 `entries`), `diagram-viewer` (Mermaid-style `code`), `barcode`, `masonry` (up to 12 columns), read-only `comment-thread` (200 `comments`) |
| Specialized inputs | `tree-select` (three levels, up to 50 `values`), `search-query-input` (24 `facets`), `key-value-input` (100 `entries`), `transfer-list` (500 `items`) |
| Layout and extras | `board` (responsive panel grid) with `metric-row`, `period-picker` (binds `value`/`period`), `description-list` (up to 50 facts), `format-duration` (seconds), `histogram-core` (2000 values, no chart engine), `calendar`, `geojson`, `entity-card` |

One number-format vocabulary reaches every numeric role. `stat` (and the `kpi-row` items that
expand into it), `series-chart`, `chart`, `donut-chart`, `radial-chart`, `radar-chart`,
`horizontal-bar`, `bar-list`, `treemap`, `sankey`, `chord`, `funnel`, `tile-map`, `heatmap`,
`radial-bar`, `category-bar`, `gauge`, `budget-meter`, `number-ticker`, `time-range`, `slider` and a
computation's `format` all accept the same declarative `format` object, shown in the view's locale on
axes, tooltips, legends, data tables and spoken values wherever the element has a value formatter
(`gauge` fills `valueText` from its `value` unless the node sets its own; `chart` keeps the legend
total the element's own). Set `style` to `decimal`, `currency`, `percent`, `unit`, `time` or
`duration`. For example, `"format": {"style":"currency","currency":"EUR","maximumFractionDigits":0}`
displays whole euros. Currency formats take a `currency` and optionally `currencyDisplay` (`symbol`,
`narrowSymbol`, `code`, `name`); unit formats require a supported `unit` and accept `unitDisplay`.
Percent uses fractions (0.25 displays as 25% in English). Set `notation` to `compact` for
abbreviated magnitudes. `time` shows a fractional `unit` (`hour` by default, or `minute`/`second`) as a
clock time of day (8.5 hours reads 8:30 AM in English and 08:30 in German; `hourCycle` `h12` or `h23`
overrides the locale; values wrap every 24 hours), and `duration` shows it as an elapsed span (`unit`
`millisecond` to `day`; 2.5 hours reads 2 hr 30 min, `unitDisplay` `short`, `long` or `narrow`), using
`Intl.DurationFormat` where available. Numeric values stay raw for ranking and layout; the adapter
supplies the display callback. Static Lit export keeps nodes without a format and rejects nodes
that need the host locale.

`stat` and `kpi-row` values may be numbers: the view's locale formats them (digit grouping, numerals,
currency) with the optional `format`, and when rounding or compact notation hides digits the full
value (to 12 places) becomes the stat's `exactValue` reveal. String values still render as written,
so stored boards keep working.

To filter a generated grid as the user types, give a `search` node
`props: { label: 'Filter rows', withoutMode: true }` and `bindings: { query: '/filter' }`.
Set `reads: { searchTerm: '/filter' }` on the `data-grid` node. The search field omits
the retrieval modes. The grid updates as the user types a filter of up to 256 characters.

For a matrix heatmap with long row names, set `"rowLabelWidth": "auto"` in the node's
`props`. The component measures the labels and limits the gutter to 40% of the host width.
To align multiple heatmaps, set a CSS-pixel width such as `"rowLabelWidth": 96`.
Generated views accept widths from 0 through 512, including fractional values. Omitting
the property preserves the built-in 60px gutter.

Set `"fitToWidth": true` for cells that follow the panel width. Optional
`minCellSize` and `maxCellSize` bound fitted cells to 4–128 CSS pixels. Use
`cellRadius` (0–12 CSS pixels) to round cells and `colLabelInterval` (integer 1–12)
to show every Nth column label from the first column. Omitting these settings keeps
the heatmap's ordinary layout.

`liveDashboardCatalog` (id `lyra-reviewed+dashboard/live`) narrows the overlay to
`liveDashboardRoles`: the common layout roles, `panel`, `stat`, `table`, `chart`, the `slider`, `switch` and
`select` controls and the dashboard metrics, structure, chart and control roles plus number and
relative-time formatting, callouts and tags, with no actions. The full overlay is larger than one
prompt budget; select a preset or `subsetCatalog()` it per request. Controls drive other panels without a
new revision through `reads`, and host data streams reach them through `liveReads` and `.liveData`.

`mapCatalog(base, { mapStyle, mapStyleDark? })` adds a `map` role (`lr-map`) with id `${base.id}+map`. The host
supplies the default basemap and can supply a dark basemap for the effective scheme. The adapter assigns these styles to the map, and neither appears in the prompt
or the generated schema. Generated content supplies only `label`, `center` (`[longitude, latitude]`),
`zoom` (0-22) and at most 500 labelled `markers`; marker HTML, colors, tiles and engines are refused.
With `regions: { geojson, idProperty, palette? }` (1-1000 features, each with a unique string id),
the role also accepts `choropleth: { values, interpolation? }` keyed by region id and
`choroplethLegend`; the trusted adapter builds the fill layer from the host's geometry and ascending
palette (default: the brand fill ramp tokens), and a value for an undeclared region fails closed.

```ts
import { dashboardCatalog, liveDashboardCatalog, mapCatalog } from '@aceshooting/lyra-gen/catalog.js';

const dashboard = dashboardCatalog();
const live = liveDashboardCatalog;
const geo = mapCatalog(dashboard, { mapStyle: 'https://tiles.example.com/style.json' });
```

To review a further role, `node scripts/draft-role.mjs lr-<tag>` (from the package directory of a
repository checkout) drafts an overlay from the published Lyra UI manifest: scalar members get
bounded schemas, closed unions become enums, and object data, callbacks, element references and
URL-like members are listed for review instead of being exposed. The draft is never registered;
`check:catalog` proves every overlay role against the component's declared types, and the browser
conformance suite renders each one in both directions, under reduced motion and with axe.

The `chart` role accepts `valueAxisGutter` (0–1024 pixels or `"auto"`) and
`maxLabels` (1–200 or `"auto"`). Automatic sizing fits formatted value ticks
and thins category labels to the available width.
