# Explicit completion and local failure categories

Strict JSON and Lyra Markup parsing reject incomplete input by default. Neither the renderer nor
the streaming parsers silently complete source or coerce data. The host can separately opt into
the narrow JSON policy below after its transport has reached EOF.

## JSON envelope completion

`completeJsonView(source, catalog, options?)` first calls the bounded `parseJson()` parser and
validates any complete view against the active catalog. Complete valid input returns
`{ view, source, completion: 'none' }`; complete invalid input remains a failure.

The default `policy: 'reject'` leaves incomplete input rejected. An explicit
`policy: 'close-envelope-eof'` can append exactly one final top-level object brace, `}`. The
existing source must begin with an object and end, apart from whitespace, in an already closed
object or array. The appended candidate must pass the same bounded parser and full catalog view
validation. Both the original source and the appended candidate use the supplied `limits`.

For example, a complete root node inside a view whose final envelope brace is missing can be
completed. A missing root-node brace, unfinished string or number, incomplete member, trailing
comma, missing array delimiter, or incomplete markup tag is rejected. The policy adds no content,
changes no existing token and does not infer what additional content a model might have intended.
It is an explicit host decision to accept that already complete content as the final view.

```ts
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { completeJsonView } from '@aceshooting/lyra-gen/recovery.js';

const result = completeJsonView(receivedSource, initialCatalog, {
  policy: 'close-envelope-eof',
  limits: { maxBytes: 262144 },
});
if (result.ok) {
  generatedView.document = result.value.view;
  // Retain result.value.source and completion when recording an explicitly completed input.
}
```

Successful completion returns `completion: 'closed-envelope'` and a warning diagnostic
`recovery.envelope-closed` at the original EOF insertion point. It does not change the surface ID,
node IDs, revision, actions, bindings or property values. It does not call a model or advance a
live surface revision. Existing revision and ownership checks still apply when assigning the view.

There is no coercion policy: booleans and numbers remain their supplied types, enum values must
match exactly, and missing members remain missing. Duplicate keys, duplicate or missing IDs,
unknown actions or catalog members, prototype-related keys, and resource-limit failures reject
their boundary. The helper never renames identities, selects a nearby enum, finishes an attribute,
closes markup tags, or broadens repair authority. Content repair remains separately scoped through
`createRepairRequest()` and `LyraGenRepairSession`.

## Resource-limit diagnostics

`validateSchema(input, schema, limits?)` applies JSON admission limits independently to the input
and the schema. A resource-limit failure in either snapshot preserves its `limit.*` code, JSON
Pointer, message and error severity. For example, a schema with more JSON values than `maxNodes`
returns `limit.nodes`; its path identifies the value in the schema that exceeded the limit.
Unsafe or non-JSON schemas and unsupported or malformed schema contracts return `schema.invalid`.

`maxNodes` includes containers and primitive values in JSON snapshots, and separately bounds
schema validation work. It is not the number of rendered components. See the
[limit defaults and counting rules](compatibility.md#defaults-and-ownership) before choosing a
host override. Exhausting validation work reports `limit.validation`. All these budget failures
reject the whole view, including with `recovery: 'isolate'`; they do not authorize repair or
weaken the hard ceilings.

## Local failure categories

Set the renderer's optional `.failureCategories` callback to observe coarse local failure categories:

```ts
import type { LyraGenFailureCallback } from '@aceshooting/lyra-gen/diagnostics.js';

const onFailure: LyraGenFailureCallback = categories => {
  localFailureIndicator.categories = categories;
};
generatedView.failureCategories = onFailure;
```

The callback receives only a frozen, unique array drawn from this fixed ordered vocabulary:
`syntax`, `identity`, `security`, `budget`, `catalog`, `accessibility`, `validation`, `lifecycle`,
`internal`. It receives no source, messages, diagnostic codes, paths, identifiers, values, timings
or per-category counts. Unknown codes map to `internal`. Classification inspects data properties
without invoking diagnostic getters and processes at most 100 diagnostics per call.

`notifyFailureCategories(diagnostics, callback?)` exposes the same policy for host-owned error
boundaries. `summarizeFailureCategories(diagnostics)` returns just the frozen category array.
The library makes no network request, stores no reports and installs no telemetry. Any further
handling is application-owned. Omitting the callback changes no rendering, status, validation,
action or `lr-gen-error` behavior. Throwing callbacks and rejected callback promises are isolated;
the library does not await them or use their return values to decide how to render.

## Error isolation

Strict rejection is the default. Pass `recovery: 'isolate'` to contain a defect that is local to one
component instead of rejecting the whole view. The option is accepted by `validateView`,
`applyViewPatch`, `completeJsonView`, `parseJsonView`/`createJsonViewStream`, the AI SDK bridge, the
chat controller (`LyraGenChatOptions.recovery`) and the `recovery` property or attribute of
`<lr-gen-view>`. Any value other than `'isolate'` behaves as strict.

In isolate mode the outermost failing node and its subtree are replaced in place by
`{ id, type: LYRA_GEN_ISOLATED_TYPE }` (`'lyra-gen:isolated'`, reserved: generated input can never
use it). The result is `ok: true`, carries `isolated` (`nodeId`, `path`, `diagnostics`) and repeats
the diagnostics as warnings, so failure-category callbacks still fire; check `isolated`, not the
diagnostic count. Only component-local codes (unknown role, property and schema value errors under
`/props`, text, slot, member, child type, accessible name) are contained. Identity, binding,
action, URL and sink policy, nesting and resource-limit failures, and any failure at the root
reject the whole document exactly as strict mode does.

`<lr-gen-view>` renders each marker as a non-interactive element with part `isolated`,
`role="group"` and the localized `genViewInvalid` text, which also names the group (`aria-label`)
and follows later revisions and locale changes; unaffected nodes keep their state, focus and
actions, and no action is emitted for a marker. A chat island whose defects were contained stays
`ready` and lists them in `LyraGenChatIsland.isolated`.

An accepted view with contained components still emits `lr-gen-error` with the warnings, so
failure-category callbacks keep firing. Its detail tells it apart from a failure: `rejected` is
`false` and `isolated` lists the replaced node ids, while a rejected view or state, a failed load or a
refused action carries `rejected: true` and an empty `isolated`. A live or query value that a
property cannot take is not a failure either: the node shows its own `props` value, and a
`live.refused` warning (`rejected: false`, empty `isolated`) names the `liveReads` entry and the
reason, once until that property shows a live value again or a new document arrives. A `repeat` shows
no items when its live data, query result or state value is not a list, or when its live data is above
the hard limits or cannot be read. The warning then names that `repeat`, once until its list shows
again or a new document arrives. A value that is missing, `undefined` or `null` gets no warning, and
neither does one that only a streaming `partial` preview reads. A query result or state that is above
its limits or cannot be read is a failure with `rejected: true` instead; after a failed query
(`query.failed`) the `repeat` keeps its last items. Check `detail.rejected` (or `status`) before
treating `lr-gen-error` as a failure:

```ts
view.addEventListener('lr-gen-error', event => {
  if (!event.detail.rejected) reportContained(event.detail.isolated);
  else showFailure(event.detail.diagnostics);
});
```

A node whose values pass validation but still cannot be prepared at render time, such as a value
read from state or live data that a role's `validateProperties` refuses or a trusted adapter that
throws, fails alone: only that node renders a fallback, and the `lr-gen-error` diagnostic carries
its path in the accepted view (for example `/root/children/1/props`). In strict mode the fallback
has part `error` and readiness becomes `error`; under `recovery="isolate"` it renders like an
isolation marker, the diagnostics are warnings, and the view still becomes `ready`. The failure
clears when the document, catalog, limits or recovery change.

Isolation budgets keep a mostly defective view from passing as a page of empty markers:
`maxIsolated: n` rejects once more than `n` components are isolated (`isolation.limit`; `NaN` or a
non-number allows none, `Infinity` is unlimited), and
`requireIntactSection: true` rejects when every top-level section of the root holds an isolated
component (`isolation.no-intact-section`). Both rejections are `ok: false` with the underlying
repairable diagnostics plus one error at path `''`, so a repair round runs. Unset, isolation is
unbounded as before.

An isolated view is accepted again only as the very object that was returned; a JSON copy carries the
reserved type and is rejected. Persist the original input and isolate again when loading.
`validateView(input, catalog, { recovery: 'isolate', keepDefective: true })` (with or without
`normalize: true`) returns that persistable form as `storable`: the admitted, normalized input
before block expansion, with every defective subtree still in place, as frozen plain JSON. Store or
send `storable` together with `isolated`; validating it again with the same catalog, limits and
`recovery: 'isolate'`, or rendering it in `<lr-gen-view recovery="isolate">`, yields the same
accepted view and the same `isolated` list, whose paths address the defective subtrees in it. A
strict validation of `storable` still rejects it.

## Host-owned asynchronous repair

The granular `repair-workflow.js` module exports `repairView()`. It validates the current view,
rejects identity, binding ownership, content policy, catalog version, revision, action payload and resource failures (see `isRepairableDiagnostic()`); content-shape failures such as unknown properties or component types, unowned reads, wrong types, out-of-range values and missing required properties are repairable, then sends the declared failing nodes
and their content diagnostics to a host transport. Every selected node must contain a failure;
selected regions cannot overlap, and all current failures must fall within those regions. The
request includes no unrelated siblings, complete surface tree or local state. A selected parent
includes its subtree, so choose the smallest failing region that supplies sufficient context.

The host supplies `getCurrent()` returning `{ view, state?, generation }`. Advance `generation`
on every user edit and new model request, including edits that do not advance the view revision.
The workflow also compares the complete admitted view and state before and after each transport
call. A changed generation, revision, value, dirty marker or node rejects the stale result. A
successful result contains a fully validated candidate view, reconciled state if supplied,
original generation, attempt count and actual transport token usage. It performs no assignment.
Commit the candidate synchronously only while that generation remains current; an asynchronous
host commit needs its own atomic generation comparison.

The transport signature is `(request, { signal, attempt, maxTokens }) => Promise<{ patch,
tokensUsed }>`. `tokensUsed` must report actual total request and response usage. Missing,
fractional, negative or over-budget usage rejects the result. The library cannot independently
measure provider usage or force a provider to honor a token limit; configure that provider's
request limit using the supplied remaining budget. All requests, retries and credentials remain
host-owned. No provider is imported or contacted by this helper.

```ts
import { repairView } from '@aceshooting/lyra-gen/repair-workflow.js';

const repaired = await repairView({
  getCurrent: () => ({ view: currentView, state: currentState, generation }),
  catalog,
  nodeIds: ['invalid-field'],
  signal: cancellation.signal,
  limits: { maxAttempts: 2, maxElapsedMs: 10_000, maxTokens: 2048 },
  transport: hostRepairTransport,
});
if (repaired.ok && repaired.value.generation === generation) {
  currentView = repaired.value.view;
  currentState = repaired.value.state;
}
```

Defaults are two attempts, 30 seconds and 4096 tokens; hard ceilings are three attempts, 60
seconds and 16384 tokens. The deadline includes validation and reconciliation and is measured on
the monotonic `performance.now()` clock, so a wall-clock adjustment neither extends nor cuts it. Cancellation or
the deadline aborts the transport signal and resolves even when transport ignores cancellation.
Late transport resolution never merges, and late rejection remains handled. Invalid content may
be retried within the remaining budget: the next request carries the nodes as the last answer left
them, with the diagnostics of that answer. Security, identity and scope failures terminate. Dirty
bindings retain their owners and edited values; repair cannot erase them by replacing a node.

The following is a deterministic fake transport for local orchestration tests only. Its zero
usage means that no tokenizer or provider ran; it supplies no evidence of model repair quality.

```ts
import type { LyraGenRepairTransport } from '@aceshooting/lyra-gen/repair-workflow.js';

const fakeTransport: LyraGenRepairTransport = async (request, { signal }) => {
  signal.throwIfAborted();
  const node = request.nodes[0]!;
  return {
    patch: {
      surfaceId: request.surfaceId,
      expectedRevision: request.expectedRevision,
      operations: [{
        op: 'replace', nodeId: node.id,
        node: { ...node, props: { ...node.props, label: 'Example accessible label' } },
      }],
    },
    tokensUsed: 0,
  };
};
```

These local fixtures qualify budget, scope, cancellation and stale-state behavior. Provider-backed
success rates and token efficiency still require an explicit, separately recorded evaluation.
