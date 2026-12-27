<!-- GENERATED from llms/retrieval/lr-grounding-summary.md -->

# `lr-grounding-summary`

- **Import** `import '@aceshooting/lyra-ui/components/lr-grounding-summary.js';` (stable alias, registers tag)
- **Class** `LyraGroundingSummary`, unregistered from `@aceshooting/lyra-ui/components/retrieval/grounding-summary/grounding-summary.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 19 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-grounding-summary`

Claim-level grounding scorecard for one generated answer: supported/unsupported claim counts,
citation coverage, optional confidence, warnings, and evidence citations linking back to their exact
spans. Consumes `GroundingAssessment` from `@aceshooting/lyra-ui/ai` directly. Pure projection +
event conduit — never fetches or computes an assessment. Composes `lr-stat` for every numeric display
and `lr-citation-badge` for each evidence entry.

**Properties:**

- `assessment: GroundingAssessment | null = null` (attribute: false) — **`GroundingAssessment`,
  imported from `@aceshooting/lyra-ui/ai`**: `{ supportedClaims: number;
unsupportedClaims: number; coverage: number; confidence?: number; warnings?: string[];
claims?: GroundedClaim[] }`, where `coverage` and `confidence` are 0–1 fractions (a non-finite
  `confidence` omits its stat). `null` renders
  the empty state
- `citations: Citation[] = []` (attribute: false) — **`Citation` from `@aceshooting/lyra-ui/ai`**:
  `{ id: string; chunkId?: string; sourceId?: string; span?: { start: number; end: number };
label?: string; quote?: string }` (`quote` is forwarded to the composed claim evidence). Independent of `assessment`; empty omits the whole evidence section. Each entry
  renders as an `lr-citation-badge` whose `index` is its 1-based position and whose `source-id` is
  `citation.sourceId ?? ''`; the visible label and span are not repeated in the badge's preview. A
  `span` that is `null` or not a `{ start, end }` pair of finite numbers is treated as absent — the
  citation stays in the list.
  Evidence badges share one Tab stop; ArrowUp/ArrowDown/Home/End move among them. A focused badge
  still activates and opens its preview with its existing keys. Assign a new array to update; mutating an array and assigning it again does not.
- `thresholds: LyraScoreThresholds = { high: 0.8, medium: 0.5 }` (attribute: false) —
  readonly `LyraScoreThresholds { high: number; medium: number }`, with both
  0–1 fractions,
  applied to both `coverage` and `confidence`: `>= high` → `success` tone, `>= medium` → `warning`,
  below → `danger`
- `label?: string` — fallback name for the stable group, using localized
  `groundingSummaryLabel` when omitted. A non-empty host `aria-label` makes the host the sole overall
  owner (the group omits its duplicate role/name); an explicitly empty host label stays empty
- `withoutClaims: boolean = false` (attribute `without-claims`, reflected) — omits the
  `assessment.claims` detail that otherwise renders through `lr-claim-evidence`, keeping the
  aggregate scorecard only.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — shared semantic heading
  level used by both warnings and evidence sections; `'none'` keeps the visual text without
  exposing a heading role, and invalid untyped values fall back to level 3

Direct citations and `assessment.claims` are keyed independently by nonblank `id` before counts,
rendering, or events. Usable display fields are captured once while emitted selected claim/citation
objects retain their original identity. Malformed rows and later duplicate ids are omitted; the
first valid occurrence wins.

At most 500 citations render as `evidence-item` rows; a `citations` array past that length still
reports its true count in `evidence-count` but renders a localized `limit` notice after the list
rather than mounting an unbounded number of rows. The full citation set is still forwarded to the
composed `lr-claim-evidence` for claim-to-citation lookup, which applies its own render cap: a claim
shows its first 20 citations and their quotes, the claim activated last is selected and shows up to 500.
The selection follows the claim's `id`: a new order or a longer text keeps it. It ends when the
summary disconnects or the claim is hidden or removed. Clearing and restoring the assessment
before the next render also clears selection.
Warnings follow the same 500-item budget: `warnings-count` reports every warning and a localized
`warnings-limit` note (`groundingSummaryWarningsLimit`) follows a capped `warnings-list`.

`thresholds` is read only through own data properties: an accessor-backed, throwing or revoked-proxy
object falls back to the default tiers instead of failing the render. Composed `lr-stat`,
`lr-citation-badge`, `lr-claim-evidence` and `lr-empty` children receive this component's
`.strings` overrides. When an update removes the focused evidence badge or claims detail (removed
citations, `without-claims`, a cleared `assessment`), focus moves to the same or nearest remaining
badge, else to the programmatically focusable `base`; focus that already moved elsewhere stays put.

**Events:** `lr-citation-select` (`detail: CitationSelectEventDetail` from
`@aceshooting/lyra-ui/ai` = `{ citation: Citation }`) — emitted when an evidence badge is activated
— and `lr-citation-open` (same detail) when its full-preview affordance is triggered (double-click,
or Space), including from a nested claim's badge. The inner `lr-citation-badge`'s generic
`lr-citation-activate`/`lr-citation-open` are stopped at this composition boundary; these richer
events exist because a bare `sourceId`/`index` pair cannot identify the exact evidence span. The
summary emits `lr-claim-select` (`detail: { claim }`) when a claim is activated.

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base` (the `role="group"` root unless a non-empty host label owns the component),
`stats` (the claim-count/coverage/confidence `lr-stat`
row), `warnings` (omitted when there are none), `warnings-heading`, `warnings-count`,
`warnings-list` (a `<ul>`), `warning` (one `<li>`), `evidence` (omitted when `citations` is empty),
`evidence-heading` (a real `h1`–`h6`, or a `<span>` under `heading-level="none"`), `evidence-count`, `evidence-list` (a `<ul role="list">` so
its semantics survive list-style resets),
`evidence-item` (one `<li>` containing a badge + always-visible label/span text),
`evidence-label` (omitted when `Citation.label` is unset), `evidence-span` (the formatted
`Citation.span` range, omitted when unset), `limit` (localized notice shown when `citations` exceeds
the 500-citation render ceiling), `warnings-limit` (localized notice shown when warnings exceed the
500-item render ceiling), `claims` (the claim/evidence region), `empty`
(shown when `assessment` is `null`).

**Themeable custom properties:** shared tokens only.

**Optional peer deps:** none.

---
