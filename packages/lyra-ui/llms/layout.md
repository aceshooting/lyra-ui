## `lr-multi-split`

The floating drawer enters the browser top layer within the split's allocation. An intrinsically
sized split reserves its opening block-size footprint until the drawer closes; definite parent
sizes, scrolling, and resizing remain live.

The floating pane remains interactive when opened outside an existing native `dialog.showModal()`. An internal native modal surface preserves the authored host and content; Escape, close vetoes, and focus return keep their usual behavior. Ordinary inline rendering is unchanged.

Resizable panels for dashboard layouts. Direct **light-DOM children are the panels**; a divider is
auto-inserted between each adjacent pair. Panels participating in persistence carry a unique,
nonempty, whitespace-stable `panel-id`; this business identity stays independent from the platform
`id` attribute and is never rewritten.

Feasible `minPx` floors also constrain flex shrinking after the divider target gutters take their
allocation: a 600px split with a 40px divider can render panels of 300px and 260px. If the floors
cannot fit, the remaining panel space is shared proportionally instead of overflowing. The budget
follows allocation and the actual divider geometry, including font-relative tokens resolved in the
divider's own font context. Panel font sizes do not change that gutter budget; stored percentages,
initialization precedence, and resize event values retain their existing meaning.

In responsive `collapse="start"`/`"end"` mode, the divider beside a floating panel takes no
layout track whether its drawer is open or closed. It remains a programmatically focusable
separator for focus recovery. Rail mode keeps the divider track because both panes remain visible.

Granular import: `@aceshooting/lyra-ui/components/lr-multi-split.js`.
The Lyra-original v9 identity migration is mechanical: `lr-split` → `lr-multi-split`,
`LyraSplit` → `LyraMultiSplit`, generic container authoring types → the corresponding
`LyraMultiSplit*` names, identity-specific `lr-split-*` events → `lr-multi-split-*`, and
`--lr-split-*` hooks/storage keys → `--lr-multi-split-*`/`lr-multi-split:*`. The separate mirrored
`lr-split-panel`, its `LyraSplitPanel` class, `LyraSplitPanelSnapFunction`, and `SNAP_NONE` are unchanged.

With a definite block size, each direct panel owns a native `overflow: auto` scroll surface.
Unconstrained panels have a zero block minimum, so long content stays inside the split rather than
escaping into following content. Set `overflow` directly on an individual panel when its content
needs a different scrolling surface.

A focused enabled divider consumes every handled resize key, including when a listener vetoes the proposal and when the step is fully clamped at a bound; a fully clamped step still prevents the browser default (so the page does not scroll) but leaves sizes and persistence untouched.
Alt, Ctrl, and Meta chords, IME composition, and previously handled key events pass through.

**Properties:**

- `sizes: number[] = []` (attribute: false — percentages per panel, auto-computed equally if
  omitted/mismatched). The four collection properties (`sizes`, `defaultSizes`, `panelConstraints`,
  `collapsedPanels`) read any non-array assignment (`null`, `undefined`, a record, a `Set`) as an
  empty array instead of failing.
- `defaultSizes: (number | string)[] = []` (attribute: false) — initialization-only fallback: a
  valid restored `storageKey` layout wins first; otherwise a valid `defaultSizes` wins over equal
  distribution. Initialization occurs on the first update so framework property bindings committed
  after connection in the same turn — including `defaultSizes` and `storageKey` — are honored
  before the layout becomes live. Later reassignment never overwrites live drag/persisted state —
  set it once, at mount. Each entry is either a plain **number** (percent-of-container, validated unchanged: a
  pure-number array that does not sum to ~100, e.g. `[30, 60]`, is still rejected and falls through
  to the equal split) or a CSS **length string** (`'200px'`, `'20%'`, `'3rem'`). When at least one
  entry is a length string, every entry is resolved through the public contextual
  `resolveCssLength()` utility (`%` against the measured container, `rem`/`em` against the
  owner-document/host, and `vw`/`vh` against the owner window), then normalized to percentages
  before the same validation applies — so `['200px', '300px']` on a 500px container initializes to
  `[40, 60]`.
- `disabled: boolean = false` (reflected) — disables pointer and keyboard resizing on every divider.
- `min: number = 10` (min % per panel) — a non-finite value falls back to `10`; a negative one
  clamps to `0`.
- `orientation: 'horizontal'|'vertical' = 'horizontal'` (reflected) — the axis used at/above
  `orientationBreakpoint` (or always, when that's unset). This and the other reflected closed sets
  (`narrowOrientation`, `orientationBreakpointBasis`, `collapse`, `collapseBreakpointBasis`) resolve
  an unsupported attribute value or property write to their default and repair the attribute.
- `orientationBreakpoint?: number | string` (attribute `orientation-breakpoint`) — opt-in inline-size
  breakpoint measured on `[part='base']`; unset (the default) means no behavior change at all, and
  no `ResizeObserver` is armed. Below it, `narrowOrientation` becomes the effective axis instead of
  `orientation`. Accepts a bare pixel number (`900`, `orientation-breakpoint="900"`) or a CSS length
  string: `'900px'`, `'56.25rem'`, `'3em'`. Under the default `orientationBreakpointBasis='container'`,
  `rem` resolves against the document root's **computed** font size (the rule a `@container` query
  follows) and `em` against this element's own computed font size. The length is **re-resolved on
  every measurement**, never cached at first render, so a root font-size change moves the crossing
  width with no invalidation step on the consumer's side. Anything that isn't a resolvable length
  behaves exactly as unset (no observation, no `data-effective-orientation`): `''`, `'auto'`,
  garbage, a non-finite number, and deliberately `%`, `vw`/`vh` and `calc()` — a viewport-relative
  threshold would mix reference boxes against a measurement of the element's own allocation. For a
  genuinely viewport-relative breakpoint set `orientationBreakpointBasis='viewport'` instead.
- `orientationBreakpointBasis: 'container'|'viewport' = 'container'` (reflected, attribute
  `orientation-breakpoint-basis`) — which box `orientationBreakpoint` is compared against. `'container'` measures this component's own
  `[part='base']` via `ResizeObserver` and compares strictly `<`. `'viewport'` evaluates
  `matchMedia('(max-width: <breakpoint>)')` and arms no `ResizeObserver` for the orientation feature
  at all, so the shared observer stays armed only for `collapse`; its comparison is inclusive (`<=`),
  because that is what native `max-width` means — deliberate, so the crossing point matches a CSS
  `@media` rule authored with the same length exactly.
  **`rem`/`em` mean different things under the two bases, and this is the reason `'viewport'` exists.**
  Inside a media query, relative units resolve against the browser's _initial_ font size and ignore
  any `html { font-size }` override; under `'container'` they resolve against live computed font
  sizes. The two agree unless an app re-points the root font size. So when the breakpoint must stay
  in lockstep with a CSS `@media` rule, `'viewport'` is the exact match — the browser evaluates the
  same query, live, across browser zoom and user font-size preferences, with no px re-derivation.
- `narrowOrientation: 'horizontal'|'vertical' = 'vertical'` (reflected, attribute `narrow-orientation`)
- `effectiveOrientation: 'horizontal'|'vertical'` (readonly getter) — the live resize/layout axis
  actually in effect; identical to `orientation` whenever `orientationBreakpoint` is unset or
  doesn't resolve to a length. Also reflected as `data-effective-orientation` (only present while
  `orientationBreakpoint` resolves to a usable length).
- `storageKey?: string` (attribute `storage-key`) — persists a versioned list of `{ panelId, size }`
  records to `localStorage` under `` `lr-multi-split:${key}:panels` ``. While a panel is folded
  (`collapsedPanels`) the record is version 2 and a folded panel's entry adds `collapsed: true` and
  the `expandedSize` it returns to; with nothing folded the original version-1 shape is written, and
  both versions restore. Every direct panel must have
  a unique, nonempty, whitespace-stable `panel-id`; a missing, surrounding-whitespace, or duplicate identity fails persistence closed without
  disabling the live split. Restores and same-instance membership reconciliation follow `panelId`,
  so a reorder/replacement never transfers a saved size to a different business panel.
- `panelConstraints: (LyraMultiSplitPanelConstraint | null)[] = []` (attribute: false) — `LyraMultiSplitPanelConstraint { minPx?:
number; maxPx?: number; minPercent?: number; maxPercent?: number }`, index-aligned with `sizes`; a
  `null`/missing entry (or an omitted bound within an entry) leaves that side of that panel purely
  percent-based (the existing `min`-only behavior). Combining a px and a percent bound on the same
  side resolves to the stricter one (larger for min, smaller for max) via a native CSS `max()`/`min()`
  in the rendered `clamp()` flex-basis. `sizes`, the `lr-resize` payload, and localStorage persistence
  stay percent-based regardless — only the effective drag/keyboard clamp bounds (and the rendered
  `flex-basis`, via a native CSS `clamp()` across container resizes) change for a constrained panel.
  Pixel minimums also account for live divider dimensions. Bounds on neighboring panels remain
  active during collapse transitions, including when constraints are updated from an
  `lr-multi-split-collapse-change` handler.
- `collapse: 'start'|'end'|'none' = 'none'` (reflected) — opt-in responsive collapse for one panel:
  `'start'`/`'end'` is a _logical_ position (RTL-aware, matching CSS logical properties — the panel at
  the document's visual leading/trailing edge, not a raw array index). `lr-multi-split` only owns the
  width-collapse mechanics/state signaling below; it renders no icon-only UI itself — the collapsing
  panel's own slotted content is expected to adapt itself (e.g. via its own `@container` query reading
  the panel's clamped width or `data-collapse-state`, see below).
- `railWidth: string = '3.5rem'` (attribute `rail-width`) — the fixed CSS length the collapsing panel
  clamps to in `'rail'` state. Removing the attribute, or assigning a blank or non-string value,
  restores `'3.5rem'`.
- `railBreakpoint: number | string = 640` (attribute `rail-breakpoint`) — below this width, the
  collapsing panel switches from its normal drag-resizable percent width to the fixed `railWidth`.
  Accepts a bare pixel number (`640`, `rail-breakpoint="640"` — the original form) or a CSS length
  string: `'640px'`, `'68.75rem'`, `'3em'`. Under the default `collapseBreakpointBasis='container'`
  it is compared against this component's own measured `[part='base']` inline size (a
  `ResizeObserver`, active only while `collapse !== 'none'`), and `rem` resolves against the
  document root's **computed** font size while `em` resolves against this element's own; the length
  is re-resolved on every measurement, never cached. Anything the grammar rejects — `''`, `'auto'`,
  garbage, a non-finite number, and deliberately `%`, `vw`/`vh`, `calc()` and `var()` — falls back
  to the `640` default rather than switching the feature off (unlike `orientationBreakpoint`, this
  breakpoint has a documented default to fall back to). A negative length is floored at `0`, i.e.
  never crossed. Must stay above `floatBreakpoint` — an inverted pair is sanitized by raising this
  one to match, collapsing the `'rail'` band away rather than reporting a wide container as
  collapsed.
- `floatBreakpoint: number | string = 400` (attribute `float-breakpoint`) — below this narrower
  width, the collapsing panel instead becomes an absolutely-positioned overlay ("floating card") on
  top of the other pane(s), removed from the normal flex flow; the sibling(s) take the full width.
  Same accepted forms, basis, and sanitization as `railBreakpoint`; an unparseable value falls back
  to the `400` default.
- `collapseBreakpointBasis: 'container'|'viewport' = 'container'` (reflected, attribute
  `collapse-breakpoint-basis`) — which box `railBreakpoint`/`floatBreakpoint` are measured against. `'container'` observes this
  component's own `[part='base']` inline size via `ResizeObserver` and compares strictly `<`;
  `'viewport'` evaluates `matchMedia('(max-width: <breakpoint>)')` for each of the two thresholds,
  which is inclusive (`<=`) — native `max-width` semantics, deliberately, so the crossing point
  matches a CSS `@media` rule authored with the same length exactly. Use `'viewport'` to collapse in
  step with a page-level responsive layout (a shell whose own `@media` rules restack at the same
  width) rather than with this split's own allocation; it is also what lets the browser resolve a
  `rem` breakpoint with real `@media` semantics (against the _initial_ font size, ignoring an
  `html { font-size }` override). Both bands are classified from both queries together on every
  change, so a fast resize crossing both thresholds at once still lands on one correct state and
  fires `lr-multi-split-collapse-change` once; under `'viewport'` the first paint is already correct — no
  `ResizeObserver` round-trip — and that initial state is not announced as a transition.
- `collapseState: 'wide'|'rail'|'floating'` (reflected, attribute `collapse-state`) — a public
  accessor with force/auto semantics mirroring `<lr-app-rail>`'s `mode`: normally derived
  automatically from the measured container width, but assigning it a concrete value pins it there
  (stopping automatic breakpoint tracking) — useful for a consumer-driven toggle (e.g. a button that
  forces `'floating'` regardless of width). Assigning the write-only `'auto'` sentinel releases the
  pin and immediately re-derives the state from the current measured width; the getter never returns
  `'auto'`. Removing the `collapse-state` attribute, or assigning any other unknown value, behaves
  like `'auto'`. This is an **effective** state: while `collapse='none'` or fewer than two panels exist,
  the getter/reflected attribute stays `'wide'` and forced rail/floating intent produces no event,
  marker, backdrop, focus trap, or scroll lock. Enabling an eligible pane can make retained forced
  intent effective; disabling/removing it transitions back to `'wide'`, closes `open`, releases
  overlay ownership, and restores focus.
- `open: boolean = false` (reflected) — whether the `'floating'` collapse state's drawer is shown.
  While `collapseState` is `'floating'` and `open` is `false` (the default), the collapsing panel
  renders nothing (`hidden`, out of the accessibility tree) instead of an always-visible overlay card — not just visually hidden; this holds even
  against an author `display` rule targeting the panel directly. Setting `open = true` reveals it as a
  focus-trapped floating panel with a `[part="backdrop"]` scrim; Escape or a backdrop click
  proposes a cancelable close before changing `open`. While open, the floating panel is the modal root and every sibling pane
  behind it is inert. Leaving `'floating'` while `open` is still `true` also closes it, the same
  way `<lr-app-rail>` closes its mobile overlay when leaving `'mobile'` while open.
- `trigger: HTMLElement | null = null` (attribute: false) — external launcher associated with the
  collapsing pane. Takes precedence over `for`; wire its click to `togglePane()` yourself. The
  launcher receives `aria-controls` pointing to the pane and `aria-expanded`: `true` for wide or
  open floating panes, `false` for rail or closed floating panes. Closing the floating drawer returns
  focus to the launcher, including a deferred retry after the close update for a launcher re-shown
  in response to it. The retry only reclaims focus still lost to the page (`<body>`), still on the
  element the close first returned it to, or inside the closed pane; focus the application moves
  elsewhere in the meantime — including into another pane of the split — is kept. Existing author
  ARIA is restored when the association is released, collapse is disabled, or the split
  disconnects. A pane without an id receives a temporary one, removed when the association ends
  unless the author changed it; when the collapsing pane changes (a new `collapse` value, or panels
  added or removed), the association moves to the new pane and the temporary id leaves the old one.
  Leaving both association properties unset preserves existing behavior.
- `for: string = ''` — id of an external launcher in the split's document or shadow root; resolved
  on updates and when the drawer opens or closes. A direct `trigger` reference takes precedence. The
  split does not watch its root for the id to appear: a launcher inserted after the split has
  rendered is picked up on the split's next update, so call `requestUpdate()` after inserting it.
- `releasePinOnBreakpoint: boolean = false` (attribute `release-pin-on-breakpoint`, reflected) — opts a
  pinned `collapseState` in to releasing itself when the layout it was made for is gone: either the
  measured collapse band changes to a different one than the pin was made in, or
  `effectiveOrientation` crosses `orientationBreakpoint`. The pin is dropped exactly as if `'auto'`
  had been assigned and the state re-derives from the current measurement, firing
  `lr-multi-split-collapse-change` when that is a real transition. Re-measuring the same band never
  releases a pin, so ordinary resizing inside one band leaves it alone. Left unset (the default), a
  pin survives every band and orientation change until a consumer writes `'auto'` — the pre-existing
  behavior.
- `collapsedPanels: string[] = []` (attribute: false) — the `panel-id`s of panels folded to a narrow
  rail strip by a host control, at any container width and for any panel (not only an edge one).
  Empty (the default) leaves every panel unfolded. A collapsed panel clamps along the resize
  axis to `--lr-multi-split-collapsed-panel-size` (default `var(--lr-size-2-5rem)`), carries a
  `data-panel-collapsed` marker, clips its overflow, and stays rendered: the panel's own content
  paints the strip (a rotated title, an expand control) under `[data-panel-collapsed]` and takes its
  full content out of the tab order itself (for example `display: none` or `inert` on the hidden
  region). Its share moves to the open panels in proportion to their sizes, never past a panel's
  `panelConstraints` maximum (a capped panel's surplus goes to the others); its `sizes` entry reads
  `0` while folded, and expanding restores the share it had when it folded, reclaimed from the open
  panels' room above their minimums. Requires the full `panel-id` identity model (otherwise the set
  is ignored); unknown ids are ignored, and at least one panel stays open (a set naming every panel
  leaves the last one open). Assigning it is silent, like `sizes`; a `sizes` assignment made
  together with it may already describe the fold (zero entries for the folded panels), otherwise a
  `sizes` value with a non-zero entry for a folded panel is rejected like any invalid layout. A
  valid `storageKey` layout restores the stored set only while `collapsedPanels` was never
  assigned: any binding, including an explicit empty list, stays authoritative over the stored set.
  Assigning an empty list after initialization expands every panel using its saved share. The
  responsive `collapse` pane is independent: while it is `'rail'`/`'floating'` its own state governs
  that panel, and a per-panel fold of the same panel shows again once it is `'wide'`.

**Methods:** `expandPane()`, `collapsePane()` and `togglePane()` drive the collapse feature
semantically, each picking the mechanism the pane's *current band* provides rather than its pinned
state: inside the `floatBreakpoint` band that is the overlay drawer (`open`), above it it is the
`collapseState` pin (`'wide'` expanded, `'rail'` collapsed). `togglePane()` reads the pane's current
presentation — `'wide'` counts as expanded, `'rail'` as collapsed, `'floating'` as expanded exactly
while `open` — so toggling a pane pinned to `'rail'` after the container narrowed into the floating
band opens the drawer instead of doing nothing visible. All three are no-ops while `collapse='none'`
or fewer than two panels exist, none creates a pin the band already produces, and a pin one of them
cancels is released rather than replaced, so an expand/collapse cycle leaves automatic breakpoint
tracking as it found it. They emit no `lr-toggle`, matching the existing rule that a direct `open`
write does not. They are named `…Pane()` rather than `expand()`/`collapse()`/`toggle()` because
`collapse` is already the pane-selection property, following `<lr-page>`'s `showNavigation()` trio.
The component still renders no trigger of its own — wire these to your own control.

`collapsePanel(panel)`, `expandPanel(panel)` and `togglePanel(panel)` fold and unfold one panel of
`collapsedPanels`; `panel` is its `panel-id` or the panel element. Each applies synchronously:
`sizes` is redistributed, the layout persists under `storageKey` (with the collapsed set), the panel
is decorated, and `lr-multi-split-panel-collapse-change` fires. Each returns whether anything
changed: `false` for an unknown panel, one already in the requested state, the last open panel, or a
split without valid `panel-id`s. Called before the first update, they only record the request,
silently. Wire them to a chevron in each panel's header and mirror the fold onto that control's
`aria-expanded` from the event or the `data-panel-collapsed` marker:

```js
split.addEventListener('lr-multi-split-panel-collapse-change', (event) => {
  const { panelId, collapsed } = event.detail;
  const toggle = split.querySelector(`[panel-id="${panelId}"] .toggle`);
  toggle.setAttribute('aria-expanded', String(!collapsed));
});
toggleButton.addEventListener('click', () => split.togglePanel(toggleButton.closest('[panel-id]')));
```

`collapse`'s three resulting states — `'wide'` (default, plain layout) / `'rail'` / `'floating'`
— are exposed as: a `data-collapse-state` attribute on both the host and the collapsing panel element
itself (absent for `'wide'`/`collapse="none"`); and the `lr-multi-split-collapse-change` event below. The
divider adjacent to the collapsed panel is drag/keyboard-disabled (`aria-disabled="true"`) while
collapsed. Beside a `'floating'` pane (drawer open or closed) that divider also takes no track and
paints no hairline, so the other pane(s) fill the split; beside a `'rail'` pane it keeps both. A
consumer `::part(divider)` or `::part(base)` rule that sets `flex`, a minimum size, padding, border,
`gap` or `::before` content can re-open that gutter; scope such a rule with
`lr-multi-split:not([data-collapse-state="floating"])`, which covers every divider of the split, not
only the one beside the pane. `collapse="none"` (the default) is byte-for-byte identical to
pre-collapse-feature behavior.

`dividerLabel?: (index: number, panelCount: number) => string` (attribute: false) customizes the
localized accessible label generated for each auto-inserted divider; a blank result or a throw falls
back to the localized default.

**Events:** `lr-resize-request` (cancelable; `detail: { sizes }` is the proposed constrained size
array from a divider drag or keyboard step. Call `preventDefault()` to leave `sizes` and its
persisted layout unchanged. A listener that changes the sizes, panel sequence, or resize constraints
supersedes the pending proposal. It is not emitted when a consumer assigns `sizes` directly or a
keyboard/pointer proposal clamps to the already-current sizes),
`lr-resize` (non-cancelable; the same `detail: { sizes }`, emitted after an accepted drag movement
or keyboard step commits. A genuine pointer gesture has one terminal persistence write on
`pointerup`; no-move, fully clamped, vetoed, canceled, and lost-capture gestures have none; direct
`sizes` assignments stay silent), `lr-resize-change` (non-cancelable; `detail: { sizes }`, once after each
keyboard step and once on pointer release after a drag that changed sizes, right after persistence — the
hook for "save when the drag ends"). All three resize events bubble composed: a listener on an ancestor
split should ignore events whose `target` is not the split (for example the `lr-resize-request` of an
`lr-dock-panel` nested in a pane carries `{ extent }`, not `{ sizes }`),
`lr-multi-split-collapse-change` (`detail: { state: 'wide'|'rail'|'floating' }`, fired only
on a real `collapse`-state transition, never on every resize/render. It fires *after* the collapsing
panel is decorated for the new state — its `data-collapse-state` marker, the closed drawer's `hidden`
flag and its owned inline sizing are all applied first — so a listener can read the panel
synchronously inside its own handler instead of deferring past `updateComplete`. Focus is also moved
out of a pane the new state hides (`'floating'` while closed) or clamps (`'rail'`) before the event
fires, landing on the first surviving pane that can take it, otherwise on one of the split's own
dividers, preferring one that stays enabled; focus anywhere other than the collapsing pane is untouched),
`lr-toggle-request` (cancelable; `detail: LyraMultiSplitToggleDetail = { expanded: boolean }`
contains the proposed drawer state). Escape/backdrop close proposals fire before `open` changes;
preventing the event or making a synchronous reentrant mutation aborts the proposal.
`lr-toggle` (non-cancelable; the same detail contains the resulting drawer state) fires after an
accepted change, or after a responsive transition leaves `floating` and forces `open` to false.
Forced closes emit no request. Direct `open` writes and no-op dismissals emit neither event,
`lr-multi-split-constraints-invalid` (`detail: LyraMultiSplitConstraintIssueDetail`, fired once per configuration when the
configured panel minimums/maximums cannot fit the track; resizing the container does not repeat it; the infeasible set is rejected for interaction and a
normalized percent minimum is used instead), `lr-multi-split-orientation-change` (`detail: { orientation }`,
fired only when an enabled `orientationBreakpoint` actually changes `effectiveOrientation`),
`lr-multi-split-panel-collapse-change` (`detail: LyraMultiSplitPanelCollapseChangeDetail = { panelId,
collapsed, collapsedPanels, sizes }`, an immutable snapshot fired when `collapsePanel()`,
`expandPanel()` or `togglePanel()` folds or unfolds a panel, after the redistributed `sizes` are
applied and persisted and the `data-panel-collapsed` marker is set; never for a direct
`collapsedPanels`/`sizes` assignment or a stored-layout restore)

**Slots:** default (each direct child element is one panel; set a unique `panel-id` on every child
when `storage-key` is used).

**CSS parts:** `base` (`position: relative`, so the `'floating'` state can anchor to it), `divider`
(carries `aria-disabled="true"` and is drag/keyboard-inert while its adjacent panel is collapsed;
while that panel is `'floating'` it takes no track and paints no line, but stays focusable as the
collapse-focus fallback; beside a `'rail'` panel it keeps both; beside a `collapsedPanels` panel it
instead resizes the nearest open panel on each side, reports that leading panel as `aria-valuenow`
and names those two panels in its label, and is disabled only when one side has no open panel),
`backdrop` (the `'floating'` drawer's scrim — only rendered while `collapseState === 'floating'` and
`open`)

**Themeable custom properties:** `--lr-multi-split-overlay-color` (default `var(--lr-color-overlay)`) —
the `'floating'` drawer's `[part='backdrop']` scrim; scoped to `[part='base']`, not the viewport.
`--lr-multi-split-divider-target-size` (default
`max(var(--lr-icon-button-size), var(--lr-size-3px))`) — the real flex track/gutter reserved for the
divider along the resize axis, except beside a `'floating'` pane. The visual rule is painted in its center; no pseudo-element
extends into either adjacent panel, so slotted controls retain pointer ownership up to their edge.
Set it on an ancestor to retune a split subtree or directly on one component; either public value
remains authoritative.
`--lr-multi-split-divider-thickness` (default `var(--lr-size-3px)`) sets the painted hairline's own
width, independent of `--lr-multi-split-divider-target-size` above — retuning one never changes the
other, so the WCAG 2.5.8 pointer target can never be shrunk by a thinner or thicker visual line.
`--lr-multi-split-divider-color` (default `var(--lr-color-border)`),
`--lr-multi-split-divider-hover-color` (default `var(--lr-color-brand)`), and
`--lr-multi-split-divider-active-color` (default
`color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))`)
theme the divider hairline's resting/hover/pressed color; the active color is only reachable while a
resize gesture is pressed (pointer capture holds `:active` for the whole gesture).
`--lr-multi-split-floating-panel-inline-size` overrides the `'floating'` collapse state's overlay
card `inline-size`, which otherwise mirrors its own live `sizes[i]` percent (i.e. what it renders
at in the `'wide'` state, so un-floating never jumps). Unset, the rendered geometry is unchanged;
set (e.g. on an ancestor), it wins over that percent at ordinary specificity, with no `!important`
needed against the inline style the component rewrites on every render.
`--lr-multi-split-floating-panel-inset` (default `0`) sets the `'floating'` drawer's distance from
`[part="base"]`'s edges, applied to both block insets and to whichever logical inline edge
`collapse` anchors the drawer to, so one declaration insets all three anchored edges; the free inline
edge stays governed by the panel's own width. Unset, the drawer is flush with its container exactly
as before.
`--lr-multi-split-collapsed-panel-size` (default `var(--lr-size-2-5rem)`) sets the rail a
`collapsedPanels` panel clamps to: its inline size in a horizontal split, its block size in a
vertical one. Set it on the split or an ancestor.
The open `'floating'` drawer paints the shared modal surface family like the `lr-page` and
`lr-app-rail` drawers: `--lr-overlay-surface` (default
`var(--lr-color-surface-container-highest)`) for its fill and `--lr-overlay-shadow-modal` (default
`var(--lr-shadow-l)`) for its elevation, so one ancestor declaration retints every modal panel.
Under forced colors it keeps a system-colour outline as its edge.
Otherwise shared tokens only.

**Optional peer deps:** none.

```html
<lr-multi-split storage-key="dashboard-main" min="15">
  <div panel-id="navigation">Panel A</div>
  <div panel-id="content">Panel B</div>
  <div panel-id="inspector">Panel C</div>
</lr-multi-split>
```

Keyboard: focus a divider (`Tab`), then `ArrowRight`/`ArrowLeft` (horizontal) or
`ArrowDown`/`ArrowUp` (vertical) to resize by a fixed 2% step — RTL-aware for horizontal layouts
(under `direction: rtl`, the forward/backward keys and drag-delta sign both swap so they still track
the visually-adjacent panel). Home and End jump directly to that divider's current achievable
minimum and maximum, including per-panel px/percent constraints.

**Known gotchas:**

- Panel membership tracks the complete ordered direct-child identity sequence, not just its count.
  Same-count `replaceWith()` and DOM reorder immediately reconcile visual order with DOM/AX order
  while preserving sizes by `panel-id`; count changes retain existing panels' relative proportions
  and allocate an equal share to each new identity. Without a complete unique `panel-id` set, the
  live layout retains the positional fallback but persistence is deliberately disabled. Every temporary
  inline layout/collapse declaration, `hidden`, and `data-collapse-state` value is
  snapshot/adopt/restore-owned, so late author writes survive removal, disconnect/adoption, reuse,
  and reconnect without stale multi-split state. An unchanged panel is not rewritten on each render
  or drag frame.
- Drag deltas and the first measured width are layout pixels, so a split under an ancestor
  `transform: scale()` or `zoom` follows the pointer and seeds the right collapse band.
- When the collapsing pane stops presenting its content while focus is inside it, focus moves to a
  surviving pane (or its first focusable control), then an enabled divider, then the external
  trigger, and last the disabled divider, never to `<body>`. A disabled divider never takes the
  hover/focus tint and paints `GrayText` under forced colors.
- Reparenting an open floating drawer across a native `<dialog>` boundary re-resolves its native
  modal carrier, so the drawer stays interactive above or inside that dialog.
- divider `aria-valuemin`/`aria-valuemax` are computed per adjacent pair from the same resolved
  `panelConstraints` bounds used by pointer and keyboard resizing, rather than a blanket
  `100 - min`. They therefore remain accurate for 3+-panel layouts and for px/percent constraints.
  Each divider also has its own `aria-label` ("Resize divider between panel N and panel N+1")
  distinguishing it from any other divider in a multi-divider layout.
- infeasible aggregate constraints (for example, three panels with `min=40`) are reported through
  `lr-multi-split-constraints-invalid`; interaction rejects that set and uses a normalized percent minimum
  with aggregate slack, so the divider remains operable instead of silently freezing.
- concurrent drags are tracked per `pointerId` (not a single scalar), so a multi-touch drag on two
  different dividers moves both independently instead of the second pointer clobbering the first's
  drag state; `pointercancel`/`lostpointercapture` (not just `pointerup`) both end a drag.
- `localStorage.getItem`/`setItem` calls are now both wrapped in their own `try`/`catch` (in addition
  to the `JSON.parse` result already being caught), so a blocked or quota-exceeded store fails
  silently instead of throwing from inside a `pointerup`/`keydown` handler. A malformed/duplicate
  identity record or layout whose sizes are already below the current `min` floor is rejected rather
  than restored, except where a panel's own `panelConstraints` minimum is lower: a layout resting at
  that minimum (which dragging can reach) is restored and accepted as a `sizes` binding.
- Pointer-drag lifecycle (pointer capture, window-listener cleanup on both drag-end and
  `disconnectedCallback`) is solid and safe to rely on.
- `orientationBreakpoint` shares its `[part='base']` `ResizeObserver` with `collapse` (one observer,
  not two) — arming logic covers either feature being opted into independently.
- **Switching a basis moves the crossing point by exactly 1px.** Container basis compares strictly
  `<` against a measured width; viewport basis asks `matchMedia('(max-width: …)')`, which is
  inclusive (`<=`). So at a breakpoint of `640`, a container-basis split is still `'wide'` at 640px
  while a viewport-basis one has already collapsed. This is deliberate on both sides: `<` is the
  right comparison for "how much room do I actually have", and `<=` is what a CSS `@media` rule with
  the same length does, which is the whole point of the viewport basis.
- `collapseBreakpointBasis='viewport'` does **not** drop the `ResizeObserver` the way the
  orientation feature's viewport basis does. The measured width it feeds is still read by a
  container-basis `orientationBreakpoint` and by the `collapseState = 'auto'` release path, which
  re-derives from the current measured width. Collapse's basis changes only _which values_ the
  classification consults, never whether the split measures itself.
- `railBreakpoint`/`floatBreakpoint` are typed `number | string`. Authored as attributes they read
  back as **strings** (`el.railBreakpoint === '640'`, not `640`) — the same value, a different type.
  Compare with `Number(el.railBreakpoint)` rather than `===`, or assign the property directly when a
  numeric identity matters.
- **Picking a basis.** `orientationBreakpointBasis='container'` (the default) observes the
  component's own allocated inline size, so it fits a component that is the sole flex/grid item in
  the container being measured. It does **not** fit a component sitting beside a fixed-width sibling
  in a row that stacks via a CSS `@media` rule: while the row is a row, this element's width shrinks
  with the viewport; the instant the row stacks (a pure-CSS event no component can observe) it jumps
  to the _full_ row width — wider than it was just before the transition. Because the measured width
  is not monotonic across that transition, no single container threshold both stays wide while the
  row is a row and goes narrow exactly when it stacks. A fixed-width sibling is worse still: its own
  width never changes with the viewport at all, so no container breakpoint on it can react to the
  stacking.
  That layout is what `orientationBreakpointBasis='viewport'` is for. Give every sibling the same
  `orientation-breakpoint` and `orientation-breakpoint-basis='viewport'` and they flip together, in
  lockstep with the CSS rule that stacks the row:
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
  A consumer-side `matchMedia()` controller driving the `orientation` attribute directly is still
  supported and still correct — it is simply no longer required for this case.

---

## `lr-split-panel`

Set `storageKey` (attribute `storage-key`) to remember committed user resizes on the next mount. The split stores a
percentage for proportional panes and pixels from the selected edge for `primary="start"` or
`"end"`. The stored edge must match the new configuration. Explicit `position` and
`position-in-pixels` bindings win over saved state, including a binding of 50. A finite
`defaultPosition` (attribute `default-position`) supplies the fallback percentage and enables reset by double-click or Enter
on the divider. An accepted reset follows the normal cancelable resize path, commits
`lr-resize-change` and emits `lr-reset` with `{ position, positionInPixels }`. Without either
a binding or a saved value, an unset default starts at 50 percent and leaves the reset gesture off.

Accessible two-pane resizing with the public `wa-split-panel` / `sl-split-panel` contract. Use this
component when migrated markup has named `start` and `end` panes. The separate `<lr-multi-split>` is
Lyra's multi-panel layout: its direct default-slot children, responsive collapse modes, and
multi-divider events are intentionally a different API.

Both `lr-resize-request` and `lr-reposition-request` detail fields `position` and `positionInPixels` measure from the
selected primary edge and agree with accepted public property readback, including `primary="end"`.
Both events describe one proposal. Canceling either preserves both prior values. Direct property writes remain silent.

**Properties:**

- `position: number = 50` (reflected) — divider position from the selected `primary` pane's edge,
  as a percentage from 0–100. With no `primary`, the logical `start` pane is the reference.
- `positionInPixels: number` (attribute `position-in-pixels`) — the same position in pixels.
  Assigning either position updates the other after the component has a layout box; both remain
  synchronized after pointer/keyboard changes and host resizes. Pixel values, snap points and
  `--min`/`--max` are layout pixels, also under an ancestor `transform: scale()` or `zoom`, where a
  drag still follows the pointer.
- `orientation: 'horizontal'|'vertical' = 'horizontal'` (reflected) — side-by-side panes or stacked
  panes. `vertical: boolean = false` (reflected) is the synchronized Shoelace spelling: setting
  either API updates the other. If both attributes occur in initial markup, the canonical
  `orientation` attribute wins; a property write, including one made while detached, is never
  undone by that tie-break. An unsupported value behaves as `'horizontal'` and the attribute is
  repaired.
- `storageKey?: string` (attribute `storage-key`) — persists committed user resizes under this key
  and restores them on the next mount; explicit position bindings win over saved state.
- `defaultPosition?: number` (attribute `default-position`) — initial percentage when neither an
  explicit nor a saved position exists; a finite value also enables the double-click/Enter reset.
- `disabled: boolean = false` (reflected) — makes the divider pointer/keyboard-inert and removes it
  from the tab order. Host resizing can still update synchronized position values. A disabled
  divider never takes the hover/drag fill, even while focused, and paints `GrayText` under forced
  colors.
- `primary?: 'start'|'end'` (reflected) — when unset, the panes resize proportionally and `position`
  stays fixed as the host changes size. An unsupported value behaves as unset and removes the
  attribute. When set, that pane keeps its pixel size and the other pane absorbs the
  resize. Position values are always measured from the selected primary edge.
- `snap: string | LyraSplitPanelSnapFunction = ''` — pointer-drag snap behavior. A string accepts space-separated
  pixels, percentages, and repeat expressions (`'160px 50% repeat(100px)'`) and reflects to the
  `snap` attribute. It parses and caches the numeric value/unit projection from at most the first
  16,384 UTF-16 code units and 256 finite valid tokens; later source text cannot affect snapping. A property-bound
  `LyraSplitPanelSnapFunction` receives `{ pos, size, snapThreshold }` in pixels and returns the desired pixel
  position; callback code decides how to use the supplied threshold. The setter also accepts
  `undefined` for mapped source compatibility, clearing the configuration to the canonical `''`
  read value. Function and empty values remove the serializable attribute.
- `snapThreshold: number = 12` (attribute `snap-threshold`) — maximum pixel distance at which a
  string snap point takes effect. Non-finite values fall back safely and negative values clamp to
  zero.
- `stackBreakpoint?: number | string` (attribute `stack-breakpoint`, unset by default) — opt-in
  inline-size breakpoint below which the panes stack. Accepts a bare pixel number or a
  `px`/`rem`/`em` length (`stack-breakpoint="48rem"`); `%`, viewport units, `calc()` and garbage
  behave as unset. Same vocabulary as `<lr-multi-split>`'s `orientationBreakpoint`.
- `stackBreakpointBasis: 'container' | 'viewport' = 'container'` (attribute
  `stack-breakpoint-basis`) — `container` compares the component's own inline size strictly `<`
  (`rem` resolves against the root font size, like a container query); `viewport` evaluates
  `(max-width: <breakpoint>)`, inclusive, so it flips with a sibling `@media` rule. Any other
  value behaves as `container`.
- `stacked: boolean` (read-only, reflected as the `stacked` attribute and `:state(stacked)`) —
  whether the panes are currently stacked; always `false` while `stackBreakpoint` is unset.

**Stacked mode:** below `stackBreakpoint` the panes leave the split for plain block flow, `start`
above `end` (in either direction), each at its natural block size, and the host's block size follows
them. The divider is removed from layout, the tab order and the accessibility tree, and pointer and
keyboard resizing stop. `position` is kept; one assigned while stacked applies when the panes split
again. `lr-split-panel-stack-change` (`detail: { stacked }`) announces each crossing after the first
render; read `stacked` for the initial layout:

```html
<lr-split-panel stack-breakpoint="48rem" position="40">
  <section slot="start">Controls</section>
  <section slot="end">Results</section>
</lr-split-panel>
<script type="module">
  const split = document.querySelector('lr-split-panel');
  split.addEventListener('lr-split-panel-stack-change', (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.detail.stacked) split.querySelector('[slot="end"]').scrollIntoView({ block: 'nearest' });
  });
</script>
```

**Events:** `lr-resize-request` and the mirrored `lr-reposition-request` (both cancelable and
fired before each pointer or keyboard resize step; `detail: LyraSplitPanelRepositionDetail`, where
`{ position, positionInPixels }` is the final snapped and constrained proposed position measured
from the selected `primary` pane's edge. Call `preventDefault()` to leave both position properties
unchanged. It is not emitted when a consumer assigns `position` or `positionInPixels` directly),
`lr-resize` (non-cancelable with the accepted position detail) and the mirrored `lr-reposition`
(non-cancelable, no detail) fire after each accepted step. `lr-resize-change` carries the accepted
position after each keyboard step or on pointer release after a changed drag. `lr-reset` carries
`{ position, positionInPixels }` after an accepted divider reset. Pointer cancellation
and rejected steps do not settle. `lr-split-panel-stack-change` (`detail: { stacked }`) fires when
`stackBreakpoint` stacks or unstacks the panes after the first render. All events bubble and are composed; filter nested resize events
with `event.target === event.currentTarget`. Direct property assignments stay silent.

**Slots:** `start` (logical start pane), `end` (logical end pane), `divider` (optional decorative
custom-handle content inside the separator; its assigned subtree is inert, so the separator remains
the sole pointer/keyboard resize control). Under RTL, logical start/end and horizontal pointer/arrow
behavior mirror together; vertical behavior does not invert.

**CSS parts:** `base` (outer wrapper), `start panel` and `end panel` (each pane exposes its
individual token plus the shared `panel` token), and `divider` (focusable `role="separator"`,
with value/min/max and disabled ARIA state).

**Themeable custom properties:** `--divider-width` (default `4px`), `--divider-hit-area` (requested
default `12px`), `--min`
(default `0`) and `--max` (default `100%`) for the primary pane, or the start pane when no primary is
selected. Lyra-prefixed aliases are `--lr-split-panel-divider-width`,
`--lr-split-panel-divider-hit-area`, `--lr-split-panel-min`, and `--lr-split-panel-max`; when both
spellings are set, the Lyra-prefixed value wins. Constraint values may be lengths, percentages, or
`calc()` expressions and are re-applied when their computed sizes change.

`--lr-split-panel-divider-min-hit-area` (default `var(--lr-icon-button-size)`) sets the divider's
minimum hit region in both orientations. Together with the requested hit area, it lets a
fine-pointer layout narrow the grab zone independently of surrounding controls.
`--lr-split-panel-divider-color` (default `var(--lr-color-border)`) styles the resting divider.
`--lr-split-panel-panel-overflow` (default `auto`) is both panes' `overflow`: `auto` keeps each pane
its own scroll container; `visible` lets content such as popups and shadows spill past the pane.
`--lr-split-panel-divider-hover-color` (default `var(--lr-color-brand)`) is the divider's background
on hover/keyboard focus. `--lr-split-panel-divider-active-color` (default
a `color-mix()` of the hover color, so the pressed divider deepens like the other splitters) is its
background while being dragged. Both are independent, component-scoped hooks rather than the bare shared token, so
retinting this divider does not also retint any other component that happens to default to the same
color.

Keyboard: focus the divider, then use Left/Right for a horizontal split or Up/Down for a vertical
split. Each arrow moves one percent of the current allocation; horizontal arrows mirror under RTL.
`Home` and `End` move to the current `--min` and `--max` bounds; Alt, Ctrl and Meta chords are left to
the browser. Pointer dragging uses capture and
cleans up on pointer up, cancellation, capture loss, disconnect, and orientation changes.

**Optional peer deps:** none.

```js
import "@aceshooting/lyra-ui/components/lr-split-panel.js";
```

```html
<lr-split-panel
  primary="start"
  position-in-pixels="240"
  snap="25% 50% 75%"
  aria-label="Resize editor panes"
  style="block-size: 20rem; --min: 10rem; --max: 30rem"
>
  <nav slot="start" aria-label="Files">…</nav>
  <main slot="end">…</main>
  <span slot="divider" aria-hidden="true">⋮</span>
</lr-split-panel>
```

**Known gotchas:** a vertical split needs a definite block size so percentages have an axis to
resolve against. `snap` callbacks are JavaScript functions and must be assigned as properties, not
serialized into an HTML attribute. The visible divider can remain narrow because its transparent
hit region expands independently; use `--divider-width` for the painted line and
`--divider-hit-area` for the requested interaction region.

---

## `lr-widget`

Read `omittedViews` after assigning `views` for the number of input positions beyond the 256-position limit.

Fullscreen paints the shared modal surface family (`--lr-overlay-surface`, `--lr-overlay-shadow-modal`, behind `--lr-widget-bg`), like `lr-dialog`. The fullscreen presentation remains interactive when opened outside an existing native `dialog.showModal()`. An internal native modal surface preserves the authored host and content; Escape, close vetoes, and focus return keep their usual behavior. Ordinary inline rendering is unchanged.

A titled panel shell with an optional collapse toggle and an optional fullscreen-expand toggle.
First-party invention (no `wa-*`/`sl-*` counterpart). Fullscreen promotes the same host element in
place (a CSS state, not a clone/portal), so slotted content (a chart, a running simulation, scroll
position) survives the transition.

The header takes space only when it has title content, actions, views, or a built-in toggle. An action-only header leaves out the empty title area.
A titled header without slotted `actions` or `views` stays one row: a long `label` truncates with an
ellipsis (its full text is the label's tooltip and still the accessible name), and the collapse and
fullscreen buttons keep their square size at the inline end. Slotted actions or view toggles let the
header wrap as before. While fullscreen, the body hands its whole height to the visual it holds:
charts, tables (rows scroll inside), heatmaps, treemaps, Sankey diagrams, funnels and gauges fill the
panel's width and height, then return to their previous size on restore.

**Properties:**

- `label: string = ''` — header title; a removed attribute renders as absent while preserving
  `null` readback. Supplied empty strings remain empty and later values recover normally.
- `headingLevel: LyraHeadingLevel | null = null` (reflected, attribute `heading-level`) —
  set `1`–`6` to include the visible label in the document outline, including while fullscreen.
  The label keeps its typography and tooltip. A native or ARIA heading in the `label` slot
  keeps its own level. Use `none` or remove the attribute to omit the widget's heading semantics.
  A label with no accessible text (a blank `label`, or `label`-slot content that is blank or
  hidden) renders no heading, so the outline never gains an unnamed entry.
- `sublabel: string = ''` — secondary header copy with the same removal, empty-string and recovery
  behavior.
- `collapsible: boolean = false` (reflected — shows the collapse/expand chevron button)
- `collapsed: boolean = false` (reflected)
- `expandable: boolean = false` (reflected — shows the fullscreen toggle button)
- `fullscreen: boolean = false` (reflected)
- `fullscreenInset: string = ''` (attribute `fullscreen-inset`) — CSS `inset` shorthand applied to
  `[part="base"]` while fullscreen instead of the default per-side
  `max(var(--lr-space-l), <safe-area inset>)`, e.g. `"0 0 0 240px"` to leave a 240px persistent
  sidebar/toolbar visible during fullscreen. Invalid values, declaration-breaking input, and
  `url()` are ignored.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
  `xs`/`2xs`) tightens header/body padding for constrained spaces; `m` and larger keep the regular
  padding. Removing the attribute reads back `m`; an unsupported attribute value or property write
  reads back, and reflects, `m`.
- `backdropInset: string = ''` (attribute `backdrop-inset`) — overrides the fullscreen backdrop's
  CSS `inset`; when empty or invalid, the backdrop remains viewport-filling (`0`) independently of
  `fullscreenInset`
- `views: readonly LyraWidgetView[] = []` (attribute: false) — named alternate views for the panel body, e.g. a
  chart/table toggle inside the same card chrome; `LyraWidgetView { viewId: string; label?: string; icon?:
unknown; ariaLabel?: string }` (`icon` takes any decorative Lit content). Each entry gets a header toggle button
  (`[part='view-toggle']`) and a `<slot name="view-${viewId}">`. An icon-only view should set
  `ariaLabel`; if both labels are omitted, the button uses `viewId` as a last-resort accessible name.
  Empty (the default) renders the single unnamed default slot as the sole view.
  Up to 256 valid records are snapshotted; IDs must be unique, nonempty, and whitespace-stable.
  Malformed/hostile entries are ignored without rejecting the component update: a throwing index
  getter costs only that position, and an unreadable `length` yields no views. `omittedViews`
  always describes the snapshot `views` currently returns, even after a write made from inside an
  entry's getter.
- `activeViewId: string = ''` (attribute: false) — the currently active view's `viewId`; defaults to the
  first entry of `views` (or `''` when `views` is empty). Settable directly to control the active
  view externally; also updated internally when a view toggle is clicked. `activeView`, a
  deprecated alias that seeded this property, was removed in 16.0.0 (available since 11.2.0;
  eligible for removal from 13.0.0) — use `activeViewId`.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the label-derived
  fullscreen dialog name. An explicitly empty value is retained; property, slotted-label, and
  localized fallbacks apply only when it is absent or whitespace-only, and a whitespace-only `label`
  falls through to the slotted label the same way.
- `storageKey?: string` (attribute `storage-key`) — when set, persists `collapsed` to `localStorage`
  under `lr-widget:${storageKey}` and restores it on the next mount, without overwriting a
  `collapsed`/`.collapsed=${…}` binding already assigned on that same mount — including one that
  assigns `false`, the default. The restore runs once, before the first paint, and is skipped for
  any property the consumer assigned; `lr-app-rail` and `lr-table` share the same mechanism. Without
  a `storageKey` there is no persistence and storage is never touched — listen for
  `lr-toggle` and persist the state yourself.

The fullscreen dialog receives the host's `aria-describedby` references, including a target added
after the widget went fullscreen; only the element that owns the dialog role (the native carrier
when one presents the widget, else `[part="base"]`) is described. A fullscreen request
listener can resolve the request by writing `fullscreen` synchronously. A toggle request listener
that detaches, reparents or adopts the widget ends that interaction: `collapsed` keeps its value,
no `lr-toggle` fires and nothing is persisted. Reconnecting a fullscreen widget re-decides its
native carrier for the new position before presenting it again. Collapsing a fullscreen widget
moves focus back into its panel only when the collapse hid focus the widget held and the widget is
the topmost overlay; focus in a stacked overlay above it is left alone, and expanding never moves
focus. The view events carry the
widget's own name, so a view switcher inside the panel body never reaches a
`lr-widget-view-change` listener.

**Events:** `lr-toggle-request` (cancelable; `detail: { expanded }` proposes the inverse of
`collapsed`) and `lr-toggle` (accepted state, same detail) are the shared disclosure pair for the
built-in toggle. Call `preventDefault()` on the request to leave `collapsed` and any persisted state
unchanged. Neither is emitted when a consumer assigns `collapsed` directly. `lr-fullscreen-request` (cancelable; `detail: {
fullscreen }` is the state proposed by the fullscreen toggle, Escape, or a backdrop click. Call
`preventDefault()` to leave `fullscreen` unchanged. Not emitted when a consumer assigns
`fullscreen` directly), `lr-fullscreen-change` (non-cancelable; `detail: { fullscreen }` is the
accepted state — also fired when fullscreen is exited via Escape or a backdrop click, not just the
toggle button. Not emitted when a consumer assigns `fullscreen` directly), `lr-widget-view-change-request`
(cancelable; `detail: { viewId }` is the view proposed by a header view-toggle click. Call
`preventDefault()` to leave `activeViewId` unchanged. Not emitted when a consumer assigns
`activeViewId` directly), `lr-widget-view-change` (non-cancelable; `detail: { viewId }`, the accepted
active view's `viewId`. Also emitted when a `views` reassignment drops the currently-active view,
forcing a fallback to the first remaining view. Not emitted when a consumer sets `activeViewId`
directly, even to a now-invalid id), and
`lr-activate` (non-cancelable; `detail: { value }` — note the key is `value`, not `viewId` — is the
activated view's `viewId`, fired on **every** accepted header view-toggle activation whether or not
`activeViewId` actually moved. `lr-widget-view-change-request` stays the veto point, and a vetoed activation emits
no activation at all. Use it for the repeat pick `lr-widget-view-change` deliberately stays silent for —
"rebuild that view" is a real intent — which is otherwise unobservable, because the toggles live in
this shadow root, so a retargeted `click` names no view. When an activation _does_ move the view,
`lr-widget-view-change-request` and `lr-widget-view-change` are emitted first. Not emitted when a consumer sets
`activeViewId` directly)

**Slots:** default (the panel body, rendered only while `views` is empty), `start` (optional leading
decorative icon in the title row; its flattened subtree is inert and aria-hidden), `label` (rich label content,
overrides the `label` attribute), `sublabel` (rich sublabel content, overrides the `sublabel`
attribute), `label-end` (inline content such as an `lr-help` or a badge right after the label text,
outside the truncated label, so a long title ellipsizes while it stays whole; part `label-end`, row
part `label-row`, token `--lr-widget-label-end-gap`), `actions` (header action controls,
rendered before the collapse/expand buttons), `collapse-icon` (replaces the built-in chevron in the
collapse toggle via native slot fallback; its assigned content is decorative, inert, and aria-hidden
so the outer toggle remains the only action. The whole button rotates while expanded, so use a
collapsed/right-facing baseline for a directional override; only meaningful while `collapsible`),
`fullscreen-icon` (replaces the built-in glyph in the fullscreen toggle — the override replaces
_both_ the "expand" and "exit fullscreen" defaults, so the consumer owns that distinction, e.g. by
reading the `fullscreen` attribute; its assigned content is decorative, inert, and aria-hidden so
the outer toggle remains the only action; only meaningful while `expandable`), and one `view-{viewId}`
slot per `views` entry, used instead of the default slot

**CSS parts:** `base`, `header`, `title`, `icon` (wrapper around the `start` slot, hidden entirely when
empty), `label-group` (wrapper around the label and sublabel), `label-row` (row holding the label and
the `label-end` slot), `label-end` (wrapper around the `label-end` slot, hidden entirely when empty),
`label`, `sublabel`, `actions`,
`view-toggles` (the header toggle-button group, only rendered when `views` is non-empty),
`view-toggle` (a single view toggle button), `view-icon` (a decorative view glyph whose rendered
subtree is inert and aria-hidden, leaving the toggle as the sole action), `view-label`
(a view's visible label), `collapse-button`, `fullscreen-button`, `body`, `backdrop`

Header items wrap when needed to keep ordinary slotted actions at their intrinsic size. Both
header rows (`actions` and `view-toggles`) scroll horizontally on their own when their content is
still too wide, and each independently paints a `--lr-scroll-fade-size` edge fade while — and only
while — it actually overflows, so a clipped row reads as scrollable rather than truncated. The
overflow is measured, not assumed: a row that fits is left unmasked, and adding or removing a
slotted action re-measures the `actions` row even while it stays populated. Under forced colors the
pressed view toggle paints `Highlight`/`HighlightText`, at rest and while held. The panel renders
no template whitespace, so an inherited `white-space: pre*` adds no blank lines to the body or a
view pane.
Forced-colors mode disables those decorative masks while retaining the native scroll owners. The
body is the block-axis scroll owner whenever the widget receives a constrained height, so the
header remains fixed while deep body content scrolls.

For the docked frame, `--lr-widget-bg`, `--lr-widget-border-color` and `--lr-widget-radius`
control the fill, border and corners. `--lr-widget-header-divider` (default `var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`) is the header's bottom rule as a border shorthand; `none` removes it. `--lr-widget-header-align-items` (default `center`) aligns the title and controls across the header's
flex line. The title's primary label reads `--lr-widget-label-font-size` (default `inherit`),
`--lr-widget-label-font-weight` (default `var(--lr-font-weight-semibold)`), and
`--lr-widget-label-white-space` (default `nowrap`). Set white space to `normal` to allow a long
label to wrap. `--lr-widget-header-padding`, `--lr-widget-body-padding`
and `--lr-widget-gap` override the size tier's padding and header gap. The selected view has a
visible outline in forced colors. Collapsing a body that held focus returns focus to its toggle.

**Themeable custom properties:** `--lr-widget-overlay-color` (default `var(--lr-color-overlay)` —
the fullscreen backdrop scrim color), `--lr-widget-fullscreen-inset` (default per side
`max(var(--lr-space-l), <safe-area inset>)` — the fullscreen `[part="base"]` inset; the
`fullscreen-inset` attribute overrides it), and `--lr-widget-backdrop-inset` (defaults to `0` so
the modal backdrop covers the viewport; the `backdrop-inset` attribute overrides it), plus shared
tokens (`--lr-space-*`, `--lr-color-border/-border-subtle/-surface/-text-quiet`,
`--lr-radius`, `--lr-shadow`, `--lr-icon-button-size`, `--lr-focus-ring-*`).

Use `--lr-widget-fullscreen-inset-block` and `--lr-widget-fullscreen-inset-inline` for one
value per axis or a start/end pair. Their defaults reserve the larger of `--lr-space-l` and
the corresponding safe area on each side. The individual `--lr-widget-fullscreen-inset-block-start`,
`--lr-widget-fullscreen-inset-block-end`, `--lr-widget-fullscreen-inset-inline-start` and
`--lr-widget-fullscreen-inset-inline-end` properties override their axis values.
Inline edges follow the widget's direction. The physical `--lr-widget-fullscreen-inset` shorthand
takes precedence over every logical edge, including when set via the `fullscreen-inset` attribute.

Three properties style the pressed view toggle: `--lr-widget-view-toggle-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-widget-view-toggle-active-color` (default
`var(--lr-color-brand)`), plus `--lr-widget-view-toggle-active-border-color` (default
`transparent`) — the background, text, and border color of the `aria-pressed="true"` toggle. All three
are **state hooks**: declared as inline `var()` fallbacks at the point of use and never on `:host`,
so setting any of them on the element _or on any ancestor_ reaches the toggle. That shape exists because
`::part(view-toggle)[aria-pressed='true']` is not valid CSS — Shadow Parts forbids an attribute
selector after `::part()` — so before these hooks the only way to recolor an active toggle was to
override the library-wide `--lr-color-brand-quiet`/`--lr-color-brand` tokens, repainting every other
element that reads them. Left unset, each falls back to exactly the token the rule used before, so
rendering is unchanged.

`--lr-widget-view-toggle-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-widget-view-toggle-hover-color` (default `var(--lr-color-text)`) are the same shape for the
_hover_ state, and the `:hover` rule wraps its selector in `:where()` so a consumer's own
`::part(view-toggle):hover` override wins without `!important`.

`--lr-widget-collapse-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-widget-collapse-button-hover-color` (default `var(--lr-color-brand)`), plus
`--lr-widget-fullscreen-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-widget-fullscreen-button-hover-color` (default `var(--lr-color-brand)`), are
the same inline-`var()`-fallback shape for `[part="collapse-button"]` and `[part="fullscreen-button"]`
respectively; each button's pressed fill mixes from its own `-hover-bg` token. Without them,
retinting the library-wide `--lr-color-brand-quiet`/`--lr-color-brand` tokens to change only the view
toggle's hover (the reason the view-toggle pair above exists) would also repaint these two buttons;
each has its own scoped escape hatch, independent of the other and of the view toggle.

**Optional peer deps:** none.

```html
<lr-widget label="Load profile" sublabel="Last 7 days" collapsible expandable>
  <span slot="actions"><button>Refresh</button></span>
  <div>Panel body content — a chart, a table, anything.</div>
</lr-widget>
```

While `fullscreen`, `[part="base"]` (not the host itself) takes `role="dialog"` + `aria-modal="true"`
(with `aria-label`, including an explicitly empty value, taking precedence; otherwise the `label`
property, slotted label, then `"Fullscreen panel"` supply the name), document scroll is locked
(ref-counted, safe with multiple simultaneously-fullscreen widgets), and Tab/Shift+Tab are bounded
to the panel's own focusable content (`actions` slot → collapse/fullscreen buttons → body slot,
matching visual tab order — resolved shadow-piercingly, so a slotted custom element's real
focusable target inside its own shadow root is found too) so keyboard focus can't escape to page
content hidden behind the backdrop. Escape or clicking the backdrop exits fullscreen and returns
focus to whichever button triggered it. Set `fullscreen-inset` (e.g. `"0 0 0 240px"`) to reserve
panel space for a persistent sidebar/toolbar while the default backdrop still covers the complete
viewport. Set `backdrop-inset` explicitly only when the scrim should leave the same frame open. Set
`size="s"` for tighter header/body padding.

The collapse-button `aria-label` is one constant name in both states, with `aria-expanded`
carrying the state: `appRailItemToggle` (`'Toggle {label}'`) with the widget's `aria-label`,
`label` or slotted label text, or `panelToggle` (`'Toggle panel'`) for an unlabeled widget. The
fullscreen button is qualified the same way through `widgetExpandToFullscreenWithLabel` (`'Expand
{label} to fullscreen'`) and `widgetExitFullscreenWithLabel` (`'Exit fullscreen: {label}'`),
falling back to `widgetExpandToFullscreen`/`widgetExitFullscreen` without a label, so several
widgets on one dashboard expose distinguishable controls.

**Known gotchas:**

- entering fullscreen records the document and every scrolling ancestor's position (shadow roots
  included); leaving restores them with `behavior: 'instant'`, so a page that reflows behind the
  top layer does not strand the reader elsewhere. The slotted content's own scroll is untouched.
- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if `fullscreen` was still `true`
  across the move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in
  between, so `willUpdate()` alone wouldn't otherwise notice.
- `collapsed` hides the body via `hidden` rather than an animated height transition — collapsing is
  instant, not a slide.
- an explicit `collapsed` assignment before the first update — an attribute, a property, or a
  framework binding, including one that pins the property to its own default `false` — always wins
  over a `storageKey`-restored value for that mount, and skips the restore entirely. For
  uncontrolled persistence, don't bind `collapsed`: read the restored value back after
  `updateComplete` and track further changes from `lr-toggle`, pushing the property down
  imperatively only for later external changes.

**Additional API surface:**

- `part="view-icon"` — Decorative icon content inside a view toggle.
- `part="view-label"` — Visible label text inside a view toggle.

---

## `lr-carousel`

Accessible scroll-snap carousel for arbitrary slotted slide elements. Mirrors `wa-carousel` /
`sl-carousel`, including their opt-in navigation and pagination, multi-slide pages, logical
orientation, autoplay, loop, mouse dragging, slots, methods, parts, and custom properties. Slide
semantics (`role="group"`, a localized "slide" role description, and a localized "Slide N of M"
label) are added only to `<lr-carousel-item>` children. An arbitrary slotted element keeps its own
native or authored semantics, and an explicit `role`, `aria-roledescription`, or `aria-label` on an
`<lr-carousel-item>` wins over generated metadata. Later author changes to those attributes and to
`hidden`, `inert`, or `aria-hidden` remain in effect across carousel updates. The carousel
temporarily makes off-page slides inert and aria-hidden, then restores their retained author state
when they become visible, are removed, or the carousel disconnects. Assigned elements with the
native `hidden` attribute are excluded from slide counts, navigation, pagination, loop copies and
announcements. Removing `hidden` restores the slide at its position in slot order. The current
slide stays selected when its index shifts and the page can still start there.

**Keyboard:** focus the `scroll-container` viewport to navigate with Arrow keys (horizontal LTR/RTL
or vertical), Home, and End. The viewport's accessible name uses the `carouselViewport` string
("Slides" in English). Host `aria-label` names the outer carousel region. Keys originating in a
native input, textarea, contenteditable surface,
or supported custom control remain owned by that editor, including when the editor is the assigned
slide itself; they do not change the active slide or move focus away from it.

**Properties:**

- `currentSlide: number = 0` (attribute `current-slide`, reflected) — zero-based index of the first
  slide in the active page. The pinned Web Awesome markup spelling `currentSlide` is also accepted
  through HTML's normalized
  `currentslide` attribute as a permanent compatibility alias. When both spellings are present on
  initial markup, canonical `current-slide` wins.
- `loop: boolean = false` (attribute `loop`, reflected) — wraps navigation at either end
- `autoplay: boolean = false` (attribute `autoplay`, reflected) and
  `autoplayInterval: number = 3000` (attribute `autoplay-interval`) — optional timed advance.
  Autoplay pauses while the page is hidden or the user is hovering, focusing, or dragging the
  carousel or while a dropdown, popover, context menu or picker panel (`lr-select`, `lr-combobox`,
  `lr-color-picker`, `lr-date-input`, `lr-time-input`) inside a slide is open, and remains off
  under `prefers-reduced-motion: reduce`. A multi-page autoplay carousel also displays an
  `autoplay-button`. Pausing with this button lasts until the reader resumes rotation. Without
  `loop`, autoplay stops at the final page and resumes once the carousel leaves it by any route
  (method, property, control, key or scroll).
  Override `carouselPauseRotation` and `carouselResumeRotation` to localize the button text.
  An empty or whitespace-only `autoplay-interval` uses the 3000 ms default.
- `navigation: boolean = false` (attribute `navigation`, reflected) — renders previous and next
  buttons; a focused one that disables itself at the first or last page hands focus to the other
- `pagination: boolean = false` (attribute `pagination`, reflected) — renders page indicators.
- `slidesPerPage: number = 1` (attribute `slides-per-page`) — number of simultaneously operable
  slides. Values used for layout are finite integers clamped to at least one and at most the live
  slide count.
- `slidesPerMove: number = 1` (attribute `slides-per-move`) — number advanced by `next()` and
  `previous()`, clamped to `slidesPerPage`. A final partial movement lands on the last full page.
- `orientation: 'horizontal'|'vertical' = 'horizontal'` — inline-axis or block-axis layout and
  scrolling. Give a vertical carousel a definite block size.
- `mouseDragging: boolean = false` (attribute `mouse-dragging`, reflected) — adds desktop
  click-and-drag scrolling without replacing native touch and trackpad scrolling. Pointer
  cancellation releases capture, removes drag state, and returns to the active snap position.
  Gestures begin only for a primary left-mouse pointer on noninteractive slide content; native,
  custom, shadow-wrapped, labelled, disabled, and editable controls, disclosure summaries, and media
  controls retain their own pointer input. Dragging follows the pointer under a scaled ancestor.
- `slides: number` (read-only) — live count of assigned slides without `hidden`, updated after child and visibility changes.
- `aria-label` (host attribute) — names the carousel landmark, taking precedence by presence,
  including an explicitly empty value; when absent or whitespace-only, the component uses the
  localized `carouselLabel` default. The focusable scroll container always keeps its own localized
  `carouselViewport` name, whatever the host value.

**9.0 cleanup:** the redundant Lyra-only `index`, `showIndicators`, and `goTo()` aliases were
removed. Use mapped `currentSlide`, `pagination`, and `goToSlide()`. The writable/reflected
`slides` readout also became a readonly composition-derived property. Navigation and pagination
retain their mapped opt-in defaults, and the autoplay interval remains 3000ms.

**Methods:**

- `next(behavior: ScrollBehavior = 'smooth')` and
  `previous(behavior: ScrollBehavior = 'smooth')` move by `slidesPerMove`
- `goToSlide(index, behavior: ScrollBehavior = 'smooth')` moves to a specific slide
- `addSlide(slide: LyraCarouselItem)` appends a slide and `removeSlide(index)` removes one; page
  count, active range, inertness, eligible loop snapshots, and pagination reconcile
  automatically

**Events:** `lr-slide-change` (`detail: { index, slide }`) — emitted after the active slide changes
from a method, button, key, pagination item, autoplay tick, or settled user scroll. Also emitted
when a `slidesPerPage` change, or slides being added, removed, hidden or shown, moves the active
slide to a different index or element: the slide that was active stays active at its new index
while a page can still start there. The event fires after slide states are applied, so a listener
can focus the new active slide.
Not emitted when a consumer sets `currentSlide` directly to an out-of-range value; that assignment
is clamped silently. `slide` is the original assigned element at `index`, never a loop endcap.

**Paging and scrolling.** In non-loop mode the page count is the set of reachable starts from zero
to `slideCount - slidesPerPage`, stepping by `slidesPerMove` and always including the final start.
Loop pagination exposes every slide as an exact valid start, so the current loop start always has
one and only one current indicator. Multi-slide basis conserves the allocation as
`(100% - (slidesPerPage - 1) * gap) / slidesPerPage`, including final partial pages. All
slides in the active page are restored to their authored `inert`/`aria-hidden` state; every other
slide keeps its layout box but becomes `inert` and `aria-hidden="true"`, so visible multi-slide
pages remain fully operable while off-page links are unreachable. Native mandatory scroll snap
owns touch, trackpad, momentum, and rubber-band behavior. Settling adopts the nearest page once and
emits one event for the whole gesture. Programmatic movement scrolls the same track; first mount
and reduced-motion alignment are instant. Loop mode adds inert, accessibility-hidden snapshots only
for side-effect-free plain HTML, so forward/backward wrapping can continue in the requested
direction before silently resetting to the matching original slide. Those snapshots refresh after
light-DOM content or attribute changes, and their idrefs/form-identifying attributes are removed. A
slide containing a custom element or customized built-in (`is`), media/resource owner, form state,
script/style, `<slot>`, `<dialog>`, `popover`, shadow host, or non-HTML descendant is never cloned; wrapping falls back to the original slide instead, avoiding duplicate
lifecycle, network/playback, and state owners even when the physical wrap cannot use an endcap in
the requested direction.

Manual active-page changes after mount are appended to Lyra's shared light-DOM polite
announcement sink. The focusable `scroll-container` is not itself a shadow-root live
region. Initial connection and reconnection stay silent. Timer-driven autoplay advances also stay
silent, while click, keyboard, method, scroll-gesture, and property changes are announced even
when `autoplay` remains enabled. A change made while the carousel or a composed ancestor is
`hidden`, `inert`, `aria-hidden`, or CSS-hidden stays silent. Slide announcement text likewise
omits accessibility-hidden descendants. A subtree-pruned active slide root suppresses the entire
page announcement rather than synthesizing a position for content outside the tree; a
`visibility:hidden|collapse` root can still contribute a descendant that explicitly restores
`visibility:visible`, in which case the position and that exposed descendant are announced.
Nested forwarding slots contribute their flattened assigned content. Slot fallback text contributes
only when there is no direct assignment; an accessibility-hidden assignment remains authoritative
and does not expose the fallback. The `carouselSlideAnnouncement` message (English default:
`{position}: {content}`) controls the order and punctuation of each position/content pair, and
`carouselSlideAnnouncementSeparator` (English default: `. `) separates multiple visible-slide
summaries. A registered locale or the instance's `strings` override can customize both.

Horizontal Left/Right keys follow logical direction and swap under RTL; vertical carousels use
Up/Down without an RTL inversion. Home and End move to the first and final reachable start. The
populated multi-slide state remains accessible at a 320px allocation.
If a controlled page/page-size change or slide removal would make the currently focused slide
inert or disconnected, focus moves to the stable `scroll-container` before exclusion. A
newer external focus destination is never reclaimed.

**Slots:** default slides, `previous-icon`, and `next-icon`. Named icon slots replace only the
decorative glyph content; their flattened subtrees remain visible but are inert and aria-hidden.
Lyra retains the localized native-button names, actions, and minimum hit areas.

**CSS parts:** `base carousel` (same region node), `scroll-container` (focusable scroll port),
`navigation`, `navigation-button`, `navigation-button-previous` /
`navigation-button-next`, Shoelace aliases `navigation-button--previous` /
`navigation-button--next`, plus `previous-glyph` / `next-glyph` (wrap the icon slots, whose default
is an SVG chevron; both mirror under RTL); `pagination`, `pagination-item`,
active aliases `pagination-item-active` / `pagination-item--active`, and `indicator-dot`. `track`,
`controls`, and `autoplay-button` (pauses or resumes automatic rotation) are Lyra extensions. A host `aria-describedby` is projected onto the region.

**Themeable custom properties:** mapped `--aspect-ratio` (default `16/9`), `--scroll-hint`
(logical scroll-area padding), and `--slide-gap` (default `var(--lr-space-m)`). Lyra extensions
`--lr-carousel-indicator-current-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-carousel-indicator-current-border-color` (default `var(--lr-color-brand)`) color only the
active `indicator-dot`. Its thicker border distinguishes the current page on hover and in
forced colors. Set `--lr-carousel-indicator-current-border-width` to adjust the thickness.
`--lr-carousel-gap` sets the space below the viewport and `--lr-carousel-controls-gap` sets
spacing within and between control rows. `--lr-carousel-slide-basis` remains a compatibility escape hatch that
overrides the basis computed from `slidesPerPage`; prefer the property for normal multi-slide
layouts because it also updates paging and accessibility state.
Navigation buttons use independent `--lr-carousel-navigation-hover-bg`,
`--lr-carousel-navigation-hover-border-color`, `--lr-carousel-navigation-active-bg`, and
`--lr-carousel-navigation-active-border-color` hooks. Pagination dots use the corresponding
`--lr-carousel-pagination-hover-bg`, `--lr-carousel-pagination-hover-border-color`,
`--lr-carousel-pagination-active-bg`, and `--lr-carousel-pagination-active-border-color` hooks.
All are inline fallbacks at their state rules, inherit from ancestors, and retain the previous
brand/active-mix rendering when unset. The pagination hooks paint resting dots; the current dot keeps
its `--lr-carousel-indicator-current-*` paint under hover and deepens from that fill while pressed,
so it acknowledges a press without reading as deselected. The scroll-snap viewport's mouse-hover preview has its own
four-longhand outline shape, matching `lr-scroller`'s viewport:
`--lr-carousel-scroll-container-hover-outline-width` (default `var(--lr-border-width-thin)`),
`--lr-carousel-scroll-container-hover-outline-style` (default `solid`),
`--lr-carousel-scroll-container-hover-outline-color` (default `var(--lr-color-border)`, set
to `transparent` to opt out entirely), and `--lr-carousel-scroll-container-hover-outline-offset`
(default `var(--lr-focus-ring-offset)`). Unset, they paint the same preview as `lr-scroller`'s
viewport and `lr-tab-group`'s panel, and a keyboard focus ring replaces it. The `scroll-container` part also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter` hooks (defaults `none`/`auto`, matching
its previous unconditional `scrollbar-width: none`) — set either on `:root` or any ancestor for one
declaration to retheme every internal scroll container in the library. Chromium and Safari ignore
the standard `scrollbar-width` property for any element a page also styles through the legacy
`::-webkit-scrollbar` pseudo-element, which this part's own stylesheet still does to hide its
scrollbar there, so on those two engines the hook only visibly retunes this part in Firefox.

```html
<lr-carousel navigation pagination aria-label="Screenshots">
  <lr-carousel-item
    ><img alt="Dashboard overview" src="overview.png"
  /></lr-carousel-item>
  <lr-carousel-item
    ><img alt="Dashboard details" src="details.png"
  /></lr-carousel-item>
</lr-carousel>
```

```html
<lr-carousel
  navigation
  pagination
  mouse-dragging
  slides-per-page="3"
  slides-per-move="2"
  aria-label="Projects"
>
  <lr-card>Solar</lr-card>
  <lr-card>Wind</lr-card>
  <lr-card>Battery</lr-card>
  <lr-card>Hydro</lr-card>
</lr-carousel>
```

---

## `lr-carousel-item`

Optional semantic wrapper for one slide in `<lr-carousel>`. Mirrors `wa-carousel-item` /
`sl-carousel-item`. The carousel also accepts arbitrary slotted elements, so this element is useful
when a migration needs the explicit item tag — and it is the one slide shape whose contract lets the
carousel generate group semantics and a localized "Slide N of M" name for it (see `<lr-carousel>`
above). An explicit `role`, `aria-roledescription` or `aria-label` you set yourself always wins,
including a value added, changed, or removed after connection. The carousel temporarily controls
`inert` and `aria-hidden` while an item is off page, then restores your retained values when it is
visible, removed, or disconnected.

**Slots:** default slide content.

**CSS parts:** `base`.

**Themeable custom properties:** `--aspect-ratio` — the slide wrapper's aspect ratio. It inherits
when set on the item, an owning horizontal carousel, or any ancestor; the slides of a vertical
carousel ignore it and follow the block allocation. Unset, the wrapper sizes to its content.

```html
<lr-carousel>
  <lr-carousel-item>Dashboard overview</lr-carousel-item>
  <lr-carousel-item>Dashboard details</lr-carousel-item>
</lr-carousel>
```

---

## `lr-button-group`

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

Responsive semantic grouping primitive for related action controls. It preserves the slotted
controls and exposes `role="group"` on its internal wrapper (parts `base`, also named `button-group`).
It holds no state and handles no keys; for a row of toggles with pressed state behind one tab stop,
use `lr-toggle-group`.

**Properties:**

- `orientation: LyraOrientation = 'horizontal'` (reflected; the shared
  `'horizontal' | 'vertical'` layout axis, with no component-local alias; an unsupported attribute
  or property value, or removing the attribute, resolves to `'horizontal'` and the reflected
  attribute is rewritten to match)
- `label: string = ''` — accessible group-name fallback; a host `aria-label`, when present, wins
  including an explicitly empty value
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible group name ahead of
  `label`; an empty property leaves the group unnamed only while no non-empty host attribute is set

A host `aria-describedby` is projected onto the same `role="group"` wrapper.

**Slots:** default action controls.

**CSS parts:** `base` (the `role="group"` flex wrapper; wraps within its allocation).

Further CSS parts: `button-group`: Web Awesome-named alias on the same wrapper as `base`.

**Themeable custom properties:** `--lr-button-group-gap` (default `var(--lr-space-2xs)`) — gap
between slotted controls on both axes. `--lr-button-group-justify` (default `normal`) is the
`justify-content` of a horizontal group: give the host a width (for example `display: flex` or
`inline-size: 100%`) and set `space-between` or `space-evenly` to spread the buttons across it.

**Sizing.** The group derives its width from its content and wraps within a constrained
allocation. The host can shrink to fit the available space. Each control retains its own
minimum hit target and may extend past an allocation narrower than that target.
To fill a definite host width, set `lr-button-group::part(base) { inline-size: 100%; }`.

---

## `lr-scroller`

Responsive overflow surface with optional previous/next controls. The default slot remains the
consumer's content, and the viewport is a native scroll container that works in narrow panels as
well as full-width layouts.

**Properties:**

- `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected) — an unsupported attribute
  value or property write behaves as `'horizontal'` and the attribute is repaired to match
- `controls: boolean = false` (reflected) — show previous/next controls; a horizontal scroller
  with controls hides its native scrollbar (touch, wheel, trackpad and keyboard scrolling remain),
  a vertical one keeps it
- `withoutScrollbar: boolean = false` (attribute `without-scrollbar`, reflected) — hides the
  native scrollbar while preserving scrolling
- `withoutShadow: boolean = false` (attribute `without-shadow`, reflected) — suppresses both
  logical edge cues without changing native scrolling or the optional controls
- `scrollStep: number = 0` (attribute `scroll-step`) — custom step; zero uses 80% of the viewport
- `label: string = ''` — accessible region name; a host `aria-label` is used when set
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name of the
  viewport region; wins over `label` and the localized default, and an explicit empty value leaves
  the region unnamed. A present non-empty host `aria-label` attribute still wins over an empty
  property value

**Events:** `lr-scroll` has detail `{ scrollStart, scrollEnd, scrollLeft, scrollTop }`.
Scroll-driven emissions are coalesced through one `requestAnimationFrame` tick, so a fling that
fires dozens of native `scroll` events produces at most one `lr-scroll` per frame. This is the
scroller's own event shape, not `lr-virtual-list`'s `lr-virtual-scroll` event
(`{ scrollTop, viewportHeight }`).

**Slots:** default scrollable content.

**CSS parts:** `base`, `viewport`, `content`, `start-shadow`, `end-shadow`, `previous`, `next`,
`control` (shared by `previous` and `next`), and `previous-glyph`/`next-glyph` (the SVG chevron
inside each, pointed by the part: toward the inline start/end, mirrored under RTL, and up/down in a
vertical scroller). A host `aria-describedby` is projected onto the focusable `viewport` region. Each shadow is hidden at its corresponding measured edge and uses
logical positioning, so both cues and gradients mirror under RTL and rotate to the block axis in a
vertical scroller. Before the first client measurement, both cues are hidden and both optional
controls are disabled, so server-rendered markup never advertises a false scroll direction. A control
that has focus when it reaches its edge and disables, or is removed by turning `controls` off, hands
focus to the viewport rather than dropping it to `<body>`. `:state(focus-visible)` is set on the host while the viewport has keyboard focus. The controls scroll with the viewport's
own `scroll-behavior` (smooth by default, or an author `::part(viewport)` override), and instantly
under reduced motion, including an inherited `data-lr-motion="reduce"`. Under forced colors a
hovered or pressed control paints `Highlight`/`HighlightText` and a disabled one `GrayText`.

Set `accessibleLabel` or the host `aria-label` to name the viewport. The viewport and its
buttons keep unmodified navigation keys within the scroller. The scroller leaves key events from
slotted controls available to the application. Set `--lr-scroller-gap` for the space between
content items and `--lr-scroller-controls-gap` for the space between the viewport and its controls;
without `controls`, the viewport takes the whole track and no gap is reserved.

**Themeable custom properties:** `--lr-scroller-control-size` (default `var(--lr-size-2rem)`) — the
previous/next control's box size; the interactive target never shrinks below `--lr-icon-button-size`
regardless. `--lr-scroller-control-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-scroller-control-active-bg` (default a deeper mix of the hover fill) independently theme
the previous/next hover and pressed fills. `--lr-scroller-min-block-size` (default `var(--lr-size-10rem)`) — the vertical
orientation's minimum block size, ignored while horizontal. `--shadow-color` (default
`var(--lr-color-surface)`) and `--shadow-size` (default `var(--lr-size-2rem)`) theme each edge cue's
base color and logical extent; `--lr-scroller-shadow-color` and `--lr-scroller-shadow-size` are
Lyra-prefixed aliases for the same two (mirroring `lr-split-panel`'s alias pattern for its own
upstream-named props), and win when both spellings are set. The viewport's mouse-hover preview has
its own four-longhand outline shape, matching `lr-virtual-list`'s: `--lr-scroller-hover-outline-width`
(default `var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))`),
`--lr-scroller-hover-outline-style` (default `solid`), `--lr-scroller-hover-outline-color` (default
`var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))`, set to `transparent` to
opt out entirely), and `--lr-scroller-hover-outline-offset` (default `var(--lr-focus-ring-offset)`).
The two `--lr-theme-scroll-region-hover-outline-*` inputs retheme every scroll region's hover
preview at once; unset, all four resolve to the rule's previous literal paint. The `viewport` part also honors the
opt-in theme-level `--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color`
hooks (defaults `auto`/`auto`/`auto`, matching its previous unconditional `scrollbar-width: auto`) — set
any of them on `:root` or any ancestor for one declaration to retheme every internal scroll container in the library,
including `lr-table`, `lr-virtual-list`, `lr-code-block`, and `lr-code-editor`.

```html
<lr-scroller controls label="Project cards">
  <lr-card>Solar</lr-card>
  <lr-card>Wind</lr-card>
  <lr-card>Battery</lr-card>
</lr-scroller>
```

---

## `lr-tab-group`

Use `--lr-tab-group-tablist-justify` to align fitting horizontal tabs at `start`, `center` or
`end`. The default is normal flex alignment. Overflow aligns to inline-start in either
direction so the first tab stays reachable.

The strip scrolls just enough to show the active tab in full, without animation: on the first
render (a declarative `active`), whenever it changes (keyboard, click or a write to `active`), when
tabs are added later and after the scroll controls appear. The page does not scroll.

Screen-reader users can activate the named close button for each closable tab after the tablist, including for an inactive tab. Keyboard users can press Delete on the focused tab.

A descriptor’s `aria-labelledby` or `aria-label` names its rendered tab. The default slot supplies the fallback name.

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

A tab strip. Mirrors `wa-tab-group` / `sl-tab-group`.

Set `href` on a tab descriptor to make its enabled control a native link with `role="tab"`.
For example, `<lr-tab panel="settings" href="#settings">Settings</lr-tab>` selects the
settings panel and follows the fragment on activation. The context menu, middle click, and
modified clicks use the browser's link behavior. Canceling `lr-tab-group-select-request`
also cancels navigation. Tabs without a permitted destination use the usual button.

Arrow navigation keeps the group's existing activation mode and does not visit URLs. For a
route-backed strip, use `activation="manual"` so arrows move focus and Enter or Space follows
the focused link. Set the group's `active` property to the panel key for the current route
on initial load and on router updates, including Back and Forward. For a fragment route whose
keys match panel names, the route handler can assign `group.active = location.hash.slice(1) || 'overview'`
on `hashchange`.

With manual activation, removing the focused unselected tab rehomes actual focus to a valid survivor
while retaining a valid selected tab and panel. This repair emits no show/hide events and preserves
focus already held by an outside control. When the active tab leaves while focus rests on another
surviving tab, that focus stays put; replacing every tab in one update selects the first navigable
new tab rather than leaving every panel hidden.

The internal overflow drawer's lifecycle events (`lr-show`, `lr-hide`, `lr-close` and the rest)
stay inside the group, so a `lr-close` listener on the group only sees closable `<lr-tab>`
descriptors. Selecting an overflow menu item returns focus to More only when a selection listener
has not moved it elsewhere; a focused close action, More control or menu item whose tab leaves hands
focus back to the strip, and `<lr-tab>.blur()` also releases More or the menu item standing for a
collapsed tab. While the drawer module is still loading, focus stays on the visible strip. Disabled
overflow items and an exhausted `fixed-scroll-controls` control read as unavailable and show no
pressed state. A panel whose name matches another tab's internal projection slot (`x-tab` beside a
tab for `x`) still renders in its own panel. Unsupported values of `placement`, `activation` and
`overflow`, from markup or script, resolve to their defaults at once and the attribute is rewritten;
removing the `active` attribute restores `''`.

In a host with a definite block size, `fill-body` (`fillBody`) stretches the active panel to the
body's block size and moves scrolling into the panel content, the same attribute `lr-card` and
`lr-dialog` use. Without it, the body scrolls and each panel keeps its content height.

**Renamed in 8.0.0.** This element used to be `<lr-tabs>`. The tag is now `<lr-tab-group>`, its
single `lr-tabs-change` event is now the `lr-tab-hide` → `lr-tab-show` pair below, and every
`--lr-tabs-*` custom property is now spelled `--lr-tab-group-*` (`--lr-tabs-selected-color` →
`--lr-tab-group-selected-color`, and so on). Neither old spelling survives as an alias, and all
three fail silently: `<lr-tabs>` is an unknown element that renders its children unstyled,
`lr-tabs-change` never fires, and a `--lr-tabs-*` declaration is inert. Rename all three in the same
change. The rename is what lets `<lr-tab>` and `<lr-tab-panel>` (below) exist as a family, which is
what makes migrating from either upstream a pure tag rename.

**Canonical child model:** direct `<lr-tab panel="x">` + `<lr-tab-panel name="x">` pairs. This is
the single shape shared with both upstreams, so markup renames mechanically. The pre-9.0
`<div slot="x" label="…">` data/attribute model is removed; migrate each former child into one
descriptor and one matching panel. An unpaired panel never creates a tab.

Set the native `hidden` attribute on an `<lr-tab>` to omit its button from the strip and keyboard
navigation while keeping its paired panel available. An external control can call `show(name)` to
open that panel. The group's `active` property and a child's explicit initial `active` hint can
also select it. Hidden tabs are skipped when picking a default selection. Hiding the selected
visible tab selects the next visible enabled tab, or the previous one when there is no following
candidate. A shown panel whose tab is hidden takes its accessible name from the descriptor.

The group assigns private projection `slot` values itself; consumers do not need to write them.
Those writes are temporary ownership, not destructive normalization: when a descriptor or panel is
removed, moved to another group, disconnected/reconnected, or adopted into another document, the
group restores that element's latest author-owned `slot` value. An author write made while the group
owns the projection is remembered and then reprojected until release.

**Slots:** default — canonical `<lr-tab>`/`<lr-tab-panel>` pairs. `nav` is the upstream-compatible
projection slot a standalone `<lr-tab>` uses before a hydrated group assigns its private slot.
Use `nav-start` for a brand or heading and `nav-end` for actions. Both sit
inside `nav`, before and after the tablist and its scroll buttons. They follow logical inline
direction on top and bottom strips and sit above and below the tablist on side strips. Their size
reduces the space available to the tabs, including when the overflow menu decides which tabs fit.
Slotted links and controls keep their normal tab order. Tab arrow keys only navigate the tablist.

Each `<lr-tab>`'s content is projected into the real `role="tab"` button, so a tab can carry an icon
or badge while the button's accessible name stays exactly its accessibility-exposed flattened text.
Direct default-slot element roots in that visual label become inert while projected and regain
their latest author-owned inert state when released; use text/glyph markup, not an independent
action. Author `aria-hidden`, hidden, inert, and CSS-hidden branches are excluded from the name, and
direct-label text or visibility changes refresh it. `active` on a paired or labeled unpaneled tab is
an SSR hint: the group reads an initially active tab and then keeps the source tab and any matching
panel attributes synchronized with its own selection after hydration.

Implements the WAI-ARIA APG tabs pattern. With the default `activation="auto"`, Left/Right (swapped
under RTL, or Up/Down when `placement` is `start`/`end`) move focus _and_ selection together; with
`activation="manual"` they move focus only and Enter/Space commits. Home/End jump to the first/last
enabled tab, and a roving `tabindex` follows the focused tab. Keys pressed with Alt, Ctrl or Meta,
and IME composition keys, are never handled (Alt+ArrowLeft stays browser Back).
Keyboard handling starts from the real event-target tab (then actual shadow focus), so a controlled
`active` write cannot make Arrow/Delete/Enter operate on a different remembered tab.
An enabled `closable` `<lr-tab>` also puts `aria-keyshortcuts="Delete"` on its real tab button.
Delete emits that descriptor's `lr-close` request without creating a second tab stop or changing
selection.

**Properties:**

- `active: string = ''` (reflected) — the active tab's panel name; falls back to the first enabled
  tab whenever the current value doesn't resolve to one, and to the following (else preceding)
  enabled tab when the active tab is removed, disabled or made inert (tracked via a
  `MutationObserver`). A name assigned while the group has no tabs yet is kept and selected once
  its tab arrives
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name applied to the
  `role="tablist"` strip; attribute-reflects from a host-level `aria-label`. `null` omits the
  attribute; an explicitly empty value is preserved (there is no localized default name).
- `label?: string` — fallback accessible name for the strip when no `aria-label` is supplied. The
  drawer trigger and drawer use the same resolved name, or the localized navigation label when
  neither is set.
- `placement: 'top' | 'bottom' | 'start' | 'end' = 'top'` (attribute `placement`, reflected) — which
  edge the strip sits on. `start`/`end` are _logical_, so they mirror under RTL with no `:dir()`
  rule of your own; either turns the tablist vertical, which sets `aria-orientation="vertical"` and
  switches the navigation keys to Up/Down per the APG.
- `fillBody: boolean = false` (attribute `fill-body`, reflected) — stretches the active panel to the body's available block
  size in a height-bounded group. The panel's content can own scrolling in this mode. By default
  the body scrolls while a top or bottom tab strip keeps its natural height.
- `activation: 'auto' | 'manual' = 'auto'` (reflected) — `auto` moves selection with focus; `manual`
  moves focus only and waits for Enter or Space. Use `manual` whenever revealing a panel is
  expensive: automatic activation would reveal every panel the user arrows past. Under `manual` the
  roving `tabindex="0"` sits on the _focused_ tab, which may differ from the selected one.
- `withoutScrollControls: boolean = false` (reflected, attribute `without-scroll-controls`) and
  `noScrollControls: boolean = false` (reflected, attribute `no-scroll-controls`) — the same opt-out
  under Web Awesome's spelling and Shoelace's. Both are read, either one suppresses the overflow
  scroll controls described below, and neither is deprecated: a consumer arriving from either
  upstream finds their own attribute working. Left unset, an overflowing horizontal strip gets the
  controls.
- `overflow: LyraTabGroupOverflow = 'scroll'` (reflected) — horizontal strips support native scrolling,
  a More menu for trailing tabs (`'menu'`), or a responsive navigation drawer (`'drawer'`).
  Vertical strips use native scrolling.
- `mobileBreakpoint: string = '48rem'` (attribute `mobile-breakpoint`) — maximum allocated inline size
  at which a horizontal drawer-enabled strip moves into its drawer.
- `noPanels: boolean = false` (attribute `no-panels`, reflected) — renders a navigation landmark
  with native route links, omits the body and panels, and marks the active route with `aria-current="page"`.
- `fixedScrollControls: boolean = false` (reflected, attribute `fixed-scroll-controls`) —
  keeps both controls laid out across an overflowing range. Without it, the start control is hidden
  at the logical start and the end control is hidden at the logical end; an exhausted control is a
  no-op in either mode. The flag never makes controls appear on a row that fits, which remains gated
  on real overflow.
- `defaultSlot: HTMLSlotElement` (property only) — the real unnamed shadow slot expected by mapped
  integrations. Lyra exposes it for slot observation but keeps it hidden because every accepted
  tab and panel is projected through a deterministic named slot.

**Methods:** `show(name: string): void` activates the matching enabled, non-inert tab through the
same `lr-tab-hide` then `lr-tab-show` sequence as pointer/keyboard selection. A hidden descriptor
with a matching panel is eligible and stays out of the strip. Unknown, disabled, inert, and
already-active names are no-ops. `focusTab(name: string, options?: FocusOptions): boolean` moves
keyboard focus to the real `role="tab"` button of the matching enabled, non-inert tab and moves the
roving `tabindex` with it — for example after `show(name)`, or when closing an overlay opened from a
tab. Under `activation="auto"` focus and selection move together, so focusing an unselected tab
also selects it exactly as `show()` does (`lr-tab-hide`/`lr-tab-show`, never `lr-activate`); under
`activation="manual"` only focus moves. It returns `false` and changes nothing for an unknown,
hidden, disabled or inert name, or for a tab added since the group last read its children (await
`updateComplete` first). If the browser cannot focus the target, for example because CSS hides
the tab strip, the method returns `false` without updating selection or the roving tab stop.
Calling `focus()` on an `<lr-tab>` descriptor does the same for that tab.

```js
group.show("activity");
group.focusTab("activity");
```

**Navigation without panels.** For routes whose content lives outside the group, set `no-panels`, give each `lr-tab` a route key in `panel` and a destination in `href`, and bind `active` to the current route. The strip becomes a navigation landmark. Its links have native Tab order, Enter and modified-click behavior, and the active route has `aria-current="page"`. Arrow keys and Home/End move focus without changing routes. The group omits the body and panel relationships. Both drawer and More-menu overflow work with these links.

**Responsive drawer.** Set `overflow="drawer"` on a horizontal tab group to replace the strip with a navigation button at or below its allocated `mobile-breakpoint` (default `48rem`). For example, `<lr-tab-group overflow="drawer" mobile-breakpoint="900px" aria-label="Sections">` names both the button and the drawer. The drawer uses the original tab labels, icons, links, disabled states and selected panel. Choosing a tab follows the usual selection request and events, then returns focus to the button. Above the breakpoint the usual horizontal strip returns. Side placements keep their vertical strip.

**Overflow menu.** A horizontal group with `overflow="menu"` reserves room for the More trigger
when its tabs exceed the available inline size. The trigger represents the active tab when that
tab is inside the menu. Under either activation mode, Arrow keys and Home/End move among the
visible tabs and the More trigger. Enter, Space or ArrowDown opens the menu. Within it, Up/Down and
Home/End move through the choices, Enter or Space selects, and Escape returns to the trigger.
A disabled or inert tab cannot be selected. Author-hidden descriptors stay out of both the
strip and the menu. `show(name)` can still select a tab by name, and `focusTab(name)` can
focus the More trigger for a tab inside the menu. Override the `tabGroupMore` message to name the
trigger, and set `--lr-tab-group-tab-padding` to tighten spacing in a compact header. The group
updates which tabs fit when their measured widths change, including after font, icon, or padding
changes.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-tab-group.js';
  import '@aceshooting/lyra-ui/components/lr-tab.js';
  import '@aceshooting/lyra-ui/components/lr-tab-panel.js';
</script>

<lr-tab-group overflow="menu" aria-label="Workspace" style="inline-size: min(100%, 18rem);">
  <lr-tab panel="overview">Overview</lr-tab>
  <lr-tab panel="history">Activity history</lr-tab>
  <lr-tab panel="exports">Saved exports</lr-tab>
  <lr-tab-panel name="overview">Workspace overview</lr-tab-panel>
  <lr-tab-panel name="history">Recent activity</lr-tab-panel>
  <lr-tab-panel name="exports">Files ready to download</lr-tab-panel>
</lr-tab-group>
```

**Overflow scrolling.** The tablist is a native scroll container (`overflow-x: auto`). A
horizontal row that does not fit additionally gets two pointer scroll controls flanking it inside
`[part="nav"]`. Horizontal tablists hide the browser scrollbar when these controls are enabled.
Touch, trackpad and keyboard scrolling still work. Set `without-scroll-controls` or
`no-scroll-controls` to use the browser scrollbar in a horizontal strip. Vertical tablists use the
browser scrollbar. Logical edge state drives both controls and the mask: at the initial edge only the
inline-end fade/control appears, in the middle both appear, and at the final edge only inline-start
appears. Native scroll plus a `ResizeObserver` on the strip and its rendered tabs refresh that state,
so intrinsic label/font geometry changes cannot leave stale controls. The same contract works under
RTL, and forced-colors mode removes the alpha mask entirely instead of obscuring text. A row that
fits gets neither affordance.

Controls are rendered only for horizontal placement. A `start`/`end` strip scrolls natively in the
block direction, and in a fixed block allocation the vertical nav, tablist, and panel body stay
within the group: the tablist and body become their own scroll containers rather than expanding the
host. One horizontal control press travels 80% of the visible row smoothly, or instantly under
`prefers-reduced-motion`; under RTL the physical delta mirrors.

The controls are `aria-hidden="true"` and `tabindex="-1"`: a pointer affordance only, matching
upstream. The strip is already fully keyboard-scrollable without them — the roving `tabindex` puts
every tab one arrow key away and focusing a tab scrolls it into view — so two extra tab stops in the
middle of the strip would buy no capability. They still carry a localized `aria-label`, so the name
is there for automation and for a consumer that chooses to expose them. Pressing one does not move
focus off the tab the user was on.

**Events:**

- `lr-tab-group-select-request` (`detail: { value: string, previousValue: string }`) — a user
  activation (click, Arrow/Home/End under `activation="auto"`, Enter/Space under
  `activation="manual"`) is about to switch to a tab that is not active; `active` still holds
  `previousValue` while it dispatches. Cancelable: `preventDefault()` keeps the current tab, and
  none of `lr-tab-hide`/`lr-tab-show`/`lr-activate` fire. A listener may instead resolve it by
  assigning `active` itself, which also suppresses the built-in switch. Re-picking the active tab
  and `show()` never ask.
- `lr-tab-show` (`detail: { name: string }`) — a tab became active via click, keyboard, or `show()`,
  or because the active tab was removed, hidden, disabled or made inert and selection moved to its following
  (else preceding) tab. Not fired for the initial default or a direct `active` write.
- `lr-tab-hide` (`detail: { name: string }`) — the outgoing tab, emitted immediately _before_ the
  matching `lr-tab-show`, so a listener that tears down the old panel always runs before the one
  that builds the new one; the only event when no tab remains to select. Not fired when there was no
  previous selection.
- `lr-activate` (`detail: { value: string }`) — fired on **every** user activation of a navigable
  tab (a click, an Arrow/Home/End key under `activation="auto"`, or Enter/Space under
  `activation="manual"`), whether or not the active tab actually moved. Bubbling, composed, not
  cancelable — it reports that the user picked a tab and gates nothing. `value` is the activated
  tab's panel name, the same identity `lr-tab-show` reports under the key `name`. Use it for the
  repeat pick `lr-tab-show` deliberately stays silent for: "reload that panel". From the keyboard
  that case is otherwise unobservable, because Home on an already-first active tab (or End on an
  already-last one) activates a tab and produces no click at all. When an activation _does_ move the
  tab, `lr-tab-hide` and `lr-tab-show` are emitted first. The programmatic `show()` method is not a
  user activation and never fires it.

```html
<!-- element model: renames straight across from wa-/sl- -->
<lr-tab-group placement="start" activation="manual">
  <lr-tab panel="general">General</lr-tab>
  <lr-tab panel="danger" disabled>Danger zone</lr-tab>
  <lr-tab-panel name="general">General settings</lr-tab-panel>
  <lr-tab-panel name="danger">Danger zone</lr-tab-panel>
</lr-tab-group>
```

**CSS parts:** `base` and `tab-group` are aliases on the same root wrapper around the tablist and
panels; `nav` (the row wrapping the
tablist together with the two overflow scroll controls; mirrors the upstream part of the same name),
`nav-start` and `nav-end` (navigation slot wrappers),
`tablist` and `tabs` (aliases on the `role="tablist"` row of tab buttons and scroll container),
`body` (wrapper around all panels), `scroll-button`, `scroll-button__base` and `scroll-button__button` (aliases shared by
both overflow controls), `scroll-button-start`/`scroll-button--start` and
`scroll-button-end`/`scroll-button--end` (aliases on the individual
controls that scroll the tabs toward their inline start and end — under RTL "start" is the
right-hand one), `scroll-button-glyph` (the chevron wrapper inside a control; this wrapper is what
mirrors under RTL, never the icon), `tab` (a single tab button), `active-tab-indicator` (the selected
tab's directional indicator), and `panel`
(a single `role="tabpanel"` wrapper, one per tab, hidden unless active). Menu mode additionally
exposes `overflow-trigger` (More), `overflow-menu` (the popup) and `overflow-item` (a menu choice).
Drawer mode exposes `overflow-trigger` on its navigation button and `overflow-drawer` on the modal drawer.
The two scroll controls exist in the DOM for horizontal `placement` in scroll mode when no
scroll-control opt-out is set. Non-overflow and inactive-edge qualifiers are wrapped in `:where()`, so a consumer's
own `::part(scroll-button)` rule can override presentation without `!important`.

**Themeable custom properties:** `--lr-tab-group-nav-slot-gap` (default `var(--lr-space-m)`)
spaces navigation slot items and separates them from the tab strip.
`--lr-scroll-fade-size` (default `2rem`) — width of the mask fade
at each inline scroll edge of the tablist, painted only while the tablist actually overflows and
only for a horizontal `placement`. `--lr-tab-group-selected-color` (default
`var(--lr-color-brand)`) — text color of the selected tab, scoped to `[aria-selected='true']` only,
so it never repaints a hovered unselected tab. `--lr-tab-group-indicator-color` (default
`var(--lr-color-brand)`) — the selected tab's indicator rule, themeable independently of its text
color (an underline on a `top`/`bottom` strip, an inline edge on a vertical one).
The navigation track accepts `--lr-tab-group-nav-bg`, `--lr-tab-group-nav-border`,
`--lr-tab-group-nav-radius`, `--lr-tab-group-nav-padding` and `--lr-tab-group-nav-shadow`.
Use `--lr-tab-group-tab-radius` for the tab corners, `--lr-tab-group-tab-selected-bg` for the
selected tab, and `--lr-tab-group-tab-hover-bg` for hovering an unselected tab. Both fills default
to transparent. To make a contained track, use a tinted nav and rounded tabs with
`--lr-tab-group-track-width: 0px` and `--lr-tab-group-indicator-color: transparent`.

`--lr-tab-group-hover-color` (default `var(--lr-color-text)`) — text color of a hovered, non-disabled
tab, independent of the two selected-state hooks. All three are declared as inline `var()` fallbacks
at the point of use rather than on `:host`, so each can be set on the element _or on any ancestor_ —
the pattern exists because `::part(tab)[aria-selected='true']` is invalid CSS (Shadow Parts forbids
an attribute selector after `::part()`), which previously left overriding the library-wide
`--lr-color-brand`/`--lr-color-text` tokens as the only way to restyle a selected or hovered tab,
repainting everything else that reads them. Unset, each falls back to the token its rule used
before, so rendering is unchanged. The upstream hooks `--indicator-color` (selected indicator),
`--track-color` (resting strip rule), and `--track-width` (resting strip-rule thickness) are read
first, with the Lyra/token values as fallbacks; `--lr-tab-group-track-width` (default
`var(--lr-border-width-thin)`) is the Lyra-prefixed strip-rule thickness behind `--track-width`, on
whichever edge `placement` puts the rule, and the selected underline keeps overlapping it exactly.
The tab buttons themselves take `--lr-tab-group-tab-padding` (default
`var(--lr-space-s) var(--lr-space-xs)`), `--lr-tab-group-tab-font-size` (default `inherit`) and
`--lr-tab-group-tab-min-block-size` (default `auto`, for a taller touch-friendly strip); because the
group renders the real tab button, these are set on the group or an ancestor, not on `<lr-tab>`.
`--lr-tab-group-vertical-nav-max-inline-size`
(default `var(--lr-size-12rem)`) caps a `start`/`end` nav's logical inline size while still allowing
it to shrink in a constrained allocation. Its inline fallback means it can be set on the group or
an ancestor; long single-line tab labels ellipsize within the cap rather than expanding the group or
starving the panel.

`--lr-tab-group-active-bg` (defaults to mixing the resting tab fill with the theme's pressed share) and
`--lr-tab-group-active-color` (default
`var(--lr-tab-group-hover-color, var(--lr-color-text))`) style a pressed, non-disabled tab.
The overflowing row's controls have their own hooks:
`--lr-tab-group-scroll-button-hover-color` (default `var(--lr-color-text)`),
`--lr-tab-group-scroll-button-active-bg` (default `color-mix(in oklab, transparent,
var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and
`--lr-tab-group-scroll-button-active-color` (default `var(--lr-color-text)`). Each is an
inline fallback, so a wrapper can retheme the interaction state without affecting ordinary tabs,
selection, or the other control state.

`--lr-tab-group-body-overflow` (default `auto`) sets the body part's `overflow`; set `visible` or `clip` when content that rounds one device pixel taller than the body (some zoom levels and pixel ratios) shows a spurious scrollbar. `fill-body` keeps its own `clip`.

Set `--lr-tab-group-panel-padding-block-start` on the group or an ancestor to adjust the
block-start padding of the `panel` wrapper. It defaults to `var(--lr-space-xs)` and accepts
`0` for a flush layout. Use `--padding` on an individual `lr-tab-panel` for its inner padding.

The active panel's mouse-hover preview — a subtler cue than `:focus-visible` for a panel that is
also keyboard-focusable, matching `lr-scroller`'s viewport and `lr-carousel`'s scroll container —
has its own four-longhand outline shape: `--lr-tab-group-panel-hover-outline-width` (default
`var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))`),
`--lr-tab-group-panel-hover-outline-style` (default `solid`),
`--lr-tab-group-panel-hover-outline-color` (default
`var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))`, set to `transparent`
to opt out entirely), and `--lr-tab-group-panel-hover-outline-offset` (default
`var(--lr-focus-ring-offset)`). Unset, all four resolve to the rule's previous literal paint.

Otherwise shared tokens — `--lr-space-xs/-s/-m`,
`--lr-color-border/-border-subtle/-text-quiet/-text/-brand`, `--lr-transition-interactive`, `--lr-radius`,
`--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

**Optional peer deps:** none.

```html
<lr-tab-group aria-label="Settings" active="general">
  <lr-tab panel="general">General</lr-tab>
  <lr-tab panel="advanced" disabled>Advanced</lr-tab>
  <lr-tab panel="downloads" hidden>Downloads</lr-tab>
  <lr-tab-panel name="general">General settings…</lr-tab-panel>
  <lr-tab-panel name="advanced">Advanced settings…</lr-tab-panel>
  <lr-tab-panel name="downloads">Saved downloads…</lr-tab-panel>
</lr-tab-group>
<button id="show-downloads" type="button">Show downloads</button>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-tab-group.js';
  import '@aceshooting/lyra-ui/components/lr-tab.js';
  import '@aceshooting/lyra-ui/components/lr-tab-panel.js';

  const group = document.querySelector('lr-tab-group');
  document.querySelector('#show-downloads').addEventListener('click', () => {
    group.show('downloads');
  });
</script>
```

**Known gotchas:**

- **`inert` on a child excludes its tab from arrow-key navigation, exactly as `disabled` does.** An
  inert element refuses focus outright, so a roving `tabindex` that stepped onto one would leave
  `focus()` a silent no-op and strand the arrow key with focus back on `<body>`. The tab button
  rendered for an inert source child is itself marked `inert`, so the two can never disagree,
  Home/End skip it, and `active` is never resolved to it. Only the child's **own** `inert` counts,
  never an ancestor's: a tab group inside a subtree an open modal has inerted is inert as a whole,
  and treating every tab as unreachable there would reset `active` to `''` and blank every panel for
  as long as the dialog is open.
- Tabs are rebuilt from direct children via a `MutationObserver` — not `slotchange` — because a
  brand-new tab's `slot` name has no matching `<slot>` to fire `slotchange` on until this component
  has already rendered one for it, and neither `slotchange` nor any Lit lifecycle hook observes a
  plain attribute edit on a light-DOM child at all. Text/content and relevant
  accessibility/visibility mutations below a direct `<lr-tab>` refresh that button's flattened
  name; arbitrary nested mutations inside panels remain ignored.
- If two `<lr-tab>` descriptors share the same panel name, the first wins. A second matching panel
  is likewise ignored for projection, keeping selection, focus, events, and ARIA idrefs unambiguous.
- The navigation keys follow `placement`, not the writing mode: a `top`/`bottom` strip uses
  Left/Right (swapped under RTL via `internal/rtl.ts`'s `isRtl()`), and a `start`/`end` strip uses
  Up/Down with no RTL swap, because block flow does not reverse. Only one pair is live at a time —
  there is no set of keys that works for both placements.
- The two overflow controls are `aria-hidden`, so an automated check that looks for a _focusable_
  "scroll tabs" button will not find one. Assert on `[part~="scroll-button"]` (and on the tablist's
  `scrollLeft` moving) instead.

---

## `lr-stepper`

Read `omittedSteps` after assigning `steps` for the number of input positions beyond the 256-position limit.

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

Ordered multi-step wizard/form navigation: an index/label per step, independent
`pending`/`current`/`completed`/`error` progress plus disabled availability, and click-to-jump.
Mirrors `wa-stepper` (its `wa-step` children are `<lr-step>`) and has two authoring modes.

**Data-driven mode** (the original contract): fully data-driven and controlled, like `lr-table`'s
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
- `clickable: boolean = false` (reflected) — steps become buttons (one roving tab stop; Left/Right swap
  under RTL, Up/Down while stacked, Home/End) and a click or Enter/Space jumps to the step. The wrapper is
  then a `<nav>` landmark; otherwise a labelled `role="group"`. The tab stop and arrow keys skip a
  `disabled`, locked or `inert` step, and focus moves to the tab stop when the focused step is
  removed, hidden, disabled, locked or made inert.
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
  `--lr-stepper-step-gap`, each also readable under its unprefixed name (`--marker-size`,
  `--connector-color`, `--connector-color-active`, `--connector-width`, `--connector-gap`, and `--gap`
  for the stacked step spacing), which wins when both are set.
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
  no `ResizeObserver` is armed. Below it, `narrowOrientation` becomes the effective axis instead of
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
  existing `role="listitem"` wrapper rather than a `<button>`: no `tabindex` (the stepper takes no
  tab stop at all), no `aria-disabled`, no click or Enter/Space activation, and therefore no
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
  it stops existing; nothing is left stranded in the tab order. Unset (the default) is
  byte-for-byte the previous behavior.
- `effectiveOrientation: 'horizontal' | 'vertical'` (readonly getter) — the live layout/navigation
  axis actually in effect; identical to `orientation` whenever `orientationBreakpoint` is unset or
  doesn't resolve to a length. Also reflected as `data-effective-orientation` (only present while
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
Parts forbids an attribute selector after `::part()` — so state-specific theming previously meant
overriding a library-wide `--lr-color-*` token and repainting everything else that read it. Unset,
each falls back to the token its rule used before.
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
  A consumer-side `matchMedia()` controller driving the `orientation` attribute directly is still
  supported and still correct — it is simply no longer required for this case.
- in data-driven mode there's no built-in "step forward/back" method — advancing the wizard is
  entirely the host's job: react to `lr-step-select` (or its own Next/Back buttons) and reassign
  `steps` with updated `state` values. Child mode has `next()`, `previous()` and `goTo()`.
- The stepper exposes ordered progress/navigation semantics (`list`/`listitem` plus native step
  buttons), not tabs: it owns no tab panels. Roving tabindex and orientation-aware arrow-key
  navigation remain available independently of those semantics.
- Left/Right (horizontal) and Up/Down (vertical) are mutually exclusive per `orientation` — there's
  no single set of keys that works in both.

---

## `lr-tab`

One tab descriptor for `<lr-tab-group>`. Mirrors `wa-tab` / `sl-tab`. The native `hidden`
attribute omits the button from the strip while leaving a paired panel reachable through the
group's `show(name)` method.

The close button of a closable tab is themed with `--lr-tab-close-hover-bg` and `--lr-tab-close-active-bg`.

A **declarative descriptor, not the interactive control**: the group renders the real `role="tab"`
button and projects this element's content into it, so the whole ARIA and roving-tabindex contract
stays in one place. The host is `display: contents`, contributing no box of its own inside that
button. Direct default-slot element roots in the visual label are inert while projected, while their flattened
accessibility-exposed text explicitly names the real tab button; author-hidden, inert, and CSS-hidden
branches do not contribute. Use text/glyph markup rather than a second action.

**Properties:** `panel: string = ''` (reflected) — the `name` of the `<lr-tab-panel>` this tab
reveals; `disabled: boolean = false` (reflected) — removes the tab from keyboard navigation and
prevents activation; `active: boolean = false` (reflected) — SSR selection hint, synchronized by
the owning group after hydration; `closable: boolean = false` (reflected) — shows the mapped close
affordance. Set the reflected `href: string = ''` property or `href` attribute to render a link tab.
Removing the `panel` or `href` attribute restores `''`.

**Methods:** `focus(options?: FocusOptions): void` forwards to the owning group's real tab button,
exactly as the group's `focusTab(panel)` (under `activation="auto"` that also selects the tab); a
hidden, disabled or inert tab, or a descriptor outside an upgraded group, is not focusable and is left
alone. `blur(): void` removes focus from that button when it has it.

**Events:** `lr-close` (no detail) — the Lyra-convention mapping of Shoelace's `sl-close`, emitted
when the close affordance is clicked or Delete is pressed on the focused owning tab. It bubbles, is
composed and noncancelable. A disabled tab never emits it. The tab never removes itself or its
panel; the consumer handles the request. The owning group separately emits
`lr-tab-show`/`lr-tab-hide`. This name is not dialog-scoped: a tab strip nested inside a consumer's
own `<lr-dialog>` has this event observed by that dialog's own `lr-close` listener too — see
`<lr-dialog>`'s `lr-close` section (in `overlays.md`) for the full list of emitters and the
target-filtering guard. **Slots:** default (the tab's visual label content; direct default-slot element roots
are inert while projected, and its accessibility-exposed flattened text names the real tab button).
**CSS parts:** `base`
and `tab` are aliases on the same projected-content slot; `close-button` and
`close-button__base` are aliases on the same non-focusable visual close affordance. Style the
group's `tab` part for the real interactive tab button.

**Themeable custom properties:** `--lr-tab-close-hover-bg` and `--lr-tab-close-active-bg` for the
close affordance; the group's tab tokens are not settable here. The button
this tab is projected into lives in `<lr-tab-group>`'s shadow root, so it inherits
`--lr-tab-group-selected-color`, `--lr-tab-group-indicator-color` and `--lr-tab-group-hover-color`
from the group host or an ancestor of it. Declaring one on the `<lr-tab>` itself does nothing: this
element is _inside_ that button in the flattened tree, and inheritance only runs the other way.
`<lr-tab>`'s own host is `color: inherit; font: inherit;` for exactly this reason — it makes the
projected element (and therefore its visible label) pick up the real tab button's own computed
color and font, so `--lr-tab-group-selected-color`/`--lr-tab-group-hover-color` reach the rendered
tab text rather than being shadowed by the library's own default text color.

Before group hydration, an unassigned tab places itself in the public `nav` slot. The group then
writes its internal per-tab `slot` attribute itself. A labeled tab with no `panel` gets a stable
synthetic name from its position; the allocator avoids every authored tab and panel name, so mixed
paired/unpaired markup cannot collapse two tabs into one key. An unpaneled descriptor with no
accessibility-exposed label is omitted instead of exposing the synthetic key as its spoken name.

The visual close affordance is non-focusable because `<lr-tab-group>` projects this descriptor
inside the real `role="tab"` button. Rendering another focusable button there would create a
nested-interactive accessibility violation and break the APG's one-stop roving-tabindex model. The
glyph carries a localized `title`, stays out of the accessible name, and stops propagation so
closing an inactive tab never selects it first. Keyboard users focus the same real tab button and
press Delete, advertised through `aria-keyshortcuts`. A separate action following the tablist uses
`tabCloseAction` (English `Close {label}`) for screen readers. Remove the corresponding `<lr-tab>` and
`<lr-tab-panel>` in an `lr-close` listener; the group then reconciles selection automatically.

```html
<lr-tab-group id="documents" aria-label="Open documents">
  <lr-tab panel="overview" active>Overview</lr-tab>
  <lr-tab panel="notes" closable>Notes</lr-tab>
  <lr-tab-panel name="overview" active>Overview content</lr-tab-panel>
  <lr-tab-panel name="notes">Notes content</lr-tab-panel>
</lr-tab-group>
```

```js
const group = document.querySelector("#documents");
group.addEventListener("lr-close", (event) => {
  const tab = event.target;
  const name = tab.panel;
  tab.remove();
  group.querySelector(`lr-tab-panel[name="${CSS.escape(name)}"]`)?.remove();
});
```

---

## `lr-step`

One stage inside a child-driven `<lr-stepper>`: marker (number, check mark, spinner or `icon` slot),
label, optional description and status text. Mirrors `wa-step`. Granular import:
`@aceshooting/lyra-ui/components/lr-step.js`.

**Properties:** `name: string = ''` (reflected; matched by the stepper's `active`, `goTo()` and events);
`completed`, `loading` (spinner, `aria-busy`), `disabled` (unreachable; a disabled button while the
stepper is `clickable`) — booleans, reflected; `variant: 'neutral' | 'brand' | 'success' | 'warning' |
'danger' = 'brand'` (cosmetic marker color; an upcoming `brand` step keeps a neutral outline, and
`neutral` paints from the neutral normal fill and border rather than the brand-tied loud tier; an
unsupported or removed value, from markup or script, falls back to `brand`, as an unsupported
`attention` does to `none`);
`attention: 'none' | 'pulse' | 'bounce' = 'none'` (marker animation, off when the application scope or system requests reduced motion);
`active` (reflected; the stepper keeps it in sync); `with-description`
(server rendering hint). The stepper sets the step's number, `locked` state (a `linear` stepper) and
`clickable`; nothing else needs setting by hand.

More properties: `focus` (`focus()`): Focuses the step's button when the stepper is `clickable`; a
call before the first render is applied once the step has rendered. `blur()` releases that button.
`withDescription` (attribute `with-description`, default `false`): Server rendering only: set it
when a `description` is slotted so the server markup includes it before hydration.

**Slots:** default (label), `description`, `icon` (replaces number/check/spinner).
**CSS parts:** `step`, `connector` (both half lines), `button` (only while the stepper is `clickable`),
`marker`, `spinner`, `content`, `label`, `status` (visually hidden: Completed, Loading, Unavailable,
Locked or Not started), `description`. **Custom property:** `--lr-step-pulse-color`, also spelled
`--pulse-color` (the unprefixed name wins when both are set); layout hooks are the stepper's
`--lr-stepper-*` properties and their unprefixed aliases. **Custom states:** `:state(active)`, `:state(completed)`,
`:state(loading)`, `:state(disabled)`, `:state(locked)` and `:state(clickable)`, e.g.
`lr-step:state(locked) { opacity: 0.6; }`. `customStates: string = ''` (attribute `custom-states`) adds
author-defined states: each space-separated CSS identifier is published as `:state(<name>)`, e.g.
`<lr-step custom-states="error">` with `lr-step:state(error)::part(marker) { border-color: var(--lr-color-danger); }`.
The step's own names (`active`, `completed`, `loading`, `disabled`, `locked`, `clickable`), invalid
identifiers, duplicates, names over 64 characters and names after the 32nd are ignored. It is a
styling hook only (status text and stepper behavior are unchanged), so pair it with a visible cue. Removing the
`name` or `custom-states` attribute restores `''`.
**Accessibility:** host `role="listitem"`; `aria-current="step"`
sits on the focused element (the inner button while clickable, the host otherwise).

```html
<lr-stepper><lr-step name="a" completed>Account</lr-step><lr-step name="b" attention="pulse">Billing</lr-step></lr-stepper>
```

More themeable custom properties: `--lr-stepper-active-bg`: Background of a pressed, enabled
clickable step. `--lr-stepper-connector-active-color`: Color of the line after a completed step;
unset, it follows the completed step's variant. `--lr-stepper-connector-color` (default
`var(--lr-color-neutral-fill-normal)`): Color of the line after a step that is not completed.
`--lr-stepper-connector-gap` (default `var(--lr-size-0-35em)`): Gap between the marker edge and the
line on both sides. `--lr-stepper-connector-width` (default `var(--lr-border-width-medium)`):
Thickness of the line. `--lr-stepper-hover-bg`: Background of a hovered, enabled clickable step.
`--lr-stepper-hover-color` (default `var(--lr-color-text)`): Text color of a hovered, enabled
clickable step. `--lr-stepper-active-color` (default `var(--lr-color-text)`): Text color of a
pressed, enabled clickable step.
`--lr-stepper-marker-size` (default `var(--lr-size-2rem)`): Diameter of the marker. Set on the
stepper or an ancestor. `--lr-stepper-step-gap` (default `var(--lr-space-m)`): Block spacing between
steps while the stepper is laid out vertically.

---

## `lr-tab-panel`

The content revealed by the `<lr-tab>` whose `panel` matches this element's `name`. Mirrors
`wa-tab-panel` / `sl-tab-panel`.

Deliberately carries **no `role="tabpanel"` of its own**: the group renders the `role="tabpanel"`
wrapper this element is projected into, and a second nested tabpanel role would leave the panel
announced twice. Show/hide is the group's job too — this element is always present in the DOM.

**Properties:** `name: string = ''` (reflected) — matches the `panel` of the `<lr-tab>` that reveals
it; `active: boolean = false` (reflected) — SSR visibility hint, synchronized by the owning group
after hydration. **Events:** none. **Slots:** default (the panel's content). **CSS parts:** `base`, also named `tab-panel`
(the content wrapper); the owning group also exposes its outer `panel` wrapper. **Themeable custom
properties:** `--padding` (default `0`) — inner padding on the panel's own `base` wrapper.

---

## `lr-control-group`

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

Semantic grouping for mixed controls and actions. It keeps slotted children in a wrapping
inline-flex row and centers children with different intrinsic heights. Use it for dashboard
toolbars that combine segmented controls, selects, buttons, and other interactive elements.

**Properties:**

- `label: string = ''` — accessible-name fallback for the internal `role="group"`; a host
  `aria-label`, when present, wins including an explicitly empty value.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — the group's accessible name,
  taking precedence over `label`; an explicitly empty value leaves the group unnamed only while
  no non-empty host `aria-label` attribute is set (a non-empty host attribute always wins).
- `responsive: boolean = false` (reflected) — makes the host a CSS size-query container
  (`container-type: inline-size`) so a future `@container` rule can react to this group's own
  allocated width. Left unset, the host is `container-type: normal` and hugs its children. Size
  containment computes the host's content-based width as if it were empty, so a responsive group
  that sits as an ordinary (`flex-basis: auto`) child of a shrink-to-fit flex row takes a `12rem`
  intrinsic width instead of its children's width. `[part="base"]` itself now fills the host's inline size unconditionally (not gated by
  `responsive`): a percentage inline-size against an indefinite/shrink-to-fit containing block
  resolves as `auto`, so this is a no-op unless the host is given a definite inline size, directly
  or via an ancestor.

**Events:** none.

**Slots:** default — controls, buttons, or other action content.

**CSS parts:** `base` — the internal `role="group"` wrapper. A host `aria-describedby` describes
that wrapper.

**Themeable custom properties:** `--lr-control-group-gap` (default `var(--lr-space-xs)`) — gap
between grouped controls; shared spacing and layout tokens apply as well.

```html
<lr-control-group label="Chart controls">
  <lr-segmented></lr-segmented>
  <lr-select></lr-select>
  <lr-button>Export</lr-button>
</lr-control-group>
```

**Known gotchas:**

- This is a layout and semantics primitive; it does not coordinate child values or emit a group
  change event.
- Children wrap according to the group's own allocated inline size, not the viewport width.
- `[part="base"]` fills the host's inline size unconditionally, but the host itself never gets a
  size from `responsive`/`container-type` alone — give the host a definite inline size directly
  (a percentage width, a grid track, a block-level parent) for the fill to have any visible effect.
- Setting `responsive` while this group also sits as a shrink-to-fit flex child sizes it to the
  `12rem` intrinsic-width fallback rather than to its children — only opt in when the group's own
  size comes from somewhere else.

---

## `lr-reorder-list` / `lr-reorder-item`

A generic flat-list reorder primitive: per-row move-up/move-down buttons (always available), plus
Ctrl/Cmd+ArrowUp/ArrowDown from focus anywhere inside a row — the same modifier convention
`<lr-tree>`'s `reorderable` and `<lr-dashboard-grid>`'s `cells-draggable` already establish. By
default this list physically moves its own slotted `<lr-reorder-item>` light-DOM nodes itself
(there is no `data` array prop to reconcile against), and emits `lr-reorder-request` with the full
new order so the host can persist it without hand-rolling its own splice/resort logic. Setting
`controlled` opts into `<lr-tree>`'s controlled `reorderable` contract instead: the list stops
moving anything itself, and waits for the host to reorder its own backing data and re-render the
slotted items to match — reconciled by each item's `value` rather than by element reference, so a
non-keyed host re-render that recreates the moved row (or merely rewrites `value` on the elements
already at each position) still completes the move once the resulting order matches.
`lr-reorder-request` is cancelable — a listener calling `preventDefault()` holds the move open
(mirroring `lr-confirm-bar`'s cancelable approve/deny pattern) until the host calls
`finalizePendingMove()`/`revertPendingMove()`; `controlled` changes what "applying" the move
means (host re-render instead of a physical DOM move) but not this cancelable contract.

Direct item `value` property or attribute edits refresh the owning list's valid identities and
movement boundaries. Correcting a missing or duplicate identity re-enables the corresponding
controls; making it invalid disables them. Identity edits do not emit a reorder event. Removing the
value attribute from a standalone item renders it as absent while preserving `null` readback; an
explicit empty string remains supplied and later valid values recover.

A `locked` item pins its row at its index, for lists mixing editable rows with fixed ones (system
entries, a header row). It renders no move controls, ignores Ctrl/Cmd+Arrow, and is never a move
target, but unlike `disabled` the row stays enabled and its content stays interactive. An unlocked
row moving up or down skips every locked row and swaps with the nearest unlocked row in that
direction, so each locked row keeps its index; `fromIndex`/`toIndex` then differ by more than one.
A move control whose only remaining target is locked is disabled. Locked rows still appear in the
emitted `order`.

```html
<lr-reorder-list label="Columns">
  <lr-reorder-item value="id" locked>ID (fixed)</lr-reorder-item>
  <lr-reorder-item value="name">Name</lr-reorder-item>
  <lr-reorder-item value="created" locked>Created (fixed)</lr-reorder-item>
  <lr-reorder-item value="email">Email</lr-reorder-item>
</lr-reorder-list>
<!-- Moving "email" up emits order ["id", "email", "created", "name"]. -->
```

A `controlled` list can render one window of a longer host-owned sequence — a page, or a
virtualized slice. `has-previous`/`has-next` say rows exist outside the mounted window on that side,
so the edge row's move control and Ctrl/Cmd+Arrow stay enabled toward it instead of disabling at
the window edge. Moving out of the window emits a cross-window `lr-reorder-request` whose detail
adds `value` (the moved row) and `crossWindow` (`'previous'` or `'next'`); the host swaps the row
with its neighbour in its own data and, in its next render, shows whichever window should hold the
row now (the adjacent page, or the same rows shifted by one). Once a different window — or the same
rows at a new `window-start` — settles with the moved `value` mounted, the list restores focus to
that row's move control and announces its position. `window-start` offsets the emitted indexes and
the announced position to the whole sequence; `total-count` supplies the announced total, and
without it a windowed list announces the position alone (`reorderItemMovedPosition`). Update
`window-start` in the same render as the rows it describes, and re-render after the event
dispatch rather than inside the listener — a synchronous membership change during dispatch
cancels the move, as for any request.

```html
<!-- Rows 10-12 of 30: the first row can move onto page one, the last onto page three. -->
<lr-reorder-list label="Playlist" controlled has-previous has-next window-start="10" total-count="30">
  <lr-reorder-item value="track-11">Track 11</lr-reorder-item>
  <lr-reorder-item value="track-12">Track 12</lr-reorder-item>
  <lr-reorder-item value="track-13">Track 13</lr-reorder-item>
</lr-reorder-list>
<!-- Moving "track-11" up emits { order: ["track-12", "track-13"], fromIndex: 10, toIndex: 9,
     value: "track-11", crossWindow: "previous" }. -->
```

Movement boundaries reconcile once after an accepted internal move; native slot changes and item
identity changes remain authoritative. An explicit item `aria-label` avoids content-name
observation; otherwise the item refreshes its cached accessible name when slotted content changes.

### `lr-reorder-list`

**Properties:**

- `label: string = ''` — accessible-name fallback for the internal `role="list"`. A present host
  `aria-label` always wins over `label`, including when the host value is explicitly empty.
- `disabled: boolean = false` (reflected) — disables every item's move buttons and the Ctrl/Cmd+
  Arrow shortcut, without mutating any item's own `disabled` attribute. Disabling the list while a
  move is held reverts that move, with the `reorderMoveCancelled` announcement.
- `controlled: boolean = false` (reflected) — opts into the controlled mode described above:
  an accepted move waits for a matching host re-render (reconciled by `value`) instead of moving
  the DOM itself. Every move action stays disabled for the whole wait, every item exposes
  `:state(busy)` and the list's `base` part carries `aria-busy="true"`, the same as a
  `preventDefault()`-held move. A host re-render that
  never reaches the exact emitted `order` leaves the move pending indefinitely; one that drops the
  moved `value` entirely (removes or renames that row) cancels it silently, with no announcement.
  Toggling this off while a reconciliation is pending drops it rather than leaving the list stuck
  busy.
- `hasPrevious: boolean = false` (`has-previous`) — while `controlled`, rows exist before the
  mounted window: the first movable row's move-up control and Ctrl/Cmd+ArrowUp stay enabled and emit
  a cross-window request (`crossWindow: 'previous'`). Ignored unless `controlled`.
- `hasNext: boolean = false` (`has-next`) — the same after the last mounted row
  (`crossWindow: 'next'`). Ignored unless `controlled`.
- `windowStart: number = 0` (`window-start`) — while `controlled`, the 0-based sequence position of
  the first mounted valid row; offsets `fromIndex`/`toIndex` and the announced position. Blank,
  negative and non-finite values read as `0`. Ignored unless `controlled`.
- `totalCount?: number` (attribute `total-count`) — while `controlled`, the whole
  sequence's length, used as the announced total; a fraction is truncated. Unset (or zero, a
  fraction below one, negative or non-finite), a list
  with `hasPrevious`, `hasNext` or a nonzero `windowStart` announces only the position, and any
  other list totals by its mounted rows. Ignored unless `controlled`.

**Events:** `lr-reorder-request`
(`detail: LyraReorderDetail { readonly order: readonly string[], readonly fromIndex: number,
readonly toIndex: number, readonly value?: string, readonly crossWindow?: LyraReorderCrossWindow }`,
cancelable) — fired before a move is applied; `order` is an immutable
snapshot of every valid item's stable `value` in the order the move WOULD produce.
While `controlled`, `fromIndex`/`toIndex` are offset by `windowStart`. Only a cross-window move
carries `value` and `crossWindow` (`'previous' | 'next'`); its `order` is the mounted window
without the departing row, and `toIndex` is the position just outside the window
(`windowStart - 1`, or `windowStart` plus the mounted count). A cross-window move completes once a
different window, or a new `windowStart`, settles with the moved `value` mounted; a settled
re-render without that `value` (the host kept a page the row left) completes silently, with no
focus restore. In-window details keep exactly `{ order, fromIndex, toIndex }`. Uncanceled, the
move applies synchronously only if the exact mover, target, membership, order, identities, and
availability remain valid after dispatch — or, while `controlled`, starts waiting for the host's
own re-render to reach that `order` instead. `preventDefault()` holds the move instead: the
internal list exposes `aria-busy="true"`, every move action is disabled, the affected item exposes
`:state(pending)`, and no other move can start until the host resolves it — see **Methods** below.
Synchronous finalize/revert calls from the canceling listener are supported. A held move whose row
or swap target becomes disabled while it waits is reverted the same way. A neighbour that was
already disabled is still a valid swap target: an item's `disabled` removes only its own move
controls, so another row can move past it.

**Methods:** `finalizePendingMove()` — applies a move held via `preventDefault()` (or, while
`controlled`, starts waiting for the host's own re-render instead of moving the DOM itself).
`revertPendingMove(options?: { silent?: boolean })` — discards a held move, restoring the prior
order; pass `{ silent: true }` to suppress the built-in `reorderMoveCancelled` announcement, e.g.
when a host is deferring the decision to a flow of its own (a confirmation dialog, say) that will
communicate the outcome itself. Both methods no-op when nothing is pending.

**Slots:** default — `<lr-reorder-item>` elements.

**CSS parts:** `base` — the internal `role="list"` wrapper. A host `aria-describedby` is projected onto that list.

**Themeable custom properties:** `--lr-reorder-list-gap` (default `var(--lr-space-2xs)`) — gap
between rows.

```html
<lr-reorder-list label="Form fields">
  <lr-reorder-item value="name">Name</lr-reorder-item>
  <lr-reorder-item value="email">Email</lr-reorder-item>
  <lr-reorder-item value="phone">Phone</lr-reorder-item>
</lr-reorder-list>
<script type="module">
  document
    .querySelector("lr-reorder-list")
    .addEventListener("lr-reorder-request", (e) => console.log(e.detail.order));
</script>
```

**Known gotchas:**

- Boundary-disabled state (`atStart`/`atEnd`), `listDisabled`, and `pending` are readonly effective
  state computed by the owning list and exposed through item custom states. `atStart`/`atEnd` stay
  positional within the mounted rows, so with `hasPrevious`/`hasNext` an edge row is `atStart` yet
  its move control stays enabled toward the neighbouring window.
- Every item requires a unique, nonempty stable `value`. Missing, whitespace-only, and later
  duplicate identities remain visible but their move actions are unavailable until corrected.
- Ctrl/Cmd+Arrow is consumed only for a valid owned move. A boundary/no-op gesture or one from a
  nested input, select, link, button, summary, editable region, ARIA widget (slider, combobox,
  listbox, textbox and the like) or custom control retains its native action; a plain focusable
  row wrapper (`tabindex`) still moves its row.
- No pointer drag-and-drop; move-up/move-down buttons and the keyboard shortcut only.
- `controlled` reconciliation is keyed by `value`, never by element reference: a host re-render
  that recreates the moved row as a brand-new element, or one that leaves every node in place and
  just rewrites `value` at each position (the common outcome of a non-keyed `Array.map()` into the
  default slot), both complete the move once the resulting order matches.

---

### `lr-reorder-item`

**Properties:**

- `value: string = ''` — required unique, nonempty stable identifier included in the parent's
  `lr-reorder-request` order array.
- `aria-label` (host attribute) — names the row and is appended to each repeated move action's
  accessible name in place of the row content. A blank or whitespace-only value counts as absent,
  so the row content is used; an explicitly empty value omits the row context.
When the host has no `aria-label`, the item derives a bounded accessible text projection from its
row content for the repeated move-action names.
- `disabled: boolean = false` (reflected) — disables this row's own move buttons only; does not
  hide its slotted content.
- `locked: boolean = false` (reflected) — pins this row at its index: no move controls are
  rendered, the row ignores Ctrl/Cmd+Arrow and is never a move target; other rows skip over it.
  The row itself is not disabled. `atStart`/`atEnd` stay positional. Toggling it refreshes the
  owning list's move availability.
- `atStart: boolean`, `atEnd: boolean`, `listDisabled: boolean`, `pending: boolean` (readonly) —
  effective owner state. Corresponding custom states include `:state(at-start)`, `:state(at-end)`,
  `:state(list-disabled)`, `:state(pending)`, and `:state(busy)`. `:state(invalid-identity)` is
  present while an owning list excludes the row because its `value` is missing or duplicated; a
  standalone row never carries it.

Each move control also carries its localized `moveUp` or `moveDown` action as an `aria-label`
fallback. The reflected `ariaLabelledByElements` relationship retains the full action and row name
and takes precedence in supporting browsers. Automation tools that omit reflected element references
may report only the action fallback; repeated actions can be located within their owning row.

**Events:** `lr-move-request` (`detail: { direction: 'up' | 'down' }` — a move button was activated
while not disabled; handled by the parent `<lr-reorder-list>`, which performs the actual move)

**Methods:** `focusMoveButton(direction: 'up' | 'down'): boolean` — moves focus to the requested
move control and returns whether it did; a no-op returning `false` when that control is disabled
for any reason (this item's own `disabled` or `locked`, the owning list's `listDisabled`, a move
held or a controlled reconciliation pending anywhere in the list, an invalid identity, or that
direction already being this item's boundary or offering only locked rows). The owning `<lr-reorder-list>` uses it for its own post-move
focus restore, including onto a freshly recreated element instance while `controlled`; a host can
call it the same way.

**Slots:** default — arbitrary row content.

**CSS parts:** `base` (row wrapper), `move-up-button`, `move-down-button`,
`move-up-button-control` / `move-down-button-control` (each move control's own native `<button>` —
as of 16.0.0 the move controls are composed `<lr-icon-button>`s: the old part names keep placement,
rotation and activation, while background, radius, hover/press mixes, focus ring and hit-area floor
come from `--lr-icon-button-*`, and the component's own `--lr-reorder-item-move-button-*` hooks still
win over those defaults), `content` (default-slot wrapper).

**Border reaches the composed move controls the same way background/color/radius do.** This
component paints no resting border on either move control, so it relays no
`--_lr-icon-button-border-default` into their private fallback tier — but that absence is not a
gap. The public `--lr-icon-button-border` (and its `-hover`/`-active` variants) is the FIRST arm
of the token chain, resolved by ordinary custom-property inheritance regardless of whether this
component relays a default for that same property, so setting it on either move control or an
ancestor reaches it exactly as the background/color/radius tokens do. A component with no resting
border simply has no default to relay, which is different from border theming being broken. Size
remains the one exception that does not cross this way: use `--lr-theme-icon-button-size`, never
`--lr-icon-button-size` — every `LyraElement` re-declares the latter on its own `:host`, so it
never reaches a composed child (see `llms/tokens.md`).

**Themeable custom properties:** `--lr-reorder-item-gap` (default `var(--lr-space-xs)`) — gap
between the move buttons and the row content. The move-button interaction paints are independent,
inherited inline fallbacks: `--lr-reorder-item-move-button-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-reorder-item-move-button-hover-color` (default
`var(--lr-color-brand)`), `--lr-reorder-item-move-button-active-bg` (default `color-mix(in oklab,
var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and
`--lr-reorder-item-move-button-active-color` (default `var(--lr-color-brand)`). Set them on an item
or any ancestor to retheme only the hover or pressed move affordance.

---

## `lr-segmented`

With `label-display="visible"`, set `labelPlacement` to `start` (attribute `label-placement="start"`) to place the caption at the logical start of the track. The default `top` stacks it above. The start layout uses `--lr-form-control-label-inline-size` (30%) and stacks below `--lr-form-control-label-collapse-inline-size` (20rem). Set `--lr-segmented-color` to change resting unselected text independently of the caption, hint and selected segment. It defaults to `var(--lr-color-text-quiet)`.

Call `focus(options)` to focus the enabled roving segment, `blur()` to release focus, or `click()` to activate it.

Read `omittedItems` after assigning `items` for the number of input positions beyond the 256-position limit.

Caption typography accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

A single-select button row with the WAI-ARIA APG `radiogroup` contract built in:
`role="radiogroup"`/`role="radio"`, roving tabindex, automatic activation (click or arrow-key move
both select immediately, like a native radio group), cyclic Arrow/Home/End navigation among
non-disabled items (ArrowDown/ArrowUp step like ArrowRight/ArrowLeft). Left and Right follow the
track's rendered direction, including CSS direction overrides. First-party invention (no `wa-*`/`sl-*` counterpart) — "choose exactly one of N
labeled options, rendered as a button row" is ubiquitous settings/filter-panel UI.
Re-picking the selected value never clears it; for an optional choice the user may clear, or for
zero-or-more pressed buttons, use `lr-toggle-group`.

A compact language switcher keeps short visible labels while each option is named, and pronounced,
in its own language:

```js
switcher.items = [
  { value: 'en', label: 'EN', ariaLabel: 'English', lang: 'en', title: 'English' },
  { value: 'fr', label: 'FR', ariaLabel: 'Français', lang: 'fr', title: 'Français' },
];
```
Navigation starts from the segment that actually received the keyboard event, even when a
controlled `value` write changed the selected or remembered roving item first.

**Properties:**

- `items: readonly LyraSegmentedItem[] = []` (attribute: false) — `LyraSegmentedItem { value:
string; label: string; icon?: unknown; disabled?: boolean | undefined; ariaLabel?: string |
undefined; lang?: string | undefined; title?: string | undefined }`; `icon` renders as an inert,
  `aria-hidden` decorative leading
  visual inside `segment-icon`. It does not replace the required text label or provide an independent
  action or accessible name. The optional `ariaLabel` becomes the segment's accessible name (the
  visible `label` names it when unset), `lang` is set on the segment so its name is pronounced in
  that language, and `title` adds a native tooltip, typically for icon-only items; blank or
  non-string values are ignored and the item still renders. Input is read through a realm-neutral bounded schema snapshot (at most
  256 positions); malformed/hostile entries are skipped, later duplicate values use
  first-valid-value-wins, and the frozen returned array/records never alias caller-owned objects.
- `iconPlacement: LyraSegmentedIconPlacement = 'start'` (attribute `icon-placement`, reflected once
  set) — `'start' | 'end'`, the logical side of the label each item's `icon` renders on; unsupported
  values normalize to `'start'`.
- `fullWidth: boolean = false` (attribute `full-width`, reflected) — stretches the control across
  its container and grows the segments to share the spare width, in every `layout`; a `'scroll'` row
  whose segments no longer fit still scrolls.
- `value: string = ''` — the currently selected item's `value`. Removing the attribute, or
  assigning `null`/`undefined`, clears it to `''`. An `lr-change-request` listener that accepts
  the proposal by assigning the proposed `value` itself completes the selection: focus moves to
  that segment and `lr-activate` fires (no `lr-change`, since the listener made the change). If it
  also calls `preventDefault()`, focus still moves but `lr-activate` does not fire.
- `label: string = ''` — field caption and accessible-name fallback. Property-only naming keeps
  its existing `aria-label` value on the internal `role="radiogroup"`.
- `labelDisplay: LyraLabelDisplay = 'hidden'` (reflected, attribute `label-display`) — shared
  `'visible' | 'hidden'` vocabulary. Only `label-display="visible"` opts into a caption above the
  track, with the same label typography as `lr-select` and `lr-input`. Unset, the caption stays
  visually hidden and the track-only footprint is preserved; unsupported values normalize to
  `'hidden'`. Hidden labels remain available for accessible naming; supporting hints are
  unaffected.
- `labelPlacement: LyraLabelPlacement = 'top'` (reflected, attribute `label-placement`) — with a
  visible caption, `'start'` places it at the logical start of the track and `'top'` stacks it
  above; see the start-layout tokens at the top of this section. Unsupported values, and removing
  the attribute, normalize to `'top'`, and an unsupported attribute is rewritten.
- `omittedItems: number` (readonly) — input positions beyond the 256-position `items` limit on the
  latest assignment.
- `hint: string = ''` — supporting text below the track; the actual radiogroup references its
  same-shadow hint id while content is present.
- `disabled: boolean = false` (reflected) — disables the whole control: the `radiogroup` and every
  segment report `aria-disabled="true"` and neither pointer nor keyboard selects. An item's own
  `disabled` is unaffected. Disabling the control, or every item, while a segment has focus
  releases that focus instead of leaving it on a segment no key can act on.
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (reflected) —
  visual size on the library's **shared** ladder, the same `--lr-form-control-*` scale
  `lr-input`/`lr-select`/`lr-combobox`/`lr-button` resolve, so a row of mixed controls set to one
  `size` lines up at a matching height. Both spellings of every tier are accepted (`s`/`small`,
  `m`/`medium`, `l`/`large`), so migrating from either upstream is a tag rename with no attribute
  rewrite. Before 8.0.0 this component carried its own six-tier scale that had drifted from that
  one; `m` is still the default, but the tiers now resolve to the shared control heights, paddings
  and font sizes rather than to this component's former private values. Unsupported values, and
  removing the attribute, normalize to `'m'`, and an unsupported attribute is rewritten.
- `layout: 'scroll' | 'wrap' | 'grid' = 'scroll'` (reflected; type `LyraSegmentedLayout`; an unsupported value normalizes to `scroll`) — `scroll`
  keeps one horizontally scrolling row with edge fades, each label on a single line. `wrap` breaks segments onto as many rows as
  the width needs; `grid` places them in `--lr-segmented-columns` (default `3`) equal columns. Both
  multi-row layouts never scroll, drop the edge fade, let long labels wrap and let the track grow
  past `--lr-segmented-track-height`. Arrow keys follow reading order in every layout:
  ArrowRight/ArrowLeft step along a row and continue onto the next or previous row, mirrored under
  RTL.
- `labelBreak: 'anywhere' | 'word' = 'anywhere'` (attribute `label-break`, reflected; type
  `LyraSegmentedLabelBreak`; an unsupported value normalizes to `anywhere`) — how a label breaks in
  `layout="wrap"` and `layout="grid"`. `anywhere` may split inside a word when a segment is narrow.
  `word` wraps only between words: each segment is at least as wide as its longest word and grid
  tracks grow to that width, so the control overflows its host only when a single word is wider
  than the host. `scroll` never wraps, so it ignores this.

```html
<lr-segmented layout="grid" style="--lr-segmented-columns: 4" label="Category"></lr-segmented>
<lr-segmented layout="wrap" label-break="word" label="Billing period"></lr-segmented>
```

**Events:**

- `lr-change-request` (`detail: { value, previousValue }`) — a click or Arrow/Home/End
  key is about to select a segment whose value differs from `value`, which still holds
  `previousValue` while it dispatches. Cancelable: `preventDefault()` keeps the current selection,
  and neither `lr-change` nor `lr-activate` fires. A listener may instead resolve it by assigning
  `value` itself, which also suppresses the built-in commit; assigning the proposed value moves focus
  to that segment. Re-picking the current value never asks.
- `lr-change` (`detail: { value }`) — fired when the selected value changes via click or keyboard.
- `lr-activate` (`detail: { value }`) — fired on **every** activation of a non-disabled
  segment (a click, or an Arrow/Home/End key that lands on one), whether or not the selection
  actually moved. Bubbling, composed, not cancelable — it reports that the user picked a segment
  and gates nothing. Use it for the repeat pick `lr-change` deliberately stays silent for: "run
  that report again", reopening a panel, re-fetching the same range. A `click` listener only
  half-covers that case, because keyboard activation produces no click — pressing Home on an
  already-first selection, End on an already-last one, or an arrow key in a one-item row activates
  a segment and fires no click at all. When an activation _does_ move the selection, `lr-change` is
  emitted first and `lr-activate` second, so either listener reads the settled `value`. A
  disabled segment fires neither event.

**Methods:**

- `focus(options?: FocusOptions): void` — focuses the enabled segment that owns the roving tab stop.
- `blur(): void` — removes focus from the focused segment.
- `click(): void` — activates the enabled segment that owns the roving tab stop.
- `scrollToValue(value: string): void` — scroll the segment with the given `value` into view within
  the (possibly overflowing) track, without changing the selection. Scrolls only the track, never
  the page or another scroll ancestor. Honors `prefers-reduced-motion` (falls back to
  `behavior: 'instant'`, which a consumer `scroll-behavior: smooth` cannot animate). This runs automatically when `value`
  is changed programmatically (keyboard navigation already reveals the focused segment on its own),
  so you only need to call it for the "reveal without selecting" case.

**Slots:** `label` and `hint` slots replace their corresponding property
fallbacks. Assigned content, including an empty assigned element, follows native slot fallback
semantics; removing it restores the property. A label slot names the group via a same-shadow
`aria-labelledby` relationship in both display modes. A present host `aria-label` takes precedence,
including an explicitly empty value, without hiding the visible caption. A hint supplies the
same-shadow `aria-describedby` relationship; dynamic slot assignment/removal updates these
relationships. These are noninteractive group captions, with no external-idref forwarding,
label-click action, form association or validation API.

**CSS parts:** `form-control` (caption, track and hint wrapper), `form-control-label` (caption),
`hint` (supporting text), `base` (the `role="radiogroup"` root and horizontal scroll owner),
`segment` (a single `role="radio"` button), `segment-icon` (an optional inert, `aria-hidden`
decorative icon, before the label or after it with `icon-placement="end"`), `segment-label` (the
segment's label text).

**Themeable custom properties:** `--lr-scroll-fade-size` (default `2rem`) — width of the mask fade
at each horizontal scroll edge of the track, painted only while the track actually overflows (a row
that fits is never dimmed). Forced-colors mode removes the decorative mask while preserving the
native horizontal scroll owner. `--lr-segmented-track-min-height` (default
`var(--lr-form-control-height)`), `--lr-segmented-segment-padding` (default
`var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)`), and
`--lr-segmented-font-size` (default `var(--lr-form-control-font-size)`) are the three knobs the
`size` tier moves — each points at the shared ladder rather than carrying a per-tier value of its
own, so retuning one tier for this component alone is a one-line override instead of a fork. Their
private defaults follow the tier; a public value inherited from an ancestor or set directly on the
element remains authoritative in every tier.

`--lr-segmented-track-height` pins the `base` track's exact height at every `size` tier (it sets
both `block-size` and `min-block-size`), for a row that has to sit flush beside a hard-sized toolbar
control. It is **genuinely undeclared by default** — not `auto` — and that is load-bearing: an
exact-height hatch only works as an undeclared sentinel, because `auto` is itself a valid value that
would always win and would silently turn every tier's `--lr-segmented-track-min-height` floor into
dead code. While it is unset, each tier keeps its own floor and the track grows with its content.
The track floor at the two smallest tiers is 20px at `2xs` and 24px at `xs`. Each segment has a
24×24 CSS pixel minimum box at every size, including with compact padding and a single-character
label. The track can grow beyond its nominal floor to fit these targets.

`--lr-segmented-selected-bg` (default `var(--lr-color-text)`), `--lr-segmented-selected-color`
(default `var(--lr-color-surface)`), `--lr-segmented-selected-font-weight` (default
`var(--lr-font-weight-semibold)`) and `--lr-segmented-selected-shadow` (default
`var(--lr-shadow-xs)` — the shallowest step in the elevation scale, since the checked segment is a
thumb lifted a hair off its own track) style the checked segment's pill. The default pill is the
inverse of the surface (text-coloured fill, surface-coloured label), so the checked state stays at
least 3:1 against a card or dialog in every look and mode; when you override
`--lr-segmented-selected-bg`, also set `--lr-segmented-selected-color` to a label that contrasts with
your fill;
`--lr-segmented-hover-color` (default `var(--lr-color-text)`) styles a hovered segment that is
neither checked nor disabled, independently of the four above — so recoloring the checked pill never
bleeds onto hover. `--lr-segmented-hover-bg` (default `transparent`) and `--lr-segmented-hover-shadow`
(default `none`) style that same hovered segment's background and box shadow; both are undeclared by
default, so they fall back to the segment's own resting values and leave the hover paint unchanged until set. These seven state hooks are inline `var()` fallbacks at the
point of use rather than `:host` declarations, so each can be set on the element _or on any
ancestor_; unset, each falls back to the token its rule used before. They exist because
`::part(segment)[aria-checked='true']` is invalid CSS — Shadow Parts forbids an attribute selector
after `::part()` — which previously left hijacking the library-wide
`--lr-color-surface`/`--lr-color-text` tokens as the only way to restyle a selected segment,
repainting every other element that read them.

`--lr-segmented-active-bg` (default `color-mix(in oklab, var(--lr-segmented-hover-bg, transparent),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`) and
`--lr-segmented-active-color` (default
`var(--lr-segmented-hover-color, var(--lr-color-text))`) style a pressed segment that is neither
checked nor disabled. They use the same inline-fallback inheritance, leaving checked and merely
hovered siblings independent.

Otherwise shared tokens — `--lr-color-border`/`-surface`/`-text`/
`-text-quiet`, `--lr-radius`, `--lr-font-weight-semibold`, `--lr-shadow-xs`,
`--lr-opacity-disabled`, `--lr-focus-ring-*`, and the `--lr-form-control-*` knobs the `size` tier
resolves.

**Optional peer deps:** none.

```html
<lr-segmented></lr-segmented>
<script type="module">
  const seg = document.querySelector("lr-segmented");
  seg.items = [
    { value: "day", label: "Day", icon: "☀" },
    { value: "week", label: "Week", icon: "▦" },
    { value: "month", label: "Month" },
  ];
  seg.value = "week";
  seg.addEventListener("lr-change", (e) => console.log(e.detail.value));
  seg.addEventListener("lr-activate", (e) => console.log("activated", e.detail.value));
</script>
```


```html
<lr-segmented label="Time range" label-display="visible" hint="Choose one range."></lr-segmented>
```

**Known gotchas:**

- arrow-key navigation cycles (past the last non-disabled item wraps to the first, and vice versa)
  rather than clamping at the first/last item, unlike `lr-stepper`'s clamped Left/Right.
- this component self-selects on navigation: clicking or arrow-navigating to an item immediately
  updates `value` and fires `lr-change` — there's no separate "commit" step the way, e.g.,
  `lr-select`'s popup has. `lr-change` is change-only, so re-picking the segment that is already
  selected fires nothing on it; listen for `lr-activate` if a repeat pick is meaningful to
  your application.
- the semantic `radiogroup` lives inside shadow DOM. Set `label`, assign the `label` slot, or set
  a host `aria-label`; a present host attribute wins, including an explicit empty value. Visible
  caption display is opt-in and does not replace this naming precedence.

**Additional API surface:**

- `--lr-segmented-segment-min-size` — Minimum inline and block size of each segment's hit area;
  raise it for a touch target, a smaller value never goes below the 24px floor. Default:
  `var(--lr-size-24px)`.
- `--lr-segmented-color` — Resting text color of unselected segments. Default: `var(--lr-color-text-quiet)`.
- `--lr-segmented-columns` — Column count of `layout="grid"`; the columns share the track width
  equally. Default: `3`.
- `--lr-segmented-track-gap` — Gap between segments. Default: `var(--lr-size-0-125rem)`.
- `--lr-segmented-track-radius` — Track corner radius. Default: `var(--lr-radius)`.
- `--lr-segmented-segment-radius` — Each segment's own corner radius, independent of the track's.
  Default: `calc(var(--lr-form-control-radius) * 0.7)`.
- `--lr-segmented-track-padding` — Track inset padding. Default: `var(--lr-size-0-125rem)`.
- `--lr-segmented-track-bg` — Background of the `base` track. Undeclared by default (transparent),
  matching its own current absence of a background.
- `--lr-segmented-track-border-color` — Border color of the `base` track, which previously read
  `--lr-color-border` as a literal with no override hook. Default: `var(--lr-color-border)`.

Further custom properties:

- `--lr-form-control-label-gap` (default `var(--lr-space-xs)`): Space between the label above the field and the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---

## `lr-virtual-list`

A generic windowed/virtualized list host. Renders only the items within the current viewport (plus
`overscan` padding rows on each side) as real DOM, regardless of how large its source is, so a
multi-thousand-row chat-history sidebar (or a long message thread) stays cheap to scroll. Content is
entirely caller-supplied: `renderItem(item, index)` returns whatever `lit-html` value should represent
that row, and `keyFunction(item, index)` gives it a stable identity for DOM reconciliation. First-party
invention (no `wa-*`/`sl-*` counterpart).

Before a viewport can be measured, including during server rendering, the component emits a bounded
deterministic first window (the first visible row plus `overscan`) rather than a false empty list.
Hydration preserves that window on its first pass and then reconciles it with the measured browser
viewport; an ordinary browser-only mount retains the established empty-until-measured range-event
contract.

For a thumbnail gallery, set `columns="auto"` and `min-cell-width` (`minCellWidth`, default 160 CSS pixels),
or set a fixed count from 2 to 64. Set `cell-gap` (`cellGap`, default 0 CSS pixels) to leave
space between columns and rows. Automatic columns and aspect ratios use the width available after
gutters. The final row has no trailing gutter. An offset inside a gutter resolves to the following
row. Cells fill each visual row from inline start. With the default
`row-height="auto"`, gallery cells are square. Set `cell-aspect-ratio` (`cellAspectRatio`) to width divided by height,
or use a numeric `row-height` for fixed-height cells. With `row-projection="light"`, the projected
wrapper fills the gallery cell, so rendered content can use `block-size: 100%`. Each cell keeps its original item index,
key, focus ownership and accessible list position. `indexAtOffset()` returns the first item in
the visual row. A count passed to `offsetForIndex()` includes the final partial row. Overscan is
measured in visual rows. Grouped lists and `item-role="row"` use the single-column layout.

In TypeScript, `LyraVirtualList<T = unknown>` uses the same row type for `items`, `source`,
`renderItem`, and `keyFunction`. Specify it when constructing a list or typing a template ref.
A plain `document.createElement('lr-virtual-list')` uses the default `unknown` item type.

```ts
import { LyraVirtualList } from '@aceshooting/lyra-ui/components/lr-virtual-list.js';

const messages = new LyraVirtualList<{ id: number; subject: string }>();
messages.items = [{ id: 1, subject: 'Welcome' }];
messages.keyFunction = row => row.id;
messages.renderItem = row => row.subject;
```

**Properties:**

- `items: readonly T[] = []` (attribute: false) — the full, non-windowed item collection. JS-only; set via
  a property/lit-html binding (`.items=`), not an HTML attribute. This remains the compatibility
  source whenever `source` is unset. Its sequence is copied, bounded (the first 10,000 rows; a
  development warning names the property), and frozen while generic row identities are retained;
  assign a new array after sequence changes. Assigning the same array again, even after mutating it,
  is ignored, so re-committing the same rows never moves any row or cancels a pending
  `scrollToIndex()` correction. `null`, `undefined` or any other non-array value renders an empty
  list rather than throwing. Sequence comparison is position by position, holes included, so a
  later assignment that fills a position the previous one left empty re-derives that row's key.
- `source?: LyraVirtualListSource<T>` (attribute: false) — a readonly array or a count/index-backed
  `{ readonly count: number; itemAt(index): T; keyAt?(index): string | number;
indexOfKey?(key): number }`. When set it takes precedence over `items`. The indexed form performs
  bounded random access for only the rendered window instead of allocating `0…count`; invalid counts
  normalize to zero. Prefer a stable object identity and stable `keyAt`/`indexOfKey` implementations
  for synthetic, paged, or remote collections. `indexOfKey` is required when `active-item-id` should
  target an indexed source: the list never performs a count-sized fallback scan; invalid or
  out-of-range results mean no match. An array source receives the same clone-owned frozen sequence
  and row-identity contract as `items`; an indexed-source object passes through by identity and is
  not capped, so use one beyond 10,000 rows. After changing an indexed count or callback closure,
  call `requestUpdate()` to refresh the source and active-key lookup; this also works when a
  named property update is pending. A malformed source never throws out of an update: an object
  without a callable `itemAt`, a throwing or non-numeric `count`, or a revoked proxy renders an empty
  list, and a non-callable or throwing `keyAt`/`indexOfKey` behaves as if it were absent. `groups` keeps at most 10,000 entries and 50,000 nested values.
- `renderItem: (item: T, index: number) => unknown = () => nothing` (attribute: false) — renders
  one row's content, typically returning a `lit-html` `TemplateResult`. JS-only. The returned value
  is stamped inside `<lr-virtual-list>`'s own shadow root, not the caller's light DOM, so
  document-level selectors cannot style arbitrary returned descendants. Use inherited custom
  properties, the public row parts, or a self-styled custom element in the returned template.

**Narrow rows:** ordinary `renderItem` content can shrink and wraps even at a 320px allocation,
including an otherwise-unbroken value; in `row-height="auto"` mode the measured row height follows
those extra lines. This is direction-neutral: LTR and RTL use the same inline-size containment. To
intentionally preserve an unbroken row, set `white-space: nowrap` on the caller-rendered content; the
list's `base` scroll container exposes horizontal scrolling for that explicit opt-out.

- `keyFunction?: ((item: T, index: number) => string | number) | undefined` (attribute: false) — derives a
  row's stable reconciliation key. JS-only. Omitting it or assigning `undefined` uses the source index,
  which is only a safe identity while a collection never reorders/inserts/removes — provide this
  whenever possible, or scroll position and per-row DOM state (e.g. an `<audio>` element's playback
  position) can attach to the wrong row across a mutation.
- `groups?: LyraVirtualListGroup[]` (attribute: false) — renders a labeled marker at each group's
  `startIndex` as a measured virtual entry immediately before that row. Its live block size
  contributes to every following offset, so a variable-height or late-resizing marker never covers
  the group's first row. Each semantic row exposes its group label as an accessible description, including when its
  marker scrolls outside the rendered window. Groups are sorted by `startIndex`;
  a non-object entry (including `null` and an array hole) or a `startIndex` that's non-integer, out of
  range, or a duplicate of an earlier group's is silently dropped rather than rendered wrong, and
  never throws from the assignment. An entry whose
  `label` is the **empty string** renders no marker at all — it is a pure position anchor, for a host
  that renders its own group header as an ordinary row (and would otherwise end up with two stacked
  headers) but still needs this component to know where each group starts, e.g. to drive
  `renderStickyGroup` below. Omitting `label` entirely still falls back to rendering `key`.
- `renderStickyGroup?: (group: LyraVirtualListGroup) => unknown` (attribute: false) — renders a pinned
  copy of whichever `groups` entry the viewport is currently inside, into a `[part="sticky-group"]`
  overlay that stays at the top of the scroll viewport and is pushed out by the overlap as the next
  group's header arrives (rather than swapped abruptly at the boundary). Native `position: sticky` on
  the rows or markers themselves cannot do this: every row is absolutely positioned and
  transform-offset by the windowing math, which makes sticky structurally inert. Unset (the default)
  renders no overlay element whatsoever and changes nothing about the list's output. The overlay is a
  _visual copy_ of content that already exists in the list, which fixes its contract:

  - it is `aria-hidden` and `inert`, so the real row keeps sole ownership of heading semantics,
    focus and activation. The component never traverses or rewrites callback-owned descendants,
    including open custom-element shadow roots;
  - it is pointer-transparent and deliberately cannot become a mouse-only action. Put interactive
    group actions in the real row;
  - it is never measured as a row, so a group header that is also a real row is not double-counted in
    `row-height="auto"` mode;
  - its measured height is applied as `scroll-padding-block-start` on the scroll container and
    subtracted from top-aligned scroll targets, so `active-item-id`, `scrollToIndex({ align: 'start' })`
    and native keyboard scrolling all stop _below_ the band instead of parking the row behind it.

  The callback runs on every scroll-driven update, so keep it cheap and side-effect free. While the
  viewport is above the first group there is nothing to pin: the band shows nothing, but it stays
  mounted (called with the first group, rendered hidden) so its height is known before the first
  programmatic jump rather than only after it.

- `rowHeight: number | 'auto' = 'auto'` (attribute `row-height`) — the default list measures each row's real
  height via `ResizeObserver`. Gallery mode derives the height from its cell width and aspect ratio.
  A numeric markup value such as `row-height="56"` fixes every row at 56 CSS pixels. Property
  callers assign a number (a numeric string is parsed too). Anything else (non-numeric, zero,
  negative, non-finite) safely canonicalizes to `'auto'` rather than throwing, and the property
  reads back the canonical value.
- `rowProjection: 'shadow' | 'light' = 'shadow'` (attribute `row-projection`) — where
  `renderItem`'s output is instantiated. `'shadow'` (default) stamps it inside this component's own
  shadow root, so only inherited custom properties and the public row parts reach it. `'light'`
  renders the windowed rows into the host's own light DOM instead, assigned into the shadow viewport
  through internal named slots, so ordinary document CSS styles a virtualized row exactly as it
  styles the same row unvirtualized. The component keeps owning windowing, measurement, spacer
  sizing, `scrollToIndex()`, the external-scroller mode and the ARIA contract either way, and
  positioning stays on the shadow-side `[part="row"]` wrapper that document CSS cannot select — so
  consumer styles can never break windowing. Any other value canonicalizes to `'shadow'`. Left unset, the host's light DOM stays empty.
  See **Light-DOM row projection** below for the trade-offs it carries.
- `itemRole: 'listitem' | 'row' = 'listitem'` (attribute `item-role`) — `'listitem'` (default)
  preserves the plain `role="list"`/`role="listitem"` mapping with `aria-setsize`/`aria-posinset`.
  `'row'` additionally maps `[part="base"]` to `role="rowgroup"`, `[part="spacer"]` to
  `role="presentation"`, and each row to `role="row"` with `aria-rowindex` instead — for a consumer
  composing its own `role="table"` wrapper and header row around this component (see
  `lr-dataset-viewer`). Removing the attribute, or an unsupported attribute value or property write,
  reads back `'listitem'`; the property is not reflected.
- `rowIndexOffset: number = 0` (attribute `row-index-offset`) — added to a row's 1-based index to
  compute `aria-rowindex` in `item-role="row"` mode (e.g. `1` when a consumer renders its own header
  row occupying `aria-rowindex="1"` outside this component). Negative and non-finite values become
  zero, fractions are truncated, and the final positive ARIA integer saturates safely. No effect in
  `'listitem'` mode.
- `overscan: number = 6` — extra rows rendered beyond the visible viewport on each side; finite
  values are floored and clamped to 0–100, while non-finite values and a blank attribute use the
  default 6, so an invalid runtime value cannot disable windowing and render the entire collection.
  The row holding focus stays mounted, and focused, outside this window until focus leaves it, so
  keyboard scrolling or a long programmatic jump never drops focus to `<body>`. With an array
  source the focused row is followed by its identity, so a prepend, insert, delete of another row
  or reorder that shifts its index keeps it mounted and focused at its new position; removing the
  focused row's own item releases it. An indexed source's row identity includes its index, so there
  only an unshifted row is retained.
- `activeItemId: string | number | '' = ''` (attribute `active-item-id`) — when set and it matches a row's `keyFunction`
  result (compared with `Object.is` against the typed value — attribute values arrive as strings, so
  assign the property directly for a numeric key), that row is smoothly scrolled into view whenever
  this changes, and rendered with `aria-current="true"`.
- `loading: boolean = false` (reflected) — sets `aria-busy` on the scroll container and a `cursor:
progress` style, and gates `lr-load-more` while a consumer's fetch is in flight.
- `hasMore: boolean = false` (attribute `has-more`, reflected) — when true, scrolling near the bottom
  fires `lr-load-more` (gated by `loading`).
- `scrollElement?: Element | Window` (attribute: false) — an ancestor that already owns a scrollbar,
  or the window itself, for a list embedded in a longer scrolling page rather than sized as its own
  panel. JS-only; set via a property/lit-html binding. While set, `[part="base"]` stops scrolling and
  grows to the list's full virtual extent, so the page's single scrollbar spans the whole list and
  `[part="sticky-group"]` sticks to that outer scrollport instead of this component's. Everything
  expressed in list coordinates keeps answering in list coordinates — `offsetForIndex()`,
  `indexAtOffset()`, `scrollToIndex()`, `active-item-id` scroll-into-view, and `lr-virtual-scroll`'s
  `scrollTop` are all still measured from the top of the list, with the component converting to and
  from the external scroller's position; auto-height scroll anchoring moves the external scroller
  too, so measuring a row above the viewport does not make the page jump. There is deliberately no
  ancestor auto-detection: the scroller is the element you name and nothing else, so adding an
  unrelated `overflow` rule to some wrapper can never silently take the job over. Two consequences:
  `[part="base"]` drops its `tabindex` and its hover outline, because it is no longer a scrollable
  region and a focus stop that scrolls nothing is worse than none — keyboard scrolling belongs to the
  external scroller; and horizontal scrolling of row content that opted out of wrapping becomes the
  external scroller's responsibility, since CSS cannot leave one axis visible while the other
  scrolls. The list's position inside the scroller is re-read on scroll, on the scroller's own
  resize, and whenever the list re-renders; a layout change _above_ the list that shifts it without
  any of those happening is not observable, so re-assign the property to force a re-read. Listeners
  follow the property — re-pointing it, disconnecting, and reconnecting all rebind against the
  current target and leave nothing behind on the previous one. A value that is neither an `Element`
  nor a `Window` is ignored and the list keeps scrolling its own viewport, so wiring this from a ref
  that is still empty on a first render is safe.
  With `renderStickyGroup`, set `--lr-virtual-list-sticky-header-offset` to an application's own
  sticky top bar height so the pinned band sticks that far below the scroller's top edge instead of
  sliding under the bar. The component resolves the property live (`px`, `rem`, `em` and CSS math of
  those; percentages are unsupported) and uses the offset line to choose the group shown, to push
  the band out, and to land `scrollToIndex()`/`active-item-id` targets just below the bar and the
  band. It is re-read on scroller resize, ancestor `style`/`class` changes, and when `scrollElement`
  or `renderStickyGroup` changes. A list scrolling its own viewport ignores it.

  ```html
  <div class="app-scroller" style="overflow: auto; block-size: 100dvh">
    <header class="app-bar" style="position: sticky; top: 0; block-size: 53px">…</header>
    <lr-virtual-list id="list" style="--lr-virtual-list-sticky-header-offset: 53px"></lr-virtual-list>
  </div>
  <script type="module">
    const list = document.querySelector('#list');
    list.scrollElement = document.querySelector('.app-scroller');
  </script>
  ```

**Exported types:** `LyraVirtualListRowHeight = number | 'auto'`;
`LyraVirtualListSource<T> = readonly T[] | LyraVirtualListIndexedSource<T>` and
`LyraVirtualListIndexedSource<T> { readonly count: number; itemAt(index): T; keyAt?(index): string |
number; indexOfKey?(key: string | number): number }`; `LyraVirtualListRange { start: number; end: number }` (the `lr-visible-range-change`
detail shape); `LyraVirtualListGroup { key: string | number; label?: string | undefined; startIndex: number }` — the
shape consumed by `groups` above; `LyraVirtualListScroll { scrollTop: number; viewportHeight: number }` —
the `lr-virtual-scroll` detail shape.
`groupByRecency(items, options?)` is a DOM-free helper that returns non-empty
Today/Yesterday/Previous 7 Days/Older buckets, preserves input order within each bucket, and accepts
a timestamp extractor, reference date, and label overrides. Import it from its granular subpath —
the package root also re-exports it without registering custom elements, while the granular
route limits the named-export module graph. `@aceshooting/lyra-ui/all.js` is the separate eager
registration entry:

```ts
import { groupByRecency } from "@aceshooting/lyra-ui/utilities/group-by-recency.js";
```

**Methods:** `scrollToIndex(index, options?)` — the programmatic counterpart to `active-item-id`'s
automatic scroll-into-view, for a host that needs to scroll to a specific row without changing which
row is "active." `options.align` is `'start'`, `'end'`, or `'auto'` (default — no scroll at all when
already fully visible); `options.behavior` (default `'smooth'`) is forced to `'instant'` under
`prefers-reduced-motion: reduce`, so a consumer `scroll-behavior: smooth` cannot animate it. `index` is clamped to the effective source's `0…count-1` range.
In auto-height mode, estimate-based jumps are corrected as row and group-marker measurements arrive.
Measurements and scroll-anchor corrections apply together on the next frame.
That correction is bound to the source, key function, and target identity and is canceled on a new
target, data replacement, manual scroll intent, or disconnect, so late observations cannot pull a
newer view back to stale content.
`offsetForIndex(index)` returns the logical pixel top of row `index`; under an external
`scrollElement` that space is unchanged — it
measures from the top of the list itself, not from the top of the external scroller's content, and
the component converts between the two. It is clamped to `0…count`, so `offsetForIndex(count)`
is the logical total content height and an empty list is always `0`. `indexAtOffset(px)` returns the
first item in the visual row containing that offset, clamped at both ends, or `-1` for an empty list.
In a single column, `indexAtOffset(offsetForIndex(i)) === i` for each item. Native `scrollTop` shares
this logical space only while scrollbar scaling is inactive. With a single column and
`row-height="auto"`, both methods are estimate-based for any row that (or
above which) has not been measured yet, and converge as those `ResizeObserver` measurements land;
fixed numeric `row-height` offsets are exact from the first render. Both read the most recent render,
so `await el.updateComplete` after assigning `items` or `source` before querying.

Above 8,000,000 logical pixels, the list scales native scrollbar travel below browser layout limits.
Visible row heights and adjacent spacing remain unchanged. Position methods, `active-item-id` and
`lr-virtual-scroll` use logical pixels; native `scrollContainer.scrollTop` uses compressed scrollbar
space. Scaling emits a one-time development warning and also applies with an external
`scrollElement`. Use the component's position methods for large indexed sources instead of assigning
logical offsets to native `scrollTop`.

**Getters:** `scrollContainer: HTMLElement | undefined` — the real scroll container (`[part="base"]`),
`undefined` before the first render; for a host that needs the live scroll position or wants to scroll
the list itself without reaching into the shadow root. While `scrollElement` is set this element
still exists and still hosts every row, but it no longer scrolls — read and write the position on the
external scroller, or keep using `scrollToIndex()`, which targets whichever of the two is currently
in charge. `renderedRows: HTMLElement[]` — the row
wrappers (`[part="row"]`) that currently exist as real DOM, in item order (the current window, not the
whole collection; empty before the first render). It exists for hosts that must _reach_ a rendered row
rather than style it — keyboard focus management across a windowed list, where the row to focus may
not have existed a frame earlier, and which `exportparts` cannot serve since it forwards styling, not
element references. Treat both as read-only: positioning, keys, and lifetime belong to the windowing
math, and any row element can be recycled or removed on the next update.

**Events:** `lr-load-more` (no detail — fired once per approach to the bottom of the list while
`has-more` is true and `loading` is false; does not refire on every scroll tick while still near the
bottom. Moving away from the bottom or appending a page re-arms the event. A short page that leaves
the end in view can therefore trigger the next request), `lr-visible-range-change` (`detail: LyraVirtualListRange`, the
current visible, non-overscanned item index range — fired only when it actually changes; it was
spelled `lr-visible-range-changed` before 10.0.0, the only past-tense `-changed` spelling among 58
`-change`-family events, so a convention-driven `lr-${x}-change` listener silently missed it),
`lr-virtual-scroll`
(`detail: LyraVirtualListScroll` — the scroll container moved. `scrollTop` is always in the list's own
offset space (`offsetForIndex()`'s space), including under an external `scrollElement`, where it is how
far the list has scrolled past the top of that scroller rather than the scroller's own position;
emitted from the same animation frame that
already coalesces native `scroll` events, so a fling produces at most one per frame and none at all
when the position did not change. Unlike `lr-visible-range-change`, which only fires on index-range
changes, this reports _sub-row_ movement, which is what scroll-linked layout needs. Its
`viewportHeight` is always the scrollport's client height, excluding its borders and a horizontal
scrollbar, and the frame reads the scroll geometry once)

**Slots:** none — all content comes from `renderItem`.

**CSS parts:** `base` (the scrollable container, `role="list"` — or `role="rowgroup"` in
`item-role="row"` mode — `tabindex="0"`; under an external `scrollElement` it stops scrolling, drops
that `tabindex` and its hover outline, and sizes itself to the list's full virtual extent instead of
`--lr-virtual-list-height`), `spacer` (the inner element establishing the physical scroll extent,
compressed for very large sources; `role="presentation"` in `item-role="row"` mode), `row` (one
rendered row's absolutely-positioned wrapper, `role="listitem"` — or `role="row"` with
`aria-rowindex` in `item-role="row"` mode), `group` (a `groups` entry's positioned marker; not
rendered for an entry whose `label` is the empty string), `sticky-group` (the pinned copy of the
current group, present only while `renderStickyGroup` is set — `aria-hidden`, `inert`, and
pointer-transparent, and it shows nothing while the viewport is above the first group)

For an embedded list that should shrink to its content, set `block-size: auto` and
`max-block-size` on `lr-virtual-list::part(base)`. The list scrolls when its rows exceed the cap.
If a surrounding panel owns scrolling, assign that element to `scrollElement` and set the cap
on the panel.

**Themeable custom properties:** `--lr-virtual-list-sticky-group-bg` (default
`var(--lr-color-surface)`, the pinned `sticky-group` overlay's background), `--lr-virtual-list-sticky-header-offset` (default `0`; how far below an external `scrollElement`'s
top edge the `sticky-group` band pins, accounted for in the group shown and in scroll targets;
ignored while the list scrolls its own viewport), `--lr-virtual-list-height` (default `24rem` — the host's bounded
scroll extent; component-specific since a virtualized list is meaningless without a sized viewport,
and ignored while `scrollElement` names an external scroller, whose own height is the visible band),
`--lr-virtual-list-active-row-bg` (background of the `active-item-id` row; default a subtle currentColor tint),
`--lr-virtual-list-row-mark-bg` (default `revert`),
`--lr-virtual-list-row-mark-color` (default `revert`),
`--lr-virtual-list-row-mark-radius` (default `0`), and
`--lr-virtual-list-row-mark-padding` (default `0`) style `<mark>` inside callback content marked
`data-lr-virtual-list-mark`;
`--lr-virtual-list-row-link-color` (default `revert`) colors anchors inside callback content marked
`data-lr-virtual-list-link`. These opt-in hooks apply only to shadow-rendered rows; light-projected
rows remain styled by their light-DOM owner. Set the variables on `lr-virtual-list` or an ancestor,
plus shared `--lr-focus-ring-width/-color/-offset` (inward-offset ring on `[part="base"]`, negative
so it isn't clipped by the container's own `overflow: auto`). `[part="base"]` also carries a
mouse-hover outline — a subtler preview of that same `:focus-visible` ring, shown because the part
carries `tabindex="0"` and is a real keyboard-navigable target whenever it owns the scrollport (both
the tab stop and this outline are dropped under an external `scrollElement`) — tinted via
`--lr-virtual-list-hover-outline-color` (default `var(--lr-color-border-strong)`); set it to
`transparent` to opt out of the hover treatment entirely. Its remaining longhands are independently
themeable with `--lr-virtual-list-hover-outline-width` (default
`var(--lr-border-width-thin)`), `--lr-virtual-list-hover-outline-style` (default `solid`), and
`--lr-virtual-list-hover-outline-offset` (default
`calc(-1 * var(--lr-border-width-thin))`). All four hover-outline hooks are inline fallbacks and
there is intentionally no pressed state: the list viewport is a scroll surface rather than an
activation target. `[part="base"]` also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks (defaults
`auto`/`auto`/`auto`, matching its previous unconditional `scrollbar-width: auto`) — set any of them on
`:root` or any ancestor for one declaration to retheme every internal scroll container in the
library, including `lr-table`, `lr-scroller`, `lr-carousel`, `lr-code-block`, and `lr-code-editor`.

**Optional peer deps:** none.

```ts
import { html } from "lit";

const view = html`<lr-virtual-list
  .items=${sessions}
  .renderItem=${(item, index) => html`
    <lr-conversation-item
      id=${item.id}
      title=${item.title}
      .timestamp=${item.updatedAt}
      ?active=${item.id === currentId}
    ></lr-conversation-item>
  `}
  .keyFunction=${(item) => item.id}
  active-item-id=${currentId}
  ?has-more=${hasMorePages}
  ?loading=${isLoadingMore}
  @lr-load-more=${() => loadNextPage()}
  @lr-visible-range-change=${(e) => console.log("visible", e.detail.start, e.detail.end)}
  @lr-virtual-scroll=${(e) => console.log("scroll top", e.detail.scrollTop)}
></lr-virtual-list>`;
```

```ts
import { html } from "lit";

// No count-sized array: only the current window is read.
const syntheticRows = {
  count: 100_000,
  itemAt: (index: number) => ({ page: index + 1 }),
  keyAt: (index: number) => index + 1,
  indexOfKey: (key: string | number) =>
    typeof key === "number" ? key - 1 : -1,
};

html`<lr-virtual-list
  row-height="72"
  .source=${syntheticRows}
  .renderItem=${(row) => html`Page ${row.page}`}
></lr-virtual-list>`;
```

```ts
import { html } from "lit";

// Sticky group headers: the header is a real row, so the `groups` entries are position anchors
// only (`label: ''`); the pinned copy remains strictly presentational.
const view = html`<lr-virtual-list
  .items=${rows}
  .groups=${groupStarts /* [{ key: 'Today', label: '', startIndex: 0 }, …] */}
  .renderItem=${(item, index) => (item.isHeader ? headerTemplate(item) : rowTemplate(item))}
  .renderStickyGroup=${(group) => headerTemplate(group)}
></lr-virtual-list>`;
```

Every row is positioned by a `transform: translateY(offset)`, rather than page flow, so only a small
DOM window exists while the scrollbar still reflects the full collection. Array sources retain their
cumulative-offset cache, rebuilt only when the collection/height/key inputs or a measurement change —
never on a pure scroll tick. Indexed sources never synthesize count-sized item, key, identity, or
offset arrays: fixed-height offsets are direct count arithmetic, while auto-height offsets combine the
default estimate with sparse `ResizeObserver` measurements for rows that have actually mounted.

**Known gotchas:**

- `items`, `source`, `renderItem`, `keyFunction`, and `groups` are all `attribute: false` — they must
  be set as JS properties (`.source=`, `.items=`, `.renderItem=`, …), never as HTML attribute strings.
- The container is `role="list"` with rows `role="listitem"`, deliberately not `listbox`/`option` —
  this component only provides windowing, not the roving-tabindex/`aria-activedescendant`
  keyboard-interaction contract a real `listbox` requires. `active-item-id` only scrolls a row into view and
  marks it `aria-current`; it is not a selection widget. Compose your own selection behavior on top if
  needed.
- `[part="base"]` carries `tabindex="0"` whenever it owns the scrollport, since `renderItem`'s
  caller-supplied content isn't guaranteed to contain a focusable element and an
  otherwise-unreachable-by-keyboard scroll region would result. Under an external `scrollElement` it
  drops the tab stop, because that element does the scrolling.
- Ordinary row content wraps by default, including long unbroken values. Set `white-space: nowrap`
  only for content that intentionally needs an unbroken horizontal scrollport; it overrides that
  default without clipping the row. The list's own template renders no whitespace, so an inherited
  `white-space: pre*` adds no blank lines around rows, group markers or the sticky band.
- `aria-setsize`/`aria-posinset` are computed from a row's real index in the full `items` array, not its
  position among the currently-rendered DOM window, so assistive tech still announces e.g. "item 12 of
  340" correctly even though only a handful of rows exist in the DOM at a time.
- `groups`, `renderStickyGroup`, `offsetForIndex()`/`indexAtOffset()` and the `lr-virtual-scroll`
  event are
  all expressed against the _same_ windowing math, so they agree with each other — but that math is
  estimate-based in `row-height="auto"` mode until the rows involved have been measured. Read a
  position after `await el.updateComplete`, and expect the value to converge rather than be final on
  the first frame.
- A sticky band only appears when `renderStickyGroup` _and_ at least one valid `groups` entry are
  both present; `groups` alone renders positioned markers with nothing pinned, and
  `renderStickyGroup` alone renders no overlay element at all. Removing the last normalized group
  also removes the measured sticky scroll inset, even while the renderer remains configured.
  Restoring a valid group resumes sticky measurement.
- **A row that renders a popup needs the active-row lift, and this is why `[part='row']` has one.**
  Each row carries `will-change: transform` (a compositor hint for the per-frame translate), which
  makes every row its own stacking context. Rows otherwise carry no `z-index`, so they paint in DOM
  order and each one paints over the previous. Anything a row renders that overflows its own box —
  an `<lr-dropdown>` popup containing a row-action menu, a tooltip, an outward focus ring — is therefore painted
  _underneath_ every following row, no matter how high its own `z-index` is: that `z-index` only
  orders siblings inside the row's own context. The last row always looks correct, which is exactly
  why the failure tends to hide in short lists. A row lifts to `--lr-layer-content` while something
  inside it holds focus or while it contains an open `lr-dropdown`. The explicit dropdown-open branch covers
  imperative opening and virtual measurement/render cycles, where focus can temporarily return to
  the document while the popup remains visible. The value deliberately _matches_
  `[part='group']`'s rather than exceeding it, so the two land on the same layer and DOM order
  decides: groups render before the rows, so an active row wins while (and only while) it needs to,
  which is right — a group header is a non-interactive `pointer-events: none` label.
- **Overlays in rows escape the list.** The per-row transform also makes each row the containing
  block of any `position: fixed` descendant, inside the list's own clipping scroller, so an
  `absolute` overlay in a row can never extend past the list. Rows therefore default anchored Lyra
  overlays (dropdowns, tooltips, popovers, selects, context menus) to the `fixed` strategy, and a
  trapped `fixed` overlay opens at full size in the browser top layer where the native Popover API
  exists — a row-action menu in a short list is no longer squeezed or clipped, in either direction.
  An authored value still wins: an instance's `positioning-strategy`/`hoist`, an ancestor's
  `--lr-positioning-strategy` (even on `:root`), or
  `lr-virtual-list::part(row) { --lr-positioning-strategy: absolute }` to opt rows out. A promoted
  overlay whose trigger scrolls out of the list is hidden until the trigger returns. Where the
  Popover API is absent, a row holding an open `lr-dropdown` in `renderItem` mode stops
  transforming while the dropdown is open (it keeps its position and is raised to the popover
  layer), so the menu is not clipped; other overlays there keep the clipped geometry. `:has()`
  cannot see slotted rows, so that fallback does not apply under `rowProjection="light"`.

### Light-DOM row projection

`rowProjection="light"` exists for one shape: an application whose list rows are already styled by
its own global stylesheet, and which therefore could not adopt virtualization without rehoming a
dozen descendant rules per row into a new custom element or a growing set of custom properties. In
projection mode the windowed rows render into the host's own light DOM, so ordinary document CSS
reaches row content directly.

Positioning, measurement and semantics stay where they were. The `[part="row"]` wrapper remains in
the shadow root and keeps `position: absolute`, the per-frame `transform`, `role`, `aria-setsize`/
`aria-posinset` (or `aria-rowindex`) and the `ResizeObserver` box — document CSS cannot select it,
so consumer styles can never break windowing. The whole part vocabulary (`base`, `spacer`, `row`,
`group`, `sticky-group`) keeps matching in both modes, and `row-height="auto"` still measures
projected content because the light row is an ordinary in-flow child of that wrapper.

`projectedRows: HTMLElement[]` returns the projected light-DOM row wrappers in item order, and is
empty outside projection mode. The exported type is `LyraVirtualListRowProjection`; the reserved
attributes marking library-owned light-DOM nodes are exported as `VIRTUAL_LIST_ROW_ATTRIBUTE`
(`data-lr-virtual-list-row`) and `VIRTUAL_LIST_STICKY_ATTRIBUTE` (`data-lr-virtual-list-sticky`).

**Known gotchas, all inherent to handing the cascade back to the consumer:**

- **One component-owned wrapper sits between the host and your markup.** A slot cannot assign a text
  node or a multi-root fragment by attribute, so each row's content lives inside a wrapper carrying
  `data-lr-virtual-list-row`. Descendant selectors (`lr-virtual-list .row-title`) port unchanged;
  child combinators (`lr-virtual-list > .row`), `:nth-child`, `:first-child` and sibling combinators
  written against the unvirtualized markup do not. `:nth-child` on the wrappers reflects the current
  *window*, not the item index.
- **`closest('[part="row"]')` stops resolving.** A delegated listener on the host now sees an
  un-retargeted `event.target` inside the light DOM. Use `closest('[data-lr-virtual-list-row]')`.
- **The document cascade now reaches row content**, including resets and element-level rules that
  previously could not, so a projected row can look different from the same row in shadow mode.
- **Per-row light-DOM state does not survive a disconnect/reconnect.** Disconnect removes the
  projected rows completely (no rows, no markers, no anchor left behind), so a reparenting move
  rebuilds them. Scroll position, measurements and the window are unaffected — they live in
  component state, not in the rows.
- **Projection activates one task after hydration.** A server render has no DOM to project into, so
  the first window is shadow-rendered, hydration matches the server markup, and the rows then swap
  into the light DOM on the next task.
- **A row taken out of flow collapses its wrapper.** `position: fixed`/`absolute` or
  `display: none` on your own row leaves nothing for the wrapper to measure.

---

## `lr-app-rail`

The `lr-app-rail` styling hooks include `--lr-app-rail-toggle-color`, `--lr-app-rail-toggle-bg`, `--lr-app-rail-toggle-border`, `--lr-app-rail-pin-color`, `--lr-app-rail-pin-pressed-bg`.

The collapsed mobile toggle can float over content without a `::part(toggle)` rule:
`--lr-app-rail-toggle-position` (default `static`; set `fixed`) with
`--lr-app-rail-toggle-inset-block-start` and `--lr-app-rail-toggle-inset-inline-start`, each added to
the device safe-area inset on that logical edge and mirrored under RTL. `--lr-app-rail-toggle-size`
(default `auto`) sets its square size, never below `--lr-icon-button-size`, and
`--lr-app-rail-toggle-radius` (default `var(--lr-radius)`) its corners. The open panel's in-panel
close row ignores the placement hooks.

```html
<lr-app-rail style="--lr-app-rail-toggle-position: fixed; --lr-app-rail-toggle-inset-block-start: var(--lr-space-s); --lr-app-rail-toggle-inset-inline-start: var(--lr-space-s); --lr-app-rail-toggle-radius: var(--lr-radius-pill)"></lr-app-rail>
```

The mobile navigation remains interactive when opened outside an existing native `dialog.showModal()`. An internal native modal surface preserves the authored host and content; Escape, close vetoes, and focus return keep their usual behavior. Ordinary inline rendering is unchanged.

A responsive navigation rail, and the library's application sidebar, that adapts across three presentations as the _viewport_ narrows (not
this element's own inline size): `'full'` (nav items show icon + label, inline), `'icon-only'` (a
narrower inline rail, icons only), and `'mobile'` (hidden behind a toggle button; opening it shows a
focus-trapped floating overlay over the page). First-party invention (no `wa-*`/`sl-*` counterpart).
Breakpoints are viewport-width `matchMedia()` queries against `icon-only-breakpoint`/
`mobile-breakpoint`, not a `ResizeObserver` on this element — presentation tracks the actual device/
window width the way a native OS shell's navigation does, not however much horizontal space a
particular layout happens to give it. `[part="base"]` (the inline `'full'`/`'icon-only'`
presentation) and `[part="panel"]` (the mobile overlay) are the _same_ element promoted in place
across modes (mirrors `<lr-widget>`'s fullscreen mode) — never both at once, and slotted nav
content is never duplicated.

In mobile mode the closed `[part="panel"]` has no shadow and parks one pixel beyond the inline-start
edge, including at fractional widths. The open-only `--lr-app-rail-panel-shadow` defaults to
`var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`. Elevation snaps with the open state while the panel slides. Only real open/close
changes animate: runtime direction changes and entering mobile mode leave a closed panel parked
without a sweep. Closed content remains inert. Keep the rail outside ancestors establishing a fixed
containing block (`transform`, `filter`, `will-change: transform`, or layout/paint containment),
because geometric parking otherwise follows that ancestor's edge instead of the viewport.

Opting in to `resizable` adds a continuously draggable width for the `'full'` state: a
`[part="resizer"]` handle (pointer-drag, Left/Right-arrow keyboard stepping, RTL-aware, and Home/End
to jump to the minimum/maximum; keys with Alt, Ctrl or Meta are left to the browser) clamped to
`[minRailWidth, maxRailWidth]`. Set `storageKey` (attribute `storage-key`) to persist the fields
selected by `persist` to `localStorage` under `lr-app-rail:${storageKey}` and restore them on the
next mount (mirrors `lr-multi-split`'s `storage-key`; effective `mode` is breakpoint-derived and never
persisted). The backward-compatible allowlist is `open width`; use
`persist="width preferred-mode"` for durable layout preference without restoring the transient
mobile overlay. Without a `storageKey` there is no persistence — listen for `lr-rail-resize` and
persist its committed `widthPx` yourself. Listen for the preceding cancelable
`lr-rail-resize-request` event when a host needs to veto a proposed width.
`preferredMode` separately lets a host manually prefer `'full'`/`'icon-only'` for the non-mobile
breakpoint axis (e.g. a user's own collapse toggle) while `mobile-breakpoint` continues to be tracked
automatically regardless — it's only consulted while `forceMode` is `'auto'` or unset; an explicit
`forceMode` value takes priority on that same axis. A `preferredMode` restored from `localStorage` on mount is
observable the same way a live change is: it fires `lr-mode-change` too (see **Events** below),
letting a consumer that syncs app chrome to the rail's mode pick up the restored value on load.

**Properties:**

- `frame?: LyraFrame` — optional `'card'` floating frame or `'plain'` edgeless inline surface.
  Unset retains the flush rail. Unknown values clear the attribute. In mobile mode framing is inert.
- `triggerCollapses: boolean = false` (attribute `trigger-collapses`) — extend the `trigger`/`for`
  association to full/icon-only modes, managing `aria-expanded`, `aria-controls` and
  `aria-keyshortcuts`. Wire the trigger's click to `toggle()`. Independent of `collapsible`, which
  alone decides whether the built-in collapse control renders.
- `hotkey: string = ''` — optional chord such as `mod+b`, `ctrl+b`, `meta+b`, or `alt+b`.
  Requires a non-Shift modifier. Removing the attribute restores the empty default. See the shortcut
  behavior below.

- `mode: LyraAppRailMode` (custom accessor, reflected, read-only as of 9.0.0) — always resolves to
  one of the three real modes (`'full'|'icon-only'|'mobile'`), never `'auto'`; assigning it now
  throws (`el.mode = 'icon-only'` -> TypeError).
- `forceMode?: 'full' | 'icon-only' | 'auto'` (attribute `force-mode`, not reflected) — replaces `mode`'s
  former write side as of 9.0.0. Assigning `'full'`/`'icon-only'` pins the non-mobile axis, so the
  element stops responding to `icon-only-breakpoint`; assigning `'auto'` (or leaving it unset)
  releases the pin and resumes automatic viewport tracking. `'mobile'` can never be force-pinned
  here, and the pin never suppresses it: while `mobile-breakpoint` matches, `mode` reports
  `'mobile'`, and leaving that breakpoint restores the pinned mode. This mirrors `preferredMode`'s
  scope below. Widen `mobile-breakpoint` for a guaranteed-mobile state, or set
  `mobile-breakpoint="0px"` for a rail that never goes mobile. Settable via the
  `force-mode` attribute too (`force-mode="icon-only"`, `force-mode="auto"`).
- `iconOnlyBreakpoint: string = '960px'` (attribute `icon-only-breakpoint`) — any valid CSS length,
  used directly in a `(max-width: ...)` media query; below it the rail switches from `'full'` to
  `'icon-only'`.
- `mobileBreakpoint: string = '600px'` (attribute `mobile-breakpoint`) — same mechanism; below it the
  rail switches from `'icon-only'` to `'mobile'`. Should be smaller than `iconOnlyBreakpoint` to
  produce all three states as the viewport narrows.
- `open: boolean = false` (reflected) — whether the mobile floating overlay is shown. Only meaningful
  while `mode` is `'mobile'`; leaving mobile mode closes it so a later mobile transition cannot
  restore a stale modal. Set this directly, or use the built-in toggle button — there is no separate
  `show()`/`hide()` pair.
- `label?: string` — optional accessible name for the rail's navigation landmark and mobile dialog.
  A blank or whitespace-only string is treated as unset and uses the localized navigation
  fallback. A host-level `aria-label` attribute (including an explicit empty
  value) takes precedence.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — the host `aria-label` as a
  property; overrides `label` and the localized default on the landmark and the mobile dialog. An
  empty property leaves the rail unnamed only while no non-empty host `aria-label` is set; a
  non-empty host attribute always wins.
- `preferredMode?: 'full' | 'icon-only' | null` (attribute `preferred-mode`) — manually prefers
  `'full'` or `'icon-only'` for the non-mobile breakpoint axis, while `mobile-breakpoint` continues to
  be tracked automatically regardless — e.g. a user's manual collapse toggle that should still yield
  to a genuinely too-narrow-for-any-inline-rail viewport. Only consulted while `forceMode` is
  `'auto'` or unset (see above); an explicit `forceMode` value takes full priority.
  Unset (the default, `null`) reproduces the original breakpoint-only behavior exactly. Any other
  value, including an empty string or `'mobile'` (written directly or restored from storage), is
  treated as unset.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — forwards `top-layer` to every
  descendant `<lr-app-rail-item>` (its icon-only label flyout; see the `<lr-popover>` `topLayer`
  documentation in `llms/components/lr-popover.md`) so one attribute covers the rail. An item's
  own `top-layer` is never overwritten; either one promotes.
- `collapsible: boolean = false` (reflected) — opts in a desktop collapse control rendered inside
  `[part="header"]`. It flips the rail between its `'full'` and `'icon-only'` presentations by
  writing `preferredMode`, so the `mobile-breakpoint` keeps being tracked automatically and a
  genuinely too-narrow viewport still wins. The control is not rendered at all while `mode` is
  `'mobile'`, and `[part="header"]`'s layout is unchanged when this is unset. The collapse survives
  a reload only when `storage-key` is set AND `persist` includes `preferred-mode` — the default
  `persist` is `open width`, which does not. Pair them: `persist="width preferred-mode"`. Either
  route announces itself through the existing `lr-mode-change` event; there is no new event.
- `autoHide: boolean = false` (reflected, attribute `auto-hide`) — opts the desktop rail into an
  auto-hide ("peek") mode. The rail rests as the `'icon-only'` strip (an unset `preferredMode` reads
  as `'icon-only'` instead of following `icon-only-breakpoint`; `preferredMode` and `forceMode` keep
  their meaning). While a non-touch pointer moves inside the strip, or keyboard focus enters it, the
  rail expands to full width as an overlay: the strip's inline footprint stays in the layout, so the
  content beside it never reflows, and the expansion grows toward the inline end and mirrors under
  RTL. It collapses back once the pointer has left and keyboard focus is no longer inside, after
  `peekCloseDelay`; Escape closes it at once and it stays closed until the pointer and focus have
  both left. Touch pointers and boundary events fired with no movement (a cursor resting where the
  page loaded) never open it, and pointer-originated focus (a click) does not hold it open. The rail
  docks at full width only while pinned: the built-in `[part="pin-button"]` writes
  `preferredMode`, so it persists through `storage-key` with `persist` including `preferred-mode`
  (the default `persist` does not, so set `persist="preferred-mode"`). The mobile presentation is
  unchanged, `[part="collapse-toggle"]` is not rendered while this is set (the pin replaces it),
  `mode` stays `'icon-only'` while peeking, and the resizer is hidden until pinned. Unset leaves auto-hide off.
- `peekOpenDelay: number = 150` (attribute `peek-open-delay`) — milliseconds a moving pointer must
  stay inside the strip before it peeks open; keyboard focus opens it at once. Non-finite values use
  the default and negative values clamp to `0`.
- `peekCloseDelay: number = 300` (attribute `peek-close-delay`) — milliseconds the peek stays open
  after the pointer left and keyboard focus is no longer inside. Non-finite values use the default
  and negative values clamp to `0`.
- `peeking: boolean` (read-only getter, reflected `peeking` attribute) — whether the `auto-hide`
  rail is currently expanded as a temporary overlay. Always `false` while `auto-hide` is unset or the
  rail is pinned (`'full'`) or `'mobile'`. Disconnecting resets it silently.
- `withoutToggle: boolean = false` (reflected, attribute `without-toggle`) — suppresses the built-in mobile
  `[part='toggle']` hamburger/OPEN button, for a consumer that already owns an external mobile-menu
  trigger wired to this rail's own `open` property (pair it with `trigger`/`for` below so focus
  still returns to that external trigger on close). `false` (the default) reproduces the exact
  existing output. This does not remove the button once the overlay is open: at that point it has
  been reparented inside the trapped `[part="panel"]` (see the CSS parts entry below) as the
  panel's only in-panel dismiss control, and hiding it there too would leave the open panel with no
  in-panel way to close it at all besides Escape/backdrop.
- `withoutCloseButton: boolean = false` (reflected, attribute `without-close-button`, the same
  spelling as `lr-dialog`) — hides that built-in close control inside the open mobile overlay, for
  an application that renders its own close control in the panel. Only the open-state control is
  hidden: the closed-state toggle still renders (unless `without-toggle` is also set), and Escape,
  a backdrop click and focus return to the opener keep working. The application's own control must
  dismiss the overlay, e.g. with `rail.open = false`; without one, Escape and the backdrop are the
  only dismiss paths. No effect outside `'mobile'` mode. Slotted content styles itself for the
  overlay from the reflected `mode` and `open` attributes:

  ```html
  <style>
    .own-close { display: none; }
    lr-app-rail[mode='mobile'][open] .own-close { display: inline-flex; }
  </style>
  <lr-app-rail without-close-button>
    <span slot="header">Acme <button class="own-close" type="button">Done</button></span>
    …
  </lr-app-rail>
  ```

  ```js
  rail.querySelector('.own-close').addEventListener('click', () => { rail.open = false; });
  ```
- `trigger: HTMLElement | null = null` (attribute: false) — direct reference to an external element
  that opens this rail's mobile overlay (e.g. an application-chrome hamburger button used together
  with `withoutToggle`). When set (or resolved through `for`), closing the overlay by any path —
  Escape, backdrop click, a nav-item click, or the built-in toggle itself — returns focus to it, the
  same guarantee the built-in toggle's own click already gets. The return is attempted as the
  overlay closes and, if that attempt could not land (a host commonly keeps its own menu button
  `visibility: hidden` while the drawer is open and re-shows it from its own render in response to
  `lr-toggle`), again once the close's update has completed and one animation frame has passed, so
  the host's re-render has applied. That second pass only acts while focus is still inside the rail
  or has fallen to `<body>` — focus moved elsewhere in the meantime is never taken back — and
  focuses the first candidate that can actually hold focus: the trigger, then the element that held
  focus when the overlay opened (none when focus was on `<body>`), then the built-in
  `[part='toggle']` (unavailable under `withoutToggle`), then the rail host, and finally
  `focusFallback` when set; when none of them can take focus (the host hidden, or inert — under an
  inert ancestor or behind a stacked modal), focus is left where it is. The host
  temporarily receives `tabindex="-1"` only when it has no authored tabindex; the temporary
  attribute is removed once focus moves off the host or the rail disconnects, while a blur caused
  only by the window or tab losing system focus (the host stays the focused element) leaves it in
  place, so focus is still on the host when the window regains focus. Needed because a consumer's
  own JS-driven `open = true` never focuses anything, and even a real click does not reliably focus
  its target in every browser. Resolved when the overlay opens and again when it closes, so
  reassigning it (or `for`) while the overlay is open changes where focus returns; when the
  association no longer resolves at close, the target resolved at open still applies. Read alongside
  `for`; this direct reference wins when both resolve to different elements. Unset (the default,
  `null`), no external element is a return candidate: a close still returns focus to the built-in
  toggle when its own click opened the overlay, otherwise to the element that held focus at open,
  and the deferred pass still runs over its remaining candidates (that element, the built-in toggle,
  the rail host, then `focusFallback`) — only the trigger candidate depends on the association. The
  resolved trigger
  also receives `aria-expanded` (rendered in both states) and `aria-controls` pointing at the rail's
  own panel, so an external control announces the overlay's state across the shadow boundary.
  Because a light-DOM element cannot hold a raw reference into another element's shadow tree,
  engines resolve `aria-controls` to the `<lr-app-rail>` host itself; either resolution is correct.
  The association applies while `mode` is `'mobile'`, or in full/icon-only when `trigger-collapses`
  is set; otherwise it is released. Disconnect also releases it, and reassigning `trigger` moves the
  state to the new element.
- `for: string = ''` — id of an external element that opens this rail's mobile overlay, the
  label/`htmlFor`-style alternative to assigning `trigger` directly (mirrors `<lr-page-rail>`'s
  `for`). Resolved against this element's own root (shadow root or document) when the overlay opens
  and again when it closes. Ignored once `trigger` is itself set.
- `focusFallback: HTMLElement | string | null = null` (attribute `focus-fallback`) — opt-in
  last-resort target for the mobile overlay's deferred focus return, tried only after every built-in
  target (the `trigger`/`for` association, the element that held focus at open, `[part='toggle']`,
  the rail host) is unavailable — typically the application's main region, for a host that takes the
  navigation, or the region around it, out of the layout as the overlay closes. Accepts an element or
  an id, the same element-or-id shape as `<lr-intersection-observer>`'s `root`; an id (the attribute
  always holds one — an id, not a selector) is resolved like `for`, against the rail's own root
  (shadow root or document), and `''` means unset. Resolved when the deferred pass runs, so
  reassigning it after opening, or re-creating the element under the same id before the pass runs,
  is honored; property and attribute writes set the same value and the last write wins. It never
  outranks a target that can take focus, so it changes no close that already lands, and it is not
  used by the synchronous attempt, by a close caused by leaving `'mobile'` (a breakpoint or
  `forceMode` change), or in the full/icon-only presentations. A target that is missing,
  disconnected, in another document, hidden, inert or under an inert ancestor, `aria-hidden`,
  disabled, or not focusable leaves focus where it is, and so does anything inside this rail
  (unavailable whenever the rail host is). The target needs `tabindex="-1"` (or another way to take
  focus): unlike the host, the rail never adds a tabindex to it. Unset (`null`) reproduces the
  existing behavior exactly.

  ```html
  <main id="content" tabindex="-1">…</main>
  <lr-app-rail without-toggle for="menu-button" focus-fallback="content">…</lr-app-rail>
  ```
- `resizable: boolean = false` (reflected) — opts a continuously draggable width in for the `'full'`
  state, exposing a `[part='resizer']` handle clamped to `[minRailWidth, maxRailWidth]`. `false`
  (the default) renders no resizer and leaves the fixed-width `--lr-app-rail-width` CSS token
  in effect.
- `railWidth?: number | string` (attribute `rail-width`) — the rail's current width while
  `resizable`; settable/gettable directly. A CSS length (`px`, `rem`, `em`, `vw`, `vh`) resolved
  live — `rem` against the document root, `em` against the rail — or a number of pixels; a plain
  numeric attribute value parses to a number, and a drag or keyboard resize writes a number. Unset
  defers to `--lr-app-rail-width`'s own resolved width.
- `storageKey?: string` (attribute `storage-key`) — when set, persists the fields selected by
  `persist` to `localStorage` under `lr-app-rail:${storageKey}` and restores them on the next
  mount. Each field is restored only when the consumer has not assigned it on that same mount: an
  `open`/`rail-width`/`preferred-mode` attribute, or a `.open=${false}`-style binding, wins over
  stored state, and a restored `open` fires no `lr-toggle`. Effective `mode` is breakpoint-derived
  and never persisted. Unset means no persistence.
- `persist: string = 'open width'` — whitespace-separated field allowlist used with `storageKey`.
  Valid `LyraAppRailPersistField` tokens are `open`, `width` (`railWidth`, stored in pixels), and
  `preferred-mode`
  (`preferredMode`). The default preserves the existing open+width behavior. Use
  `persist="width preferred-mode"` when overlay-open state is controlled or should stay
  session-only.
- `minRailWidth: number | string = 190` (attribute `min-rail-width`) — minimum `railWidth` a
  drag/keyboard resize can reach: a CSS length or a number of pixels, resolved like `railWidth`.

- `maxRailWidth: number | string = 440` (attribute `max-rail-width`) — maximum `railWidth` a
  drag/keyboard resize can reach, resolved the same way.
- `placement: 'start' | 'end' = 'start'` (reflected) — the inline edge the rail belongs to,
  mirrored under RTL; `end` docks it after the content (see the `placement="end"` notes below). An
  unrecognized value, or removing the attribute, normalizes to `start` (property and reflected
  attribute alike).
- `contentOnly: boolean = false` (attribute `content-only`, reflected) — the default slot holds
  inspector or filter controls rather than navigation (see the content-only section below).
- `publishFootprint: boolean = false` (attribute `publish-footprint`) — publishes the docked host's
  border-box inline size to its layout parent as `--lr-app-rail-inline-footprint` (zero in mobile
  mode).
- `dragging: boolean = false` (reflected, read-only as of 9.0.0) — `true` for the duration of an
  active pointer-driven resize drag (not a keyboard step); reflected so a consumer (or this
  component's own styles) can suppress `[part='base']`'s `transition: inline-size` during the drag,
  which otherwise visibly "chases" the pointer instead of tracking it 1:1. This component always
  owned every drag transition itself; assigning it now throws (`el.dragging = true` -> TypeError).

Also settable as a plain `aria-label` attribute (`accessibleLabel`): overrides the computed
`label`/localized-default accessible name on both the navigation landmark and the mobile dialog
role.

**Methods:** `toggle(): void` opens/closes the mobile overlay through cancelable `lr-toggle-request`, or
flips the full/icon-only preference. It is a no-op while disconnected. While pinned, it records
only the preference; releasing `forceMode` applies it.

`toggleCollapse(): void` performs the same `'full'`/`'icon-only'` flip `collapsible`'s
built-in control does, for a consumer rendering its own control (app chrome, a command palette, a
keyboard shortcut). A no-op while `mode` is `'mobile'`. While `forceMode` pins the mode the
preference alternates relative to `preferredMode ?? mode` on every call and takes effect once the pin is released.

**Events:** An enabled child rail item bubbles `lr-activate` with `detail.item` identifying the activated item. The rail emits `lr-peek-change` (`detail: LyraAppRailPeekChangeDetail` = `{ peeking: boolean }`; the
`auto-hide` rail started or stopped peeking; non-cancelable, and not fired for the silent reset a
disconnect performs), `lr-mode-change` (`detail: LyraAppRailModeChangeDetail` = `{ mode: LyraAppRailMode }`; the
effective mode changed, whether from a breakpoint crossing, a `forceMode` assignment, or a
persisted `preferred-mode` restored on mount (`storage-key` + `persist="preferred-mode"`) — the
restored-on-mount case fires once, from the first `updated()` after that mount's render and
attribute reflection have both landed, rather than synchronously during the mount itself; it is
not fired for a redundant reassignment to the mode already in effect, nor when no preferred mode
was persisted), `lr-toggle-request` (`detail: LyraAppRailToggleDetail` = `{ expanded: boolean }`;
cancelable proposal before a user-triggered overlay change), and non-cancelable `lr-toggle` with
the same detail after the accepted state change. Forced responsive closes emit only `lr-toggle`;
direct property writes remain silent. Nested `lr-app-rail-group` and rail-item disclosures bubble
their own `lr-toggle`/`lr-toggle-request` through the rail under the same names; a rail-level
listener checks `event.target === rail` to tell the overlay's own pair from a nested disclosure's.
`lr-rail-resize-request` (`detail: LyraAppRailResizeDetail` = `{ widthPx: number }`; a cancelable
proposed width from drag or keyboard stepping, emitted before the component assigns
`railWidth` — call `preventDefault()` to keep the current width. A synchronous request listener
that disables resizing, leaves full mode, or disconnects the rail also cancels the proposal,
preserving any width the listener assigned and publishing no accepted resize. Assigning
`railWidth` inside the request listener resolves the proposal, including a write of its current value. It is not fired when a consumer sets `railWidth` directly), and `lr-rail-resize` (`detail: LyraAppRailResizeDetail` =
`{ widthPx: number }`; non-cancelable committed width, emitted immediately for a genuine keyboard
step and once at pointerup for a genuine drag. Clamped/no-op steps, canceled/lost gestures, and
consumer property writes emit no committed event).

**Slots:** default (nav items — generic slotted content, e.g. `<a>`/`<button>` elements the consumer
builds with its own icon+label structure; clicking in this slot closes the mobile overlay if open,
except on a group's or item's disclosure toggle, a group's `header-actions` and an item's `meta`/`end`
content), `header` (logo/brand content, shown above the nav items in every mode), `footer` (a trailing
user/settings trigger, shown below the nav items), `collapse-icon` (decorative glyph for the
desktop collapse button), `pin-icon` (decorative glyph for the auto-hide pin button) and
`toggle-icon` (decorative glyph for the closed mobile toggle; defaults to a menu glyph, while the open
panel's toggle keeps the built-in close glyph). In
icon-only mode, the brand stacks above the desktop collapse control. The default collapse
chevron follows the rail state and reading direction. Custom glyphs keep their orientation.

**CSS parts:** `base`, `header`, `nav`, `footer`, `toggle` (hidden via CSS outside `'mobile'` mode, or
-- while it is not also serving as the panel's only in-panel dismiss control -- via `withoutToggle`;
reparented to be the first child of `[part="panel"]` for exactly as long as the mobile overlay is
open, so the shared focus trap, scoped to the panel alone, can reach it and Tab cycles through it
like `<lr-dialog>`'s in-panel close button, then moved back to its resting position, a sibling
immediately ahead of `[part="panel"]`, once closed; the same button element is reused throughout,
never destroyed/recreated, so a reference captured before opening remains valid after closing, and
it renders as its own reserved row ahead of the `header` slot rather than an absolute overlay on
top of it, so a wide/slotted header is never obscured; `withoutCloseButton` hides it in that open,
in-panel position), `toggle-icon` (the decorative wrapper around
the toggle's glyph), `backdrop`, `panel` (`base`/`panel` are mutually exclusive on the same
underlying element — see above), `resizer` (the `resizable` opt-in's drag handle, only rendered while
`resizable` and `mode` is `'full'`; its hit target lies wholly outside the rail's inline-end edge,
so it never covers the rail's scrollbar or its items, and is `--lr-app-rail-resizer-hit-area` wide,
default 24px, at least `--lr-icon-button-size` for coarse or hover-less pointers), `resizer-track`
(the slim 3px visible drag line flush with the rail edge inside that hit target, tinted
`--lr-color-brand` on hover),
`collapse-toggle` (the opt-in desktop collapse control, rendered inside `[part="header"]` only while
`collapsible` is set and `mode` is not `'mobile'`; it renders `aria-expanded` in both states, points
`aria-controls` at `[part="nav"]` — the item list whose presentation actually changes, never the
containing `[part="base"]`/`[part="panel"]` — and takes a localized name from the
constant `toggleNavigation` key in both states; with `content-only`, it and `toggle` are named by
`collapse`/`expand` for the state they act on) and `collapse-icon` (the decorative glyph wrapper),
`pin-button` (the `auto-hide` pin control, rendered inside `[part="header"]` while the rail is peeking or pinned, never in the resting strip; `aria-pressed` renders `"true"`
while pinned and `"false"` otherwise, the constant name comes from `appRailPin` in both states, and it
takes the `--lr-icon-button-size` hit area) and `pin-icon` (its glyph wrapper). Collapsing to `'icon-only'` keeps each item's own accessible name and
clips its `label`/`meta` visually, while hiding nested disclosure controls and child lists — so `aria-expanded` reports which of the two
presentations is on screen, for magnifier and braille users, rather than announcing hidden content.

**Themeable custom properties:**
`--lr-app-rail-frame-gap` (default `var(--lr-space-s)`), `--lr-app-rail-frame-radius` (default
`var(--lr-radius)`), `--lr-app-rail-frame-border` (default `var(--lr-border-width-thin) solid
var(--lr-color-border-subtle)`, every side; `--lr-app-rail-edge-border` still wins on the inline
end), and `--lr-app-rail-frame-shadow` (default `var(--lr-shadow-s)`) customize a
card frame. The card host uses `display: flow-root` to contain its margins; a consumer overriding
host `display` owns that formatting context. Plain frames default to a transparent background,
while an explicit `--lr-app-rail-bg` still wins. Forced colors restores the plain frame's
boundary. `--lr-app-rail-panel-shadow` (default `var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`) affects only the open mobile
panel; no value can paint elevation while closed. Prefer that token over an unqualified
`::part(panel)` shadow rule, which would also paint while closed; state-scope a part override with
`lr-app-rail[mode="mobile"][open]::part(panel)`.

`--lr-app-rail-peek-shadow` (default `var(--lr-shadow-l)`) and `--lr-app-rail-peek-bg` (default
`var(--lr-color-surface-overlay)`) restyle the `auto-hide` rail while it overlays the content; the
overlay sits on the `--lr-layer-dropdown` layer token, below modals and popovers.
`--lr-app-rail-pin-pressed-color` (defaults to the glass-qualified brand text colour when available, then `--lr-color-brand`), `--lr-app-rail-pin-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-app-rail-pin-hover-color` (default `var(--lr-color-brand)`) tint the pin control on hover.
Motion uses the shared transition tokens and stops under `prefers-reduced-motion`.

Other hooks: `--lr-app-rail-width` (default `15rem` — the inline rail width in
`'full'` mode), `--lr-app-rail-icon-width` (default `4rem` — the inline rail width in `'icon-only'`
mode), `--lr-app-rail-mobile-width` (default `18rem`, capped at `--lr-app-rail-mobile-max-inline-size`,
default `85vw` — the mobile overlay panel width), `--lr-app-rail-overlay-color` (default `var(--lr-color-overlay)` — the mobile backdrop scrim
color; component-specific since no shared token exists), `--lr-app-rail-panel-inset-block-start`
(default `0`, applied to both `[part="panel"]` and `[part="backdrop"]` — raise it to leave room for
a fixed app bar/status area above the drawer instead of the panel/scrim starting flush with the
viewport top), `--lr-app-rail-panel-radius` (default `0` — uniform corner radius of `[part="panel"]`;
pairs naturally with a nonzero `--lr-app-rail-panel-inset-block-start`, which exposes the panel's top
corners). Four direction-aware per-corner tokens each default to `--lr-app-rail-panel-radius`, so
setting only the uniform token still rounds all four corners uniformly:
`--lr-app-rail-panel-radius-start-start` and `--lr-app-rail-panel-radius-end-start` (logical
`border-start-start-radius`/`border-end-start-radius` — the two corners at the panel's own flush
inline-start edge, since the drawer always sits flush against `inset-inline-start: 0`) and
`--lr-app-rail-panel-radius-start-end`/`--lr-app-rail-panel-radius-end-end` (logical
`border-start-end-radius`/`border-end-end-radius` — the two corners away from that flush edge, the
pair a flush-against-one-edge drawer typically rounds). All four are logical, so which physical
corner each one paints swaps under `dir="rtl"` with no second consumer rule.
`--lr-app-rail-panel-overflow-block` (default `auto`) and
`--lr-app-rail-panel-overflow-inline` (default `clip`) — `[part="panel"]`'s logical overflow axes;
either non-`visible` value clips a `position: fixed` popup opened by a slotted/nav-item control
(e.g. a slotted `<lr-select>`/`<lr-menu>`) whenever its rendered box extends past the panel,
regardless of that popup's own containing block. Per the CSS overflow spec, a lone `visible` axis
paired with a non-`visible` other axis computes as `auto` instead (still clipping) — set **both**
tokens to `visible` together to actually stop the clipping, accepting that wide header/footer
content can then scroll/bleed both ways. `--lr-app-rail-bg` (default
`var(--lr-color-surface)` — `[part="base"]`'s background, the docked non-overlay presentation) and
`--lr-app-rail-panel-bg` (default `var(--lr-overlay-surface, var(--lr-color-surface-container-highest))` — `[part="panel"]`'s
background, the mobile overlay presentation; kept separate from `--lr-app-rail-bg`/
`--lr-app-rail-overlay-color` since the panel is deliberately themed as a modal surface, not the
docked rail chrome). `--lr-app-rail-header-padding` and `--lr-app-rail-footer-padding` (both default
`var(--lr-space-m)`) retune `[part="header"]`/`[part="footer"]`'s padding independently.
`--lr-app-rail-header-min-block-size` (default `auto`, the property's own initial value, so unset leaves the height natural) reserves a minimum height for `[part="header"]`, for content that
mounts or resizes asynchronously. `--lr-app-rail-nav-padding` and `--lr-app-rail-nav-gap` (default `var(--lr-space-s)`/`var(--lr-space-xs)`) retune `[part="nav"]`'s own padding and inter-item gap — the rail's vertical rhythm. Plus shared
tokens (`--lr-color-border`, `--lr-color-border-subtle`,
`--lr-color-surface`, `--lr-color-text`, `--lr-color-brand`, `--lr-color-brand-quiet`,
`--lr-space-*`, `--lr-radius`, `--lr-shadow-l` (the mobile overlay panel's default elevation, while
open only), `--lr-shadow-s` (the `frame="card"` default elevation), `--lr-icon-button-size`,
`--lr-focus-ring-*`, `--lr-transition-base`). The logical edge shorthands
`--lr-app-rail-header-border`, `--lr-app-rail-footer-border`, and `--lr-app-rail-edge-border`
control the header block-end, footer block-start, and docked rail inline-end borders respectively.
Set a shorthand to `none` to hide its border. The default uses `--lr-color-border-subtle`.
The docked resizable rail uses `--lr-color-border` for the visible separator in its default frame.
The plain frame omits the edge by default and keeps a system-colored boundary in forced colors.
Forced colors also paint the pressed pin button and an engaged resizer track with `Highlight`, and
draw a `CanvasText` edge on the open mobile panel's free side. `resizable`'s width is driven entirely by
`railWidth`'s inline `inline-size` style rather than a new custom property.
The mobile toggle's hover/pressed background and foreground are independently inheritable through
`--lr-app-rail-toggle-hover-bg`, `--lr-app-rail-toggle-hover-color`,
`--lr-app-rail-toggle-active-bg`, and `--lr-app-rail-toggle-active-color`. `[part="collapse-toggle"]`
takes `--lr-app-rail-collapse-toggle-size` (default `var(--lr-icon-button-size)`) for both axes,
with a 24 CSS px minimum on hovering fine-pointer devices without touch input and the larger
shared icon-button floor on other devices. Its resting glyph color uses
`--lr-app-rail-collapse-toggle-color` (default `var(--lr-color-text)`). The matching
interaction hooks are `--lr-app-rail-collapse-toggle-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-app-rail-collapse-toggle-hover-color` (default
`var(--lr-color-brand)`), `--lr-app-rail-collapse-toggle-active-bg` (no default) and
`--lr-app-rail-collapse-toggle-active-color` (default `var(--lr-color-brand)`). The resizer track uses
`--lr-app-rail-resizer-hover-bg` and `--lr-app-rail-resizer-active-bg`; `--lr-app-rail-resizer-hit-area`
(default `24px`) sizes its pointer band. Each hook is an inline
fallback at its exact state rule and preserves the previous brand or active-mix value when unset.

**Optional peer deps:** none.

```html
<lr-app-rail
  label="Main navigation"
  icon-only-breakpoint="960px"
  mobile-breakpoint="600px"
  resizable
>
  <span slot="header"><img src="/logo.svg" alt="Acme" /></span>
  <a href="/inbox" aria-label="Inbox"
    ><svg aria-hidden="true">...</svg><span>Inbox</span></a
  >
  <a href="/settings" aria-label="Settings"
    ><svg aria-hidden="true">...</svg><span>Settings</span></a
  >
  <span slot="footer"><button>Profile</button></span>
</lr-app-rail>
<script type="module">
  const rail = document.querySelector("lr-app-rail");
  rail.addEventListener("lr-rail-resize-request", (e) => {
    if (e.detail.widthPx > 360) e.preventDefault();
  });
  rail.addEventListener("lr-rail-resize", (e) =>
    localStorage.setItem("railWidth", String(e.detail.widthPx))
  );
</script>
```

An auto-hide sidebar that peeks open over the content and docks only when pinned, remembering the pin:

```html
<lr-app-rail auto-hide label="Workspace" storage-key="app" persist="preferred-mode">
  <lr-app-rail-item href="/inbox" current>
    <svg slot="start" aria-hidden="true">...</svg>Inbox
  </lr-app-rail-item>
</lr-app-rail>
```

```ts
rail.forceMode = "icon-only"; // pin the desktop presentation; below mobile-breakpoint it is still 'mobile'
rail.forceMode = "auto"; // release the force, resume live breakpoint tracking
```

The package root also exports a pure `computeAppRailMode(iconOnlyMatches: boolean, mobileMatches:
boolean, preferredMode?: 'full' | 'icon-only' | null): LyraAppRailMode` resolver (plus the
`LyraAppRailMode`/`LyraAppRailModeInput`/`LyraAppRailPreferredMode`/`LyraAppRailPersistField`/
`LyraAppRailModeChangeDetail`/`LyraAppRailToggleDetail`/`LyraAppRailResizeDetail`/`LyraAppRailPeekChangeDetail` types) — the same
logic the element's internal `matchMedia` listeners call, exposed standalone so a
consumer can compute or unit-test the same resolution without a real browser window. `mobileMatches`
wins over everything else when true (the viewport is narrower than both breakpoints at once);
otherwise `preferredMode` (when set to `'full'` or `'icon-only'`) wins over `iconOnlyMatches`; any
other value is ignored.

The mobile state keeps its own panel template rather than nesting `<lr-dialog>`, while its modal
behavior participates in the shared overlay stack. It is a plain `<div>` with an explicit
`role="navigation"` (swapping to `role="dialog"` while the overlay is open) rather than a literal
`<nav>` tag, since a
`<nav>`'s implicit role can't be overridden to `role="dialog"` without an `aria-allowed-role`
violation. In `'icon-only'` mode, slotted nav items lose their visible text label — give each one a
real accessible name (`aria-label`, visually hidden text, or `title`) regardless, since this
component only lays out whatever is slotted and can't inspect or fix up a consumer's own markup.

**Known gotchas:**

- `mode` is the readonly `LyraAppRailMode` result. `forceMode` accepts the non-mobile
  `LyraAppRailPreferredMode` values plus the `'auto'` release sentinel, so whether the rail is
  pinned or tracking the viewport remains directly observable.
- reassigning `icon-only-breakpoint`/`mobile-breakpoint` after first render tears down and rebuilds
  the `matchMedia` listeners, but does not itself clear `forceMode` — if a consumer set
  `forceMode = 'icon-only'`, changing the breakpoints won't resume auto-tracking until
  `forceMode = 'auto'` is set explicitly.
- leaving `'mobile'` mode while `open` (via a breakpoint crossing or a `forceMode` reassignment)
  auto-closes the overlay through the same path as the toggle button, so `lr-toggle` still fires
  and the scroll lock/focus trap still release normally — a consumer listening only for explicit
  toggle-button clicks would miss this closure.
- the mobile panel is also given `inert` whenever `mode === 'mobile'` and `open` is `false` — it's
  removed from the accessibility tree and tab order via `inert` at the same time it's hidden visually
  via `transform: translateX(calc(-100% - var(--lr-size-1px)))`, both applied simultaneously rather than one implying the other.
- the offscreen slide direction for the mobile panel is flipped for RTL via a `:dir(rtl)` CSS
  selector (`translateX(calc(100% + var(--lr-size-1px)))`), not through the shared `internal/rtl.ts` JS helper used for pointer/
  keyboard math elsewhere in this library — a physical `transform` isn't expressible with logical
  properties, so this one case is handled purely in CSS.
- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if the overlay was still active
  across the move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in
  between, so `willUpdate()` alone wouldn't otherwise notice.
- `resizable`'s drag handle is pointer-only (`pointerdown`/`pointermove`/`pointerup`/
  `pointercancel`/`lostpointercapture`) plus discrete Left/Right-arrow keyboard stepping (8px per
  press, RTL-aware) — there's no dedicated touch gesture beyond what Pointer Events already unify.
- reassigning `railWidth` while `resizable` is unset has no visible effect on the rendered width —
  the fixed-width `--lr-app-rail-width` token still governs `'full'`-mode width until `resizable`
  is also set.
- reassigning `icon-only-breakpoint`/`mobile-breakpoint`/`preferredMode` does not itself un-force a
  previously-forced `mode` — same caveat as above, `preferredMode` is only consulted while `mode`
  isn't force-pinned.
- the built-in toggle physically moves in the DOM: it is a sibling immediately ahead of
  `[part="base"]`/`[part="panel"]` while closed (or outside mobile mode), and the first child of
  `[part="panel"]` while the mobile overlay is open. This is a real reparent via `insertBefore`
  (not a template-conditional recreate), so an event listener or a captured element reference
  stays valid across the transition — a MutationObserver watching a specific fixed container would
  still need to account for the move.
- opening the mobile overlay moves initial focus to the first focusable nav item (or the panel
  itself when nothing in the slotted content is focusable), never to the toggle — even now that
  the toggle lives inside the panel as its structurally-first child. Tab still reaches it as part
  of the trap's normal cycle.

### Building an app sidebar

The rail's shortcut uses the same grammar and per-window owner registry as `lr-command-palette`.
The last-connected eligible owner acts once. Rails ignore repeat/composition/key-less events,
`defaultPrevented`, text-entry and contenteditable targets, invisible/inert rails, and pinned modes.
A pinned rail still accepts explicit `toggle()` calls to record a preference. Chords match the
printed key; ASCII letter/digit chords fall back to `event.code` only when the event key is
non-ASCII, preserving Dvorak/AZERTY printed-letter behavior. Mod resolves to Meta on macOS and
Control elsewhere. Built-in controls and applicable external triggers expose `aria-keyshortcuts`.
`lr-button` and `lr-icon-button` forward this and `aria-expanded` to their focused control; other
custom triggers must implement forwarding themselves. Cross-shadow element-reference
`aria-controls` forwarding by those custom triggers is not claimed.

A hidden rail is not a desktop-offcanvas mode: `toggle()` never clears `hidden`, hotkeys ignore it,
and a `trigger-collapses` trigger reports the last inline presentation. Collapse normally preserves
focus. A focused resizer returns focus to the rail, and a hidden nested control returns it to the
visible parent item.

Set `publish-footprint` (`publishFootprint`, default false) to publish the rail host's live
border-box inline size in CSS pixels as `--lr-app-rail-inline-footprint` on its immediate HTML
parent, or the shadow host for a direct shadow child. Use a flex or grid shell that allocates
the rail its intended sidebar width. Siblings inherit the value during resize and collapse.
Mobile mode publishes `0px` even while its overlay is open. If two publishers share a parent,
the latest takes precedence until removed. Removing the last publisher or clearing the option
restores the parent’s previous declaration. The measurement is in layout pixels, so a transformed
ancestor (for example `scale()`) does not distort the published value.

```html
<section style="display:flex">
  <lr-app-rail publish-footprint collapsible resizable label="Navigation"></lr-app-rail>
  <lr-widget expandable label="Activity"
    style="--lr-widget-fullscreen-inset-inline-start: var(--lr-app-rail-inline-footprint, 0px)">
    Recent activity
  </lr-widget>
</section>
```

For a docked inspector or filter panel, set `content-only` (`contentOnly`, default false).
The default slot accepts arbitrary controls. The inline landmark is complementary, the body hides
in icon-only mode, and clicks inside the mobile dialog keep it open. Supply a descriptive label.
Use `collapsible` for the strip control and persist the preferred desktop mode independently of
the mobile overlay.

```html
<lr-app-rail content-only collapsible label="Filters" storage-key="filters" persist="preferred-mode">
  <label><input type="checkbox"> Show archived items</label>
</lr-app-rail>
```

`placement` (default `'start'`) names the inline edge the rail belongs to; `placement="end"` suits
an inspector or assistant docked after the content. The mobile overlay then anchors at the
inline-end edge and slides in from it, and the docked edge border, `resizable` handle (dragging or
arrowing toward the content widens it), `auto-hide` peek and default collapse chevron all face the
content; everything mirrors under RTL. Place the host itself last in your layout. The
`toggle-icon` slot replaces the closed mobile toggle's menu glyph (the open panel keeps its close
glyph and the toggle its localized name), and `--lr-app-rail-mobile-max-inline-size` (default
`85vw`) caps `--lr-app-rail-mobile-width`, so setting both to `100%` gives a full-screen overlay.
Focus trapping, Escape and focus return behave exactly as for the start placement.

```html
<div style="display: flex">
  <main>…</main>
  <lr-app-rail content-only collapsible placement="end" label="Assistant"
    style="--lr-app-rail-mobile-width: 100%; --lr-app-rail-mobile-max-inline-size: 100%">
    <svg slot="toggle-icon" aria-hidden="true">…</svg>
    <form>…</form>
  </lr-app-rail>
</div>
```

**Standalone recipe: viewport offcanvas, one trigger.**

```html
<div class="shell">
  <lr-app-rail id="sidebar" label="Workspace" frame="card" without-toggle trigger-collapses
    for="sidebar-trigger" hotkey="mod+b" storage-key="app" persist="preferred-mode">
    <lr-app-rail-group heading="Platform">
      <lr-app-rail-item href="/projects" current tooltip><span slot="start">▦</span>Projects</lr-app-rail-item>
    </lr-app-rail-group>
    <lr-divider></lr-divider>
  </lr-app-rail>
  <main><button id="sidebar-trigger" type="button">Toggle sidebar</button></main>
</div>
```

```css
.shell { display: flex; block-size: 100dvh; }
.shell main { flex: 1; min-inline-size: 0; }
lr-app-rail lr-divider { align-self: stretch; }
```

```js
const rail = document.getElementById('sidebar');
document.getElementById('sidebar-trigger').addEventListener('click', () => rail.toggle());
```

Import the rail, group, item and divider from their granular `components/lr-*.js` entries. The
rail owns mobile offcanvas at its viewport breakpoint (600px default). For an inset composition,
use `frame="plain"` and style the sibling main region as a card with surface, radius, border and
shadow tokens. A raised sidebar tint is opt-in with
`--lr-app-rail-bg: var(--lr-color-surface-raised)`.

**Page recipe: allocation offcanvas, two view-scoped controls.**

```html
<lr-page id="workspace">
  <lr-app-rail slot="navigation" id="workspace-nav" label="Workspace" frame="plain"
    mobile-breakpoint="0px" icon-only-breakpoint="0px" collapsible hotkey="mod+b"
    storage-key="app" persist="preferred-mode">
    <lr-app-rail-item href="/projects"><span slot="start">▦</span>Projects</lr-app-rail-item>
  </lr-app-rail>
  <p>Main content</p>
</lr-page>
```

```css
lr-page[view='mobile'] lr-app-rail::part(collapse-toggle) { display: none; }
lr-app-rail lr-divider { align-self: stretch; }
```

```js
const page = document.getElementById('workspace');
const nav = document.getElementById('workspace-nav');
const syncRail = () => { nav.forceMode = page.view === 'mobile' ? 'full' : 'auto'; };
const observer = new MutationObserver(syncRail);
observer.observe(page, { attributes: true, attributeFilter: ['view'] });
syncRail();
// Call observer.disconnect() when disposing this application composition.
```

`lr-page` owns the sole drawer at narrow allocations and its built-in or slotted
`navigation-toggle` owns mobile trigger ARIA. The rail's built-in collapse control owns desktop
collapse. An external desktop control may use `trigger-collapses` if hidden in mobile view.
The pin shows the full rail inside the drawer and preserves its desktop preference. The shortcut
acts only on desktop; it cannot open the page drawer. Give the rail a distinct `label`, since the
page and rail navigation landmarks nest. This recipe uses the page's default start-side placement.

### `lr-app-rail-item`

Set `--lr-app-rail-item-font-weight` on a rail or item to change the resting label weight
(default `inherit`). Current items continue to use `--lr-app-rail-item-current-font-weight`.

The flyout panel paints from the shared overlay-surface family: `--lr-overlay-surface` (fill), `--lr-overlay-border` (edge) and `--lr-overlay-radius` (corner radius).

The mobile toggle takes the constant `toggleNavigation` name (a `content-only` rail uses
`expand`/`collapse` instead) and an item disclosure takes
`appRailItemToggle` (`Toggle {label}`) in both states; `aria-expanded` carries the state.

Icon-only tooltips use the shared overlay surface, border, radius, anchored shadow
(`--lr-overlay-shadow-anchored`, default `var(--lr-shadow-m)`), and viewport clamp. An open
tooltip follows an inherited direction change to the new trailing side, and closes when the item
becomes `disabled` or an `href` change replaces its link or button.

An explicit navigation item for `<lr-app-rail>`. It renders an accessible link when `href` is
set and enabled, otherwise a button; the rail can add its `icon-only` presentation state without
removing the label from the accessibility tree.

In icon-only presentation the nested disclosure and children list are hidden while `expanded`
is preserved. Returning full restores the list. If a disclosure or descendant had focus, it moves
to the outermost visible parent item's base control. The parent link remains operable. The `end`
slot stays visible; reserve an icon-only rail width of at least twice the nav padding plus the icon
square, item gap and end content. A 1.5rem badge requires 5.5rem with default tokens. Keep end actions
out of default-width compact rails, or use a rail that never collapses. Use `overlay-meta`
for a compact count or status indicator within the existing icon tile:

```html
<lr-app-rail-item href="/inbox" overlay-meta>
  <span slot="start">📥</span>Inbox
  <span slot="meta">
    <span aria-hidden="true">12</span><span class="lr-visually-hidden">12 unread messages</span>
  </span>
</lr-app-rail-item>
```

Supply non-interactive content in `meta`. Localize its descriptive text as part of your
application. For a status dot, hide the visual dot from assistive technology and provide
equivalent text the same way. Use the utility stylesheet for `lr-visually-hidden`.

**Properties:**

- `href: string = ''` — optional destination. Without it, the item renders as a button.
- `target: string = ''` — optional link target.
- `overlayMeta: boolean = false` (attribute `overlay-meta`, reflected) — anchors populated
  `meta` at the tile's top inline-end corner in icon-only mode, without using extra rail
  width or intercepting pointer activation. Expanded meta stays inline. The same content
  describes the native link or button in both modes. End-slot placement is unchanged.
- `disabled: boolean = false` (reflected) — prevents activation while retaining the item in the rail.
  The disclosure of an item with `children` is disabled too; set `expanded` to show or hide them.
- `current: boolean = false` (reflected) — marks this as the destination for the current page/view;
  reflects `aria-current="page"` on `[part='base']` and drives the current visual treatment. The rail
  has no built-in routing, so the consumer sets this per item (e.g. by comparing `href` against the
  current location). `active`, a deprecated alias in both property and attribute form, was removed
  in 16.0.0 (available since 11.2.0; eligible for removal from 13.0.0) — use `current`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open icon-only label flyout in the browser top layer, placed `fixed` whatever the
  positioning strategy resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer`
  documentation in `llms/components/lr-popover.md`). Anchoring, RTL placement, focus and Escape
  dismissal are unchanged and no DOM node moves. Unset,
  promotion happens only when a trapping ancestor forces it. `<lr-app-rail top-layer>` applies it to
  every descendant item without overwriting an item's own value.
- `tooltip: boolean = false` (reflected) — opt-in hover or keyboard-focus flyout (the focused control matches `:focus-visible` and no pointer press preceded it)
  (`[part='tooltip']`) showing
  this item's label text while the rail's `icon-only` mode (set externally by the parent
  `<lr-app-rail>` as the viewport narrows) hides it from view. No effect outside icon-only mode,
  since the label is already visible there. Escape dismisses it, for hover and keyboard focus alike.
  `false` (the default) reproduces the exact existing output.
- `rel?: string` — link relationship tokens for the anchor; `opener` is dropped and a `target`
  always adds `noopener noreferrer`.
- `expanded: boolean = false` (reflected) — whether this item's own `children` are shown. `false`
  renders the item without its children.
  Driven through the same request/commit pair as `<lr-app-rail-group>`'s `collapsed`, see Events
  below.
- `togglePlacement: 'start' | 'end' = 'end'` (attribute `toggle-placement`, reflected) — where the
  `children` disclosure sits: `end` after `[part="end"]`, or `start` before `[part="base"]` (the
  leading chevron of a folder tree). Logical, so `start` is the right edge under RTL. The
  disclosure stays a sibling of the link/button; at `start` it is also first in the focus order.
  An unrecognized value, or removing the attribute, normalizes to `end`.
- `highlight: 'base' | 'row' = 'base'` (reflected) — which element paints the hover, press and
  current fills. `row` paints `[part="row"]`, so one continuous fill covers `base`, `meta`, `end`
  and the disclosure, while each keeps its own activation, focus order and focus ring. An
  unrecognized value, or removing the attribute, normalizes to `base`. Under forced colors the
  current row (and its hovered or pressed state) paints `Highlight`/`HighlightText`; the pressed
  fill of a current item mixes from its own current fill. A disabled row and its disclosure paint
  no hover fill.

A host `aria-label` is copied to the rendered native link or button by attribute presence,
including an explicitly empty value; without it, the default slot supplies the native name. The
same precedence supplies the tooltip text when that opt-in flyout is visible, and the disclosure's
interpolated `{label}` (see Events below); without it both read the default slot only, never the
`start`, `meta`, `end` or `children` slots.

Listen for `lr-activate` to handle activation of an item's own base link or button. The event
bubbles once with `detail.item` identifying the activated item, including for keyboard activation.
Use a delegated listener on the rail, or compare `event.detail.item === event.currentTarget`
on an item that also contains children. Disclosure, meta and end actions have independent targets.

**Events:** `lr-toggle-request` — cancelable, emitted before `expanded` changes from the built-in
disclosure (`detail: { expanded }` is the proposed state, matching `<lr-app-rail-group>`'s
event name and detail shape). Call `preventDefault()` to keep the current state, or assign
`expanded` from the listener to resolve it yourself; a write during the dispatch suppresses the
default commit even when it assigns the value the property already held. Not emitted for a direct
`expanded` write. `lr-toggle` — non-cancelable, emitted after `expanded` is written, never for a
vetoed or listener-resolved request (`detail: { expanded }`). `lr-activate` — bubbles, emitted when
the item's own enabled base link or button is activated (`detail: { item }`).

Disabling a focused item, or removing all children of an item whose disclosure or children held
focus, moves focus to the item's base control or the rail instead of dropping it to the document.

**Methods:** `focus(options?: FocusOptions): void` moves focus to the internal native link or
button; a call before the first render is applied once it renders. `blur(): void` removes focus
from it. `click(): void` activates the internal native link or button; it is a no-op while
`disabled` and before the item is connected.

If an `href`/`disabled` update replaces a focused link or button, focus follows an available native
replacement. When that replacement is disabled or inert, focus returns to the available element
that led into the item, or to the stable owning rail surface when no return target exists. A newer
external focus move is always preserved, and this repair dispatches no activation event.

**Slots:** default (the visible label), `start` (the leading decorative icon, always hidden from
assistive technology and inert across its flattened subtree; the default slot or host `aria-label`
names the native control, which remains the sole action).

- `meta` slot — secondary trailing text (an unread count, a keyboard shortcut). It renders
  as a sibling of the item's link or button and stays separate from its accessible name.
  Visually clipped in `icon-only` mode unless `overlay-meta` is set.
- `end` slot — trailing controls or adornments (an overflow-menu trigger, a status badge). Also a
  sibling of the link/button — the shape `<lr-details>` uses for `header-actions` — so a slotted
  control keeps its own click, keyboard activation and focus order instead of being swallowed.
  Unlike `meta` it stays visible in `icon-only` mode, where it shares the narrow rail's width with
  the icon.
- `children` slot — nested `<lr-app-rail-item>`s disclosed beneath this item (the
  treeitem-with-link pattern: the row itself navigates, a separate disclosure expands its own
  child rows). Slotting anything into it grows a built-in `[part="toggle"]` disclosure button as a
  SIBLING of the item's own link/button, never nested inside it, so the link keeps navigating on
  its own and the disclosure keeps toggling on its own — clicking one never triggers the other.
  Leaving `children` empty renders neither the disclosure nor `[part="children"]` at all: an item
  authored without any `children` content renders as a plain item. The disclosure carries `aria-expanded` (both states) and `aria-controls` pointing
  at `[part="children"]`'s id, and a localized accessible name interpolating this item's own label
  (`Toggle {label}` in the default locale — no literal fallback, so a
  `registerLyraLocale()` translation or a `.strings` override always reaches it). `<lr-app-rail-group>`
  cannot express this pattern: its collapsible heading *is* the toggle, so a navigable link cannot
  live inside it without nesting an interactive element inside a button.

  `icon-only` forwards from this item onto every `<lr-app-rail-item>` it directly owns through
  `children` — including ones appended later — exactly how `<lr-app-rail-group>` forwards onto the
  items and nested groups it owns. The disclosure is a fixed icon-button-sized square in full
  presentation, sharing the link/button state tokens. Icon-only hides it and the nested list while
  preserving expansion and recovering focus to the visible parent item. There is no ancestor-current treatment — `<lr-app-rail-group>` has
  no equivalent concept for a group containing the current item, so none is invented here either; a
  current descendant stays perceivable only through its own `current` property.

Both wrappers (`[part="meta"]`, `[part="end"]`) are hidden while empty, so an item using neither
renders no extra wrappers. While the mobile overlay is open, a click on `meta` or `end` content does
not close it. Put `data-lr-rail-keep-open` on any default-slot subtree (for example a search form,
a confirmation bar, or a “show more” button) to keep the overlay open through clicks inside it.
A click that reaches no enabled link or button (a group heading's text outside its collapse
control, an `aria-disabled="true"` control, or anywhere on a disabled item) navigates nowhere and
also keeps the overlay open. Other default-slot clicks retain their usual close behavior.

**CSS parts:** `row` (the wrapper around `base`, `meta`, `end` and `toggle`; paints the fills with
`highlight="row"`), `base`, `icon` (hidden while `start` is empty, so an icon-less item reserves no
icon column and no gap before its label), `label`, `current-indicator` (a decorative inline indicator rendered
only while the item is `current`/`aria-current="page"`, mirroring `<lr-conversation-item>`'s
shipped `active-indicator` part — suppressed by default while `icon-only`, see the current-ring
tokens below), `tooltip` (the hover or keyboard-focus flyout (the focused control matches `:focus-visible` and no pointer press preceded it), only rendered while
`tooltip` is set, the item is `icon-only`, and it is hovered or keyboard-focused), `meta` (the wrapper around the `meta` slot,
hidden while empty), `end` (the wrapper around the `end` slot, hidden while empty), `toggle` (the
`children` disclosure, rendered only while something is slotted into `children`; a sibling of
`base`, never nested inside it), `toggle-icon` (the wrapper around the disclosure chevron,
direction-aware through this wrapper's own `transform` — mirrors `<lr-app-rail-group>`'s own
`[part="toggle-icon"]`) and `children` (the wrapper around the `children` slot, rendered only
alongside `toggle`; hidden — but present, so `aria-controls` keeps resolving — while `expanded` is
`false`).

**Themeable custom properties:** `--lr-app-rail-item-current-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-app-rail-item-current-color` (default
`var(--lr-color-brand)`), and `--lr-app-rail-item-current-font-weight` (default
`var(--lr-font-weight-semibold)`) — background, text/icon color, and font weight of the `current`
(`aria-current="page"`) item. All three are scoped to `[aria-current='page']` only and declared as
inline `var()` fallbacks at the point of use, never on `:host`, so any can be set on the item itself
_or on any ancestor_ — including on `<lr-app-rail>` or a wrapper above it, to retheme every item's
current state at once. `::part(base)[aria-current='page']` is invalid CSS (Shadow Parts forbids an
attribute selector after `::part()`), so before these hooks the only lever was overriding the
library-wide `--lr-color-brand-quiet`/`--lr-color-brand`/`--lr-font-weight-semibold` tokens, which
repainted every other element reading them. Unset, each falls back to the token its rule used
before. `--lr-app-rail-item-current-font-weight` mirrors `<lr-stepper>`'s
`--lr-stepper-current-font-weight` and `<lr-segmented>`'s `--lr-segmented-selected-font-weight`.
The default current and hover treatments pair brand loud-fill text with brand quiet fill, which
requires 4.5:1 contrast. Custom brand inputs and item foreground/background overrides must preserve
the rendered pair across pointer states; see the
[semantic colour contrast contract](shared/styles-and-tokens.md#semantic-colour-contrast-contract).
`--lr-app-rail-item-current-indicator-color` (default `var(--lr-color-brand)`),
`--lr-app-rail-item-current-indicator-width` (default `var(--lr-size-2px)`), and
`--lr-app-rail-item-current-indicator-inset-inline` (default `0 auto`; set `auto 0` to place the
indicator at the inline-end edge instead) theme `[part="current-indicator"]`.
`--lr-app-rail-item-current-indicator-display` (no default; unset resolves to `none` while
`icon-only`) restores the indicator bar in icon-only presentation — a full-height edge bar reads
as a rendering glitch on the square icon-only tile, so it is suppressed there by default; full
presentation is unaffected either way, since its own `[part="current-indicator"]` rule declares no
`display` at all. `--lr-app-rail-item-current-ring` (no default; unset resolves to `none` in full
presentation and an inset ring in icon-only presentation) sets `box-shadow` on `[part="base"]`
while current: unset, icon-only gets an inset ring automatically — the non-color-only signal
(WCAG 1.4.1) that replaces the bar suppressed there, since full presentation already conveys
current state through the indicator bar and `--lr-app-rail-item-current-font-weight`. Setting this
token explicitly applies the same value in both presentations.
Ordinary interaction states are independently inheritable through
`--lr-app-rail-item-hover-bg`, `--lr-app-rail-item-current-hover-bg` (the current row's hover fill; unset, one mix tier past the current fill), `--lr-app-rail-item-hover-color`,
`--lr-app-rail-item-active-bg`, and `--lr-app-rail-item-active-color`, again retaining the former
brand/active-mix values as fallbacks.
`--lr-app-rail-item-color` (default `var(--lr-color-text)`) sets the resting text and icon color.
`--lr-app-rail-item-radius` (default `var(--lr-radius)`) applies to labeled rows and icon-only
tiles. `--lr-app-rail-item-min-block-size` defaults to `var(--lr-icon-button-size)`. To make
labeled rows more compact, set it to `2rem` and reduce block padding as needed. The minimum is
24 CSS px on hovering fine-pointer devices without touch input. Other devices retain the
shared icon-button floor. Other controls keep their own sizes.
`--lr-app-rail-item-padding` (default `var(--lr-space-s)`),
`--lr-app-rail-item-gap` (default `var(--lr-space-s)`, the gap between `[part="icon"]` and
`[part="label"]`, and now also between the item's control and the `meta`/`end` adornments),
`--lr-app-rail-item-meta-color` (default `var(--lr-color-text-quiet)`),
`--lr-app-rail-item-meta-font-size` (default `var(--lr-font-size-sm)`),
`--lr-app-rail-item-icon-size` (default `var(--lr-icon-button-size)`, not
floor-clamped since the icon is decorative, not itself a pointer target), and
`--lr-app-rail-item-font-size` (default `inherit`, set after the `font` shorthand so only the size
is retuned while family/weight/line-height stay inherited) retune the row's geometry.
While `icon-only`, `[part="base"]` resolves to a square hit target matching the icon-button
footprint used elsewhere in this library (`aspect-ratio: 1` against its already floor-clamped
block size) instead of stretching across the rail's icon column. `--lr-app-rail-item-icon-only-size`
(no default) sizes that square directly on both axes, with a 24 CSS px minimum. This size is
independent of `--lr-app-rail-item-min-block-size`, so a taller expanded row can coexist with
an icon-only square pinned to `--lr-icon-button-size`. When unset, the square derives its size
from the row's block size and the shared icon-button floor.

**`--lr-positioning-strategy`** (16.0.0) — the icon-only flyout tooltip reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-app-rail-item>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset rail item's flyout beneath it.

`--lr-app-rail-item-children-gap` (defaults to `--lr-app-rail-item-gap`) sets the gap between the
item's own row and its `[part="children"]` list, independent of the gap inside the row.
`--lr-app-rail-item-toggle-size` (default `var(--lr-icon-button-size)`) sizes the disclosure's
square on both axes, floored at the 24 CSS px minimum pointer target.

`--lr-app-rail-item-indent` (default `var(--lr-space-l)`) sets `[part="children"]`'s
`padding-inline-start`. Applied once per nesting level — a doubly-nested `children` list compounds
two insets automatically, since each level's own `[part="children"]` applies the token again.
Logical, so it mirrors under `dir="rtl"` with no separate rule.

**Optional peer deps:** none.

---

### `lr-app-rail-group`

A collapsible group with no heading names its toggle with the constant `appRailGroupToggle`
string (`Navigation group`) in both states; `aria-expanded` carries the state. A host `aria-label`
names the group's `role="group"` container in place of the heading, and names the toggle of a
group without a visible heading; removing it restores the heading as the name.

Titles, and optionally collapses, a section of `<lr-app-rail-item>`s. Grouping is by composition —
the group holds whatever it is given; there is no items array and no renderer callback, so it can
never disagree with what is rendered inside it.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-app-rail.js';
  import '@aceshooting/lyra-ui/components/lr-app-rail-group.js';
</script>

<lr-app-rail>
  <lr-app-rail-group heading="Workspaces" collapsible>
    <button slot="header-actions" aria-label="Add workspace">+</button>
    <lr-app-rail-item href="/atlas" current>Atlas</lr-app-rail-item>
    <lr-app-rail-item href="/beacon">Beacon</lr-app-rail-item>
  </lr-app-rail-group>
</lr-app-rail>
```

**Properties:**

- `heading: string = ''` — the section title. The `heading` slot replaces it when populated.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — `'1'`–`'6'` set the heading
  landmark's level; `'none'` keeps the title visible without heading semantics. Invalid values
  fall back to `'3'`. JavaScript callers use strings, matching the other heading controls. Without
  `collapsible`, a heading element (`h1`–`h6` or `role="heading"`) slotted into `heading` keeps its
  own level: the `heading` part then drops its role and `aria-level`, re-checked whenever the slot's
  content changes. With `collapsible` the slotted content is the collapse button's text, which a
  button presents as plain text, so the `heading` part keeps its role and `heading-level` sets the
  level; slot phrasing content (a `span`, an icon) there rather than a heading element.
- `collapsible: boolean = false` (reflected) — opts in the built-in collapse control. The heading's
  own text becomes the button carrying `aria-expanded` and `aria-controls`, which is the accordion
  pattern. An unnamed group uses the localized `appRailGroupToggle` name in both states.
- `collapsed: boolean = false` (reflected) — whether the content is hidden. `collapsed` governs
  visibility whether or not `collapsible` is set, so a consumer can drive collapse entirely from its
  own chrome.
- `highlight: 'toggle' | 'header' = 'toggle'` (reflected) — with `collapsible`, which element paints
  the hover, focus and press fills. `header` paints `[part="header"]` while it is hovered or holds
  focus, so one fill covers the collapse control and `header-actions`; the actions stay outside
  the collapse button. An unrecognized value, or removing the attribute, normalizes to `toggle`.
- `headerActionsReveal: 'always' | 'hover' = 'always'` (attribute `header-actions-reveal`,
  reflected) — `hover` fades `[part="header-actions"]` in only while the header is hovered or holds
  focus. It keeps its space and its place in the focus order, so tabbing to an action reveals it;
  devices without a hovering pointer always show it. An unrecognized value, or removing the
  attribute, normalizes to `always`.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the collapse button.
- `click()` activates the rendered collapse button and sends the cancelable toggle request.
- With a plain heading, all three methods use native host behavior.

**Events:** `lr-toggle-request` — cancelable, emitted before `collapsed` changes from the built-in
control (`detail: { expanded }` is the proposed state). Call `preventDefault()` to keep the current state,
or assign `collapsed` from the listener to resolve it yourself; a write during the dispatch
suppresses the default commit even when it assigns the value the property already held. Not
emitted for a direct `collapsed` write. `lr-toggle` — non-cancelable, emitted after `collapsed` is
written, never for a vetoed or listener-resolved request (`detail: { expanded }`).

**Slots:** default — the group's items, and any nested `<lr-app-rail-group>`s; `heading` — rich
heading content; `header-actions` — controls beside the heading, rendered as a sibling of the
collapse control so activating one never toggles the group (and, in the rail's mobile overlay, never
closes it). Collapsing a group that holds focus moves focus to the collapse control.

**CSS parts:** `base`, `header`, `heading`, `heading-text`, `toggle`, `toggle-icon`,
`header-actions`, `content`. A host `aria-describedby` is projected onto the `base` group.

**Themeable custom properties:** `--lr-app-rail-group-gap` (default `var(--lr-space-xs)`),
`--lr-app-rail-group-padding-block` (default `var(--lr-space-xs)`),
`--lr-app-rail-group-heading-color` (default `var(--lr-color-text-quiet)`),
`--lr-app-rail-group-heading-font-size` (default `var(--lr-font-size-sm)`),
`--lr-app-rail-group-heading-font-weight` (default `var(--lr-font-weight-semibold)`),
`--lr-app-rail-group-heading-gap` (defaults to the item gap, `--lr-app-rail-group-gap`), and
`--lr-app-rail-group-hover-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-app-rail-group-hover-color` (default `var(--lr-color-brand)`),
`--lr-app-rail-group-active-bg` (no default), `--lr-app-rail-group-active-color` (default
`var(--lr-color-brand)`). With `highlight="header"`, `--lr-app-rail-group-header-hover-bg` (defaults
to `--lr-app-rail-group-hover-bg`) and `--lr-app-rail-group-header-active-bg` (defaults to
`--lr-app-rail-group-active-bg`) paint `[part="header"]`.

The owning rail marks a slotted group `icon-only` exactly as it marks a slotted item, and the group
forwards that to the items and nested groups it *directly* owns — including ones appended later —
so grouping survives the rail's icon-only presentation. A nested group re-forwards in turn, so
exactly one element ever writes `icon-only` onto any given node and a nested group clips its own
heading too. In that mode the heading text is clipped out of layout — whether or not the group is
collapsible — but stays in the accessibility tree. While `collapsible` too, `[part="toggle"]`
resolves to a square hit target matching the icon-button footprint used elsewhere in this library,
instead of stretching across the header row (mirroring `<lr-app-rail-item>`'s own `[part="base"]`).

**Optional peer deps:** none.

---

## `lr-responsive-panel`

The overlay surface enters the browser top layer, so sticky headers, clipped ancestors, and
stacking contexts cannot cover it. The host stays in its authored slot, and ordinary inline/overlay
transitions retain the same body and slotted content. When opened outside an existing native
`dialog.showModal()`, an internal native modal surface preserves interactivity. Escape, close
vetoes, and focus return keep their usual behavior.

The same slotted content either docked inline in its containing layout or presented as a
full-screen/bottom-sheet/side-anchored overlay, depending on the panel's allocated inline size.
Docked inside a host with a definite block size, the panel stays within it and scrolls its body;
an unsized host hugs the content. First-party invention (no `wa-*`/`sl-*` counterpart).

**Properties:**

- `open: boolean = false` (reflected) — in the inline presentation this just means visible/mounted;
  in the overlay presentation this is the actual modal open/closed state. A non-boolean property
  write is coerced to a boolean.
- `mode: LyraResponsivePanelMode = 'auto'` (reflected) — `'auto'` tracks `overlay-breakpoint`
  against the component's allocation; `'inline'`/`'overlay'` force that presentation.
- `effectiveMode: LyraResponsivePanelEffectiveMode` (readonly) — the currently resolved
  `'inline'|'overlay'` presentation.
- `shape: LyraResponsivePanelShape = 'fullscreen'` (reflected) — only affects the overlay
  presentation's visual treatment: `'fullscreen'` covers the whole viewport; `'bottom-sheet'`
  anchors to its block-end edge and does not cover the full height; `'start'`/`'end'` anchor to the
  matching *logical* inline edge instead, like a docked sidebar's slide-in-from-the-edge overlay
  counterpart — the anchored edge and the panel's rounded free edge both flip automatically under
  `dir="rtl"` (logical `inset-inline-*`/border-radius properties, no `:dir()` selector involved).
  Has no visual effect while the effective presentation resolves to `'inline'`. An unsupported
  value, or removing the attribute, normalizes to `'fullscreen'` (property and reflected attribute
  alike).
- `label: string = ''` — accessible name for the overlay presentation's `role="dialog"`, used
  verbatim when set — but a plain `aria-label` attribute on the host wins outright over `label`
  when both are present, the standard ARIA convention for a consumer that wants full control over
  the announced name (matching `lr-dialog`'s `accessibleLabel` pattern). When both the host
  `aria-label` and `label` are empty, this falls back to the `header` slot's content: a heading
  element (`h1`–`h6` or `[role="heading"]`) among the slotted header content wins if present —
  the first in document order that is not hidden from assistive technology (`hidden`,
  `aria-hidden="true"`, `inert` or `display: none` on it or a header ancestor), so a wrapper holding
  a heading and a close button is named by the heading alone — otherwise the header slot's combined
  text content is used (mirrors `lr-dialog`'s
  `detectHeading()` fallback, via `aria-label` rather than `aria-labelledby` since the header
  content is light DOM while `[part="panel"]` is in shadow DOM). A panel opened with none of a host
  `aria-label`, `label`, or header content uses the localized `responsivePanel` fallback (`"Panel"`
  in the default locale), so its dialog is never unnamed. Unused in the inline presentation, which
  has no dialog semantics to name. Removing the attribute restores the empty default.
- `overlayBreakpoint: string = '768px'` (attribute `overlay-breakpoint`) — CSS length compared with
  the component's allocated inline size in `mode="auto"`; at or below it, the effective presentation
  is `'overlay'`. Removing the attribute restores `'768px'`. A zero-size allocation (the host or an
  ancestor is `display: none`) is not a measurement and keeps the current presentation.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — host-level name for the overlay
  dialog; wins over `label` and the header fallback, and an explicit empty value leaves the dialog
  unnamed.

**Methods:** `show(): void` opens the panel; `hide(): void` is an alias for `close()`.
`close(reason: LyraResponsivePanelCloseReason = 'api'): void` requests a close by
emitting `lr-close-request` with `{ reason }` before changing `open`. A listener can call `preventDefault()` to
keep the panel open; otherwise it sets `open = false` and — only in the overlay presentation —
returns focus to whichever element triggered the open. No-op if already closed. Built-in overlay
triggers call this with `'escape'`/`'backdrop'`; a consumer's own close affordance (a footer button,
a docked panel's own toggle) should call it directly with its own reason string.

**Events:** cancelable `lr-close-request` (`detail: { reason: LyraResponsivePanelCloseReason }`),
followed by non-cancelable `lr-close` with the same detail after `open` becomes false. `close()`
and overlay controls use this lifecycle; direct `open` writes remain state assignments. Filter
by event target when the panel contains other components that emit `lr-close`. `lr-mode-change`
(`detail: LyraResponsivePanelModeChangeDetail` = `{ mode: LyraResponsivePanelEffectiveMode }`; fired whenever
the _effective_ mode — not the `mode` prop's possibly-`'auto'` literal value — changes between
`'inline'` and `'overlay'`; never fired on the initial render, only for a live change thereafter).

**Slots:** default (the panel body), `header` (optional header content, rendered above the body),
`footer` (optional footer content, e.g. action buttons, rendered below the body).

**CSS parts:** `base`, `backdrop`, `panel`, `header`, `body`, `footer` (`backdrop` is only rendered
in the overlay presentation).

The docked frame accepts `--lr-responsive-panel-bg`, `--lr-responsive-panel-docked-radius` and
`--lr-responsive-panel-docked-border-color`. Set `--lr-responsive-panel-padding` to override
header, body and footer padding, and `--lr-responsive-panel-gap` for the footer action gap.
The overlay dialog accepts a programmatic `accessibleLabel` and references the host's
`aria-describedby` targets, on the one element that owns the dialog role (the native modal carrier
when one is presented above another modal dialog), following ids that appear or change later. Writing `open` in a close-request listener resolves the request.

**Themeable custom properties:** `--lr-responsive-panel-overlay-color` (default
`var(--lr-color-overlay)` — the overlay presentation's backdrop scrim color),
`--lr-responsive-panel-sheet-max-block-size` (default `85dvh`, falling back to `85vh` where `dvh`
isn't supported — the maximum height of a `shape="bottom-sheet"` overlay panel, so a long sheet
stops short of the top of the viewport instead of covering it; it has no effect on
`shape="fullscreen"` or on the inline presentation),
`--lr-responsive-panel-side-inline-size` (default `var(--lr-size-20rem)` — the width of a
`shape="start"`/`shape="end"` overlay panel along the inline axis; no effect on any other shape or
on the inline presentation),
`--lr-responsive-panel-overlay-panel-bg` (default `var(--lr-overlay-surface, var(--lr-color-surface-container-highest))`), and
`--lr-responsive-panel-overlay-panel-shadow` (default `var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`). The latter two are
inherited inline fallbacks for `[part="panel"]` only while the effective presentation is overlay;
they do not affect inline panels. Plus shared tokens (`--lr-color-border-subtle`, `--lr-color-surface`,
`--lr-space-*`, `--lr-radius`, `--lr-shadow-l`). Overlay panels pad the safe-area insets of the
viewport edges they touch (all four for `fullscreen`; not the top of a `bottom-sheet` or the free
inline edge of `start`/`end`), and under forced colors a partial sheet draws its free edge in
`CanvasText`.

**Optional peer deps:** none.

```html
<lr-responsive-panel
  id="settings-panel"
  label="Settings"
  shape="bottom-sheet"
  overlay-breakpoint="48rem"
>
  <span slot="header"><h2>Settings</h2></span>
  <div>Panel body content — a form, a list, anything.</div>
  <span slot="footer"
    ><button onclick="document.getElementById('settings-panel').close()">
      Done
    </button></span
  >
</lr-responsive-panel>
```

Breakpoint detection uses `ResizeObserver` on the component allocation. Resizing a parent layout
across `overlayBreakpoint` while `mode="auto"` updates the effective presentation without
unmounting or re-creating the slotted content.
Inline and overlay presentations share the same shadow DOM, so slotted content and scroll position
survive the transition. Focus already inside the panel is preserved. If focus is outside when an
open inline panel becomes an overlay, focus moves to the first composed focus target (falling back
to the panel), so it cannot remain behind `aria-modal="true"`. An allowed close restores the element
captured when the panel originally opened, even when that original open happened inline. The return
is attempted as the overlay closes and, if that attempt could not land (a host commonly hides its
own opener while the panel is open and re-shows it in response to `lr-close` or its own
`open = false` write), again once the close's update has completed and one animation frame has
passed. That second pass only acts while focus is still inside the closed panel or has fallen to
`<body>` — focus moved elsewhere in the meantime is never taken back — and when the opener still
cannot take focus, focus is left where it is. The overlay
presentation participates in the shared modal stack rather than nesting a `<lr-dialog>`.

The granular route exports the pure
`resolveResponsivePanelEffectiveMode(mode: LyraResponsivePanelMode,
belowBreakpoint: boolean): LyraResponsivePanelEffectiveMode` resolver alongside the
`LyraResponsivePanelMode`/`LyraResponsivePanelEffectiveMode`/`LyraResponsivePanelShape`/
`LyraResponsivePanelCloseReason`/`LyraResponsivePanelCloseDetail`/`LyraResponsivePanelModeChangeDetail`
types. It's the same logic
the element's allocation observer calls: `'inline'`/`'overlay'` pass straight through
unchanged; `'auto'` resolves to `'overlay'` when `belowBreakpoint` is true, `'inline'` otherwise —
exposed standalone so a consumer can compute or unit-test the same resolution without a real browser
window.

**Known gotchas:**

- assigning `open` directly still does not emit `lr-close` and therefore cannot be vetoed; use
  `close()` when the dismissal event/reason or a close guard is required. While overlay chrome is
  active, however, the `true` → `false` state transition restores opener focus regardless of
  whether it came from an allowed `close()` call, a property write, or attribute removal.
- crossing inline → overlay while already open preserves focus that is already inside and moves
  outside focus into the panel; do not expect focus to remain on page content behind the modal.
- `shape="bottom-sheet"`/`shape="start"`/`shape="end"` have no visible effect at all while the
  effective presentation is `'inline'` — they only change the overlay presentation's
  anchoring/height/width.
- `shape="start"`/`shape="end"` are logical, not physical: `'start'` anchors to the inline-start
  edge (left in `dir="ltr"`, right in `dir="rtl"`) and `'end'` to the inline-end edge, so neither
  value alone tells you which physical side a given instance renders on without also knowing its
  resolved direction.
- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if overlay chrome was still active
  across the move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in
  between, so `willUpdate()` alone wouldn't otherwise notice.
- `overlay-breakpoint` follows allocation, not the viewport. Use `mode="overlay"` for a deliberate
  viewport-modal policy independent of the component's containing layout.

---

## `lr-menu-label`

The `lr-menu-label` styling hooks include `--lr-menu-label-color` (default
`var(--lr-color-text-quiet)`), `--lr-menu-label-padding` (default `var(--lr-space-xs) var(--lr-space-s)`),
`--lr-menu-label-font-size` (default `var(--lr-font-size-sm)`), `--lr-menu-label-font-weight`
(default `var(--lr-font-weight-semibold)`) and `--lr-menu-label-letter-spacing` (default `normal`),
plus `--lr-menu-label-line-height` (default `var(--lr-line-height-snug)`),
`--lr-menu-label-font-family` and `--lr-menu-label-text-transform` (both default `inherit`).

A non-interactive section heading inside `<lr-menu>`'s default slot. Mirrors `sl-menu-label`.

The host takes `role="presentation"` on connect (a `role="menu"` may only contain menu-item roles,
so a heading with a generic role would make the menu's own children invalid) — unless the consumer
already set a `role`, which is left alone. Removing the attribute or assigning `role = null` restores
`presentation` on both the property and the attribute. A long unbroken heading wraps within a narrow
menu instead of being clipped. `<lr-menu>` enumerates its interactive items by local tag
name (`lr-menu-item` or `lr-dropdown-item`), not `instanceof`, so an adopted same-origin
foreign-realm item remains enrollable. A label matches neither tag, is never enrolled in the roving
tabindex, and can never become a focus stop; nothing on `<lr-menu>` has to know this element exists.

Keep selectable items directly assigned to the menu's default slot, or forward them through a
slot, with `lr-menu-label` as a sibling visual caption. Arbitrary `role="group"` wrappers do not
provide a supported menu-group API. `aria-labelledby` cannot reference this element's shadow
internals because idrefs do not cross a shadow boundary.

**Properties:** `role: string | null = 'presentation'` (reflected). **Events:** none.
**Slots:** default (the heading text). **CSS parts:** `base` (the heading row).

**Themeable custom properties:** the eight `--lr-menu-label-*` hooks listed above, each read through
an inline fallback, so one declaration on the label, the menu or any ancestor retunes every heading.

```html
<lr-menu>
  <lr-menu-label>Recently used</lr-menu-label>
  <lr-menu-item value="open">Open…</lr-menu-item>
</lr-menu>
```

---

## `lr-menu` / `lr-menu-item`

The inline semantic menu mapped from Shoelace's `sl-menu`, plus its action-row element. A root
`<lr-menu>` is always visible and owns the named `role="menu"` list, real roving DOM focus,
wrapping keyboard navigation, type-ahead, and one canonical selection event. It deliberately has no
trigger, positioned popup, root open state, placement API, or overlay lifecycle.

Removing or disabling the remembered active item repairs the roving stop without taking focus from
outside controls or the menu's header/footer. If the changed item held actual focus, focus moves to
a valid survivor or through the existing owner dismissal path when none remain.

For a menu button or other anchored overlay, compose the semantic controller inside
`<lr-dropdown>`:

```html
<lr-dropdown aria-label="Row actions">
  <button slot="trigger" aria-label="Row actions">⋮</button>
  <lr-menu>
    <lr-menu-item value="edit">Edit</lr-menu-item>
    <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
  </lr-menu>
</lr-dropdown>
```

The dropdown shell owns trigger relationships, positioning, opening/closing, outside dismissal,
focus return, and lifecycle events. The contained menu remains the sole semantic owner: its
`header`/default/`footer` regions and named `role="menu"` list are preserved, while the outer popup
is neutral. This is also the composition used for direct `<lr-dropdown-item>` children.
The trigger's `aria-label` names its button. The dropdown's `aria-label` supplies the contained
menu's fallback name; a `label` or `aria-label` on the menu itself takes precedence.

### `lr-menu`

**Properties:**

- `label?: string` — accessible name for the `role="menu"` list. A host `aria-label`
  attribute is authoritative, including `aria-label=""`; any supplied `label` follows (including `"Menu"` or
  `""`),
  then a containing dropdown's supplied fallback, then the localized menu label. Omission,
  not comparison with an English sentinel, is what selects localization.
- `dropdownOpen: boolean = false` (attribute: false) — the containing dropdown's controlled open
  state, used to synchronize the menu interaction engine while it is rendered inside a popup.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — shows every submenu this menu
  opens, nested ones included, in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail the menu sits in. No DOM node moves; a submenu
  leaves the top layer once it settles closed. Without Popover API support submenus keep their
  ordinary `z-index`. An enclosing menu's or `<lr-menubar>`'s `top-layer` applies too. The menu's
  own and an enclosing menu's apply live to an open submenu; the menubar's applies the next time a
  menu opens.
  A submenu surface stacks at its enclosing overlay's `--lr-overlay-stack-index`, falling back to
  `--lr-layer-dropdown`.

**Events:**

- `lr-select` — cancelable, with `detail: { item }`. It originates exactly once at the menu that
  owns the activated item, then bubbles unchanged through ancestor menus and a containing dropdown.
  Preventing it anywhere keeps the current menu/submenu chain open. Inside
  `<lr-dropdown stay-open-on-select>` a submenu selection also keeps the chain open, without
  cancelling the event, so listeners read `defaultPrevented` as `false` unless one of them vetoed
  it. There are no `lr-menu-select`, `lr-menu-item-select`, or nested-selection aliases.

**Slots:** default (`<lr-menu-item>`/`<lr-dropdown-item>` rows, `<lr-menu-label>` captions, and
`<hr>`/`<lr-divider>` separators), `header`, and `footer`. Header and footer are composed controls
or explanatory regions outside the `role="menu"` list, so filters, counts, or footer actions do not
violate the menu required-child contract. Other default-slot content is unsupported: native slot projection does not grant it menu
semantics or keyboard navigation. Put arbitrary content in `slot="header"` or `slot="footer"`. Content that `lr-dropdown`
forwards into its own menu is not covered: its default slot mirrors `sl-dropdown`'s free-form
content.

**CSS parts:** `header`, `list`, and `footer`. Root `trigger` and `popup` parts do not exist;
style those on `<lr-dropdown>` when using the overlay composition.

**Themeable custom properties:** the standalone menu surface and a submenu's own surface paint from
the **shared overlay-surface family** (16.0.0) — `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default `var(--lr-color-border-subtle)`),
`--lr-overlay-radius` (default `var(--lr-radius-container)`) and, on the submenu only,
`--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is declared on `:host`, so one
declaration on `:root` (or on any ancestor, to scope it) retints this menu together with every other
floating surface. A menu contained by `<lr-dropdown>` paints no surface of its own, so the family has
no effect there — the dropdown's popup carries it. The header/footer dividing rules and a slotted
`<hr>` deliberately stay outside the family on the decorative `--lr-color-border-subtle`: they
separate content rather than draw the surface's edge. Otherwise shared spacing and motion tokens.
Row chrome is controlled through the menu-item properties listed below.

List density: `--lr-menu-padding` (default `var(--lr-space-xs)`) pads `[part="list"]` and
`--lr-menu-gap` (default `0`) spaces its rows. Both apply inside `lr-dropdown` too and are read only
through `var()` fallbacks, so one declaration on the menu or an ancestor retunes the list without a
`::part(list)` rule. `--lr-menu-max-block-size` (default `var(--lr-size-20rem)`) is the list's
block-size ceiling, past which it scrolls; it also caps a submenu's surface. Inside `lr-dropdown`
the positioned available space still caps it, and a standalone menu can be raised above `20rem`.
To widen a dropdown's menu, set `--lr-overlay-min-inline-size` or `--lr-overlay-inline-size` on the
`lr-dropdown`, not a width on the `lr-menu`: a contained menu is `display: contents`, so its list
lays out directly in the popup and fills whatever width the popup takes. The scrolling list also honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks
(defaults `auto`/`auto`/`auto`), like every other internal scroll container.

Width is a pair, applied to the standalone surface and to a submenu's own surface alike:
`--lr-menu-max-inline-size` (default `var(--lr-size-20rem)`) and `--lr-menu-min-inline-size`
(default `var(--lr-size-10rem)`). They move together — the floor wins over the ceiling, so capping
alone cannot take a menu below 10rem. The viewport and available container or positioned width also
bound the floor, so narrow allocations and enlarged text cannot force the surface outside them.
Neither is declared on `:host`, so an ancestor theme wrapper's
value reaches the menu. The ceiling takes a length or a percentage; `100%` and `none` both uncap it
to the container, and any other value outside `<length-percentage>` is treated as `none` rather than
dropping the cap's safety terms. Those terms — the shared `--lr-popover-viewport-clamp` and the
container allocation — are applied outside the name, so no value of the hook can make a menu wider
than its container or the viewport. (That guarantee is enforced by a registered custom property, so
an out-of-syntax value falls back cleanly instead of invalidating the whole declaration; an engine
without `CSS.registerProperty` degrades to "use `100%`, not `none`".) A menu contained by
`<lr-dropdown>` sizes from its dropdown and is unaffected by both names.

**`--lr-positioning-strategy`** (16.0.0) — the private submenu surface reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-menu>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset submenu beneath it. A menu contained by `<lr-dropdown>` is positioned by the
dropdown instead and is unaffected.

**Methods:** no menu-specific public overlay methods. Use `<lr-dropdown>`'s `show()`/`hide()` and
`open` state for an overlay. Menu-item submenu methods remain public because they drive a row's
nested disclosure.

**Keyboard and focus:** exactly one navigable row has `tabindex="0"`. ArrowDown/ArrowUp wrap;
Home/End move to the first/last navigable row; Enter/Space activate; printable input performs
locale-aware, accent-insensitive type-ahead against each row's visible label. Keys with Alt, Ctrl or Meta, and
composition keys, are never handled. Pressing a disabled or loading row with the mouse does not
focus it. Rows that are disabled, loading, hidden, `aria-hidden`, inert, or inside an
inert subtree are skipped. Navigation is repaired live when those states or light-DOM membership
change. A root inline menu does not consume Escape or turn Tab into overlay dismissal; a containing
dropdown owns those root-level behaviors.

### `lr-menu-item`

Assigned `details` and `suffix` elements describe the item. The default slot supplies its name.

**Events:** `lr-show` and `lr-hide` fire after the item’s assigned menu changes state. Read `submenuOpen` for the current state.

A focusable action row owned by `<lr-menu>`. The host itself carries `role="menuitem"` (or
`menuitemcheckbox`/`menuitemradio`) and roving `tabindex`; `[part="base"]` is only the visual row.

**Properties:**

- `value: string = ''` — identifier available as `event.detail.item.value` on `lr-select`;
  removing the attribute restores `''`
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'`
- `disabled: boolean = false`
- `variant: 'default' | 'danger' = 'default'`
- `type: 'normal' | 'checkbox' | 'radio' = 'normal'` — for `size`, `variant` and `type`, an
  unsupported value or a removed attribute normalizes to the default, and an unsupported
  attribute is rewritten to it
- `checked: boolean = false` — meaningful only for `type="checkbox"`/`type="radio"`
- `group?: string` — narrows a `type="radio"` item's exclusive-choice scope to only the other
  radio items sharing this same string. Unset, the scope is every `type="radio"` item the same
  owning `<lr-menu>` owns directly — a nested submenu's radio items belong to that submenu's own
  `<lr-menu>` instead, so they're never in scope regardless of `group`. Meaningless for
  `type="normal"`/`"checkbox"`
- `loading: boolean = false`
- `href?: string` — when set to a safe link URL (`http:`/`https:`/`blob:`/`mailto:`/relative; see
  `safeLinkHref`, or `safeDownloadHref` when `download` is set, which drops `mailto:`),
  `[part="base"]` renders as a real `<a href=…>` instead of a `<span>`, and activation (click, or
  the owning menu's Enter/Space handling, which forwards through `click()` for a link item so the
  anchor's own native default action runs) navigates there in addition to firing the usual
  `select()`/`lr-select` contract. The anchor carries the row's accessible name as its own
  `aria-label` (the text a host `aria-labelledby` references, else a non-empty host `aria-label`,
  otherwise the visible label) and keeps it live when either changes, because its visible label
  sits behind the decorative label wrapper. A disabled or loading row, and a submenu parent, keep
  the anchor without its `href`, so no plain, modified or middle click navigates. An
  unsafe/unparseable value falls back to the plain `<span>`, matching `lr-button`'s identical
  fallback
- `target?: string` — native anchor `target`, used only while `href` resolves to a link. Setting it
  (e.g. `'_blank'`) always force-adds `noopener noreferrer` to the rendered anchor's `rel`,
  matching `lr-button`'s identical pattern
- `rel?: string` — independently settable author relationship tokens, no default. Author tokens are
  merged rather than replaced: `opener` is always stripped, and whenever `target` is set the
  non-removable `noopener noreferrer` floor is added, so a same-tab link (no `target`) keeps
  exactly the author's tokens while a link opening a new context can never lose the guard
- `download?: string` — native anchor `download` attribute, used only while `href` resolves to a
  link. Presence narrows the safe-URL allowlist to `safeDownloadHref`'s, which drops `mailto:` — a
  mail handoff names no retrievable bytes, so it cannot be a download target
- `hasSubmenu: boolean` (read-only)
- `submenuOpen: boolean = false` — transient live state; assigning it drives an existing submenu
  without moving focus and disconnect resets it

**Methods:**

- `click(): void` forwards programmatic activation through the visual-row path
- `select(): void` activates through the current owning menu; it is inert while disabled/loading
- `openSubmenu(focus: 'first' | 'last' | 'none' = 'first'): Promise<void>`
- `closeSubmenu(): Promise<void>`
- `getTextLabel(): string` returns the accessibility-visible label used by type-ahead; it follows
  label edits within one microtask

The computed name is derived from the row's own visible label and does not depend on whether the
menu is currently displayed, so a row inside a closed dropdown — whose popup is `visibility:
hidden` — is named the same as an open one, and `getTextLabel()` drives type-ahead either way.
A row with no label text carries **no** `aria-label` attribute rather than an empty one, so the
browser falls back to the row's own content; an `aria-label` or `aria-labelledby` you set yourself,
including an explicitly empty value, still wins.

A checkbox activation first emits cancelable `lr-menu-item-change-request` with the proposed
`detail: { value, checked }`. A listener can prevent the event or assign `checked` during dispatch,
including assigning its current value. The owning menu's `lr-select` still follows. Activating a
submenu parent opens its submenu and emits neither checkbox-change nor selection.

A `type="radio"` item works the same way, with exclusive-choice semantics layered on top:
activating an already-checked radio is a no-op on `checked` — no `lr-menu-item-change-request`, no
state change, matching native `<input type="radio">` — but still falls through to the owning menu's
usual selection. Activating an unchecked radio fires `lr-menu-item-change-request` with
`checked: true`. When the proposal commits, this item becomes `checked` and every other `type="radio"`
item the same owning `<lr-menu>` owns directly whose `group` matches is unchecked directly
(without an `lr-menu-item-change-request` of its own).

**Events:**

- `lr-menu-item-change-request` — cancelable checkbox/radio-state proposal; never fired when
  activating an already-checked radio.
- `lr-menu-item-state-change` — internal navigation repair signal with
  `detail: { disabled, hidden, inert }`; the owning menu consumes and contains it, so it does not
  escape a menu or a composite wrapper as an apparent public event

Item activation itself is private owner plumbing, not a public child event. Listen for `lr-select`
on the owning menu.

**Slots:** default label, `icon`, `prefix`, `details`, `suffix`, and `submenu`. Display slots are
inert visual content; their accessibility-visible default-slot text names the focusable host. The
submenu slot accepts either one nested `<lr-menu>` or direct mapped items. Long `details` and
`suffix` content shrinks and ellipsizes within the allocated row in both directions rather than
expanding the popup.

**CSS parts:** `base`, `icon`, `prefix`, `label`, `details`, `suffix`, `checkmark`,
`checked-icon`, `spinner`, `spinner__base`, `submenu-icon`, and `submenu`.

**Themeable custom properties:** `--lr-menu-item-gap`, `--lr-menu-item-radius`,
`--lr-menu-item-danger-color`, `--lr-menu-item-danger-hover-bg`,
`--lr-menu-item-danger-active-bg`, `--lr-menu-item-checked-bg` (default `transparent`),
`--lr-menu-item-color` (default `inherit`; a resting row's text, which danger, disabled and checked
rows override), `--lr-menu-item-checked-color` (default `inherit`, which follows `--lr-menu-item-color`),
`--lr-menu-item-checked-font-weight` (default
`inherit`), and `--submenu-offset`, plus shared size/focus/color/spacing tokens. The checked hooks
apply to a `type="checkbox" checked` or `type="radio" checked` row's `[part="base"]` (never a
`type="normal"` row or a submenu parent, which ignore `checked`), matching the
checked/selected-state hooks `<lr-option>`, `<lr-select>`, `<lr-combobox>`, and `<lr-tree-item>`
already expose; unset, a checked row paints identically to an unchecked one. A disabled or loading
row takes no hover or pressed fill, so its resting paint, a checked fill included, stays put under
the pointer. Left unset, `--lr-menu-item-danger-active-bg` mixes its pressed step from
`--lr-menu-item-danger-hover-bg`, the way the ordinary pressed fill follows `--lr-menu-item-hover-bg`.

Four more row-chrome hooks land in 16.0.0, each an inline fallback so unset rendering is
byte-identical: `--lr-menu-item-hover-bg` (default `var(--lr-color-brand-quiet)`) is the enabled
row's fill under the pointer, and the pressed state mixes from that same value, so a retuned hover
fill keeps its pressed step instead of snapping back to the brand default; `--lr-menu-item-active-bg`
(default `color-mix(in oklab, var(--lr-menu-item-hover-bg, var(--lr-color-brand-quiet)),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`) overrides that pressed fill directly,
matching `--lr-option-active-bg`'s equivalent hook — unset, the pressed row keeps mixing from
`--lr-menu-item-hover-bg`; `--lr-menu-item-icon-color` (default
`inherit`) recolours `[part="icon"]` without touching the label beside it, so it still follows the
row while the row is disabled or `variant="danger"` unless you say otherwise; and
`--lr-menu-item-min-height` (default `max(var(--lr-form-control-height), var(--lr-size-24px))`)
sets the row's minimum block size for a denser or roomier menu, replacing a `::part(base)` rule per
item. A value below the 24px floor is your call, exactly as it is when overriding the shared ladder
itself.

Row density hooks, also inline fallbacks: `--lr-menu-item-padding-block` (default
`var(--lr-form-control-padding-block)`), `--lr-menu-item-padding-inline` (default
`var(--lr-form-control-padding-inline)`), `--lr-menu-item-font-size` (default
`var(--lr-form-control-font-size)`), `--lr-menu-item-font-weight` (default `inherit`),
`--lr-menu-item-letter-spacing` (default `normal`), `--lr-menu-item-details-font-size` (default
`var(--lr-font-size-sm)`) and `--lr-menu-item-details-color` (default `var(--lr-color-text-quiet)`)
for `[part="details"]`, and `--lr-menu-item-icon-size` (default `inherit`), the font
size of `[part="icon"]`, which sizes a slotted `lr-icon` or any `1em` glyph. `lr-dropdown-item`
reads the same row tokens.

```html
<lr-menu style="--lr-menu-padding: 2px; --lr-menu-item-padding-block: 2px; --lr-menu-item-font-size: var(--lr-font-size-sm); --lr-menu-item-icon-size: 14px;">
  <lr-menu-item value="profile"><lr-icon slot="icon" name="user"></lr-icon>Profile</lr-menu-item>
</lr-menu>
```

Any element assigned to `details` counts as content, including a shadow-rendered
`<lr-kbd slot="details" keys="mod+t">` chip or an icon. An intentionally empty placeholder element
also shows the part and reserves one `--lr-menu-item-gap`; whitespace-only text and empty forwarding
slots keep the part hidden. This also applies to `lr-dropdown-item`.

### Nested submenus

Both supported authoring shapes use the `submenu` slot:

```html
<lr-menu label="Share actions">
  <lr-menu-item value="share">
    Share
    <lr-menu slot="submenu" label="Share options">
      <lr-menu-item value="email">Email</lr-menu-item>
      <lr-menu-item value="link">Copy link</lr-menu-item>
    </lr-menu>
  </lr-menu-item>
</lr-menu>
```

```html
<lr-dropdown-item>
  Share
  <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
  <lr-dropdown-item slot="submenu" value="link">Copy link</lr-dropdown-item>
</lr-dropdown-item>
```

The submenu presentation is private to the parent row, not a second root-menu API. A submenu parent
has `aria-haspopup="menu"`, explicit `aria-expanded="true|false"`, the transient
`submenu-open` state, and a logical-direction chevron. Its submenu is named from the parent row's
name — the text its `aria-labelledby` references, else a non-empty `aria-label`, else its visible
label — unless the submenu supplies its own `aria-label`, `aria-labelledby` or `label`. Disabling,
loading, hiding or inerting a parent row closes its open submenu. Activation keys act on the focused
row only: Enter, Space or the into-branch arrow pressed on a disabled row that script focused does
nothing. Touch input never arms the hover intent delay.

Submenus prefer the inline end of their parent and flip to the other side when necessary. When
neither side has enough space, they can open above or below the parent, keeping their labels
readable within the viewport instead of shrinking to the remaining strip beside a wide menu.

The into-branch and back-out arrow keys swap under RTL, following the menu's rendered (computed)
direction, so a CSS `direction` that overrides a `dir` attribute keeps the arrows matched to where
submenus open. Enter/Space and the into key open and focus
the first child; the back-out key and Escape close only the innermost branch and return focus to its
parent row. Pointer hover uses an intent delay, outside pointer dismissal closes the branch, and at
most one branch per level is open; a branch opened by hovering on past another one still closes
once the pointer moves on. A loading row's spinner rotates on the ambient duration
(`--lr-duration-ambient`) with a linear easing and stops under reduced motion. Selection bubbles as the same single `lr-select`; a non-vetoed
selection closes the full nested chain.

### `lr-dropdown-item`

The Web Awesome-compatible name for the same item implementation. It shares all menu-item
properties, slots, parts, methods, checkbox/radio/state events, roving focus, and canonical parent
`lr-select` behavior. Its host also exposes native, non-bubbling, composed `focus` and `blur`
events.

**Attributes:** `href`, `target`, `rel`, and `download` — the same link-rendering properties
documented above for `<lr-menu-item>`, settable directly in markup
(`<lr-dropdown-item href="/settings" target="_blank">`). The `rel` guard is identical: author
tokens merge rather than get replaced, `opener` is always stripped, and setting `target` force-adds
the non-removable `noopener noreferrer` floor, so a same-tab link keeps exactly the author's tokens
while a link opening a new context can never lose the guard.

**Events:** native, non-bubbling, composed, non-cancelable `focus` and `blur` (`FocusEvent`) when
the focusable host gains or loses focus, plus the shared menu-item events above.

**CSS parts:** the shared menu-item parts, except that the loading spinner is `spinner-base` (beside
`spinner`).

**Custom states:** `:state(active)` (the item has focus), `:state(checked)`, `:state(disabled)`,
`:state(has-submenu)` (content in the `submenu` slot), `:state(link)` (`href` resolves to a safe link)
and `:state(submenu-open)`, e.g. `lr-dropdown-item:state(submenu-open) { font-weight: 600; }`.

**Themeable custom properties:** every `<lr-menu-item>` hook above, including 16.0.0's
`--lr-menu-item-hover-bg`, `--lr-menu-item-active-bg`, `--lr-menu-item-icon-color` and
`--lr-menu-item-min-height`.
`--lr-overlay-surface`, `--lr-overlay-border` and `--lr-overlay-radius` are listed on this tag
because it shares a stylesheet directory with `<lr-menu>`, whose surface reads them; a dropdown item
is a row **inside** that surface and paints no surface of its own, so setting them here is a no-op —
set them on the menu or on any ancestor instead. The row's own corner stays `--lr-menu-item-radius`.

`submenuOpen` reflects to canonical `submenu-open`. HTML normalizes Web Awesome's documented
mixed-case spelling to `submenuopen`, so that lowercase token is a permanent compatibility alias.
Adding either spelling opens the submenu and synchronizes the other; removing either closes it and
removes both. Internal close paths — `closeSubmenu()`, Escape, outside dismissal, selection,
replacement, and disconnect — clear both spellings, preventing a persistent alias from reopening a
dismissed branch. An open request made before submenu content connects — assigning `submenuOpen` or
adding either spelling — remains pending until it does. A request made while the item is `disabled`
or `loading` is dropped and both spellings are cleared, so enabling the item later does not open it.
`:state(checked)` is set only for a `checkbox` or `radio` row without a submenu, matching
`aria-checked`.

### 9.0 migration

Root overlay behavior moved from `<lr-menu>` to `<lr-dropdown>`. Migrate mechanically:

- Move a former menu `trigger` slot and menu `open`, `placement`, `anchor`, or
  `close-on-escape-anywhere` policy to an enclosing `<lr-dropdown>`.
- Replace `menu.show()`/`menu.hide()` and menu `lr-show`/`lr-hide` listeners with the equivalent
  dropdown APIs/events.
- Replace `lr-menu-select` (`detail.value`) and `lr-menu-item-select` listeners with one
  `lr-select` listener on the menu or dropdown and read `event.detail.item`.
- Replace menu `::part(trigger)`/`::part(popup)` rules with dropdown part styling. Menu
  `header`/`list`/`footer` parts remain on the semantic controller.

Standalone mapped `<sl-menu>` markup needs no wrapper: the mechanical `sl-` → `lr-` tag rename
continues to produce an inline menu.

---

## `lr-menubar` / `lr-menubar-item`

The `lr-menubar` styling hooks include `--lr-menubar-gap` (default `var(--lr-space-xs)`),
`--lr-menubar-padding` (default `var(--lr-form-control-padding-block)`), `--lr-menubar-bg` (default
`var(--lr-color-surface)`), `--lr-menubar-border` (default
`var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`), `--lr-menubar-radius` (default
`var(--lr-radius)`) and `--lr-menubar-shadow` (default `var(--lr-shadow-xs)`).

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

A horizontal application menubar following the APG menubar pattern. Import
`@aceshooting/lyra-ui/components/lr-menubar.js`; it registers the item and menu dependencies.
Use only `lr-menubar-item` elements in the default slot. A title's `menu` slot takes exactly one
`lr-menu`; without it the title is a plain action that dispatches native `click`.

```html
<lr-menubar label="Application">
  <lr-menubar-item>
    File
    <lr-menu slot="menu">
      <lr-menu-item value="new-tab" aria-keyshortcuts="Control+T Meta+T">
        New tab <lr-kbd slot="details" keys="mod+t"></lr-kbd>
      </lr-menu-item>
      <lr-menu-item>Share<lr-menu slot="submenu"><lr-menu-item>Email link</lr-menu-item></lr-menu></lr-menu-item>
      <hr />
      <lr-menu-item value="print">Print…</lr-menu-item>
    </lr-menu>
  </lr-menubar-item>
  <lr-menubar-item>Edit<lr-menu slot="menu"><lr-menu-item>Undo</lr-menu-item></lr-menu></lr-menubar-item>
  <lr-menubar-item>Help</lr-menubar-item>
</lr-menubar>
```

Import `@aceshooting/lyra-ui/components/lr-kbd.js` separately for shortcut chips. Displaying a
shortcut does not bind it. `Control+T Meta+T` describes a handler accepting either `ctrlKey` or
`metaKey`. If the app binds only its platform modifier, keep the ARIA value aligned with the chip:
`item.setAttribute('aria-keyshortcuts', kbd.effectivePlatform === 'mac' ? 'Meta+T' : 'Control+T')`.
The chip's decorative `details` subtree is hidden from assistive technology.

### `lr-menubar`

**Properties:**

- `label?: string` — accessible name of the menubar. The host `aria-label` wins, including `""`;
  a blank or whitespace-only `label` is treated as unset. When both are absent, the localized `menuLabel` ("Menu") names it.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name taking
  precedence over `label`. A host `aria-label` attribute outranks the property, so an empty
  property value empties the name only while no host attribute is set.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — shows every menu the bar opens,
  nested submenus included, in the browser top layer wherever the Popover API exists, so it paints
  above a sibling surface stacked higher than a `z-index`ed fixed or sticky header it sits in. Placed
  `fixed` while set; no DOM node moves; applies the next time a menu opens. Same contract as
  `<lr-navigation-menu>`'s `top-layer`.
- `size: LyraSize = 'm'` — shared control ladder, inherited by the titles. Unsupported values,
  and removing the attribute, normalize to `'m'`; an unsupported attribute is rewritten.
- `frame: LyraFrame = 'card'` — surface, subtle border and shadow; `'plain'` makes the same
  geometry transparent. Other values, and removing the attribute, normalize to `'card'`; an
  unsupported attribute is rewritten.

ArrowLeft and ArrowRight move between titles in the bar's rendered (computed) direction, so they
mirror under RTL and stay matched to the layout when a CSS `direction` overrides a `dir`
attribute.

**Events:** `lr-select`, cancelable `CustomEvent<MenuItemSelectDetail>`, bubbles once from the
owning menu with `detail.item`. Prevent default to keep the menu open. Checkbox/radio
`lr-menu-item-change-request` also bubbles from its item. There are no menubar lifecycle events or public
open/close methods.

**Slots:** default, containing only `lr-menubar-item` elements. **CSS parts:** `base`.
The menu width hooks `--lr-menu-min-inline-size` and `--lr-menu-max-inline-size` inherit from the
menubar or an ancestor and apply to every slotted menu.

### `lr-menubar-item`

The `lr-menubar-item` styling hooks include `--lr-menubar-item-hover-color` and
`--lr-menubar-item-active-color` (both default `var(--lr-color-text)`).

**Events:** `lr-show` and `lr-hide` fire after the item’s assigned menu changes state. Read `menuOpen` for the current state.

**Properties:** `disabled: boolean = false` — removes the title from traversal, closes its menu,
and suppresses mouse, touch, keyboard and programmatic activation. Disabled `mousedown` does not
move focus. Consumer capture listeners on a further ancestor can still observe a dispatched
click, but listeners on the item and bubbling ancestor listeners do not receive it. Disabling the
focused title moves focus to the next enabled title, or releases it when no title can take it.
`menuOpen: boolean` (read-only) — whether the assigned menu is open.

**Slots:** default, the visual label; `menu`, exactly one `lr-menu` (the first assigned menu wins;
other elements are hidden and ignored, and get their own `hidden` value, `until-found` included,
back once released). **CSS parts:** `base`, `label`. Beyond `lr-show`/`lr-hide`, native `click`
is the action contract for a title without a menu. **Methods:** `click(): void` does nothing while
disabled, otherwise dispatches a native host click.

The host owns `role="menuitem"`, literal `aria-disabled`, and, only with a menu,
`aria-haspopup="menu"` plus literal `aria-expanded`. Its accessible name comes from the default
slot, so open menu contents never leak into it; author `aria-label` or `aria-labelledby` wins.
Menus inherit the title's name — the text its `aria-labelledby` references, else a non-blank
`aria-label`, else the visible label — unless given their own `aria-label`, `aria-labelledby` or
`label`, and follow an authored rename. A dangling `aria-labelledby` reference falls back the same
way and never names the menu from its own open items. An empty title
leaves the menu's localized `menuLabel` fallback intact.

**Themeable custom properties:**

- `--lr-menubar-item-hover-bg` (default `var(--lr-color-brand-quiet)`) paints hover, focus-visible
  and the open title.
- `--lr-menubar-item-active-bg` (default
  `color-mix(in oklab, var(--lr-menubar-item-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`)
  paints the pressed title, including when already open.
- `--lr-menubar-item-hover-color` and `--lr-menubar-item-active-color` (both default
  `var(--lr-color-text)`) are the matching text colors.

All four hooks inherit from the item, menubar or any ancestor. A disabled title is dimmed with the
shared `not-allowed` cursor and takes no hover, focus or pressed fill. Open titles receive an outline in
forced colors; a focused open title keeps its focus ring instead. Reduced motion removes menu transitions and minimizes title transitions.

### Keyboard and pointer behavior

| Focus | Key | Result |
|---|---|---|
| Title | Left/Right | Previous/next enabled title, wrapping; directions reverse in RTL |
| Title | Home/End | First/last enabled title |
| Title | Down, Enter, Space | Open and focus first menu item; Enter/Space click a plain action |
| Title | Up | Open and focus last menu item; unhandled on plain actions |
| Title | Printable character | Case- and accent-insensitive typeahead with a 500ms buffer |
| Expanded title | Traversal or matching typeahead | Carry the open menu along; focus stays on the title |
| Menu leaf | Inline forward/back arrow | Carry to next/previous title; nested back closes only that submenu |
| Menu | Up/Down, Home/End, Enter/Space | Existing menu navigation and activation |
| Open menu/title | Escape | Close the innermost menu; menu focus returns to its title |
| Open menu/title | Tab | Close and continue native traversal; Shift+Tab from the menu returns to its title. Tab between the menu's header, list and footer keeps it open |

Handled keys prevent page scrolling. Escape/Tab while collapsed and unmatched typeahead remain
unhandled. Header/footer inputs retain their own arrow behavior. Disabled, hidden, aria-hidden and
inert titles are skipped. Moving onto a plain action collapses an open menu.

Clicking a menu title toggles its menu and keeps focus on the title. While one menu is open,
hovering another enabled menu title carries the menu immediately; hovering while collapsed,
hovering plain actions, and touch pointer-over events do nothing. Clicking a title that hover just
opened closes it. Outside pointers, focus leaving the menubar, removal or disablement close the
menu. Selection closes and focuses its title unless canceled. Reconnecting resumes collapsed.
Closing preserves the current focus even with another overlay beneath; if nothing remains focused
because the menubar was removed, the shared overlay stack may focus its previous entry.

### Sizing and narrow allocations

Titles wrap, with no horizontal scrollbar or automatic overflow menu. The keyboard order stays
linear. Long titles ellipsize while retaining their full accessible name. A single row measures
`max(H, 24px + 2P + 2B)`, where H is `--lr-form-control-height`, P is
`--lr-form-control-padding-block`, and B is `--lr-border-width-thin`. With default tokens this is
26px at `xs`, 32px at `s`, 36px at `m`, and 42px at `l`; each title is at least 24px in both axes.
Font, inline padding and radius follow the shared size ladder. Coarse-pointer size floors still
apply. The shadcn theme gives 32px at `s` and 36px at `m`. Additional wrapped rows add their title
height plus the shared gap. No container containment is imposed, so intrinsic sizing in a centered
grid or shrink-to-fit header remains content-based. Both tags render and hydrate on the server;
menu wrappers begin hidden and inert until connected client behavior attaches their menus.

---

## `lr-dock-panel`

A single panel docked to one edge of whatever contains it, resizable by dragging its inner edge.
First-party invention (no `wa-*`/`sl-*` counterpart). Unlike `lr-multi-split` (which owns and lays out N
sibling panels, and requires restructuring a layout so every panel becomes its direct child), this is
one self-contained element you drop next to your existing content — typically as an absolutely-
positioned child of a `position: relative` parent, or as a flex item alongside a main-content sibling.
It deliberately imposes no `position`/`inset` of its own: it only manages its own size along the
resize axis (`inline-size` for `start`/`end`, `block-size` for `top`/`bottom`) and fills 100% of the
cross axis, leaving where it sits in the page entirely up to the consumer's own layout. `lr-multi-split`
stays the right primitive for the multi-sibling-panel case; this is the primitive for the single-edge-
docked case.

**Properties:**

- `placement: 'start' | 'end' | 'top' | 'bottom' = 'end'` (reflected) — which edge of the panel's own
  container it's docked to. `start`/`end` are logical-inline (mirror left/right depending on writing
  direction); `top`/`bottom` are block-direction and unaffected by RTL. An unknown, empty or removed
  value resolves to `'end'`, and a present attribute is rewritten to that resolved edge.
- `extent: string = '280px'` — the current docked size along the resize axis, as a CSS length.
- `minExtent: string = '160px'` (attribute `min-extent`) — minimum resize bound, as a CSS length.
- `maxExtent: string = ''` (attribute `max-extent`) — maximum resize bound. Empty means "no explicit
  cap": the live extent of the containing element is used instead (the shadow host when the panel sits
  at the top of a shadow root, looking through a slot; falling back to the viewport if there is no
  container, e.g. not yet connected). An explicit maximum is still capped to that live
  containing extent, and an effective minimum above the maximum is reduced to the maximum, so the
  separator always exposes `min <= now <= max`.
- `collapsible: boolean = false` (reflected)
- `collapsed: boolean = false` (reflected)
- `disabled: boolean = false` (reflected) — disables resizing. The collapse toggle stays available.
- `withoutResize: boolean = false` (reflected, attribute `without-resize`) — when set, no drag handle
  renders at all and the panel is a fixed size.

**Renamed in 8.0.0: `size`/`min-size`/`max-size` are now `extent`/`min-extent`/`max-extent`**, and
the then-current resize detail key moved with them (`{ size }` → `{ extent }`). Everywhere else in the library
`size` names a tier on the shared six-step ladder; here it was an arbitrary CSS length, which is the
collision the rename resolves. It is a clean rename with no alias, and it fails quietly in both
directions: `size="320px"` is now an unknown attribute the browser ignores, so the panel silently
renders at the `280px` default, and `event.detail.size` reads `undefined`.

**Exported types:** `LyraDockPanelEdge = 'start' | 'end' | 'top' | 'bottom'`, readonly
`LyraDockPanelResizeDetail = { extent: string }`, readonly
`LyraDockPanelCollapseChangeDetail = { expanded: boolean }`, and `LyraDockPanelEventMap`.
The former dock-specific `parseLengthPx()` export is removed; dock length resolution is now a
private adapter over the library's canonical CSS-length resolver, with container/viewport units
resolved in the host's owner realm.

**Events:**

- `lr-resize-request` (cancelable; `detail: { extent }` is the proposed `px` CSS length string),
  fired before every pointer or keyboard resize step. Call `preventDefault()` to reject that step
  without changing the current extent.
- `lr-resize` — frozen `detail: { extent }`, fired after each accepted step.
- `lr-resize-input` — frozen `detail: { extent }` (a `px` CSS length string), fired for each genuine
  pointer or keyboard value transition. Fully clamped/no-op attempts emit nothing.
- `lr-resize-change` — a fresh frozen detail snapshot, fired exactly once on genuine `pointerup`
  after at least one accepted value transition, and after each genuine accepted keyboard step. `pointercancel`,
  lost capture, disconnect/adoption, live policy/geometry mutation, no-op attempts, and a prevented
  `lr-resize-request` all emit nothing.
- `lr-toggle-request` (cancelable) and `lr-toggle` (accepted) are the shared disclosure pair;
  their fresh frozen details contain `{ expanded }`. The former can veto the built-in toggle or a
  call to `expand()`, `collapse()` or `toggle()` (`preventDefault()` leaves the host `collapsed`
  property unchanged). Neither is fired when a consumer assigns `collapsed` directly. Both details
  are fresh readonly/frozen snapshots.

**Methods:** `expand()`, `collapse()` and `toggle()` drive the fold through that same cancelable
pair, exactly as the built-in toggle does, so a consumer-owned control (in the content's own header
row, or a rail item) keeps the panel's disclosure semantics without `collapsible`. `expand()` and
`toggle()` return whether the panel is expanded afterwards, `collapse()` whether it is collapsed; a
call that would not change the state emits nothing.

Events bubble and are composed, so a listener on an ancestor (for example an `lr-multi-split` that
contains this panel and listens for its own `lr-resize-request`) should ignore events whose `target`
is not the element it listens on. Keyboard: the arrow keys step by 16px and Home/End jump to the
minimum/maximum extent, each through `lr-resize-request`; Alt, Ctrl and Meta chords are left to the
browser. Collapsing while focus is in the content or on the handle moves focus to the collapse toggle,
else to the first focusable `rail` item (or the first focusable control inside a rail wrapper), else
to the host; expanding while focus is on a rail item moves it to the toggle or the host, since the
rail hides, and turning `collapsible` off while the toggle has focus moves it the same way. Focus
lands after the update renders, so several properties changed together resolve against the parts
that actually render, and focus a listener already moved elsewhere is left alone.

`lr-resize-input` remains available for live layout feedback; `lr-resize` now provides the shared
resize event name. Use `lr-resize-change` for persistence. Type imports move from `DockPanel*` to
`LyraDockPanel*`.

**Slots:** default — the panel's own content; `rail` — shown in the collapsed rail only while
`collapsed`, after the toggle, typically one icon button per section (each with its own accessible
name, usually calling `expand()`); `collapse-icon` and `expand-icon` — decorative glyphs replacing the
toggle's chevron while expanded and collapsed respectively (for example panel-close and panel-open
icons). The toggle's accessible name is constant in both states and `aria-expanded` reports the state:
`appRailItemToggle` (`Toggle {label}`) with the host's own accessible name, or `panelToggle`
(`Toggle panel`) when the host has none. A slotted glyph keeps its orientation.

**CSS parts:** `base` (the panel root), `content` (wraps the default slot; hidden while `collapsed`;
while expanded content overflows it, it takes a tab stop with `role="region"`, named by the host's
accessible name), `handle` (the draggable resize edge; rendered when resizing is enabled and the panel is expanded),
`collapse-toggle` (only rendered when `collapsible`), `rail` (wraps the `rail` slot; hidden unless
`collapsed`)

**Themeable custom properties:** `--lr-dock-panel-collapsed-size` (default
`var(--lr-icon-button-size)`) — the persistent "rail" width/height the panel holds at while
`collapsed`, rather than collapsing to zero (a zero-size collapsed panel would have nowhere to host
the re-expand toggle); component-specific since collapse never zeroes the box. The `collapse-toggle`
button and the resize `handle` used to share the bare `--lr-color-brand`/`--lr-color-brand-quiet`
tokens for their hover/pressed feedback even though they're unrelated visual purposes (button
affordance vs. drag affordance); each now has its own scoped override, all still defaulting to the
exact same colors as before: `--lr-dock-panel-collapse-toggle-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-dock-panel-collapse-toggle-hover-color` (default
`var(--lr-color-brand)`) theme the toggle's hover state and are reused verbatim (color) or through
`color-mix()` (background) for its pressed state; `--lr-dock-panel-handle-hover-color` (default
`var(--lr-color-brand)`) themes the handle's hover/keyboard-focus state, and
`--lr-dock-panel-handle-active-color` (default a `color-mix()` of the hover color) themes it while
being dragged. `--lr-dock-panel-handle-color` sets the resting line color (default `var(--lr-color-border)`).
`--lr-dock-panel-handle-size` sets its thickness (default `var(--lr-size-3px)`).
`--lr-dock-panel-handle-hit-area` sets the resize target width along the inner edge (default
`var(--lr-space-m)`). The target sits inside the panel's clipped edge, over its content, so precise
pointers get exactly that width and content beside the edge stays clickable; set it to the visible
line (for example `3px`) to give the content every pixel. Coarse or hover-less pointers get at
least `--lr-icon-button-size`. Plus shared tokens `--lr-color-surface`, `--lr-color-border`,
`--lr-color-border-subtle`, `--lr-color-brand`, `--lr-color-brand-quiet`, `--lr-color-text`,
`--lr-radius`, `--lr-space-xs`, `--lr-focus-ring-width/-color/-offset`, `--lr-transition-fast`,
`--lr-icon-button-size`.

**Optional peer deps:** none.

```html
<div style="position: relative; block-size: 100vh;">
  <lr-dock-panel placement="end" extent="320px" min-extent="200px" max-extent="480px" collapsible>
    <div>Sidebar content — a chat thread list, an inspector, anything.</div>
  </lr-dock-panel>
</div>
<script type="module">
  const panel = document.querySelector("lr-dock-panel");
  panel.addEventListener("lr-resize-input", (e) => updateLayoutPreview(e.detail.extent));
  panel.addEventListener("lr-resize-change", (e) => persistExtent(e.detail.extent));
  panel.addEventListener("lr-toggle", (e) => console.log(e.detail.expanded));
</script>
```

Pointer-drag-resize admits only a primary pointer using its primary button, then mirrors
`lr-multi-split`'s pointer-capture technique (`pointerdown` captures the pointer on the handle;
`pointermove` computes a new size; `pointerup`/`pointercancel`/`lostpointercapture` all release it,
since a drag can end without a clean `pointerup`) but reasons in raw pixels throughout rather than
percent. A genuine interaction — pointer movement or a keyboard step
(<kbd>ArrowLeft</kbd>/<kbd>ArrowRight</kbd> for the inline axis, <kbd>ArrowUp</kbd>/<kbd>ArrowDown</kbd>
for the block axis, 16px per step) — commits `extent` as a rounded `px` string regardless of what
unit `extent`/`min-extent`/`max-extent` were originally expressed in. Passive container/bounds
reconciliation emits neither resize event and preserves an in-range authored relative unit.

**Known gotchas:**

- `collapsed` doesn't zero the panel's box — it shrinks to the persistent rail size
  (`--lr-dock-panel-collapsed-size`). Without `rail` items the toggle centers in that rail and the
  collapsed `base` stops clipping, so neither the toggle nor its focus ring is cut by the rail's
  border. With `rail` items it stacks the toggle and those items (a
  column on `start`/`end`, a row on `top`/`bottom`) and grows past that size to fit them. `extent` itself is left untouched while collapsed, so
  re-expanding restores what it was unless the current bounds require a valid clamp.
- Parent or flex allocation shrink, direct out-of-range property writes, and live min/max changes
  reconcile atomically. A later container grow does not silently restore an extent that was clamped
  during shrink.
- `handle` only renders while `!disabled && !withoutResize && !collapsed`; `collapse-toggle` only renders while
  `collapsible` — a panel with `without-resize` and without `collapsible` renders neither control,
  just fixed-size slotted content. Dragging is also disabled whenever `collapsed` is `true`, even
  without `without-resize`.
- The collapse-toggle's chevron rotates to point toward the panel's pinned edge when expanded (the
  direction clicking it will shrink toward) and away from it when collapsed — this is folded through
  both `placement` and, for `start`/`end`, current RTL-ness, so the same markup visually flips correctly
  under `dir="rtl"` with no extra author work.

---

## `lr-card`

A generic, styled bordered content container — the "small bordered surface with padding" idiom common
to hero highlights, clickable grid tiles, and management-list items. A direct `<lr-*>` counterpart
to `<wa-card>`'s contract, staying slot-compatible with `lr-result-card` where they overlap.
The `utilities.css` class `lr-card` gives any light-DOM element, including a whole-card link, the same
surface without hydration. See [component looks without hydration](./shared/native-styles-and-utilities.md#component-looks-without-hydration-lr-button-and-lr-card).

**Properties:**

- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — `'outlined'` (the default) is a plain bordered surface; `'filled'` swaps the border
  for a quiet brand-tinted background; `'filled-outlined'` keeps the border and adds that same tinted
  background; `'accent'` drops the border for a single colored accent stripe on the leading edge;
  `'plain'` has no border or background at all.
- `orientation: LyraOrientation = 'vertical'` (reflected; the shared
  `'horizontal' | 'vertical'` layout axis) — vertical renders media,
  header/actions, body, and footer/footer-actions as sections. Horizontal arranges media/image,
  body, and `actions` in logical order and stacks them when the card's own container drops below
  30rem.
- `withHeader`, `withHeaderActions`, `withMedia`, `withFooter`, and `withFooterActions` (boolean,
  reflected as `with-header`, `with-header-actions`, `with-media`, `with-footer`, and
  `with-footer-actions`) — SSR presence hints. They expose an otherwise-empty section wrapper before
  slot assignment can be measured; populated slots are still detected automatically after hydration.
- `actionable: boolean = false` (reflected) — opt-in no-link whole-card action behavior: the hover/focus-visible
  treatment (border-color shift, `cursor: pointer`) plus, when `href` is **not** also set, real
  activation semantics. Those come from a real native `<button part="activation-button">` stretched
  across the card, not from making `[part='base']` itself focusable: it is the keyboard tab stop,
  it answers Enter and Space natively, and activating it emits `lr-card-activate`. With `href` set,
  a stretched sibling native `<a>` owns navigation, no activation button renders, and
  `lr-card-activate` never fires. Consumer slots stay outside that link, so their controls remain
  independent. A valid `href` is inherently actionable and receives the same interaction paint
  without this flag. `false` (the default) leaves a no-link card static: no button, listeners, or
  events.
- `disabled: boolean = false` (reflected) — turns the card's OWN activation off. The native
  `activation-button` renders `disabled`; a linked card's stretched `<a>` loses its `href`, so it
  genuinely cannot navigate rather than merely claiming to be disabled while still clickable, and
  gains an explicit `role="link"` so its accessible name and `aria-current` stay valid on an
  element that no longer has an implicit role. `lr-card-activate` stops firing from every path,
  `click()` included, the control leaves the tab order, and the card paints at
  `--lr-opacity-disabled` with a `not-allowed` cursor. Scoped to the card's own action: a passive
  card (no `actionable`, no `href`) has nothing to turn off, so `disabled` leaves it untouched,
  and slotted controls stay yours to disable. `<lr-card>` is deliberately not form-associated (it
  is a layout container, not a form control), so an ancestor `<fieldset disabled>` does not
  cascade into it — disable each card explicitly.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — the accessible name of the
  native whole-card owner: the activation button without `href`, or the stretched link with it.
  An explicitly empty value is retained; only an absent (or whitespace-only) value falls back to
  card or linked content, so set it explicitly for a card whose content is an image or a chart.
  That content-derived name reads every slot, header and footer included, and follows their edits.
- `href?: string` — when set, a real stretched `<a href=...>` renders behind the consumer slots for
  a whole-card link (e.g. a wide CTA tile). A click on noninteractive card content follows that
  link. Modifier-clicks and middle-clicks use the browser’s native link behavior on noninteractive
  content. Slotted controls keep their own activation. Unset (the default) renders
  a plain `<div>`.
- `target?: string` — native anchor target, applied only while `href` resolves to a link. Setting it
  to `'_blank'` (or any other target) forces `noopener noreferrer` on the rendered anchor.
- `rel?: string` — author relationship tokens such as `nofollow`, `sponsored`, `me`, or `license`.
  `opener` is always stripped, other tokens are preserved, and any set `target` force-adds the
  non-negotiable `noopener noreferrer` floor. With no target, safe author tokens render unchanged.
- `aria-pressed` and `aria-current` (attributes only) — forwarded reactively onto the native
  control the card actually renders, the same mechanism `<lr-button>` and `<lr-icon-button>` use.
  `aria-pressed` accepts `'true' | 'false' | 'mixed'` and reaches the `activation-button` only —
  `link` has no pressed state, so a linked card never receives it — the same **16.0.0** carve-out
  `<lr-button>` and `<lr-icon-button>` took. The global `aria-current`
  accepts `'page' | 'step' | 'location' | 'date' | 'time' | 'true' | 'false'` and reaches both the
  activation button and the stretched link. Anything outside those sets is dropped rather than
  passed through, so a typo never reaches the accessibility tree. This is what lets a single-select
  list of card-shaped tiles announce which one is the active selection.

**Events:** `lr-card-activate` (no detail) — the whole card was activated, by a click anywhere on it
or by Enter/Space on `[part='activation-button']`. Only fired while `actionable` is set **without**
`href`. Never fired for an interaction that originated in a slotted control, so a card can keep its
own action buttons (see the gotchas below).

**Methods:** `click(): void` activates the native whole-card owner: the linked anchor when `href` is
safe, or the activation button while `actionable` is set without a link. Passive cards remain
inert. `focus(options?)` moves focus to that same native owner (a passive card has no focus target),
and `blur(): void` removes focus from it.

Changing `href` or `actionable` while the whole-card owner has focus transfers focus across the
link, activation button, and a programmatically focusable passive base. It never overrides a newer
external focus destination.

**Slots:** default (the card body), `header` (vertical header content), `media` and `image` (aliases
for media above the header vertically or at logical start horizontally), `footer` (vertical footer
content), `header-actions` and `footer-actions` (controls aligned with those vertical sections), and
`actions` (horizontal-card actions; retained as the legacy header-actions spelling vertically), and
`label-end` (inline content such as an `lr-help` or a badge right after the header content, before the
header actions; opens the header by itself; part `label-end`, token `--lr-card-label-end-gap`; hidden
in the horizontal orientation). A label-end that opens the header or wraps onto its own line starts
at the header's padding edge. A horizontal card shows only `actions` beside the body, so
`header-actions` content alone opens no empty actions box there.

**CSS parts:** `base` (the outer container — a `<div>`, or a stretched `<a>` behind consumer slots
when `href` is set), `label-end` (wrapper around the `label-end` slot, hidden entirely when empty),
`activation-button` (the native whole-card action, rendered only while `actionable` without `href`;
it is absolutely positioned across the card, `pointer-events: none` so it never intercepts a click
meant for slotted content, and it owns the card's `:focus-visible` ring), `media` and `image`
(aliases on the wrapper around both media slots, hidden entirely when empty), `header` (wrapper around the `header` and
`label-end` slots and `actions`, hidden entirely when all are empty), `actions` (wrapper around the
`actions` and `header-actions` slots, hidden entirely when empty), `body` (wrapper around the default slot), `footer` (wrapper around the
`footer` and `footer-actions` slots, hidden entirely when both are empty).

The card's semantic owner (the activation button, the linked anchor, or the passive base) receives
the host's `aria-describedby` references, including targets inserted later, and hands them over
when the owner changes.
Canceling the native click suppresses card activation. Keyboard focus rings sit inside the card,
and an actionable accent stripe keeps its configured color on hover.

**Themeable custom properties:** `--spacing` (default `var(--padding, var(--lr-space-m))`) controls the padding and
gap around card sections. Shoelace-compatible `--padding` (default `var(--lr-space-m)`) is used where `--spacing` is unset; `--border-color`
(default `var(--lr-color-border-subtle)`), `--border-radius`, and `--border-width` control the outer
and section borders. An `actionable` or linked (`href`) card is the exception: unset, its outer edge
falls back to `--lr-color-border`, because that edge is then the whole-card control's only visible
boundary (WCAG 2.2 SC 1.4.11); its header and footer rules stay on the subtle tier. Otherwise shared
tokens — `--lr-color-border`/`-border-subtle`/`-surface`/`-brand`/`-brand-quiet`, `--lr-radius`,
`--lr-space-s`/`-m`, `--lr-transition-fast`, `--lr-focus-ring-*`.
Appearance and interaction paint can be rethemed independently through `--lr-card-outlined-bg`
(the DEFAULT `outlined` appearance's background, and `accent`'s, which adds a stripe without
restating a surface — defaults to `var(--lr-color-surface-container-low)`, mirroring `<lr-details>`'s
`--lr-details-outlined-bg`), `--lr-card-filled-bg`,
`--lr-card-filled-outlined-bg`, `--lr-card-accent-border-color`,
`--lr-card-interactive-hover-border-color`, `--lr-card-interactive-active-border-color`, and
`--lr-card-interactive-active-overlay`. They inherit from ancestors and fall back to the exact
former brand and active-mix values when unset.
Inside `filled` and `filled-outlined` cards `--lr-color-text-quiet` is re-scoped for the tinted ground (mixed
toward `--lr-color-text` by `--lr-card-filled-quiet-text-mix`, default `40%`), so quiet captions, segmented
labels and legends keep AA contrast in every look, light and dark, without per-component colour overrides.
`--lr-card-body-padding` pads the body alone (`--spacing` also moves the header, footer and gaps). `--lr-card-border-color` colours the OUTER border only (falling back to `--border-color`, then the
tiers above): `--border-color` also recolours the header and footer dividers and, being inherited,
reaches a nested `lr-data-grid`, which `--lr-card-border-color` does not. A card inside a wrapping
router link (`<a href="/x"><lr-card>`) is not `actionable` and paints no hover of its own; drive it
from the link instead, for example `a:hover > lr-card { --lr-card-border-color: var(--lr-color-brand);
--lr-card-shadow: var(--lr-shadow-s); }`. Prefer the card's own `href` where the router can
intercept clicks, since it owns hover, press and focus without a nested interactive wrapper.
`--lr-card-shadow` is **undeclared by default**, so `box-shadow` falls back to `none`,
mirroring `--lr-button-shadow`'s pattern; set it
for a raised card without a `::part(base)` rule. `--lr-card-interactive-hover-shadow` styles an
`actionable`/linked card's shadow while hovered, falling back to `--lr-card-shadow` itself so a
card given only a resting shadow keeps that exact shadow on hover.
`--lr-card-interactive-hover-transform` (default `none`) moves an `actionable`/linked card while
hovered (for example `translateY(-2px)` for a lift) and is suppressed under
`prefers-reduced-motion: reduce` and `data-lr-motion="reduce"`; `--lr-card-transition` (default
`border-color var(--lr-transition-fast), box-shadow var(--lr-transition-fast), transform
var(--lr-transition-fast)`) replaces the hover transition, and is itself suppressed under both
reduced-motion preferences, so a custom duration never animates there. The `fill-body` attribute
(`fillBody: boolean = false`, reflected) makes `[part="body"]` a column flex box that fills the
card's spare height, with `--lr-card-body-gap` (default `0`) between its children, so one child can
pin itself to the bottom with `margin-block-start: auto` in an equal-height grid.
`--lr-card-body-justify` and `--lr-card-body-align` (both default `normal`) are that column's
`justify-content` and `align-items`, for example `center` to centre short content.
`--lr-card-min-block-size` (default `auto`) floors the card surface, linked cards included.

```html
<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--lr-space-m)">
  <lr-card href="/plans/team" fill-body style="--lr-card-interactive-hover-transform: translateY(-2px)">
    <p>Team plan</p>
    <lr-button style="margin-block-start: auto">Choose</lr-button>
  </lr-card>
</div>
```

**Optional peer deps:** none.

```html
<lr-card appearance="outlined" href="/reports/42" with-media with-header>
  <img slot="image" src="/thumb.png" alt="" />
  <span slot="header">Q3 Report</span>
  <span slot="header-actions"><lr-chip variant="success">Ready</lr-chip></span>
  Revenue up 12% quarter-over-quarter.
  <span slot="footer">Updated 2 days ago</span>
  <button slot="footer-actions" type="button">Download</button>
</lr-card>
```

**Known gotchas:**

- every `appearance` renders on the _same_ `[part="base"]` element — there's no separate element per
  variant, so a `::part(base)` override applies uniformly regardless of `appearance`.
- **a card clips, it does not scroll — and it never picks a scroll owner for you.** `[part='base']`
  stretches to the host's allocated block-size and clips its overflow, which is what keeps a
  full-bleed `media`/`image` child inside the rounded border. In an auto-sized row the card simply
  grows and nothing is clipped; give it a _definite_ allocation (a fixed grid row, an explicit
  `block-size`) and body content taller than that allocation is clipped silently, with no
  scrollbar. Neither upstream card exposes an overflow, block-size, or scroll hook and neither does
  this one: the public `body` part already carries the whole decision, and a `::part()` rule from
  your tree wins over the shadow stylesheet regardless of specificity. A fixed-height tile that
  must hold more content says so itself:

  ```css
  .tile-grid {
    display: grid;
    grid-template-rows: 12rem;
  }
  .tile-grid lr-card::part(body) {
    overflow: auto;
    overscroll-behavior: contain;
  }
  ```

  `overflow` other than `visible` also zeroes the body's automatic minimum size, so that one
  declaration is enough — the body shrinks into the tile and scrolls, and `max-block-size` /
  `scrollbar-gutter` stay available on the same rule. The linked (`href`) card behaves identically.
- slot-presence (`header`/`media`/`image`/`footer`/`actions`/`header-actions`/`footer-actions`) is
  tracked in JS, not via CSS `:empty` (a
  `[part]` wrapper always contains a literal `<slot>` child, so `:empty` never matches) — the same
  pattern `lr-empty`/`lr-widget` use.
- The `with-*` hints force section presence; do not set one for a section that should stay absent.
  They are safe to leave in server-rendered markup once hydrated, because actual slot detection is
  combined with—not substituted for—the hints.
- Horizontal orientation intentionally omits the vertical header/footer presentation and uses the
  `actions` slot beside the body. Its 30rem breakpoint is a container query on the card allocation,
  not a viewport media query, so the same card can be horizontal in a wide region and stacked in a
  narrow sidebar on one page.
- **`[part='base']` itself deliberately carries no `role="button"` and is not focusable.** A card is
  a _container_ — it routinely holds slotted buttons and links — and `role="button"` around
  focusable descendants is the `nested-interactive` accessibility violation this library's own a11y
  gate enforces. (`lr-chip`'s `toggleable` mode _can_ carry `role="button"` because it forbids
  focusable children outright.) The whole-card action is therefore a _sibling_ of the slotted
  content — `[part='activation-button']` — so the actionable roles are never nested inside one
  another, and the card still announces as a real button rather than as an unnamed focusable region.
- because the base element carries no `role="button"` to disambiguate, "did the user aim at the card
  or at a control inside it?" is answered at event time: the composed path from the original target
  up to `[part='base']` is walked, and `lr-card-activate` is suppressed if anything along the way is
  itself a control (a link, `button`, `input`, `select`, `textarea`, `label`, `summary`,
  `contenteditable`, anything carrying a `tabindex` other than `-1`, or an ARIA widget role such as
  `button`/`link`/`checkbox`/`switch`/`radio`/`menuitem`/`option`/`tab`/`textbox`/`slider`/
  `spinbutton`). Using the _composed_
  path is what makes this work through a slotted component's own shadow root — a click on
  `<lr-button>` retargets to the host, but its composed path still contains the internal native
  `<button>`.
- a click whose composed path starts on `[part='activation-button']` skips that walk entirely and
  always activates — it _is_ the whole-card action, so there is nothing to disambiguate. A text
  selection inside the card suppresses only a pointer click on the content (the mouseup that ends a
  drag-selection); keyboard Enter/Space and `click()` still activate while text is selected.
- with `href`, `[part='base']` is a stretched real anchor sibling behind the visible content rather
  than an ancestor of it. Clicks from noninteractive slotted content are delegated to that anchor;
  composed-path arbitration leaves native and Lyra buttons, links, and fields independent. The
  linked example's `Download` button therefore does not navigate the card.

---

## `lr-command-palette`

With `manual-filter`, set the boolean `loading` property or attribute while fetching results for `lr-query-change.detail.query`. Set the boolean `error` property or attribute after a failure and listen for `lr-retry-request` to repeat the current query. Loading takes priority over error. Both states replace previous results and announce their localized status. The host owns request cancellation and should discard superseded responses.

Set a command's `href` to render a native anchor. Plain activation selects the command and navigates. Modifier-click and middle-click preserve browser behavior and leave the palette open. A command may also specify `target` and `rel`. To offer “See all” in a group, append a link command with the same `group`, a unique `commandId`, and an explicit label such as “See all files”. It participates in the same keyboard order as the other results.

A command palette opened outside an existing native `dialog.showModal()` stays interactive through an internal native modal surface. Its host keeps its authored parent; Escape, close vetoes, and focus return retain their normal behavior.

Searchable application command menu. Renders nothing at all while closed. Uses the same shared
overlay infrastructure as `lr-dialog` (focus-trapping Tab, Escape dismissal, backdrop-click
dismissal, ref-counted document scroll lock).

Closing returns focus to the element that held it when the palette opened, including an opener the host re-shows only after the close.

Hotkeys share last-connected eligible ownership with `lr-app-rail` in the same window. Removing the
`hotkey` attribute disables the chord, and key-less browser autofill events are ignored. Non-ASCII
layout keys may match a single ASCII letter/digit chord through `event.code`; printed ASCII keys
remain authoritative. Existing palette behavior in editable content and for already-prevented events
is unchanged.

Valid string keywords still participate in search alongside the command's label, description, and
group. Matching is case-, accent- and Unicode-normalization-insensitive in the effective locale
(`cafe` finds "Café"). Unsafe keyword entries are skipped without invoking accessors, and selection returns the
original command object.

`commands` admits the first 10,000 input positions; invalid or duplicate records inside that prefix
do not extend the admission window. In the open dialog, `part="limit"` shows the localized
`commandPaletteInputLimit` notice when the original assignment lost entries. This is independent
of the search-result count and the virtual result window. Rebinding the retained snapshot
preserves the notice while refreshing live command records; a fresh input below the limit clears
it. Initial mounting and reconnecting are quiet. Later changed input loss is politely announced
while open; changes made while closed remain quiet, and the notice appears on the next opening.

**Properties:**

- `open: boolean = false` (reflected) — after the initial silent render, property and attribute
  writes use the same synchronous cancelable transaction as `openPalette()`/`close()`; a veto
  restores reflection and prevents query/active-row opening side effects
- `query: string = ''` — current search text. Set it before opening to prefill the input or while
  open to update the results. An accepted close clears it. Typing and the clear button emit a
  bubbling, composed `lr-query-change` with `detail.query`. Programmatic writes are silent, and
  the search field always shows the current value, including when an `lr-query-change` listener
  reverts it. A non-string write is treated as an empty query. The field turns spelling checks,
  autocorrection, capitalization and autocomplete off.
- `manualFilter: boolean = false` (attribute: `manual-filter`) — display the supplied commands
  in their original order regardless of the query. Listen for `lr-query-change` and assign
  `commands` when ranked results arrive. An empty array shows the empty state.
- `commands: readonly LyraCommand[] = []` (attribute: false) — `{ commandId, label, description?, group?,
href?, target?, rel?, shortcut?, keywords?: readonly string[], disabled?, icon?, onSelect? }`. The sequence is copied,
  bounded, and frozen while each command object's identity is retained for `onSelect`; create and
  reassign a new command array after sequence or row changes. `commandId` is a stable business identity and
  must be nonempty and unique; invalid rows are omitted and the first duplicate wins. Replacing or
  reordering the array preserves the active command by `commandId`. `icon` is an optional leading glyph (a `TemplateResult`,
  an emoji string, etc. — not restricted to a square icon) rendered in the `icon` part before the
  label; a command with no `icon` renders no `icon` part at all. Only text, a finite number, an
  element, or a Lit template/directive result read through own data properties renders; any other
  icon (a symbol, a proxy or accessor-backed template, a plain object) is ignored and the command
  renders without it. A runtime `keywords` value that is
  not an array is ignored, as are non-string members, without dropping otherwise-valid commands.
  Filtering is case-insensitive
  substring matching over `label` + `description` + `group` + `keywords` joined together (not
  fuzzy/subsequence), memoized per `commands` array identity — assign a new array, never mutate it
  in place (assigning the same mutated array is ignored). Consecutive commands sharing a `group` render one `[part='group']` heading, so pre-sort
  by group yourself. Assign a new array to update; mutating an array and assigning it again does not.
- `hotkey: string = 'mod+k'` — exact global activation chord parsed as `+`-separated parts; `mod`
  resolves to Cmd on Mac and Ctrl elsewhere. Detection prefers Client Hints, then falls back to
  the legacy platform string and reduced user-agent string rather than trusting
  `navigator.platform` alone. Repeats, composition keys, and extra modifiers do not match. A
  chord without a Ctrl, Cmd, Alt or `mod` modifier (`/`, `shift+?`) is ignored while focus is in a
  text input, textarea or contenteditable, so the character stays typeable; every chord is ignored
  while the palette is in a hidden or inert subtree. If several connected palettes use the same
  chord, the last connected palette owns it; activation is idempotently open rather than a toggle.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the localized dialog name.
  Omitting it reads back `null` and uses the localized `commandPaletteLabel` default; an
  explicitly empty value is used as-is. Whitespace alone uses the localized default. The search
  combobox also has its own name and announces its active listbox option.
- `loading: boolean = false` — with `manual-filter`, replaces the results with a localized busy
  status (`aria-busy` on the list) while the host fetches them. Takes priority over `error`.
- `error: boolean = false` — with `manual-filter`, replaces the results with a localized failure
  status and a `retry-button` that emits `lr-retry-request`.

**Methods:** `openPalette()` (after an accepted open, keeps any prefilled `query` and resets the
active row; no-op if already open),
`close()`, `show()`/`hide()` (aliases of `openPalette()`/`close('api')`, the surface every Lyra
overlay exposes), `registerCommand(command)` — queues an addition to `commands` and returns an
unregister function. Calls in the same turn are admitted together in a microtask; await
`updateComplete` after that turn before inspecting rendered commands. The disposer also cancels a
pending registration. Assign `commands` for an immediate bulk update; replacing it before a queued
batch flush supersedes that older batch.

**Keyboard:** ArrowUp/ArrowDown move between enabled options and stop at the ends. Home/End move
the search caret to the start/end of the query. When the caret is already at that boundary, the
key jumps to the first/last enabled option. PageUp/PageDown move by one visible page, stopping on
the farthest enabled option when the rest of the way is disabled, and scroll the active option
into view. Enter selects the keyboard-active command once per press. These keys
act only while the search field (or the dialog surface) has focus: Enter or Space on the focused
clear button clears the query instead of running a command.
Shift, Alt, Ctrl, and Meta chords, IME composition, and previously handled keys pass through.
Pointer hover highlights a row visually. Click selects the hovered row. A non-empty query announces its localized result
count through the shared polite announcement sink, which the palette mounts when it opens so the
first announcement is not lost; a query matching nothing announces
`commandPaletteEmpty`. Unchanged results and the initial render are silent.

**Events:** `lr-retry-request` (null detail) requests another attempt at the current manual query. Cancelable `lr-show` (`detail: null`) before opening; cancelable `lr-close-request`
with `{ reason: 'api' | 'escape' | 'backdrop' | 'select' }` before dismissal; non-cancelable
`lr-hide` with that same reason object once the close is accepted (the veto is
`lr-close-request`, so `lr-hide` is not cancelable here, unlike `lr-dialog`); non-cancelable
`lr-close` with that same reason object after closing; no-detail `lr-after-show` / `lr-after-hide`
once the palette has rendered open / closed (it has no transition to wait for); `lr-select`
(`detail: { command }`, fired before invoking the command’s `onSelect` and closing the palette);
non-cancelable `lr-query-change` (`detail: { query }`) when typing or the clear button changes the
search text, never for programmatic `query` writes.
A synchronous listener on `lr-select` can assign a new commands array to remove, replace or disable the command
or replace its `onSelect` callback. Any of those changes stops the pending action.
The host re-dispatches no-detail `focus`/`blur` events whenever the search input
gains or loses focus. The `focus`/`blur` bridge is
new in 10.0.0: native `focus`/`blur` neither
bubble nor cross the shadow boundary, so a host-level `el.addEventListener('focus', …)` previously
never fired at all. `lr-close` is not dialog-scoped: nesting this palette inside a consumer's own
`<lr-dialog>` means that dialog's `lr-close` listener also observes this event — see
`<lr-dialog>`'s `lr-close` section (in `overlays.md`) for the full list of emitters and the
target-filtering guard.

**Slots:** none.

**CSS parts:** `status` (loading or failure message), `retry-button` (manual-search retry), `backdrop`, `dialog` (the `role="dialog" aria-modal="true"` panel), `search` (the
input row), `input` (the `type="search"` field), `clear-button` (clears the search field,
replacing the native search-cancel glyph the component resets; rendered only while it has a
value), `list` (the `role="listbox"`), `group` (a group
heading), `command-group` (a labeled ARIA group of commands), `command` (a `role="option"` button, or a
native link when the command has a safe `href`),
`icon` (a command's leading icon glyph; only rendered when the command has one), `label`,
`description`, `shortcut`, `list-spacer` (the virtual result extent), `empty`, `limit` (original
command input-loss notice).

The palette dialog paints with the shared overlay-surface family, like `lr-dialog`:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-highest)`), `--lr-overlay-border`,
`--lr-overlay-radius`, and `--lr-overlay-shadow-modal` (default `var(--lr-shadow-xl)`).

**Themeable custom properties:** `--lr-command-palette-z-index` (default
`var(--lr-overlay-stack-index, var(--lr-layer-modal))`), `--lr-command-palette-offset-block-start`
(default `12vh` — how far down the viewport the dialog sits; a larger top safe-area inset wins, and
the backdrop is padded by the other safe-area insets), `--lr-command-palette-max-inline-size`
(default `var(--lr-size-48rem)`), `--lr-command-palette-max-block-size` (default `70vh`),
`--lr-command-palette-list-max-block-size` (default `50vh` — the scrolling result list), and
`--lr-command-palette-active-bg` (default `var(--lr-color-brand-quiet)` — the background of the
active, keyboard-highlighted command row). That last one is an inline `var()` fallback at the point
of use rather than a `:host` declaration, so it can be set on the element _or on any ancestor_:
`::part(command)[data-active='true']` is invalid CSS (Shadow Parts forbids an attribute selector
after `::part()`), so highlighting the active row previously required hijacking the library-wide
`--lr-color-brand-quiet` token and repainting everything else that read it. Unset, it falls back to
that token, so rendering is unchanged. `--lr-command-palette-search-padding` (default
`var(--lr-space-m)`) and `--lr-command-palette-search-gap` (default `var(--lr-space-s)`) size the
query row; `--lr-command-palette-search-min-height` (default `auto`) and
`--lr-command-palette-search-font-size` (default `inherit`) size the field itself. Point the height
at `--lr-form-control-height-s` (or any tier of that ladder) to match the palette's query field to a
themed search field elsewhere in the application. Unset, all four leave the row exactly as it
shipped.

**Additional API surface:**

- `part="command-group"` — A labeled ARIA group containing visible command options.
- `part="list-spacer"` — Virtual result extent inside the scrolling list.
- `--lr-command-palette-row-height` — Virtual command-row height. Default: `var(--lr-size-3rem)`.
  Its live resolved value drives the painted height, row transforms, keyboard-scroll coordinates,
  and result extent together.
- `--lr-command-palette-group-height` — Virtual group-heading height. Default:
  `var(--lr-size-2rem)`. Its live resolved value drives heading/row transforms and the result extent
  together.

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

## `lr-details`, `lr-accordion`, and `lr-accordion-item`

`lr-details` is a native-semantics disclosure panel; it mirrors `wa-details` / `sl-details`.
`lr-accordion` and `lr-accordion-item` mirror `wa-accordion` / `wa-accordion-item`: the group owns
mode, presentation, lifecycle events, and roving focus, while each item renders a heading button
and animated panel. The two components intentionally keep distinct vocabularies: accordion items
use `expanded`, `label`, and `expand()`/`collapse()`/`toggle()`, while `open`, `summary`, and
`show()`/`hide()` belong only to Details.

`lr-toggle` reports the direction and source of an accepted Details transition. A synchronous
DOM move keeps the pending toggle and after-event. Accordion
coordinates only its direct `lr-accordion-item` children; Details retains independent state and
optional grouping through a shared non-empty `name`.

**Breaking in 9.0.0:** an accordion coordinates direct `lr-accordion-item` children only. Direct
`lr-details` panels used to be accepted as well; they are not any more. A `lr-details` slotted into
an accordion today is ordinary content owning its own disclosure lifecycle — the group applies
neither its presentation, nor its single-panel invariant, nor its roving keyboard model, nor its
`lr-expand`/`lr-collapse` lifecycle to it, and `expandAll()`/`collapseAll()` skip it. Migrate both
the tag and its member vocabulary: `<lr-details summary="..." open>` becomes
`<lr-accordion-item label="..." expanded>`, and `show()`/`hide()` become
`expand()`/`collapse()`. `lr-details` on its own, outside an accordion, is unchanged.

**Accordion properties:**

- `mode: 'single' | 'single-collapsible' | 'multiple' = 'multiple'` (reflected). `multiple` allows
  any number of expanded items. `single` permits at most one and activating the expanded item is a
  no-op. `single-collapsible` permits at most one but allows zero. An unsupported value falls back
  to `multiple`, and an unsupported attribute value is rewritten to it.
- `iconPlacement: 'start' | 'end' = 'end'` (attribute `icon-placement`, reflected),
  `headingLevel: string = '3'` (attribute `heading-level`, reflected; `1`–`6` select that heading,
  `none` omits it, and every other value renders the documented h3 fallback), and
  `appearance: 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'` (reflected). The
  group applies all three to each direct `lr-accordion-item` whenever children or properties
  change. An unsupported `iconPlacement` or `appearance`, or removing either attribute, normalizes
  to its default (property and reflected attribute alike); removing `heading-level` restores `'3'`.
  Under forced colors the filled group keeps a `CanvasText` frame.

**Accordion-item properties:** `label: string = ''`, `expanded: boolean = false` (reflected),
`disabled: boolean = false` (reflected), plus the same `iconPlacement`, `headingLevel`, and
`appearance` properties listed above, with the same normalization; removing `label` restores the
empty default. **Removed in 9.0.0:** inherited Details members `open`,
`summary`, `name`, `size`, `show()`, and `hide()`; use the canonical accordion-item members or use
`lr-details` when the Details contract is required. Accordion expansion policy likewise has one
authority: migrate `multiple` to `mode="multiple"`, and `multiple="false"` to the intended
`mode="single"` or `mode="single-collapsible"` behavior.

**Details properties:** `open: boolean = false` (reflected), `disabled: boolean = false`
(reflected — blocks activation and sets `aria-disabled="true"`; its native summary uses
`tabindex="-1"` while disabled so sequential navigation matches a disabled accordion-item
trigger), `summary: string = ''`, `name: string = ''` (reflected — disclosures with the same
non-empty name in one document or shadow root are mutually exclusive; when an open peer vetoes its
`lr-hide`, the disclosure that would have joined it open closes instead),
`appearance: 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'` (reflected),
`iconPlacement: 'start' | 'end' = 'end'` (attribute `icon-placement`, reflected and logical),
`lazy: boolean = false` (reflected), and `size`. An unsupported `appearance`, `iconPlacement` or
`size`, or removing its attribute, normalizes to its default (property and reflected attribute
alike); removing `summary` or `name` restores the empty default. A host `aria-describedby` describes
the native summary and follows ids that appear or change later. A `lr-show`/`lr-hide` listener that
disconnects or moves the element abandons the transition: nothing commits and no later event fires.

`lazy` defers the panel body: until the panel first opens, the default slot is not rendered, so its
content is not assigned, laid out, painted or exposed to assistive technology, and components inside
it do not measure or draw. The first accepted open (a vetoed `lr-show` does not count) renders it,
and it stays rendered after closing. Nested lazy disclosures defer independently, so a page needs no
opened-state bookkeeping and no `lr-show` target guard:

```html
<lr-details lazy summary="Monthly breakdown">
  <lr-lite-chart type="bar"></lr-lite-chart>
</lr-details>
```

The light-DOM content still exists and its custom elements still upgrade; to avoid creating content
that is expensive to construct, add it from the first `lr-show` whose `event.target` is the panel
instead. A deferred body cannot be found with find-in-page until it has opened once; navigating to
a fragment inside it still opens the panel.

A host `aria-label`, when present, names the actual Details summary or accordion-item trigger;
it wins over summary/label content even when explicitly empty. When the host attribute is absent,
Details and accordion-item property/localized fallbacks keep their native name-from-content
behavior. An active accordion-item `label` slot contributes its normalized
accessibility-visible text as the trigger's explicit name; its rendered subtree is inert and hidden
from assistive technology so the trigger remains the sole action.

`size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (reflected, new
in 8.0.0) is the library's shared size ladder, so a disclosure scales with the controls around it
instead of being the one fixed-density element in a compact panel. Both spellings of every tier are
accepted — `s`/`small`, `m`/`medium`, `l`/`large` — so markup migrated from either upstream needs no
attribute rewrite. `m` is the default. The tier drives two custom properties (below) rather than any `::part()` rule, so a tier
the ladder doesn't cover is a two-line override rather than a fork.

**Methods:**

- Accordion: `expandAll()` expands every direct enabled item only in `multiple` mode;
  `collapseAll()` collapses every direct expanded item. Nested accordion items are never included.
- Accordion item: `expand(): Promise<void>`, `collapse(): Promise<void>`, and
  `toggle(): Promise<void>` initiate the corresponding transition and settle after its rendered
  motion. Disabled items are unchanged. `focus()` and the host's `click()` target the trigger, and
  `blur(): void` removes focus from it.
- Details: `show(): Promise<void>` expands and `hide(): Promise<void>` collapses. Each promise
  settles after its matching `lr-after-show` or `lr-after-hide`; a vetoed, disabled, or
  already-satisfied request resolves without changing state. Assigning `open` runs the same
  Details lifecycle. `show()` is a no-op while disabled; `hide()` can still close a disabled
  Details panel.
- Details summary: `focus(options?: FocusOptions): void` focuses the native summary and
  `blur(): void` removes focus from it. The summary remains programmatically focusable while
  disabled. `click(): void` activates the rendered summary through the disclosure lifecycle with
  `source: 'user'`. Disabled disclosures ignore activation.

**Events:**

- `lr-expand`, `lr-collapse`, `lr-toggle-request`, `lr-after-expand`, `lr-after-collapse` —
  accordion group lifecycle.
- `lr-show`, `lr-hide`, `lr-toggle`, `lr-after-show`, `lr-after-hide` — Details lifecycle only.

On the accordion, `lr-expand` and `lr-collapse` fire before a direct item changes, are cancelable,
and carry `detail: { item }`. **New in 10.0.0:** a cancelable `lr-toggle-request`
(`detail: { expanded, collapsed, item }`, `expanded` being the proposed state, as in every other `lr-toggle-request`) fires alongside the matching directional event for every
transition, including sibling auto-collapses in `single`/`single-collapsible` mode and
`collapseAll()`. It carries the direction in the detail rather than the event name — `collapsed:
true` is the closing direction — plus an `item` reference the single-panel siblings do not need (an accordion's toggling entity is one of several children, so the
event target alone cannot identify it). `preventDefault()` on **either** event vetoes the
transition — the two are a symmetric veto pair, not a primary and a notification. **Changed in 9.0.0:** `item` is now always a `LyraAccordionItem` —
it could previously also be a `LyraDetails`. The exported `LyraAccordionPanel` union that spelled
that has been removed; use `LyraAccordionItem`. An accepted transition finishes with the
non-cancelable
`lr-after-expand` or `lr-after-collapse`, carrying the same item. In `single` mode, activating the
already-expanded item is a no-op and emits no collapse lifecycle. Nested accordions own their own
triggers; an outer group does not close siblings or emit its own lifecycle for an inner item. Item
methods and group methods use this lifecycle too. When opening an item in a single mode, the previously expanded
sibling's cancelable collapse is consulted before the new panel changes state; vetoing it keeps the
old item open and cancels the new expansion, so the group never silently violates its one-item
invariant.

> **A nested `lr-accordion`'s events are not scoped to it — filter by target.** Every accordion
> event goes through the shared `emit()` helper with `bubbles: true, composed: true`, so an inner
> `<lr-accordion>` slotted inside an outer item sends its own `lr-expand`, `lr-collapse`,
> `lr-toggle-request`, `lr-after-expand` and `lr-after-collapse` straight through the outer group.
> A listener bound directly on the outer `<lr-accordion>` therefore also receives the inner
> group's — and their `detail.item` is an item of the inner group, so an outer handler that looks
> that item up among its own children finds nothing, or acts on a panel it does not own.
> Coordination itself is already scoped: an outer group never applies its single-panel invariant,
> roving keyboard model, or lifecycle to an inner group's items. It is only the listener that
> needs the guard, the same one `<lr-details>` and `<lr-dialog>` document for their own events:
>
> ```html
> <lr-accordion id="outer">
>   <lr-accordion-item label="Outer">
>     <lr-accordion>
>       <lr-accordion-item label="Inner">Inner content.</lr-accordion-item>
>     </lr-accordion>
>   </lr-accordion-item>
> </lr-accordion>
> <script type="module">
>   const outer = document.querySelector('#outer');
>   outer.addEventListener('lr-expand', (event) => {
>     if (event.target !== event.currentTarget) return; // a nested group expanded, not this one
>     // ...
>   });
> </script>
> ```

The Details events `lr-show` and `lr-hide` have no detail payload and are cancelable; preventing
either leaves the panel in its previous state. Accepted changes emit `lr-toggle` with
`detail: { expanded, source }` (`expanded` is the new state), then the non-cancelable
`lr-after-show` or `lr-after-hide` once rendering and motion settle. `source` is `user` for a
summary click or keyboard activation,
`programmatic` for `show()`, `hide()`, or assigning `open`, and `peer` when another Details with
the same non-empty `name` closes this one. The full orders are `lr-show` → `lr-toggle` →
`lr-after-show` and `lr-hide` → `lr-toggle` → `lr-after-hide`. Initially open markup emits
nothing, and an interrupted transition drops its stale after-event. The `animating` CSS custom
state is present only between an accepted state change and that settled boundary, and is cleared
when the element disconnects.

> **A nested `lr-details`' events are not scoped to it — filter by target.** Every Details event
> goes through the shared `emit()` helper with `bubbles: true, composed: true` hardcoded, with no
> exception for this component. A `<lr-details>` nested inside another `<lr-details>` (as ordinary
> slotted content, e.g. inside `header-actions` or the default panel) has its own
> `lr-show`/`lr-hide`/`lr-toggle`/`lr-after-show`/`lr-after-hide` bubble straight through the outer
> panel, so a listener bound directly on the outer `<lr-details>` also receives the inner one's
> events — an inner disclosure opening or closing looks identical to the outer one doing the same,
> the same failure mode `lr-dialog`'s `lr-close` carries and documents in its own section. Guard on
> the target:
>
> ```html
> <lr-details id="outer" summary="Outer">
>   Some outer content.
>   <lr-details id="inner" summary="Inner">Inner content.</lr-details>
> </lr-details>
> <script type="module">
>   const outer = document.querySelector('#outer');
>   outer.addEventListener('lr-toggle', (event) => {
>     if (event.target !== outer) return; // the inner details toggled, not this one
>     // ...
>   });
> </script>
> ```
>
> This is deliberate, not a bug to fix: non-bubbling Details events would be a breaking change, and
> `event.target`/`event.currentTarget` already give every listener exactly what it needs to tell the
> two apart.

**Keyboard:** each direct enabled accordion item contributes one heading button. Exactly one is in
the tab order; ArrowDown/ArrowUp move cyclically, horizontal arrows provide the same next/previous
movement and swap under RTL, and Home/End jump to the first/last enabled item. Disabled items are
skipped, as are items with `aria-disabled="true"` (any case); keys with Alt, Ctrl or Meta are left
to the browser. Enter and Space use the native button activation contract. Focus and key handling
stay inside the nearest nested accordion. Removing the focused item moves focus to its nearest
remaining enabled neighbour. Items that upgrade after the accordion (a lazily loaded item module)
are reconciled on upgrade: `single` mode keeps one expanded item and one tab stop. A listener that
removes an item during `expandAll()`/`collapseAll()` or a sibling auto-collapse leaves that item
untouched.

**Slots:** accordion has a default slot for direct items. Accordion item has default panel content,
`label`, and `icon`; `label` slot → `label` property → localized `"Details"` is the precedence
order. The label slot accepts rich visible markup, but its flattened subtree is inert and hidden
from assistive technology: do not place independent links, buttons, inputs, form state, or focus
targets there. The accordion-item `icon` slot follows the same flattened-tree inert and aria-hidden
visual contract, while the trigger button remains the sole action. A collapsed accordion item's
content is findable by browser find-in-page: once the collapse settles it sits behind
`hidden="until-found"`, and a find (or fragment link) into it expands the item through the group's
cancelable `lr-expand`/`lr-toggle-request`. Collapsing an item or a Details panel while focus is inside
its content moves focus to the trigger or summary. Details has `summary`,
`header-actions`, `expand-icon`, `collapse-icon`, plus default content. `header-actions` renders
extra controls (e.g. a trailing "add" button) as a sibling of the private native `<details>` in the
complete header row, so they stay rendered, visible, and hit-testable while the panel is collapsed
or disabled. Activating one never toggles the panel: a click whose
composed path crosses `[part~="header-actions"]` is exempted from disclosure activation. Its wrapper
is hidden and reclaims layout space whenever the slot is empty.

**CSS parts:** accordion exposes `base`. Accordion item exposes `accordion-item` on its
outer wrapper, plus `heading`, `button`, `label`, `icon`, `panel`, and `content`. Details
exposes `base` and `details` on the same outer container, plus `header`, `summary`, `icon`,
`header-actions`, and `content`. The native `<details>` is private; `content` is inside its
findable `hidden="until-found"` closed-state gate.
The Details icon wrapper also carries Shoelace's `summary-icon` alias, so either part name styles
the same node. `header-actions` is the wrapper around the `header-actions` slot.

An unsized disclosure follows its content, including inside an auto grid row and when nested.
A definite block size on the containing block (usually the parent) caps the panel: long content
scrolls inside `content`, while short
content stays natural instead of automatically filling an ordinary block parent. To fill that
parent, size the host explicitly, for example `<lr-details style="block-size: 100%" open>` inside
a container with a definite block size. A pixel-sized host or a host stretched into a grid/flex
allocation also fills its allocation, with the content scrollport below the summary.

This corrects the previous automatic percentage-height behavior, which could inflate unsized
panels by their siblings' height. Applications relying on short disclosures filling an ordinary
bounded parent should add the explicit host size. The private closed-state findability gate
(`hidden="until-found"`) and the open/close lifecycle (`show()`/`hide()`,
`lr-show`/`lr-toggle`/`lr-after-show`/`lr-hide`/`lr-after-hide`) are unaffected. When the
`header-actions` slot is empty, its wrapper is hidden from layout and the summary spans the full
header width; populated actions retain their independent responsive layout.

For rich independent actions, reserve a useful basis on `header-actions` so the complete action
group wraps onto another row before its checkbox label becomes too narrow. The header already
wraps; its summary belongs to a private native-details flex item, so setting `flex` on
`::part(summary)` does not control that item's allocation. This recipe uses public parts and
ordinary light-DOM layout:

```html
<style>
  lr-details.responsive-actions::part(header-actions) {
    flex: 1 1 12rem;
    min-inline-size: min(100%, 12rem);
    padding: var(--lr-space-xs);
    box-sizing: border-box;
  }
  .details-action-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  .details-action-group lr-checkbox { flex: 1 1 auto; min-inline-size: 0; }
</style>
<lr-details class="responsive-actions" summary="Settings">
  <span slot="header-actions" class="details-action-group">
    <lr-checkbox size="s">Show distribution details</lr-checkbox>
    <lr-badge>Live</lr-badge>
  </span>
  Distribution settings.
</lr-details>
```

Import the granular details, checkbox and badge registration entries. Adjust the `12rem` basis
for the actual labels. Logical sizing supports RTL and narrower allocations; the checkbox remains
independently focusable and operable when the summary is disabled.

The details summary and accordion item trigger receive the host's `aria-describedby`
references. Set `accessibleLabel` on Details to supply the summary name programmatically.
`--lr-accordion-radius` controls framed group corners and `--lr-accordion-item-font-size`
sets the item's base text size. The trigger minimum height follows the form-control size tier.

**Themeable custom properties:** accordion item exposes `--lr-accordion-item-spacing` (default
`var(--lr-form-control-padding-inline)`), `--lr-accordion-item-show-duration` and
`--lr-accordion-item-hide-duration` (both default `var(--lr-duration-base)`), and
`--lr-accordion-item-easing` (default `var(--lr-easing-standard)`). The mapped unprefixed names
`--spacing`, `--show-duration`, `--hide-duration`, and `--easing` remain accepted aliases and win
when set. Panel and icon transitions stop under `prefers-reduced-motion: reduce` in both
directions, custom durations included. The trigger
button's and panel content's padding can also be tuned independently of each other and of
`--lr-accordion-item-spacing`: `--lr-accordion-item-summary-padding-block` and
`--lr-accordion-item-summary-padding-inline` control the trigger button alone, and
`--lr-accordion-item-content-padding-block-end` and `--lr-accordion-item-content-padding-inline`
control the panel content alone. All four default to the same `--lr-accordion-item-spacing`
resolution, mirroring `lr-details`'s equivalent four hooks below. `--spacing` aliases the item
rhythm and remains the highest-precedence override, ahead of these four as well.

Accordion appearance paint is independently inheritable: `--lr-accordion-outlined-bg` (default
`var(--lr-color-surface)`) and `--lr-accordion-outlined-border-color` (default
`var(--lr-color-border-subtle)`); `--lr-accordion-filled-bg` (default
`var(--lr-color-surface-raised)`) and `--lr-accordion-filled-border-color` (default `transparent`);
and `--lr-accordion-filled-outlined-bg` (default `var(--lr-color-surface-raised)`) plus
`--lr-accordion-filled-outlined-border-color` (default `var(--lr-color-border-subtle)`). Direct item
surfaces have matching `--lr-accordion-item-outlined-bg`, `--lr-accordion-item-filled-bg`, and
`--lr-accordion-item-filled-outlined-bg` hooks with the same surface fallbacks. Item trigger paint
uses `--lr-accordion-item-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-accordion-item-button-active-bg` (default an active `color-mix(...)` of the hover fill, so a
retinted hover presses from that colour). Under forced colors a hovered or pressed trigger shows a
`Highlight` outline. These hooks are read as inline fallbacks rather than declared on the host, so an ancestor theme can set them.

Details exposes `--lr-details-font-size` (default
`var(--lr-form-control-font-size)`) — the text size of both the summary and the panel.
`--lr-details-spacing` (default `var(--lr-form-control-padding-inline)`) — the block rhythm: the
summary's block padding and the panel's trailing padding, kept equal so a stack of disclosures reads
evenly. Each `size` tier changes both private defaults from the shared ladder; a public value on an
ancestor or the element remains authoritative. Note that the spacing knob
deliberately reads the ladder's _inline_-padding value: a stacked panel wants generous block rhythm,
whereas the ladder's own block padding fits text inside a fixed control height. The summary's
minimum block size includes its padding and is the smaller of `--lr-icon-button-size` and
`--lr-form-control-height`, with a floor of 24 CSS pixels. Taller content can grow the summary.
The summary's and the panel content's padding can also be tuned
independently of each other and of `--lr-details-spacing`: `--lr-details-summary-padding-block` and
`--lr-details-summary-padding-inline` control the summary alone, and
`--lr-details-content-padding-block-end` and `--lr-details-content-padding-inline` control the
panel content alone. All four default to the same `--lr-details-spacing` resolution described
above, mirroring how `--lr-details-gap`/`--lr-details-radius` (below) are already independent of
the spacing knob. `--spacing` aliases the Details rhythm and remains the highest-precedence
override, ahead of these four as well. `--show-duration` and
`--hide-duration` (both default `var(--lr-duration-base)`) tune its icon transitions. Motion stops
under `prefers-reduced-motion`, so the `lr-after-*` events still settle promptly in that branch.
`--lr-details-gap` (default `var(--lr-space-s)`) independently controls the summary content/icon
gap, and `--lr-details-radius` (default `var(--lr-radius-container)`) controls the surface corners.
`--lr-details-summary-radius` defaults to the surface radius and applies to all four summary
corners in both open and closed states. These properties inherit from ancestors and remain
independent of the `size` density ladder.
Summary type and height: `--lr-details-summary-font-weight` (default
`var(--lr-font-weight-semibold)`), `--lr-details-summary-color` (default `var(--lr-color-text)`),
`--lr-details-summary-font-size` (default `inherit`, so it follows `--lr-details-font-size`) and
`--lr-details-summary-min-block-size` (default `min(var(--lr-icon-button-size),
var(--lr-form-control-height))`). The 24px pointer-target minimum still wraps the min-block-size
hook, so a smaller value is clamped to it. `lr-accordion-item` takes the same four as
`--lr-accordion-item-summary-font-weight`, `--lr-accordion-item-summary-color` (default
`inherit`), `--lr-accordion-item-summary-font-size` and `--lr-accordion-item-summary-min-block-size`.
Details surface paint uses `--lr-details-outlined-bg` / `--lr-details-outlined-border-color`,
`--lr-details-filled-bg` / `--lr-details-filled-border-color`, and
`--lr-details-filled-outlined-bg` / `--lr-details-filled-outlined-border-color`; their defaults are
respectively the existing surface/border, brand-quiet/transparent, and brand-quiet/border values.
Summary interaction paint uses `--lr-details-summary-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-details-summary-active-bg` (default the existing active
`color-mix(...)`); `--lr-details-summary-hover-color` (default `var(--lr-details-summary-color)`)
recolors the summary text while hovered or pressed. All eight are inheritable inline-fallback hooks, so they isolate one disclosure
theme without requiring shared-token changes or shadow-part selectors.
`lr-details` also takes `--lr-details-icon-color` (default `inherit`, so the icon follows the summary
text including its hover colour) and `--lr-details-icon-size` (default `var(--lr-size-1rem)`, the
built-in chevron only; a slotted `expand-icon`/`collapse-icon` keeps its own size).

```html
<lr-details summary="Advanced options">Panel content</lr-details>
<script type="module">
  const panel = document.querySelector("lr-details");
  let ready = false;
  // Cancelable: veto the open until some precondition is met.
  panel.addEventListener("lr-show", (e) => {
    if (!ready) e.preventDefault();
  });
  panel.addEventListener("lr-after-show", () =>
    panel.querySelector("input")?.focus()
  );
  ready = true;
  await panel.show();
</script>
```

```html
<lr-accordion
  mode="single-collapsible"
  icon-placement="start"
  heading-level="2"
>
  <lr-accordion-item label="Account" expanded
    >Profile settings</lr-accordion-item
  >
  <lr-accordion-item>
    <strong slot="label">Notifications</strong>
    Notification settings
  </lr-accordion-item>
</lr-accordion>
<script type="module">
  const accordion = document.querySelector("lr-accordion");
  accordion.addEventListener("lr-expand", (event) => {
    if (event.detail.item.disabled) event.preventDefault();
  });
</script>
```

## `lr-breadcrumb` and `lr-breadcrumb-item`

The `lr-breadcrumb-item` styling hooks include `--lr-breadcrumb-item-separator-gap`, `--lr-breadcrumb-item-separator-color`, `--lr-breadcrumb-item-hover-color`.

The `lr-breadcrumb` styling hooks include `--lr-breadcrumb-gap` (default `var(--lr-space-xs)`, the
gap between items).

Responsive navigation trail primitives.

**`lr-breadcrumb` properties:** `label?: string` names the trail; omitting it reads back `undefined`
and, like a blank or whitespace-only value, falls back to the localized `"Breadcrumb"`.
`accessibleLabel: string | null = null` (attribute **`aria-label`**) overrides both; unlike `label`,
an explicitly empty value stays empty, unless a non-empty host `aria-label` attribute is present. The
shadow-root `<nav>` landmark never inherits a host attribute on its own, so the value is copied onto
it. **Fixed in 9.0.0:** the property used to be declared but never read — only the literal host
`aria-label` attribute reached the landmark, so `el.accessibleLabel = 'Docs trail'` type-checked and
did nothing. Both spellings now work, with an authored host attribute still winning (including an
explicitly empty `aria-label=""`, which stays empty rather than falling back). A host
`aria-describedby` is projected onto the same `<nav>`.

**`lr-breadcrumb-item` properties:** `href: string = ''` (URL-sanitized; an unsafe scheme renders the
non-link form; assigning `undefined` clears it and reads back as the canonical `''`),
`target?: LyraBreadcrumbItemTarget`, and `current: boolean = false` (reflected — renders a
`<span aria-current="page">` instead of an `<a>`, even when `href` is set). A target derives
the mandatory `noopener noreferrer` floor. `rel: string = 'noreferrer noopener'` is independently
settable: author tokens are preserved, `opener` is stripped, and any target force-adds the floor. Each item
sets `role="listitem"` on itself. A non-current item without `href` renders a native button. A host
`aria-label` is forwarded to either non-current native owner by attribute presence, including an
explicitly empty value; when absent, the default slot supplies its name.

**`lr-breadcrumb-item` methods:** `focus(options?: FocusOptions): void` moves focus to the internal
link or button, or to the programmatically focusable current-page label; a call before the first
render is applied once it renders. `click(): void` activates the internal native link or button. It
is a no-op for the current-page label and before the item is connected. `blur(): void` removes
focus from the internal link or button.

Changing `href` or `current` while that native owner has focus transfers focus across the link,
button, and programmatically focusable current-page label. External focus is preserved.

**Slots:** breadcrumb's default slot takes `lr-breadcrumb-item` children, including items a
composite forwards through its own `<slot>`, and its `separator` slot is copied to every item
without an item-level override; a copy removed from its item is restored. Both breadcrumb and item `separator` slots are
decorative-only: their rendered content is inert and hidden from assistive technology, so it must not
provide interactive behavior, a focus target, or form state. Generated shared copies omit identifiers,
ID-reference relationships, form associations, and submission attributes. Source text, attributes,
and compatible subtrees update live; identity-compatible clone nodes are patched in place instead of
being disconnected and recreated. An item-level separator takes precedence when added, and the
shared separator returns when the override is removed. The first visible item in the default
slot never renders a leading separator, including after an item moves between trails. An item's default slot is
its label; `start`/`prefix` and `end`/`suffix` are the two upstream adornment vocabularies, and
`separator` overrides the `/` fallback.

**CSS parts:** breadcrumb `base` and `breadcrumb` are aliases on the same `<nav>`; `list` is the
`role="list"` flex row wrapping the slotted items; item `base` (the `<a>`, `<button>`, or current
`<span>`), `label`,
`separator`, and the alias pairs `start`/`prefix` and `end`/`suffix`.
Interactive link/button bases retain a 24px minimum target in both axes even with empty content;
the inert current-page label remains content-sized.

**Themeable custom properties:** `--lr-breadcrumb-current-font-weight` (default `var(--lr-font-weight-semibold)`;
`inherit` matches the siblings) — font weight of the current-page item. `--lr-breadcrumb-current-color` (default
`var(--lr-color-text-quiet)`) — text color of the current-page item (`current`/`aria-current="page"`).
It is an inline `var()` fallback at the point of use rather than a `:host` declaration, so it can be
set on the item, on `<lr-breadcrumb>`, or on any ancestor above the trail:
`::part(base)[aria-current='page']` is invalid CSS (Shadow Parts forbids an attribute selector after
`::part()`), so tinting the current item previously meant overriding the library-wide
`--lr-color-text-quiet` token and repainting everything else that read it. Unset, it falls back to
that token.
`--lr-breadcrumb-item-active-bg` independently themes a non-current link/button's pressed fill;
unset, it retains the former transparent active mix. `--lr-breadcrumb-item-color` (default
`var(--lr-color-text)`) colours a non-current link or button; an item keeps an authored `role` and
gets `role="listitem"` only when none is set.

**Additional API surface:**

- `part="separator"` — Decorative separator shown before non-first items.

## `lr-dashboard-grid`

Read `omittedCells` after assigning `layout` for the number of input positions beyond the 1,000-position limit.

Responsive, keyboard-accessible controlled widget grid. It positions layout entries and emits
move, resize, collision, and layout-change requests; the host owns persistence and applies updates.

If every layout cell has authored `[cell-id]` content, use
`components/layout/dashboard-grid/dashboard-grid-register.js`. It registers the grid and empty
state; import `lr-widget.js` and `lr-widget-renderer.js` too when default cells can be created.
The default entry registers that widget stack the first time the grid creates a default cell.

Pointer move and resize gestures measure the rendered column/row pitch, including the gutter, so
movement by four painted tracks proposes four logical columns in either LTR or RTL. Row-height and
gap overrides also govern vertical pointer snapping. The component continues to emit controlled
layout proposals; the caller accepts them by assigning `layout`.
Resizable cells reserve space below their content for the handle, so a custom widget
can put controls in its own trailing corner.

**Properties:** `layout: readonly LyraDashboardCell[] = []` (attribute: false, never mutated by the component),
`columns: number = 12`, `rowHeight: number | string = 80` (attribute `row-height`; also the row
snap pitch), `gap: number | string = 8` (both axes), `collision: 'reject' | 'push' | 'overlap' =
'reject'`, `cellsDraggable: boolean = false` (attribute `cells-draggable` — pointer drag plus
Ctrl/Cmd+Arrow), `cellsResizable: boolean = false` (attribute `cells-resizable` — the resize handle
plus Ctrl/Cmd+Shift+Arrow; both use the visual arrow direction, so under `dir="rtl"` ArrowLeft widens a cell and ArrowRight narrows it; a chord that adds Alt/Option is left to screen readers and the OS), `readonly: boolean = false` (reflected — disables every gesture
grid-wide), `accessibleLabel: string | null = null` (attribute `aria-label`, falls back to a
localized grid name, including for whitespace alone; an explicitly empty value leaves the region
unnamed), `omittedCells: number` (read-only — input positions beyond the 1,000-position `layout`
limit on the latest assignment). `rowHeight` and `gap` take a number of pixels or a CSS length (`px`, `rem`,
`em`, `vw`, `vh`), resolved to pixels when the grid renders — `rem` against the document root, `em`
against the grid; a numeric attribute value parses to a number, and an unresolvable value falls back
to the default.

**Events:** `lr-cell-move` (`detail: { cellId, position, previous }`), `lr-cell-resize`
(`detail: { cellId, size, previous }`), `lr-collision`
(`detail: { cellId, collidedCellIds, policy, accepted }`),
`lr-layout-change` (`detail: { layout }`, the full proposed layout after an accepted change).
The collection-bearing collision and layout-change details are detached and recursively frozen;
listeners apply changes by creating and assigning a new layout.
Rejected-collision feedback is appended immediately to the shared light-DOM polite announcement
sink. Accepted move/resize success is appended only after a later controlled `layout` assignment
contains the requested target geometry; ignoring a request never announces a change that did not
happen. All feedback remains silent while the grid or a composed ancestor is excluded from the
accessibility tree.
**Slots:** `cell-{cellId}`. **CSS parts:** `base`, `cell`, `empty`, `resize-handle`, `live-region` (an
`aria-hidden` shadow mirror of the latest spoken message). A host `aria-describedby` is projected onto the `base` region.

`layout` is normalized into an immutable snapshot before rendering; assigning the same array again is
ignored (assign a new array after changes), and a new array with unchanged cell geometry keeps a drag
or resize in progress. Reads are bounded to the first 1,000 positions; foreign-realm arrays are accepted; malformed records, hostile accessors, and later
duplicate cell IDs are skipped without discarding valid neighbors. Geometry and min/max constraints
are finite and consistent, and neither the returned array nor its cells alias caller-owned objects.
Each admitted `cell.widget` is also copied immediately through the canonical bounded widget-document
factory: its node records, child arrays, and prop records are frozen without cloning opaque prop or
payload leaves. A hostile or malformed widget is omitted while its otherwise-valid cell remains.
Direct light-DOM children with `cell-id` remain the authored source of truth across insertion,
removal, cell-ID retargeting, reconnect, and document adoption. The first authored child for a cell
ID wins; when it disappears, the default cell is restored without mistaking a forged marker
attribute for a library-owned node.

The default content assigns a version-two document created from `cell.widget` to
`<lr-widget-renderer>.document`; it never uses the legacy `tree` input. Pointer gestures admit only
the primary button/pointer and ignore controls, links, labels, editable content, and interactive
roles in the composed path; the press still propagates, so an open dropdown or popover light-dismisses.
Only one drag or resize gesture runs at a time. Keyboard resizing follows the visual arrow direction
(under RTL, ArrowLeft widens), while pointer resizing uses the logical inline-end handle.

In the narrow stacked layout, a cell that currently owns a resize handle keeps at least the shared
interactive-action block-size (`--lr-icon-button-size`). The handle is absolutely positioned and
cannot contribute intrinsic size itself; the state-aware floor prevents it from overlapping the
preceding cell or gap while short cells without a handle (a `readonly` grid, or a cell's own
`locked`) retain content-derived sizing.
Host, grid, cell, and direct slotted-content boundaries also permit intrinsic inline shrinkage and
inherit `overflow-wrap: break-word`, so an unbroken consumer-authored text run cannot widen a 320px
stack, while consumer flex, grid and table content keeps its own min-content size. This does not seize overflow from child-owned widgets: custom content can still declare
`overflow: auto` and `white-space: nowrap` to retain a contained internal scrollport.

**Themeable custom properties:** `--lr-dashboard-grid-columns`, `--lr-dashboard-grid-row-height`,
and `--lr-dashboard-grid-gap` back the CSS Grid's `grid-template-columns`/`grid-auto-rows`/`gap`.
They are real cascade-authoritative public hooks: the `columns`/`rowHeight`/`gap` properties supply
private computed fallbacks rather than overwriting these public variables inline.
`--lr-dashboard-grid-cell-hover-outline-color`
(default `var(--lr-color-border-strong)`) retints the hover outline on draggable cells. Set it to `transparent` to hide that outline.
The resize handle has a visible corner grip at rest. Set `--lr-dashboard-grid-resize-handle-color`
to change its color from the default `var(--lr-color-border-strong)`. An empty `columns`
attribute restores 12 columns.

**Additional API surface:**

- `LyraDashboardCell`, `LyraDashboardCollisionPolicy`, and
  `LyraDashboardPlacementResult` — readonly public authoring/result types.
- `resolveLyraDashboardPlacement(layout, candidateCellId, requested, columns, policy)` — the only public
  runtime layout utility. It returns an immutable normalized result; collision indexing,
  clamping, sorting, and push-cascade helpers are intentionally implementation-private. An
  unreadable `requested` (null, a throwing accessor, a revoked proxy) returns `accepted: false`
  instead of throwing, and a `push` whose displaced cells cannot all settle overlap-free within the
  safe integer range is rejected rather than returning an overlapping layout.
- `LyraDashboardCellMoveDetail`, `LyraDashboardCellResizeDetail`,
  `LyraDashboardCollisionDetail`, and `LyraDashboardLayoutChangeDetail` — readonly event-detail
  interfaces used by `LyraDashboardGridEventMap`.
- `--lr-dashboard-grid-collision-outline-color` — Outline color of a cell whose current drag/resize preview collides with another cell. Default: `var(--lr-color-danger)`.
- `--lr-dashboard-grid-interaction-shadow` — Box shadow applied during a cell drag or resize. Default: `var(--lr-shadow-m)`.
- `--lr-dashboard-grid-resize-handle-hover-bg` — Background of `resize-handle` on hover, also mixed deeper for its pressed state. Default: `var(--lr-color-brand-quiet)`.
- `--lr-dashboard-grid-resize-handle-hit-area` — Size of the square `resize-handle` pointer target over a cell's trailing/bottom corner. Default: `24px` (the WCAG 2.5.8 minimum, so a widget's own corner controls stay reachable); coarse or hover-less pointers use at least `--lr-icon-button-size`.

## `lr-drilldown-panel`

Controlled navigation shell from a chart or table datum to related evidence, documents, entities,
or agent runs. It renders a breadcrumb path and delegates the effective category to existing
source-card, document-preview, and entity-card primitives.

**Properties:**

- `path: readonly LyraDrilldownNode[] = []` (attribute: false) — host-owned breadcrumb trail. Each
  node uses `nodeId` and may carry readonly `evidence`, `documents`, and `entities` collections.
  Evidence records use `evidenceId`, documents use `documentId`, and entities use `entityId`.
  When any update (a path change, a category switch, a removed `runs` slot, a shrinking page)
  removes or disables the focused control, focus moves once the composed children have settled: to
  the current crumb for the breadcrumb, the active tab for the tab strip, else the first focusable
  control in the content, else the panel itself. Focus a listener already moved outside the panel is
  left alone. A revoked proxy anywhere in the path reads as an empty collection.
- `activeCategory: LyraDrilldownCategory | '' = ''` (attribute `active-category`, reflected) —
  controlled category authority. Empty or unavailable values resolve to the first populated
  category without mutating the property; an unknown value is stored as `''` and a present attribute
  is rewritten to `''`. A tab interaction emits a change request; the host
  accepts it by assigning `event.detail.category`.
- `types: readonly LyraNodeTypeStyle[] = []` (attribute: false) — shared node-type badge styles
  forwarded to composed entity cards. The shape is structurally identical to the graph/entity
  node-style vocabulary.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the nested tab group or
  sole category region. `null` leaves a tab strip unnamed and falls back to the sole category
  label; an explicit empty string is preserved. A non-empty host `aria-label` attribute wins over an
  empty property.
- `communityLabel: string = ''` (attribute `community-label`) and
  `withoutFocusButton: boolean = false` (attribute `without-focus-button`) — forwarded to active
  entity cards; `without-focus-button` hides each card's built-in focus action.

Structured inputs cross a realm-neutral schema boundary. The component clones and freezes all
accepted records, nested arrays, and entity property maps; ignores accessors, malformed records,
whitespace-unstable identities, and later duplicate IDs; and bounds the retained model to 256 path
nodes, 1,000 records per category, 256 type styles, and 128 entity properties. A localized range
under `limit` truthfully reports source input omitted by a ceiling; a path whose bounded tail holds
no valid node renders the empty state and announces no range.

The host's `strings` overrides are forwarded to the composed breadcrumb, tab group, source cards,
document previews and entity cards, so one `.strings` assignment reaches their messages too.

Only the effective category's child components are mounted, and each child's module (source card,
document preview, entity card) loads the first time its category renders, so a drilldown that never
shows one never fetches it. Each category is paged eight records
at a time, with a localized `start–end of total` summary and Previous/Next controls; a page change
announces the new range politely, and the pressed button hands focus to its partner when it disables
itself on the first or last page. Consequently an
active document category owns at most eight simultaneous `lr-document-preview` lifecycles (and at
most eight of that viewer's individually byte-capped text resources); hidden categories own no
preview fetches. Paging, path replacement, category changes, and disconnect remove obsolete
previews, which abort their owner-realm requests. The embedded tab group uses manual activation so
arrowing across tabs does not request expensive categories until Enter/Space commits.

**Events:**

- `lr-drilldown-navigate` — frozen `{ nodeId, index }`; a request only, never a `path` mutation.
- `lr-drilldown-category-change` — frozen `{ nodeId, category, previousCategory }`; a controlled
  request only.
- `lr-drilldown-evidence-expand`, `lr-drilldown-evidence-open`,
  `lr-drilldown-document-download`, `lr-drilldown-document-render-error`,
  `lr-drilldown-document-highlight-activate`, and `lr-drilldown-entity-activate` — correlated
  wrapper events carrying the current `nodeId` and the relevant `evidenceId`, `documentId`, or
  `entityId`. The document-highlight wrapper carries `{ nodeId, documentId, highlightId }`,
  preserving the preview event's domain-specific highlight identity. Raw events from owned source
  cards, previews, entity cards, and tabs (including the tab group's cancelable
  `lr-tab-group-select-request`, so an ancestor cannot veto a category request) are contained;
  events from consumer-owned `runs` slot content continue bubbling normally.

`--lr-drilldown-panel-gap` controls spacing between the breadcrumb and content (default `var(--lr-space-m)`).
`--lr-drilldown-panel-category-gap` spaces category entries (default `var(--lr-space-s)`).
`--lr-drilldown-panel-pagination-gap` spaces the page controls (default `var(--lr-space-xs)`).

**Slots:** `runs`. **CSS parts:** `base`, `breadcrumb`, `breadcrumb-item`, `breadcrumb-button`,
`tabs`, `category`, `content`, `evidence-item`, `document-item`, `entity-item`, `pagination`,
`pagination-summary`, `previous-button`, `next-button`, `limit`, `empty`.

**9.0 migration:** the generic `Drilldown*` authoring types are now `LyraDrilldown*`. Replace node
`id` with `nodeId`, evidence `id` with `evidenceId`, document `id` with `documentId`, entity `id`
with `entityId`, and read `lr-drilldown-navigate.detail.nodeId`. Hidden category DOM is no longer
eagerly present; query the source data or accept `lr-drilldown-category-change` before accessing
that category's composed children.

## `lr-filter-bar`

A checkbox-menu trigger reserves space for the field name. Long selection summaries ellipsize in the remaining space.

Set `.strings` on the host to override messages in its composed fields as well as its own controls,
including the active-filter chips, their chip group and the loading spinner.

Dashboard filter row that composes Lyra inputs and removable chips, with reset and loading states.

Choice option entries must expose string `value` and `label` data fields; malformed entries are
omitted independently, while supplied empty strings remain valid. A custom definition requires its
adapter and a callable `render`; a rejected definition does not reserve its filter ID. Valid
siblings remain available. Exceptions thrown by an admitted trusted renderer still propagate. A
chip-only definition requires neither options nor an adapter — a stable filter ID and a label are
the whole schema, since a malformed `formatValue`/`isEmpty` still has a correct fallback and so is
guarded where it is used rather than rejected outright.

**Registration.** `components/lr-filter-bar.js` (the default entry) registers `<lr-button>` and `<lr-chip>`/`<lr-chip-group>` up front
and each filter type's control — `<lr-select>`, `<lr-combobox>`, `<lr-dropdown>` +
`<lr-dropdown-item>` (the `'checkbox-menu'` branch), `<lr-date-input>`, `<lr-input>` — plus
`<lr-spinner>` (the `loading` status) the first time a bar renders it, so a bar that only declares
`'select'`/`'text'` filters never loads `<lr-combobox>` or `<lr-date-input>`. The control upgrades
in place once its module resolves, and `updateComplete` waits for every registration the render
started. The `components/layout` family barrel registers all of them up front. A consumer that
needs every control defined synchronously, or wants no deferred imports in its graph, can import
`components/layout/filter-bar/filter-bar-register.js` instead, which registers `<lr-filter-bar>`
and nothing else, then import each composed control's own registration entry for
the filter `type`s actually declared:

| Filter `type` | Registration entry |
| --- | --- |
| `'select'` | `components/lr-select.js` |
| `'combobox'` | `components/lr-combobox.js` |
| `'checkbox-menu'` | `components/lr-dropdown.js` **and** `components/lr-dropdown-item.js` |
| `'date'` / `'date-range'` | `components/lr-date-input.js` |
| `'text'` | `components/lr-input.js` |
| `'chip'` | none — renders no control |

Two more are unconditional regardless of which filter `type`s are declared: `<lr-button>` renders
the reset action on every bar, and `<lr-chip>`/`<lr-chip-group>` render the active-filter row
whenever any filter has a value (further gated by `activeFiltersDisplay`, but never provably absent
for a generic bar) — `components/lr-button.js` and `components/lr-chip.js` +
`components/lr-chip-group.js`. `<lr-spinner>`
(`components/lr-spinner.js`) is the one built-in dependency the lean entry omits even
though every bar could use it: `loading` is a plain boolean any consumer can leave unset entirely,
unlike a filter `type`, which `filters` always names outright — import it too if the bar ever sets
`loading`. A filter definition whose `type` has no matching import above renders no usable control
until something else registers it, the same trade `icon-button-register.js` documents for
`<lr-icon-button>`'s own `icon`/`src` attribute.

**Properties:**

- `filters: readonly LyraFilterBarFilterDefinition[] = []` (attribute: false) — filter schema in
  render order. Every definition carries a nonempty, whitespace-stable, unique `filterId` and a
  `label` that is a non-blank string; invalid definitions (including a missing, non-string, or
  blank `label`) and later duplicate filter IDs are ignored deterministically. The first 10,000
  definitions and nested collection entries are detached and deeply frozen at assignment; the
  optional Lit `icon` payload retains its rendering identity. Create and reassign a new array after
  changes; reassigning the same array is ignored, so a parent re-render keeps a pending debounced edit. Writing `null` or `undefined` clears the schema; reads remain the canonical non-null
  empty array. Definitions and options are copied from their own enumerable data properties even
  when they are class instances; one whose prototype cannot be read (a revoked or trapping Proxy)
  is omitted. A declared `defaultValue` is normalized like `value`, so a foreign default (`{}`,
  `[123]`) reads as unset instead of keeping Reset enabled with nothing to restore.
- `value: LyraFilterBarValue = {}` (attribute: false) — sparse current values keyed by `filterId`.
  Cleared fields are omitted. Reads, writes, event details, and string-array fields are immutable
  snapshots rather than references to caller-owned data, capped at 10,000 record keys and 10,000
  entries per string-array field. Create and reassign a new record after changes (the same record is
  ignored). Writing `null` or
  `undefined` clears the value and discards every pending debounced draft; reads remain the canonical non-null empty record. Built-in controls
  use strings/string arrays; if an untyped boundary supplies a boolean, `false` is canonical empty
  and omitted while `true` remains set. Custom controls instead use their adapter's `isEmpty` or
  `clearValue` contract, so either boolean can be meaningful in a custom domain. A write that
  changes a filter's committed value discards that filter's pending debounced draft (a draft whose
  filter the write leaves unchanged still commits), and every composed select, combobox and date
  input re-syncs to the committed value, so an edit the host rejects by writing the previous value
  back in its `lr-input` listener does not stay on screen.
- `label: string = ''` — accessible-name fallback for the internal `role="group"`. A host
  `aria-label` wins by attribute presence, including an explicitly empty value.
- `disabled: boolean = false` (reflected) — disables every filter control and reset action.
- `loading: boolean = false` (reflected) — shows the status spinner and disables reset while leaving
  filters editable.
- `hasActiveFilters: boolean` (read-only) — whether any configured filter currently has a value,
  including one sitting at its own declared `defaultValue`. Chip visibility is independent.
- `hasChangedFilters: boolean` (read-only) — whether any filter's value differs from its own
  declared `defaultValue`, using the same equality `activeFiltersDisplay: 'changed'` filters its
  chip row on: a `readonly string[]` default compares positionally, everything else compares with
  `Object.is`. This is the counterpart to `hasActiveFilters`, not a synonym — a bar whose filters
  were all declared with non-empty defaults and never touched reads `hasActiveFilters === true` and
  `hasChangedFilters === false`, because a bar whose defaults narrow the view on load has not been
  narrowed by the user. A filter with no declared `defaultValue` counts as changed the moment it
  holds any value at all (there is nothing for it to still equal), and clearing a filter that *does*
  declare one counts as changed too, since `reset()` would restore it — which is the one case where
  this getter and the `'changed'` chip row differ, the row's entries being non-empty by
  construction. Always live, never cached.
- `invalidFilterIds: readonly string[]` (read-only) — immutable ids of required filters whose
  values are unset.
- `activeFiltersDisplay: 'all' | 'changed' | 'hidden' = 'all'` (reflected, attribute
  `active-filters-display`) — which currently-active filters render as removable chips in the row
  below the fields. `'all'` (the default) shows one chip per non-empty filter, including one sitting at its own `defaultValue`.
  `'changed'` shows a chip only for a filter whose value differs from its own `defaultValue` — so a
  bar whose defaults narrow the view on load does not claim the user narrowed it — and a filter with
  no declared `defaultValue` counts as changed as soon as it has any value at all. `'hidden'` never
  renders the row. Array values compare against `defaultValue` positionally (same length, same entry
  at each index), matching this component's only other array-equality precedent (a custom adapter's
  own `clearValue` comparison); a `'date-range'` value is a single composed string, so it compares
  like any other string. Removing a chip always clears that filter, unaffected by this property.
  Reset is enabled whenever `hasChangedFilters` is true and the bar is neither disabled nor loading.
  In `'all'` and `'hidden'` modes, active filters also enable Reset when they match their defaults.
  Clearing a defaulted filter makes Reset available even with an empty chip row.
  When Reset disables itself, keyboard focus moves to the first available control or to the bar
  if no control remains. Any other update that removes or disables the focused part (a chip hidden
  by this property or cleared by a `value` write, a control whose filter left `filters`, every
  control under `disabled`) moves focus to the chip now at the same position, else the first
  available control, else the bar's group surface; focus outside the bar is never moved. A foreign
  value normalizes to `'all'` (rewriting the reflected attribute), and removing the attribute
  restores `'all'`.

The composed reset action uses `lr-button`'s default `m` size tier, matching the default rendered
height of adjacent select, combobox, input, and date fields instead of introducing a shorter action
inside the same controls row.
The host, root, controls, active-filter row, composed chip group, and chips all zero nested flex
auto minima and cap themselves to the allocated inline size. A single unbroken localized active
value therefore stays inside a 320px LTR or RTL bar, with the chip's own label ellipsis retaining
overflow ownership rather than widening the page.

Each edit exposes one filter-bar `lr-input` carrying a detached, deeply frozen snapshot of the
complete value object, plus the `filterId` that changed and (new in 12.0.0) `appliedPreset` — see
"Date-range quick ranges" below. A built-in or
custom control's own `lr-input`/`lr-change` aliases stay inside the wrapper so their incompatible
detail shapes cannot escape as duplicate bar events; native-style `input`/`change` events from the
composed controls continue bubbling normally. Picker requests, popup lifecycle events and
selection diagnostics from internal controls stay inside the bar. Controls supplied through the
`end` slot keep their own event contracts.

**Methods:** `checkValidity(): boolean` returns whether every required filter is set without
revealing errors; `reportValidity(): boolean` returns the same state and reveals every current
required-field error; `reset(): void` restores each definition's `defaultValue` (or unsets it),
unless the bar is disabled.

**Events:** `lr-input`, `lr-reset`, `lr-validity-change`.

**Slots:** `end` — extra host-supplied controls (for example, a "Save search" or "Export"
action) rendered inside `controls`, next to the reset button. Hidden and claiming no layout
space while nothing is slotted.

**CSS parts:** `base`, `controls`, `field`, `field-<filterId>`, `end`, `filter-control`,
`filter-control-label`, `filter-control-label-group`, `filter-control-field`,
`filter-control-input`, `filter-control-start`, `filter-control-end`, `filter-control-listbox`,
`filter-control-option`, `filter-control-tags`, `filter-control-tag`, `filter-control-tag-overflow`,
`filter-control-tag-label`, `filter-control-tag-remove-button`,
`filter-control-tag-remove-button-base`, `filter-control-clear-button`,
`filter-control-expand-button`, `filter-control-expand-icon`, `filter-control-popup`,
`filter-control-error`, `filter-control-hint`, `active-filters`, `chips`, `chip`, `reset-button`,
`status`.

The `filter-control-*` parts are semantic aliases forwarded from each built-in control's shadow
surface. `filter-control-field` consistently reaches the select trigger, combobox container, or
text/date input wrapper; `filter-control-input` reaches the corresponding display or editable input.
Listbox/option aliases apply to select and combobox filters, `filter-control-tags`/
`filter-control-tag`/`filter-control-tag-label` apply to a `multiple` combobox filter's selected-tag
chips (`filter-control-tag-label` is capped by that control's own `--tag-max-size`), and
expand-button/popup apply to date filters. `filter-control-tag-remove-button`/
`filter-control-tag-remove-button-base` reach a selected tag's own remove button and its inner icon
wrapper — the same reach a standalone `lr-combobox`/`lr-select` consumer already has, now available
from `lr-filter-bar` too, for a consumer re-skinning filter tags as pills who needs the remove
target inside one to be stylable. This lets a consumer theme the composed tier from
`lr-filter-bar::part(...)` without depending on the built-in control type selected by a filter
definition. Custom renderers retain ownership of their own part forwarding.

A `multiple` `'combobox'` filter collapses past its own `max-options-visible` (3 by default, an
`<lr-combobox>` property this component does not forward) into a localized "+N" overflow indicator,
the same substance as `lr-select`'s own `multiple`-mode overflow chip. Like that chip
(`part="tag tag-overflow tag__base"`), `lr-combobox`'s overflow indicator carries a second,
distinguishing `tag-overflow` part alongside the plain `tag` part, forwarded here as
`filter-control-tag-overflow` so a consumer can style just the overflow indicator without also
restyling every ordinary selected tag.
On a `'checkbox-menu'` filter, `filter-control-field` is the trigger button's own frame — the
element inside `<lr-button>` that draws the border, background and radius, not the chrome-less
button host, so a `::part(filter-control-field) { border-color: … }` rule works there exactly as it
does for every other filter type. `filter-control-start` is that trigger's adornment wrapper (where
a definition `icon` lands), `filter-control-input` is its selection summary, `filter-control-label`
is the trigger's own label text (not a stacked label above the control), `filter-control-listbox` is
the dropdown's popup surface, `filter-control-option` is one `role="menuitemcheckbox"` row, and
`filter-control-error` is the revealed required message — rendered by the bar itself, because the
composed dropdown has no error chrome of its own. The trigger also renders a `with-caret` disclosure
chevron, matching `lr-select`'s own — forwarded as `filter-control-expand-icon`, the same name a
select/combobox/date-input filter's own chevron already uses, so one consumer rule styles every
filter type's expand icon. `filter-control-label-group` reaches the trigger's own label wrapper —
the flex row this component lays `filter-control-label` and `filter-control-input` out in, which
also grows to fill the stretched trigger (via `with-caret`) so its content starts at the leading
edge instead of centring; no other filter type renders this part, since every other type's label and
input are two independent elements with no shared wrapper of their own. This component does not
render a stacked label above a `'checkbox-menu'` field the way every other built-in type does:
every other type's stacked label is rendered by the composed control itself, and there is no
equivalent shared "stacked label" template inside `<lr-filter-bar>` for this branch to reuse without
inventing a new one, so `labelVisibility` keeps its narrower meaning here (whether the trigger's own
baked-in label text is visible or screen-reader-only).

`field` wraps one filter's composed control and its validation spacer inside `controls`; its
flex-basis is themeable via `--lr-filter-bar-field-basis` (default `var(--lr-size-12rem)`).
`--lr-filter-bar-row-gap` (default `var(--lr-space-s)`) spaces the controls and active-filter rows.
`--lr-filter-bar-gap` (default `var(--lr-space-s)`) themes the gap between filter fields, the
`end` slot, the reset button, and the loading status in the `controls` row. Both are byte-identical
to the previous hardcoded values when unset. `--lr-filter-bar-control-height` gives every filter
type (select, combobox, date, text and checkbox-menu) and the reset button one control height at any
`size`, and `--lr-filter-bar-control-font-size` one field font size; both are unset by default, so
each control keeps its own tier and any value set on an ancestor through that control's own token. A
control's own font token set on an ancestor still wins over `--lr-filter-bar-control-font-size`.

The reset button and the `end` slot form one wrapping action group, and the `end` wrapper reserves the
same trailing validation spacer as a field, so slotted end actions sit on the field frames' bottom
edge (level with Reset) and wrap to the next row together.

Each field wrapper also carries a second, per-filter part token, `field-<filterId>` (for example
`part="field field-status"`), so a single field can be targeted directly --
`lr-filter-bar::part(field-status) { flex: 2 1 20rem; }` -- setting any layout property, not just a
width, while `::part(field)` rules continue to match every field unchanged. The `field-<filterId>`
token is present only when `filterId` reads as a plain CSS ident (ASCII letters/digits/`-`/`_`,
starting with a letter); an id that doesn't (for example one containing whitespace) renders `field`
alone, rather than risking a `part` attribute whose
space-separated token list fabricates an unrelated second token.

A `'select'`, `'combobox'` or `'checkbox-menu'` filter's required `options` entries are
`LyraFilterBarOption { value, label, icon?, searchText?, disabled? }`. `searchText` is extra text
the option also matches on, forwarded verbatim to `<lr-option>`'s own `search-text`, so a row can
keep a short visible `label` ("Urgent") while still matching a long canonical key ("SEV-1
production outage"). It affects a `'combobox'` filter only: the attribute is written on every
choice type's `<lr-option>`, but `<lr-select>`'s listbox type-ahead matches the option's `label`
alone and never reads it, and a `'checkbox-menu'` has no text entry to match against. `disabled`
marks the option non-actionable: forwarded to `<lr-option disabled>` for `'select'`/`'combobox'`
and to the composed `<lr-dropdown-item disabled>` for `'checkbox-menu'`, so the row renders
genuinely disabled (no tab/roving stop, no hover/press affordance) and arrow-key navigation already
steps past it, since that is the composed control's own existing `disabled` behavior. Omitted or
`false` renders an ordinary option.
`icon` is optional Lit content — a status dot, a type glyph, a flag — rendered into the composed
`<lr-option>`'s own `start` slot as inert, `aria-hidden` chrome, so it never joins the option's
accessible name:

```ts
options: [
  {
    value: "open",
    label: "Open",
    icon: html`<lr-icon name="circle"></lr-icon>`,
  },
  { value: "closed", label: "Closed" },
];
```

Each filter definition's `type` selects which existing Lyra input renders it — this component
composes them and never invents a control of its own. `'select'`/`'combobox'` map to their
same-named counterparts (with `combobox`'s `multiple` opting into a multi-value filter),
`'date'`/`'date-range'` both map to `<lr-date-input>` (single vs. `mode="range"`), and `'text'` maps
to `<lr-input>` for an open-ended free-text query rather than a closed choice set. A `'text'`
filter's value is the raw query string, verbatim, and its chip shows exactly that string — the same
text the user typed, not a truncated or normalized form. `'chip'` is the one type that renders no
control at all (see **Chip-only filters** below): its value belongs to a widget elsewhere on the
page, so the bar renders only its active-filter chip and gives it no toolbar cell.

Every built-in (non-`'custom'`) filter definition additionally accepts optional `size: LyraSize`,
`icon: unknown` and `labelVisibility: 'visible' | 'hidden' | 'auto'` fields, and every one whose
composed control ships a clear action also accepts `clearable: boolean`. They are forwarded verbatim to that
control's own same-named property — `icon` into its `start` slot exactly like a choice option's own
`icon`, rendered inert and `aria-hidden`; `clearable` reaching `<lr-date-input>` under its own
`with-clear` spelling, since that control has no `clearable`. `'text'` also accepts
`inputType: LyraInputType` (forwarded to the composed `<lr-input>`'s own `type`, e.g.
`'search'`/`'email'`/`'tel'`/`'url'`), and `'combobox'` also accepts `emptyText: string` (forwarded
to its `empty-text`, the row its listbox shows when a query matches none of the declared options). A
`'custom'` definition deliberately accepts none of them: its renderer owns the control's markup
outright, so a field the bar could not forward anywhere would be inert API. Every one of these is
optional and defaults to that composed control's own default, so an existing filter definition
renders unchanged.

`labelVisibility: 'hidden'` routes the filter's `label` to the composed control's own `aria-label`
instead of rendering it as a stacked visible label, and — when the definition declares no
`placeholder` of its own — also uses it as the placeholder. The label is re-routed, never dropped,
so a compact toolbar row still names every field for assistive technology; visually hiding
`::part(filter-control-label)` in CSS, the only previous option, removed the accessible name along
with the text.

`labelVisibility: 'auto'` is the width-dependent middle between the two. It renders exactly what
`'visible'` renders — the same stacked label element, the same accessible name computed from it, no
`aria-label` and no placeholder fallback — and the bar's own stylesheet visually clips that label
once the bar's allocation drops below `30rem`. The threshold is a container query on the host, so it
reads the bar's own allocated width, not the viewport's: the same definitions render labelled across
a dashboard and unlabelled in a 320px side panel, dialog or split pane, with no host-side breakpoint
logic. The label element is never removed at any width, so the field's accessible name is identical
in both states, and `'auto'` deliberately does not route the name onto the control the way
`'hidden'` does — doing so would name a wide-allocation field twice. A `'checkbox-menu'` filter
participates through its own trigger label run, the same one `'hidden'` already clips there. The
threshold is fixed rather than themeable: a CSS container query's prelude cannot read a custom
property (`var()` is not substituted in an at-rule prelude), so a `--lr-*` hook for it would parse
and silently never apply.

`'combobox'` also accepts the same `debounce?: number` (ms) `'text'` already had: it coalesces a
burst of rapid selection changes (picks, a multi-select toggle, an
`allowCustomValue`/`allowCreate` commit, or the clear action) into one delayed commit. Unlike
`'text'`'s uncontrolled-with-sync field, the composed `<lr-combobox>`'s `.value=` binding stays
fully controlled: while a commit is pending it renders that pending selection rather than the
last-committed `value`, so the control's own display never reverts mid-delay. A pending debounce
is flushed by the control's own blur and cancelled by `reset()`, a chip removal, and
disconnection — identical to `'text'`.

### `'checkbox-menu'` filters

A `'checkbox-menu'` filter composes `<lr-dropdown>` plus one `<lr-dropdown-item type="checkbox">`
(`role="menuitemcheckbox"`) per option, behind a single toolbar trigger button. The menu stays open
across toggles, so several categories can be switched in one visit. Its value is a `string[]`,
identical to a `'combobox'` with `multiple`, so the two are interchangeable everywhere the bar's own
bookkeeping is concerned — the same `value` record, active-filter chips, `reset()` path, `required`
validation and single full-value `lr-input`. Choose between them on interaction, not on data shape:
reach for `'checkbox-menu'` when the set is small and fixed and typing to filter would only be in
the way.

Rows are controlled by `value` rather than self-toggling, so a toggle the bar refuses (a `disabled`
bar, a filter removed mid-interaction) can never leave a checkmark the bar disagrees with.

It is the one built-in type that renders no stacked label above its control: the trigger button
carries the `label` as its own text next to the selection summary, and `labelVisibility: 'hidden'`
makes that text visually hidden — never removed — so the button keeps its accessible name. In the
one case where the hidden label would be the *only* thing the button says (hidden routing, no
declared `placeholder`, nothing selected) the label routes to the visible summary instead of being
emitted twice, so the trigger's accessible name stays "Teams", never "Teams Teams".
`labelVisibility: 'auto'` clips that same trigger label run, and only below the `30rem` threshold —
the label run is always emitted under `'auto'`, since nothing is routed to the summary there.

Because its trigger is a button rather than a field, a `required` `'checkbox-menu'` deliberately
renders **no** required asterisk and sets **no** `aria-invalid`: the shared required marker has no
selector that matches a button trigger's label, and `<lr-button>` does not forward a host
`aria-invalid` onto the element that owns the button role, so writing one would be silently inert. A
revealed required error still reaches assistive technology — it joins the trigger's accessible name
as a screen-reader-only run, alongside the visible `filter-control-error` line under the field.

```ts
const filters: LyraFilterBarFilterDefinition[] = [
  {
    filterId: "teams",
    label: "Teams",
    type: "checkbox-menu",
    placeholder: "Any team",
    options: [
      { value: "core", label: "Core" },
      { value: "infra", label: "Infrastructure" },
      { value: "design", label: "Design" },
    ],
  },
];
// bar.value -> { teams: ["core", "design"] }
```

A filter bar detached and reattached while a checkbox menu is open comes back closed, like every
other transient state the bar owns.

### Date-range quick ranges

A `'date-range'` definition also accepts `presets?: readonly LyraDateRangePreset[]` (new in 12.0.0),
forwarded to its composed `<lr-date-input>` exactly like `min`/`max`, so the quick-range row
("Today", "Last 7 days", "All time") renders inside that filter's own calendar popover. Entries are
`LyraDateRangePreset { label, start?, end?, id? }` with ISO `YYYY-MM-DD` bounds; an omitted bound is
open and resolves to the filter's `min`/`max`, and an open bound with no corresponding limit renders
that button disabled. The optional `id` is a caller-owned correlation key, never read by the bar
itself -- it exists purely so `appliedPreset.id` (below) is typed without a cast. `presets` is
deliberately **not** accepted on a single `'date'` filter: a preset names two dates, so
`lr-date-picker` ignores the list outside range mode, and a list passed there is dropped rather
than rendering a row that cannot do anything.

The `lr-input` emitted by such a commit carries `appliedPreset`, the definition entry whose button
produced it — the bar's own frozen snapshot, so it compares identical to `filters[i].presets[j]`. It
is `undefined` for every other filter type and for a range picked or typed by hand. A filter bar
whose values round-trip through a query string needs it because `value` holds only the frozen ISO
range: persisting "Last 7 days" as a preset id keeps it meaning the last 7 days after the next
reload, and re-deriving it by string-matching `value` is both the mapping table `presets` exists to
delete and ambiguous (Today and This month coincide on the 1st). It rides the event rather than
`value` because it is metadata about one edit, not a filter value — `value` stays the plain,
JSON-serializable record it has always been.

```ts
const filters: LyraFilterBarFilterDefinition[] = [
  {
    filterId: "period",
    label: "Reporting period",
    type: "date-range",
    min: "2020-01-01",
    max: "2030-12-31",
    presets: [
      { label: "Last 7 days", start: "2026-08-13", end: "2026-08-19" },
      { label: "This month", start: "2026-08-01", end: "2026-08-31" },
      { label: "All time" },
    ],
  },
];

bar.addEventListener("lr-input", (event) => {
  const { value, filterId, appliedPreset } = event.detail;
  persist({ ...value, periodPreset: appliedPreset?.label });
});
```

Before this, the only way to give a filter-bar date range a quick-range row was `type: 'custom'`,
which means hand-rendering an `lr-date-input` plus a full adapter (`clearValue`, `isEmpty`,
`formatValue`) to set one property, and forfeits the built-in date-range chip localization described
next.

Date chips localize exactly one round-trip-valid ISO `YYYY-MM-DD` segment; date-range chips require
exactly two slash-separated segments. Four-digit
years `0000`–`0099` retain those literal years rather than inheriting JavaScript's 1900 offset;
impossible days/months, extra/missing segments, inverted ranges, and a range with either invalid
endpoint stay verbatim instead of silently rolling into another date or discarding data.

A `'text'` filter is the one control that is **not** a fully controlled `.value=` binding.
Re-rendering a text field from `value` mid-typing would push a stale value back in and drop the
caret to the end, so the field owns its own value while the user types, and an external `value`
write is synced back into it only once no edit is in flight (a host write, a chip removal, and
`reset()` all take that path).

`'text'` filters also accept an optional per-filter `debounce` (ms) — how long to wait after the
last keystroke before committing the typed value to `value` and emitting a single `lr-input`, so a
server-side query runs once per pause instead of once per character. Omitted, `0`, or a non-finite
value means no debounce at all: every keystroke commits immediately. A pending debounce is always
**flushed** by the field's own `change`/blur, so a blur never loses the last keystroke, and
**cancelled outright** by `reset()`, by removing that filter's chip, and on disconnect — a stale
keystroke can never overwrite a reset or fire after teardown. `'combobox'` accepts the same
`debounce`, and so does `'custom'` (see below); `debounce` is ignored for every other `type`, whose
commits are discrete choices with nothing to debounce.

### Custom controls

Use `type: 'custom'` when an existing Lyra control does not fit the built-in filter types. Provide a
`custom` object with a `render(context)` function and an `adapter` whose `valueFromEvent` is a
function; a definition without both is omitted, and a non-function `isEmpty` or `formatValue` is
ignored. The renderer owns the control's
markup and should bind the context's `value`, `disabled`, `required`, and `errorText` as appropriate;
`context.onValueChange` (or its `onInput`/`onChange` aliases) reads the event through
`adapter.valueFromEvent` and commits it to the filter bar. `context.setValue(value)` is available for
controls that expose a value without an event payload, and `context.onFocusout` marks the filter
touched for required validation. Every context also carries its `filterId`, a monotonic
`generation`, and an `AbortSignal`; replacement/removal of the schema, disconnection, and reconnect
abort stale contexts, whose callbacks become inert.

A `'custom'` definition also accepts the same optional `debounce?: number` (ms) `'text'`/
`'combobox'` already have: it delays committing whatever `context.onValueChange`/`onInput`/
`onChange` reads through `adapter.valueFromEvent`, coalescing a burst of rapid commits into one.
Omitted, `0`, or a non-finite value means no debounce. While
one is pending, `context.value` carries that pending value rather than the last-committed one, so a
renderer binding it as a fully controlled value never reverts mid-delay (including a pending
`undefined` clear value); a pending commit is **flushed** by `context.onFocusout` and **cancelled
outright** by `reset()`, removing that filter's chip, disconnect, and a direct `context.setValue()`,
whose value supersedes it — identical to `'text'`/`'combobox'`. This is what closes the gap those two
types' own debounce left: a custom free-text filter no longer hand-rolls the
same timer, flush, and cancellation lifecycle itself just to match `'text'`.

The adapter's required `clearValue` is used when the active chip is removed. Its optional
`isEmpty(value)` defines domain emptiness; without one, the bar compares against `clearValue`
(including shallow string-array equality). Its optional `formatValue(value, locale)` controls chip
display; `locale` is the filter bar's `effectiveLocale`, the same value every built-in filter
type's own chip formatting already receives, so an existing single-argument `formatValue`
implementation keeps working unchanged — JS simply ignores a second parameter it never declared.
Consequently `false` remains a meaningful active value unless the adapter explicitly declares it
empty. Custom values may be strings, string arrays, booleans, or `undefined`, so controls such as
`lr-time-range`, `lr-checkbox`, and an async-backed `lr-combobox` can participate in the same
controlled value, active-chip, reset, disabled, and validation contract:

```ts
const filters: LyraFilterBarFilterDefinition[] = [
  {
    filterId: "archived",
    label: "Include archived",
    type: "custom",
    custom: {
      adapter: {
        valueFromEvent: (event) =>
          (event as CustomEvent<{ checked: boolean }>).detail.checked,
        clearValue: false,
        formatValue: (value) => (value === true ? "Enabled" : "Disabled"),
      },
      render: (context) => html`
        <lr-checkbox
          .checked=${context.value === true}
          ?disabled=${context.disabled}
          @lr-change=${context.onValueChange}
          @focusout=${context.onFocusout}
          >${context.label}</lr-checkbox
        >
      `,
    },
  },
];
```

The custom renderer returns a Lit `TemplateResult`; the filter bar places it in its
`filter-control` part and re-renders it whenever the controlled value or validation state changes.

### Chip-only filters

Use `type: 'chip'` when the value is already owned by a widget elsewhere on the page — a calendar
heatmap cell, a map selection, a chart brush — and the bar's job is only to *show* that the filter
is applied and to let the user take it off. Unlike `type: 'custom'`, which still renders a control
inside the toolbar, a chip-only filter renders **no control and no toolbar cell at all**: no `field`
wrapper is emitted for it, so `lr-filter-bar::part(field)` and `::part(field-<filterId>)` never
match one and a bar whose filters are *all* chip-only shows no empty column — its `controls` row
still holds the reset button (the "clear all" action such a bar needs), the `end` slot, and the
loading spinner, exactly like a bar with no filters at all.

Everything else is unchanged from any other filter type. The value lives in `value` under its own
filter ID, rides every `lr-input`/`lr-reset` detail, counts toward `hasActiveFilters`
and toward `invalidFilterIds` when the definition is `required`, renders a
removable active-filter chip subject to `activeFiltersDisplay`, and is cleared both by removing that
chip and by `reset()`. A `required` chip-only filter is honoured in **bookkeeping only**: it joins
`invalidFilterIds`, fails `checkValidity()` and moves `lr-validity-change`, but renders no inline
error, because the bar renders no element of its own for it — the owning widget is responsible for
its own error affordance. The inherited `placeholder` is inert here for the same reason it is for
`type: 'custom'`: there is no field to place it in.

A chip-only definition adds three optional fields of its own:

```ts
type: 'chip';
formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
clearValue?: LyraFilterBarFieldValue;
isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
```

`formatValue` produces the chip's text, and its `locale` argument is the bar's `effectiveLocale` —
the same locale every built-in type's own chip formatting and a custom adapter's `formatValue`
already receive, and the reason a chip-only value (normally an already-formatted string such as a
localized date) can be localized by the caller. That output is caller data, so — like a filter's
own label — the bar never routes it through its own localization. Omitted, the fallback ladder is
the one a custom adapter's omitted `formatValue` uses: a string array renders as a localized
conjunction list, anything else renders verbatim through `String(value)`, and an unset value renders
as the empty string. Verbatim is exact: a chip-only value is never run through the date branch that
localizes a `'date'`/`'date-range'` chip, so an ISO day is not silently reformatted and a value
containing a slash is not mangled.

`clearValue` is what a chip removal (and `clearFilter()`) writes, defaulting to the empty string —
what every non-multi built-in type writes. Declare an empty array for an array-valued chip-only
filter. `isEmpty` overrides the built-in emptiness rule (absent, `false`, the empty string and the
empty array are empty; everything else is set). **A domain sentinel must pair the two**: declaring
a sentinel clear value without a matching `isEmpty` leaves the bar reading the "cleared" value as
still set, so it keeps rendering a chip for it — the identical pairing a custom adapter's own
`clearValue`/`isEmpty` documents. With the pair declared, the sentinel is never stored in `value`
(cleared keys are omitted) and an absent key reads back as the sentinel for the owning widget.

```ts
const filters: LyraFilterBarFilterDefinition[] = [
  { filterId: "query", label: "Query", type: "text" },
  {
    filterId: "day",
    label: "Day",
    type: "chip",
    formatValue: (value, locale) =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(`${String(value)}T00:00:00Z`)),
  },
];

// The calendar heatmap beside the bar owns the value; the bar only shows and removes it.
heatmap.addEventListener("app-select-day", (event) => {
  const { isoDate } = (event as CustomEvent<{ isoDate: string }>).detail;
  bar.value = { ...bar.value, day: isoDate };
});
bar.addEventListener("lr-input", (event) => {
  const { value } = (event as LyraFilterBarInputEvent).detail;
  heatmap.selectedDay = (value["day"] as string | undefined) ?? "";
});
```

**TypeScript:** `LyraFilterBar<Defs extends readonly LyraFilterBarFilterDefinition[] =
readonly LyraFilterBarFilterDefinition[]>` — `value` and the `lr-input`/`lr-reset` detail `value`
narrow to a record keyed per `filterId`, whose value type follows that filter's own definition (a
`'select'`, a non-`multiple` `'combobox'`, `'text'`, `'date'`, and `'date-range'` narrow to
`string`; a `'checkbox-menu'` and a `multiple: true` `'combobox'` narrow to `readonly string[]`; a
`'custom'` filter keeps the full unconstrained field value, and so does a `'chip'` filter, whose
value is owned by a widget this component never renders). Declare the schema with `as const
satisfies readonly LyraFilterBarFilterDefinition[]` and type the element as
`LyraFilterBar<typeof FILTERS>` to pick it up. Types only; the runtime is unchanged, and an untyped
`<lr-filter-bar>` keeps the general `LyraFilterBarValue` (`Readonly<Record<string, string | readonly
string[] | boolean | undefined>>`). `LyraFilterBarValueFor<Defs>` is the standalone alias for the
narrowed record, and `LyraFilterBarInputEvent<Defs>`/`LyraFilterBarResetEvent<Defs>` are stable
per-event aliases so a handler can name one event's type without restating the detail shape.

## `lr-page`

The mobile navigation drawer enters the browser top layer, escaping fixed headers and transformed
or clipped ancestors while keeping its host and navigation content in place. It also remains
interactive when opened outside an existing native `dialog.showModal()`, using an internal native
modal surface. Escape, close vetoes, and focus return keep their usual behavior; desktop navigation
remains in the page grid.

Semantic application/page shell with page-wide banner/header/subheader/footer regions, a compact
menu, primary navigation, main header/content/footer, and an aside. It derives mobile versus
desktop presentation from **its own allocated inline size**, not the viewport: a Page inside a
narrow split pane becomes mobile even on a wide monitor. The first/server-safe state is desktop;
the first live measurement corrects it before normal interaction.

Navigation has one static shadow subtree and one `navigation` slot in both presentations. Desktop
places it in the grid; mobile promotes that exact subtree into a logical-edge modal drawer. Assigned
nodes are never cloned or recreated, so focus, custom-element instances, form state, scroll state,
and event listeners survive every breakpoint crossing.

In both presentations the `body` part takes the page height left over by the banner, header,
subheader, and footer, and the `main` part stretches to fill it, so a short main still reaches the
bottom of the page. Desktop does this in the grid; mobile stacks menu, main, and aside in a column
whose main grows.

**Properties:**

- `view: 'mobile' | 'desktop' = 'desktop'` (reflected) — current allocation-derived presentation.
  Unsupported values normalize to `desktop`, and an unsupported attribute is rewritten to the
  normalized value.
- `navOpen: boolean = false` (attribute `nav-open`, reflected) — mobile drawer state. Navigation is
  visible on desktop independently. The state is retained through a desktop crossing, so returning
  to mobile restores the same open drawer rather than replacing its content.
- `mobileBreakpoint: string = '768px'` (attribute `mobile-breakpoint`, not reflected) — accepts a
  bare number/px length, `rem` resolved against the live root font size, or `em` resolved against
  the Page's live font size. Inline allocation changes reclassify the Page using its resolved
  threshold. Changes to height alone skip this work. Changing the breakpoint or its font size,
  or reconnecting the Page, resolves the threshold again. `vw` and `vh` track the size of the
  owner window. Invalid values, including `%`, `calc()`, and `var()`, fall back to `768px`.
- `autoStickyOffsets: boolean = false` (attribute `auto-sticky-offsets`, reflected) — positions
  sticky regions below the measured banner, header, and subheader. Their height properties still
  set minimum sizes and provide offsets during server rendering and before measurement.
- `disableSticky: string | null` (accessor over the existing `disable-sticky` attribute; reads `null` when absent, `null` removes it) — the
  whitespace-separated regions whose sticky positioning is disabled (see below); `null` keeps every
  region sticky.
- `nonce` (reflected, no default) — accepted so migrated `wa-page` markup keeps it; it changes
  nothing, because the Page injects no `<style>` or `<script>` element (its styles are constructable
  stylesheets, which a `style-src` nonce does not govern).
- `navigationPlacement: 'start' | 'end' = 'start'` (attribute `navigation-placement`, reflected) —
  a logical placement: `start` is left in LTR and right in RTL; `end` is the reverse. Unsupported
  values normalize to `start` (an unsupported attribute is rewritten to it), and the drawer also
  uses the start edge while the attribute is absent.
- The native `tabIndex` property reflects the host's `tabindex` attribute. The Page sets it to `-1` by default
  and preserves an authored value. The default keeps the host programmatically focusable so a
  skip link or URL fragment can transfer focus into the main content.
- `disableNavigationToggle: boolean = false` (attribute `disable-navigation-toggle`, reflected) —
  hides the built-in mobile toggle. One or more custom controls assigned to `navigation-toggle`, or
  a slotted control carrying `data-toggle-nav`, can still own the action. While no toggle is shown,
  its container takes no part in the header layout, so slotted header content spans the header.
- `strings`/`locale` and host `aria-label` follow the shared localization contract. `aria-label`
  overrides the localized name of the internal navigation landmark and mobile drawer dialog; an
  empty, blank or whitespace-only value keeps the localized `navigation` name, since both need one.

**Methods:** `showNavigation(): void`, `hideNavigation(): void`, and
`toggleNavigation(): void` update `navOpen`. `visiblePixelsInViewport(element: HTMLElement | null):
number` returns the element's finite, viewport-clamped vertical intersection in CSS pixels (`0` for
`null`, invalid geometry, no intersection, or an element in a detached document with no viewport).
This is a deliberate owner-realm safety divergence from Web Awesome 3.15, whose method returns
`null` for a null input and measures detached-document geometry against the ambient page viewport;
code migrating from `wa-page` should treat Lyra's always-finite `number` result as canonical.

**Events:** `lr-nav-toggle-request` (cancelable; `detail: { open }` is the `navOpen` state proposed
by `showNavigation()`/`hideNavigation()`/`toggleNavigation()` or a built-in dismissal — backdrop
click, Escape, or an available default/custom navigation-toggle or `data-toggle-nav` control, all of
which route through those same methods. Call `preventDefault()` to leave `navOpen` unchanged.), then `lr-nav-open-change`
(non-cancelable; `detail: { open }`) once an accepted request has changed `navOpen`; setting
`navOpen` directly fires neither.

The default mobile toggle is a native button. Its localized `toggleNavigation` accessible name
(`Toggle navigation` by default) stays the same when activation opens the drawer and Escape closes it.
`aria-expanded` changes between `true` and `false`. The button also has `aria-haspopup="dialog"`
and `aria-controls` pointing to this Page's unique drawer. Opening
uses Lyra's shared modal overlay stack for inerting, scroll lock, Escape/backdrop dismissal, focus
trapping, stacking, reconnect suspension, and focus return. Moving an open Page (a same-instance
reparent) re-resolves its native modal presentation for the new position, for example out of or
into an open modal `<dialog>`, and adopting it into another document forgets openers recorded in
the previous one. Modal inerting is scoped to the live
drawer root, so header/main/footer siblings inside the Page become inert without inerting the
drawer itself. Every custom `navigation-toggle` and the composed descendant that actually receives
focus are wired to the same state with `aria-haspopup="dialog"`, synchronized `aria-expanded`, and
the localized `toggleNavigation` label when unnamed (a blank or whitespace-only `aria-label` counts
as unnamed). Any available assigned control opens the same Page-owned drawer, including one
forwarded through another component's slot, while disabled (natively, or by a custom element's
`disabled` attribute or property), `aria-disabled`, hidden, and inert controls — or ones inside a
hidden, inert or `aria-hidden` ancestor — remain non-actions and take no hover or pressed fill. The same holds for
`data-toggle-nav` controls, and one inside a nested Page toggles only that nested Page. The component
supplies the real drawer to the shared controls owner; current browsers normalize that inward
private relationship to the public Page host. Generated whole-value state remains authoritative
while assigned, authored relationship tokens compose, and exact initial or late-authored baselines
return when a toggle is replaced, removed, or the Page disconnects. If the opening toggle is
replaced while the drawer is open, both the ARIA owner and eventual focus-return target retarget to
the next available assigned toggle's real composed control.

Closing the drawer returns focus to the control that opened it: the activated `navigation-toggle`
or `data-toggle-nav` control, or — for `showNavigation()`/`navOpen` opened from script — whatever
held focus outside the drawer when it opened. When that control cannot take focus, the default
navigation toggle, then the main landmark, receive it instead. The return is attempted as the
drawer closes and, if that attempt could not reach the opening control (a host commonly hides its
menu button while the drawer is open and re-shows it from its own render in response to
`lr-nav-toggle-request`), again once the close's update has completed and one animation frame has passed.
That second pass only acts while focus is still inside the closed drawer, on the fallback the first
attempt chose, or lost to `<body>` — focus moved elsewhere in the meantime (a router focusing the
new view's heading, say) is never taken back — and it follows the same order.

`navigation-toggle-icon` is decorative visual content: its assigned subtree is inert and hidden
from assistive technology, while the native toggle retains the sole action and localized name.
Likewise, `skip-to-content` replaces only visible skip-link text; its assigned subtree is inert and
hidden from assistive technology, but its text names the Page's sole skip link. Supply text or a
glyph as appropriate to the slot, not a separate interactive control: `skip-to-content` needs
descriptive text, while `navigation-toggle-icon` needs a glyph.

The focus-visible skip link has a localized `Skip to content` fallback and focuses the unique
internal `<main>`. Native URL fragments cannot address an id inside a shadow root, so the Page host
is the unique, programmatically focusable fragment target; activation then focuses and scrolls its
own main landmark, instantly under reduced motion (`prefers-reduced-motion` or
`data-lr-motion="reduce"`) even when the page sets `scroll-behavior: smooth`. Multiple Page instances therefore never share a global `#main-content` target.

**Slots (15):** default (main content), `aside`, `banner`, `footer`, `header`, `main-footer`,
`main-header`, `menu`, `navigation`, `navigation-footer`, `navigation-header`,
`navigation-toggle`, `navigation-toggle-icon`, `skip-to-content`, and `subheader`.

**CSS parts (22):** `aside`, `banner`, `base` and `page` (same root node), `body`,
`dialog-wrapper`, `drawer`, `footer`, `header`, `main`, `main-content`, `main-footer`,
`main-header`, `menu`, `navigation` and `navigation-desktop` (same navigation landmark),
`navigation-footer`, `navigation-header`, `navigation-toggle`, `navigation-toggle-icon`,
`skip-to-content`, and `subheader`.

Set `accessibleLabel` to name the navigation landmark programmatically. Empty aside and footer
slots expose no landmarks. Likewise, while nothing is assigned to `navigation`,
`navigation-header` or `navigation-footer`, the internal `<nav>` (`navigation` part) is
`role="presentation"` with no name, so a shell whose navigation lives in its header exposes no
empty navigation landmark; assigning content to any of those slots restores the named landmark.
Server markup keeps the landmark until the browser resolves the slots. The default mobile toggle
is unaffected; set `disable-navigation-toggle` on a shell without side navigation. The header
becomes a landmark when it contains header content or a visible navigation toggle. A navigation request listener can write `navOpen` to resolve the
request before the component commits it.

**Themeable custom properties:** `--lr-page-aside-width` (default `auto`),
`--lr-page-banner-height` (`0px`), `--lr-page-header-height` (`0px`),
`--lr-page-main-width` (`1fr`), `--lr-page-menu-width` (`auto`), and
`--lr-page-subheader-height` (`0px`). The six Web Awesome spellings remain accepted as aliases:
`--aside-width`, `--banner-height`, `--header-height`, `--main-width`, `--menu-width`, and
`--subheader-height`. Set either spelling on the Page itself; the prefixed name is Lyra's canonical
form. The following interaction and overlay paints are inherited inline fallbacks, so an element or
ancestor may retheme only the named state: `--lr-page-skip-to-content-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-page-skip-to-content-hover-color` (default
`var(--lr-color-brand)`), `--lr-page-skip-to-content-active-bg` (default `color-mix(in oklab,
var(--lr-page-skip-to-content-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`),
`--lr-page-skip-to-content-active-color` (default `var(--lr-color-brand)`),
`--lr-page-navigation-toggle-hover-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-page-navigation-toggle-hover-color` (default `var(--lr-color-brand)`),
`--lr-page-navigation-toggle-active-bg` (default `color-mix(in oklab,
var(--lr-page-navigation-toggle-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`),
`--lr-page-navigation-toggle-active-color` (default `var(--lr-color-brand)`),
`--lr-page-navigation-backdrop-bg` (default `var(--lr-color-overlay)`),
`--lr-page-navigation-drawer-bg` (default `var(--lr-overlay-surface, var(--lr-color-surface-container-highest))`), and
`--lr-page-navigation-drawer-shadow` (default `var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`).
Behind these hooks the drawer reads the same shared modal family as `lr-dialog` and `lr-drawer`
(`--lr-overlay-surface`, `--lr-overlay-shadow-modal`), so one declaration retints every modal panel.

The sticky banner, header, subheader, menu and aside each paint an opaque surface. Their background
properties are `--lr-page-banner-bg`, `--lr-page-header-bg`, `--lr-page-subheader-bg`,
`--lr-page-menu-bg`, and `--lr-page-aside-bg` (each default `var(--lr-color-surface)`, so they follow light and dark
themes). They are inherited inline fallbacks like the paints above, so set one on the Page or any
ancestor to retheme only that region; `::part(header)` and its siblings still win. A region named in
`disable-sticky` drops back to a transparent background, and the non-sticky `footer` is never
painted.

The stuck banner, header and subheader stack at `--lr-layer-sticky` (theme input
`--lr-theme-z-index-sticky`, default `100`): above positioned page content, including anything at
`--lr-layer-content` that scrolls underneath them, and below dropdowns, popovers, modals and toasts.
Page content therefore never paints over the bars or takes their clicks. The sticky menu and aside
keep their own columns and pass under the top regions at the end of the body. A sticky header
inside a component in the page content, such as an `lr-table` header row, stays in the content tier
below the Page's bars.

`disable-sticky` is a whitespace-token attribute, not a comma-separated value. Accepted tokens are
`banner`, `header`, `subheader`, `menu`, and `aside`; each only disables that region. By default,
sticky offsets use the three configured height properties. Enable `auto-sticky-offsets` for rows
whose height can change, such as a banner that wraps in a narrow pane. Measured offsets omit
hidden rows and regions named in `disable-sticky`. The sticky menu and aside use the remaining
viewport block size, including when `auto-sticky-offsets` is combined with disabled top regions.
Motion uses Lyra transition tokens and stops under `prefers-reduced-motion`. Under
`forced-colors: active` the open drawer draws a `CanvasText` inline edge in place of its shadow.
Every region has a zero-minimum inline size and `overflow-wrap: break-word` (which, unlike
`anywhere`, leaves consumer content's min-content size intact); the drawer clamps inside a 320px
allocation, and long localized or consumer-provided text cannot widen the Page.

Import only the Page registration when it is the only layout component this bundle needs:

```js
import "@aceshooting/lyra-ui/components/lr-page.js";
```

```html
<lr-page
  mobile-breakpoint="48rem"
  navigation-placement="start"
  disable-sticky="aside"
  style="--lr-page-main-width: 1fr; --lr-page-aside-width: 14rem"
>
  <strong slot="header">Workspace</strong>
  <button slot="header" data-toggle-nav>Sections</button>
  <h2 slot="navigation-header">Sections</h2>
  <a slot="navigation" href="/overview">Overview</a>
  <a slot="navigation" href="/reports">Reports</a>
  <h1 slot="main-header">Overview</h1>
  <p>Main content</p>
  <aside slot="aside">Related reports</aside>
  <small slot="footer">Workspace footer</small>
</lr-page>
```

## Consumer integration notes

- **Multi-split:** `LyraMultiSplitToggleDetail` is `{ expanded: boolean }`. Escape or a backdrop click
  emits cancelable `lr-toggle-request` before `open` changes; `preventDefault()` or a
  synchronous reentrant write aborts the proposal. Leaving floating mode closes the panel, emits
  the collapse change, and then emits noncancelable `lr-toggle`; accepted interactive changes also
  emit `lr-toggle` after committing; direct writes and no-ops stay
  silent. Divider numeric ARIA values remain percentages and their `aria-valuetext` is localized.
- **Resizers:** `lr-split-panel` retains numeric percent ranges with localized current-percent
  `aria-valuetext`; `lr-app-rail` and `lr-dock-panel` expose CSS-pixel ranges with localized current
  width/extent text. The app-rail toggle inherits rail typography and its glyph is `1em`.
- **Details structure:** `base` is the outer details container and `header` is its complete row.
  A private native `<details>` owns the summary; `header-actions` is its sibling after that native
  element, stays enabled and non-toggling even while the disclosure is disabled, and `content` is
  behind a private `hidden="until-found"` gate. `beforematch` or a fragment reveal follows the
  normal programmatic lifecycle, or re-arms the gate after a veto or disabled state.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-layout-app-rail-app-rail-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailModeChangeDetail {
    mode: LyraAppRailMode;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailPeekChangeDetail {
    peeking: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailResizeDetail {
    widthPx: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailToggleDetail {
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `computeAppRailMode(iconOnlyMatches: boolean, mobileMatches: boolean, preferredMode?: LyraAppRailPreferredMode | null): LyraAppRailMode`

- **`components-layout-app-rail-group-app-rail-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/app-rail-group/app-rail-group.class.js`.
  `LyraAppRailGroupToggleDetail {
    expanded: boolean;
  }`

- **`components-layout-app-rail-item-app-rail-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail-item.class.js`.
  `LyraAppRailItemToggleDetail {
    expanded: boolean;
  }`

- **`components-layout-command-palette-command-palette-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js`.
  `LyraCommand {
    commandId: string;
    label: string;
    description?: string;
    group?: string;
    href?: string;
    target?: string;
    rel?: string;
    shortcut?: string;
    keywords?: readonly string[];
    disabled?: boolean;
    icon?: unknown;
    onSelect?: () => void;
  }`

- **`components-layout-dashboard-grid-dashboard-grid-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardCellMoveDetail {
    readonly cellId: string;
    readonly position: Readonly<{
      x: number;
      y: number;
    }>;
    readonly previous: Readonly<{
      x: number;
      y: number;
    }>;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardCellResizeDetail {
    readonly cellId: string;
    readonly size: Readonly<{
      w: number;
      h: number;
    }>;
    readonly previous: Readonly<{
      w: number;
      h: number;
    }>;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardCollisionDetail {
    readonly cellId: string;
    readonly collidedCellIds: readonly string[];
    readonly policy: LyraDashboardCollisionPolicy;
    readonly accepted: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardLayoutChangeDetail {
    readonly layout: readonly LyraDashboardCell[];
  }`

- **`components-layout-dashboard-grid-layout-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-dashboard-grid.js`.
  `LyraDashboardCell {
    readonly cellId: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly minW?: number;
    readonly minH?: number;
    readonly maxW?: number;
    readonly maxH?: number;
    readonly locked?: boolean;
    readonly widget?: LyraWidgetNode | null;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-dashboard-grid.js`.
  `LyraDashboardPlacementResult {
    readonly accepted: boolean;
    readonly layout: readonly LyraDashboardCell[];
    readonly collidedCellIds: readonly string[];
  }`

- **`components-layout-dashboard-grid-layout-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-dashboard-grid.js`.
  `resolveLyraDashboardPlacement(layout: readonly LyraDashboardCell[], candidateCellId: string, requested: Readonly<{
    x: number;
    y: number;
    w: number;
    h: number;
  }>, columns: number, policy: LyraDashboardCollisionPolicy): LyraDashboardPlacementResult`

- **`components-layout-details-accordion-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/details/accordion.class.js`.
  `LyraAccordionEventDetail {
    readonly item: LyraAccordionItem;
  }`

- **`components-layout-details-details-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/details/details.class.js`.
  `LyraDetailsToggleDetail {
    expanded: boolean;
    source: LyraDetailsToggleSource;
  }`

- **`components-layout-dock-panel-dock-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/dock-panel/dock-panel.class.js`.
  `LyraDockPanelCollapseChangeDetail {
    readonly expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dock-panel/dock-panel.class.js`.
  `LyraDockPanelResizeDetail {
    readonly extent: string;
  }`

- **`components-layout-drilldown-panel-drilldown-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownCategoryChangeDetail {
    readonly nodeId: string;
    readonly category: LyraDrilldownCategory;
    readonly previousCategory: LyraDrilldownCategory;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocumentDownloadDetail {
    readonly nodeId: string;
    readonly documentId: string;
    readonly src: string;
    readonly filename: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocumentHighlightActivateDetail {
    readonly nodeId: string;
    readonly documentId: string;
    readonly highlightId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocument {
    readonly documentId: string;
    readonly name: string;
    readonly mimeType?: string;
    readonly uri?: string;
    readonly version?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocumentRenderErrorDetail {
    readonly nodeId: string;
    readonly documentId: string;
    readonly error: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEntityActivateDetail {
    readonly nodeId: string;
    readonly entityId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEntity {
    readonly entityId: string;
    readonly label: string;
    readonly type?: string;
    readonly description?: string;
    readonly properties?: Readonly<Record<string, string | number>>;
    readonly degree?: number;
    readonly communityId?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEvidenceExpandDetail {
    readonly nodeId: string;
    readonly evidenceId: string;
    readonly expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEvidenceItem {
    readonly evidenceId: string;
    readonly title: string;
    readonly page?: string | number;
    readonly href?: string;
    readonly excerpt?: string;
    readonly full?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEvidenceOpenDetail {
    readonly nodeId: string;
    readonly evidenceId: string;
    readonly href?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownNavigateDetail {
    readonly nodeId: string;
    readonly index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownNode {
    readonly nodeId: string;
    readonly label: string;
    readonly evidence?: readonly LyraDrilldownEvidenceItem[];
    readonly documents?: readonly LyraDrilldownDocument[];
    readonly entities?: readonly LyraDrilldownEntity[];
  }`

- **`components-layout-filter-bar-filter-bar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarComboboxDefinition extends LyraFilterBarClearableDefinitionBase {
    readonly type: 'combobox';
    readonly options: readonly LyraFilterBarOption[];
    readonly multiple?: boolean;
    readonly debounce?: number;
    readonly emptyText?: string;
    // Inherited from LyraFilterBarClearableDefinitionBase.
    readonly clearable?: boolean;
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCheckboxMenuDefinition extends LyraFilterBarComposedDefinitionBase {
    readonly type: 'checkbox-menu';
    readonly options: readonly LyraFilterBarOption[];
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarChipDefinition extends LyraFilterBarDefinitionBase {
    readonly type: 'chip';
    readonly formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
    readonly clearValue?: LyraFilterBarFieldValue;
    readonly isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomControlAdapter {
    readonly valueFromEvent: (event: Event) => LyraFilterBarFieldValue;
    readonly clearValue: LyraFilterBarFieldValue;
    readonly isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
    readonly formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomControlContext {
    readonly filterId: string;
    readonly label: string;
    readonly definition: LyraFilterBarCustomDefinition;
    readonly value: LyraFilterBarFieldValue;
    readonly disabled: boolean;
    readonly required: boolean;
    readonly errorText: string;
    readonly signal: AbortSignal;
    readonly generation: number;
    readonly setValue: (value: LyraFilterBarFieldValue) => void;
    readonly onValueChange: (event: Event) => void;
    readonly onInput: (event: Event) => void;
    readonly onChange: (event: Event) => void;
    readonly onFocusout: () => void;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomControl {
    readonly render: (context: LyraFilterBarCustomControlContext) => TemplateResult;
    readonly adapter: LyraFilterBarCustomControlAdapter;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomDefinition extends LyraFilterBarDefinitionBase {
    readonly type: 'custom';
    readonly custom: LyraFilterBarCustomControl;
    readonly debounce?: number;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarDateDefinition extends LyraFilterBarDateDefinitionBase {
    readonly type: 'date';
    // Inherited from LyraFilterBarDateDefinitionBase.
    readonly min?: string;
    readonly max?: string;
    readonly clearable?: boolean;
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarDateRangeDefinition extends LyraFilterBarDateDefinitionBase {
    readonly type: 'date-range';
    readonly presets?: readonly LyraDateRangePreset[];
    // Inherited from LyraFilterBarDateDefinitionBase.
    readonly min?: string;
    readonly max?: string;
    readonly clearable?: boolean;
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarInputDetail {
    readonly value: LyraFilterBarValue;
    readonly filterId?: string;
    readonly appliedPreset?: LyraDateRangePreset;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarOption {
    readonly value: string;
    readonly label: string;
    readonly icon?: unknown;
    readonly searchText?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarResetDetail {
    readonly value: LyraFilterBarValue;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarSelectDefinition extends LyraFilterBarClearableDefinitionBase {
    readonly type: 'select';
    readonly options: readonly LyraFilterBarOption[];
    // Inherited from LyraFilterBarClearableDefinitionBase.
    readonly clearable?: boolean;
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarTextDefinition extends LyraFilterBarClearableDefinitionBase {
    readonly type: 'text';
    readonly debounce?: number;
    readonly inputType?: LyraInputType;
    // Inherited from LyraFilterBarClearableDefinitionBase.
    readonly clearable?: boolean;
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarValidityDetail {
    readonly valid: boolean;
    readonly invalidFilterIds: readonly string[];
  }`

- **`components-layout-menu-menu-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/menu/menu-item.class.js`.
  `MenuItemChangeDetail {
    value: string;
    checked: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/menu/menu-item.class.js`.
  `MenuItemStateChangeDetail {
    disabled: boolean;
    hidden: boolean;
    inert: boolean;
  }`

- **`components-layout-menu-menu-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/menu/menu.class.js`.
  `MenuItemSelectDetail {
    readonly item: LyraMenuItem;
  }`

- **`components-layout-menubar-contracts`** — Typed pass-through menu selection.
  Import: `@aceshooting/lyra-ui/components/layout/menubar/menubar.class.js`.
  `LyraMenubarEventMap { 'lr-select': CustomEvent<MenuItemSelectDetail>; }`

- **`components-layout-multi-split-multi-split-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitCollapseChangeDetail {
    readonly state: LyraMultiSplitCollapseState;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitToggleDetail {
    readonly expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitConstraintIssueDetail {
    readonly reason: LyraMultiSplitConstraintIssueReason;
    readonly panelCount: number;
    readonly minimumTotal: number;
    readonly maximumTotal: number | null;
    readonly containerSize: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitOrientationChangeDetail {
    readonly orientation: LyraOrientation;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitPanelCollapseChangeDetail {
    readonly panelId: string;
    readonly collapsed: boolean;
    readonly collapsedPanels: readonly string[];
    readonly sizes: readonly number[];
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitPanelConstraint {
    readonly minPx?: number;
    readonly maxPx?: number;
    readonly minPercent?: number;
    readonly maxPercent?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitResizeDetail {
    readonly sizes: readonly number[];
  }`

- **`components-layout-navigation-menu-item-navigation-menu-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/navigation-menu-item/navigation-menu-item.class.js`.
  `LyraNavigationMenuToggleDetail {
    expanded: boolean;
    source: LyraDetailsToggleSource;
  }`

- **`components-layout-navigation-menu-navigation-menu-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/navigation-menu/navigation-menu.class.js`.
  `LyraNavigationMenuExpandedChangeDetail {
    expanded: boolean;
    source: LyraNavigationMenuExpandedChangeSource;
  }`

- **`components-layout-reorder-list-reorder-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/reorder-list/reorder-list.class.js`.
  `LyraReorderDetail {
    readonly order: readonly string[];
    readonly fromIndex: number;
    readonly toIndex: number;
    readonly value?: string;
    readonly crossWindow?: LyraReorderCrossWindow;
  }`
  `LyraReorderCrossWindow = 'previous' | 'next'` — the side of a `controlled` list's mounted window
  a cross-window move leaves through.

- **`components-layout-responsive-panel-responsive-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/responsive-panel/responsive-panel.class.js`.
  `LyraResponsivePanelModeChangeDetail {
    mode: LyraResponsivePanelEffectiveMode;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/responsive-panel/responsive-panel.class.js`.
  `resolveResponsivePanelEffectiveMode(mode: LyraResponsivePanelMode, belowBreakpoint: boolean): LyraResponsivePanelEffectiveMode`

- **`components-layout-segmented-segmented-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/segmented/segmented.class.js`.
  `LyraSegmentedItem {
    value: string;
    label: string;
    icon?: unknown;
    disabled?: boolean | undefined;
    ariaLabel?: string | undefined;
    lang?: string | undefined;
    title?: string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/segmented/segmented.class.js`.
  `LyraSegmentedChangeRequestDetail {
    readonly value: string;
    readonly previousValue: string;
  }`

- **`components-layout-split-panel-split-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `SNAP_NONE(options: { pos: number; size: number; snapThreshold: number; }): number`
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `LyraSplitPanelSnapFunctionParams {
    pos: number;
    size: number;
    snapThreshold: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `LyraSplitPanelRepositionDetail {
    position: number;
    positionInPixels: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `LyraSplitPanelStackChangeDetail {
    stacked: boolean;
  }`

- **`components-layout-stepper-stepper-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`.
  `LyraStepItem {
    stepId: string;
    label: string;
    state: LyraStepState;
    disabled?: boolean | undefined;
    title?: string | undefined;
    icon?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`.
  `LyraStepperOrientationChangeDetail {
    orientation: LyraOrientation;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`.
  `LyraStepChangeDetail {
    name: string;
    previousName: string | null;
    step: LyraStep;
    previousStep: LyraStep | null;
  }`

- **`components-layout-tab-group-tab-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/tab-group/tab-group.class.js`.
  `LyraTabGroupSelectRequestDetail {
    readonly value: string;
    readonly previousValue: string;
  }`

- **`components-layout-virtual-list-virtual-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListGroup {
    key: string | number;
    label?: string | undefined;
    startIndex: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListIndexedSource<T = unknown> {
    readonly count: number;
    itemAt(index: number): T;
    keyAt?(index: number): string | number;
    indexOfKey?(key: string | number): number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListRange {
    start: number;
    end: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListScroll {
    scrollTop: number;
    viewportHeight: number;
  }`

- **`components-layout-widget-widget-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/widget/widget.class.js`.
  `LyraWidgetView {
    viewId: string;
    label?: string;
    icon?: unknown;
    ariaLabel?: string;
  }`

## `lr-navigation-menu`

The `lr-navigation-menu` styling hooks include `--lr-navigation-menu-toggle-hover-bg`, `--lr-navigation-menu-toggle-hover-color`, `--lr-navigation-menu-toggle-active-bg`.

Item disclosure events bubble to the menu. In a menu listener, check `event.target === event.currentTarget` before handling or canceling the menu’s own disclosure.

Floating navigation disclosures follow the [shared surface treatment](shared/styles-and-tokens.md);
inline disclosures retain their flow presentation.

Site-header navigation following the WAI-ARIA **disclosure navigation** pattern (first-party, no
`wa-*`/`sl-*` counterpart): a `nav` landmark holding a `role="list"` row of
`<lr-navigation-menu-item>` links and disclosure buttons. A disclosure's flyout panel opens in one
shared region below the bar. It never uses `menu`/`menubar` roles — application menus belong to
`lr-menu`, and no arrow key ever opens or closes a panel.

- **Opening.** Hovering a trigger opens its panel after `showDelay` (mouse only; touch and pen never
  open on hover). While a panel is open, hovering another trigger switches immediately and the
  shared region resizes to the new content. A click, Enter or Space opens a panel too. A click on a
  hover-opened trigger *pins* it, so leaving no longer closes it; the next click closes it.
  Opening one panel closes the other (`lr-toggle` with `source: 'peer'`).
- **Hover grace.** A hover that arrives within `skipDelay` ms of a panel closing opens immediately.
- **Closing.** Escape (focus returns to the trigger only when focus was inside the item), a press
  outside the open item or on a non-trigger item, focus leaving the item, a hover-opened panel losing
  the pointer after `hideDelay`, and activating a link — a plain primary click on an `a[href]` inside
  a panel or on a link item, even when a router calls `preventDefault()`. Ctrl, Meta, Shift and
  middle clicks close nothing. A panel that holds focus never switches away on hover.
- **Focus repair.** Whenever a close or collapse would hide the focused element, focus first moves
  to that item's trigger, or to the toggle when the collapsed list hides.
- **Keyboard (bar layout).** Every top-level link or button stays in the Tab order and Tab from an
  open trigger enters its panel. ArrowRight/ArrowLeft move to the next/previous item without
  wrapping (swapped under right-to-left text); Home/End jump to the first/last. Hidden, `inert`
  and `aria-hidden` items are skipped. ArrowDown on an *open* trigger focuses the first control in
  its panel; on a closed trigger, a link or a plain button it does nothing. Inside a panel,
  ArrowDown/ArrowUp/Home/End move between its links and buttons (text fields and composite widgets
  keep their own keys, as do a control outside the sequential focus order, such as one with
  `tabindex="-1"`, and anything inside an overlay open within the panel). Keys with Alt, Ctrl or
  Meta are never handled.

**Properties:**

- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the `nav` landmark by attribute
  presence; an explicitly empty `aria-label=""` leaves it unnamed. Unset, the landmark is named from
  `label`, then the localized `navigation` string ("Navigation"). Several menus on one page (for
  example a header and a footer) need distinct labels, or axe reports `landmark-unique`.
- `label?: string` — the landmark name when no host `aria-label` is set; a blank or
  whitespace-only string is treated as unset and uses the localized default.
- `mobileBreakpoint?: string` (attribute `mobile-breakpoint`) — a bare number or a `px`, `rem` or
  `em` length. The menu collapses while its own content-box inline size is at or below it (the same
  `<=` comparison and name as `lr-page`). Unlike `lr-page` and `lr-app-rail` there is no default:
  unset or unresolvable means the menu never collapses and its row wraps instead. The value `auto`
  instead collapses whenever the items no longer fit on one row in the menu's content box: the menu
  measures the natural inline size of the items, slotted actions and intervening gaps in either layout,
  always as the bar layout draws it (without the `collapsed` custom state, so styles keyed on
  `:state(collapsed)`, such as icons shown only in the folded list, never hold the menu collapsed),
  in the same layout pixels as its content box (so an ancestor CSS `zoom` or transform never shifts
  the threshold), and re-evaluates on resize, web-font loads, item, label or slot changes, and any
  change to an item's natural size, including while the collapsed list is hidden. It collapses as soon
  as the row overflows but expands only once the available size reaches the natural size plus
  `--lr-navigation-menu-auto-collapse-margin`, so a width at the threshold never flaps; while a
  collapsed panel is open the last measured size is kept.
- `autoCompact?: LyraNavigationMenuAutoCompact` (attribute `auto-compact`) adds a compact row
  under `mobile-breakpoint="auto"`. Use `icons` to show start/end adornments and keep each
  label as the control’s accessible name and native tooltip. Items without adornments keep their
  labels. Use `labels` to hide adornments when a label is available. The menu measures the
  full and compact rows at their natural widths. Each stage yields when it overflows and returns
  when its width plus the expansion margin fits. Omission preserves the direct transition from
  the full row to the toggle when action compaction is also unset.
- `autoCompactActions?: LyraNavigationMenuAutoCompactActions` (attribute `auto-compact-actions`)
  lets slotted actions use a compact presentation under `mobile-breakpoint="auto"`.
  With `before-items`, action labels fold first and item labels or adornments fold next.
  With `after-items`, items compact first. Set `auto-compact` to enable the item stage.
  If the shortest row overflows, the toggle replaces the items and the actions stay compact.
  On growth, each wider presentation returns when its measured width plus the expansion margin fits.
  Omit `auto-compact-actions` to keep actions at their full size.
- `expanded: boolean = false` (reflected) — whether the list shows in the collapsed layout. Kept
  while the bar layout is active and applied at the next collapse; reset to `false` (with
  `lr-toggle`, source `programmatic`) when the menu leaves the collapsed layout.
- `indicator: boolean = false` (reflected) — shows a decorative notch under the trigger whose panel
  is open.
- `panelAnchor: LyraNavigationMenuPanelAnchor = 'menu'` (attribute `panel-anchor`, reflected) —
  `menu` aligns every panel with the start edge of the item row, so switching panels resizes one
  region in place; `item` aligns each panel with its own trigger (no resize animation). Unsupported
  values, including untyped property writes, normalize to `menu` and repair the attribute.
- `showDelay: number = 200` (attribute `show-delay`) — hover-open delay in ms.
- `hideDelay: number = 150` (attribute `hide-delay`) — delay before a hover-opened panel closes once
  the pointer leaves the item.
- `skipDelay: number = 300` (attribute `skip-delay`) — the hover grace window; `0` disables it.
  Moving the menu to another document resets the window, so the first hover there waits
  `show-delay`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open floating panel (a menu-level property that applies to every item panel) in
  the browser top layer, placed `fixed` whatever the positioning strategy resolves to, so it paints
  above a sibling surface stacked higher than a `z-index`ed fixed or sticky header, toolbar or rail
  it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the
  top layer once it settles closed. Unset, promotion happens only when a trapping ancestor forces
  it.
- `distance: number = 6` — gap in px between the anchor and a floating panel.
- `collapsed` (read-only boolean getter) — whether the collapsed layout is active; `false` on the
  server and until the first measurement. Mirrored to the `collapsed` custom state.

The three delays are JavaScript timer inputs, not CSS custom properties, and use the same
`show-delay`/`hide-delay` vocabulary as `lr-tooltip`/`lr-popover`. Non-finite values fall back to
the defaults and negative values clamp to `0` (a `0` show delay opens in the same turn).

**Methods:** `show(): void` expands the collapsed list, `hide(): void` aliases `close()`, and
`close(): void` closes the open panel and collapses an expanded list (both announced
with source `programmatic`), for single-page route changes. Focus moves only when the close would
hide the focused element; a router's own later `focus()` still wins.

**Events:** cancelable `lr-toggle-request` for user-initiated changes and accepted `lr-toggle`
with `{ expanded, source: 'user' | 'programmatic' }`. The former can veto the change;
programmatic changes emit only the accepted event, after rendering. `user` covers the toggle, Escape in the
collapsed list, and a link or plain-button activation that collapses it. Nested item `lr-toggle`
events retain the item as their target; filter by target when listening for the menu's event.

The default slot accepts `lr-navigation-menu-item` children. Each renders inside the navigation
list. The `toggle-icon` slot replaces the decorative hamburger glyph. Put persistent header
controls in `slot="actions"`. They appear at the inline end, outside the list, and remain
available when the toggle closes it. Controls stay in place through layout changes, retain
focus and handle their own keys. At narrow widths the actions can wrap below the toggle.

Use `:state(actions-compact)` to hide secondary text or adornments. Give each icon-only control
a localized accessible name on its interactive element and supply its tooltip.

```html
<style>
  lr-navigation-menu:state(actions-compact) .action-label { display: none; }
</style>
<lr-navigation-menu aria-label="Library" mobile-breakpoint="auto"
  auto-compact="icons" auto-compact-actions="before-items">
  <lr-navigation-menu-item href="#recent"><span slot="start" aria-hidden="true">◷</span>Recent activity</lr-navigation-menu-item>
  <button slot="actions" type="button" aria-label="Search library" title="Search library">
    <span aria-hidden="true">⌕</span><span class="action-label">Search library</span>
  </button>
</lr-navigation-menu>
```

**CSS parts:** `base` (the `nav`), `list`, `list-compact` (compact row only), `toggle`
(collapsed layout only), `toggle-icon`, `toggle-label`, `actions`, `indicator` (with
`indicator`, bar layout only) and `indicator-arrow`.

**Custom states:** `collapsed`, `compact` and `actions-compact`.

**Custom properties:** `--lr-navigation-menu-gap` (default `var(--lr-space-xs)`, both layouts),
`--lr-navigation-menu-indicator-size` (default `var(--lr-size-0-375rem)`),
`--lr-navigation-menu-indicator-color` (default
`var(--lr-overlay-border, var(--lr-color-border-subtle))`, matching the panel edge), the
collapsed-layout toggle's `--lr-navigation-menu-toggle-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-navigation-menu-toggle-hover-color` (default
`var(--lr-color-brand)`), `--lr-navigation-menu-toggle-active-bg` (default a `color-mix()` of
the toggle's hover background toward `--lr-color-mix-partner`) and
`--lr-navigation-menu-toggle-active-color` (default `var(--lr-color-text)`, while pressed),
`--lr-navigation-menu-auto-collapse-margin` (default `var(--lr-space-m)`; with
`mobile-breakpoint="auto"`, the extra inline size a collapsed menu needs beyond the one-row natural
size before it expands again; negative values behave like `0`), and
`--lr-positioning-strategy` (read by the items when positioning their panels). All are read through
inline fallbacks, so they can be set on the menu or any ancestor.

**Collapsed layout.** A "Menu" toggle (`aria-expanded`/`aria-controls` pointing at the list; the
visible text is the localized `menuLabel`) shows and hides the items as a column. Items stretch to
the full width and each panel opens in flow below its trigger, indented with a decorative subtle
rule. Hover and arrow keys are off; Escape first closes an open panel (focus to its trigger), then
collapses the list (focus to the toggle). Any library overlay open inside the list (a popover,
dropdown, dialog or tooltip) takes Escape before either, as does one open inside a standalone item's
panel; Escape with Ctrl, Alt or Meta, or during input-method composition, closes nothing. The same nodes serve both layouts; nothing moves between
containers, so the collapse never drops focus. Crossing the breakpoint closes the open panel
(source `programmatic`) and repairs focus. For a drawer, place the menu inside `lr-drawer` or
`lr-page`'s `navigation` slot.

**Host allocation.** The host defaults to `display: block; flex: 1 1 0%; min-inline-size: 0`. In a
flex-row header (including `lr-page`'s header) the menu therefore takes the remaining space rather
than its content size; a content-sized collapsed menu could otherwise shrink to its toggle and never
measure wide enough to leave the collapsed layout. Outside a flex parent the declaration is inert.
In a column flex parent (for example `lr-page`'s navigation region) the host grows in the block axis
instead — set `flex: none` there. Shrink-to-fit contexts (an `auto` grid track, inline-flex, floats,
absolute positioning) can still latch collapsed: give the menu a definite inline size there.

**Motion.** Panels open and close through the `navigation-menu.show` and `navigation-menu.hide`
registry animations; a switch between panels resizes the shared region (timed by
`--lr-navigation-menu-switch-duration`) while the new content slides in through
`navigation-menu.enter-from-start` or `navigation-menu.enter-from-end`. The menu is the registry host
for every owned item, so `setAnimation(menu, 'navigation-menu.show', null)` applies to all of them.
Reduced motion flattens every transition and skips the resize.

**SSR and hydration.** The server renders the bar layout with the landmark named. Every link item is
an `<a>`; every other item renders as a trigger (caret visible, `aria-expanded="false"`) because slot
content cannot be inspected on the server, and every panel renders hidden, even for `open` markup.
The first browser update drops the caret and ARIA from plain buttons, sets `role="listitem"` on the
item hosts, keeps only the first `open` item, and reveals and positions its panel.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-navigation-menu.js';
</script>

<header style="display: flex; align-items: center; justify-content: space-between">
  <a href="/">Acme</a>
  <lr-navigation-menu aria-label="Main" mobile-breakpoint="40rem">
    <lr-navigation-menu-item>
      Products
      <ul slot="panel">
        <li><a href="/analytics">Analytics</a></li>
        <li><a href="/billing">Billing</a></li>
      </ul>
    </lr-navigation-menu-item>
    <lr-navigation-menu-item href="/docs" current>Docs</lr-navigation-menu-item>
    <lr-navigation-menu-item href="/pricing">Pricing</lr-navigation-menu-item>
  </lr-navigation-menu>
  <a href="/sign-in">Sign in</a>
</header>
```

The registration module also registers `lr-navigation-menu-item`.

### `lr-navigation-menu-item`

One entry of the bar. The kind follows from the markup:

1. A safe `href` makes a **link item**: a native `<a>` with `aria-current="page"` while `current`
   (otherwise `"false"`). Its `panel` slot is never displayed. This is decided from attributes alone,
   so it is stable without JavaScript. An unsafe scheme such as `javascript:` renders a button.
2. Otherwise the item is a native `<button type="button">`: a **disclosure trigger** when the `panel`
   slot has content (it gains `aria-expanded` in both states, `aria-controls` pointing at the panel
   in the same shadow root, and the caret), or a **plain button** with no disclosure state when it
   does not — useful for single-page routers. Activating a plain button closes the open panel (and
   collapses the collapsed list).

The panel has no role and no name; the lists and links inside own the semantics. Outside an
`lr-navigation-menu` the item works as a plain in-flow disclosure: no positioning, no overlay, no
hover opening.

**Properties:**

- `accessibleLabel: string | null = null` (attribute `aria-label`) — forwarded by presence to the link or button,
  including an explicitly empty value.
- `href: string = ''` — link URL, sanitized; a safe value makes a link item.
- `target: string = ''` — native link target. Any non-empty value forces `noopener noreferrer`.
- `rel: string = ''` — author tokens are kept, `opener` is dropped in any letter case, duplicates
  collapse, and `noopener noreferrer` is added whenever `target` is set; nothing left omits the
  attribute.
- `current: boolean = false` (reflected) — on a link, `aria-current="page"`; on a trigger or plain
  button, only the `base-current` part (a disclosure is not the page — mark the current link inside
  the panel instead).
- `open: boolean = false` (reflected) — whether the panel is shown. A write is refused silently only
  when the item cannot disclose: it is a link item, or its `panel` slot is empty once slot content can
  be inspected. Within one menu only one item is open at a time.

**Methods:** `focus(options?)` and `click()` forward to the link or button, and `blur(): void`
removes focus from it.

**Events:** `lr-toggle` — `detail: LyraNavigationMenuToggleDetail` (`{ expanded, source }`,
where `expanded` is the new state and `source` is `'user' | 'programmatic' | 'peer'`, the same
vocabulary as `lr-details`), not
cancelable,
fired after an accepted change renders and never for initial markup. `user` covers click, Enter,
Space, hover, Escape, light dismiss, focus leaving and link activation; `programmatic` covers `open`
writes, the menu's `close()`, a layout change and losing the panel content; `peer` means a sibling
opened. Panel content such as `lr-details` also bubbles `lr-toggle`, so a delegated listener filters
on `event.target.localName`.

**Slots:** default — the label; `start`/`end` — adornments inside the link or button; `panel` —
flyout content; `expand-icon` — replaces the caret (inert, `aria-hidden`).

**CSS parts:** `base` (the `<a>` or `<button>`, also carrying `base-current` while `current` and
`base-open` while its panel is open — state lives in the part name because only pseudo-classes may
follow `::part()`), `base-current`, `base-open`, `start`, `label`, `end`, `expand-icon` and `panel`.

**Custom properties:** `--lr-navigation-menu-item-padding-inline` (default `var(--lr-space-l)`),
`--lr-navigation-menu-item-min-block-size` (default
`var(--lr-form-control-height-m, var(--lr-theme-form-control-height-m, var(--lr-size-2-5rem)))`,
never below `--lr-icon-button-size`), `--lr-navigation-menu-item-font-size` (default
`var(--lr-font-size-m)`), `--lr-navigation-menu-item-font-weight` (default
`var(--lr-font-weight-medium)`), `--lr-navigation-menu-item-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-navigation-menu-item-hover-color` (default
`var(--lr-color-brand)`), `--lr-navigation-menu-item-active-bg` (default a `color-mix()` of
the item's hover background toward `--lr-color-mix-partner`), `--lr-navigation-menu-item-open-bg`
(default `var(--lr-color-brand-quiet)`; unless the hover or active background is set, hovering or
pressing an open trigger mixes from this fill, and under forced colors an open trigger keeps a
system-colour outline), `--lr-navigation-menu-item-active-color` (default
`var(--lr-color-text)`), `--lr-navigation-menu-item-current-color` (default
`var(--lr-color-brand)`), `--lr-navigation-menu-item-current-font-weight` (default
`var(--lr-font-weight-semibold)`), `--lr-navigation-menu-panel-padding` (default `var(--lr-space-s)`),
`--lr-navigation-menu-panel-max-inline-size` (default `var(--lr-size-48rem)`, also capped by the
space the viewport leaves), `--lr-navigation-menu-panel-indent` (default `var(--lr-space-l)`,
collapsed layout), `--lr-navigation-menu-show-duration` and `--lr-navigation-menu-hide-duration`
(default `var(--lr-duration-fast)`), `--lr-navigation-menu-switch-duration` (default
`var(--lr-duration-base)`), the shared floating-surface family `--lr-overlay-surface`,
`--lr-overlay-border` (panels take the subtle edge tier), `--lr-overlay-radius` and
`--lr-overlay-shadow-anchored`, and `--lr-positioning-strategy` (the floating panel is `fixed` by
default). All are inline fallbacks, so they can be set on the item, on the menu or on any ancestor.
The item does not take the `size` ladder.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-navigation-menu-item.js';
</script>

<lr-navigation-menu-item>
  Products
  <ul slot="panel">
    <li><a href="/analytics">Analytics</a></li>
  </ul>
</lr-navigation-menu-item>
<lr-navigation-menu-item href="https://example.com/" target="_blank" rel="external">Example</lr-navigation-menu-item>
```

## `lr-section-nav`

Import `@aceshooting/lyra-ui/components/lr-section-nav.js` for a sticky section jump bar. Set `for` to a content container's ID in the same document or shadow root. The bar discovers its descendant `section` and `details` elements. Set `selector` to a CSS selector for different markup; removing the `for`, `selector` or `label` attribute restores its default, and a non-string `selector` matches nothing. An explicit `aria-label`, heading text, or details summary supplies each link's visible name. Unnamed, hidden, and inert sections are omitted. Use stable IDs for shareable destinations. Named sections without an ID receive one.

```html
<article id="report">
  <lr-section-nav for="report" label="Report sections"></lr-section-nav>
  <section id="overview"><h2>Overview</h2></section>
  <details id="sources"><summary>Sources</summary></details>
</article>
```

Links follow document order and expose `aria-current="location"` as the visible section changes. Tab to a link and press Enter to move focus to its destination. A plain jump keeps the current URL, opens enclosing native details, and scrolls smoothly unless reduced motion is enabled. Set `.openDetails = false` (or `open-details="false"`) to preserve disclosure state. Modified clicks retain native fragment-link behavior. Set `--lr-section-nav-inset` for a sticky header; the current section is then read below the stuck bar, while a bar placed beside the container (in a sidebar) never shifts the reading line. Use native `scroll-margin-block-start` on your sections to reserve space above the destination. Set `accessibleLabel` through the host’s `aria-label` attribute to name the navigation landmark.

**CSS parts:** `base` styles the navigation landmark and `link` styles each native fragment link.
