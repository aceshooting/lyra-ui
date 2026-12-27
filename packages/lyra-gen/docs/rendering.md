# Rendering and cooperative scheduling

`lr-gen-view` admits a complete view and its bound state before preparing its DOM. Invalid
content cannot become a partially rendered form. Admission uses the configured runtime limits;
it is synchronous and is not a streaming validation boundary.

Property bursts share an animation frame. Large admitted trees then prepare across animation
frames, yielding after at most 4,096 preparation/assembly steps or after a 4 ms elapsed-time check,
whichever comes first. These are cooperative scheduling budgets, not a guaranteed frame duration:
a single trusted constructor, property adapter, property setter or browser DOM operation cannot
be preempted. Keep host adapters bounded and use runtime limits appropriate to the application.

New elements and wholly new subtrees are prepared while disconnected. Existing elements retain
their old properties and children until preparation finishes. The renderer commits retained
properties and keyed child ordering synchronously, then attaches the prepared tree. This final
commit preserves control identity and makes the revision visible together; its work grows with
the retained or moved nodes. It is not split across frames, so this mechanism does not establish
a universal input-latency or paint-time guarantee.

While a replacement is preparing, the previous rendered tree remains visible. Compatible bound
input edits invalidate pending preparation and retain their dirty values in the replacement.
Focus and native selection remain on retained controls; necessary reorders restore focus without
scrolling. A child that stays in its parent's order is never taken out of the document when a
sibling is added, removed or replaced, so a frame does not reload and an open list stays open.
Actions, form submission and reset are ignored until the current revision commits, so an old
visible button cannot request an action using a new revision. They keep working while a live value
or a state change of the displayed revision is being prepared. Nodes removed or replaced by the
committed revision no longer publish renderer events.

Replacing the document, catalog, binding state, limits or locale invalidates stale preparation.
Disconnection cancels pending animation-frame work and settles its update promise; reconnecting
prepares the latest admitted view. Trusted module promises themselves are not canceled, but
obsolete completions cannot publish readiness. Host property adapters receive the effective
locale as their optional second argument, and locale changes invalidate cached prepared values.
The returned property record is shallow-copied and frozen before its content-policy checks; later
host mutations cannot replace the admitted top-level values while preparation is pending.

`updateComplete` includes the current DOM preparation and commit, and follows Lit's superseded
update behavior. It does not wait for arbitrary child asynchronous work. Use `status`, `busy` or
`lr-gen-ready` for readiness: ready requires encountered component loaders and generated child
updates to settle after commit. Child-owned remote data and media loading are outside this
boundary. When only `liveData` changes, a ready view stays ready while it shows the new values: it
reports `loading` only for a component that still loads, and `error` if the update fails.
A failed loader or child update produces error state, never a ready event. A render
whose child property write or adapter throws ends in error state and is not retried until one of
its inputs (document, catalog, state, live data, query results, limits, functions or locale)
changes. Previous query runs are aborted as soon as the view becomes empty or is rejected.
To await or time a revision whatever its outcome, listen for `lr-gen-settled` or call
`whenSettled(revision?)`; they report `ready`, `error`, `interrupted` or `superseded`. A revision that
another document replaces before it rendered is `superseded` at once, also when it was never admitted.
An equal document that replaces a ready one answers `whenSettled()` with `ready` and fires nothing;
other content under a revision that was ready is an `error`, with its event.
A `partial` that covers a document which has not rendered replaces it in the same way, and removing the
element before an equal copy of a ready document rendered keeps `ready`.
`whenSettled()` without a document waits for the next revision that is not itself replaced.

The view creates the elements of a catalog with `document.createElement()`, so their tags, and those
a role's `load()` defines, belong to the page's global custom element registry. That also holds for a
view that itself lives in a scoped registry: a tag that only the scope defines stays an element
without behavior. Define such components globally, or give them another tag there.

An accepted view starts loading the component modules of all its roles at once, including those of
nested nodes and `repeat` templates, and shows each component as its module arrives.
`preloadCatalog(catalog, roles?)` from `catalog.js` warms the trusted component modules a catalog
declares through each role's `load()`, for every role or only the named ones, before any view
connects (for example while the model request is in flight). A loader that succeeded is not
called again by a later preload or by `lr-gen-view`, and a view that needs a module still
preloading shares that load, so nothing loads twice. The promise never rejects; it resolves to
`{ loaded, failed, unknown }` with role names, each failure's `error`, and requested names the
catalog does not define. A failed load is not remembered: the next preload or render retries it,
so a failed preload never blocks rendering.

```ts
import { preloadCatalog } from '@aceshooting/lyra-gen/catalog.js';

const warming = preloadCatalog(catalog, ['table', 'chart']);
const reply = await requestView();
const { failed } = await warming;
// Report failed roles to diagnostics; lr-gen-view still retries them when it renders.
```

The browser regressions exercise real animation frames, detached construction, atomic visible
replacement, input edits during preparation, focus and form identity, supersession, disconnect,
invalid trailing nodes and child-update readiness. They establish those scheduling and behavior
contracts; workload latency and long-task results require separate measurements.
