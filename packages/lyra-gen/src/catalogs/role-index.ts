import type { LyraGenComponent } from '../types.js';

/** Index metadata of a published role: its family, one-line summary and, for a non-obvious name, a short gloss. */
type RoleIndex = readonly [family: string, summary: string, indexHint?: string];

/** One-line summaries and families of every published role, shown when a prompt lists the role in its index tier. */
const ROLE_INDEX: Readonly<Record<string, RoleIndex>> = {
  accordion: ['Layout', 'Collapsible sections where usually one is open, such as FAQs.'],
  'accordion-item': ['Layout', 'One collapsible section inside accordion.'],
  alert: ['Text', 'A relevant status or recoverable problem.'],
  avatar: ['People', 'A person or team shown by initials.'],
  'avatar-group': ['People', 'The people involved in an item, collapsing beyond a maximum.'],
  badge: ['Text', 'A short textual status that does not rely on color.'],
  barcode: ['Media', 'A 1D barcode encoded as inline SVG.'],
  'bar-list': ['Charts', 'Rank up to 50 named items by one value as horizontal bars.', 'ranked bars'],
  board: ['Layout', 'Responsive dashboard grid of a metric strip and titled panels.', 'dashboard root'],
  'box-plot': ['Charts', 'Compare distributions (quartiles, median) across categories.'],
  'bubble-chart': ['Charts', 'Points over two numeric axes with a third value as bubble size.'],
  'budget-meter': ['Metrics', 'Consumption of a quota or budget against its limit.', 'quota use'],
  button: ['Inputs', 'A named host action or a form submit or reset control.'],
  calendar: ['Time', 'Up to 250 dated events as an agenda list.', 'event agenda'],
  callout: ['Text', 'One highlighted note, tip or caveat.', 'note or caveat'],
  card: ['Layout', 'Related information in one bounded surface.'],
  'category-bar': ['Charts', 'Consecutive ranges of one scale as a segmented bar with a marker.', 'segmented range bar'],
  chart: ['Charts', 'Line or bar chart of up to 8 series over 200 categories.', 'line or bar'],
  'chat-composer': ['Chat and agents', 'A message field for a declared submit action.'],
  'chat-message': ['Chat and agents', 'One user, assistant or system message in a transcript.'],
  'chat-viewport': ['Chat and agents', 'A labelled transcript of role-based messages.'],
  checkbox: ['Inputs', 'One independent yes or no choice.'],
  'checkbox-group': ['Inputs', 'Pick zero or more of up to 24 labelled options.'],
  'checkbox-option': ['Inputs', 'One labelled option inside checkbox-group.'],
  chip: ['Text', 'One compact read-only attribute or applied filter.'],
  chord: ['Charts', 'Two-way flows between up to 32 named groups.', 'two-way flows'],
  citation: ['Chat and agents', 'A reference to a host-resolved source.', 'source reference'],
  'code-block': ['Records', 'A source or command snippet, optionally highlighted.'],
  'comment-thread': ['Chat and agents', 'A read-only threaded discussion transcript.'],
  comparison: ['Records', 'Compare 2-6 options across named criteria.', 'options by criteria'],
  'context-meter': ['Metrics', 'How a token budget is used by up to 12 categories.', 'token budget'],
  'data-grid': ['Records', 'Up to 500 rows the reader may sort, search or page.', 'large sortable table'],
  'data-view': ['Records', 'Up to 500 records switching between table, bar chart and pie chart.', 'table or chart switcher'],
  'date-input': ['Inputs', 'Pick one calendar day within optional bounds.'],
  'description-list': ['Records', 'Up to 50 key facts as label and value pairs.', 'label-value facts'],
  details: ['Layout', 'Secondary detail collapsed under a short summary.'],
  'diagram-viewer': ['Diagrams', 'Sanitized flowchart or sequence diagram from text.'],
  'diff-view': ['Records', 'Compare two versions of a text or source.'],
  divider: ['Layout', 'A separator between two groups of content.'],
  'donut-chart': ['Charts', 'One total split into named parts as a ring.'],
  empty: ['Feedback', 'Why a valid result currently contains no records.', 'empty state'],
  'entity-card': ['Records', 'A dossier card for one named entity with facts and links.', 'entity dossier'],
  'filter-bar': ['Inputs', 'Up to 12 select filters other panels read.', 'select filters'],
  'flame-graph': ['Charts', 'Hierarchical latency, CPU or token profile as a flame graph.'],
  form: ['Inputs', 'Host-approved fields with validation and explicit submit.'],
  'format-bytes': ['Formatting', 'A byte or bit count in readable units.'],
  'format-date': ['Formatting', 'One ISO 8601 date or date-time in the reader locale.'],
  'format-duration': ['Formatting', 'An elapsed time in seconds as days, hours and minutes.'],
  'format-number': ['Formatting', 'One raw number formatted for the reader locale.'],
  funnel: ['Charts', 'How a count narrows across up to 12 ordered stages.'],
  gantt: ['Time', 'Read-only project schedule of up to 200 tasks and dependencies.', 'project timeline'],
  gauge: ['Metrics', 'One value against a known range, with optional thresholds.'],
  'generation-metrics': ['Chat and agents', 'Elapsed time, tokens and throughput of one model run.', 'model run stats'],
  geojson: ['Maps', 'Reviewed GeoJSON points, lines and polygons (up to 50 features).', 'GeoJSON shapes'],
  graph: ['Diagrams', 'A network of up to 200 entities and 400 relationships.', 'network'],
  heading: ['Text', 'A section heading under the host page heading.'],
  heatmap: ['Charts', 'A value over two categorical axes, up to 50 by 50.'],
  histogram: ['Charts', 'How up to 2000 raw values fall into bins.'],
  'histogram-core': ['Charts', 'A lighter histogram without the chart engine.', 'light histogram'],
  'horizontal-bar': ['Charts', 'Up to 8 series over categories with long names as horizontal bars.'],
  input: ['Inputs', 'One short text, search, email or numeric field.'],
  'json-viewer': ['Records', 'Inspect a raw JSON payload, such as an API response.'],
  kanban: ['Records', 'Up to 200 work cards arranged across status columns and swimlanes.', 'work board'],
  kbd: ['Text', 'A keyboard shortcut such as Mod+K.'],
  'key-value-input': ['Inputs', 'Edit non-secret key-value configuration pairs.'],
  'kpi-row': ['Metrics', 'Summarise 1-6 headline metrics with optional change.', 'headline metrics'],
  'log-viewer': ['Records', 'Virtualized structured logs with severity filters and search.'],
  map: ['Maps', 'Up to 500 labelled points on a basemap.'],
  markdown: ['Text', 'A longer formatted explanation written as Markdown.'],
  masonry: ['Layout', 'Variable-height items packed into responsive masonry columns.'],
  'mcp-app': ['Media', 'One reviewed embedded interactive app.', 'embedded app'],
  'media-card': ['Media', 'One image, video or file from an approved origin.'],
  'metric-row': ['Layout', 'A responsive strip of equally sized stat cards.', 'stat strip'],
  'mind-map': ['Diagrams', 'One topic broken into subtopics as a radial map.'],
  'number-input': ['Inputs', 'Enter one exact number within optional bounds.'],
  'number-ticker': ['Metrics', 'One headline number that counts to its new value.', 'animated number'],
  'openapi-viewer': ['Records', 'Render an inline OpenAPI specification with endpoints and schemas.', 'OpenAPI docs'],
  option: ['Inputs', 'One labelled value inside select.'],
  panel: ['Layout', 'A titled dashboard card framing one visual.', 'titled card'],
  'period-picker': ['Time', 'Step or pick a reporting period such as a month.', 'reporting period'],
  'pivot-table': ['Records', 'Cross-tabulate up to 500 records by rows, columns and measures.', 'pivot aggregation'],
  'poll-status': ['Metrics', 'Whether a panel refreshes automatically and when next.', 'refresh status'],
  'progress-bar': ['Metrics', 'Completion of one bounded task as a bar.'],
  'progress-ring': ['Metrics', 'Completion of one bounded task as a compact ring.'],
  'radar-chart': ['Charts', 'Compare up to 8 profiles across 3-20 shared dimensions.'],
  'radial-bar': ['Charts', 'Progress of up to 10 categories as concentric rings.', 'progress rings'],
  'radial-chart': ['Charts', 'Category magnitudes as polar-area wedges.', 'polar area'],
  radio: ['Inputs', 'One labelled option inside radio-group.'],
  'radio-group': ['Inputs', 'Pick exactly one of up to 24 visible options.'],
  rating: ['Metrics', 'A read-only score out of at most 10.'],
  'relative-time': ['Formatting', 'How long ago or until an instant, such as a last update.'],
  row: ['Layout', 'A short horizontal group of related controls or labels.'],
  sankey: ['Charts', 'Weighted flows between up to 50 named stages.', 'stage flows'],
  'scatter-chart': ['Charts', 'The relationship between two numeric measures.'],
  scheduler: ['Time', 'Up to 250 timed or all-day events on a day or week time grid.', 'calendar grid'],
  search: ['Inputs', 'A query field for a declared retrieval action.'],
  'search-query-input': ['Inputs', 'Tokenized facet search query input with autocomplete.'],
  segmented: ['Inputs', 'Switch between 2-12 exclusive views or periods.', 'view switch'],
  select: ['Inputs', 'Choose one value from a short option list.'],
  'series-chart': ['Charts', 'Area, stacked, pie, radar or dual-axis series charts.', 'pie, area, stacked'],
  skeleton: ['Feedback', 'Reserve space during a bounded loading operation.', 'loading placeholder'],
  slider: ['Inputs', 'Choose a numeric value over a finite range.'],
  'source-card': ['Chat and agents', 'One host-resolved source with a short excerpt.'],
  'source-list': ['Chat and agents', 'The host-resolved sources of one response.'],
  'span-waterfall': ['Chat and agents', 'Up to 500 spans on a shared time axis.', 'span timings'],
  sparkline: ['Metrics', 'The shape of one short trend inline beside a metric.'],
  stack: ['Layout', 'A vertical sequence of related content sections.'],
  stat: ['Metrics', 'One named metric with a value, unit and optional trend.'],
  stepper: ['Layout', 'Read-only progress through up to 12 named steps.'],
  steps: ['Layout', 'An ordered procedure or progress through named steps.'],
  'stream-status': ['Metrics', 'The connection state of one data stream.', 'stream state'],
  switch: ['Inputs', 'Enable or disable one setting.'],
  tab: ['Layout', 'One tab inside tabs, naming its tab-panel.'],
  'tab-panel': ['Layout', 'The content of one tab inside tabs.'],
  table: ['Records', 'Typed records in up to 16 columns and 200 rows.'],
  tabs: ['Layout', 'Related sections split into named tabs.'],
  tag: ['Text', 'A short category or keyword label.'],
  'test-results': ['Records', 'A test run as suites of tests with status and duration.'],
  text: ['Text', 'Plain prose or a short explanation.'],
  textarea: ['Inputs', 'Multiline plain text.'],
  'tile-map': ['Maps', 'Regional values on equal tiles, without a basemap.', 'regions as tiles'],
  'time-range': ['Time', 'Choose a numeric or epoch range that panels read.', 'range picker'],
  'time-strip': ['Time', 'Plot up to 250 continuous intervals and marks along an axis.', 'interval strip'],
  timeline: ['Time', 'Dated events in order, such as an incident history.'],
  'timeline-item': ['Time', 'One event inside timeline.'],
  toggle: ['Inputs', 'One labelled toggle inside toggle-group.'],
  'toggle-group': ['Inputs', 'Turn up to 24 toggles on or off, such as visible series.', 'multi toggles'],
  'trace-tree': ['Chat and agents', 'An agent or request trace as a nested span tree.', 'agent trace'],
  tracker: ['Charts', 'Status of up to 200 consecutive periods as coloured cells.', 'status strip'],
  'transfer-list': ['Inputs', 'Move items between Available and Selected panes.'],
  tree: ['Records', 'A read-only hierarchy up to three levels deep.'],
  'tree-select': ['Inputs', 'Pick one or more values from a hierarchical tree.'],
  treemap: ['Charts', 'How a total splits into nested parts.'],
  'waterfall-chart': ['Charts', 'Sequential positive and negative deltas into subtotals and totals.'],
  'word-cloud': ['Charts', 'The relative weight of up to 200 terms.'],
};

const indexed = new WeakMap<LyraGenComponent, LyraGenComponent>();

/** @internal
 * The published role with its `family`, `summary` and `indexHint` filled in unless it sets its own.
 * The result is memoized per definition, so every overlay built from one reviewed role shares it.
 */
export function withRoleIndexOf(role: string, component: LyraGenComponent): LyraGenComponent {
  const entry = Object.hasOwn(ROLE_INDEX, role) ? ROLE_INDEX[role] : undefined;
  if (!entry) return component;
  const known = indexed.get(component);
  if (known) return known;
  const [family, summary, indexHint] = entry;
  const result: LyraGenComponent = { family, summary, ...(indexHint ? { indexHint } : {}), ...component };
  indexed.set(component, result);
  return result;
}

/** Fills the index metadata of every published role in a role map (see `withRoleIndexOf`). */
export function withRoleIndex(components: Readonly<Record<string, LyraGenComponent>>): Record<string, LyraGenComponent> {
  return Object.fromEntries(Object.entries(components).map(([role, component]) => [role, withRoleIndexOf(role, component)]));
}

/** @internal Roles with published index metadata, for coverage checks. */
export const roleIndexNames: readonly string[] = Object.freeze(Object.keys(ROLE_INDEX));
