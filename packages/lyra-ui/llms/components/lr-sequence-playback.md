<!-- GENERATED from llms/media/lr-sequence-playback.md -->

# `lr-sequence-playback`

- **Import** `import '@aceshooting/lyra-ui/components/lr-sequence-playback.js';` (stable alias, registers tag)
- **Class** `LyraSequencePlayback`, unregistered from `@aceshooting/lyra-ui/components/media/sequence-playback/sequence-playback.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `9.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `autoplayInterval` / `autoplay-interval` since `unreleased`; use property `interval-ms`; removal not before `41.0.0` — intervalMs names its unit, like the other time properties of the component.
- **Optional peers** none
- **Themeable via** 12 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `rate`: `--lr-sequence-playback-rate-active-bg`, `--lr-sequence-playback-rate-hover-bg`; `value`: `--lr-sequence-playback-value-font-family`, `--lr-sequence-playback-value-font-size`, `--lr-sequence-playback-value-font-weight`, `--lr-sequence-playback-value-min-width`, `--lr-sequence-playback-value-text-align`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-sequence-playback`

Steps a current index through `[0, itemCount)` on a fixed interval — explicit discrete-sequence
playback for time-series scrubbing, without implying native audio/video playback.

When fewer than two items are available, the disabled play button retains its resting border and
background under hover and press. Enabled playback controls retain their token-driven pointer
feedback.

A nonblank host `aria-label` names the playback controls as one group: the host takes the `group`
role through `ElementInternals` (an author `role` attribute still wins), and each nested control
keeps its own purpose name. A whitespace-only or empty host label leaves the host generic.

**Properties:**

- `itemCount: number = 0` (attribute `item-count`)
- `currentIndex: number = 0` (attribute `current-index`)
- `intervalMs: number = 900` (attribute `interval-ms`; removing the attribute restores the default). `autoplayInterval` (attribute `autoplay-interval`) is a deprecated second spelling; both share one value, so the last write wins.
- `readonly playing: boolean` (reflected as the `playing` attribute) — whether playback is running.
  Start and stop it with `play()`, `pause()` or `toggle()`; assigning it throws in strict-mode code
  and an authored `playing` attribute starts nothing.
- `withoutLoop: boolean = false` (attribute `without-loop`) — stops playback on the last item
  instead of wrapping back to the first; read on every tick. Starting paused standalone playback
  again from the final item resets to zero. A bound source clock owns restart and loop policy.
- `valueFormatter?: SequencePlaybackValueFormatter` (property-only) — synchronous, side-effect-free
  `(currentIndex: number) => string | null | undefined`, receiving the normalized **zero-based** index.
  Its plain text supplies the range's `aria-valuetext` and the optional visible readout. Nullish,
  nonstring, or thrown results use the localized ordinal; an explicit empty string remains empty.
  Mutating playback inside the callback discards its result without immediately retrying it.
- `withTransport: boolean = false` (attribute `with-transport`) — adds First, Previous, Next and Last
  buttons below the scrubber. Each activation seeks with `goTo()`, pauses playback and reports the
  selected index through `lr-sequence-step`. Buttons at their boundary are unavailable and skipped
  when tabbing. A button already focused keeps focus as the sequence changes or reaches an endpoint.
- `beforeFirst: boolean = false` (attribute `before-first`, reflected) — use for an overview before
  a frame has been selected. With at least two items, First and Next select index zero, Last selects
  the final frame, and Previous is unavailable. With fewer than two items, all four buttons are unavailable. Playback or a selection clears this flag. The scrubber still has
  a valid numeric position. For a controlled overview, bind `beforeFirst` to the absence of a
  selection and use `lr-sequence-step` to update that selection.
- `withValue: boolean = false` (attribute `with-value`) — show a non-live position readout below
  the range (`font-variant-numeric: tabular-nums` by default). Hidden by default; it duplicates the range's text and is `aria-hidden`.
- `fullWidth: boolean = false` (attribute `full-width`, reflected) — stretches the control across its
  container, the range taking the spare width; off by default, so it keeps its content width.
- `hidden: boolean = false` (reflected; re-declared over the native IDL property so Lit's
  change-tracking sees it and auto-pauses on `hidden = true`). While hidden, standalone `play()` and
  `toggle()` start nothing.
- `durationMs: number = 0` (attribute `duration-ms`) — a positive value opts into **time mode**;
  `0` keeps index stepping unchanged. See "Time mode" below.
- `currentTimeMs: number = 0` (attribute `current-time-ms`) — the time-mode position, clamped to
  `[0, durationMs]`; ignored in index mode.
- `seekStepMs: number = 5000` (attribute `seek-step-ms`) — the time-mode arrow-key seek step.
- `playbackRate: number = 1` (attribute `playback-rate`) — rate multiplier clamped to `[0.0625, 16]`;
  a nonfinite value resets to `1`. Time mode advances `rate` ms per real ms; index mode divides the
  tick interval by it.
- `withRate: boolean = false` (attribute `with-rate`) — shows a playback-rate `<select>` (part
  `rate`) in either mode.
- `rates: readonly number[] = [0.5, 1, 1.5, 2]` (property-only) — the offered rates; snapshotted,
  deduplicated, limited to `[0.0625, 16]` and 32 entries. An off-list current rate is inserted in order.
  Only own data entries are read: holes, accessors and entries a proxy refuses are skipped, and a
  list whose length cannot be read falls back to the defaults.

The `slider` and `rate` controls always show the held state: when an edit is clamped, refused by a
bound clock, or reverted by an event listener, the native control returns to the current position or
rate instead of keeping the rejected value.

**Methods:**

- `play()` starts playback; repeated calls while playing do nothing, and so do index-mode starts
  with fewer than two items (time mode, a positive `durationMs`, plays with any item count). For
  paused standalone `withoutLoop` playback at the last item, index zero is installed
  **before** `lr-play`; one `lr-sequence-step { currentIndex: 0 }` follows unless a listener supersedes
  the start. In time mode at the end of the range, position zero (and its item) is installed before
  `lr-play` the same way, followed by the reset step when the item changed and
  `lr-sequence-seek { timeMs: 0 }`, unless a listener moved the position first. A reentrant pause, seek, restart, disconnect, binding attachment, or manual step retires
  the stale reset event. The next timer tick advances from the current index.
  Starting from the `beforeFirst` overview at index zero also emits `lr-sequence-step
  { currentIndex: 0 }` after `lr-play`.
- `pause()` stops playback and is idempotent; `toggle()` pauses or starts with the same replay rules.
- `next()` and `previous()` preserve playing/paused state, moving one item or doing nothing at the
  respective endpoint. They do not pause active playback.
- `goTo(currentIndex)` pauses, clamps the requested index, and emits a manual step even when the
  index is unchanged. Use `goTo(index); play()` for an explicit seek-and-resume.
- `seek(timeMs)` — time mode only (a no-op in index mode): pauses, clamps, moves the position and
  emits `lr-sequence-seek`.
- `focus(options?)`, `blur()`, and `click()` forward to the play button.

When bound, these commands delegate to the source clock; its restart and loop semantics take
precedence over the standalone rules.

**Events:** `lr-play`, `lr-pause` (no detail), `lr-sequence-step`
(`detail: LyraSequencePlaybackStepDetail { currentIndex }`, fired on every tick and manual step);
internal `focus`/`blur` are relayed exactly once as owner-realm native `FocusEvent`s (bubbling and
composed, preserving `relatedTarget`). `lr-sequence-seek` (`detail: LyraSequencePlaybackSeekDetail
{ timeMs }`) fires in time mode when the position jumps — slider, keyboard, `seek()`, a step method
or a loop wrap — but not during continuous advance (read `currentTimeMs`). `lr-sequence-rate`
(`detail: LyraSequencePlaybackRateDetail { rate }`) fires when the rate choice or a bound clock
changes the rate; assigning `playbackRate` does not fire it. Neither is cancelable.

**Class and event types:** `LyraSequencePlayback`, `LyraSequencePlaybackEventMap`,
`LyraSequencePlaybackStepDetail`, `LyraSequencePlaybackSeekDetail` and
`LyraSequencePlaybackRateDetail`, plus the `SequencePlaybackValueFormatter` callback type.

**Slots:** `play-icon`, `pause-icon` — decorative glyphs for the paused and playing states; an empty
slot keeps the built-in glyph. Assigned content renders in an inert, `aria-hidden` layer inside the
play/pause button, so do not use either slot for a second interactive control.

**CSS parts:** `base`, `play-button`, `slider`, `value` (the optional readout), `transport`
(the optional frame controls). Each frame control exposes `transport-button` plus its specific
`first-button`, `previous-button`, `next-button` or `last-button` part. Customize their accessible
names through the `playbackFirst`, `previous`, `next` and `playbackLast` locale keys respectively.
`time` is the time-mode elapsed/total readout and `rate` the `with-rate` `<select>` (named by
`avPlayerPlaybackRate`, options by `avPlayerRateOption`; it keeps the icon-button hit area).

The `slider` carries supplemental localized `aria-valuetext` — `Step {index} of {total}` (key
`playbackStepPosition`, both numbers formatted with the component's effective locale). Browsers may
ignore that override on a native range, so the interoperable semantic contract is itself one-based
(`min=1`, `max=itemCount`, `value=currentIndex+1`): assistive technologies receive the correct
ordinal even when they expose the native numeric value. `valueFormatter` can supply a frame name,
date, or state instead; enable `with-value` when sighted users also need that text. The callback is
called at most once per render and both presentations share its result. The visible text wraps at narrow
allocations and is not a live region, avoiding unsolicited announcements on every timer tick.

**Time mode.** A positive `duration-ms` makes the slider scrub a continuous position
(`min=0`, `max=durationMs`, `value=currentTimeMs`). Playback advances it in real time scaled by
`playbackRate` (about every 16 ms; `intervalMs` is unused), wrapping to zero or, with
`without-loop`, stopping at the end; playback needs no items. With `itemCount > 0` each item owns an
equal share of the duration: `currentIndex` follows the position (emitting `lr-sequence-step` when
it changes), and `goTo()`/`next()`/`previous()`/transport move to an item's start. The `time` part
shows `{current} of {duration}` (key `avPlayerPosition`, `m:ss` or `h:mm:ss` digits in the
effective locale) and the same text is the slider's `aria-valuetext`. Arrow keys seek by
`seekStepMs` (Left/Right swap under RTL), Page Up/Down by the larger of three steps and a tenth of
the duration, Home/End to the ends; each keyboard seek pauses.

```html
<lr-sequence-playback duration-ms="90000" item-count="6" with-rate></lr-sequence-playback>
```

**Themeable custom properties:** `--lr-sequence-playback-rate-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-sequence-playback-rate-active-bg` (default mixes from the
hover background) paint the `rate` select's hover and press. The `with-value` readout takes `--lr-sequence-playback-value-font-family`
(default `inherit`), `--lr-sequence-playback-value-font-size` (default `var(--lr-font-size-sm)`), `--lr-sequence-playback-value-font-weight` (default `inherit`),
`--lr-sequence-playback-value-min-width` (default `0`; reserve room so a changing number does not shift the slider) and `--lr-sequence-playback-value-text-align`
(default `inherit`). `--lr-sequence-playback-icon-size` (default
`calc(var(--lr-icon-button-size) * 0.35)` — the play/pause and transport glyph size; applied as the
buttons' `font-size`, and the inline SVG renders at `1em`).
`--lr-sequence-playback-play-button-active-bg` (default
`color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active))`) —
the pressed play/pause background; and `--lr-sequence-playback-play-button-active-border-color` (default
`var(--lr-color-brand)`) — its pressed border; `--lr-sequence-playback-play-button-hover-border-color`
(default `var(--lr-color-brand)`) — its hovered border. These three also paint the enabled
`transport-button`s. All are inline `var()` fallbacks, so a value set on
the element or an ancestor inherits without being shadowed by a host default. Plus shared tokens `--lr-space-s`,
`--lr-color-border`, `--lr-color-surface`, `--lr-color-text`, `--lr-color-brand`,
`--lr-icon-button-size` (the play button's box), `--lr-opacity-disabled` (play button/slider
dimming at `itemCount <= 1`), `--lr-focus-ring-*`.

**Optional peer deps:** none.

```html
<lr-sequence-playback item-count="24" interval-ms="500"></lr-sequence-playback>
<script>
  const playback = document.querySelector("lr-sequence-playback");
  playback.addEventListener("lr-sequence-step", (event) => {
    renderFrame(event.detail.currentIndex);
  });
</script>
```

For discrete frame selection, enable the transport row. Directional glyphs mirror in RTL. All four
buttons use the bound source clock's seek contract when a clock is attached.

```html
<lr-sequence-playback aria-label="Animation frames" with-transport before-first
  item-count="12" with-value></lr-sequence-playback>
```

For caller-owned frame labels, use a property binding (not an attribute):

```ts
import '@aceshooting/lyra-ui/components/lr-sequence-playback.js';
import type { LyraSequencePlayback } from '@aceshooting/lyra-ui/components/media/sequence-playback/sequence-playback.class.js';

const frames = ['Initial state', 'Review', 'Final state'];
const playback = document.querySelector<LyraSequencePlayback>('lr-sequence-playback')!;
playback.itemCount = frames.length;
playback.withValue = true;
playback.valueFormatter = index => frames[index];
```

**Known gotchas:**

- `currentIndex` is re-clamped into `[0, itemCount)` as soon as `itemCount` shrinks (in
  `willUpdate()`, not waiting for the next `tick()`/`goTo()`/`next()`/`previous()` call) — setting
  `el.itemCount = 2` while `el.currentIndex = 7` immediately pulls `currentIndex` back to `1`, and
  playback auto-pauses if `itemCount` drops
  to `<= 1` while playing (the play button and slider would otherwise both become disabled with no
  way to stop it — both are `?disabled` whenever `itemCount <= 1`, not just the button).
- `intervalMs` is live-reactive mid-playback: ticking is a self-rescheduling `setTimeout` (not one
  long-lived `setInterval`), so `intervalMs` is re-read fresh before every tick. The step that is
  already waiting keeps its delay; a changed `interval-ms` applies from the step after it. Call
  `pause()` and `play()` to apply it at once.
- `itemCount` and `currentIndex` are normalized to finite non-negative integer counts, with
  `currentIndex` clamped into `[0, itemCount)`; fractional, negative, `NaN`, infinite, and oversized
  values cannot poison end conditions or the slider.
- `interval-ms` is clamped to the 16ms floor and the browser's finite timer ceiling: a non-finite or
  lower value ticks at 16ms, while an oversized value uses the timer ceiling.
- The compact default has no visible position readout. Opt in with `with-value`; formatting alone
  updates `aria-valuetext` without adding visible content. The native range remains one-based.
- Calling `play()`/`pause()` programmatically (not via the button) gives no `aria-live`
  announcement of the Play/Pause state change.

---

### Shared epoch-time binding

Import `createSimulationClock` from `@aceshooting/lyra-ui/simulation-clock.js`, `createTimeIndex`
from `@aceshooting/lyra-ui/time-index.js`, and `bindSequencePlayback` from
`@aceshooting/lyra-ui/sequence-time-binding.js`. Register the control separately with
`@aceshooting/lyra-ui/components/lr-sequence-playback.js`; the helper registers nothing.

```js
const samples = createTimeIndex([Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 1) + 4000,
  Date.UTC(2026, 0, 1) + 13000]);
const clock = createSimulationClock({ range: [samples.instantAt(0), samples.instantAt(2)],
  instant: samples.instantAt(0) });
const release = bindSequencePlayback(playback, clock, samples);
const unsubscribe = clock.subscribe(({ instant }) => updateApplicationViews(instant));
// When the application scope ends:
release(); unsubscribe(); clock.dispose();
```

The bound slider remains sample-index based; irregular sample durations come from the shared clock.
A bound control in time mode (any positive `duration-ms`) instead scrubs the clock range: the range
span is its duration, `currentTimeMs` tracks the clock instant continuously, slider and keyboard
seeks call `clock.seek()`, and `lr-sequence-seek` fires for every clock seek. In both modes
`playbackRate` follows the clock rate (firing `lr-sequence-rate`) and the rate choice calls
`clock.setRate()`. Release restores the standalone time and rate.
`itemCount` and `currentIndex` report the displayed count and lower sample index. The binding owns
those values: direct property/attribute writes do not seek shared time. `intervalMs` and
`withoutLoop` remain dormant while bound. Playback is forward-only and stops at the clock range end.
`goTo()` requests a sample timestamp, pauses, then emits one step even at the same index;
`next()`/`previous()` retain replay state and do nothing at their displayed endpoints. Clock range
clamping wins: event detail reports the actual mapped index, not an unreachable requested sample.
Empty bindings disable navigation/play without pausing other clock consumers. Singleton `goTo(0)`
can explicitly seek/pause; disabled UI prevents accidental activation.

`lr-play`/`lr-pause` reflect effective replay transitions; `lr-sequence-step` retains exactly
`{ currentIndex }`. Fractional movement within a sample emits no step, crossing several samples
emits one, and manual actions do not duplicate their subscription-driven projection. A pause
transition precedes its manual step. Commands are synchronous except commands issued during clock
fan-out, whose accepted projection is deferred to the next delivery. Reentrant release/disconnect
retires the old event continuation.

Attach/detach and restoration emit no synthetic play/pause/step events. Release restores standalone
index values paused. Host `hidden = true`, disconnect, adoption, or abort releases only that
control; other subscribers continue. Clock disposal releases all of its bindings and subscribers.
Show/reconnect requires explicit rebinding. Ancestor
CSS visibility is not observed. Import helper and control from the same package module instance;
duplicate installed copies do not share private attachment authority. Unsupported, inactive or
already-bound hosts fail before ownership transfer. See the shared clock utilities guide for
scheduling, live/replay, disposal and error-code contracts.
