<!-- GENERATED from llms/utility/lr-tour.md -->

# `lr-tour`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tour.js';` (stable alias, registers tag)
- **Class** `LyraTour`, unregistered from `@aceshooting/lyra-ui/components/utility/tour/tour.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 15 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `progress-dot`: `--lr-tour-progress-dot-current-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tour`

A spotlight-and-step guided walkthrough for first-run onboarding: each step anchors a popover to a
target element elsewhere in the page via the shared Floating UI positioner, over a dimmed
full-viewport backdrop with a cutout/ring around the current target, with Next/Previous/Skip
controls and a step-progress indicator. Controlled component — `steps` is never mutated; only
`activeIndex` and `open` are self-managed. Blank headings and steps without body content
leave those rows out of the panel layout.

When the tour ends, focus returns to the element that held it when the tour started, including one the host re-shows only after the tour ends.

**Properties:**

- `open: boolean = false` (reflected) — after the initial silent render, writes run `start()`/`end('api')` with their events, so `open = false` can be vetoed through
  `lr-close-request`. An `open` declared at mount while `steps` is still empty waits (reflected,
  nothing rendered, no event) for the next `steps` assignment, however late: non-empty steps start
  the tour, an empty array ends it with `lr-tour-end` reason `unavailable`, and unsetting `open`
  ends the wait like any `end('api')`
- `steps: readonly Readonly<LyraTourStep>[] = []` (attribute: false) — assignment takes a shallow
  frozen snapshot; empty renders nothing
- `activeIndex: number = 0` (attribute `active-index`, reflected) — clamped to
  `[0, steps.length - 1]` as a finite integer, including for a direct property/attribute write that
  bypasses `goToStep()`; fractions floor and non-finite values fall back to `0`
- `placement: Placement = 'bottom'` (reflected) — tour-level Floating UI default, overridable per
  step; resolved through `rtlAwarePlacement()`. An unsupported or blank value reads as `'bottom'`
- `distance: number = 12` — px offset between target and popover. Tour-level only (no per-step
  override); may be negative for overlap
- `spotlightPadding: number | string = 4` (attribute `spotlight-padding`) — extra space between the
  target's box and the cutout/ring: a number of px, or a CSS length in `px`, `rem`, `em`, `vw` or
  `vh`, resolved to px on every paint (`rem` against the root font size, `em` against the tour's
  own); any other value uses the 4px default. Overridable per step (in px)
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — matches `lr-dialog`'s opt-in
  `lightDismiss`: a backdrop click does **nothing** by default so a stray click
  can't discard onboarding progress. Set it to make a backdrop click `end('skip')`
- `withoutProgress: boolean = false` (attribute `without-progress`) — omits the "Step X of Y" text +
  dots.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — also shows `interactiveTarget`
  steps in the browser top layer (default modal steps always are), so the backdrop, spotlight and
  popover paint above a sibling surface stacked higher than a `z-index`ed fixed or sticky header,
  toolbar or rail the host sits in. Unset, an interactive step is promoted only when an ancestor
  traps the host or its target is itself in the top layer, so overlays the live target opens stay
  above the tour; with it set, such an overlay needs its own `top-layer`. Applies live while open;
  without Popover API support the tour keeps its ordinary `z-index`.
- `aria-label` (a plain host attribute, not a public JS property) — names **every** step's popover,
  overriding each step's own `heading` as the `aria-labelledby` source

**Exported types:** `LyraTourStep { stepId: string; target: LyraTourTarget; heading: string; content?: string;
placement?: Placement; spotlightPadding?: number; interactiveTarget?: boolean; hidePrevious?: boolean }`;
`LyraTourTarget = string | HTMLElement | (() => HTMLElement | null)` — a string resolves via
`ownerDocument.querySelector` (top-level light DOM only). Every form resolves exactly once when the
step becomes active and is kept as one connected snapshot for that activation, then resolves again
on a later activation/reconnect. Invalid selectors, throwing resolvers, non-`HTMLElement` results,
and detached elements use the normal missing-target path instead of throwing. `heading` normally
becomes the panel's accessible name; a defensive blank/whitespace heading uses the localized
"Step X of Y" string instead, including when progress is visually hidden or the target is missing.
`content` renders as plain text (no HTML/markdown parsing).
Assigning `steps` clone-normalizes at most 256 own-data plain records into an immutable snapshot;
accessor/inherited/malformed rows and invalid optional fields are omitted while later valid siblings
remain usable. Step ids and headings are bounded to 256 and 4,096 characters, target selector
strings to 8,192, and body content to 65,536. Per-step spotlight padding is finite, non-negative,
and capped at 10,000px. Provider mutation after assignment cannot change rendering or event detail.
`LyraTourEndReason = 'completed' | 'skip' | 'escape' | 'api' | 'unmount' | 'unavailable' | (string & {})`.

**Methods:** `start(index = 0)` / `show(index = 0)` (clamps, emits cancelable `lr-show` when closed,
opens, emits `lr-tour-start`), `next()` (on the last step ends with `'completed'` instead),
`back()` (no-op on the first step), `goToStep(index)` (clamped), `skip()` (sugar for `end('skip')`),
`end(reason: LyraTourEndReason = 'api')` / `close(reason = 'api')` / `hide()`.

**Events:** Standard overlay lifecycle events — cancelable `lr-show` (`detail: null`; it bubbles, so a
listener on the document that prevents every `lr-show` also keeps a tour closed: check `event.target`), non-cancelable
`lr-after-show`, cancelable `lr-close-request` (`detail: { reason }`, the only veto of an ordinary end), non-cancelable `lr-hide` and
`lr-close` (`detail: { reason }`), and non-cancelable `lr-after-hide` — fire alongside the tour
events: `lr-tour-step-activate` fires after a changed step index renders. It carries `{ previousIndex, index, step, via }`. The source is `next`, `back`, `goto` or `api` for a direct write;
`lr-tour-start` (`detail: { index }`, not cancelable); `lr-tour-step-change-request`
(`detail: { index, previousIndex, step, via: 'next'|'back'|'goto' }`, **cancelable** — fires before
`activeIndex` changes, so `preventDefault()` gates advancement on a real action; a deliberate
departure from `lr-carousel`'s non-cancelable `lr-slide-change`); `lr-tour-end`
(`detail: { reason }`, non-cancelable after closing alongside `lr-hide`/`lr-close`). Forced removal still notifies with reason
`unmount`, without a request because removal cannot be vetoed. If deferred placement fails, or
`steps` becomes empty while open, the tour closes with reason `unavailable`, also without a
request; the host can use `lr-close` or `lr-tour-end` to clear its own open state. Migrate old raw-detail reads to
`detail.reason` and move end vetoes to `lr-close-request`.
`lr-tour-target-missing` (`detail: { index, step }`, informational — the tour does **not** auto-end,
it renders that step viewport-centered with no spotlight). If a target mounts while its step is already open, reassign the steps to resolve it.

**Slots:** default — rich content replacing the active step's plain-text `content`. Not scoped per
step: a consumer needing different rich content per step swaps the slotted children itself (e.g. on
`lr-tour-step-change-request`).

**CSS parts:** `backdrop` (the full-viewport `<svg>` scrim with the cutout, `aria-hidden`),
`spotlight` (the decorative ring around the padded target rect, `pointer-events: none`),
`popover` (the step panel; on an `interactiveTarget` step it is the `role="dialog"` with
`aria-modal="false"`, on a default step the native modal `<dialog>` around it has the role and name;
`data-unanchored` when the target didn't resolve), `popover-content` (the scrolling box inside it that
owns the padding, gap and overflow; set those here, not on `popover`), `heading` (the
`aria-labelledby` target), `body` (slot or `step.content`),
`progress` (wrapper), `progress-text` (the "Step X of Y" text — an `aria-describedby` target),
`progress-dot` (one decorative dot per step, `data-current` on the active one, `aria-hidden`),
`footer` (the control row), `previous-button`, `skip-button`, `next-button` (the Next control's
label switches to Done on the last step).

**Themeable custom properties:** `--lr-tour-backdrop-color` (default `--lr-color-overlay`),
`--lr-tour-spotlight-radius` (default `--lr-radius` — shared by the cutout and the ring),
`--lr-tour-spotlight-ring-color` (default `--lr-color-brand`), `--lr-tour-spotlight-ring-width`
(default `--lr-border-width-medium`), `--lr-tour-popover-max-width` (default `--lr-size-22rem`,
further capped by `--lr-popover-viewport-clamp` and the positioner's available space),
`--lr-tour-progress-dot-current-bg` (default `var(--lr-color-brand)`) — background of
`progress-dot` for the current step. Component-scoped indirection over the shared `--lr-color-brand`
token, so a consumer can retheme just the current-step dot without repainting every other component
that reuses the same shared brand token.
The step panel paints with the shared overlay-surface family, like `lr-dialog`:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-highest)`), `--lr-overlay-border`,
`--lr-overlay-radius`, and `--lr-overlay-shadow-modal` (default `var(--lr-shadow-l)` here).

`--lr-popover-viewport-clamp` (default `92vw`, from `--lr-theme-popover-viewport-clamp`) is the
shared ceiling that keeps any floating surface inside a narrow viewport. `lr-tour`,
`lr-mention-popover`, and `lr-export-button` all `min()` their own max-inline-size against it, so
retuning `--lr-theme-popover-viewport-clamp` once at `:root` narrows or widens all three together
rather than per component.

`--lr-positioning-strategy` — the step popover reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when a step is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on `<lr-tour>`;
set the custom property on `:root`, a theme, or one clipping ancestor to change every unset tour
beneath it.

When an ancestor of `<lr-tour>` contains fixed descendants (a `transform`, `filter`, `contain: paint`
and so on), the tour promotes itself to the browser top layer while open, so the scrim, spotlight
ring and click-through keyhole stay in viewport coordinates.

Default modal steps opened outside an existing native `dialog.showModal()` use an internal native modal surface, keeping their controls interactive without moving the tour host. `interactiveTarget` steps remain nonmodal and release that native surface when selected. Mount any tour with interactive-target steps inside the active native dialog, with its targets in that same modal subtree. A tour host outside that dialog becomes platform-inert during an interactive-target step: the target can be used, but the tour’s Next/Skip controls cannot. Top-layer painting does not remove this native nonmodal restriction.

**Known gotchas:**

- By default the spotlighted target is **non-interactive**: it stays visible, but it is
  outside the modal dialog and so not available to assistive technology, and every pointer event over the viewport is captured by the backdrop.
  A default step uses a modal overlay and traps focus in the panel. Set `step.interactiveTarget` to
  clip the backdrop around the target, switch the panel to nonmodal semantics, and install an
  explicit bounded Tab scope over the panel and the live composed target descendants, so nested,
  forwarded, dynamically disabled, and inert controls cannot leak focus to unrelated page content.
- A live transition between modal and interactive-target steps preserves the trigger captured when
  the tour opened. Intermediate overlay ownership changes never restore focus; a genuine end returns
  to that original trigger when it is still connected.
- Each step transition mounts a genuinely new popover node keyed on occurrence index plus
  `step.stepId`, so repeated business ids cannot collapse distinct occurrences. Every step-related
  event exposes the occurrence index, which is the authoritative collection identity; focus
  reliably re-enters the panel — don't cache a reference to `[part="popover"]` across steps.
- No `Home`/`End` shortcut and no click-to-jump progress dots (unlike `lr-stepper`): later steps may
  depend on an earlier step's side effect having run. `goToStep()` is available for a caller that
  knows better. ArrowRight/ArrowLeft do move between steps (swapped under RTL), except while focus
  is in an `input`/`textarea`/`contenteditable` inside slotted content.
- A direct `HTMLElement` target must be connected at activation and is treated as missing after a
  remount; prefer a selector string or resolver function for targets that can be replaced between
  activations.
- The active step's target is `scrollIntoView({ block: 'center' })`'d on activation, smoothly unless
  `prefers-reduced-motion: reduce`.
- Changing `placement`, `distance`, or tour-level `spotlightPadding` while open repositions/repaints
  the current step live without scrolling again or emitting a duplicate `lr-tour-target-missing`.

**Pointer-state tokens:** `--lr-tour-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-tour-button-active-bg` for previous and skip; `--lr-tour-next-button-hover-bg` and `--lr-tour-next-button-active-bg` for next/finish. The previous/skip press defaults to its hover fill mixed by the press step. The next/finish press defaults to `--lr-tour-next-button-hover-bg` mixed by the press step, or to the brand fill mixed by the press step while that hover token is unset.
