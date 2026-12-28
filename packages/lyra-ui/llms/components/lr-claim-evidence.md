<!-- GENERATED from llms/retrieval/lr-claim-evidence.md -->

# `lr-claim-evidence`

- **Import** `import '@aceshooting/lyra-ui/components/lr-claim-evidence.js';` (stable alias, registers tag)
- **Class** `LyraClaimEvidence`, unregistered from `@aceshooting/lyra-ui/components/retrieval/claim-evidence/claim-evidence.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `claim-trigger`: `--lr-claim-evidence-compact-gap`, `--lr-claim-evidence-compact-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-claim-evidence`

When the focused claim disappears, focus moves to the active surviving claim, or to the region when none remain. `.strings` overrides reach the composed badges and empty state.

Controlled claim-by-claim grounding audit relating `GroundedClaim[]` to complete `Citation[]`
records. Dangling citation ids are ignored rather than rendered as invented evidence.

**Properties:** `claims: GroundedClaim[] = []` and `citations: Citation[] = []` (attribute: false);
`selectedClaimId: string = ''` (attribute `selected-claim-id`, the claim marked `aria-pressed` and
`claim-selected`; the other claims show their evidence too, up to 20 citations each); `label?: string` (fallback name for
the overall claim region; omission uses the localized default and an explicit empty string clears
it; a non-empty host `aria-label` makes the host the sole overall owner, while an explicitly empty
host label stays empty on the region).
`GroundedClaim = { id, text, status, citationIds, answerRange?, confidence?, explanation? }`, with
`status: 'supported' | 'partially-supported' | 'unsupported' | 'contradicted'`. Claim confidence
is clamped to 0–1 for localized percent display. `Citation` is the shared AI citation record
(`id`, source/chunk ids, label, locator/ranges, quote, metadata).

Claims and citations are canonicalized independently by nonblank `id`. Malformed rows and later
duplicates are omitted first-wins before empty state, controlled selection, evidence lookup,
rendering, or events. An unrecognized runtime claim status renders as localized “Unknown” with
the neutral treatment instead of asserting that evidence is unsupported.

At most 500 claims render as `claim` rows; a `claims` array past that length renders a localized
`limit` notice after the list rather than mounting an unbounded number of rows. A claim shows its first
20 citations, the selected claim its first 500; when it has more, its evidence ends with a `limit` notice.
A claim that is not selected and has more than 20 also gets a "Show more" button (`evidence-toggle`), which
shows up to 500 and turns into "Show less".
Claim selection buttons share one Tab stop and move with ArrowUp/ArrowDown/Home/End; each claim's
evidence citation badges keep their own keyboard access.

- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the `claim-trigger` padding and column gap, for dense evidence lists — the
  same convention as `lr-source-card`'s/`lr-entity-card`'s `size`. Purely a density knob: each
  claim's border and background stay. `m` (the default) and larger keep the full claim-trigger
  padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps each claim's bordered, filled box;
  `'plain'` removes the border, background, and corner radius from every `claim` row, so claims
  nested inside an already-bordered container don't double the frame. `claim-trigger` keeps its
  padding and gap under `plain`, so the dense `size` tiers still tighten it.

**Events:** `lr-claim-select` (`{ claim }`), `lr-citation-select` (`{ citation }`) and
`lr-citation-open` (`{ citation }`). A nested `lr-citation-badge`'s activation and its distinct
`lr-citation-open` (double-click, or Space) are contained and translated to these two events, each
carrying the complete citation record.

**CSS parts:** `base`, `list`, `claim`, `claim-selected`, `claim-trigger`, `status`, `claim-text`,
`confidence`, `explanation`, `evidence`, `limit` (localized notice shown when `claims` exceeds the
500-claim render ceiling, or a claim has more citations than it shows), `evidence-toggle`, `empty`.

**Themeable custom properties:** `--lr-claim-evidence-compact-padding` (default
`var(--lr-space-xs)`) — `[part='claim-trigger']`'s padding while `size` is `s` or smaller;
`--lr-claim-evidence-compact-gap` (default `var(--lr-space-xs)`) — the gap between
`[part='claim-trigger']`'s columns at that size. Both apply only in the dense tier.
Otherwise shared tokens only.

Selection is controlled: activation emits the complete claim but does not assign
`selectedClaimId`. Evidence preserves `citations` order and silently skips dangling ids.
**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-claim-evidence.js";
```
