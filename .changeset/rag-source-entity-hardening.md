---
'@aceshooting/lyra-ui': patch
---

Harden the RAG answer, evaluation, provenance, source and entity components.

- `lr-rag-answer`, `lr-rag-eval-dashboard`, `lr-retrieval-trace` and `lr-entity-card` bound the rows they render (500 citations, sources, metric controls, evidence rows or properties) and disclose the cut with a localized notice. The dashboard computes latest metric values in one pass.
- A JS-only `accessibleLabel` on the retrieval components now names their semantic owner without stripping its role, and a whitespace-only host `aria-label` counts as absent.
- Composed children of the answer, dashboard, claim, trace, provenance, research, path, entity card and dossier components receive the host's `.strings` overrides.
- Focus moves to a surviving control or the region when the focused claim, run, metric, slice or path node disappears.
- `lr-rag-eval-dashboard` restores its `220px` chart height when `chart-height` is removed and keeps chart activation events inside; `lr-rag-answer` lets a slotted source card's `lr-toggle` through and ignores empty assessments and non-text MIME types.
- `lr-retrieval-trace` omits stages with unplaceable timing from the evidence list; `lr-provenance-panel`, `lr-entity-chip`, `lr-entity-card` and `lr-entity-dossier` ignore non-text labels, types and confidence fields instead of coercing or throwing.
- `lr-source-card` reports string ids and an undefined `href` after attribute removal; `lr-source-list` writes item roles only while connected; `lr-path-strip` counts entries lost at the collection boundary; `lr-citation-badge` treats a blank label as absent and shows hover and press under forced colors; `lr-entity-chip` consumes held Space repeats.
- The research-progress limit notice no longer states a count that can be misleading.
- The bounded retrieval value formatter locale-formats and bounds bigints, renders unreadable entries as the invalid marker, and metadata truncation rows pair their term with an empty value.
