<!-- GENERATED from llms/media/lr-av-player.md -->

# `lr-av-player`

- **Import** `import '@aceshooting/lyra-ui/components/lr-av-player.js';` (stable alias, registers tag)
- **Class** `LyraAvPlayer`, unregistered from `@aceshooting/lyra-ui/components/media/av-player/av-player.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 16 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `cue`: `--lr-av-player-cue-hover-bg`, `--lr-av-player-cue-current-bg`, `--lr-av-player-cue-match-color`, `--lr-av-player-cue-active-match-color`; `rate-select`: `--lr-av-player-rate-select-hover-bg`, `--lr-av-player-rate-select-active-bg`; `timeline`: `--lr-av-player-timeline-hover-border-color`; `timeline-marker`: `--lr-av-player-marker-active-color`, `--lr-av-player-marker-bg`, `--lr-av-player-marker-success-bg`, `--lr-av-player-marker-warning-bg`, `--lr-av-player-marker-danger-bg`, `--lr-av-player-marker-neutral-bg`, `--lr-av-player-marker-fill`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-av-player`

`controls-surface="regular"` (default) keeps the owned playback-rate toolbar's ordinary surface.
`controls-surface="clear"` opts that toolbar into a white foreground over its own dark gradient
scrim. Load `@aceshooting/lyra-ui/surfaces/glass.css` for its translucent recipe; without it the
scrim remains opaque. This option never changes browser-owned native media controls. Increased
contrast and reduced-transparency preferences make the treatment opaque; forced colours use
system colours. The `LyraAvControlsSurface` type is `'regular' | 'clear'`.

An audio/video player built on a native `<audio>`/`<video>` element, plus a cue transcript synced to
`currentTime`, `time-range` anchor/highlight support, an optional dependency-free waveform (peaks
in, no in-component decoding), and playback-rate control. Owns recorded-media transcript sync —
distinct from `<lr-transcript-feed>` (live captions for an in-progress voice session) and
`<lr-sequence-playback>` (a discrete sequence stepper, no native media). Adopts
`DocumentAnchorTarget` with
`anchorKinds: ['time-range']` only — no text selection is bound. The transcript virtualizes through
`<lr-virtual-list>` the same way `lr-pdf-viewer` virtualizes pages.

The default entry registers the transcript's `lr-virtual-list` the first time the player has cues.

Removing `mime-type` consumes the absent hint safely and restores automatic video fallback unless
`kind` explicitly selects audio. Attribute removal keeps its `null` property readback; an explicit
empty hint remains empty, and a later audio MIME value restores audio detection.

With `cueSource` null, a cue with no `end` extends to the next strictly chronological applicable start, or remains
open-ended when none exists. Equal starts do not end each other. The player indexes starts on cue
assignment/duration changes in O(n log n) work with O(n) retained intervals. Seek/time updates
resolve the interval in O(log n), or O(1) while the previous answer interval still applies. Overlaps
choose the greatest effective start, then the later original index. Caller order, first ID
admission and explicit ends are retained; a paused seek uses
replacement cues immediately, even before rendering. Duration changes preserve the same
effective-start rules.

An unavailable timeline keeps its resting border and background under hover and press. Enabled
seeking retains token-driven pointer feedback.

The default document-viewer renderer advertises `time-range` anchors but not search: the generic
document payload has no cue/transcript field, so advertising search there would expose a control
whose result is always empty. Standalone `<lr-av-player>` search remains available whenever the
consumer supplies `cues` or a complete `cueSource` directly.

**Complete indexed transcript:** `cueSource: LyraAvCueSource | null = null` (attribute: false)
takes display precedence over `cues`, bypassing the legacy snapshot, tick index and search scans.
Invalid non-null providers fail visibly; setting `null` restores the current legacy cue input and
recomputes its retained search. The legacy `cues` route retains its 10,000-cue cap. Provider storage,
interval indexing and full-text/speaker search remain host-owned; no complete transcript array,
all-ID index or match array is retained by the player.

```ts
import type { LyraAvCueSource, LyraAvActiveCue, LyraAvCueSearch, LyraAvCue } from
  "@aceshooting/lyra-ui/components/media/av-player/av-player.class.js";
import type { LyraSourceRequest, LyraSourceValue } from
  "@aceshooting/lyra-ui/utilities/data-preparation.js";
```

`LyraAvCueSource` supplies immutable `revision` (a nonempty string or finite number), safe
nonnegative integer `count`, and four required own-data methods. Methods may return values or
PromiseLike results; requests include an abort `signal`:

- `getCue(index, request): LyraSourceValue<LyraAvCue | null>` returns the cue at its exact original
  zero-based source index. An unavailable/null in-range position stays an unavailable,
  noninteractive row; it never deletes or compacts a logical position.
- `findCue(cueId, request): LyraSourceValue<{ index, cue } | null>` resolves a globally unique ID
  directly, without scanning cached rows. Returned identity/index must agree with the request.
- `activeAt(time, request): LyraSourceValue<LyraAvActiveCue>` resolves the complete source's active
  cue and its exact validity interval.
- `search(query, request): LyraSourceValue<LyraAvCueSearch>` searches the complete index; this
  request additionally includes the effective `locale`.

Provider cue records are closed, cloned and frozen own-data values:
`{ cueId, start, end?, text, speaker? }`. `cueId` must already be trimmed, nonempty and at most
256 UTF-16 units; `text` is at most 100,000 units and `speaker` at most 4,096. Start is finite and
nonnegative; an explicit end is finite and at least start. Malformed, accessor-backed, oversized,
duplicate or contradictory locally observed records fail without silent coercion/truncation.
The provider guarantees global ID uniqueness and immutable agreement among row, lookup, active
and search replies; the player checks only its bounded observable records. Source timestamps are
absolute media seconds and are never clamped into invented end-of-media active cues. Committed
row activation seeks that row's original start through the existing media seek contract.

`LyraAvActiveCue` is `{ index: number | null, cue: LyraAvCue | null, validFrom, validUntil }`.
Index/cue must both be null or both valid; a real index is below source count. The half-open
`[validFrom, validUntil)` interval must be nonempty and contain the requested time; infinities
are allowed only as interval bounds. Explicit cue start/end must also contain the requested time.
The provider resolves omitted ends and overlaps using greatest start, then later original source
index, including complete no-active intervals. The player retains one completed answer interval;
ticks inside it make no active request. Seeks invalidate that interval even when they stay within
its bounds. Out-of-interval ticks coalesce to the latest desired time; returning to a cached answer
revokes an obsolete pending intent. `lr-cue-change` retains `{ cueId, index }` with the original
source index, or `null`/`-1`, and emits only on an actual active identity/index transition.

The transcript uses 32-row pages, at most 128 ready cues/four pages, and at most two staged pages
(64 cues). `getCue` calls are sequential within each page, with at most two physically pending
calls across pages. At most two additional active/selected-or-transient-match records are retained.
The resulting 194-record payload ceiling is 20,244,288 UTF-16 units at maximum field sizes,
separate from object overhead, validation temporaries, query strings and opaque provider storage.
The list exposes the full logical `count`; cache size does not redefine transcript length.

Existing `search(query): Promise<number>` trims its query and matches locale-aware,
case-insensitive substrings of complete cue text OR speaker. `LyraAvCueSearch` supplies exact safe
`count <= source.count` and own-data `getMatch(matchIndex, request)`, returning `{ index, cue }`
for an original row. Each source index occurs at most once in provider match order. The player
captures this indexed handle without enumerating hits, reveals the first match before resolving,
and retains only the count, match ordinal and one selected record. `searchNext()`/`searchPrevious()`
wrap the complete match ordinal and reveal the original list row without seeking media. Returned
matches must satisfy the query and agree with subsequently loaded rows before scroll/highlight
commit. Visible ready-row highlighting checks only bounded cue text/speaker.

`lr-search-change` keeps `{ query, matchCount, matchCountExact: true, activeIndex }`, where
`activeIndex` is the match ordinal, not the cue's original row index. Only authoritative completed
matches, exact-zero results and explicit clears emit. Empty queries/`clearSearch()` clear state
without provider work; canceled/unavailable search resolves `0` and navigation resolves `false`
without fabricating an exact-zero event. Unavailable text uses the existing localized `error`
surface and light-DOM failure announcements; loading uses the existing loading label. Locale
changes restart the current query;
ordinary playback ticks do not repeat search.

One physical `activeAt`, one `findCue`, one `search` and one `getMatch` may run alongside the two
`getCue` calls: six fixed physical permits, each with only the latest logical demand. Ignored aborts
hold permits until actual settlement; cancellation settles obsolete search/navigation promises
promptly without allowing overlapping replacement calls. Reassign even the same source, or call
a keyless `requestUpdate()`, after revision/state changes. Named presentation updates reuse admitted
data. Rebind, replacement, clearing, disconnect and adoption revoke old rows, intervals, search
handles and effects; reconnect recaptures current input. Existing transcript/cue/state parts and
time-range anchor methods apply; no new cue-ID anchor kind or cue-selection event is added.

**Exported cue-source declarations:**

These types are exported from the granular AV class entry shown above.

`LyraAvCueSource {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  getCue(index: number, request: LyraSourceRequest): LyraSourceValue<LyraAvCue | null>;
  findCue(cueId: string, request: LyraSourceRequest): LyraSourceValue<{ readonly index: number; readonly cue: LyraAvCue } | null>;
  activeAt(time: number, request: LyraSourceRequest): LyraSourceValue<LyraAvActiveCue>;
  search(query: string, request: LyraSourceRequest & { readonly locale: string }): LyraSourceValue<LyraAvCueSearch>;
}`

`LyraAvActiveCue {
  readonly index: number | null;
  readonly cue: LyraAvCue | null;
  readonly validFrom: number;
  readonly validUntil: number;
}`

`LyraAvCueSearch {
  readonly count: number;
  getMatch(matchIndex: number, request: LyraSourceRequest): LyraSourceValue<{ readonly index: number; readonly cue: LyraAvCue }>;
}`

**Properties:** `src: string = ''`, `name: string = ''`, `kind?: 'audio' | 'video'`
(attribute-backed auto-detection override), `mimeType: string | null = ''` (attribute `mime-type`), `poster: string =
''`, `loop: boolean = false`, `muted: boolean = false`, `preload: 'none' | 'metadata' | 'auto' =
'metadata'`, `playbackRate: number = 1` (attribute `playback-rate`, reflected),
`volume: number = 1` (attribute `volume`, reflected; normalized to `0..1`),
`controlsSurface: LyraAvControlsSurface = 'regular'` (attribute `controls-surface`, reflected) —
selects the owned playback-rate toolbar treatment; `'clear'` uses a white foreground and dark
gradient scrim, while browser-owned native media controls are unchanged,
`rates: readonly number[] = [0.75, 1, 1.25, 1.5, 2]` (attribute: false),
`cues: readonly LyraAvCue[] = []` (attribute: false), `peaks: readonly number[] = []`
(attribute: false), `tracks: readonly LyraAvTrack[] = []` (attribute: false), and
`mediaSession: LyraMediaSessionInput = null` (attribute: false). Each collection is
normalized synchronously on assignment into a bounded, cloned, frozen snapshot when its legacy
route is active; mutate by assigning a new collection. The inherited
anchor-target surface is `highlights: readonly LyraHighlight[] = []` (property only; assign a new
collection to update), `activeHighlightId: string | null = null` (attribute `active-highlight-id`),
`anchor: LyraAnchor | string | null = null` (property only), and readonly
`anchorKinds: readonly LyraAnchorKind[] = ['time-range']`.
`LyraAvCue = { readonly cueId, readonly start, readonly end?, readonly text, readonly speaker? }`;
`LyraAvTrack = { readonly src, readonly kind: 'subtitles' | 'captions' | 'descriptions', readonly
srclang, readonly label, readonly default? }`. Their retained records are frozen as well as the
outer arrays. Cue IDs are trimmed and must be nonempty; the first cue for a `cueId` is retained and
blank or later duplicate records are ignored.

Only exact `kind="audio"` and `kind="video"` values override MIME auto-detection. An unrecognized
runtime or attribute value falls back to `mimeType` (`audio/*`, matched case-insensitively, renders
audio; every other value renders video) and never appears in `lr-load`'s `detail.kind`.

A blank or whitespace-only `src` is no source, not an unsafe one: it renders the player without
media rather than the error state. Removing the `src`, `name` or `poster` attribute restores `''`.

`poster` is ignored for audio and is validated with the same safe media-source allowlist as `src`
before reaching the native video element; an unsafe poster URL is omitted.

**Opt-in Media Session API:** `mediaSession: LyraMediaSessionInput = null` (attribute: false)
defaults to disabled with zero `navigator.mediaSession` writes. Set `true` to enable with fallback
metadata from host `aria-label`/`name` and safe video `poster`, or pass a
`LyraMediaSessionConfig` (`{ title?, artist?, album?, artwork?, skipSeconds? }`). Artwork URLs are
allowlisted (allowing safe web/blob/relative URLs and `data:image/*`, rejecting executable schemes
and non-image `data:` URLs), capped at 16 entries, cloned, and frozen. Starting playback claims
ownership for the host window's `MediaSession`, publishes `MediaMetadata`, syncs safe finite
`setPositionState()`, and registers `play`, `pause`, `seekbackward`, `seekforward`, and `seekto`
(using `fastSeek` when available) with per-action error guards. Disabling or disconnecting clears
only while this player still owns the session, never clobbering a newer active player.

Runtime legacy input is normalized before it reaches media, canvas, or `Intl`: cue/highlight times
and waveform peaks are clamped to their valid ranges; non-finite native duration/current time
cannot leak into state or events. `rates` keeps only unique finite values in the supported
`0.0625..16` range, while always including the normalized current `playbackRate`.

**Prepared whole-duration waveform:** `waveform: LyraPreparedWaveform | null = null`
(attribute: false) takes precedence over `peaks` for waveform presence, painting and failure state.
Set `null` to restore current legacy peaks/validity. The supplied descriptor remains caller-owned
and retained by identity; the player clones/freezes only its bounded accepted fields/buckets.
It never decodes media, calls a sample reader or materializes original samples.

```ts
import { prepareLyraWaveform } from "@aceshooting/lyra-ui/utilities/data-preparation.js";
import type { LyraPreparedWaveform, LyraIndexedInput } from
  "@aceshooting/lyra-ui/utilities/data-preparation.js";

player.waveform = await prepareLyraWaveform(samples, {
  duration: durationSeconds,
  maxBuckets: 1000,
});
```

`prepareLyraWaveform(input: LyraIndexedInput<number>, options: LyraPreparationOptions &
{ duration: number; maxBuckets?: number }): Promise<LyraPreparedWaveform>` asynchronously scans
every original position once. Its immutable reader supplies `revision`, safe nonnegative `count`,
and `read(start, count, { signal })`; each response must be an array of exactly the requested size.
Preparation yields between chunks, supports `signal`, defaults `batchSize` to 2,048 and clamps it
to at most 8,192. Budgets must be positive safe integers; `maxBuckets` defaults/clamps to 65,536.
Finite samples clamp to `[0, 1]`; nonfinite/missing samples preserve their positions and contribute
no peak. Revision/count changes or reader failures reject. Only bounded chunks and output buckets
are retained; source storage/index construction remains caller-owned. Hosts may also author a
complete bounded envelope directly, with responsibility for truthful full-source statistics.

`LyraPreparedWaveform` has `{ revision, counts: { sourceCount, validCount, invalidCount },
sampleCount, duration, buckets, firstAmplitude, lastAmplitude }`. Counts/sampleCount are safe
nonnegative integers, `sampleCount === sourceCount`, and valid/invalid counts conserve the source.
Revision is a nonempty string or finite number; duration is finite nonnegative seconds.
At most 65,536 own-data buckets `{ startIndex, endIndex, maxAmplitude }` must form ordered,
contiguous, nonempty half-open intervals partitioning `[0, sampleCount)`. Maxima are finite in
`[0, 1]`. Endpoint amplitudes describe the original first/last samples, each null when invalid or
absent, otherwise finite `[0, 1]` and no larger than its covering bucket's maximum. Empty input
requires zero counts, empty buckets and null endpoints; all-invalid input has zero bucket maxima
and null endpoints. Accessors, sparse fields, gaps/overlaps and malformed counts/amplitudes reject
without clipping or legacy fallback.

Painting maps each original index interval across the complete duration; unequal intervals retain
their actual proportions. A monotone O(bucketCount + barCount) pass merges overlapping interval
maxima into at most 4,096 physical bars. Final-bucket energy survives even when the final endpoint
amplitude is quiet. Canvas backing stores stay within 4,096 per dimension and 8,388,608 pixels.
Once positive native media metadata is authoritative, envelope duration must agree within
`0.001 + 4 * Number.EPSILON * max(mediaDuration, envelopeDuration)` seconds. Mismatch shows a
localized `error` and plain seek rail until metadata/envelope agree, without changing native
duration or seek coordinates. Before metadata the envelope may show proportions, but cannot enable
native seeking. A change of source, kind or MIME type that replaces the media resets old metadata authority; duration changes recheck it.

Malformed/mismatched waveforms use localized `avPlayerWaveformUnavailable` feedback and a fresh
post-mount assertive light-DOM announcement, without a new waveform event or `lr-render-error`.
Reassign even the same descriptor, or call a keyless `requestUpdate()`, after changing it; named
playback/presentation updates reuse the accepted snapshot. Legacy `peaks` must already represent
the whole recording: arrays over 65,536 entries reject before reading any entry, retaining no
prefix. Valid bounded peaks keep their existing normalization and endpoint-preserving downsampling.
Prepared presence hides inactive legacy admission errors; clearing it exposes current legacy
validity again.

**Waveform lifecycle:** with `peaks` or `waveform`, waveform canvas painting is gated by player visibility when
`IntersectionObserver` is available. Peak, theme, and resize changes while the player is
off-screen coalesce into one paint on re-entry; environments without that API retain eager
painting.

**Methods:** `play(): Promise<void>` proxies the native media element and preserves its native
promise/rejection (before the media mounts, and while the player is not in a document, it returns an
already-resolved promise and plays nothing). On a mounted
player, `play()` and `toggle()` apply a pending source assignment before acting. Assign `src` and
call either method in the same task when switching clips. `pause()` proxies the native element.
A toggle that cannot start playback renders the error state and emits `lr-render-error`.
`seek(seconds)` sets `currentTime` and forces an immediate
`lr-time-change`. A `seek()` or `currentTime` write right after a `src` change lands on the new
source's element, like `play()`. `search(query)` resolves the match count; `searchNext()`/`searchPrevious()` wrap
and reveal the active match in the virtualized transcript without seeking playback; `clearSearch()`
resets the query and match state. `focus(options?)`, `blur()`, and `click()` forward to the native
`[part='media']` element, which carries `controls` and is therefore the player's primary focusable
affordance. A source the browser cannot decode can make the native element report a non-finite
position; the player then removes `controls` from `[part='media']` at once (some engines' built-in
controls throw an uncaught error formatting that position) and keeps it off until `src`, `kind` or
`mimeType` replaces the media, while the localized error text remains the visible state. `scrollToAnchor(target: LyraAnchor | string): Promise<boolean>` seeks to a resolved
`time-range` anchor's `start` after media metadata loads and makes an id-addressed highlight active;
unsupported or unresolved targets report `false` through the return value and `lr-anchor-result`.

**Events:** `lr-play`, `lr-pause`, `lr-load` (`detail: { duration, kind }`), `lr-time-change`
(`detail: { currentTime }`, throttled to at most 4/s while playing plus one extra per `seek()`; the
native `ended` flushes the final position, unless that exact time was already reported),
`lr-rate-change` (`detail: { rate }`), `lr-cue-change`
(`detail: { readonly cueId, readonly index }`; `cueId` is `null` and `index` is `-1` when no cue is active),
`lr-highlight-activate` (`detail: { highlightId }`), `lr-anchor-result` (`detail: {
found }`), `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`;
`matchCountExact` is always `true` for emitted results — legacy search covers the admitted `cues`
array with no additional ceiling, while source search reports the complete indexed count), and
`lr-render-error` (`detail: { error }`). The native `ended`, `error`, `loadedmetadata`, `pause`,
`play`, `timeupdate`, and `volumechange`
events are also relayed exactly once from the host as native `Event` instances. Like the original
media notifications, these relays are non-bubbling, non-composed, and non-cancelable. The richer
`lr-*` notifications above remain unchanged. The native media element's `focus`/`blur` are relayed
exactly once as owner-realm native `FocusEvent`s (bubbling and composed, preserving
`relatedTarget`). `lr-text-select` is not part of this
player's event contract: transcript rows live inside the embedded virtual list's nested shadow
root, so no selection binding is installed.

**CSS parts:** `base`, `media` (the native `<audio>`/`<video>` element), `toolbar`, `rate-select`,
`timeline` (click-to-seek; arrow keys step, PageUp/PageDown take larger steps), `timeline-playhead` (the non-interactive current-position line), `timeline-marker` (one per `time-range` highlight;
`data-tone`, `data-active`), `transcript` (the `<lr-virtual-list>` itself), `cue` (`aria-current`,
`data-match`, `data-active-match`), `cue-unavailable` (added alongside `cue` on an inert loading or
unavailable source placeholder row, which paints no hover or press feedback), `cue-current` (added alongside `cue` on the row the playhead is
inside), `cue-match` (added alongside `cue` on a row matching the current search query),
`cue-active-match` (added alongside `cue`/`cue-match` on the row holding the current match),
`cue-time`, `cue-speaker`, `cue-text`, `error`, and `anchor-live-region` (an aria-hidden, non-live
shadow mirror of the latest anchor-jump message; the spoken copy is appended to the shared
document-level polite sink only while the viewer and its composed ancestors are exposed to the
accessibility tree).

`error` is ordinary localized visible text, not a shadow live region. It is also the notice that a
part of the player could not be loaded. A fresh post-mount native,
playback, or unsafe-source failure appends the localized message to the document's pre-mounted
`[data-lr-live-region="assertive"]` sink. An already-unsafe initial `src` remains visible but does
not interrupt on mount; identical later failures append distinct children. `[part="base"]` remains
a named `role="region"` in the unsafe-source branch and across a safe-to-unsafe transition, so the
player does not lose its landmark or accessible name when its media is replaced by the error.

Every cue-level part above is rendered into the embedded `<lr-virtual-list>`'s own shadow root and
forwarded back out through `exportparts`, so `lr-av-player::part(cue)` and friends work from a
consumer stylesheet. The three cue states are separate part _names_ rather than attribute selectors,
because Shadow Parts forbids an attribute selector after `::part()` —
`::part(cue)[aria-current='true']` is invalid CSS, so use `::part(cue-current)`. The `aria-current`
and `data-*` attributes remain on each row for semantics and scripting.

**Themeable custom properties:** `--lr-av-player-transcript-height` (default
`var(--lr-size-16rem)` — block size of the transcript pane; forwarded to the embedded
`<lr-virtual-list>`'s own `--lr-virtual-list-height`). `--lr-av-player-marker-active-color` (default
`var(--lr-color-brand)`) — the outline of the `[part='timeline-marker']` matching
`activeHighlightId`, leaving the per-tone marker fills alone. It is an inline `var()` fallback at
the point of use rather than a `:host` declaration, so it can be set on the element or on any
ancestor.

Each `[part='timeline-marker']`'s own background is independently overridable per tone, the same
inline-`var()`-fallback pattern as `--lr-av-player-marker-active-color` above:
`--lr-av-player-marker-bg` (default `color-mix(in srgb, var(--lr-color-brand) 35%, transparent)`) —
no (or an unrecognized) `data-tone`; `--lr-av-player-marker-success-bg` (default `color-mix(in srgb,
var(--lr-color-success) 35%, transparent)`) — `data-tone="success"`;
`--lr-av-player-marker-warning-bg` (default `color-mix(in srgb, var(--lr-color-warning) 35%,
transparent)`) — `data-tone="warning"`; `--lr-av-player-marker-danger-bg` (default `color-mix(in
srgb, var(--lr-color-danger) 35%, transparent)`) — `data-tone="danger"`; and
`--lr-av-player-marker-neutral-bg` (default `color-mix(in srgb, var(--lr-color-text) 25%,
transparent)`) — `data-tone="neutral"`. Each can be set on the element or on any ancestor without
hijacking the shared `--lr-color-success`/`-warning`/`-danger`/`-brand`/`-text` tokens used
elsewhere in the theme. `--lr-av-player-marker-fill` is the resting fill a marker actually renders,
resolved per tone from those `-bg` knobs; its hover and pressed states are color mixes taken from
that value, so setting it directly retints all three states of one marker at once — retint a whole
tone through the matching `-bg` knob instead.

The timeline's hover and scrub take `--lr-av-player-timeline-hover-border-color` (default
`var(--lr-color-brand)`) and `--lr-av-player-timeline-active-bg`. Further cue-state properties tint the transcript: `--lr-av-player-cue-hover-bg` (default
`var(--lr-color-brand-quiet)`) is the background of a hovered `cue` row, and its pressed state is a
color mix taken from that same value rather than a separate knob, so retuning it keeps its pressed
step too. `--lr-av-player-cue-current-bg` (default `var(--lr-color-brand-quiet)`) is the background
of the `cue-current` row the playhead is inside, and `--lr-av-player-cue-active-match-color`
(default `var(--lr-color-warning)`) is the outline of the `cue-active-match` row, leaving the other
matches' dashed outline on `--lr-av-player-cue-match-color` (default `var(--lr-color-warning)`).
`--lr-av-player-rate-select-hover-bg` (default `var(--lr-color-brand-quiet)`) paints the hovered
`rate-select`, and `--lr-av-player-rate-select-active-bg` its pressed state (default: a mix from the
hover value). Under `controls-surface="clear"` the unset hover default is a hover step of the clear
toolbar fill, so both states stay visible over the scrim. All are inline `var()` fallbacks at the
point of use rather than `:host` declarations, so any of them can be set on the element or on any
ancestor.

**RTL behavior:** surrounding controls follow the inherited direction, but the elapsed-media axis
on `[part='timeline']` stays physical left-to-right. ArrowLeft rewinds and ArrowRight advances in
both LTR and RTL. ArrowUp/ArrowDown also seek, and PageUp/PageDown move by a tenth of the duration (at least 15 seconds).

**Accessible-name vocabulary across media:** each media component keeps the attribute its native
or upstream counterpart uses for its caller-facing name: `lr-av-player` `name`, `lr-video` `title`,
`lr-animated-image` `alt`, and `lr-flag`/`lr-qr-code` `label`. These are one concept under
different names, so map them by component rather than expecting a shared `label`; each section
documents how a host `aria-label` combines with it.

`cues`, `rates`, `peaks` and `tracks` are snapshots: mutating the assigned array afterwards changes
nothing; assign a new array. Timeline markers render for at most 1,000 highlights (the active one
first) and read only own data `start`/`end` from a `time-range` anchor; a missing, negative or
non-finite start draws no marker and a jump to it is refused. A time-range jump that is still
waiting for metadata is cancelled when `src`, `kind` or `mime-type` changes. Invalid
`playback-rate`, `volume` and `controls-surface` attributes are repaired to the value they read as.
With a `cueSource`, a `getCue()` reply of `null` marks only that row unavailable, and a later
healthy page clears an earlier transcript failure; only the newest active-cue reveal scrolls. Under
reduced transparency or increased contrast the `clear` toolbar keeps its theme with an opaque
scrim; system colors apply only under forced colors.
