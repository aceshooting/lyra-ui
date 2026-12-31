# Lyra UI 39.0.0 major release roadmap

Status: **in progress**, the next major after `38.4.0`.

This document holds the scope, decisions, migration contracts and release gates of `39.0.0`.
`@aceshooting/lyra-docs` `1.0.0` is a separate, later release; see
[document-editing.md](document-editing.md).

---

## 1. Base-layer, token-sheet, and runtime restructuring

> **Decided 2026-12-25:** components keep falling back to built-in tokens, so no application has to load a
> stylesheet. The design study expects only 1.5 to 2.5 KB (gzip) less initial JavaScript, too little for a change
> every application must react to. Preference `@media` arms stay in each component, because an unlayered `:root`
> rule in the document could override a user's contrast or motion setting. Only compatible reductions are in scope.

### Motivation and measured baseline

[RFC 0002](../rfcs/0002-tokens-once-per-document.md) moved 290 shared `--lr-*` declarations out of
per-element shadow roots into one document-adopted constructed stylesheet, cutting SSR HTML and
multi-element memory dramatically. However, standalone component imports still pay a fixed shared
JavaScript and shadow-CSS floor to preserve zero-stylesheet compatibility on unstyled pages:

| Module | Role | Source size in 38.4.0 | Why every component carried it |
|---|---|---|---|
| `packages/lyra-ui/src/internal/document-token-css.generated.ts` | Full fallback document token stylesheet injected into `document.adoptedStyleSheets` on first connect | ~25 KB | Guarantees styled rendering when consumers omit `theme-core.css` / `theme.css` |
| `packages/lyra-ui/src/internal/document-tokens.ts` | Document & shadow-root token adoption, scope detection, and recovery | ~36 KB | Tracks dynamic theme scopes and adopts fallback sheets across realms |
| `packages/lyra-ui/src/internal/document-tokens.generated.ts` (`HOST_TOKEN_CSS`) | Host-local tokens plus `@media` preference arms (`forced-colors`, `prefers-contrast`, `prefers-reduced-motion`) | ~14 KB | Re-declares preference arms inside every shadow root so unlayered `:root` app styles cannot defeat user preferences |
| `packages/lyra-ui/src/internal/lyra-element.ts` | Shared base class (`LyraElement`) | ~73 KB | Bundles localization, prefix, events, direction, document-token bootstrap, and theme-scope observation |
| `packages/lyra-ui/src/internal/aria-controls.ts` | Host-to-shadow ARIA description/control bridging | ~36 KB | Imported eagerly by base form/overlay utilities |
| `packages/lyra-ui/src/internal/inherited-context-observer.ts` | Ancestor attribute/style mutation observation for nested scopes | ~27 KB | Observes `<html>` / ancestor scope changes even when apps rely purely on CSS cascade |

Implemented reductions, none of which changes a public API or the rendering without a stylesheet:

- optional observers and dynamic scope recovery load only where they are used, among them
  `inherited-context-observer.ts`;
- production builds carry no development diagnostics;
- `HOST_TOKEN_CSS` repeats less and keeps its preference arms. The two generated token modules shrank from
  about 40 to 22 KB, and `document-tokens.ts` from 36 to 19 KB.

Not in scope: requiring a theme stylesheet or an explicit token-adoption call, moving the preference arms to
document-level rules, and splitting `LyraElement` in a way that changes its public behaviour.

---

## 2. Legacy binary Office and vector/diagram viewer paths

> **Decided 2026-12-25:** part of `39.0.0`. `.doc` and `.ppt` get a small reader in the browser that shows text,
> headings, simple tables and pictures, without claiming the exact Office layout. A server conversion adapter is
> not in scope.

Implemented:

- **Legacy Word and PowerPoint (`.doc`, `.ppt`):** the bounded reader described above.
- **Visio (`.vsdx`, `.vsdm`):** pages and shapes built directly as SVG DOM nodes, with strict ZIP
  entry, byte, XML, page and shape ceilings.
- **Windows metafiles (`.emf`, `.wmf`):** lazy browser decoders in `@aceshooting/lyra-ui` used by
  `lr-svg-viewer`, `lr-docx-viewer` and `lr-pptx-viewer`; `@aceshooting/lyra-docs` keeps embedded
  metafiles as placeholders.

`lr-document-viewer` keeps its safe download preview for formats no viewer claims. Every decoder must
enforce `safeFetchUrlFor` origin checks, hard byte, entry, pixel and work ceilings, and localized failure and
empty states. It loads on demand and adds nothing to the default import graph. The readers create DOM nodes
directly and emit no markup, so they need no sanitizer; a decoder that emits HTML or SVG must pass it through
`DOMPurify.sanitize()`. They decode on the main thread within their work ceilings. Decoding in a worker is a
possible later improvement.

---

## 3. Interactive spreadsheet editing and conditional viewer consolidation

> **Decided 2026-12-25:** the spreadsheet editor is part of `39.0.0` and ships in `@aceshooting/lyra-docs`, labeled
> experimental. It does not wait for that package's `1.0.0` gates. Its first version patches changed cells in the
> original workbook and does not calculate formulas.

Editing engines stay in `@aceshooting/lyra-docs`; `@aceshooting/lyra-ui` keeps the lightweight read-only viewers.

### First version (experimental, `<lr-xlsx-editor>`)

Implemented, except for the round trip on workbooks saved by Excel:

- Change cell values and write only the changed cells back into the original file, so that parts the editor
  does not understand survive the round trip: sheets, formulas, shared strings, data types, styles, merges and
  frozen panes.
- Follow the `<lr-docx-editor>` security and persistence model: host-owned fetch and storage, explicit byte, row
  and cell ceilings, and the revision-receipt save flow.
- Edit with a formula bar, range selection, copy, cut and paste, undo and redo, and switch between sheets.
- Use only permissively licensed code, and prove the round trip on real multi-sheet workbooks before release.
  - **Done for LibreOffice 24.2:** five workbooks (`.xlsx`, `.xlsm` and `.xltx`; one with 5,000 rows) were opened, edited,
    saved and reopened. LibreOffice then found formulas, styles, merges, charts, conditional formats, a pivot table,
    notes, validation, names, filters, protection and hidden sheets unchanged, apart from recalculated results. Undoing all edits returned the
    original bytes.
  - **Not covered yet:** files saved by Excel, frozen panes, and editing a cell with mixed character formatting.

### Later increments

- **Formula calculation** waits for a **permissively licensed** (MIT, Apache-2.0 or BSD) engine. GPLv3 and AGPL
  formula engines, and community-edition writers that drop formulas, number formats, merges, conditional
  formatting or column widths, are excluded.
- **Scale and editing features:** a virtualized 2D cell pool for 100k+ rows by 50+ columns at 60 fps with bounded
  DOM and heap; sheet renaming and reordering, column and row resize, number and date formatting, and
  localized formula and validation announcements.

### Conditional read-only document viewer consolidation

The read-only viewers (`lr-docx-viewer`, `lr-pptx-viewer`, `lr-spreadsheet-viewer`, `lr-pdf-viewer` and
others) stay in `@aceshooting/lyra-ui` in `39.0.0`. A later major may move them, **only if** size and dependency
gates pass:

- **Hard qualification criteria before moving any viewer:**
  1. `@aceshooting/lyra-docs` `1.0.0` exposes read-only viewer subpaths whose bundled gzip size is
     **less than or equal to** the existing `@aceshooting/lyra-ui` viewer budgets, with **zero**
     editor code in the read-only import graph.
  2. Zero circular dependencies between `@aceshooting/lyra-ui` and `@aceshooting/lyra-docs` (no
     re-export cycle).
  3. Full anchor (`page`, `text-quote`, `cell-range`, `region`), highlight, search, RTL, a11y, SSR,
     and `lr-document-viewer` registry parity.
- **Staged migration timeline (if criteria pass):**
  - **First:** Deprecate the old `@aceshooting/lyra-ui` viewer entry points in a minor after
    `lyra-docs` `1.0.0`, with `exportDeprecations` records and
    `lyra-renames.json` `module` specifier rewrites (`@aceshooting/lyra-ui/components/lr-docx-viewer.js`
    → `@aceshooting/lyra-docs/viewers/lr-docx-viewer.js`).
  - **Removal:** Remove the old entry points only after one full later major completes, per the
    standing deprecation contract. If the criteria are not met, the viewers stay where they are.

---

## 4. Scheduled 39.0.0 deprecation removals and lyra-v38 migration profile

### Current deprecation baseline

`38.4.0` has no open member or export deprecation in
`packages/lyra-ui/scripts/fixtures/component-metadata.json`, so `39.0.0` has no older deprecation to
remove. Its own changes follow [RFC 0003](../rfcs/0003-lyra-v21-migration-profile.md) and the
[standing policy](../roadmap.md#deprecation-rename-and-removal).

### Two-path contract for `39.0.0` removals

1. **Coexisting renames / removals (added by `39.0.0`, removed in `41.0.0`):**
   - Any aliasable rename or soft deprecation lands with:
     - `@deprecated` JSDoc pointing to the replacement (without naming an unreleased version).
     - An authored record in `packages/lyra-ui/scripts/fixtures/component-metadata/families/<family>.json`
       (member/slot-content) or `exports.json` (entry points/types), with `since: 'unreleased'`
       stamped on version bump and `removalNotBefore` `41.0.0`.
     - A cheap runtime warning via `warnDeprecatedUsage()` (`src/internal/dev-mode-attribute-warning.ts`)
       for property/attribute/tag/alias usage (never for slotted content or CSS hooks), covered by
       `test/expected-deprecations.ts`.
     - A matching entry in `packages/lyra-ui/scripts/fixtures/lyra-renames.json` (`renames` only
       where a rewrite preserves exact reach; otherwise report-only `reviews`, `moduleReviews`, or
       `globals`).
2. **Non-coexisting breaking changes (direct in `39.0.0`, migrated via `--origin=lyra-v38`):**
   - Reserved strictly for changes that cannot coexist cleanly (an event-detail shape, a default or a
     name-collision correction), plus the exceptions named in [section 6](#6-public-api-consistency).
   - Recorded in the `lyra-v38` profile inside `packages/lyra-ui/scripts/fixtures/lyra-renames.json`
     using `propertyChanges`, `detailChanges`, `retiredEvents` (`direct: true` when no prior
     deprecation record existed), `defaults`, and `globals`. No structural rules: the theme
     stylesheet stays optional.
   - All earlier profiles (`lyra-v21`, `lyra-v22`, `lyra-v25`, `lyra-v26`, `lyra-v31`, `lyra-v32`) remain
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
   observe those elements. Author-written tree items keep their current behaviour. Implemented with a
   threshold of 500 nodes and `without-windowing` to opt out: 5,000 open rows peak at about 2,500 nodes
   when expanded, and at about 38,000, including nodes awaiting garbage collection, while scrolling.
2. **Progressive Markdown while streaming.** Implemented: `streaming-render="progressive"` is the default
   of every component that has the option, and the unfinished end renders without raw markup. In a chat
   viewport a 100 kB answer needs about half the layouts of the previous progressive mode. Breaking
   because parts, headings and code blocks appear during streaming, not at its end; `plain` keeps the
   text form.
3. **Lean first load.** Implemented: the five-component kit (button, input, dialog, checkbox, badge)
   shrank (see the size table of the release), and `bundle-initial-budgets.json` keeps a
   ceiling for the kit and for one button. The accessible-text engine left the kit, and the ARIA
   relationship bridge loads with the first described host, which waits for it before it renders.
   The token fallback stays ([section 1](#1-base-layer-token-sheet-and-runtime-restructuring)).
   Loading the overlay stack on first open could save another 10 to 12 KiB. It needs a second, complete
   focus trap for the case that the chunk does not arrive, so it is not planned.
4. **Row reuse in every `lr-table`.** Implemented: rows entering the page or window take over the DOM of
   rows leaving it when the body holds only native content. In the 10,000-row workload that inserts 115
   rows instead of 947 and creates about 14,000 DOM nodes instead of 69,000. Breaking because a row element
   can then outlive its record. Rows the user interacted with or the application asked for keep their own
   DOM, tables with custom elements or media still opt in with `recycle-rows`, and `without-row-reuse`
   opts out.
5. **One layout read per frame while resizing `lr-table` columns by keyboard.** Dropped: each key press
   already causes only one layout.
6. **Leaner grid and chart entries.** Implemented without separate feature imports, so one import still
   enables everything. Before its first render `lr-data-grid` downloads about 98 KiB gzipped,
   `lr-lite-chart` 105 KiB and `lr-chart` 108 KiB (without its Chart.js peer), including the shared
   runtime of about 39 KiB that every page pays once. Grid export, editing, grouping, selection, column
   gestures and header panels, and the lite chart's zoom, canvas renderer, PNG snapshots and streaming
   buffer, load on first use. The larger totals of a public bundle comparison add up every chunk, also
   those a page never requests. Most of what is left cannot move without a break: synchronous methods
   such as `exportData()` of the chart and `getState()` of the grid would have to return promises.

Each changed default needs a `lyra-v38` review entry, unchanged keyboard, selection, find and
screen-reader behaviour, and before/after measurements on the workloads above.

---

## 6. Public API consistency

An audit of the 363 tags of `38.4.0` compared names, defaults, event details and types for the same concept. Members that
mirror Web Awesome or Shoelace keep their name and default. Every change below needs a `lyra-v38` rewrite or
review entry, and none removes a feature.

### Changed directly in `39.0.0`

The first five cannot coexist with the old form. The last four can, and are removed without a deprecation
cycle as an exception to the standing policy, recorded with `direct: true`.

1. **Close veto.** `lr-sheet`, `lr-tool-approval-dialog`, `lr-tool-result-dialog`, `lr-tool-select-dialog`
   and `lr-tour` dispatch `lr-close-request { reason }` in place of `lr-request-close` / `lr-tour-end-request`.
   Dialog and drawer keep only `lr-close-request` too. Dialog, drawer, lightbox, sheet, alert and toast item lose the
   veto on `lr-hide`, which now reports `{ reason }`.
2. **Choice-control veto.** Checkbox, switch, radio, radio button, checkbox group, toggle, toggle group and chip
   dispatch `lr-change-request`, as 22 other controls do. Groups contain the event of their children.
3. **Scheduler range.** `lr-range-change` carries `Date` values with an exclusive end, as in `lr-gantt`.
4. **Approval veto.** `lr-approval-decision-request` in approval queue, tool timeline, agent workspace and
   eval run, which keeps `exampleId`. `lr-confirm-bar` and `lr-tool-approval-dialog` keep
   `lr-approve-request` and `lr-deny-request`.
5. **Table keys.** `selectedRowKeys` and `expandedRowKeys` read as arrays and accept any iterable.
6. **Input surface.** Number, native time and recurrence inputs lose password reveal and the writable `type`;
   `lr-number-input` and `lr-recurrence-input` no longer extend `LyraInput` and lose the mask and format members
   and `keypadCommit`; the recurrence input loses its whole keypad.
7. **Copy failures.** Copy buttons inside other components report only `lr-copy-error`. The editing-module
   failure of `lr-data-grid` has its own event, `lr-editing-error`.
8. **Duplicate resize events.** `lr-reposition-request` (split panel) and `lr-resize-input` (dock panel) go.
9. **Peer loaders.** Package subpaths keep the documented preload helpers and the types public properties use.

Other direct changes (1-based paging and `sourcePageNumber`, retired event aliases, `-request` proposal
renames and updated defaults) are listed in the
[upgrade guide](../../packages/lyra-ui/llms/shared/v38-to-v39-migration.md) and
[migration reference](../../packages/lyra-ui/llms/migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38).

### New name in `39.0.0`, old name deprecated until `41.0.0`

- `without-*` in place of booleans that default to `true`, including country picker `flags` and `non-modal` on `lr-sheet`.
- `readonly`, `maxlength` and `minlength` on chat composer and prompt input (`composerReadonly`, `composerMaxlength`
  and `composerMinlength` on `lr-agent-workspace`).
- `autocorrect: boolean` on the six components with `autoCorrect: string`, keeping "unset" as a state.
- `query` in search properties and event details, and one tab identifier in entity dossier and knowledge-base admin.
- `with-week-numbers`, `with-data-table`, `without-restore`, `without-copy`, `slot="error"` and `size` / `frame` / `fill-style`
  reconciliations across the affected components.
- `selectedKey` (`lr-bar-list`, `lr-chart-3d`, `lr-gantt`, `lr-waterfall-chart`), `scaleType` (`lr-lite-chart`,
  `scale` deprecated) and `intervalMs` (`lr-sequence-playback`, `autoplayInterval` deprecated); see the
  [migration reference](../../packages/lyra-ui/llms/migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38)
  for the complete alias, type and protected-member list.

Left as they are because the gain is small: `null` for "nothing selected", the `follow` default of the log
viewer, and class subpaths that differ from the tag.

---

## 7. Wheel zoom in 3D views

> **Decided 2026-12-31:** part of `39.0.0`, because it changes a default. Implemented.

Where the wheel already zooms a 3D view, it zooms towards the pointer instead of the centre: the point under the
pointer stays in place, and the view does not drift once a distance limit is reached. This covers `lr-graph` in 3D and
the `@aceshooting/lyra-3d` viewport and graph engine, whose `zoomAnchor: 'center'` option keeps the old behaviour.
Buttons and keys still zoom to the centre, and a view that leaves the wheel to the page keeps doing so. The other 3D
work follows after this release; see [the 3D roadmap](lyra-3d.md#open-work).
