<!-- GENERATED from llms/conversation/lr-checkpoint.md -->

# `lr-checkpoint`

- **Import** `import '@aceshooting/lyra-ui/components/lr-checkpoint.js';` (stable alias, registers tag)
- **Class** `LyraCheckpoint`, unregistered from `@aceshooting/lyra-ui/components/conversation/checkpoint/checkpoint.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 19 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-checkpoint`

Customize the checkpoint gap and restore button with `--lr-checkpoint-gap`, `--lr-checkpoint-button-bg`, `--lr-checkpoint-button-color`, `--lr-checkpoint-button-border-color`, `--lr-checkpoint-button-radius` and `--lr-checkpoint-button-padding-inline`; its hover and press with `--lr-checkpoint-button-hover-border-color`, `--lr-checkpoint-button-hover-color` and `--lr-checkpoint-button-active-bg` (by default mixed from `--lr-checkpoint-button-bg`). The confirm and cancel buttons take `--lr-checkpoint-confirm-bg`, `--lr-checkpoint-confirm-color`, `--lr-checkpoint-confirm-border-color`, `--lr-checkpoint-confirm-hover-bg`, `--lr-checkpoint-confirm-active-bg`, `--lr-checkpoint-cancel-bg`, `--lr-checkpoint-cancel-color`, `--lr-checkpoint-cancel-hover-bg` and `--lr-checkpoint-cancel-active-bg`. All three actions are at least `--lr-icon-button-size` in both axes.

An inline conversation restore point: a labeled marker between messages whose Restore affordance
confirms inline, then hands the host a `lr-restore` event. This component persists and restores
nothing itself — host state in, events out. Not a handoff or plain rule
(`lr-handoff-divider`/`lr-divider`); not branch navigation across regenerated variants
(`lr-branch-picker`); not recorded-run playback (`lr-sequence-playback`).

**Properties:** `checkpointId: string = ''` (attribute `checkpoint-id`) — opaque id echoed in the
`lr-restore` event detail. `label: string = ''` — checkpoint name; the localized `checkpointLabel`
fallback renders while empty. `timestamp?: LyraTimestamp` (`Date | string | number`, attribute:
false) — optional creation
time, rendered as `<time datetime>`, default `hour:minute` in `effectiveLocale`; invalid strings are
treated as unset. `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the
default rendering; a formatter that throws, or returns `null`/`undefined`, falls back to the
default. `withoutRestore: boolean = false` (attribute `without-restore`) — renders a
plain marker with no button.
`withoutRestoreConfirmation: boolean = false` (attribute `without-restore-confirmation`) — skips
the inline confirm step so Restore fires the event immediately.
`restoring: boolean = false` (reflected) — host-set busy state: the Restore button becomes
`aria-disabled="true"` with a spinner beside the localized "Restoring…" text, which is then also
its accessible name.

**Slots:** default — optional supplemental content under the marker row (e.g. what changed since
this point).

**Events:** `lr-restore` — `detail: { checkpointId, label }`; fired on Restore activation, after
the inline confirm unless `without-restore-confirmation` is set. Not cancelable.

**Methods:** `click()` forwards to the current Restore action only when restoration is available.
`focus(options?)` focuses the Confirm button while confirming, otherwise the Restore button (a call
before the first render is applied once it renders); `blur()` blurs whichever of them holds focus.
The confirm prompt names both Confirm and Cancel through `aria-describedby`; Escape/cancel restores
focus transactionally, and a same-turn controlled change that removes confirmation never lets a
stale focus continuation win.

**CSS parts:** `base` (`role="group"`), `line` (each of the two flanking rules), `icon` (bookmark
glyph), `label`, `timestamp`, `restore-button` (not rendered while `without-restore`), `confirm-group`,
`confirm-prompt`, `confirm-button`, `cancel-button`.

**Themeable custom properties:** `--lr-checkpoint-spin-duration` (default
`var(--lr-transition-ambient)`, the library's compound duration/timing-function token for infinite
"still alive" motion) — the restoring spinner's rotation cycle. Because that value carries a timing
function as well as a duration, it can only be spliced into the `animation` shorthand, never
assigned to `animation-duration` alone. The spinner stops outright under
`prefers-reduced-motion: reduce`.

```html
<lr-checkpoint checkpoint-id="ck_18" label="Before refactor"></lr-checkpoint>
<script type="module">
  const checkpoint = document.querySelector("lr-checkpoint");
  checkpoint.timestamp = t;
  checkpoint.addEventListener("lr-restore", (e) => restoreTo(e.detail.checkpointId));
</script>
```
