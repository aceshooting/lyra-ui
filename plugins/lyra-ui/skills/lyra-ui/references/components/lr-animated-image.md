<!-- GENERATED from llms/media/lr-animated-image.md -->

# `lr-animated-image`

- **Import** `import '@aceshooting/lyra-ui/components/lr-animated-image.js';` (stable alias, registers tag)
- **Class** `LyraAnimatedImage`, unregistered from `@aceshooting/lyra-ui/components/media/animated-image/animated-image.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `control-box`: `--lr-animated-image-control-box-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-animated-image`

An animated GIF/APNG/WebP with a play/pause control, frozen to a captured still frame at rest and
automatically under `prefers-reduced-motion: reduce`.

**Properties:**

- `src: string = ''` — re-validated through `safeMediaSrc()` (same allowlist as `lr-media-card`)
  before reaching the real `<img src>`.
- `alt?: string` — forwarded to the live image and frozen canvas. An absent, explicitly empty or
  whitespace-only value keeps the frozen canvas decorative; a nonempty value names whichever one is
  exposed. The
  independent play/pause action still uses localized context when no nonempty `alt` is available.
- `play: boolean = false` — the caller's _intent_ (reflected).
- `playing: boolean` (readonly getter, reflected as a `playing` host attribute) — the _effective_
  state after reduced-motion arbitration:
  `play && (ignoreReducedMotion || a play-button press || !<OS prefers reduce>)`.
  It is a genuine getter-only property, so assigning to it from a strict JavaScript module throws a
  `TypeError`; drive playback via `play`.
- `ignoreReducedMotion: boolean = false` (reflected, attribute `ignore-reduced-motion`) — a
  deliberate page-author override that lets `play` take effect even when the OS reports
  `prefers-reduced-motion: reduce`. Unset, that preference keeps playback frozen regardless of
  `play`, until the user presses `[part="play-button"]` (an explicit press always plays).
- `accessibleLabel: string = ''` (attribute `aria-label`) — when the host attribute is present
  and not blank, it overrides `[part="play-button"]`'s computed Play/Pause label
  verbatim in _both_ states (it does not itself vary by state). Never
  touches the image's `alt`/the canvas's `aria-label`. For state-sensitive custom wording, override
  the `playWithContext`/`pauseWithContext`/`animatedImageDefaultAlt` strings instead.

**Methods:** `focus(options?)` and `blur()` forward to the play/pause button.

**Events:** `lr-load` (the live `<img>` loaded; fires again on every successful `src` change),
`lr-error` (native decode failure, or a non-empty `src` that failed the safe-URL check — never for
an empty `src`), `lr-play`/`lr-pause` (real transitions of the effective `playing` value only, so a
`play = true` that reduced motion blocks emits nothing, while a live reduced-motion change that
forces a freeze does emit `lr-pause`). Internal `focus`/`blur` are relayed exactly once as
owner-realm native `FocusEvent`s (bubbling and composed, preserving `relatedTarget`).

**Slots:** `play-icon`, `pause-icon` — decorative custom glyphs for the frozen/paused and playing
states. Both stay mounted and are toggled via the native `hidden` attribute. Their assigned content
renders in an inert, `aria-hidden`, pointer-transparent sibling layer over the named play/pause
button, so do not use either slot for a second interactive control.

**CSS parts:** `base` (positioning context), `image` (the live `<img>`), `canvas` (the
frozen-frame `<canvas>`, shown in place of `image` while not playing), `control-box` (the
backgrounded circle around the button; only rendered once loaded and error-free), `play-button`.

**Themeable custom properties:** upstream `--control-box-size` and `--icon-size` feed
`--lr-animated-image-control-box-size` (default
`var(--lr-icon-button-size)`), `--lr-animated-image-icon-size` (default
`calc(var(--lr-icon-button-size) * 0.35)`), `--lr-animated-image-max-height` (default
`var(--lr-size-20rem)` — caps the rendered media's block-size, same contract as
`--lr-media-card-max-height`), `--lr-animated-image-control-box-bg` (default
`color-mix(in srgb, var(--lr-color-surface) 78%, transparent)` — the resting scrim behind the
button), and `--lr-animated-image-play-button-hover-bg` / `--lr-animated-image-play-button-active-bg`
(defaults: the opaque surface, and the hover background mixed toward `--lr-color-mix-partner` by
`--lr-color-mix-active`) for the hovered and pressed button.

**Optional peer deps:** none.

**Known gotchas:**

- the freeze frame is captured once per successful `src` load, in the `<img>`'s own `load` handler
  (at the image's natural size, not scaled by the device pixel ratio; scaled down past 8,192 pixels
  on a side or 16,777,216 in total), not re-captured on each pause — pausing always reverts to that first
  frame, never to the frame that was on screen. An image with no natural size (an SVG without one)
  has no frame to capture, so the live image stays exposed while paused.
- both `image` and `canvas` stay mounted at all times (never `display: none`/removed) so the
  browser's native decode loop keeps running while visually covered; only opacity and `aria-hidden`
  swap.
- reduced-motion arbitration is re-evaluated on every reconnect, so a preference change made while
  the element was detached cannot leave `playing` stale.

**Additional API surface:**

- `click()` — Activate the play/pause control.

Every `src` assignment restarts loading, including the same URL re-assigned or padded with
whitespace; the previous frame is cleared at once instead of lingering, and a late load or error
from the old image is ignored. An image that finished loading before its listener attached is still
settled. A non-string `src` reads as no source.
