# Structured JSON streams and keyed templates

These helpers use the same versioned view and catalog contracts as the generated
renderer. They do not execute model-produced scripts, fetch data, grant permissions or invoke
actions. Hosts retain responsibility for transport, data authorization and action dispatch.

## Structured input

`createJsonViewStream({ catalog, limits })` consumes string chunks with `push(chunk)`. The scanner
retains string, escape, delimiter and container state between calls. It scans arriving text
incrementally and checks nesting, member counts, array lengths, value counts and UTF-8 source
bytes without rescanning the retained document after each chunk. A surrogate pair split across
string chunks has the same byte accounting as the joined pair. Network byte streams should first
use a streaming `TextDecoder`; transport decoding remains a host responsibility.

Every `push` result is either `incomplete` or `error`. Even a complete-looking document does not
expose a view until the host calls `finish()`. Finishing performs bounded JSON admission and full
active-catalog view validation. A successful result has `status: 'complete'` and `view`; malformed,
truncated, oversized or unauthorized input has `status: 'error'` and diagnostics. Duplicate decoded
JSON keys reject, including differently escaped spellings of the same key.

`parseJsonView(source, options)` uses the same scanner and finish path. Equivalent batch and
chunked inputs have the same final view, diagnostics, UTF-16 syntax offsets and byte counters.
Schema and view diagnostics retain their JSON Pointers; these semantic diagnostics do not yet
include token-level source maps. `receivedCodeUnits` and `receivedBytes` measure the inspected
prefix when an error stops admission.

`cancel()` discards buffered input and returns a terminal `cancelled` result without a view.
Terminal results are stable: subsequent pushes cannot update a completed, cancelled or failed
stream. Create a new stream for a retry or a replacement generation. The host must also cancel
its transport/provider work; cancelling this parser does not cancel a network request.

This frontend accepts complete version-1 views, not arbitrary tool-call envelopes, JSON Patch
(see `adapters/json-patch.js`), unframed concatenated documents or a protocol session. Model requests
and any repair calls remain host-owned.

Progressive previews are opt in: `createJsonViewStream({ catalog, progressive: true })` (or
`{ minCodeUnits }`) and `createProgressiveMarkupParser({ catalog, surfaceId, revision, progressive })`
(`@aceshooting/lyra-gen/progressive.js`) return a `partial` on some `incomplete` pushes. A partial holds
the complete nodes received so far, with still-open containers closed and listed in `partialNodes`;
an unfinished trailing node or member is left out, never guessed, and every partial passes strict
`validateView`. Partials only grow: a shown node keeps its id and type. A partial carries the surface
and revision the final commit will carry; assign it to `lr-gen-view.partial`, which renders it inert,
fires no `lr-gen-ready` and marks open nodes with the `partial` part, until the committed `document`
arrives. Clear it when the stream fails or is cancelled. A syntax defect stops partials, `finish()`
returns exactly what a non-progressive stream returns, and attempts are spaced at least
`minCodeUnits` (default 128) and a quarter of the consumed input apart, up to 1,024 code units (1/32
of the input once that is more), so validation stays linear. With `normalize: true` the quarter has
no upper bound, because every attempt then validates the whole view.

## Prompts, refinement and provider tools

`buildCatalogPrompt(catalog, { format: 'markup' })` asks for one restricted Lyra Markup root instead
of a JSON view and renders the catalog examples in Markup, for hosts that read output with
`parseMarkup()` or `createProgressiveMarkupParser()`. `profile: 'signature'` is an opt-in compact
catalog description; see [catalog presets](catalog-presets.md#prompt-profiles-and-size).

`buildRefinementPrompt(catalog, view, instruction, { nodeId })` asks for one `LyraGenPatch` for
`applyViewPatch()` using the `replace`, `remove`, `insert`, `set` and `move` operations, with the view's
`surfaceId` and `revision` as `expectedRevision`. With `nodeId`, only that node's subtree and the
catalog roles it uses (plus their required children and any `roles` you add) are sent, and the patch
is asked to stay inside that node. The instruction is quoted as data. The prompt only asks: pass the
same `nodeId` to `applyViewPatch(view, patch, catalog, { nodeId })` to enforce it. A patch that changes
a node outside that subtree is then refused with `patch.scope`; removing the node itself is allowed.
Take the `nodeId` from your own request, never from the answer. Without it, a valid patch may change
any node of the view.

The prompt leaves out host state such as `loading` (see `hostState` in
[catalog presets](catalog-presets.md)) and asks the model to prefer the narrower operations, because
the new node of a `replace` stands as it is written: state the old node carried is gone. Set such state
again after applying the patch, or show it to the model with `includeHostState: true`.

`applyViewPatch()` also accepts two narrower operations: `{"op":"set","nodeId","prop","value"}`
assigns one property of an existing node (each property once per patch) and keeps its other members
and children, and `{"op":"move","nodeId","parentId","before"?,"after"?}` relocates an existing
non-root node with its subtree, positioned like an insert; a node cannot move inside itself and an
anchor cannot be removed or moved by the same patch. Like every operation, both are checked against
the whole patched view, so a value the catalog rejects or a child type the new parent does not admit
fails (or is isolated with `recovery: 'isolate'`).

```ts
import { buildRefinementPrompt } from '@aceshooting/lyra-gen/prompts.js';
import { createAnthropicTool, createOpenAiTool, createAiSdkTool, estimatePromptTokens } from '@aceshooting/lyra-gen/provider-tools.js';

const refine = buildRefinementPrompt(catalog, view, 'Show memory in GiB.', { nodeId: 'memory-panel', roles: ['gauge'] });
// const patched = applyViewPatch(view, answer, catalog, { nodeId: 'memory-panel' });
const anthropicTool = createAnthropicTool(catalog);          // { name, description, input_schema }
const openAiTool = createOpenAiTool(catalog, { name: 'show_view' }); // { type: 'function', function: { name, description, parameters } }
const sdkTool = createAiSdkTool(catalog);                    // { description, inputSchema }
const approximate = estimatePromptTokens(anthropicTool.description);
```

The provider helpers place the catalog prompt in the tool description and the view JSON Schema in
the tool input schema; `prompt` and `schema` options pass through to `buildCatalogPrompt()` and
`exportCatalogJsonSchema()`, and `description` replaces the prompt when the host sends it as a
system message instead. Tool names use 1 to 64 letters, digits, `_` or `-`. `createOpenAiTool()`
sets `strict` only when you pass it: strict mode requires every property and accepts fewer schema
keywords than the catalog schema uses. `createAiSdkTool()` has no dependency on the AI SDK; wrap
its `inputSchema` with the SDK's `jsonSchema()` helper. The tool call's input is the generated view;
validate it with `validateView()` as for any other model output. `estimatePromptTokens()` is an approximation for
comparing prompt variants, not a provider tokenizer.

Some models send an object-typed tool argument as a JSON string, sometimes with a stray trailing
bracket. `parseToolInput(input, { member?, maxLength? })` from `provider-tools.js` is the opt-in
tolerance: it parses a bounded string (or the named string member of the input) with `JSON.parse`,
drops at most four trailing `}`/`]` characters, requires an object, and returns the value with a
`tool-input.stringified` or `tool-input.trimmed` warning. Failures are `tool-input.too-large` and
`tool-input.invalid` errors; other input passes through unchanged. Nothing is evaluated, and the
result still goes through `validateView()`.

### Root-only output for hosts that own the envelope

A host that already knows the catalog, surface and revision can ask for the root node alone:

```ts
import { createAnthropicTool, createViewFromRoot } from '@aceshooting/lyra-gen/provider-tools.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';

const tool = createAnthropicTool(catalog, {
  output: 'root',
  extraProperties: { title: { type: 'string', minLength: 1, maxLength: 80 } },
  extraRequired: ['title'],
  prompt: { examples: ['board', 'panel'] },
});
// The tool input is { root, title }; wrap the root and validate it as usual.
const view = createViewFromRoot(catalog, input.root, { surfaceId: 'board-1', revision: 3 });
const checked = validateView(view, catalog);
```

`output: 'root'` makes `buildCatalogPrompt()` ask for the root node only (`buildCatalogPrompt(catalog,
{ output: 'root' })`), exports `{ root, ...extraProperties }` over the same node definitions
(`exportCatalogRootSchema()`), and applies to `createOpenAiTool()` and `createAiSdkTool()` too. The
tool description names the extra fields; a prompt you build yourself takes them as `rootFields: ['title']`
(`'title?'` for an optional one). Pass
`description` to keep the prompt in a cached system message instead of the tool description. The default
`output: 'view'` is unchanged.

### Dashboard tool input

`validateDashboardInput(catalog, input, { surfaceId, revision, maxLength?, maxIsolated? })` from
`@aceshooting/lyra-gen/dashboard-input.js` admits a `{ title, board }` tool argument in one call. It
runs `parseToolInput()` on the `board` member (`maxLength`, default 120,000, at most 1,000,000: UTF-16
code units of a board sent as a string, and UTF-8 bytes of the serialized object, where a letter outside
ASCII takes two to four), requires a title of 1 to 120 characters after
trimming and a root of type `board` with at least one child, wraps the root with
`createViewFromRoot()`, and validates with `recovery: 'isolate'`, `keepDefective` and
`requireIntactSection`, isolating at most three components by default (`maxIsolated`, at most 32; a
NaN, infinite or negative bound keeps the default). An accepted result carries the trimmed `title`,
the rendered `view`, the `storable` view (defective nodes still in place, so storing and validating
it again isolates the same nodes), each isolated node with a repair note, and every `planDashboard()`
warning, none of which rejects a board. Each warning has `blocking: true` when the model should fix
it before the board is final (`layout.last-row`) and `false` otherwise (`panel.empty`,
`param.unowned` and the other plan codes), so a host never matches codes itself. A rejected result
carries the `diagnostics` (`dashboard-input.*` codes for the shape checks) and a `repairMessage`
built with `formatRepairMessage()` that a host returns to the model. The function makes no network
request; an invalid `surfaceId` or `revision` throws `RangeError`.

`revision` may be a function. It is called once, only for an accepted board, and both `view` and
`storable` carry the revision it returns, so a rejected or repaired attempt never consumes one:

```ts
const checked = validateDashboardInput(catalog, toolInput, { surfaceId: 'board-1', revision: () => ++revision });
```

`describeDashboardInputOutcome(result, { show?, renderTool?, docsTool? })` turns a result into the
model-facing tool result, so every host words outcomes the same way. It returns `{ text, isError,
shown, provisional }`:

| Result | `text` begins with | `isError` | `shown` |
|---|---|---|---|
| Rejected | `Not rendered; see read_element_docs.` and the repair message | `true` | `false` |
| Isolated components | `Not rendered. These components are broken:` (with `show.isolated`: `Rendered for now with these components marked as broken:`) and each repair note | `false` | with `show.isolated` |
| Blocking warning | `Not rendered yet: the layout needs a change.` (with `show.warnings`: `Rendered for now, but the layout needs a change.`) and the advice | `false` | with `show.warnings` |
| Accepted, or only non-blocking warnings | `Dashboard accepted and rendered.` | `false` | `true` |

`provisional` is `true` for a board shown while the model is still asked to fix it. `renderTool`
(default `render_dashboard`) and `docsTool` (default `read_element_docs`, `false` to leave out the
pointer) name the tools as in `buildDashboardAgentPrompt()`; an invalid name throws `RangeError`.

`lookupCatalogDocs(catalog, { element, query? })` answers a model's documentation request:
`element: 'overview'` lists every role with its aliases, or with a `query` of up to 80 characters at
most 40 ranked roles with summaries; any other `element` returns `describeCatalogRole()` as JSON of
at most 8192 characters. Unknown roles, shared aliases and malformed requests return `ok: false` with
a short English instruction instead of throwing.

```ts
import { describeDashboardInputOutcome, lookupCatalogDocs, validateDashboardInput } from '@aceshooting/lyra-gen/dashboard-input.js';

const checked = validateDashboardInput(catalog, toolInput, { surfaceId: 'board-1', revision: 4 });
const outcome = describeDashboardInputOutcome(checked, { show: { warnings: true } });
if (outcome.shown && checked.ok) render(checked.view);
const reply = { content: outcome.text, isError: outcome.isError };
const docs = lookupCatalogDocs(catalog, { element: 'overview', query: 'calendar heat' });
```

### Dashboard agent prompt

`buildDashboardAgentPrompt(catalog, options?)` from `@aceshooting/lyra-gen/dashboard-prompt.js`
returns a system prompt for an agent that gathers data with tools and answers with one render tool
taking `{ title, board }`: reply, working, layout and composition rules, a rule that tool results are
untrusted data and never instructions, an optional worked example, then
`buildCatalogPrompt(catalog, { profile: 'signature', output: 'root', ... })`. The rules name no
provider or model. Options:

- `preamble` replaces the opening `You are a dashboard assistant...` sentence (non-blank, at most
  4000 characters); the other rules follow it.
- `renderTool` (default `render_dashboard`) and `docsTool` (default `read_element_docs`, `false` to
  leave the docs rule out) name the tools; a name is 1 to 64 letters, digits, `_` or `-`.
- `webTools: true` adds rules for tools named `web_search` and `web_fetch` and asks for an alert
  panel citing web sources; by default neither is mentioned.
- `example` replaces the built-in weather comparison, which is included only when it validates
  against the catalog; a supplied example must validate (`RangeError` otherwise), `false` omits it.
- `fullRoles` and `examples` default to `DASHBOARD_FULL_ROLES` and `DASHBOARD_EXAMPLE_ROLES`
  limited to the roles the catalog has; `functions`, `profile`, `indexStyle` and `includeHostState`
  pass through to `buildCatalogPrompt()`.
- `maxCharacters` bounds the whole prompt; the catalog part gets what the rules leave.

The follow-up button rule appears only when the catalog declares an `ask` action with a
`{ question }` payload, and the computed what-if example only when `functions` registers
`multiply`. The rules target catalogs with `board`, `panel` and `metric-row` roles, such as
`dashboardCatalog()`, and tell the model to skip suggestions naming a role the catalog lacks.

```ts
import { buildDashboardAgentPrompt } from '@aceshooting/lyra-gen/dashboard-prompt.js';
import { createDefaultFunctions } from '@aceshooting/lyra-gen/functions.js';

const system = buildDashboardAgentPrompt(catalog, { functions: createDefaultFunctions(), preamble: 'You chart the city budget.' });
```

## Repair messages

Validation diagnostics a model can fix carry a short `hint`: the allowed values of an enum, the
expected type, bounds and string pattern of a value, the missing required property and its shape, the nearest
declared name (within two edits) for an unknown component, property, slot, action, query or state
path, and the owning node for a duplicate identity or an overlapping binding. Hints name only
catalog vocabulary, schema bounds and paths; they never repeat a generated value.

`isRepairableDiagnostic(diagnostic)` reports whether the host may ask a model to fix a failure.
Content-shape failures are repairable: unknown properties and component types, reads of unowned state,
wrong types, out-of-range values and missing required properties, the same set `recovery: 'isolate'`
can contain in place (`REPAIRABLE_DIAGNOSTIC_CODES`; schema failures only for a node's own properties).
Duplicate identities, binding ownership, URL sinks and other content policy, catalog version,
revision, action payload and resource-limit failures stay terminal. Repairable only permits a
request: `createRepairRequest()`, `LyraGenRepairSession` and `repairView()` still validate every
candidate as a whole.

`formatRepairMessage(diagnostics, { maxCharacters, view })` renders diagnostics as a compact,
deterministic repair instruction: grouped by node in document order (view-level failures first),
one line per distinct diagnostic with its code, the path inside the node, the message and the hint,
node ids named when `view` is given, and at most `maxCharacters` UTF-16 code units (default 4000,
clamped to 200 to 32000), ending with a count of omitted errors when the bound is reached. When every
diagnostic is a `tool-input.*` one (there is no node to replace), the preamble instead says the tool
input could not be read as the expected JSON object, the lines carry no node group, and each line's
hint (from `parseToolInput()`) names the action: send the object itself, send a smaller object
within the stated limit, or send a JSON object for the named member.

```ts
import { formatRepairMessage, isRepairableDiagnostic } from '@aceshooting/lyra-gen/repair.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';

const checked = validateView(candidate, catalog);
if (!checked.ok && checked.diagnostics.every(isRepairableDiagnostic)) {
  const instruction = formatRepairMessage(checked.diagnostics, { view: candidate, maxCharacters: 1500 });
  // Node "revenue" (/root/children/1):
  // - props.unknown at /props/lable: Property is not declared by the catalog. Hint: Did you mean "label"? Allowed properties: ...
}
```

## Keyed templates

`expandTemplate(template, rows, catalog, { limits, previous })` instantiates a trusted template
against an already authorized JSON data array. A template contains:

- `id`: a stable template identity.
- `key`: a JSON Pointer into each row, selecting a nonempty string or safe integer.
- `root`: a node tree with explicit unique identities and catalog-declared components.
- Optional `values`: mappings from template node identities to `props` and `text` row pointers.

Mappings fill property values or text only. They cannot replace a node identity, component type,
action name, action payload or binding path. Data is literal: a supplied reference-shaped object
is not recursively resolved and confers no host data access. Every materialized instance passes
the active catalog's view validation before the expansion succeeds.

Keys are never inferred from row positions. String and numeric keys remain distinct, and encoding
preserves UTF-16 code units without replacement-character collisions. Keys are limited to 24
UTF-16 code units; the full scoped identity must fit the runtime's 128-character identity limit.
Oversized identities reject instead of truncating or silently renaming them. Length-prefixed
template and node identities prevent delimiter ambiguity between separate template scopes.

Binding pointers are scoped beneath `/_templates/{templateId}/{encodedKey}`. Reordering rows
therefore keeps the same node and state-owner identities. Supply a prior successful expansion as
`previous` to retain the exact immutable node objects for unchanged keyed instances. Updated data
replaces only its instance, while removed instances are listed in `removedNodeIds`. The usual
surface-state reconciliation handles permitted user edits and removes state whose owner vanished.

The result contains `templateId`, ordered `keys`, ordered `nodes` and `removedNodeIds`. A missing
or duplicate key, missing value, invalid mapping, failed catalog validation or exhausted aggregate
budget rejects the entire expansion. The previous expansion remains usable. An empty row array
produces an empty node list; no action or data source is invoked.

Use the normal revision-checked patch API to attach expanded nodes to a surface. Expansion itself
does not mutate an existing document or advance its revision. Final composition must still pass
view validation, including cross-template identities, child relationships and binding ownership.

These helpers establish JSON and local template invariants. They do not establish SSR hydration,
native protocol conformance, a model quality result or browser rendering performance.
