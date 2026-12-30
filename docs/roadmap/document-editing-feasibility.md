# Document editing implementation and qualification

This record holds the engine decision, licences, measurements and remaining qualification of
`<lr-docx-editor>`; it is not a claim of general DOCX compatibility. The
[package README](../../packages/lyra-docs/README.md) is the reference for behavior and limits, and the
[document editing roadmap](document-editing.md) tracks the open phases.

## Current decision and boundary

`@aceshooting/lyra-docs` contains the experimental `<lr-docx-editor>` component and a session API.
The internal runtime engine derives from pinned Apache-2.0 source for
`@docx-editor.dev/core@2.46.0`, with semantic features prepared on demand.
The package ships the generated engine; consumers install no engine peer. Lyra owns the public Lit surface, native controls, admission checks,
lifecycle, and host persistence contract. The engine's framework adapters and any Pro-only packages
are not included. Existing viewers, including `<lr-docx-viewer>`, remain in `@aceshooting/lyra-ui`.

The selected mount uses connected, empty light DOM; shadow DOM mounts fail closed. Saving returns bytes
and a revision receipt; the host persists those bytes and acknowledges the same receipt to clear dirty
state. Replace-all is omitted because the pinned core does not offer the required atomic, single-undo
operation. Catalog and search work is demand-driven, never per keystroke. The engine uses the immutable
source and reviewed patches identified by the package engine-source lock; licence texts and attribution
are in [`packages/lyra-docs/THIRD_PARTY_NOTICES.md`](../../packages/lyra-docs/THIRD_PARTY_NOTICES.md).

## Feasibility prototype

A separate Lit prototype (public core `2.24.0`, Lit `3.3.3`) chose the engine direction; it does not
qualify the current component. Three approaches were compared:

| Approach | Benefit | Cost and limitation |
| --- | --- | --- |
| Complete public DOCX core | One canonical model for editing, layout and package preservation | Substantial optional dependency requiring asset, browser and fidelity qualification |
| Selected core subpaths or copied modules | Public subpaths may omit unrelated modules | Editing still needs a coherent model, layout and serializer; copying transfers maintenance to Lyra without a demonstrated size advantage |
| Independent ProseMirror editor | Maintained foundation for schema-defined rich text and transactions | HTML/JSON editing is a different contract; preserving DOCX parts, relationships and Word layout would become separate work |

Findings that still shape the design:

- A stable light-DOM mount passed typing, selection, formatting, undo/redo, save/reopen and
  two-instance checks in Chromium, Firefox and WebKit; a shadow-DOM mount failed in Firefox
  (typed text saved in reverse order, range selection did not reach the command), so shadow mounts
  are refused. No browser global is patched.
- A declared engine command name did not establish availability (`replaceMatch` reported
  `unsupported`); availability is always read, never assumed. Detach/reattach recreates the session,
  so undo history and caret do not survive it.
- Seven synthetic documents round-tripped with protected payload hashes, relationships, text and
  namespace bindings preserved; modeled XML is normalized, so ZIP byte equality is not the fidelity
  criterion. Eight malformed containers were refused by a separate bounded preflight, not by the
  engine. This small set does not establish general preservation or Word/LibreOffice interoperability.
- Prototype build-artifact sizes, single-run timings and retained-memory samples were inconclusive
  and are superseded by the current figures below; none is a performance claim.

## Dependency and asset boundaries

The wrapper's MIT license does not relicense dependencies or optional assets. The current package
ships the exact dependency notices linked above; the exploratory inventory below records terms to
check if additional assets or features are introduced.

| Material considered | Published terms | Scope |
| --- | --- | --- |
| Public core and i18n | Apache-2.0 | Internal engine derivative and engine strings |
| HarfBuzz glue and WASM | MIT glue; supplied HarfBuzz Old MIT text for WASM | Separate shaping asset, requested only where needed |
| Optional font loader | Apache-2.0 code | Does not grant a blanket license for font binaries |
| Carlito, Caladea, Liberation and optional Noto CJK fonts | SIL OFL-1.1 | Possible substitutions with their own notices and modification terms; not bundled in this increment |
| TeX Gyre Adventor fonts | GUST Font License / LPPL-1.3c-or-later | Possible optional assets with separate redistribution duties; not bundled in this increment |
| Pro, Office.js-compatible editor API and DOCX-to-PDF packages | `LicenseRef-EigenPal-Pro-Evaluation-1.0` (EigenPal Pro License) | Excluded from the free implementation |

See the pinned [core license](https://github.com/eigenpal/docx-editor/blob/7267e125c0b7ddede8c6bc51cd8634bd0108aae7/packages/core/LICENSE),
[font package scope](https://github.com/eigenpal/docx-editor/blob/7267e125c0b7ddede8c6bc51cd8634bd0108aae7/packages/fonts/LICENSE)
and [Pro terms](https://github.com/eigenpal/docx-editor/blob/7267e125c0b7ddede8c6bc51cd8634bd0108aae7/packages/pro/LICENSE.md).
Preserving an existing revision is not tracked-change authoring, and public interfaces for review,
collaboration or export do not establish a free implementation of those capabilities.

## Browser evidence

The browser scripts (`packages/lyra-docs/scripts/*-browser.mjs`) run in Chromium, Firefox and WebKit.
Native engine insertion and resize gestures bypass the Lyra table commands and have no public
veto hook; their gesture policy remains a production gate.

These checks do not qualify every user input method, document feature, or external application.
The categories below keep content preservation separate from what renders and what users can edit.

| Area | What current evidence establishes | What it does not establish |
| --- | --- | --- |
| Preserve | In the synthetic representative fixture, selected opaque parts (`custom/payload.bin`, `customXml/item1.xml`, and an image payload) retain their original hashes through edit, save, and reopen. Selected text, numbering, list, and tested simple-table structures remain in the saved output. | General preservation of arbitrary OPC extensions, all relationships or unsupported OOXML, arbitrary tables, or round trips through Word and LibreOffice. |
| Render | The public core mounts and renders its paginated editing surface in all three tested engines. Tests verify text, narrow allocation, and theme/locale updates. | Simple-table command and saved-output checks do not establish table layout fidelity. Word-equivalent page layout, fonts and shaping, image rendering, or broad document fidelity remain unqualified. |
| Edit | Native Unicode text entry, selection, the original five toolbar commands, expanded parameterized editing/search actions, and bounded Lyra simple-table API/toolbar actions pass focused browser increments and associated synthetic OOXML checks. | Broader real-document coverage, clipboard, advanced/merged/nested tables, native insertion/resize gesture policy, review or tracked changes beyond the bounded actions in the README, or collaboration. Replace-all is intentionally omitted. |
| Refuse | Bounded preflight rejects malformed XML, DTDs, unsupported relationships, external resources, ZIP64/encrypted input, unsupported image formats, and resource-limit violations before engine open. Safe HTTP(S) (without credentials), `mailto:`, and fragment-only hyperlinks are allowed. | Safety of arbitrary document content or every behavior of the external engine outside this bounded admission path. |

The admission limits are in the [package README](../../packages/lyra-docs/README.md#input-and-format-limits).

## Bundle and performance observations

These are single-run diagnostic observations of an early increment on synthetic documents, not
guarantees, release budgets or comparisons. The enforced package budgets are in the executable budget
configuration.

One run used the production browser build with Chromium 153.0.8010.12, Node 22.23.2, and a 2,000-paragraph,
218,577-byte stored DOCX fixture with every tenth paragraph RTL. Fresh blank
open took 285.5 ms; fresh large-document open took 1,868.9 ms; save took
111.8 ms and produced 32,238 bytes; warm reopen took 1,602.8 ms. Across 20
input-to-two-animation-frame samples, median was 128.1 ms and p95 was 146.3 ms
(range 116.8–178.1 ms). Opening includes engine loading, layout and two
animation frames. Input timing runs from `beforeinput` through two animation
frames in the page. The host exposed 60 logical CPUs with affinity to CPUs
0–59 and no cgroup CPU quota. Browser and OS caches may be warm.

A separate simple-table diagnostic used Node 22.23.2, Chromium 153.0.8010.12 and an Intel
Core i7-7820X Linux host with 16 visible CPUs. In 20 samples, paragraph typing measured from
`beforeinput` through two post-commit frames had an 87.1 ms median and 105.1 ms p95; typing in a
380-cell table measured 82.2 ms median and 95.2 ms p95. Ten row insertions taking a 19-by-20 table
to 20-by-20 measured 66.6 ms median and 105.5 ms p95; each insertion was followed by a separately
timed undo. One thousand advisory table reads took 2.9 ms without changing the document revision.
Cold engine-index work is not bounded by the advisory-read timing.

## Repeated open, save and disconnect

After a workspace build, run `pnpm --filter @aceshooting/lyra-docs test:memory`. Each of three
fresh Chromium processes opens the same 2,000-paragraph document in a new editor, saves,
disconnects and forces garbage collection 39 times. The probe checks the saved text and
tracks the editor, mount, pages and input and output buffers through weak references.

With Chromium 160.0.8195.19 on Linux, the median pairwise slope of post-collection JavaScript
heap size fell from 313–317 kB per cycle over cycles 4–15 to 5–8 kB over cycles 16–27 and
5–7 kB over cycles 28–39. DOM node, listener and backing storage counts had zero slope in
each window. None of the tracked objects survived the final collection.

For a separate diagnostic run, append `--heap-breakdown`. In all three processes V8 code
objects grew by about 2 MB between cycles eight and nine, close to the heap increase in
that interval. Taking snapshots affects the measurements. The smaller late drift remains
unexplained. This probe cannot establish total process memory or account for native
allocations. The fixture started no dedicated workers and requested no fonts or WebAssembly.

## LibreOffice round trips

With LibreOffice on the path, run `pnpm --filter @aceshooting/lyra-docs test:libreoffice`
after a workspace build. Each synthetic edit passes through two Writer saves and fresh
editor sessions. LibreOffice 26.2.7.3 preserved the tested Unicode replacement and hyperlink,
paragraph formatting and deletion of a table's middle row. Writer removed the custom XML
and opaque binary parts in all three fixtures. It kept the referenced raster and removed
the two unused copies. The initial editor save after Writer normalized XML. A repeat
editor save preserved every decompressed part byte for byte.

These results distinguish editor saves from changes made by an external writer. They
cover the listed edits and assets only. Word interoperability and broader visual
fidelity still need independent checks.

## Qualification still required

- Human testing of native IME/composition, assistive technology, touch selection, and keyboard
  navigation beyond the checked toolbar path.
- Qualification of public component properties, events, lifecycle and framework bindings with
  supported consumer frameworks, plus design-token variants, reduced motion, RTL and hostile-host
  CSS. Checked theme and locale changes do not cover every combination.
- A capability matrix with separate preserve, render, and edit results for a representative real
  document corpus, including fonts, RTL, unsupported parts, and larger documents.
- Word round trips and wider LibreOffice coverage across document formats, fonts and review states.
- Explain residual heap growth and repeat lifecycle measurements with other browsers, larger assets
  and native memory counters.
- Broader text/layout qualification, arbitrary and advanced table coverage (including native
  insertion/resize gesture policy), image rendering/editing, accessibility, and editing
  qualification before adding further capabilities to the supported contract.

The package is public with a bounded experimental contract while these items are open. The browser
suite and resource limits are evidence for the current slice only; they do not complete feasibility,
DOCX fidelity, or broader product qualification.
