<!-- GENERATED from llms/data/lr-word-cloud.md -->

# `lr-word-cloud`

- **Import** `import '@aceshooting/lyra-ui/components/lr-word-cloud.js';` (stable alias, registers tag)
- **Class** `LyraWordCloud`, unregistered from `@aceshooting/lyra-ui/components/data/word-cloud/word-cloud.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 14 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-word-cloud`

Dependency-free SVG word/tag cloud. First-party invention (no Web Awesome equivalent). Lays words
out via an outward Archimedean-spiral search — heaviest word placed first, each word spiraling from
the center until it clears every word already placed. Unlike sibling `lr-sparkline` (one `role="img"`
glyph standing in for an aggregate value), the individual words here _are_ the meaningful
interactive content — but with up to `MAX_WORDS` (150) of them, making every single one
its own tab stop would be a poor keyboard experience. Instead, like `lr-heatmap`'s cells, the whole
`[part="svg"]` is **one tab stop with roving arrow-key focus**: `ArrowRight`/`ArrowDown` move the
focus cursor to the next word in **declaration order** (not weight/placement order),
`ArrowLeft`/`ArrowUp` to the previous, `Home`/`End` to the first/last, and `Enter`/`Space` fires
`lr-word-activate` for the currently-focused word (an auto-repeated Enter/Space is consumed so a
held key never scrolls the page, but it does not activate again). Tab focus announces the current word, starting with the first word on initial entry.
Enter/Space can activate it immediately. A
`[part="focus-ring"]` `<rect>` is drawn around the focused word, and a
shared light-DOM polite sink announces `"${text}, ${weight}"` on every focus move. Mount is silent,
and repeated edge movements append repeated announcements even when their text is identical.
`[part="live-region"]` mirrors the latest text for styling/inspection but is `aria-hidden` and has
no live-region role of its own. Pointer input resolves the word under the pointer (else the one
with the nearest edge) from the adequately-sized SVG surface; the potentially tiny text glyphs are
not independent hit targets.

The SVG scales to the space the parent provides, but only down to a legibility floor: once the
host is narrower than the natural layout, no word renders below `--lr-word-cloud-legible-font-size`
(or its own configured size when that is smaller), and `[part="base"]` scrolls horizontally instead
of shrinking the cloud further. The host itself stays shrinkable inside flex and grid tracks, and
the SVG's hover and keyboard focus outlines are drawn inside its box so that scrolling never clips
them. Set `--lr-word-cloud-legible-font-size: 0px` to restore unbounded shrink-to-fit.

Pinned opposite-sign finite endpoints such as `[-1e308, 1e308]` produce bounded finite scale
fractions and SVG geometry, including with reversed endpoints or square-root scaling. Word weights
remain nonnegative; placement budgets, font-size limits, and the omitted-word policy are unchanged.

**Properties:**

- `preparedWords: LyraPreparedWordCloud | null = null` (property only) — whole-catalog weighted
  summary, taking precedence over `words`. Invalid non-null input shows a localized `error`;
  setting it to `null` restores the current legacy word snapshot without changing the `words`
  getter. See the prepared-catalog contract below.
- `words: readonly WordCloudWord[] = []` (attribute: false) — readonly `{ text: string, weight:
number, color?: string, group?: string }` snapshots; malformed/hostile records are skipped while
  later valid records survive. `weight` is normalized once to a finite nonnegative value used by
  font sizing, announcements, and `lr-word-activate` detail. A valid CSS `color` overrides the
  palette for that word (invalid values,
  declaration-breaking input, and `url()` fall back to the palette), and `group` shares one palette
  color across every word with the same `group` value. The component scans at most 10,000 input
  records, bounds each string to 256 characters and all retained word strings to 16,384 characters,
  marking shortened strings with an ellipsis and disclosing omitted input through `[part="limit"]`
  (without counts when a sparse array was not read to its end).
  The returned sequence and records are frozen; assign a new array after changes (re-assigning the
  same array is ignored). An assignment made from inside a record getter while an outer array is
  being read wins over that outer array. A collection whose `length` is not a nonnegative safe
  integer (for example a proxy reporting a fractional or non-finite length, or one that throws) is
  treated as empty for `words` and `legend`, and leaves `palette` unset.
- `minFontSize: number = 12` (attribute `min-font-size`) — px, applied to the lowest-weight word;
  a finite value is clamped to `[1, 512]` (so `0`/a negative value floors at `1px`, and an oversized
  value caps at `512px`); a non-finite value (`NaN`/`Infinity`) falls back to the default `12px`
  rather than to the `1px` floor
- `maxFontSize: number = 48` (attribute `max-font-size`) — px, applied to the highest-weight word;
  clamped/defaulted the same way (a non-finite value falls back to `48px`, not to `1px`); a
  resulting reversed pair (`minFontSize` greater than `maxFontSize`) is swapped rather than
  inverting the weight-to-size mapping
- `domain?: [number, number]` (attribute: false) — pins the weight-to-font-size input domain so
  separate clouds can share one scale instead of each deriving it from its own lightest and
  heaviest words. Reversed endpoints are normalized; a degenerate or non-finite pair, or any value
  that is not an array (including a throwing proxy), falls back to the data-derived range
- `scale: 'linear'|'sqrt' = 'linear'` (reflected) — `sqrt` compresses the weight→font-size mapping so one heavy
  word doesn't dwarf the rest, matching `lr-heatmap`'s `scale` property
- `wordRotation: 'none'|'mixed' = 'none'` (attribute `word-rotation`, reflected) — `mixed` lets
  ~25% of words render rotated 90° for denser packing. An unsupported `scale` or `word-rotation`
  value resolves to the default and the attribute is rewritten to it
- `palette?: readonly string[]` (attribute: false) — clone-owned custom categorical colors (at
  most 64), cycled by word index (or by
  `group`); invalid CSS colors, declaration-breaking input, and `url()` entries are skipped, and an
  all-invalid palette defaults to the `--lr-word-cloud-color-1..8` tokens. The returned sequence is
  frozen; assign a new array after changes
- `legend: readonly WordCloudLegendItem[] = []` (attribute: false) — clone-owned, frozen named
  readonly `{ label, color }` entries for explaining explicit `words[].color`/group color
  overrides; when omitted, the component derives entries from grouped and explicitly colored
  words. Explicit legends retain at most 100 entries and 8,192 aggregate characters; malformed
  records are skipped, overlong strings end in an ellipsis, invalid colors render transparent, and
  `[part="legend-limit"]` displays the localized rendered/received count or the localized empty
  state when every row is rejected. The returned sequence and records are frozen. Assign a new
  array after changes.
- `withLegend: boolean = false` (attribute `with-legend`, reflected) — renders the supplied or
  derived legend below the cloud; the color key is an accessible list and does not change word
  activation or palette selection.

**Prepared weighted catalogs:** `LyraPreparedWordCloud` supplies `revision`, `counts`
(`sourceCount`, `validCount`, `invalidCount`), `totalWeight`, `retainedWeight`, and readonly
`words: readonly LyraWeightedWord[]`. Each `LyraWeightedWord` has readonly `id: string`,
`text: string` and `weight: number`. IDs represent already aggregated catalog entries and must be
globally unique; distinct IDs may have the same display text. This input is a weighted catalog,
not a sequence of raw tokens whose frequencies the component computes.

The component admits at most 150 selected words, with nonblank IDs/text limited to 256 UTF-16
units each and selected text totaling at most 16,384 units. Labels and IDs remain exact; they are
not clipped or admitted through the legacy prefix budget. Retained IDs must be unique. Counts
must be safe nonnegative integers conserving the complete source (`validCount + invalidCount =
sourceCount`); selected length cannot exceed `validCount`, and a nonempty valid catalog requires
a selection. Weights and their totals must be finite and nonnegative; `retainedWeight` must equal
the sum of selected weights in descriptor order. The full total must include each selected
weight; when every valid word is selected, full and retained totals must agree within bounded
floating-point accumulation error. Invalid positions do not enlarge that complete-sum allowance.
Sparse/accessor-backed descriptor arrays, malformed metadata, oversized selections and
inconsistent totals fail visibly instead of falling back to `words` or silently dropping values.
The bounded descriptor cannot independently certify global top-K membership or full-source totals.

`part="summary"` reports selected versus full valid word counts, invalid count, and retained versus
full weight through `wordCloudPreparedSummary`. It remains visible for empty/all-invalid input.
If placement cannot fit a selected word, the separate existing `limit` reports rendered versus
selected words; it does not relabel top-K omission or rejected source labels as a layout failure.
Invalid input uses `part="error"` and `wordCloudPreparedUnavailable`. Numeric values use the
effective locale; `.strings` overrides apply to visible messages and announcements. Mount,
reconnect and adoption are quiet; later changed summaries announce politely and invalid-input
transitions announce assertively through the shared light-DOM sink. A locale, `lang` or `.strings`
change that only rewords an unchanged summary is not announced again.

The component captures a bounded immutable snapshot of host-authored metadata. After changing a
mutable descriptor or its revision, assign `preparedWords` again (the same identity is accepted)
or call unnamed `requestUpdate()`; a coalesced named update does not suppress that refresh.
Presentation updates reuse the snapshot. Source storage and preparation remain host-owned; the
component neither reads an original catalog nor starts or cancels its preparation. Replacing or
clearing `preparedWords` therefore does not abort a helper call already running in application
code. Theme, pointer and keyboard interactions use the retained words without a full-source pass.

`prepareLyraWordCloud(input, options?)` from the granular utilities module performs one complete
chunked catalog scan and retains the global heaviest `maxWords` (default/max 150, minimum 1), with
equal weights favoring earlier original positions. `input` is a `LyraIndexedInput<LyraWeightedWord>`
with stable `revision`, safe `count`, and `read(start, count, { signal })` returning exactly that
range. Preparation reads at most 8,192 positions per chunk (default 2,048), yields between chunks
and checks revision/cancellation. All valid source weight contributes to `totalWeight`, including
omitted candidates. Blank/over-256-unit text or IDs and negative/nonfinite weights count as invalid
observations; the helper does not shorten them. Chosen labels exceeding 16,384 units reject the
call: lower `maxWords` rather than clipping selected words. Heavy late entries compete before any
text budget is applied. With bounded memory the helper detects duplicates only among retained
candidates; global ID uniqueness remains the caller's input contract. Exact frequency aggregation
of arbitrary raw tokens belongs to the caller's keyed catalog. The result is immutable.

**Methods:** `refreshTheme(): void` — forces a relayout so the `--lr-font` custom property is
re-read from computed style (font-family affects the canvas text measurement layout depends on).
The component's theme watcher calls it automatically when inherited theme typography changes, and
the component re-checks typography and palette tokens when it is moved to another parent or
adopted into another document (where the same font tokens can resolve to different faces); the
method remains available for a host theme system that needs an explicit synchronous refresh.

**Descriptions:** a host `aria-describedby` or `ariaDescribedByElements` (including a target
added after render) describes the focusable `[part="svg"]`, followed by the prepared `summary` and
the `limit` row when they render. Host IDREFs are resolved in the host's tree and never copied
verbatim into the shadow root.

**Events:** `lr-word-activate` fires from the single SVG pointer surface or Enter/Space on the
current word. Its frozen readonly detail is typed `{ text: string; weight: number; group?: string;
id?: string; revision?: LyraSourceRevision }`. With `preparedWords` active, `id` and `revision`
identify the exact original catalog entry and committed summary; duplicate text never substitutes
for identity. Actions on the old visible layout retain its revision while a replacement is
scheduled, and replaced/detached layout objects cannot activate new data. With `preparedWords =
null`, the existing `{ text, weight, group }` payload is unchanged and has no `id`/`revision` fields.
`LyraPreparedWordCloud` and `LyraWeightedWord` are type-only exports from the component entry and
from `@aceshooting/lyra-ui/utilities/data-preparation.js`.

**Slots:** none.

**CSS parts:** `base`, `svg`, `word` (each `<text>`), `focus-ring` (the rect around the roving-focus
cursor's word), `live-region` (visually-hidden, `aria-hidden` mirror of the latest announcement;
the actual announcement uses the shared light-DOM polite sink),
`legend`/`legend-item`/`legend-swatch`/`legend-label` (the optional static color key), and `empty`
(the no-data placeholder), `limit` (localized rendered/received word count; rendered/selected in
prepared mode), `legend-limit` (localized explicit-legend count or empty state),
`summary` (prepared full/retained counts and weights), and `error` (invalid prepared-input message)

**Themeable custom properties:** `--lr-word-cloud-color-1`, `--lr-word-cloud-color-2`,
`--lr-word-cloud-color-3`, `--lr-word-cloud-color-4`, `--lr-word-cloud-color-5`,
`--lr-word-cloud-color-6`, `--lr-word-cloud-color-7`, `--lr-word-cloud-color-8` (the default
categorical palette, cycled by word index or `group`; a data-driven literal exception like
`lr-heatmap`'s scale-ramp endpoints — exposed as retheme-able custom properties instead of
hardcoded). They inherit from theme ancestors, while a value set directly on the word cloud wins
through the normal cascade), `--lr-word-cloud-legible-font-size` (default `var(--lr-font-size-2xs)`, 0.625rem: when the host is
narrower than the natural layout, no word renders smaller than this size or its own configured size
if that is smaller, and the cloud scrolls horizontally instead of shrinking further; `0px` restores
unbounded shrink-to-fit), plus shared tokens (`--lr-font`,
`--lr-focus-ring-*`, `--lr-transition-fast`, `--lr-color-text-quiet`).

**Optional peer deps:** none.

```html
<lr-word-cloud id="cloud" style="height: 20rem"></lr-word-cloud>
<script type="module">
  document.getElementById("cloud").words = [
    { text: "JavaScript", weight: 90 },
    { text: "TypeScript", weight: 75 },
    { text: "Lit", weight: 60, group: "framework" },
  ];
  document
    .getElementById("cloud")
    .addEventListener("lr-word-activate", (e) => console.log(e.detail));
</script>
```

A complete unique weighted catalog can be prepared without constructing a million-element array.
The helper's one-time full pass is application work; rendering and interaction consume its bounded
result. Import the helper directly and cancel obsolete preparation before assigning a result:

```ts
import '@aceshooting/lyra-ui/components/lr-word-cloud.js';
import {
  prepareLyraWordCloud,
  type LyraIndexedInput,
  type LyraWeightedWord,
} from '@aceshooting/lyra-ui/utilities/data-preparation.js';

const cloud = document.querySelector('lr-word-cloud')!;
let pending: AbortController | undefined;

async function showCatalog(input: LyraIndexedInput<LyraWeightedWord>): Promise<void> {
  pending?.abort();
  const request = new AbortController();
  pending = request;
  try {
    const prepared = await prepareLyraWordCloud(input, {
      signal: request.signal, maxWords: 150, batchSize: 8192,
    });
    if (pending === request && !request.signal.aborted) cloud.preparedWords = prepared;
  } catch (error) {
    if (!request.signal.aborted) throw error;
  }
}

await showCatalog({
  revision: 'catalog-1',
  count: 1_000_000,
  read(start, count) {
    return Array.from({ length: count }, (_, offset) => {
      const index = start + offset;
      return {
        id: `topic-${index}`,
        text: `Topic ${index}`,
        weight: index === 999_999 ? 1_000_000 : 1,
      };
    });
  },
});
// On view disposal, call pending?.abort().
```

The final heavy entry participates in selection, and equal-weight entries retain original-position
ties. A changed catalog/revision needs a new preparation pass; ordinary view interactions do not.

The focusable SVG is the single semantic owner: `role="application"` plus an accessible name. An
authored host `aria-label` is forwarded to that SVG and wins by attribute presence; when it is
absent, the SVG uses an auto-computed localized name such as `"Word cloud of 12 words"` / `"Word
cloud of 1 word"`, counting only words actually rendered. An authored host `role` remains on the
host and does not replace the SVG's application role. When records are omitted, the SVG references
the visible localized `[part="limit"]` rendered/received summary. In prepared mode it also
references the full-catalog `summary`; host-authored description references remain composed with
these internal descriptions.

**Known gotchas:**

- capped at 150 words (`MAX_WORDS` in `word-cloud-layout.ts`, mirroring `lr-sparkline`'s
  `MAX_POINTS` input-sample guard) — a one-pass bounded top-K scan retains the **heaviest** 150 and
  counts the rest without cloning/sorting/spreading the full admitted legacy input. The legacy
  `words` boundary still inspects at most 10,000 positions and applies its text budgets; use
  `preparedWords` for a complete-catalog summary. A pathological input can exhaust the spiral
  search's radius bound and be omitted from either route. Legacy blank text is dropped during
  boundary normalization; malformed prepared input instead shows `error`. Omitted placement
  diagnostics retain at most 32 records, while a separate complete count drives one deduplicated
  `console.warn` and the rendered disclosure.
- each word's spiral search tests at most 4,096 candidate positions. Together with the 150-word and
  512px font-size caps, this bounds placement work even for dense or adversarial layouts; a word
  that exhausts the search budget is reported through the same skipped-word path.
- text width is measured via a detached `<canvas>` 2D context (`ctx.measureText`) using the live
  `--lr-font-weight-semibold` and `--lr-font` token values. A consumer-only `::part(word)` font
  override can still desynchronize measurement from the painted glyph.
- rotation (`word-rotation="mixed"`) is genuinely random per layout (`Math.random()`, not seeded), so
  which words render rotated changes on every re-layout (a prepared-input refresh or an effective
  `words`/`minFontSize`/`maxFontSize`/`scale`/`wordRotation` change) — don't rely on rotation being stable across renders.
- only one word is ever in the page's tab sequence at a time (the roving cursor on `[part="svg"]`) —
  there's no way to Tab directly to the Nth word; arrow-key/Home/End your way there, or click it.

---
