# @aceshooting/lyra-gen

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-gen.json)](https://codecov.io/gh/aceshooting/lyra-ui)

Generated views, interactive chat and saved/live dashboard contracts for Lyra UI. It accepts a
reviewed component catalog and bounded declarative data; the host supplies model requests, authorized
data, action handling and storage. Check the installed package's version and compatibility profile.
The [program roadmap](https://github.com/aceshooting/lyra-ui/blob/main/docs/roadmap/generative-ui.md) separates implementation from remaining
qualification, planned features and conditional work.

The package provides catalog subsets, deterministic JSON generation prompts, a restricted Markup
parser, view validation, revision-checked patches, local binding state, a browser renderer and host
persistence contracts. The [compatibility profile](docs/compatibility.md) defines the 3.x contract,
separately experimental A2UI candidate entry and qualification status. Each protocol and
host integration retains its documented limits; API availability does not establish full protocol
conformance or qualify an application's deployment.

To connect a model to these views (a chat element, provider connectors, an agent loop and a server
handler), use the companion [`@aceshooting/lyra-live`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md).

## Choose an integration

Requires Node ≥22 for package tooling and a compatible `@aceshooting/lyra-ui` peer. The browser
recipes use granular module imports through the application's bundler. Run repository examples
from a built workspace or adapt their source into the application.

| Task | Guide |
| --- | --- |
| Explore scripted Markets, Weather and travel budgets | [Guided demo](docs/guided-demo.md) |
| Select roles and generate prompts | [Catalog presets](docs/catalog-presets.md) |
| Stream JSON or expand keyed rows | [Structured input and templates](docs/structured-input.md) |
| Mix prose and generated views | [Interactive chat](docs/interactive-chat.md) |
| Connect an existing transport | [AI SDK](docs/ai-sdk.md), [AG-UI adapter](https://github.com/aceshooting/lyra-ui/blob/main/docs/ag-ui-adapter.md), [A2UI processor](docs/a2ui.md) |
| Run a server/client example | [Server transport](docs/server-transport.md) |
| Use catalogs from Python or another language | [Generated JSON artifacts](docs/artifacts.md), [Python agent host](examples/python-agent/README.md) |
| Seed a first saved dashboard | [Saved-dashboard template](docs/artifacts.md) |
| Render, schedule and restore | [Browser rendering](docs/rendering.md), [server snapshots](docs/ssr.md) |
| Confirm an action | [Approval composition](docs/approval.md) |
| Review an external destination | [Host navigation](docs/navigation.md) |
| Save or publish a dashboard | [Host persistence](docs/dashboards.md), [executable development host](examples/saved-dashboard/README.md) |
| Filter, navigate or cite values | [Live dashboard composition](docs/dashboard-composition.md) |
| Recover or upgrade stored answers | [Recovery and diagnostics](docs/recovery-and-diagnostics.md), [catalog migrations](docs/stored-answer-migrations.md) |
| Review trust and compatibility | [Security](docs/security.md), [threat fixtures](docs/threat-matrix.md), [compatibility](docs/compatibility.md) |

## Render a validated view

Use granular entry points. Importing the package root registers no elements; `gen-view.js`
registers `<lr-gen-view>`. The browser example below uses the built-in catalog's plain text roles.
The installed package's explicit `exports` map defines the import boundary; see
[supported paths and migration](docs/compatibility.md#supported-api-boundary). Files in `examples/`
are application source recipes, not exported runtime modules.

```ts
import '@aceshooting/lyra-ui/theme.css';
import { initialCatalog, subsetCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import { LyraGenViewElement } from '@aceshooting/lyra-gen/gen-view.js';

const selected = subsetCatalog(initialCatalog, ['stack', 'heading', 'text']);
if (!selected.ok) throw new Error('The requested catalog is unavailable.');
const catalog = selected.value;
const result = validateView({
  version: '1', catalog: { id: catalog.id, version: catalog.version },
  surfaceId: 'answer-1', revision: 0,
  root: { id: 'summary', type: 'stack', children: [
    { id: 'title', type: 'heading', text: 'Quarterly summary' },
    { id: 'detail', type: 'text', text: 'Revenue increased this quarter.' },
  ] },
}, catalog);
if (!result.ok) throw new Error('The generated view was rejected.');

const view = new LyraGenViewElement();
view.catalog = catalog;
view.document = result.value;
document.body.append(view);
```

Catalog roles such as `text`, `input` and `chart` map to trusted tags. Generated node `type` values
are catalog roles, not arbitrary element names. Each node needs a unique explicit `id`. Structured
properties use JSON values and are validated against the selected role's schema.

### Generated typography and component parts

Generated headings and paragraphs use the Lyra typography scale and have zero margins. Set
`--lr-gen-heading-font-size`, `--lr-gen-heading-font-weight`, `--lr-gen-heading-margin`,
`--lr-gen-text-font-size` or `--lr-gen-text-margin` on the view to override these defaults.

A host can adopt its own stylesheet into the view's open shadow root. Select the generated role
with `data-gen-type` and the underlying component's documented part with `::part()`. The same
rules apply after asynchronous loading or replacement of a generated component.

```js
await view.updateComplete;
const theme = new CSSStyleSheet();
theme.replaceSync(`
  [data-gen-type="chart"]::part(data-table-toggle) { justify-self: end; }
  [data-gen-type="card"]::part(base) { border-radius: var(--lr-radius); }
`);
view.shadowRoot.adoptedStyleSheets = [...view.shadowRoot.adoptedStyleSheets, theme];
```

## Generate with a selected catalog

```ts
import { initialCatalog, subsetCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { buildCatalogPrompt, exportCatalogJsonSchema } from '@aceshooting/lyra-gen/prompts.js';

const selected = subsetCatalog(initialCatalog, ['stack', 'heading', 'text', 'button']);
if (!selected.ok) throw new Error('The requested catalog is unavailable.');
const prompt = buildCatalogPrompt(selected.value, { maxCharacters: 16_384 });
const schema = exportCatalogJsonSchema(selected.value);
// Pass prompt/schema to your host-owned generation transport.
// Validate the returned value with validateView before using it.
```

The prompt requests JSON. The exported schema describes the structural envelope; runtime
validation additionally checks identity, catalog, slot, binding and action rules. Provider support
for this JSON Schema profile must be checked by the host. `exportCatalogArtifact()` exports plain
catalog metadata without executable module loaders.

Keep numeric data as finite JSON numbers and dates as unambiguous ISO 8601 strings where the
schema admits them. The host chooses display locale and requested prose language separately.
Do not replace a numeric source value with a localized display string. Properties whose actual
component schema requires a string still use that documented type.

Property schemas are a bounded JSON Schema subset. An object schema is closed by default
(`additionalProperties: false`). For map-like input, give `additionalProperties` a value schema
together with the required `maxProperties` and `propertyNames: { maxLength }` ceilings (optional
`minProperties` and `propertyNames.minLength`). Declared `properties` keep their own schemas,
`maxProperties` counts every key, prototype-related keys are always refused, and a map key named
like a URL or navigation sink is refused by the content policy, except in a property its role lists as
`displayData`. `exportCatalogJsonSchema()` emits
the same value schema and ceilings:

```ts
const counts = { type: 'object', properties: {}, additionalProperties: { type: 'integer', minimum: 0 },
  maxProperties: 24, propertyNames: { maxLength: 32 } } as const;
```

A string schema may carry a `pattern`: an ECMAScript regular expression of at most 256 characters,
compiled once with the `u` flag and matched as an unanchored search (write `^...$` for the whole
string); a mismatch reports `schema.pattern` with a hint naming the pattern, and exported JSON
Schemas, provider tools and signature prompts carry it. A pattern that does not compile, uses a
backreference, or repeats a group holding a variable quantifier or an alternation (`(a+)+`,
`(a|ab)*`, `(?:-[a-z]+)*`) makes the schema invalid and `createCatalog()` throw, so validation never
backtracks exponentially; prefer a character class with length bounds such as `^[a-z0-9-]{2,40}$`.
Accepted patterns run in time proportional to the string, also with lookarounds; a counted group with
thousands of copies, such as `(?:ab){3000}`, is refused.

A role can declare `hostProperties` for element properties that only its trusted
`prepareProperties` adapter supplies, such as a formatter callback. The view assigns those adapter
outputs, while generated content can neither set nor bind them, and `buildCatalogPrompt()`,
`exportCatalogArtifact()` and `exportCatalogJsonSchema()` omit them. Reserving a
property the role also declares in `properties`, for example after spreading a packaged role, takes it
out of the generated schema. Required, bound and URL or navigation properties cannot be reserved:

```ts
const metric = { tag: 'lr-stat', properties: { label, value }, hostProperties: ['valueFormatter'],
  prepareProperties: (props) => ({ ...props, valueFormatter: formatHostValue }) };
```

When an element calls a property something else than the schema does, `elementProperties` maps the
schema name to the element's, for example `{ selected: 'selectedKey' }`. Stored views, bindings, prompts and
exported schemas keep the schema name; the view and `exportLyraTemplate()` use the element's. A role
that spreads a packaged one and drops such a property from `properties` has to drop its mapping too.

Rules the bounded schema cannot express, such as one property depending on another, belong in the
role's trusted `validateProperties(props)`. It returns `{ path, message, hint? }` problems with
`path` relative to `props`; validation reports each as `props.invalid` at the node, so
`formatRepairMessage()` names the node and `recovery: 'isolate'` contains only that node. The
view runs it again on the values a node renders. The table, shared number `format`, and map
choropleth roles use it, so a currency format without a currency or an undeclared region id fails
validation instead of rendering.

`exportCatalogSchemaForProfile(catalog, 'closed-json-v1')` returns a diagnosed result for a narrow
closed, single-leaf profile. Unsupported unions, open maps, bindings and actions are rejected by that profile.
The `json-schema-2020-12` profile preserves the full structural artifact. These names describe
schema profiles; neither name is a provider acceptance or conformance claim.

For task-specific examples, select from the same active catalog:

```ts
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { selectExamples, createExampleAblation } from '@aceshooting/lyra-gen/examples.js';

const selected = selectExamples(initialCatalog, 'data', { maxExamples: 2, maxBytes: 8_192 });
if (!selected.ok) throw new Error('Example selection failed.');
const portableExamples = selected.value.source;
const ablation = createExampleAblation(initialCatalog, ['summary', 'data']);
// Supply portableExamples as host-selected context, alongside the same prompt/schema.
// ablation is paired offline configuration, not a model run or an improvement result.
```

Supported example tasks are `summary`, `form`, `data` and `retrieval`. Selection is deterministic
and bounded by the UTF-8 size of its complete artifact. An example requiring an unavailable role
or property is skipped; the selector never broadens the catalog or grants an action/data reference.
The versioned source reuses reviewed catalog examples. `createExampleAblation()` pairs an empty
example set with the selected set and marks its configuration `measured: false`; real validity,
token and latency effects remain unmeasured until the host runs an approved campaign.

### Normalize misplaced properties

Pass `{ normalize: true }` to `validateView(input, catalog, options)` or
`createJsonViewStream({ catalog, normalize: true })` to move misplaced catalog-declared node
members into `props`. On a role without text content, a string `text` moves into the first
available declared `caption` or `description` property, including an empty string destination.
Each move produces a `node.normalized` warning at the original JSON Pointer, subject to the
diagnostic limit. Existing conflicting properties, unknown members and invalid values still
fail ordinary validation. The input stays intact. Strict placement is the default. Add
`keepDefective: true` to also receive `storable`, the normalized input to persist; with
`recovery: 'isolate'` it replays to the same accepted view and `isolated` list (see
[recovery and diagnostics](docs/recovery-and-diagnostics.md)).

`buildCatalogPrompt()` omits renderer-only metadata and implicit defaults; `{ profile: 'signature' }`
(opt-in) describes each role on one typed line, and `{ format: 'markup' }` asks for Lyra Markup.
`{ fullRoles: [...] }` describes only those roles (plus their required children) in full and lists
every other role in a compact index (one line per role `family`, or `role -- summary`) that stays
valid output.
`exportCatalogJsonSchema()` hoists repeated sub-schemas into `$defs` (`{ inline: true }` for the
expanded form). `{ functions: registry }` on `buildCatalogPrompt()` also lists the registered `computes` functions
(`name(arguments) => result -- description`, from the new optional `LyraGenFunction.description`), and on
`exportCatalogJsonSchema()` restricts `computes.fn` to their names; the schema's accessible-name alternatives now
include `a11y.label`, as the validator accepts. `buildRefinementPrompt()` requests a patch scoped to one node, and
`@aceshooting/lyra-gen/provider-tools.js` wraps prompt and schema as Anthropic, OpenAI and AI
SDK-style tool definitions. See [catalog presets](docs/catalog-presets.md#prompt-profiles-and-size)
and [structured input](docs/structured-input.md#prompts-refinement-and-provider-tools).
`validateDashboardInput()` and `lookupCatalogDocs()` from `@aceshooting/lyra-gen/dashboard-input.js`
admit a `{ title, board }` dashboard tool argument (parse, validate with bounded isolation, repair
message, plan warnings marked `blocking`, an optional deferred `revision` function called only on
success) and answer a model's role-documentation lookup, without network access;
`describeDashboardInputOutcome()` words the result for the model (rejected, isolated, layout advice
or accepted) and says whether to show the board now. See
[dashboard tool input](docs/structured-input.md#dashboard-tool-input).
`buildDashboardAgentPrompt()` from `@aceshooting/lyra-gen/dashboard-prompt.js` builds the matching
agent system prompt (working, layout, composition and untrusted-content rules, then the root-output
signature catalog prompt) with the render and docs tool names as options. See
[dashboard agent prompt](docs/structured-input.md#dashboard-agent-prompt).

`formatRepairMessage(diagnostics, { maxCharacters, view })` turns validation diagnostics, each with a
model-facing `hint`, into a compact, deterministic, size-bounded repair instruction grouped by node;
`isRepairableDiagnostic()` says which failures a host may send back to the model.

**Lyra Lines (opt in).** `@aceshooting/lyra-gen/lines.js` parses a compact one-line-per-node output
syntax into an ordinary JSON v1 view before validation; nothing is stored as Lines.
`buildLinesPrompt()` from `@aceshooting/lyra-gen/prompts-lines.js` asks a model for it. It measures
about 0.56x JSON's approximate tokens on the offline dashboard benchmark and stays opt in until
evaluated with a real model. See [Lyra Lines](docs/lines.md).

## Parse restricted Lyra Markup

```ts
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { parseMarkup } from '@aceshooting/lyra-gen/parser.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';

const parsed = parseMarkup(
  '<stack id="root"><text id="greeting">Hello &amp; welcome</text></stack>',
  { catalog: initialCatalog, surfaceId: 'answer-2', revision: 0,
    allowedTags: Object.keys(initialCatalog.components) },
);
const validated = parsed.status === 'complete' && parsed.view
  ? validateView(parsed.view, initialCatalog)
  : undefined;
```

Parsing checks syntax; a complete parse still needs catalog/runtime validation. Strings are
quoted, booleans and numbers use JSON braces (`disabled={false}`), and objects use a JSON object
inside those braces (`action={{"name":"save","payload":{}}}`). No JavaScript is evaluated.
See [RFC 0006](https://github.com/aceshooting/lyra-ui/blob/main/docs/rfcs/0006-lyra-markup.md) for escaping, limits and exact grammar.

`createMarkupParser()` buffers a bounded document and exposes its view at `finish()`.
`createIslandParser()` from `islands.js` preserves prose and publishes complete fenced `lyra`
islands as closing fence lines arrive. An unfinished island stays inert. These APIs do not render
each partial opening tag or guess missing identities.

For complete JSON streams and explicit-key repeated rows, see
[structured input and templates](docs/structured-input.md). Neither route exposes partially
validated controls or grants data/action authority.

## Structured charts and tables

Converters in `converters.js` validate typed data instead of embedding a JSON string in a
component property. For example:

```ts
import { chartToView } from '@aceshooting/lyra-gen/converters.js';

const chart = chartToView({
  label: 'Monthly orders', type: 'bar', labels: ['January', 'February', 'March'],
  series: [{ label: 'Orders', values: [12, null, 18] }],
}, { surfaceId: 'orders', nodeId: 'monthly-orders', revision: 0 });
if (!chart.ok) throw new Error('Chart data was rejected.');
// Assign chart.value to a view using initialCatalog.
```

`chartToView()` / `viewToChart()` preserve numeric values and missing observations. A table uses
`tableToView({ caption, columns, rows })`, with each column declaring `key`, `label`, `type` and
optional `nullable`. Its result is an artifact containing `.view` plus preserved column metadata;
`viewToTable(artifact)` restores the typed source shape. Keep that metadata beside the view if a
round trip is needed. Limits include 16 table columns, 200 rows/categories and 8 chart series. For locale-aware numeric,
currency, percent, unit and ISO-date column display in `table` and `data-grid`, see [typed values](docs/dashboard-composition.md#typed-values-and-source-details);
formatting keeps raw source values intact and formatted columns sort by those raw values.

## Browser contract

Set `.document` to a `LyraGenView` and `.catalog` to its trusted catalog. `.bindingState` supplies
JSON values for declared bindings. A node's `reads` maps a declared, non-URL property to a state
path that a binding in the same view owns, so a slider bound to `/limit` can drive a sibling
gauge or stat live without a new revision; a read value applies only while it satisfies the
property schema, otherwise the node's own `props` value stays. A node's `liveReads` maps a property to a
pointer into the host-published `.liveData`; reassigning `.liveData` updates those properties with
no new revision or state change, so streamed metrics and freshness indicators stay current. Each live
value a node reads is copied and frozen once per assignment (accessors are never invoked) and bounded
by the runtime hard limits, not by `.limits`. While a value is missing or `null` the node keeps its
`props`; it also does when the property cannot take the value, and `lr-gen-warning` then reports that
once as `live.refused`. A `repeat` shows no items for a value that is not a readable list and
reports it the same way. Assign new data instead of changing it in place. `.controlled`
selects host-controlled state; listen for `lr-gen-state-change` and supply the accepted state. The
read-only `.surfaceState` is the frozen
current state of the accepted `.acceptedView` (surface id, revision, values, dirty pointers): it follows
edits, resets and revision reconciliation, and in controlled mode reflects `.bindingState`, not
unaccepted proposals. Both are `undefined` while the view is empty, rejected or only a streaming
preview. `.enabledActions` can restrict available
catalog actions further. `.confirmAction(action, signal)` supplies host approval for catalog
actions marked `confirm`. The [approval example](docs/approval.md) connects that callback to a
real `lr-confirm-bar`. Set `.limits` to lower admission ceilings; overrides cannot exceed the
runtime hard limits.

The view emits `lr-gen-action` with `{ surfaceId, nodeId, revision, name, payload }`,
`lr-gen-state-change` with `{ surfaceId, revision, nodeId, values, dirty }`, `lr-gen-error` with
`{ diagnostics }` for a failure (a rejected view or state, a failed load or a refused action), and
`lr-gen-warning` with `{ diagnostics, isolated }` for a view that renders with something left out (its
`isolated` node ids were contained by `recovery="isolate"`, or a live value was refused). Rendering never performs the application's
action. `reset()` resets the rendered native forms and every bound control outside them (filters, sliders, ranges, selections)
to their accepted defaults: the host `bindingState` value, else the node's `props` value, else the
element's initial value; its proposals (one per form, then one for the controls outside forms) chain,
so a controlled host that accepts each one synchronously still receives all of them. `resetState(pointers?)` resets only the named owned state paths, or all
of them, and publishes one `lr-gen-state-change` proposal, so a "Reset filters" button needs no
host bookkeeping. Preserve surface and node identities when replacing a view so retained
state belongs to the same logical controls.

Read-only `.status` is `empty`, `loading`, `ready`, `error` or `interrupted`; `.busy` is true during
loading and is reflected through host `aria-busy`. When only `.liveData` changes, a ready view stays
`ready` unless the update fails or shows a component that still loads. `lr-gen-ready` carries `{ surfaceId, revision, changes? }`
once after that accepted revision's encountered modules and generated child updates settle.
`lr-gen-settled` carries `{ surfaceId, revision, outcome }` once per committed document revision when it
ends: `ready` (after `lr-gen-ready`), `error` (rejected or a load failed), `interrupted` (the element was
disconnected) or `superseded` (another document replaced it first); `await view.whenSettled(revision?)`
resolves with the same detail instead of polling `status`; after a reconnect re-arms an unfinished
revision it waits for that revision's new outcome rather than answering with `interrupted`.
`changes` (absent for a surface's first ready revision) lists the node ids `added`, `changed` and
`removed` since the previous ready revision, as `diffViews(previous, next)` computes; the added
and changed components also carry the unstyled `changed` part until the next ready revision, so a
host can highlight a refinement with `lr-gen-view::part(changed)` (honor `prefers-reduced-motion`).
It does not certify remote resources fetched independently by a child.
`preloadCatalog(catalog, roles?)` from `catalog.js` warms the lazy component modules the
catalog's roles declare so views do not load them again; it never rejects, and a failed preload
is retried by the next render ([details](docs/rendering.md)).
`elementForNode(nodeId)` returns a node's rendered element in the current revision (or
`undefined` while it is unknown, loading, failed or isolated); every rendered element also carries
`data-gen-id` and `data-gen-type`, and keeps its identity across revisions and keyed reorders. Readiness does not move
focus or announce completion automatically; the chat host decides its completion announcement.

`createTypedCatalog()` from `typed-catalog.js` preserves action names and payload types from const
definitions, and optionally infers state from a supplied schema. `.action(name, payload)` and
`.parseState(input)` still perform runtime validation. Static inference cannot enforce numeric or
resource bounds and never replaces runtime admission or host authorization.

```ts
import { createTypedCatalog } from '@aceshooting/lyra-gen/typed-catalog.js';

const typed = createTypedCatalog({
  id: 'app-summary', version: '1',
  components: { text: { tag: 'p', properties: {}, text: true } },
  actions: { save: { payload: { type: 'object', properties: {
    query: { type: 'string', maxLength: 128 },
  }, required: ['query'], additionalProperties: false } } },
});
const action = typed.action('save', { query: 'Recent orders' });
// Unknown action names and wrong payload types are TypeScript errors; bounds are checked at runtime.
```

Diagnostics have a stable code, a JSON Pointer path, severity and a safe explanatory message;
source parsers can also provide original UTF-16 offsets. Keep diagnostics for developer review
and present localized application recovery text to users.

## Live dashboards

`dashboardCatalog()` and the `liveDashboardCatalog` preset add reviewed dashboard roles (titled
`panel` cards that readers can maximize and restore, gauges, sparklines, progress, funnels, tabs, timelines, series charts, treemaps, sankeys, heatmaps, regional tile maps, data grids,
time ranges, filter bars, value formatting, callouts, tags, statistics charts and more); the full
overlay is a reviewed pool, so prompt with a preset or a `subsetCatalog()` of it. `mapCatalog(base,
{ mapStyle, mapStyleDark?, regions? })` adds markers and choropleth regions over a host-owned basemap, and
`mcpAppCatalog(base, { resources, tools })` embeds a sandboxed MCP App whose tool requests surface as
a confirmed `mcp-tool-call` action for the host to authorize and run (`input: false` on a resource
keeps generated input away from that app; a resource `src` must be a relative or HTTP(S) URL of at
most 2048 characters; a base catalog that already defines `mcp-tool-call` is refused). `mediaCatalog(base, { origins })`
adds a `media-card` whose `src` may only use the exact HTTPS origins you approve, and `mediaCatalog(base,
{ assets: { logo: { src: '/media/logo.png', kind: 'image', alt: 'Logo' } } })` lets the model pick a reviewed
asset id instead of writing an address. The `board` role plans a 3-column desktop grid and `planDashboard()`
reports `layout.last-row` when the final row stays partly empty. See
[catalog presets](docs/catalog-presets.md).

Streams render progressively: with `progressive: true` the JSON stream and `createProgressiveMarkupParser()` yield validated, growing partial views, which `lr-gen-view.partial` previews (inert, open nodes marked `partial`) until the commit arrives. A preview never changes the committed state: it starts no data query, its missing controls do not drop dirty edits, and the commit is reconciled and revision-checked against the last committed document. Data reaches panels without a new revision. A catalog declares host `queries`; a node names one in
`dataQuery` (literal `params`, `paramReads` from filters, selection or a time range) and reads the
result through `liveReads`, while `.queryProvider` runs each distinct argument set once, aborts
superseded runs and keeps the last result (`query-pending`, `query-failed` parts). `repeat` renders one
template child per keyed item of a live-data, query or state array (`itemReads` are item-relative), and
`.liveData` streams host values into `liveReads`. `visible` and `checks` take conditions over owned state, live data or the current item, `computes` derives a property through a host pure-function registry (`.functions`) from a reference, a literal `{ value }` or an array of up to 32 entries mixing both (`[{ source: 'state', pointer: '/factor' }, { value: 1250 }]`); the bounded built-ins are `formatNumber`, `pluralCategory`, `sum`, `count`, `multiply`, `divide` (`[dividend, divisor]`), `percentOf` (`[part, whole]` → `part / whole × 100`), `round` (`[value, digits?]`, 0 to 12 places) and `clamp` (`[value, min, max]`), which take finite numbers and fail, keeping the node's own `props`, on overflow, a zero divisor or whole, invalid digits or `min > max` instead of producing NaN or Infinity; an optional computation `format` (`{ style: 'currency', currency: 'EUR', notation: 'compact' }`, the slider's number-format shape) shows a numeric result as localized text, and `a11y` adds a label, description, polite live region or decorative hiding per node. Validation removes `a11y.hidden` from a node that is, or contains, something keyboard focusable (an interactive role, an action or binding, or a role such as `panel`, `tabs`, `details` or `table` whose element renders its own controls) and reports an `a11y.hidden-focus` warning, so focus never lands on content assistive technology cannot perceive. A `visible` condition that reads state owned by a control inside the same node (or the node itself) reports a `visible.self-owned` warning, because hiding the node would remove the only control that can show it again. `editDashboardLayout()` adds and removes panels.

Interop and tooling: `@aceshooting/lyra-gen/adapters/json-patch.js` translates RFC 6902 operations to
and from revision patches; `@aceshooting/lyra-gen/adapters/ag-ui.js` reduces AG-UI state snapshots and
deltas into validated views, and only a snapshot or a delta that writes `bindingState` replaces the reader's
edits (assign the reducer's `bindingState` as it is, not a copy); `bridge.resolveData(chunk)` reconciles AI SDK data parts by name and id.
`createModelContext(view, state, { catalog, private })` (`model-context.js`) returns a bounded,
deterministic summary of what the user sees and edited for the next model turn, never emitting private
or sensitive-field values. `parseModelContext(input, { view, catalog, private, maxBytes })` validates that object on the server when it arrives from an untrusted client (bounded plain JSON, known members, well-formed ids and pointers, the view's surface, revision and nodes, private and sensitive state removed) and returns a rebuilt copy or `model-context.*` diagnostics; `toPromptText()` writes ids, types and edited paths bare only when plain and otherwise as escaped JSON strings, and never emits `<`, `>` or `&` raw inside a value. Both `createModelContext()` and `exportViewData()` also take an `lr-gen-view` element alone
(`createModelContext(element, options)`, `exportViewData(element, options)`; export reads the
displayed snapshot, the model context its `acceptedView`, `surfaceState` and catalog), and fail with `model-context.state` or `export.state` while
nothing is accepted. `exportViewData()`, `toCsv()` and `exportPrintableHtml()` (`data-export.js`)
export panel data and a script-free printable document (`neutralizeCsvFormula()` quotes a text cell whose first non-blank character is a formula trigger, full-width forms included, a NaN, infinite or non-positive table, cell, length or byte cap falls back to its default and a larger one is clamped to its hard ceiling (4096 tables, 2,000,000 cells, 50,000,000 CSV characters or printable bytes), `toCsvBundle(tables, { titles?, ...csvOptions })` writes several tables into one CSV under one shared size bound, a string passed to `exportPrintableHtml()` is read as markup (escape plain text first), printed values with a number or date format read as on screen, in the `locale` option or English, and printable reduction ends raw-text elements such as `textarea` at their first end tag; `exportableNodes()` gives each node a unique `.csv` name that avoids Windows device stems, `exportableRoles` lists every role that exports a table, `canExportNode(node, state?)` says whether one node yields rows, and `headings` translates the column keys: `label`, `value`, `index`, `stage`, `comparison`, `unit`, `caption`, `delta`, `min`, `max`, `used`, `limit`, `id`, `parent`, `source`, `target`, `text`, `weight`, `group`, `q1`, `median`, `q3`, `x`, `y`, `radius`, `status`, `kind`, `start`, `end`, `duration`, `time`, `location`, `longitude`, `latitude`; numbers export raw, a column with one fixed currency or unit names it in its header (`Net (EUR)`), and a per-row `currencyKey` column is followed by a `Net (Unit)` column holding each row's effective code (its valid code, else the column `currency`, else empty) unless that key field is itself an exported column; an unlabelled table takes its nearest labelled ancestor's label as title, `roles`/`excludeRoles` filter by role and `untitled: 'empty'` leaves an unlabelled title blank); `copyDashboardPanel()` (`dashboard-copy.js`)
copies a panel between views as a validated insertion. `planDashboard()` and `dryRunDashboard(view, catalog, { queryProvider })` (`dashboard-plan.js`) describe each panel's data sources and controls and run every bound query once, without actions or state changes, so a host can see which panels are ok, empty, failed or oversized before publishing. A root node that queries, repeats or reads live data is planned and judged as a panel too, a repeat whose item list is missing or not an array is `empty`, each host `liveData` value a panel reads must be bounded JSON, and `timeoutMs` clamps to the 2147483647 ms timer maximum. Like diagnostics, their `message` text is an English developer explanation; a publishing UI shows localized text keyed by each panel's `status` and each warning's `code`. `import '@aceshooting/lyra-gen/devtools.js'`
registers `<lr-gen-devtools>`, a read-only development inspector (`inspector.target = view`) that
production bundles leave out when it is only imported in development builds. It reads the target's
document, state and event details as bounded JSON, so rejected or cyclic inputs show as unreadable
rather than throwing, masks string and number copies of sensitive values (submit payloads included),
and forgets a cleared target's records. The inspector uses English unless you supply translated
labels and messages through `inspector.strings`.

`@aceshooting/lyra-gen/scripted-conversation.js` drives a branching, no-model conversation on one
generated surface: `createScriptedConversation()` takes a validated choice tree and a `buildStep()`
returning each step's view or patch, owns the path, Back and Restart, gives every transition a new
strictly increasing revision, never lands a superseded build and coalesces control edits
(`controlsOnNavigate: 'reset'` starts each entered step from the initial and per-step `controls`);
`connectScriptedConversation()` binds it to an `lr-gen-view`. See
[guided demo](docs/guided-demo.md#build-a-branching-scripted-conversation).
`@aceshooting/lyra-gen/adapters/a2ui-candidate.js` also exports `A2uiV1Processor`, an opt-in A2UI v1.0
candidate processor (published wire shapes `"version": "1.0"`, `@catalogId`, `@accessibility`) with
host-registered catalogs, nesting rules and coded v1.0 errors; see [A2UI](docs/a2ui.md#candidate-v10-processor).

## CLI and replay

From a built repository checkout:

```sh
node packages/lyra-gen/bin/lyra-gen.mjs help
node packages/lyra-gen/bin/lyra-gen.mjs validate packages/lyra-gen/examples/fixtures/support-chat.json
node packages/lyra-gen/bin/lyra-gen.mjs benchmark --iterations 100 --format both
```

The CLI defaults to the full catalog; `--preset` selects a [reviewed request catalog](docs/catalog-presets.md)
for prompt, schema, validation, recording and replay. `prompt` emits generation instructions; `schema` exports
its structural schema; `validate` accepts a file or `-` for standard input. `record` and `replay`
operate on a validated-source `ReplayRecord`, not a timed chunk recording. Invalid input exits
nonzero. The offline benchmark measures parsing/validation, not provider or browser performance.

For timed browser playback, `replay.js` provides `parseReplayRecording()` and
`replayRecordedChunks(recording, onChunk, { signal })`. It validates bounded versioned
`ReplayRecording` data, then invokes the synchronous callback at its original offsets. Abort
stops pending playback; reset or disposal must abort before replacing the parser/controller.
The [recording](examples/recordings/chat-review.v1.json),
[browser composition](examples/recorded-replay.ts) and Storybook **Recorded Cadence** scene use
authored synthetic text and offsets, not provider output or latency. See the
[measurement guide](https://github.com/aceshooting/lyra-ui/blob/main/benchmarks/generative-ui/README.md) for workloads, visual checks and
measurement limits. The [OpenUI experiment](docs/openui-experiment.md) remains a separate no-go
runtime-importer result.

`npx lyra-gen init` scaffolds a working host with a fake provider; `@aceshooting/lyra-gen/mock-data.js`
derives deterministic sample query and live data from the catalog, and
`@aceshooting/lyra-gen/telemetry.js` reports parse, validate and render spans without state values
or user text. See [developer tools](docs/developer-tools.md).

## Dependencies

Runtime dependencies are `lit` for rendering and `tslib` for emitted TypeScript helpers.
`@aceshooting/lyra-ui` is a required peer used by the browser view and the built-in catalog's
component loaders. Check this package's `package.json` for the supported peer range. The parser,
schema and runtime modules do not require a model-provider SDK or a protocol runtime dependency.

There is no telemetry collector or automatic model request. The host chooses provider transport,
logging, analytics and persistence. Trusted catalog loaders and application callbacks can load
modules or contact services; review them as application capabilities. See the repository's
dependency inventory and license tooling for the complete resolved development graph.

Lyra Gen is MIT licensed. It is an optional companion for applications using Lyra UI; Lyra UI
remains independently usable and never imports this companion.
