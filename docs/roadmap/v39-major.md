# Lyra UI 39.0.0 major release roadmap

Status: **Planned** (target: next major after the `38.x` minor series).

This document captures the detailed scope, architecture, migration contracts, and release gates for
`39.0.0`. Every item below either changes a documented compatibility contract (requiring a major
version bump and an executable migration profile) or depends on a companion reaching `1.0.0`
qualification. All non-breaking performance, size, viewer, and component additions ship in `38.x`
minors first.

---

## 1. Base-layer, token-sheet, and runtime restructuring

> **Decided 2026-12-25:** components keep falling back to built-in tokens, so no application has to load a
> stylesheet. The design study expects only 1.5 to 2.5 KB (gzip) less initial JavaScript, too little for a change
> every application must react to. Preference `@media` arms stay in each component, because an unlayered `:root`
> rule in the document could override a user's contrast or motion setting. Only the compatible reductions of this
> section are in scope; the breaking items below are not.

### Motivation and measured baseline

[RFC 0002](../rfcs/0002-tokens-once-per-document.md) moved 290 shared `--lr-*` declarations out of
per-element shadow roots into one document-adopted constructed stylesheet, cutting SSR HTML and
multi-element memory dramatically. However, standalone component imports still pay a fixed shared
JavaScript and shadow-CSS floor to preserve zero-stylesheet compatibility on unstyled pages:

| Module | Role today | Static cost (raw authored TS) | Why it stays in every component today |
|---|---|---|---|
| `packages/lyra-ui/src/internal/document-token-css.generated.ts` | Full fallback document token stylesheet injected into `document.adoptedStyleSheets` on first connect | ~25 KiB | Guarantees styled rendering when consumers omit `theme-core.css` / `theme.css` |
| `packages/lyra-ui/src/internal/document-tokens.ts` | Document & shadow-root token adoption, scope detection, and recovery | ~36 KiB | Tracks dynamic theme scopes and adopts fallback sheets across realms |
| `packages/lyra-ui/src/internal/document-tokens.generated.ts` (`HOST_TOKEN_CSS`) | Host-local tokens plus `@media` preference arms (`forced-colors`, `prefers-contrast`, `prefers-reduced-motion`) | ~15 KiB | Re-declares preference arms inside every shadow root so unlayered `:root` app styles cannot defeat user preferences |
| `packages/lyra-ui/src/internal/lyra-element.ts` | Shared base class (`LyraElement`) | ~72 KiB | Bundles localization, prefix, events, direction, document-token bootstrap, and theme-scope observation |
| `packages/lyra-ui/src/internal/aria-controls.ts` | Host-to-shadow ARIA description/control bridging | ~36 KiB | Imported eagerly by base form/overlay utilities |
| `packages/lyra-ui/src/internal/inherited-context-observer.ts` | Ancestor attribute/style mutation observation for nested scopes | ~29 KiB | Observes `<html>` / ancestor scope changes even when apps rely purely on CSS cascade |

Any non-breaking reductions (lazy-loading optional observers, stripping dev diagnostics in
production builds, tightening `HOST_TOKEN_CSS` duplication) land in `38.x` minors. The remaining
structural cuts below change consumer CSS/bootstrap assumptions and therefore belong in `39.0.0`.

### Breaking architectural changes for `39.0.0`

1. **Explicit stylesheet or opt-in runtime token contract (removes automatic fallback CSS from every component):**
   - Require applications to load `@aceshooting/lyra-ui/theme-core.css` (or `theme.css`) OR call an
     explicit runtime helper (`adoptLyraDocumentTokens()`) at startup.
   - Remove the static import of `document-token-css.generated.ts` from `LyraElement` and individual
     component entry points (`lr-button.js`, `lr-input.js`, `lr-dialog.js`, etc.).
   - Keep `theme-core.css` (`~9.9 KiB` gzip) and `theme.css` (`~12.8 KiB` gzip) self-contained,
     including the full `:root`, mode, surface, accent, density, and preference rules, and preserve
     the pre-paint bootstrap script (`theme-bootstrap.js`) contract.
   - **Expected impact:** Removes ~25 KiB raw JS (plus fallback sheet adoption code) from every
     standalone component entry point, driving single-component and 5-component kit bundles toward
     the bare Lit runtime floor.

2. **Move preference `@media` arms out of per-element shadow `HOST_TOKEN_CSS`:**
   - Keep only genuinely per-element declarations on `:host` inside `host-tokens.styles.ts`:
     `--lr-icon-button-size` (coarse-pointer floor per element), logical safe-area aliases,
     `--lr-radius-button`, `:host([hidden])`, inherited text defaults, and `box-sizing`.
   - Move the `forced-colors: active`, `prefers-contrast: more`, and `prefers-reduced-motion: reduce`
     token re-derivation arms to document-level `@layer`/unlayered preference rules in
     `theme-core.css`, `theme.css`, and `adoptLyraDocumentTokens()`.
   - Document the cascade contract clearly: consumer theme overrides belong on `--lr-theme-*` inputs
     or inside consumer cascade layers rather than unlayered `:root` rules overriding forced-colors
     system colors.
   - **Expected impact:** Eliminates ~14–15 KiB raw CSS/JS from every component shadow stylesheet,
     reduces shadow-root style recalculation cost across hundreds of mounted primitives, and shrinks
     SSR declarative shadow DOM HTML further.

3. **Modularize `LyraElement` into lean core + opt-in controllers:**
   - Split `LyraElement` into a minimal base (tag prefixing, event dispatch, locale/direction
     reading, reactive base lifecycle) while moving dynamic runtime scope recovery and cross-realm
     token adoption into opt-in controllers loaded only when dynamic JS theme switching or nested
     imperative scopes are used.
   - Avoid attaching `MutationObserver` instances on `<html>` when a page uses static CSS theme
     classes/attributes without dynamic JS theme APIs.
   - Keep all public component APIs, attributes, slots, parts, CSS custom properties, ARIA
     semantics, RTL behavior, and localization catalogs unchanged.

4. **RFC, codemod, and qualification gates:**
   - Author **RFC 0007** detailing every behavioral difference (unstyled mount without stylesheet,
     unlayered `:root` forced-colors override cascade, shadow-root adoption inside host custom
     elements).
   - Ship structural migration rules inside `lyra-ui-migrate --origin=lyra-v38`:
     - Detect applications importing `@aceshooting/lyra-ui/components/*` without importing
       `theme-core.css`, `theme.css`, or `adoptLyraDocumentTokens()`.
     - Report unlayered `:root` rules that override system-color / reduced-motion tokens.
   - Gate `39.0.0` release on:
     - 3-engine visual + forced-colors + increased-contrast + reduced-motion parity across Chromium,
       Firefox, and WebKit (including nested theme scopes and application shadow roots).
     - SSR / Declarative Shadow DOM hydration parity across all static-safe and hydration-required
       tags.
     - Idle-host tachometer A/B benchmark confirming zero regression and measurable startup, bundle,
       style-recalc, and memory wins across single-tag, 5-kit, and 1,000-element workloads.

---

## 2. Legacy binary Office and vector/diagram viewer paths

> **Decided 2026-12-25:** part of `39.0.0`. `.doc` and `.ppt` get a small reader in the browser that shows text,
> headings, simple tables and pictures, without claiming the exact Office layout. A server conversion adapter is
> not in scope.

Client-side parsing of legacy binary Office 97–2003 formats (`.doc`, `.ppt`), Windows Enhanced
Metafiles (`.emf`), and Visio diagrams (`.vsdx`) carries large parser footprints and complex binary
security surfaces that must not enter the default `@aceshooting/lyra-ui` bundle.

### Planned `39.0.0` architecture

- **Opt-in peer / adapter registry model:** Keep `lr-document-viewer`'s safe download preview as
  the zero-bloat default for unclaimed binary formats while providing documented, optional-peer or
  host-adapter hooks for:
  - Legacy binary Word (`.doc`) and PowerPoint (`.ppt`) — evaluate either a vetted, permissively
    licensed WASM/worker parser peer or a standardized host-conversion adapter contract (converting
    legacy binary streams to PDF/OOXML server-side and handing off to `lr-pdf-viewer` /
    `lr-docx-viewer` / `lr-pptx-viewer`).
  - Windows Enhanced Metafiles (`.emf` / `.wmf`) — evaluate exposing the browser metafile decoder
    already qualified inside `@aceshooting/lyra-docs` as a shared, lazy, zero-core-cost viewer
    adapter.
  - Visio (`.vsdx`) — evaluate an opt-in OOXML package viewer rendering pages/shapes into sanitized
    SVG with strict ZIP entry, inflation-ratio, and byte ceilings.
- **Non-negotiable security & UX requirements:** Every binary decoder must enforce `safeFetchUrlFor`
  origin checks, hard byte/entry/pixel ceilings, worker-offloaded decoding where possible,
  unconditional `DOMPurify.sanitize()` on any emitted HTML/SVG, localized failure/empty states,
  and zero bytes added to `dist/all.js` unless explicitly opted in.

---

## 3. Interactive spreadsheet editing and conditional viewer consolidation

> **Decided 2026-12-25:** the spreadsheet editor is part of `39.0.0` and ships in `@aceshooting/lyra-docs`, labeled
> experimental. It does not wait for the Phase A `1.0.0` gates. The engine license and round-trip gate of Phase B
> still applies.

This track builds directly on [`docs/roadmap/document-editing.md`](document-editing.md) and keeps
strict separation between heavy editing engines (`@aceshooting/lyra-docs`) and lightweight read-only
viewers until parity is proven.

### Phase A — Prerequisite: `@aceshooting/lyra-docs` DOCX `1.0.0`

Before expanding `@aceshooting/lyra-docs` to spreadsheets or considering viewer consolidation,
`<lr-docx-editor>` must finish all open `1.0.0` exit gates in
[`document-editing.md`](document-editing.md):

- Real-world DOCX corpus and Word / LibreOffice round-trip verification matrix (preserving styles,
  tables, numbering, footnotes, headers/footers, and protected OOXML parts).
- Retained-memory zero-leak proof across repeated open → edit → save → destroy cycles.
- Full input & accessibility qualification: keyboard-only editing, IME/composition, Unicode/RTL,
  mixed-direction runs, 320px narrow layout, 200% text zoom, touch selection, and screen-reader
  announcements.
- Page-setup API (paper size, margins, orientation, headers/footers) and complete tracked-changes
  views (`accepted`, `original`, `markup`) plus prose insert/replace steps in `applyEdits()`.

### Phase B — Interactive spreadsheet editor (`@aceshooting/lyra-docs/xlsx`, `<lr-xlsx-editor>`)

1. **Engine licensing & fidelity gate (hard blocker):**
   - Select or build only a **permissively licensed** (MIT / Apache-2.0 / BSD) formula calculation
     and OOXML workbook engine. Explicitly exclude GPLv3/AGPL formula engines and style-stripping
     community-edition writers that corrupt formulas, number formats, merged cells, conditional
     formatting, or column widths on round-trip.
   - Verify round-trip preservation of multi-sheet workbooks (`.xlsx`, `.xlsm`), formulas, shared
     strings, data types (dates, numbers, booleans, errors), cell styles, merges, and frozen panes.
2. **High-scale editing surface & UX:**
   - Reuse the `DataGridFastPool` virtualized 2D cell-pool architecture so editing 100k+ rows × 50+
     columns stays locked at 60 fps with bounded DOM nodes and heap.
   - Ship formula bar, range selection (mouse + Shift/Arrow keyboard), copy/paste (TSV/CSV/HTML),
     undo/redo stack, sheet tab switching/renaming/reordering, column/row resize, number/date
     formatting, and localized formula/validation announcements across all 81 locales.
   - Follow the exact `<lr-docx-editor>` security and persistence model: host-owned fetch/storage,
     explicit byte/row/cell admission ceilings, revision-receipt save flow, and shadow-DOM-safe
     light-DOM mount checks.

### Phase C — Conditional read-only document viewer consolidation

[`document-editing.md`](document-editing.md) defers moving read-only viewers (`lr-docx-viewer`,
`lr-pptx-viewer`, `lr-spreadsheet-viewer`, `lr-pdf-viewer`, etc.) out of `@aceshooting/lyra-ui`
until a breaking major **and only if** size and dependency gates pass:

- **Hard qualification criteria before moving any viewer:**
  1. `@aceshooting/lyra-docs` `1.0.0` exposes read-only viewer subpaths whose bundled gzip size is
     **less than or equal to** the existing `@aceshooting/lyra-ui` viewer budgets, with **zero**
     editor code in the read-only import graph.
  2. Zero circular dependencies between `@aceshooting/lyra-ui` and `@aceshooting/lyra-docs` (no
     re-export cycle).
  3. Full anchor (`page`, `text-quote`, `cell-range`, `region`), highlight, search, RTL, a11y, SSR,
     and `lr-document-viewer` registry parity.
- **Staged migration timeline (if criteria pass):**
  - **First:** Deprecate the old `@aceshooting/lyra-ui` viewer entry points in a `38.x` minor (or
    `39.x` minor if `lyra-docs` `1.0.0` lands later) with `exportDeprecations` records and
    `lyra-renames.json` `module` specifier rewrites (`@aceshooting/lyra-ui/components/lr-docx-viewer.js`
    → `@aceshooting/lyra-docs/viewers/lr-docx-viewer.js`).
  - **Removal:** Remove the old entry points only after one full later major completes, per the
    standing deprecation contract. If criteria are not met by `39.0.0`, read-only viewers remain in
    `@aceshooting/lyra-ui` unchanged.

---

## 4. Scheduled 39.0.0 deprecation removals and lyra-v38 migration profile

### Current deprecation baseline

As of `38.2.0`, the canonical inventory in
`packages/lyra-ui/scripts/fixtures/component-metadata.json` is completely clean:

- **Open member deprecations:** `0`
- **Open export deprecations:** `0`

That gives `38.x` → `39.0.0` a clean slate where every new deprecation or breaking removal can be
staged deliberately under [RFC 0003](../rfcs/0003-lyra-v21-migration-profile.md) and the standing
policy in [`docs/roadmap.md`](../roadmap.md#deprecation-rename-and-removal).

### Two-path contract for `39.0.0` removals

1. **Coexisting renames / removals (staged in `38.x`, removed in `40.0.0`):**
   - Any aliasable rename or soft deprecation added during `38.x` lands with:
     - `@deprecated` JSDoc pointing to the replacement (without naming an unreleased version).
     - An authored record in `packages/lyra-ui/scripts/fixtures/component-metadata/families/<family>.json`
       (member/slot-content) or `exports.json` (entry points/types), with `since: 'unreleased'`
       stamped on version bump and `removalNotBefore` clearing one complete later major (`40.0.0`
       for anything first deprecated in `38.x`).
     - A cheap runtime warning via `warnDeprecatedUsage()` (`src/internal/dev-mode-attribute-warning.ts`)
       for property/attribute/tag/alias usage (never for slotted content or CSS hooks), covered by
       `test/expected-deprecations.ts`.
     - A matching entry in `packages/lyra-ui/scripts/fixtures/lyra-renames.json` (`renames` only
       where a rewrite preserves exact reach; otherwise report-only `reviews`, `moduleReviews`, or
       `globals`).
2. **Non-coexisting breaking changes (direct in `39.0.0`, migrated via `--origin=lyra-v38`):**
   - Reserved strictly for changes that cannot coexist cleanly (e.g., Section 1's stylesheet/token
     adoption requirement and preference-layer cascade, or any event-detail shape / default /
     name-collision correction).
   - Recorded in the new `lyra-v38` profile inside `packages/lyra-ui/scripts/fixtures/lyra-renames.json`
     using `propertyChanges`, `detailChanges`, `retiredEvents` (`direct: true` when no prior
     deprecation record existed), `globals`, and structural `rules` (`theme-stylesheet-required`,
     `unlayered-preference-override`).
   - All earlier profiles (`lyra-v21`, `lyra-v22`, `lyra-v25`, `lyra-v26`, `lyra-v31`) remain
     intact so multi-major upgraders run them sequentially without losing rewrites.

### Pre-release verification checklist for `39.0.0`

Before cutting `39.0.0`, every removal and breaking change must pass all of the following:

1. **End-to-end codemod rehearsal:** Run `lyra-ui-migrate --origin=lyra-v38` and `--check` against
   representative `38.x` consumer fixtures (HTML, Lit, React, Vue, CSS) and verify the migrated
   output compiles, type-checks, and renders across Chromium, Firefox, and WebKit.
2. **Metadata & migration contract gates:** Verify `check-migration-coverage.mjs`,
   `test:component-metadata`, `test:published-compatibility`, `lyra-rename-ledger.test.mjs`, and
   generated `llms/migration.md` all pass with zero drift.
3. **Complete dead-surface cleanup in the same change:** Remove retired aliases, types, CSS rules,
   manifest/IDE entries (`@aceshooting/lyra-ide`), Storybook stories, and `llms/` docs atomically.
4. **Persisted state safety:** Keep readers for persisted user theme preferences backward-compatible
   even if legacy setter exports are removed (never break existing users' `localStorage` state).
5. **Test coverage of 99.5%:** Codecov reports at least 99.5% both for the `lyra-ui` flag (the README
   badge) and for the whole repository, reached with tests and removal of unreachable code. Limits,
   sanitizers and redaction checks on untrusted input stay, and no file is excluded to get there.
6. **Full release qualification:** Run dependency upgrades (`./scripts/upgrade.sh`), `pnpm release:prepare`,
   `pnpm release:budgets`, full CI, `test-all-browsers.yml`, `full-engine.yml`, and
   `quality-tools.yml` (including tachometer A/B benchmarks against `38.x`) on the exact release
   commit before dispatching `release.yml`.

---

## 5. Large-data rendering defaults

Minor releases already reduce the work done for each update. The remaining cost of the components below
is the number of elements they mount, and limiting that by default changes what an application can
query, style or print. Baseline: Chromium peak DOM nodes, including nodes awaiting garbage collection,
in the public stress suite.

| Component and workload | Peak DOM nodes | Existing bounded route |
|---|---|---|
| `lr-tree`, 5,000 rows fully expanded | about 434,000 | `treeSource` mounts at most 401 rows: about 14,000 nodes for 15,000 rows |
| `lr-file-tree`, 5,000 rows fully expanded | about 301,000 | its provider route: about 19,000 nodes for 15,000 rows |

1. **Windowed rows for data-driven trees.** Above a row threshold, `lr-tree.data` and
   `lr-file-tree.nodes` mount only the rows near the viewport, on the same path `treeSource` uses.
   Breaking because every row is an `lr-tree-item` element today, and applications query, style and
   observe those elements. Author-written tree items keep their current behaviour.
2. **Progressive Markdown while streaming.** Make `streaming-render="progressive"` the default of
   `lr-markdown`. The current `plain` default lays out the complete pending text again for every chunk.
   Breaking because parts, headings and code blocks then appear during streaming, not at its end.
3. **Lean first load.** The five-component kit (button, input, dialog, checkbox, badge) loads about
   109 KiB of gzipped JavaScript, and about 42% of that code does not run in ordinary use. Section 1
   removes the token fallback from it. The next candidates are the accessible-text engine, the ARIA
   relationship bridge and cross-document stylesheet adoption, each loaded only by the components
   and documents that need it. Accessible names and relationships must stay available in the first
   render, so none of them may become a deferred correction.
4. **Row reuse in every `lr-table`.** Make `recycle-rows` the default. Rows entering the page or window
   then take over the DOM of rows leaving it, as `lr-document-library` already does. A trial on 25,000
   rows cut the interaction workload from about 750 to 496 ms and DOM nodes from about 107,000 to 8,000.
   Breaking because a row element then outlives its record: a custom cell template that does not bind
   all of its state would show the previous row's, and code holding a row element would see it change.
   Focused rows and rows in another selected state keep their own DOM.
5. **One layout read per frame while resizing `lr-table` columns by keyboard.** Pointer resizing
   already works this way. Breaking because `aria-valuenow` and the resize events would follow a frame
   later than the key press. The gain is not measured yet; drop the item if it is small.
6. **Leaner grid and chart entries.** In the public bundle comparison `lr-data-grid` measures about
   221 KiB gzipped and `lr-lite-chart` about 136 KiB, two to six times the smallest full-featured
   alternatives. Editing, grouping, export and column menus in the grid, and zoom, streaming and the
   data table in the chart, are candidates for separately registered features. Breaking because a
   single import no longer enables everything; the `lyra-v38` profile must add the feature imports.

7. **A small 3D `lr-graph` keeps its drawing visible.** At 320 by 240 px the wrapped toolbar can fill the
   host and push the canvas out of view, so nothing is drawn. The canvas needs a guaranteed share of
   the height, with the toolbar scrolling or collapsing instead.

Each default ships first as an opt-in in a `38.x` minor where both behaviours can coexist. It becomes
the default only with a `lyra-v38` review entry, unchanged keyboard, selection, find and screen-reader
behaviour, and before/after measurements on the workloads above.

---

## 6. Public API consistency

An audit of all 363 tags compared names, defaults, event details and types for the same concept. Members that
mirror Web Awesome or Shoelace keep their name and default. Every change below needs a `lyra-v38` rewrite or
review entry, and none removes a feature.

### Changed directly in `39.0.0`

The first five cannot coexist with the old form. The last four can, and are removed without a deprecation
cycle as an exception to the standing policy, recorded with `direct: true`.

1. **Close veto.** `lr-sheet`, `lr-tool-approval-dialog`, `lr-tool-result-dialog` and `lr-tool-select-dialog`
   dispatch `lr-close-request { reason }` in place of `lr-request-close { source }`. Dialog and drawer keep the
   mirrored event.
2. **Choice-control veto.** Checkbox, switch, radio, checkbox group, toggle, toggle group and chip dispatch
   `lr-change-request`, as 22 other controls do. Groups contain the event of their children.
3. **Scheduler range.** `lr-range-change` carries `Date` values with an exclusive end, as in `lr-gantt`.
4. **Approval veto.** `lr-approval-decision-request` everywhere; `lr-eval-run` keeps `exampleId`.
5. **Table keys.** `selectedRowKeys` and `expandedRowKeys` read as arrays and accept any iterable.
6. **Input surface.** Number, native time and recurrence inputs lose password reveal and the writable `type`.
7. **Copy failures.** Copy buttons inside other components report only `lr-copy-error`. The editing-module
   failure of `lr-data-grid`, which also uses `lr-error` today, first needs an event of its own.
8. **Duplicate resize events.** `lr-reposition-request` (split panel) and `lr-resize-input` (dock panel) go.
9. **Peer loaders.** Package subpaths keep the documented preload helpers and the types public properties use.

### New name in `39.0.0`, old name deprecated until `40.0.0`

- `without-*` in place of booleans that default to `true`, including country picker `flags`.
- `readonly`, `maxlength` and `minlength` properties on the chat composer, prompt input and agent workspace.
- `autocorrect: boolean` on the six components with `autoCorrect: string`, keeping "unset" as a state.
- `query` in every search event detail, and one tab identifier in the entity dossier and knowledge-base admin.
- `with-week-numbers`, `with-data-table`, `without-restore` and `without-copy` everywhere.
- Bar list `selectedKey`; lite chart `scaleType` only; sequence playback `intervalMs` only;
  `lr-maximize-change` on the tool result dialog.

Left as they are because the gain is small: `null` for "nothing selected", the `follow` default of the log
viewer, and class subpaths that differ from the tag.
