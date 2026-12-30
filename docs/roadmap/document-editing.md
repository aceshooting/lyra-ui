# Native document editing

Status: `<lr-docx-editor>` is a public experimental editor in the optional `@aceshooting/lyra-docs`
companion, built on an engine derived from `@docx-editor.dev/core@2.46.0`. `1.0.0`, with full DOCX
qualification, comes after Lyra UI `39.0.0`. An experimental spreadsheet editor (`<lr-xlsx-editor>`) is
implemented in the same package for [39.0.0](v39-major.md#3-interactive-spreadsheet-editing-and-conditional-viewer-consolidation),
pending Excel round-trip verification.
All file viewers, including the lightweight, read-only `lr-docx-viewer`, stay in `@aceshooting/lyra-ui`.

The [package README](../../packages/lyra-docs/README.md) describes what the editor does today and its limits;
the [qualification record](document-editing-feasibility.md) holds the engine decision, measurements and
remaining qualification. Passing checks establish only the behaviors and corpus cases they exercise.

## Current state (lyra-docs 0.11.0)

| Phase | State |
|---|---|
| 0 Feasibility | Engine selected. Expand real-document, IME and memory coverage |
| 1 Lifecycle contract | Chromium lifecycle probe in place. Investigate residual heap growth and measure other engines |
| 2 Basic rich text | Implemented and tested for exercised cases; broader keyboard shortcuts, clipboard, IME and assistive-technology qualification open |
| 3 DOCX load/edit/save | Local and bounded URL loading, byte export, save receipts, tables, narrow image tools and Word cached-value charts done; broad image/table fidelity, native gesture policy alignment and Word/LibreOffice round trips open |
| 4 Pagination, fidelity | Engine paginates and supports page-break, embedded fonts and cached-value charts; page-setup API (size/margins/orientation), headers/footers and qualification open |
| 5 Agent operations | Outline, document checks, revision-scoped queries, fragment reads, annotations, atomic `applyEdits()` (formatting and `move-blocks`) and `previewEdits()` with review and confirmation controls shipped; prose insert/replace edit steps and agent workflow benchmarks open |
| 6 Review | Comments, replies, resolve/delete, tracking mode and bounded accept/reject shipped; accepted/original/markup view toggles and Word interoperability qualification open |
| 7 Collaboration | Post-1.0 (not implemented) |
| 8 Export, final qualification | Post-1.0 for server PDF/HTML/Markdown export; `1.0.0` focuses on qualified single-user and agent DOCX editing |

## Objective and boundaries

Provide a native Lyra editing experience with Lit controls, design tokens, localization and a
compact API for applications and agents. Progress from basic editing to DOCX fidelity, review
and collaboration through independently qualified increments. Preserve existing library features
and keep document-engine, font, WASM and collaboration costs outside ordinary component imports.

## Package boundary

`@aceshooting/lyra-docs` is an independently versioned companion in the Lyra monorepo, following
the optional-package model of `@aceshooting/lyra-flags`. It is for editors; it does not relocate,
replace or add dependencies to the file viewers in `@aceshooting/lyra-ui`. Applications that only
view files continue to install and import Lyra UI as before.

Moving read-only viewers into this package is
[conditional](v39-major.md#conditional-read-only-document-viewer-consolidation) on size, dependency and
parity gates; no viewer has moved.

Each format gets its own entry point and separately qualified engine: DOCX, and spreadsheets as an
experimental second format. Presentation and PDF editing are not implied. Importing one format must not
load engines for other formats, and an engine must load only when needed.

The companion reuses Lyra's public controls, tokens, localization and accessibility utilities.
The companion builds the Apache-2.0 framework-independent core from a pinned source
archive, without importing its React/Vue application. The derivative of
`@docx-editor.dev/core@2.46.0` is included in the package and loaded when a document
opens. Reviewed semantic feature boundaries defer table, note, drawing, control,
comment, TOC and rich-paste implementations until needed. Exact source, dependency,
patch and generated-input inventories bind the maintainer build; consumers do not
fetch source or install an engine peer. Lyra owns the public component, Lit interface,
supported commands, lifecycle, accessibility, theming and integration contract.
Commands await required modules and revalidate document and selection ownership
before their synchronous transaction.
Copying isolated parser/layout files is not automatically a smaller solution: those modules share
document identity, styles, resources, transactions and serialization invariants.

The referenced core uses Apache-2.0; review, the higher-level Office.js-compatible API and PDF
packages have separate license terms. Verify each exact dependency and asset before reuse, retain
required notices, and preserve Lyra's free, MIT-licensed public surface. Proprietary implementation
is not a source for independent features. Later capabilities need suitable open-source dependencies
or original implementations; a commercial integration, if offered, must be separate and optional.

## Ideas to retain and improvements to prove

| Idea already present upstream | Direction for Lyra |
|---|---|
| A canonical OOXML model preserves untouched and unsupported package content | Keep document data separate from the editing DOM; qualify load/edit/save/reopen fidelity |
| Transactions, typed commands and queries, revision-based change events | Expose a small stable Lyra vocabulary; return only requested context to agents and serialize on explicit save |
| Incremental layout and viewport-aware page rendering | Reuse proven behavior; measure local-edit latency, pagination work and memory before claiming improvements |
| Shared chunks, optional modules and lazy font resolution | Require independent entry points, on-demand assets and no editor-engine cost for non-editor consumers |
| Bounded parsing and resource handling | Apply Lyra's fetch limits and cancellation, then bound ZIP expansion, images, XML and layout work |

Reuse existing Lyra controls, menus, overlays, trees, upload controls and review surfaces. Introduce
new primitives only when an existing supported composition cannot express the behavior. Smaller
CSS profiles, worker offloading, fewer copied buffers and reduced engine profiles are measurement
candidates, not established performance wins. A smaller implementation must retain the same
advertised fidelity, keyboard behavior and input correctness.

## Delivery sequence

Each phase requires its own public contract, focused documentation, examples and verification.
Accessibility, localization, RTL, disposal and all supported browser engines apply from the first
interactive increment. Later phases do not postpone those requirements.

### 0. Feasibility and engine decision

- [ ] (Partial: browser-tested; IME and assistive technology unqualified.) Qualify mounting, selection, caret, native IME/composition and toolbar focus in a Lit
  composition. The implemented light-DOM surface passes browser checks for typing, selection,
  toolbar focus and formatting. Shadow-DOM mounts are explicitly refused; this does not qualify
  native input methods or complete keyboard and assistive-technology behavior. Do not patch browser
  globals.
- [ ] Expand the representative DOCX corpus to include unsupported content, malformed packages,
  RTL, larger documents and Word and LibreOffice round trips. Track rendering and edit fidelity
  separately from preservation of opaque parts.
- [ ] Qualify font and loading budgets and repeat timing and memory checks across browsers.
  The [measurements](document-editing-feasibility.md#bundle-and-performance-observations)
  include emitted assets, open, save, reopen and typing on a 2,000-paragraph fixture.

Exit: a documented engine/DOM/packaging decision, license inventory and reproducible baseline.
Stop or narrow the proposal if supported integration or preservation cannot be demonstrated.

### 1. Shared document and lifecycle contract

- [ ] Investigate late heap drift in the [Chromium lifecycle probe](document-editing-feasibility.md#repeated-open-save-and-disconnect).
  Verify cleanup in other engines and account for native memory and larger embedded assets.

Exit: lifecycle and public API tests pass, with no engine import or initialization for non-users.

### 2. Basic rich-text editing

- [ ] (Implemented; qualification partial, synthetic cases only.) Expand qualification of paragraph styles, headings, bold/italic/underline, links, lists,
  alignment and selections through editing, undo/redo, save/reopen and browser interaction. The API validates style
  membership and safe links; links allow HTTP(S) without credentials, `mailto:` and fragment-only
  targets. Replace-one is a single undoable edit; replace-all is not supported.
- [ ] (Implemented and tested for the exercised cases; mixed-value, stale-match and typing-does-not-search checks exist in `packages/lyra-docs/scripts/browser-test.mjs`. Left open pending broader input.) Verify formatting-value semantics and on-demand catalogs/search, including mixed or
  unavailable values, stale match refusal, result/context bounds, and that typing does not trigger
  catalog reads or searches. Color reads as `null`; see the
  [formatting-values note](../../packages/lyra-docs/README.md#custom-element).
- [ ] (Partial: Alt+F10, Ctrl/Command+K and Ctrl/Command+F exist; clipboard handling is the engine's native behavior and unqualified.) Add editing shortcuts beyond toolbar access and clipboard handling; qualify the implemented
  find/replace controls, localized feedback across input methods, and authored document styling
  independently from the surrounding Lyra look.
- [ ] (Partial: narrow RTL, 320px, axe and read-only checks exist; IME, touch selection and text zoom are unqualified.) Verify keyboard-only use, IME/composition, Unicode, mixed-direction text, text zoom, touch
  selection, accessible names and read-only mode. Document supported input/output formats.

Exit: a useful editor with reliable history and input behavior. Share the chosen model with later
DOCX work; do not create a second rich-text engine solely to discard it in the next phase.

### 3. DOCX loading, editing and saving

- [ ] (Partial: styles, links, lists, narrow image tools and table formatting such as header row, shading, borders and width are implemented and tested; bookmarks, broad images and broad tables are not.) Support and qualify common paragraph/run styles, hyperlinks/bookmarks, numbered lists, and
  embedded images for rendering and editing, along with broader table behavior. Paragraph style,
  alignment/list, font, color and link actions plus bounded find/replace-one have focused browser
  and synthetic OOXML evidence. The selected-image increment adds resizing, title/description,
  and deletion for a narrow plain unstyled body inline raster picture shape, with separate
  contextual dialogs, keyboard-accessible Previous/Next image navigation, original selection
  intent, and unchanged-request no-ops. Hidden content, enabled locks, transforms, other stories and ambiguous structures are refused; neither
  snapshot context nor enabled availability proves eligibility. Broad image rendering/editing,
  native image handles and paste, broad table rendering, and external round-trip
  qualification remain open. One local PNG, JPEG or single-frame GIF can be inserted or replaced through a
  bounded picker; insertion into broader imported documents, floating images, clipboard/drop and remote
  sources remain open. See the [exact image action scope](../../packages/lyra-docs/README.md#selected-existing-image-actions).
- [ ] (Partial: `inspectDocument()` reports counts per capability with preserve/render/edit marked unverified; no matrix.) Establish a preservation/rendering/editing capability matrix for relationships, media,
  extensions and unknown OOXML parts. Selected opaque parts survive the current synthetic edit,
  save and reopen fixture; this does not prove general part preservation or usability.
- [ ] Verify Word round trips and extend the [LibreOffice checks](document-editing-feasibility.md#libreoffice-round-trips)
  beyond the three synthetic text, formatting and table fixtures. Check for removed parts after
  each external save.

Exit: supported edits survive round trips; unsupported content is preserved or explicitly refused.
Do not route editing through the existing viewer's lossy semantic HTML conversion.

### 4. Pagination and advanced Word fidelity

- [ ] (Not implemented as an API; the engine paginates and a page-break action exists.) Add page sizes, margins, orientation, page/section breaks, zoom and incremental pagination;
  keep rendered page count bounded by the viewport and a measured overscan budget.
- [ ] (Partial: embedded fonts load through the browser font loader under a private alias; no offline font configuration or substitution diagnostics.) Introduce lazy font resolution, offline asset configuration, font substitution diagnostics
  and stable editing/history while fonts arrive. Qualify shaping, CJK, RTL and mixed scripts.
- [ ] (Not implemented as qualified capability groups.) Extend styles, nested/merged tables, headers/footers, footnotes/endnotes, page numbers,
  fields, contents lists and content controls in separately tested capability groups.
- [ ] (Partial: Word bar, column, line and area charts paint from cached values; other kinds keep placeholders; no published preserve/render/edit limits.) Evaluate wrapping/anchored images, shapes, text boxes, equations, charts and diagrams.
  Publish explicit preserve/render/edit limits for each; do not claim full Word equivalence.

Exit: corpus-backed fidelity results and bounded layout work, including large-document editing.

### 5. Agent-friendly document operations

- [ ] (Partial: `outline()`, `inspectDocument()` and revision-scoped identifiers with `expectedRevision` guards exist, with bounded `readFragment()` reads and `selectionBlock()`.) Expose compact outlines, selected ranges and requested document fragments with stable
  addresses and revisions; avoid requiring complete document XML or engine snapshots in prompts.
- [ ] (Partial: `applyEdits()` runs atomic formatting batches and block moves with one undo, and `previewEdits()` returns the
  changes without applying them; prose insert/replace steps do not exist.) Add typed, bounded prose edits with validation
  and revision/conflict checks. Report unsupported or partial operations explicitly and avoid duplicate
  application on retry.
- [ ] (Partial: previews feed `lr-change-review` and `lr-confirm-bar`; evidence and citation controls are not connected.)
  Compose existing evidence and citation controls for proposed edits.
  Keep model calls, credentials, business policy and approval authority in the host application.
- [ ] (Not implemented.) Measure task-context tokens and operation payloads for representative agent workflows;
  publish granular references, examples and error contracts without exposing private engine types.

Exit: reproducible agent tasks make targeted, reviewable changes with recoverable failures and a
measured context budget. Core editing commands do not require an Office.js-compatible product.

### 6. Review and tracked changes

- [ ] (Partial: comments, replies and resolve/reopen/delete are implemented and browser-tested via `packages/lyra-docs/scripts/review-browser.mjs`; anchor maintenance and Lyra review-component reuse are not qualified.) Define comment threads, anchored annotations, author identity and resolved states; maintain
  anchors through edits and undo, and reuse existing Lyra review components where practical.
- [ ] (Partial: tracking mode and accept/reject for unnested insert/delete wrappers in one body paragraph; formatting, move and paragraph-mark revisions are read-only; no accepted/original/markup views.) Specify insertion/deletion/format revision handling, accepted/original/markup views and
  accept/reject operations, including DOCX interoperability.
- [ ] (Partial: the Apache-2.0 engine is used; no independent review implementation.) Select an appropriately licensed implementation or build independently from public standards;
  do not copy proprietary review code or imply that preserving revisions means editing them works.
- [ ] (Not implemented; overlapping and ambiguous revisions are refused as read-only.) Qualify overlapping revisions, deleted anchors, permissions supplied by the host, accessible
  review navigation and large review histories.

Exit: review actions and serialization preserve authorship and supported revision semantics.

### 7. Collaboration, persistence and history

- [ ] (Not implemented.) Define optional transport/provider adapters and document identity, version and conflict
  contracts. Keep servers, authentication, authorization and storage outside the UI library.
- [ ] (Not implemented.) Add presence, remote cursors/selections and concurrent edits with a qualified shared model;
  distinguish these from comments and tracked changes.
- [ ] (Not implemented.) Verify per-user undo, reconnect, offline recovery, operation ordering, schema compatibility
  and conflicts involving tables, media, sections and review state.
- [ ] (Not implemented.) Provide host-controlled autosave, checkpoints and version comparison through supported hooks;
  measure bandwidth, retained history and memory under multi-user workloads.

Exit: documented convergence/recovery guarantees and limits; collaboration remains optional.

### 8. Export, integrations and final qualification

- [ ] (Not implemented.) Evaluate accessible HTML, plain text, Markdown, PDF and print as independent outputs. Preserve
  links, resources and layout where promised; disclose lossy conversions and server-only requirements.
- [ ] (Not implemented.) Qualify licensed export backends separately, with cancellation, progress and bounded resources.
  Add application file/storage adapters without embedding service credentials or provider policy.
- [ ] (Partial: 320px, RTL and axe checks exist for the exercised views; no assistive-technology review.) Complete responsive desktop/mobile compositions, localization and RTL coverage, keyboard and
  assistive-technology review, three-engine tests, hostile-input tests and lifecycle checks.
- [ ] (Not implemented.) Publish the supported feature matrix, granular imports, size/performance evidence, migration
  guidance and agent skill references. Demonstrate only qualified capabilities on the website.

Exit: each released increment satisfies the library's
[release gates](../agents/ci-and-gates.md#release-integrity). Unfinished capabilities stay explicitly
planned; completing one phase does not imply completion of the entire editor program.
