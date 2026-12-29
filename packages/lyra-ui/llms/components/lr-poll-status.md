<!-- GENERATED from llms/utility/lr-poll-status.md -->

# `lr-poll-status`

- **Import** `import '@aceshooting/lyra-ui/components/lr-poll-status.js';` (stable alias, registers tag)
- **Class** `LyraPollStatus`, unregistered from `@aceshooting/lyra-ui/components/utility/poll-status/poll-status.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 19 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `indicator`: `--lr-poll-status-due-bg`; `pause-button`: `--lr-poll-status-pause-active-bg`, `--lr-poll-status-pause-active-color`, `--lr-poll-status-pause-hover-bg`, `--lr-poll-status-pause-hover-color`; `refresh-button`: `--lr-poll-status-refresh-active-bg`, `--lr-poll-status-refresh-active-color`, `--lr-poll-status-refresh-hover-bg`, `--lr-poll-status-refresh-hover-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-poll-status`

Its composed icon-button controls read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint. Their hover and pressed paint follow `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`.

A "next scheduled refresh" countdown with built-in pause and optional manual refresh controls: a ticking
`M:SS` display counting down to the next scheduled action, a "Refreshing…" state at zero, and a
pause/resume toggle.
First-party invention (no Web Awesome equivalent); the closest existing component,
`<lr-stream-status>`, is scoped to transport/connection-health phases, a different concern from a
scheduled-interval countdown — this mirrors its internal `<lr-live-region>` composition for
accessible phase-transition announcements.

Long localized status labels, including unbroken words, wrap within the component’s allocated inline
size in LTR and RTL. The indicator and both actions retain their size; the 320px example
shows both inactive and refreshing states.

**Properties:**

- `nextInMs?: number` (attribute `next-in-ms`) — milliseconds until the next scheduled action, as of
  whenever this was last set; setting it (re)starts the countdown from "now." Unset (the default)
  shows no countdown.
- `active: boolean = true` (reflected) — whether the poll cycle is running at all.
- `paused: boolean = false` (reflected) — user-toggled pause; while `true`, the countdown shows the localized
  "Paused" state and automatic `lr-poll-due` events are suppressed.
- `pauseWhenHidden: boolean = false` (attribute `pause-when-hidden`, reflected) — suspends the countdown and
  every automatic `lr-poll-due` while `document.visibilityState` is `hidden`, so a background tab stops
  hitting the API. The deadline keeps its wall-clock schedule: on return an overdue deadline fires
  `lr-poll-due` immediately, otherwise the countdown resumes. Meanwhile the countdown reads "Paused" and
  `[part="base"]` carries `data-visibility-paused`; the user `paused` toggle is untouched.
- `withRefresh: boolean = false` (attribute `with-refresh`, reflected) — show a built-in manual
  refresh action beside the pause control. It stays available while paused and is disabled while
  inactive.

**Events:** `lr-poll-due` (automatic countdowns fire once at zero with `detail: { manual: false }` and are
suppressed while `paused`; activating the opt-in manual refresh button fires immediately with
`detail: { manual: true }` after restarting the countdown, so `event.detail.manual` tells the two apart), `lr-pause-change` (`detail: { paused: boolean }` — fired
when `paused` changes via the built-in button).

With `next-in-ms="0"`, manual activation emits `{ manual: true }` synchronously, then the
restarted zero-delay timer emits one automatic event with `{ manual: false }` on its next task.

**Methods:** `restart(): void` — restarts the currently configured `nextInMs` delay from now,
including after its previous deadline fired. With `nextInMs` unset it simply clears the due state.

The manual refresh control calls `restart()` before emitting `lr-poll-due`, so a listener can
replace the next delay or explicitly restart it during event handling. While paused it emits the
manual event and resets the frozen delay without resuming or starting a timer; with `nextInMs`
unset it still emits the manual event but no countdown is armed.

**Slots:** none.

**CSS parts:** `base`, `indicator` (the pulsing status dot), `countdown` (the `M:SS`, or
"Refreshing…", text), `pause-button` (the built-in pause/resume action, named `Pause`/`Resume` with no pressed state),
`refresh-button` (the optional built-in manual refresh action; its glyph is drawn inline).

**Themeable custom properties:** `--lr-poll-status-due-bg` (default `var(--lr-color-success)`) —
background of `indicator` while `data-due` is set. Component-scoped indirection over the shared
`--lr-color-success` token, so a consumer can retheme just this due-state indicator without
repainting every other component that reuses the same shared success token. `--lr-poll-status-pause-hover-bg`/`--lr-poll-status-pause-hover-color` (defaults
`var(--lr-color-brand-quiet)`/`var(--lr-icon-button-color, var(--lr-color-brand))`) and
`--lr-poll-status-pause-active-bg`/`--lr-poll-status-pause-active-color` (defaults the pressed
mix of the matching hover token/the matching hover color) retheme the built-in `pause-button`'s
hover/pressed paint independently of those same shared brand tokens; the matching
`--lr-poll-status-refresh-hover-bg`, `--lr-poll-status-refresh-hover-color`,
`--lr-poll-status-refresh-active-bg` and `--lr-poll-status-refresh-active-color` tokens do the same
for the `refresh-button`. Plus shared tokens —
`--lr-space-xs`, `--lr-font-size-sm`,
`--lr-color-text-quiet`, `--lr-color-brand`, `--lr-color-success`, `--lr-radius`/`-pill`,
`--lr-focus-ring-*`.

**Optional peer deps:** none.

```html
<lr-poll-status with-refresh next-in-ms="30000"></lr-poll-status>
<script type="module">
  const status = document.querySelector("lr-poll-status");
  status.addEventListener("lr-poll-due", (event) => {
    refreshData({ manual: event.detail.manual });
  });
  status.addEventListener("lr-pause-change", (e) =>
    console.log("paused:", e.detail.paused)
  );
</script>
```

Internally, owner-window timeouts schedule both the exact deadline and the next displayed-second
boundary from a captured target timestamp, so a zero/short delay does not wait for a one-second
poll and the countdown stays accurate after background throttling. Assigning a _changed_
`nextInMs` value starts a fresh deadline; assigning the same value is a normal Lit no-op, so use
`restart()` for a new cycle with the same delay. Entering `paused` captures the bounded remaining
duration; every resume establishes a new deadline from that frozen value. Changing `nextInMs` or
calling `restart()` while paused replaces the frozen duration without starting time. Toggling
`active`, disconnecting/reconnecting, or toggling either after the due event stops/starts only an
unconsumed ticker: a consumed deadline never replays until `nextInMs` changes or `restart()` is
called. Phase transitions ("Paused.", "Resumed.", "Refreshing now.") are announced via an internal
`<lr-live-region>` in polite mode.

**Known gotchas:**

- `restart()` is the explicit reset/extend path when the configured delay value itself has not
  changed.
- `active="false"` and `paused` both stop the ticker independently, but only `paused` fires
  `lr-pause-change` — that event is scoped to the built-in pause button's own toggle, not to
  `active`.
- the countdown rounds up while time remains. If a deadline is already elapsed when the ticker is
  armed — including a due-immediately or sufficiently short cycle — it can render "0:00" for one
  update before the scheduled due tick advances it to "Refreshing…".

---
