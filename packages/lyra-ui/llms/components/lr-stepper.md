<!-- GENERATED from llms/layout/lr-stepper.md -->

# `lr-stepper`

- **Import** `import '@aceshooting/lyra-ui/components/lr-stepper.js';` (stable alias, registers tag)
- **Class** `LyraStepper`, unregistered from `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 35 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `step`: `--lr-stepper-current-font-weight`; `step-check`: `--lr-stepper-check-color`; `step-index`: `--lr-stepper-current-index-bg`, `--lr-stepper-index-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-stepper`

Read `omittedSteps` after assigning `steps` for the number of input positions beyond the 256-position limit.

The host `aria-labelledby`, the host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

Ordered multi-step wizard/form navigation: an index/label per step, independent
`pending`/`current`/`completed`/`error` progress plus disabled availability, and click-to-jump.
Mirrors `wa-stepper` (its `wa-step` children are `<lr-step>`) and has two authoring modes.

**Data-driven mode**: fully data-driven and controlled, like `lr-table`'s
`columns`/`rows` — it never mutates `steps` itself; a click, or Enter/Space on a non-disabled step,
fires a non-cancelable `lr-step-select`, and the host decides whether/how `steps` changes in response.

**Child mode**: with an empty `steps` array and `<lr-step>` children, the stepper owns the current
step. A non-empty `steps` array always wins. `goTo()`, `next()` and `previous()` read the children as
they are at the call, so a step appended or un-hidden in the same turn is reachable at once. A focused
step that `linear` locks hands focus to the current tab stop. The child-mode list never scrolls, so it
takes no edge fade and no read-only scroll stop. Unsupported values of `orientation`,
`narrowOrientation` and `orientationBreakpointBasis`, from markup or script, resolve to their defaults
at once and the attribute is rewritten; removing the
`active` attribute restores `''`.

```html
<button data-stepper="previous flow">Back</button>
<button data-stepper="next flow">Next</button>
<lr-stepper id="flow" label="Checkout" active="shipping" linear clickable orientation="auto">
  <lr-step name="cart" completed>Cart</lr-step>
  <lr-step name="shipping">Shipping<span slot="description">Where should it go?</span></lr-step>
  <lr-step name="pay">Payment</lr-step>
</lr-stepper>
<script type="module">
  const flow = document.querySelector("#flow");
  flow.addEventListener("lr-before-step-change", (e) => {
    if (!formIsValid()) e.preventDefault();          // vetoes the move
  });
  flow.addEventListener("lr-step-change", (e) => console.log(e.detail.name, e.detail.previousName));
</script>
```

- `active: string = ''` (reflected) — `name` of the current step; the first step when unset or unmatched.
- `linear: boolean = false` (reflected) — a step cannot be reached until every step before it is
  `completed`; later steps render locked (`next()`, `goTo()`, invokers and clicks all respect it).
- `clickable: boolean = false` (reflected) — enables step buttons in a `<nav>` landmark. Otherwise the
  wrapper is a labelled `role="group"`. Click or press Enter/Space to jump. Move focus with Left/Right
  (reversed in RTL), Up/Down while stacked, or Home/End. The single tab stop and arrow keys skip
  disabled, locked, inert and `aria-hidden="true"` steps. If the focused step disappears or becomes
  unavailable, focus moves to the tab stop or temporarily to the navigation landmark if no button
  can take focus. An `aria-hidden="true"` step keeps its number and remains reachable by `goTo()`
  under the usual rules. Use `hidden` to omit it.
- `orientation: 'horizontal' | 'vertical' | 'auto' = 'horizontal'` — `'auto'` rows the steps and stacks
  them when the stepper's measured inline size cannot give each step about 6em; it also works with
  `steps`. The live axis is `effectiveOrientation` / `data-effective-orientation`.
- `label` names the group (localized "Steps" when unset); the host `aria-label` wins.
- Methods `goTo(name)`, `next()`, `previous()` ask first and no-op for an unknown, `disabled` or (while
  `linear`) unreachable step. `data-stepper="next <id>"`, `"previous <id>"` and `"goto <id> <step name>"` on
  any element click-drive the stepper with that `id`; inside a stepper the `<id>` may be omitted. An
  invoker that is `disabled`, `aria-disabled="true"` or inert, a click a listener already prevented,
  and a `next`/`previous` whose `<id>` names no stepper do nothing.
- Events: `lr-before-step-change` (cancelable) and `lr-step-change`, both
  `detail: { name, previousName, step, previousStep }`. A request listener can change
  `active` or invalidate the destination before it commits. If multiple requests occur
  before a render, the after-event reports the transition between the rendered steps.
  The new position ("Step 2 of 3") is announced politely.
- Slot: default (`<lr-step>` elements). Extra parts: `stepper`, `summary` (visually hidden "Step X of Y"),
  `steps` (the step list; the same node as `base`).
- Custom properties for child mode: `--lr-stepper-marker-size`, `--lr-stepper-connector-color`,
  `--lr-stepper-connector-active-color`, `--lr-stepper-connector-width`, `--lr-stepper-connector-gap`,
  `--lr-stepper-step-gap`. Each also accepts its legacy unprefixed fallback alias (`--marker-size`,
  `--connector-color`, `--connector-color-active`, `--connector-width`, `--connector-gap`, and `--gap`
  for the stacked step spacing); the `--lr-stepper-*` property wins when both are set.
- Custom states: `:state(completed)` (every step completed, in either mode), `:state(loading)` (a child
  step is loading) and `:state(stacked)` (the steps are laid out vertically, however that came about),
  e.g. `lr-stepper:state(stacked) { --gap: 1.5rem; }`.
- New string keys: `stepperSteps`, `stepperStepPosition` (`{current}`/`{total}`), `stepperStateLoading`,
  `stepperStateDisabled` (plus the existing completed/pending/locked keys for status text).

**Properties:**

- `steps: readonly LyraStepItem[] = []` (attribute: false) — `LyraStepItem { stepId: string; label:
string; state: LyraStepState; disabled?: boolean | undefined; title?: string | undefined; icon?: unknown }`, where
  `LyraStepState` is `'pending' | 'current' | 'completed' | 'error'`. `disabled` independently gates
  activation and roving focus, so locking a current/completed/error step does not erase its progress.
  `title` is an optional native tooltip for the step's button (e.g. explaining why a `disabled` step
  is locked) — omit it for no `title` attribute at all, not an empty string. `icon` is an optional
  leading topic glyph (a `TemplateResult`, an emoji string, etc. — not restricted to a square icon)
  rendered as inert, `aria-hidden` decoration in the `step-icon` part, additionally to — never
  instead of — the state-driven `step-index`/`step-check` glyph. It provides no independent action
  or accessible name. Input is read through a realm-neutral bounded schema snapshot (at most 256
  positions); malformed/hostile entries are skipped while valid neighbors survive, and the frozen
  returned array/records never alias caller-owned objects. Duplicate step IDs are supported as
  ordered occurrences because selection detail always includes `index`; keyed rendering and focus
  restoration correlate `{ stepId, index }` so a refresh retains the focused duplicate occurrence.
  Empty (the default) renders nothing. Each step also carries a visually hidden, localized state
  text (`Completed`, `Error`, `Not started`, plus `Locked` for an interactive `disabled` step), so
  progress is never conveyed by colour or an `aria-hidden` glyph alone; the current step stays
  announced through `aria-current="step"`. The keys are `stepperStateCompleted`, `stepperStateError`,
  `stepperStatePending` and `stepperStateLocked`. A held Enter/Space activates once.
- `orientation: 'horizontal' | 'vertical' | 'auto' = 'horizontal'` (reflected) — `'horizontal'` (the
  default) lays steps out in a row (Left/Right, RTL-aware, navigate); `'vertical'` stacks them
  (Up/Down navigate instead, no RTL swap needed); `'auto'` rows them and stacks them whenever the
  measured width cannot give each step about 6em. The axis used at/above `orientationBreakpoint` (or
  always, when that's unset). An unsupported attribute value falls back to `'horizontal'`, as an
  unsupported `narrow-orientation` or `orientation-breakpoint-basis` falls back to its default.
- `orientationBreakpoint?: number | string` (attribute `orientation-breakpoint`) — opt-in inline-size
  breakpoint measured on `[part='base']`; unset (the default) means no behavior change at all, and
  no `ResizeObserver` is armed unless `orientation` is `'auto'`. Below it, `narrowOrientation` becomes the effective axis instead of
  `orientation`. Accepts a bare pixel number (`900`, `orientation-breakpoint="900"`) or a CSS length
  string: `'900px'`, `'56.25rem'`, `'3em'`. Under the default `orientationBreakpointBasis='container'`,
  `rem` resolves against the document root's **computed** font size (the rule a `@container` query
  follows) and `em` against this element's own computed font size. The length is **re-resolved on
  every measurement**, never cached at first render, so a root font-size change moves the crossing
  width with no invalidation step on the consumer's side. Anything that isn't a resolvable length
  behaves exactly as unset (no observation, no `data-effective-orientation`): `''`, `'auto'`,
  garbage, a non-finite number, and deliberately `%`, `vw`/`vh` and `calc()` — a viewport-relative
  threshold would mix reference boxes against a measurement of the element's own allocation. Mirrors
  `<lr-multi-split>`'s identically-named contract, unit handling included.
- `orientationBreakpointBasis: 'container'|'viewport' = 'container'` (reflected, attribute
  `orientation-breakpoint-basis`) — which box `orientationBreakpoint` is compared against. `'container'` measures the stepper's own
  `[part='base']` via `ResizeObserver`, comparing strictly `<`; `'viewport'` evaluates
  `matchMedia('(max-width: <breakpoint>)')`, arms no `ResizeObserver`, and compares inclusively
  (`<=`) per native `max-width` semantics. **A stepper given a fixed width in a row layout cannot
  react to that row stacking by measuring itself — its own width never changes — so that case
  requires `'viewport'`.** Relative units also differ by basis: inside a media query they resolve
  against the browser's _initial_ font size, ignoring `html { font-size }`, which is precisely why
  `'viewport'` matches a CSS `@media` rule authored with the same length. Mirrors `<lr-multi-split>`'s
  identically-named contract.
- `narrowOrientation: 'horizontal' | 'vertical' = 'vertical'` (reflected, attribute
  `narrow-orientation`)
- `wrapLabels: boolean = false` (reflected, attribute `wrap-labels`) — when true, allows long
  labels to wrap when the effective orientation is vertical. The default preserves single-line
  labels, and horizontal labels remain single-line even when this is enabled. Set this when a
  narrow or localized vertical stepper would otherwise clip labels or overflow its allocation.
- `readonly: boolean = false` (reflected) — renders the same `steps` data as a passive progress
  display instead of a navigable control. Each step becomes a non-interactive item inside its
  existing `role="listitem"` wrapper rather than a `<button>`: no `tabindex` (the only tab stop
  left is a horizontal strip of `steps` data that overflows, so it can be scrolled by keyboard), no `aria-disabled`, no click or Enter/Space activation, and therefore no
  `lr-step-select` — including from a synthetic click dispatched at `::part(step)`.
  Arrow/Home/End become a no-op and no longer call `preventDefault()`, so Space keeps scrolling
  the page the way it does anywhere else in static content. Everything that describes _progress_
  is untouched: the `step-index` chip, the `step-check` glyph, the optional `step-icon`, the
  per-step `title`, `aria-current="step"` on the current step, and every `--lr-stepper-*` custom
  property. It is deliberately **not** a disabled treatment — `disabled` means "you may not do
  this", read-only means "there is nothing to do here" — so a read-only step keeps normal opacity
  and only loses its pointer cursor, matching `<lr-slider>`'s and `<lr-rating>`'s own `readonly`.
  A per-step `disabled` flag is inert while read-only for the same reason: there is no activation
  left for it to gate, so it adds no dimming, and the step still shows its progress state. A
  focused step loses focus when `readonly` is turned on mid-session, because the control holding
  it stops existing; nothing is left stranded in the tab order.
- `effectiveOrientation: 'horizontal' | 'vertical'` (readonly getter) — the live layout/navigation
  axis actually in effect; identical to `orientation` whenever `orientationBreakpoint` is unset or
  doesn't resolve to a length and `orientation` is not `'auto'`. Also reflected as `data-effective-orientation` (only present while
  `orientationBreakpoint` resolves to a usable length or `orientation` is `'auto'`). A hidden
  stepper (`display: none` on it or an ancestor) keeps its current axis until it renders again.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name applied to the
  `role="list"` step strip; attribute-reflects from a host-level `aria-label`. Unset, the list
  renders without an `aria-label` (there is no localized default name); an explicitly empty
  attribute remains empty rather than being treated as absent.

**Events:** `lr-step-select` (`detail: { stepId, index }`) — fired on click, or Enter/Space while
focused, on a non-`disabled` step. Never fired while `readonly`. It is non-cancelable because the
component takes no default action to veto: it never mutates `steps`. `lr-stepper-orientation-change`
(`detail: { orientation }`) — fired only when an enabled `orientationBreakpoint`, or
`orientation="auto"`, actually changes `effectiveOrientation`; never for the initial axis. In child mode, cancelable `lr-before-step-change`
(`detail: { name, previousName, step, previousStep }`) fires before `active` changes —
`preventDefault()` keeps the current step — and `lr-step-change` (same detail) fires after `active`
changed and the steps re-rendered.

**Slots:** none in data-driven mode; the default slot takes `<lr-step>` children in child mode.

Child steps with a native `hidden` attribute are omitted from numbering, progress summaries,
linear sequencing, and navigation. `goTo()` ignores a hidden destination, and `next()`,
`previous()` and the direction keys skip hidden children. If `active` names a hidden step,
the first visible step is shown as current until the named step is visible again. Hiding
the current step instead moves `active` to the next reachable visible step (else the previous
one) and fires `lr-step-change` without a preceding `lr-before-step-change`; focus on the hidden
step follows it. Showing the step again does not move `active` back.

**CSS parts:** `base` (root wrapper, `role="list"`), `step-item` (the `role="listitem"` wrapper for
one step), `step` (a single native button — or a non-interactive `<div>` carrying the same part
while `readonly`; the current step carries `aria-current="step"` and every
other step carries `aria-current="false"`),
`step-icon` (optional inert, `aria-hidden` leading topic glyph from the step's `icon` field; only
rendered when the step has one, additionally to — never instead of — `step-index`/`step-check`),
`step-index` (the numbered index chip, shown for `pending`/`current`/`error` steps), `step-check`
(the completed-checkmark glyph, shown for `completed` steps instead of `step-index`), `step-label`
(the step's label text).

Further CSS parts: `stepper`: Child mode: the outer wrapper, a `<nav>` landmark while `clickable`,
otherwise a labelled `role="group"`. `summary`: Child mode: visually hidden "Step X of Y" text for
assistive technology.

**Themeable custom properties:** `--lr-stepper-step-padding` (default `var(--lr-space-2xs)`), `--lr-stepper-step-radius` (default
`var(--lr-radius)`) and `--lr-stepper-step-min-block-size` (default `auto`) size the step targets.
`--lr-stepper-justify` (default `normal`) aligns the steps while they fit, for example `center` or `space-between`;
overflowing steps stay aligned to the start.
`--lr-stepper-step-color` (default `var(--lr-color-text-quiet)`) sets resting step text.

`--lr-stepper-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-stepper-hover-color` (default
`var(--lr-color-text)`) style a hovered non-disabled step. `--lr-stepper-active-bg` (default
`color-mix(in oklab, var(--lr-stepper-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner)
var(--lr-color-mix-active))`) and `--lr-stepper-active-color` (default `var(--lr-color-text)`)
style a pressed non-disabled step. `--lr-stepper-current-color` (default `var(--lr-color-text)`) —
text color of the `current` step. `--lr-stepper-current-font-weight` (default
`var(--lr-font-weight-semibold)`) — font weight of the `current` step's label.
`--lr-stepper-error-color` (default `var(--lr-color-danger)`) —
text color of an `error` step. `--lr-stepper-current-index-bg` (default `var(--lr-color-brand)`) and
`--lr-stepper-current-index-color` (default `var(--lr-color-on-brand)`) — background and text color
of the `current` step's numbered `step-index` chip. The text color reads the dedicated on-brand
foreground token, not `--lr-color-surface`, so the chip stays legible in dark mode and under forced
colors, where surface and on-brand diverge. `--lr-stepper-index-border` (default `none`; `--lr-stepper-current-index-border` and `--lr-stepper-error-index-border` fall back to it) draws a border on the index circle without resizing it. `--lr-stepper-index-bg` / `--lr-stepper-index-color`
(defaults `var(--lr-color-neutral-fill-normal)` / `var(--lr-color-neutral-on-normal)`) paint every
other step's index, `--lr-stepper-error-index-bg` / `--lr-stepper-error-index-color` (same defaults)
an `error` step's index, and `--lr-stepper-check-color` (default `var(--lr-color-success)`) the
completed check mark. Each is an inline `var()` fallback at the point
of use, never declared on `:host`, so it can be set on the element or on any ancestor; and each is
scoped to its own `data-state`, so recoloring the current step leaves `pending`/`completed`/`error`
steps alone. The hooks exist because `::part(step)[data-state='current']` is invalid CSS — Shadow
Parts forbids an attribute selector after `::part()`.
`--lr-scroll-fade-size` (default `2rem`) controls the decorative horizontal overflow fade, which is
disabled under forced-colors while the native scroll owner remains available. Otherwise shared tokens —
`--lr-space-m`/`-xs`/`-2xs`,
`--lr-color-text-quiet`/`-text`/`-danger`/`-brand`/`-on-brand`, `--lr-radius`/`-pill`,
`--lr-font-size-xs`, `--lr-font-weight-semibold`, `--lr-opacity-disabled`,
`--lr-focus-ring-*`.

**Optional peer deps:** none.

```html
<lr-stepper></lr-stepper>
<script type="module">
  const stepper = document.querySelector("lr-stepper");
  stepper.steps = [
    { stepId: "account", label: "Account", state: "completed" },
    { stepId: "billing", label: "Billing", state: "current" },
    { stepId: "review", label: "Review", state: "pending" },
  ];
  stepper.addEventListener("lr-step-select", (e) =>
    console.log(e.detail.stepId, e.detail.index)
  );
</script>
```

**Known gotchas:**

- `orientationBreakpointBasis='container'` (the default) observes **the stepper's own allocated
  inline size**, so it fits a stepper that is the sole flex/grid item in its measured container. It
  does **not** fit a stepper sitting beside a fixed-width sibling in a row that stacks via a CSS
  `@media` rule: while the row is a row, the stepper's width shrinks with the viewport; the instant
  the row stacks (a pure-CSS event no component can observe) it jumps to the _full_ row width —
  wider than it was just before the transition. Because the measured width is not monotonic across
  that transition, no single container threshold both stays wide while the row is a row and goes
  narrow exactly when it stacks — and a fixed-width sibling is worse still, since its own width
  never changes with the viewport at all, so no container breakpoint on it can ever react to the
  stacking. Use `orientationBreakpointBasis='viewport'` for that layout — give the stepper and its
  sibling the same `orientation-breakpoint` and `orientation-breakpoint-basis='viewport'` and they
  flip together, in lockstep with the CSS rule that stacks the row:
  ```html
  <lr-stepper
    orientation-breakpoint="56.25rem"
    orientation-breakpoint-basis="viewport"
  ></lr-stepper>
  <lr-multi-split
    orientation-breakpoint="56.25rem"
    orientation-breakpoint-basis="viewport"
  ></lr-multi-split>
  <style>
    @media (max-width: 56.25rem) {
      .shell {
        flex-direction: column;
      }
    }
  </style>
  ```
- in data-driven mode there's no built-in "step forward/back" method — advancing the wizard is
  entirely the host's job: react to `lr-step-select` (or its own Next/Back buttons) and reassign
  `steps` with updated `state` values. Child mode has `next()`, `previous()` and `goTo()`.
- The stepper exposes ordered progress/navigation semantics (`list`/`listitem` plus native step
  buttons), not tabs: it owns no tab panels. Roving tabindex and orientation-aware arrow-key
  navigation remain available independently of those semantics.
- Left/Right (horizontal) and Up/Down (vertical) are mutually exclusive per `orientation` — there's
  no single set of keys that works in both.

---
