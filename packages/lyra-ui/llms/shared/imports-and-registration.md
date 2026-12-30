# Imports and registration

## Component status, versioning, and deprecation

Every public `lr-*` component records a status and `since` version in package metadata. `since`
is the earliest published release manifest containing the tag, or the current version for a new tag.

- **Stable** components support production use.
- **Experimental** components remain open to design review.

Once published, both statuses have full-semver protection until formal deprecation and removal; an incompatible
public API or behavior change requires a semver-major release.

Deprecation is explicit metadata, independent of status: it records a replacement, deprecation version,
rationale and earliest removal version. An API deprecated in major M remains available throughout
M+1 and cannot be removed before M+2, for stable and experimental APIs alike.

**9.0.0 took a one-time exception to that policy, and says so rather than quietly breaking it.**
Three members whose recorded removal window had genuinely opened were removed normally
(`lr-tool-call-chip`/`lr-message-parts`' `lr-tool-chip-select`, and `lr-flow-canvas`'
`--lr-flow-canvas-node-current-outline-color`). Alongside them, a small set of members that had
_never_ been deprecated were renamed and their old spellings removed in the same release, without the
customary M+1 warning period — `lr-usage-badge`'s `compact`, `lr-chart`'s `horizontal`,
`lr-rag-answer`/`lr-retrieval-results`' `error`, `lr-ingestion-queue`'s
`virtualizeThreshold` → `virtualizeAt`,
`lr-knowledge-base`'s `lr-kb-*` events, `lr-data-grid`'s `columns`/`filename` option fields, and
`lr-test-results`' two legacy detail-slot spellings, plus the component-specific
`LyraModelCatalog`/`LyraVoiceCatalog` aliases in favor of the shared `LyraCatalog<T>`. Every one has
a mechanical migration listed in the 9.0.0 changelog entry and in `migration.md`. From 9.0.0 onward
the M+2 rule applies as written; treat the above as a documented exception, not a precedent.

Deprecation also covers **slot content** inside a supported slot, such as non-item menu content;
the slot description identifies it. Deprecated **package entry points**, **stylesheets**,
**exported types/functions/constants**, and **global events/root attributes** appear under
"Deprecated package exports" in `llms/index.md`. Named exports also carry `@deprecated` for editors.
Component records appear in the `llms/components/<tag>.md` header and `custom-elements.json`
(from `@aceshooting/lyra-ide`): declaration `deprecations` contain records, and a member's
`deprecationRef` identifies one as `kind:name`. Generic CEM readers can use `deprecated`.
These records are exhaustive; audit upgrades against them, not console output.

**Development warnings.** The `development` package condition includes deprecation diagnostics;
the default production condition omits them. With Lit's development build, some deprecated usages
emit `console.warn` naming the element or module, API and replacement, once per page for each
owner/API. Observable usages include setting a deprecated property/attribute, connecting a tag,
vetoing through an alias event or calling a function. Deprecated forms keep working; adopting the
replacement removes the warning. Production never emits these deprecation warnings.

Warnings require cheap, exact observation. Many deprecations never warn, including slot content and unobservable CSS
parts, custom properties and custom states. A silent console does not prove absence of deprecated
usage. Tests deliberately exercising it can pre-seed Lit's development-mode
`globalThis.litIssuedWarnings` set before rendering with
`lyra-deprecated:<owner>:<kind>:<name>`: `<kind>`/`<name>` come from the record; `<owner>` is the
element name or package-relative module specifier. See [styles and tokens](styles-and-tokens.md)
for theme migration.

### Release history and upgrade notes

`since` marks a tag's debut. Before upgrading, read the
package's [CHANGELOG.md](../../CHANGELOG.md) for this major.
Each tag's reference links to its family's breaking changes.
`llms/migration.md` covers `wa-*`/`sl-*` renames and Lyra migration profiles.
See also the [v36-to-v37 guide](./v36-to-v37-migration.md).

In v38, check `lr-pptx-viewer` and `lr-notebook-viewer`. Both now emit
`lr-link-activate` by default without opening external links. Review `event.detail.href`
before opening a destination. Reserve `links="native"` for trusted files.

For v39, run `npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v38 --check <path>`, then follow the
[v38-to-v39 guide](./v38-to-v39-migration.md). It covers what the tool cannot do, above all inner
elements that you must now import yourself.

The [archived v23-to-v24 migration guide](https://github.com/aceshooting/lyra-ui/blob/main/docs/archive/llms/shared/v23-to-v24-migration.md) gives the removed routes, ordered consumer
cleanup and retained-profile instructions. Use stable tag-shaped registration entries, a component's
registration-free `.class.js` subpath, the split SSR/hydration entries, and the current style API.

### The support window

The published support window is Chromium 120+, Gecko 125+, WebKit 17+ and Node 22+ (ESM only,
no CommonJS entry). These floors derive from `:dir()` and the Popover API, not individual version-by-version verification. Lyra ships
untranspiled ES2022 modules without polyfills or build-time downleveling. There is no `browserslist`
field: it would describe a build step Lyra does not have. Raising a floor is semver-major. Full policy, including WebKit's
cross-shadow-selection gap and conditions for dropping a `@supports` fallback:
<https://github.com/aceshooting/lyra-ui/blob/main/docs/support-policy.md>.

## Importing and registering components

Every component has a stable, tag-shaped side-effect entry point that registers its own tag. Use
`components/<tag>.js`; this public boundary stays unchanged if the internal family folders move.
Load the token stylesheet first — `theme.css`, or `tokens-root.css` (the document token layer
alone) when the page does not use `theme.css` — with a `<link>` in `<head>` or a bundler CSS import:

```js
import "@aceshooting/lyra-ui/theme.css"; // or tokens-root.css; once per page, before any component
import "@aceshooting/lyra-ui/components/lr-combobox.js"; // registers <lr-combobox>
import "@aceshooting/lyra-ui/components/lr-table.js"; // registers <lr-table>
```

Without either stylesheet, the first registration loads the layer as a separate script on demand
and components hold their first render until it arrives, so a missed import still renders
correctly, one request later.

Family barrels register their family. Registration-free `.class.js` entries retain the owning
family/component path, exposing source organization.

`llms/index.md` lists tags and implementation modules; stable aliases and family barrels resolve
through component exports.

The package root is a pure, side-effect-free export surface. Import a component entry to register
only that tag, or use the explicit `all.js` entry when whole-library registration is needed:

```js
import "@aceshooting/lyra-ui/all.js"; // explicitly registers every tag
```

The root exports shared utilities/types, not component constructors. Use a component's owning
`.class.js` for its class and tag-shaped entry to register it. Family barrels and `all.js` remain
side-effectful conveniences; prefer tag imports for smaller bundles.

The entry points, then:

- **Class without registration.** Each entry has a `.class.js` sibling exporting the class (and the
  `HTMLElementTagNameMap` augmentation) without touching `customElements`:
  `import { LyraTable } from '@aceshooting/lyra-ui/components/data/table/table.class.js';`. Use it
  for subclassing, `instanceof` checks, or type-only imports.
- **Duplicate package copies.** Re-registering the same constructor is silent and idempotent. If a
  different Lyra constructor already owns a tag, the first definition remains active and Lyra emits
  one warning for that exact conflict with the existing/incoming package versions, constructor
  names, and both constructor references. An existing non-Lyra definition is reported with an
  `unknown` existing version rather than guessed provenance.
- **Root barrel.** `import '@aceshooting/lyra-ui';` registers **nothing**. Its broad compatibility
  surface of helpers, base classes and types is not exhaustive for component-owned types
  or future exports. Prefer the owning entry for that component's complete contract and smaller
  bundles.

- **`all.js` registers everything.** `import '@aceshooting/lyra-ui/all.js';` registers all
  367 tags, the same set as the server entry `@aceshooting/lyra-ui/ssr/all.js`. No optional peer has to
  be installed: a chart, map, graph or viewer loads its peers with a dynamic import when one is on the
  page, and shows its localized fallback when they are missing. Vite, esbuild and
  webpack build it without the peers, webpack with a warning for each; a bundler that stops at a missing
  package needs the peers installed or marked as external. It is the one import that defeats
  tree-shaking and registers all component tags up front, so prefer tag imports.
- **Document anchor/highlight types.** The granular document-viewer entry owns and exports
  `LyraAnchor`, `LyraAnchorKind`, `LyraHighlight`, `LyraHighlightTone`,
  `AnchorTargetCapabilities`, `HighlightActivateDetail`, `TextSelectDetail`, and
  `AnchorResultDetail`. The registration-free root now intentionally re-exports these contracts,
  together with `LyraAnchorTarget` and `LyraAnchorTargetEventMap`, and all are semver-covered:
  ```ts
  import type {
    LyraAnchor,
    LyraHighlight,
    AnchorTargetCapabilities,
  } from "@aceshooting/lyra-ui/components/lr-document-viewer.js";
  ```
  Prefer the granular entry for component-local imports; use the root export when an application
  deliberately shares the contracts across several viewer integrations.
- **`lr-flag`** registers from the barrel, but resolving a flag by `country`/`language` (rather than
  a pre-resolved `src`) additionally needs
  `import '@aceshooting/lyra-ui/components/media/flag/flag-peer.js';` once.
- **Other subpaths.** `@aceshooting/lyra-ui/theme.css` (ready-made light/dark theme, including the
  document token layer),
  `@aceshooting/lyra-ui/theme-core.css` (the same without the built-in Shadcn, Glass and Emerald
  profile, for a single-look application),
  `@aceshooting/lyra-ui/looks/shadcn.css` (opt-in shadcn/ui look, imported after `theme.css` — see
  [The shadcn look](./token-contracts.md#the-shadcn-look--looksshadcncss)),
  `@aceshooting/lyra-ui/tokens-root.css` (the document token layer alone, for pages that do not
  use `theme.css`; link one of the two, not both),
  `@aceshooting/lyra-ui/native.css` (opt-in native-element styles inside `.lr-native`),
  `@aceshooting/lyra-ui/utilities.css` (opt-in light-DOM layout/text/typography utilities),
  `@aceshooting/lyra-ui/theme.js` (the zero-dependency style runtime),
  `@aceshooting/lyra-ui/localization.js` (side-effect-free locale runtime),
  `@aceshooting/lyra-ui/autoloader.js` (side-effect-free on-demand tag loading),
  `@aceshooting/lyra-ui/autoloader-cdn.js` (browser-guarded auto-start side effect),
  `@aceshooting/lyra-translations/<locale>.js` (the eighty-one message catalogs, in the companion package),
  `@aceshooting/lyra-ui/events` (the global typed-event map — types only, no runtime),
  `@aceshooting/lyra-ui/ai` (provider-neutral data types), `@aceshooting/lyra-ui/testing`
  (happy-dom shims, `createLyraEvent()` for building a validated test event, a small set of
  interaction drivers that go through a component's own real activation path, and
  `waitForLyraElement()`/`waitForToast()` for awaiting a lazily registered mount),
  `@aceshooting/lyra-ui/utilities/*` (the curated shared helpers, all documented below).

### Properties set before an element is defined

You can set properties on an element before its code has loaded. They apply when the element is
defined, and a later write or form reset replaces them as usual, provided the element is in the
document by then.

This does not hold for an element that is still outside the document and that you upgrade there with
`customElements.upgrade()`. If you write a property again, call a method such as `click()` or
`stepUp()`, or reset the form before you insert the element, the value from before the definition
can come back when you insert it. This applies to every component. To avoid it, do one of these:

- insert the element into the document before you write to it again;
- load the component's code before you set any property on the element.

### One runtime per document

Active Lyra components and overlay utilities in a `Document`, including lazy chunks, must share
one evaluated `@aceshooting/lyra-ui` graph. Identical versions/archive bytes can still produce
separate runtimes through different optional-peer contexts. Matching versions or avoiding tag
conflicts does not share Escape, focus, modal inertness, scroll-lock or native-modal coordination.
Shadow roots/scoped registries do not isolate these resources; separate documents are independent.

Choose the application that owns UI and its required optional peers. For a Vite application whose
project root directly depends on UI, configure
[`resolve.dedupe`](https://vite.dev/config/shared-options#resolve-dedupe):

```js
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { dedupe: ['@aceshooting/lyra-ui'] },
});
```

A shared build root without that dependency must explicitly select the owning application's
public UI exports. For Vite 8, this example uses a
[pre-enforced resolver](https://vite.dev/guide/api-plugin#plugin-ordering) and the same resolver
in [dependency optimization](https://vite.dev/config/dep-optimization-options#optimizedeps-rolldownoptions):

```js
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const application = fileURLToPath(new URL('./app/package.json', import.meta.url));
const resolveUi = () => ({
  name: 'application-ui-runtime',
  resolveId(source, _importer, options) {
    if (!/^@aceshooting\/lyra-ui(?:\/.*)?$/u.test(source)) return null;
    return this.resolve(source, application, { ...options, skipSelf: true });
  },
});

export default defineConfig({
  resolve: { dedupe: ['@aceshooting/lyra-ui'] },
  plugins: [{ ...resolveUi(), enforce: 'pre' }],
  optimizeDeps: { rolldownOptions: { plugins: [resolveUi()] } },
});
```

Replace `./app/package.json` with the owning application's manifest. Do not resolve with Node's
`createRequire().resolve()`: it picks the server entries, which register every child element at once.
Retain that UI context's required optional peers and companion worker/renderer identity checks;
deduplicating incompatible peers does not repair them.

Reusable libraries should peer-depend on UI and externalize its root and every public subpath,
without bundling a separate copy. Verify actually served development dependencies and production
module graphs, including lazy imports: development optimization can collapse copies that remain
split in production. Alias the whole package, never an internal owner or diagnostic module.

Development builds only: active use of a second instrumented runtime emits one
`[lr-runtime-duplicate]` warning per document, including when versions match. It detects an unsupported split runtime; it does not
merge or repair overlay state. Passive imports and SSR do not claim a document. If the document's
diagnostic marker cannot be used, `[lr-runtime-diagnostic-unavailable]` is bounded to once per
runtime per document; components continue to operate. A throwing console logger does not abort
connection or overlay acquisition. Silence is not proof of correct bundling: older uninstrumented
copies and partial internal deduplication can escape detection. Keep the whole-package singleton
configuration even when no warning appears.

### Registration-free component helpers

These public, side-effect-free helpers share component data normalization without defining custom
elements, for server, worker or application code:

```ts
import {
  DEFAULT_INTERNAL_PATTERNS,
  parseStackTrace,
  STACK_TRACE_LIMITS,
} from '@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js';
import {
  MAX_RENDERED_LYRA_SPANS,
  normalizeLyraSpans,
} from '@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js';
import {
  agentStatusMessage,
  agentStatusVariant,
} from '@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js';
import {
  approvalAction,
  approvalDecision,
} from '@aceshooting/lyra-ui/components/agent-tools/approval-state.js';
import { DEFAULT_WIDGET_TYPE_REGISTRY } from '@aceshooting/lyra-ui/components/conversation/widget-renderer/default-registry.js';
```

Their companion type exports remain on those same paths: stack parsing exposes `StackFrame`,
`StackGroup`, `StackTraceParseOptions`, and `StackTraceParseResult`; span projection exposes
`LyraSpan`, `LyraSpanKind`, `LyraSpanStatus`, and `LyraSpanProjection`; status and approval helpers
expose their respective presentation and decision types. The status helpers are `agentStatusKind`,
`agentStatusLabel`, `agentStatusMessage`, `agentStatusVariant`, `isAgentStatusTerminal`, and
`isAgentStatusActive`; approval also exports `ApprovalAction` and `ApprovalDecision`; span also
exports `normalizeLyraSpanKind` and `normalizeLyraSpanStatus`; the widget registry module exports
only `DEFAULT_WIDGET_TYPE_REGISTRY`. Import a component registration entry separately when the page
also renders that component.

### Single script tag (no build step, no import map)

`@aceshooting/lyra-cdn` is a companion package with a pre-bundled build of every component: lit,
tslib, Floating UI, every optional peer, the locale catalogs and the `@aceshooting/lyra-gen`,
`@aceshooting/lyra-docs`, `@aceshooting/lyra-live`, `@aceshooting/lyra-map`, `@aceshooting/lyra-3d`
and `@aceshooting/lyra-flags` companions are inlined into relative, code-split chunks, so one tag is
the whole install. Only the chunks of the components the page renders are fetched.

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/theme.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/lyra-ui.loader.js"></script>

<lr-button variant="brand">Save</lr-button>
<lr-markdown math content="**Total:** $x^2$"></lr-markdown>
```

It versions together with `@aceshooting/lyra-ui`; pin an exact version in production. Also published
beside the loader: every public `@aceshooting/lyra-ui` stylesheet (`theme.css`, `theme-core.css`,
`density.css`, `accents.css`, `accent-roles.css`, `preferences.css`, `design-tokens.css`,
`tokens-root.css`, `native.css`, `reservations.css`, `utilities.css`, `palette.css`,
`looks/{shadcn,material,data,terminal,high-contrast}.css`, `surfaces/glass.css`) plus
`docx-editor.css`.

- The loader starts the autoloader on `DOMContentLoaded` (immediately when the document is already
  parsed) and keeps watching insertions. It injects no styles or inline script (pages with a strict
  CSP need no `'unsafe-inline'`; cross-origin PDF/MapLibre workers need `worker-src 'self' blob:`).
- Every optional peer is bundled, so every component is enabled: charts, maps, PDF, Office, e-book,
  e-mail and calendar viewers, Markdown with math and syntax highlighting, 3D views and flags. The
  workers PDF.js, lyra-map, MapLibre and lyra-3d need ship beside the chunks and are configured
  automatically, including from a cross-origin CDN; lyra-3d's layout and model workers fall back to
  the main thread there, as they do wherever a module worker cannot start.
- The catalog for the document's `lang` loads automatically, and again when it changes (including
  under manual `start()`): the exact tag when one ships, otherwise the closest shipped tag in the
  same script (`fr-FR` uses `fr`, `no`/`no-NO` uses `nb`). The loader re-exports `loadLyraLocale()`
  for other languages on the page.
- `<lr-gen-view>`, `<lr-gen-devtools>`, `<lr-docx-editor>`, `<lr-xlsx-editor>` and `<lr-live-chat>`
  load when they first appear, and `<lr-flag>` resolves country and language flags without
  registering a flag peer. The APIs are modules beside the loader: `dist/lyra-gen.js` (the lyra-gen
  root plus both elements), `dist/lyra-docs.js` (the DOCX contracts plus `<lr-docx-editor>`),
  `dist/lyra-docs-xlsx.js` (the XLSX contracts plus `<lr-xlsx-editor>`), `dist/lyra-live.js` (the
  lyra-live root plus `<lr-live-chat>`) and `dist/phone-numbers.js`
  (`el.adapter = await loadPhoneNumberAdapter()` gives `<lr-phone-input>` the bundled
  `libphonenumber-js`). Link `docx-editor.css` on pages that render `<lr-docx-editor>`;
  `<lr-xlsx-editor>` needs no separate stylesheet.
- Script attributes: `data-lyra-optional-peers` narrows the enabled peers to a comma-separated list
  (`none` disables them all; the default is every peer), `data-lyra-autoload-events`, the opt-out
  `data-lyra-autoload="false"` (alias `data-lyra-no-autoload`), which loads the module without
  starting it (it re-exports `start`, `stop` and `discover`), and `data-lyra-cloak-timeout`
  (milliseconds, default `2000`).
- `start()` and `discover()` accept the document of a same-origin iframe: the loader runs a copy of
  itself in that frame. They reject when the frame's CSP or `sandbox` refuses scripts.
- Cloaking: link `utilities.css` and add `class="lr-cloak"` to hide a container while any
  descendant is undefined (the sheet fails open after `--lr-cloak-timeout`). The loader removes the
  `lr-cloak` class and attribute when the first scan settles or the cloak timeout elapses,
  whichever comes first. The attribute alone hides nothing without an application selector. Use
  `.lr-fouce-hidden` from `utilities.css` to hide individual not-yet-defined tags.
- Bundler users keep importing `@aceshooting/lyra-ui` itself; the CDN build ships no source maps.
  Bundled licenses are listed in the package's `THIRD_PARTY_NOTICES.md`.

### Optional autoloader

`@aceshooting/lyra-ui/autoloader.js` exports `discover(root?, options?)`, `start(root?, options?)`
and `stop()`. It independently loads known tags for component splitting; granular imports stay
independent. Importing it has no side effects or registrations.

- `discover()` scans once. For a same-origin iframe, call `discover()` in the frame itself: Chromium does not create an element there from a class of the parent window. (`lyra-ui.loader.js` of the CDN build does this for you.) `start()` scans, then watches dynamic/Turbo-style replacement subtrees,
  stopping any previous watcher. Idempotent `stop()` disconnects it, invalidates pending definitions
  and removes loader-owned markers.
- **Frames and other windows:** load Lyra in the frame's own page and create the components there. Do not
  move `lr-tree`, `lr-select`, `lr-combobox`, `lr-dashboard-grid` or another component that creates child
  components into another document: what it creates there does not belong to the copy of Lyra that made it.
  Without Lyra in that document, the development build warns that the "elements are not registered in the
  requested owner document".
  Pass the data to the frame and render a new component instead.
- Root defaults to `document`: accept a `Document`, `DocumentFragment`/open `ShadowRoot` or
  `Element`. Traverse caller-owned open shadows iteratively and use each element's owning/scoped
  custom-element registry, never an unrelated global registry.

- `maxElements` (default `10_000`), `maxRoots` (`2_000`), `maxDepth` (`256`), and `maxWork`
  (`100_000`) bound one complete discovery operation. `maxConcurrency` (`16`) bounds concurrent
  definition and first-update tasks. Invalid limits throw `RangeError`; an initial `discover()` or
  `start()` preflights its currently rendered tree and rejects a traversal-limit failure before
  loading it. Newly rendered shadow content remains under the same cumulative ceilings, but a
  failure found there necessarily follows the parent definition that rendered it.
- Defining a tag first defines the children it composes and that `optionalPeers` allows, the same set its granular `lr-<tag>.js`
  entry registers, so a host can rely on them during its first update. A child whose import fails
  is left to ordinary discovery, which reports and retries it once the host renders it.
- A discovered element carries `data-lr-autoload-pending` until its class is defined and its first
  `updateComplete` settles. The exported `AUTOLOADER_PENDING_ATTRIBUTE` is that exact string. A
  pre-existing consumer-owned marker is never removed by the loader.
- `{ events: true }` emits bubbling/composed `lr-autoload-preload`, `lr-autoload-loaded`,
  `lr-autoload-error`, and `lr-autoload-traversal-error` events on the supplied root. Detail is
  `{ tag, optionalPeers }`, plus the caught `error` for the error event. `loaded` means the registry
  definition exists; the pending marker remains authoritative until first render finishes. A
  watched insertion that exceeds a traversal ceiling emits the traversal event with
  `{ limit, maximum, error }`. A statically over-limit insertion launches no definitions from that
  insertion; a later failure in its first-update shadow content leaves the already loaded parent
  intact. Later work can still retry.
- A tag that cannot work without an optional peer is skipped by default.
  `optionalPeers: ['dompurify', 'postal-mime']` enables a tag only when the allowlist contains
  **all** packages it needs, except that a tag with interchangeable peers needs only one whole
  group: `lr-spreadsheet-viewer` loads with `xlsx`, or with `fflate` and `saxes` together, and
  `lr-map` with `@aceshooting/lyra-map` or `maplibre-gl`. A peer that only adds a feature never
  holds a tag back: `lr-icon`, `lr-combobox` and `lr-code-block` always load, chart tags need only
  `chart.js` (`lr-box-plot` also needs `@sgratzl/chartjs-chart-boxplot`), and Markdown tags need only `marked` and `dompurify`. Each component's page in
  `llms/components/` lists its needed peers first and the extra ones after them. The list selects
  tags, not imports: a loaded component still tries an extra peer when its feature is used, and
  falls back if that peer is missing. `optionalPeers: 'all'` is for an installation that deliberately provides the entire peer set. A failed import clears
  its marker and in-flight cache, so a later scan or insertion can invoke the loader again.
  Browser caching of failed native module fetches can still prevent a new network request;
  clearing the loader cache does not clear the browser's module map.

```ts
import { start, stop } from "@aceshooting/lyra-ui/autoloader.js";

await start(document, {
  optionalPeers: ["dompurify", "postal-mime"],
  events: true,
});
// Later, when this application no longer owns the rendered subtree:
stop();
```

`@aceshooting/lyra-ui/autoloader-cdn.js` is the separate side-effect entry. It auto-starts only
when `document` exists and reads `data-lyra-optional-peers="peer-a,peer-b"` plus the boolean
`data-lyra-autoload-events` from its own `<script>`. Add `data-lyra-autoloader` to that script when
an ESM CDN executes the package entry behind a wrapper URL. Neither entry imports the root barrel,
and both are safe to import in plain Node.

### Loading from a CDN with no build step

An import map lets plain HTML use the same bare specifiers as an application. The ESM CDN rewrites
each package's own dependencies, so map only the entries you import:

```html
<script type="importmap">
  {
    "imports": {
      "@aceshooting/lyra-ui/": "https://esm.sh/@aceshooting/lyra-ui@VERSION/",
      "lit": "https://esm.sh/lit@3",
      "lit/": "https://esm.sh/lit@3/"
    }
  }
</script>
<script type="module">
  import '@aceshooting/lyra-ui/autoloader-cdn.js'; // defines each lr-* tag when it first appears
  import { allDefined } from '@aceshooting/lyra-ui/utilities/defined.js';
  await allDefined({ timeout: 5000 }); // resolves after the page's lr-* tags are defined
</script>
<lr-button>Hello</lr-button>
```

Pin an exact version for production, and import `components/lr-<tag>.js` instead of the autoloader
when the page uses only a few tags. Without an import map, use the full CDN URL in each `import`. `startLoader`/`stopLoader` are accepted aliases of the autoloader's `start`/`stop`.

## Optional native scoped registries

`utilities/scoped-registry.js` exports `supportsScopedRegistries()` and
`createScopedRegistry(definitions, { document? })`. Creation checks optional native support and
rejects unsupported browsers/SSR; no polyfill or global fallback is installed. Ordinary registration
imports retain global behavior.

Use class-only imports and provide full tag names, including composed children:

```js
import { createScopedRegistry, supportsScopedRegistries } from '@aceshooting/lyra-ui/utilities/scoped-registry.js';
import { LyraChangeReview } from '@aceshooting/lyra-ui/components/agent-tools/change-review/change-review.class.js';
import { LyraDiffView } from '@aceshooting/lyra-ui/components/utility/diff-view/diff-view.class.js';

if (!supportsScopedRegistries()) throw new Error('This view needs native scoped registries.');
const scope = createScopedRegistry({
  'lr-change-review': LyraChangeReview,
  'lr-diff-view': LyraDiffView,
});
const root = scope.attachShadow(document.querySelector('#review-host'));
const review = scope.createElement('lr-change-review');
root.append(review);
```

Each handle owns `registry`, a Lit-compatible `creationScope`, `createElement(name)`,
`attachShadow(host, options = { mode:'open' })`, and `define(name, class)` for late definitions.
Per-scope subclasses retain `instanceof` the imported class. Nested Lit templates and shadow roots
use that scope and never consult the global registry. Your own templates rendered with `creationScope`,
the templates of your own components, and `createElement()` throw for a missing definition. A library
component whose template needs an `lr-*` element that the scope lacks renders without it, shows its
load error where it has one, and names the element once per scope with `console.error`. `define()`
adds the element to components that are already rendered.
`define` is idempotent for the same source class and rejects a conflicting class. It upgrades
parser-created elements in the scope. Use it instead of calling `registry.define` directly.

For applications that do not want to list internal child classes, a separate optional loader
uses the generated registration graph's transitive closure:

```js
import { loadScopedRegistry } from '@aceshooting/lyra-ui/utilities/scoped-registry-loader.js';
const scope = await loadScopedRegistry(['lr-approval-queue']);
const queue = scope.createElement('lr-approval-queue');
scope.attachShadow(document.querySelector('#agent-host')).append(queue);
```

The catalog loads class-only modules for the requested closure. It does not install optional-peer
integration bridges; peer-backed components still need their dependencies. The explicit-map
entry does not load this catalog. Direct Lit rendering into the root should pass
`{ creationScope: scope.creationScope }` as its render options.

Create a separate handle for each owning document, supplying `{ document: targetDocument }` when
needed. Attaching a root in another document throws. Existing roots, scoped SSR/hydration, and
adopting an existing scoped tree into a different document are outside this API. Caller-created
DOM nodes retain their original construction registry. Arbitrary imperative global element
creation in third-party factories is not intercepted; those factories must use the handle.

## Collection identity

Each host collection declares an identity policy. Actionable/keyed collections require stable,
nonempty business identities: ignore malformed identities and later duplicates before rendering,
counting, focus reconciliation, selection lookup, persistence or events. First valid occurrence
wins; reordering never makes array position its identity. Intentionally repeated values remain,
with an occurrence index in every state/event addressing one; the component documents this.

Controlled properties, persisted/active fields and action details use the same domain names rather than
`HTMLElement.id`: e.g. `panelId`, `commandId`, `cellId`, `stepId`, `viewId`, `attachmentId`, `cueId`,
`highlightId` and `spanId`. Compound identities retain all scope fields, e.g.
`{ invocationId, sourceKey }`. Published input records may retain established `id`/`key`/`path`
spellings while applying their documented uniqueness/occurrence policy and exposing domain-named
controlled state/action details.

Empty/whitespace-only required identities are missing. Valid retained identities are not rewritten
for validation unless the component explicitly documents and tests normalization, such as trimming.
Then use the normalized identity consistently for duplicates, selection, persistence, keyed DOM
ownership and event details. Assign a new collection when data changes; retain business identities
across object replacement so consumers follow the same logical records.
