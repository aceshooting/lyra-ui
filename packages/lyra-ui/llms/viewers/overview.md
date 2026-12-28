Viewer loading contract: `lr-archive-viewer`, `lr-calendar-viewer`, `lr-contact-viewer`,
`lr-csv-viewer`, `lr-dataset-viewer`, `lr-diagram-viewer`, `lr-document-viewer`, `lr-docx-viewer`, `lr-ebook-viewer`,
`lr-email-viewer`, `lr-html-viewer`, `lr-notebook-viewer`, `lr-openapi-viewer`, `lr-pdf-viewer`,
`lr-pptx-viewer`, `lr-spreadsheet-viewer`, `lr-svg-viewer`, and `lr-xml-viewer` use one shared
visible `[part="spinner"]` treatment. Under forced colors its moving segment keeps a distinct
system colour from the track. Its localized label is ordinary readable text (including without
CSS), its decorative ring stops under reduced motion, and `[part="base"]` (`[part="body"]` for
`lr-document-viewer`) exposes explicit `aria-busy="true"|"false"` while transition announcements
remain in the shared document-level sink.
That shared ring uses `--lr-duration-ambient` with `--lr-easing-linear`; reduced motion stops the
ring rather than merely shortening the animation.

Viewer naming: a non-empty host `aria-label` attribute names the host, which takes the viewer role
through `ElementInternals` while the shadow owner drops its own role and name. A name the host
cannot expose itself, such as a programmatically assigned `accessibleLabel` property, names the
shadow owner instead, which then keeps its role.

Viewer search events use `detail: { query, matchCount, matchCountExact, activeIndex }`.
`matchCountExact: false` means the retained `matchCount` is a known lower bound, never an exact
total. All model-backed viewer searches accept at most 4,096 query code units and scan/validate at
most 4,000,000 code units per pass. CSV, dataset, spreadsheet, and DOCX retain 1,000 matches; PDF,
PPTX, ebook, and XML retain 10,000. PDF additionally inspects at most 1,000 pages and 1,000,000
corpus code units, while ebook inspects at most 1,000 spine items. Any ceiling that prevents a
complete scan makes `matchCountExact` false.

Viewers built on the shared DOM-text target index at most 1,000,000 UTF-16 code units / 20,000 text
nodes per content generation, accept text-quote fields up to 4,096 code units, retain 10,000
matches, paint at most 200 live search ranges, and reuse the occurrence index across navigation and
host-highlight painting. Shared highlight admission retains at most 10,000 unique nonempty records
after inspecting at most 10,001 input records. Capped renderers select at most 1,000 candidates from
that immutable snapshot and paint at most 100 host highlights; an `activeHighlightId` anywhere in
the snapshot is placed first and preserved inside both rendering ceilings. DOCX, Markdown, PDF,
ebook, SVG, and XML use these candidate/paint semantics; the CSV, dataset and spreadsheet viewers
paint `cell-range` highlights from the same 1,000-candidate window.

All DOMPurify-backed passive-markup profiles strip `part` and `exportparts` from embedded content.
Untrusted documents therefore cannot impersonate a viewer's public CSS parts; ordinary passive
content and `data-*` metadata remain intact.
