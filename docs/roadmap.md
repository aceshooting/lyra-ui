# Lyra UI roadmap

This roadmap plans open work for the library and its companion packages. Version targets
express delivery order and scope, not dates; conditional work remains subject to its stated demand
and qualification. What has shipped is recorded in the changelogs
([`packages/lyra-ui/CHANGELOG.md`](../packages/lyra-ui/CHANGELOG.md), older majors in
[`changelog/`](changelog/)), the GitHub releases and the published packages, not on this page.

The `fixed` release group (`lyra-ui`, `lyra-ide`, `lyra-translations`, `lyra-cdn`) shares one
version. Companions version independently: `lyra-map` 2.x, `lyra-3d` 2.x, `lyra-gen` 2.x,
`lyra-docs` 0.x (experimental), `lyra-live` 0.x (experimental) and `lyra-flags` 3.x.

## Principles

1. **Correct behaviour first.** A correction that changes a documented or test-pinned contract is
   not avoided to keep a release minor; it is staged through the
   [deprecation contract](#deprecation-rename-and-removal).
2. **Coexist, then remove.** Where the old and the correct behaviour can coexist, the correct one
   ships in a minor and the old one is deprecated with a replacement, a development warning where
   usage is cheaply observable, and a migration rewrite or review entry. It is removed in a later
   major (see [the deprecation contract](#deprecation-rename-and-removal)); a correction that lands
   directly in a major ships without a deprecation step.
3. **Change directly only when the two cannot coexist** — when the old behaviour is itself an
   accessibility or correctness defect that no consumer can legitimately rely on. Such a change lands
   in the next major with a migration note, never silently in a minor.
4. **Corrections before features.** Open correctness, accessibility and security work is scheduled
   ahead of new capability; generative UI then takes priority over new 3D and document features.
5. **Size is earned.** Growth is first recovered by consolidation and lazy loading; a budget is raised only for
   a reviewed capability, to its exact measurement.

## Version plan

| Target | Kind | Open scope |
|---|---|---|
| **Minors** | minor | [Test health](roadmap/test-health.md), [interactive 3D scenes](roadmap/lyra-3d.md#open-work), [speed](roadmap/speed.md), additions to `lr-lite-chart`, [georeferenced models](roadmap/geospatial-scenes.md#p1) subject to GPU qualification, and demand-gated looks and locales. |
| **[39.0.0](roadmap/v39-major.md)** | major | Public API consistency, large-data defaults, readers for old Office, Visio and metafile formats, and an experimental spreadsheet editor in `lyra-docs`; see [below](#planned-for-3900-next-major). |
| **`lyra-docs` 1.0.0** | companion major | After `39.0.0`: the [DOCX qualification](roadmap/document-editing.md). |

### Open library work (prioritized)

1. **`@aceshooting/lyra-docs` → `1.0.0` qualification** ([document-editing.md](roadmap/document-editing.md)):
   complete the real-world DOCX corpus and Word/LibreOffice round-trip matrix, retained-memory
   verification across open/save/destroy cycles, IME/touch/screen-reader audit, native gesture
   policy alignment, page-setup API (size/margins/orientation + headers/footers), accepted/original/
   markup tracked-changes views, and prose insert/replace steps in `applyEdits()`. It follows
   `39.0.0`; real-time collaboration and read-only viewer consolidation come after `1.0.0`.
2. **`@aceshooting/lyra-gen` adoption proof** ([generative-ui.md](roadmap/generative-ui.md)):
   run live-model evaluation campaigns across frontier models comparing JSON, Lyra Markup, and
   Lyra Lines ([generative-ui-evaluation.md](roadmap/generative-ui-evaluation.md)); graduate
   A2UI v1.0 once upstream stabilizes.
3. **[Georeferenced models](roadmap/geospatial-scenes.md#p1)** need `lr-map.scene` to draw
   models on demand, a fallback when rendering is unavailable and real-GPU qualification.
4. **[Test health](roadmap/test-health.md):**
   progress Codecov full-hit UI coverage toward `99.74%` and `99.80%`, bring CI wall-clock time
   under 15 minutes, and monitor remaining WebKit and Firefox lane hot spots.
5. **[Interactive 3D scenes](roadmap/lyra-3d.md#open-work)** after `39.0.0`: pinch zoom, room for overlaid panels and
   a guide for custom scenes first, then a component for buildings, factories and machines with selectable parts.
6. **`lr-lite-chart` additions** after `39.0.0`, each either built or answered with a documented alternative: a
   draggable time marker, bars and a line on one axis, and stacked areas. `stacked` stays ignored for line charts, so
   stacked areas get their own option.
7. **[Speed](roadmap/speed.md)** after `39.0.0`: first display and memory of charts, code highlighting, popups and
   large tables.

#### Explicitly demand-gated / deferred items

- **Formula calculation in the spreadsheet editor:** not in its first version. It waits for a permissively
  licensed formula engine (GPLv3 engines and writers that strip styles are excluded).
- **Full PPTX slide editor:** out of scope absent a clean permissively licensed OOXML engine;
  revisit only as bounded template-placeholder patching if concrete consumer demand emerges.
- **Pages that require Trusted Types:** not supported as a whole. Templates render through Lit's own
  policy, but several components parse HTML, XML or SVG from plain strings, which such a page refuses.
  Support needs one shared policy for all of these places, which an application can name in its
  `trusted-types` directive, and a browser check of each component under that rule.
- **Demand-gated additions:** a restrained Fluent-informed look, `lyra-3d` 100k-node progressive
  layout behind a real-GPU gate, broader WebXR scenes beyond unlabeled 3D points, and conditional
  deprecation of `lyra-ui`'s read-only document viewers only if `@aceshooting/lyra-docs` 1.0.0
  qualifies an equivalently small read-only viewer path.

### Planned for 39.0.0 (next major)

Scope, decisions, migration contract and release gates are in
**[`docs/roadmap/v39-major.md`](roadmap/v39-major.md)**:

1. **[Compatible size reductions](roadmap/v39-major.md#1-base-layer-token-sheet-and-runtime-restructuring):**
   components keep their built-in tokens, and no application has to load a stylesheet.
2. **[Legacy Office, Visio and metafile viewers](roadmap/v39-major.md#2-legacy-binary-office-and-vectordiagram-viewer-paths):**
   bounded readers in the browser that add nothing to the default bundle.
3. **[Experimental spreadsheet editor](roadmap/v39-major.md#3-interactive-spreadsheet-editing-and-conditional-viewer-consolidation)**
   in `@aceshooting/lyra-docs`: patches changed cells, without formula calculation.
4. **[`lyra-v38` migration profile](roadmap/v39-major.md#4-scheduled-3900-deprecation-removals-and-lyra-v38-migration-profile)**
   and the pre-release checklist.
5. **[Large-data rendering defaults](roadmap/v39-major.md#5-large-data-rendering-defaults).**
6. **[Public API consistency](roadmap/v39-major.md#6-public-api-consistency)** across all components.
7. **[Wheel zoom towards the pointer](roadmap/v39-major.md#7-wheel-zoom-in-3d-views)** in 3D views.

### Independent companion programs

| Program | Open plan |
|---|---|
| [Lyra Gen](roadmap/generative-ui.md) | Provider-backed [evaluation campaigns](roadmap/generative-ui-evaluation.md), A2UI v1.0 graduation, and demand-gated items in the [backlog](roadmap/generative-ui-backlog.md). |
| [lyra-docs](roadmap/document-editing.md) | The experimental spreadsheet editor, then the rest of phases 4 to 8 (pagination and Word fidelity API, prose edit operations, full review and tracked-changes markup views, collaboration and history, export and final qualification) toward 1.0.0 ([qualification record](roadmap/document-editing-feasibility.md)). |
| [lyra-map](roadmap/geospatial-scenes.md) | [Georeferenced models](roadmap/geospatial-scenes.md#p1). |
| [Lyra Live](roadmap/lyra-live.md) | Hosted-provider qualification, opening saved dashboards, and freezing `lyra-live/1` toward 1.0.0. |
| [lyra-3d](roadmap/lyra-3d.md#open-work) | Touch gestures, room for overlaid panels and an [interactive scene component](roadmap/lyra-3d.md#2-interactive-scene-component), then 100k-node progressive graph layout behind a real-GPU performance gate, and broader WebXR presentation only on demand. |

Every release, library or companion, passes its own qualification on the exact release commit, and
maintained consumers are upgraded afterwards as described in
[consumer rollout](#consumer-rollout-after-a-release).

## Standing contracts

### Deprecation, rename and removal

- A deprecation has a published `since` and a replacement; it stays for one complete later major.
  An unreleased notice never starts the clock. The authoritative inventory is
  `packages/lyra-ui/scripts/fixtures/component-metadata.json`, generated from its ownership
  sources; immutable published evidence lives under `compatibility-history/` beside it. Keep no
  second removal list.
- Renames of Lyra-only names ship additively (canonical name plus working alias) with a migration
  profile rewrite. A rename onto a name another component already uses, and any event-detail
  shape change, cannot be aliased and lands in a major. See
  [RFC 0003](rfcs/0003-lyra-v21-migration-profile.md).
- Before removing an API, run the old usage through the migration tool and compile and render the
  migrated fixture. Automatic rewrites need equivalent reach and behavior; ambiguous selectors,
  slot content and event-detail changes stay manual warnings. Keep old migration profiles for
  consumers skipping a major, and remove the matching dead code, types, CSS, manifest and editor
  entries and docs in the same change.
- Theme migration needs semantic handling: old `surface` is an accent reference color, new
  `surface` a material treatment; `auto` maps to `system`; a token map becomes a look or explicit
  overrides. Never rename `setLyraTheme` calls mechanically or rewrite arbitrary persisted records,
  and keep a reader for saved preferences even after its export is removed.
- Upstream-mirrored names and defaults never change.

### Composition, size and file layout

- Optional looks, locale catalogs, fonts, icon collections, chart engines, editor integrations and
  the theme builder stay out of the default import graph; granular imports include only the selected
  components. Track JavaScript and CSS separately, including registration entries and lazy chunks.
- One canonical implementation per behavior; runtime and stylesheet presets are generated from the
  same definitions; customization never requires copying component code.
- Keep source, tests and docs independently readable by task, with small entry indexes. A split
  needs a demonstrated context or maintenance benefit (line count is not evidence), and must keep
  public entry points, contract coverage, test isolation, generated freshness and valid anchors.
  Change generators, not their outputs. Measure package bytes and task-context tokens separately.

### Style completion evidence

Typography, shape, elevation and chart choices compose through portable token presets; contrast and
motion are preferences that work with every look. Look, surface, mode, accent and density stay
independent choices. A style change is complete only with all of:

- switching and resetting leave no stale overrides, and work with persistence, pre-paint restoration,
  SSR/hydration and nested scopes, with runtime and stylesheet parity;
- glass remains usable without backdrop filtering, has a solid override, and honors reduced
  transparency, forced colors and reduced motion; text, controls and focus stay legible over varied
  backgrounds in light and dark, RTL, narrow allocations, zoom and long labels;
- Chromium, Firefox and WebKit exercise the actual combinations (visual captures reviewed);
- Storybook examples, consumer documentation, generated token/API artifacts and measured size costs.

### Performance and size release gates

Establish reproducible baselines before judging an optimization: exact released baseline,
candidate commit, locked dependencies, production build, browser version, device, viewport, dataset
and concurrency; preserve raw results and report variability.

| Budget area | Required evidence |
|---|---|
| Delivery cost | Raw, minified and gzip JavaScript/CSS for representative granular imports, compositions and optional features; tarball and installed size |
| Startup | Module parse/evaluation, registration and hydration/initial-render cost |
| Interaction | Median and tail latency for typing, selecting, opening overlays and updating data; long tasks and dropped frames |
| Large data | Virtualized table/grid/tree scrolling and update cost on fixed datasets; bounded DOM and allocation |
| Styling | Look/mode/accent/density switch cost, style recalculation and layout; nested scopes and glass on lower-powered devices |
| Lifecycle | Retained memory, listeners, observers and DOM after repeated mount/update/unmount |
| Composition | Repeated components share lazy services; unused optional functionality never initializes |

Numeric limits live in the executable budget configuration
([ci-and-gates](agents/ci-and-gates.md#package-delivery-budget)), not in prose. Do not raise a
budget merely to make a change pass. Optimizations preserve behavior, accessibility, localization
and rendering. Claim "fastest" only for the specific workload and versions measured. Standalone
head-to-head competitor runtime and bundle comparisons against 14 pinned open-source libraries live
in [`aceshooting/lyra-ui-benchmarks`](https://github.com/aceshooting/lyra-ui-benchmarks).

### Language quality

Catalog breadth, structural completeness and linguistic review are separate claims. Inventory and
content-addressed review evidence live in `packages/lyra-ui/scripts/fixtures/translation-reviews/`;
AI-assisted reviews are not native-speaker approvals, and English fallback is never labelled
translated. A new catalog preserves placeholders, covers the pinned CLDR plural categories and passes
key coverage before being advertised; independently qualify accessible names, RTL keyboard behavior,
mixed-direction text, text expansion at compact density, CJK/Thai line breaking and native-digit
formatting. Regional catalogs hold genuine wording differences with an explicit parent, not copies of
a base catalog. A numeric macroregion such as `es-419` has no single flag. BCP-47 handling follows
the [W3C language-tag guidance](https://www.w3.org/International/articles/language-tags/index.en)
and plural/inheritance rules follow [Unicode CLDR](https://www.unicode.org/reports/tr35/).

### Continuous improvement from consumer applications

The library is improved continuously from the applications built on it. Before a release, maintained
applications are studied for workarounds, hand-rolled substitutes and friction around Lyra
components; each verified library-level gap becomes one tracked request and is fixed in the library,
and the rollout then removes the application workarounds the release covers.

### Consumer rollout after a release

After each library release, upgrade the public website and maintained consumers through
supported APIs only: update ranges and lockfiles together, run the migration tool's check for the
matching profile, never adopt a deprecated API, replace deprecated usage and application
workarounds the library now covers, run each project's own gates, and report reusable gaps through
the request channel rather than duplicating framework behavior. Website claims (languages,
performance, capabilities) must match released, measured facts; localized pages must be genuinely
translated, with self-canonical URLs, reciprocal `hreflang`, correct `lang`/`dir` and sitemap entries.
Search, component pages and agent-facing indexes derive from the published library's metadata, never
a competing hand-written API inventory.

