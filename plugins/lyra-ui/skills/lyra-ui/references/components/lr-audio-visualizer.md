<!-- GENERATED from llms/conversation/lr-audio-visualizer.md -->

# `lr-audio-visualizer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-audio-visualizer.js';` (stable alias, registers tag)
- **Class** `LyraAudioVisualizer`, unregistered from `@aceshooting/lyra-ui/components/conversation/audio-visualizer/audio-visualizer.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-audio-visualizer`

Whitespace-only name overrides use the same fallback as an omitted name.

A presentational, canvas-drawn voice-activity visualization (bars or waveform) — the
LiveKit-BarVisualizer counterpart for this library. Driven by a `MediaStream` (lazily wired to a
WebAudio `AnalyserNode`), a numeric `level` for hosts that already compute levels (e.g.
`<lr-push-to-talk>`'s `lr-level`), or `state` alone for an ambient animation when no real signal
exists. A real signal (`stream` or `level`) always drives amplitude regardless of
`prefers-reduced-motion`; only the signal-less ambient animation is throttled under reduced motion.

**Properties:** `stream: MediaStream | null = null` (attribute: false) — a live capture stream, lazily
wired to a WebAudio `AnalyserNode`; `level: number | null = null` — a pre-computed 0–1 amplitude for
hosts that already have one (e.g. `lr-push-to-talk`'s `lr-level` detail); `state: 'idle' |
'listening' | 'thinking' | 'speaking' = 'idle'` (reflected) — drives the signal-less ambient
animation and per-state coloring; `mode: AudioVisualizerMode = 'bars'` (`'bars' | 'waveform'`,
reflected); `barCount: number = 5` (attribute `bar-count`, normalized to an integer in `[1, 64]`);
`gain: number = 1` — multiplier applied to the resolved amplitude, with a non-finite value treated
as `1`; `label?: string` — accessible-name override. Omitting it auto-generates "Voice activity:
{state}"; an explicit empty string suppresses that default and renders an empty accessible name, so the host
becomes `role="presentation"` instead of an unnamed image.
`level` is clamped to `[0, 1]`; after gain,
waveform and bar values are clamped to `[-1, 1]` and `[0, 1]` respectively. Invalid `state` or
`mode` attribute/property writes normalize to `idle` and `bars` respectively.

**Methods:** `refreshTheme()` re-reads themeable custom properties after a runtime theme change (the
canvas resolves token values at paint time and cannot inherit `var()` directly). Canvas-bound
colors are materialized through a live DOM probe, so `currentColor` and inherited expressions
resolve in the component's theme scope while invalid values fall back safely. Assigning a detached
or empty `MediaStream` tears down the prior analyser transaction immediately and draws from
`level`/ambient state. An audio track that the browser adds later, as a remote stream does, is picked up,
and so is the removal of one (`addtrack` and `removetrack` events; a call of `stream.addTrack()` in your
own code fires neither). Late setup from an older stream cannot replace the current source.

**Events:** none — purely presentational.

**Slots:** none.

**CSS parts:** `base` (the root wrapper) and `canvas` (the drawing surface, `aria-hidden`). The host
supplies `role="img"` only while an author has not supplied a role; an authored role is preserved,
and removing it restores `img`. If observation cannot be established, it draws eagerly; otherwise
it waits for a valid observer entry and pauses offscreen.

**Themeable custom properties:** `--lr-audio-visualizer-color` (default `var(--lr-color-brand)` —
active bar/waveform color), `--lr-audio-visualizer-quiet-color` (default
`var(--lr-color-brand-border-normal)` — inactive/idle color, chosen for WCAG 1.4.11 non-text
contrast against `--lr-color-surface`), and `--lr-audio-visualizer-height` (default
`var(--lr-size-3rem)` — the host's block size). `--lr-audio-visualizer-ambient-duration` (default
`var(--lr-duration-ambient)`) is the time-only `ms`/`s` duration of one signal-less ambient pulse
or sweep. It retimes this visualizer alone; compound transition values and invalid values fall back
to the shared duration, while reduced-motion ambient output remains static.
