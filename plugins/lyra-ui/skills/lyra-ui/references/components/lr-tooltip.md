<!-- GENERATED from llms/overlays/lr-tooltip.md -->

# `lr-tooltip`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tooltip.js';` (stable alias, registers tag)
- **Class** `LyraTooltip`, unregistered from `@aceshooting/lyra-ui/components/overlays/overlay/tooltip.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tooltip`

A tooltip attached with `for` occupies no toolbar slot when it has no slotted trigger. A trigger reporting `aria-expanded="true"` on its host or focus control suppresses the tooltip until the next interaction after collapse.

The bubble paints from `--lr-tooltip-bg` and deliberately sits outside the shared overlay-surface family: it
advertises `--lr-overlay-surface` and `--lr-overlay-border` only because its rules live in the stylesheet module
`lr-popover` also composes, and it draws no border.

A tooltip for a consumer-owned trigger, positioned with the shared Floating UI positioner. Which
interactions open it is configurable; by default it is hover and focus. Focus
means keyboard focus; see `trigger`.

An open lr-tooltip repositions when its effective host or inherited text direction changes,
preserving open state without emitting lifecycle events.

Removing `content` omits tooltip fallback text, and the property reads `''`; later text renders normally.

**Properties:**

- `open: boolean = false` (reflected) — assigning it runs the same lifecycle as `show()`/`hide()`.
  Assigning `false` also cancels a delayed open that has not fired yet, even when the tooltip is
  already closed, so a pending timer can't reopen it behind the caller's back.
- `trigger: string = 'hover focus'` — A _space-separated_ list of `hover`,
  `focus`, `click` and `manual`. `focus` means keyboard focus: the focused element must match
  `:focus-visible` and the last input must not have been a pointer press. Pointer, touch and
  scripted focus that follows them do not open it. In description mode, any focus inside the
  trigger still wires its description. Use `show()` for scripted reveals. This narrows `wa-tooltip`/`sl-tooltip` focus
  activation deliberately, following the WAI-ARIA tooltip pattern, and the check reads the control
  that actually holds focus, including one inside a shadow-root trigger. Migrating from
  `wa-tooltip`/`sl-tooltip`: focus activation is narrowed to keyboard focus. If you removed `focus`
  from `trigger` to stop pointer or programmatic pops, restore the default; call `show()` for
  scripted reveals. `manual` (or an empty list)
  leaves the tooltip entirely under programmatic control. Note the name collision: this string
  property and the `trigger` _slot_ are different things — the slot holds the element, this property
  says which of its interactions count. With both `hover` and `click`, one touch tap is one
  opening: the tap's compatibility hover and its click never cancel each other, whatever the
  delays, and a second tap on the open trigger closes it.
- `manual: boolean = false` (attribute `manual`, not reflected) — equivalent to including `manual`
  in `trigger`; use `<lr-tooltip manual>` for a tooltip driven only from script
- `showDelay: number = 150` (attribute `show-delay`) and `hideDelay: number = 0` (attribute
  `hide-delay`) — independent milliseconds values, so a tooltip can linger after the pointer leaves without also
  being slow to appear; `hideDelay` `0` closes the tooltip at once. A pointer that reaches the
  bubble before the hide delay runs out keeps a `hover` tooltip open while it rests there, plain
  text included, so a reader can move onto the content; it closes once the pointer leaves both the
  trigger and the bubble, and Escape still dismisses it. Give `hide-delay` enough time to cross
  the `distance` gap when hover users need to reach the bubble. A non-finite value falls back to the default; a negative one clamps to
  `0` (immediate) and an oversized one to the largest delay `setTimeout` can represent, so neither
  can hang the tooltip open.
- `placement: Placement = 'top'` (reflected) — the full Floating UI vocabulary, mirrored under RTL
- `distance: number = 8` — anchor-offset distance in px; identical semantics to
  `<lr-popover>.distance` (both wrap the same `place()`/`offset()` middleware)
- `skidding: number = 0` — offset along the anchor's edge, in px.
- `for: string = ''` (reflected) — id of an element in this tooltip's own root. It positions behind
  a direct `.anchor`; when it resolves to a live HTML element and no trigger is slotted, it also owns
  the configured interaction listeners and the ARIA relationship selected by `labelMode`. A slotted trigger wins interaction
  and ARIA ownership. Assigning `null` clears the attribute to the canonical `''` read value; the
  getter itself remains non-nullable
- `anchor: Element | null = null` (property only) — positioning-only direct anchor, taking priority
  over `for` and the active interaction owner without receiving listeners or generated ARIA
- `disabled: boolean = false` (reflected) — prevents both interaction and programmatic opening;
  setting it while open closes the tooltip
- `hoist: boolean = false` (reflected) — switches the mapped absolute positioning default to fixed
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open bubble in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see **Anchored overlays and the top layer** above).
  Anchoring, the arrow, RTL placement and the transitions are unchanged and no DOM node moves; it
  leaves the top layer once it settles closed. Unset, promotion happens only when a trapping
  ancestor forces it.
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) —
  see `<lr-popover>`. `hoist: boolean = false` is its retained exact alias
  (`hoist` ⇔ `positioning-strategy="fixed"`); writing either spelling updates the other, so the two
  attributes can never disagree. Prefer `positioning-strategy` in new code. It also honors the
  cascading `--lr-positioning-strategy` custom property `<lr-popover>` documents, ahead of this
  mirrored `absolute` default, when neither spelling is authored on the instance.
- `withoutArrow: boolean = false` (attribute `without-arrow`, reflected),
  `arrowPlacement: 'anchor'|'start'|'end'|'center' = 'anchor'` (attribute `arrow-placement`) and
  `arrowPadding: number = 0` (attribute `arrow-padding`) — the same arrow trio `<lr-popover>`
  documents (`llms/components/lr-popover.md`).
- `fullWidthTrigger: boolean = false` (attribute `full-width-trigger`, reflected) — lays the
  trigger out at full width, as on `<lr-popover>`: the host becomes a block box and the `trigger`
  part and the slotted trigger stretch to the host's inline size, so a block trigger such as an
  actionable card in a grid cell fills its column (and a truncated title inside it can ellipsize).
  Off by default, which keeps the `inline-block` trigger. Positioning is unaffected.
- `fullHeightTrigger: boolean = false` (attribute `full-height-trigger`, reflected) — lays the
  trigger out at full height: the host, `[part='trigger']`, and the slotted trigger element stretch
  to `block-size: 100%`, for stretch-aligned grid tiles or full-height cells. Off by default.
- `content: string = ''` — plain-text tooltip content, used when nothing is slotted. Whitespace-only
  text in the content slot (template indentation around a `slot="trigger"` element) counts as
  nothing, so `content` still supplies the tooltip text.
- `labelMode: LyraTooltipLabelMode = 'description'` (attribute `label-mode`) —
  `'description' | 'label' | 'none'`. Description mode associates the tooltip text with
  `aria-describedby` while the tooltip is open or the trigger contains focus and `focus` is an
  active trigger. Use `label` to name an icon-only trigger through `aria-labelledby` even while
  the bubble is closed. Use `none` for a visual tooltip on a trigger that already has its own
  accessible name or description. Both linked modes preserve authored relationships on the trigger
  and its first focusable descendant.
- `accessibleLabel: string = ''` (attribute **`aria-label`**) — a host `aria-label` wins by
  attribute presence, including an explicitly empty value; a whitespace-only one counts as absent.
  When the attribute is absent, an
  actionable popup with no property label uses the localized `popover` string.
- `returnFocusTo: HTMLElement | (() => HTMLElement | null | undefined) | null = null` (property only) — persistent target for the closes
  that return focus: Escape while focus is inside actionable content, a forced close that strands
  focus inside it, and any close of a `showAt()` tooltip. It replaces the trigger as the target,
  also applies to `showAt()`, and writes no ARIA on the element; a per-call `show()`/`showAt()`
  `options.returnFocusTo` wins over it. A target that is disconnected, disabled, inert or otherwise
  unfocusable at close falls back to the trigger (nothing for a virtual anchor). Same semantics as
  `lr-popover`'s `returnFocusTo`.

To preserve the previous Lyra-shaped visual defaults explicitly, use `distance="6" without-arrow`;
origin-aware migration emits those tokens.

**Methods:**

- `show(options?: { returnFocusTo?: HTMLElement | (() => HTMLElement | null | undefined) | null }): Promise<void>` — open immediately,
  bypassing `show-delay` and interaction policy, then resolve after `lr-after-show`.
  `options.returnFocusTo` is the per-call form of the `returnFocusTo` property, forgotten on close
- `hide(): Promise<void>` — close immediately, bypassing `hide-delay`, then resolve after
  `lr-after-hide`
- `showAt(rect: OverlayVirtualRect, options?: { returnFocusTo?: HTMLElement | (() => HTMLElement | null | undefined) | null | undefined })`
  — same virtual-anchor contract as `lr-popover.showAt()` (`llms/components/lr-popover.md`)
  (anchors to an arbitrary rectangle
  instead of any DOM anchor, `width`/`height` default to `0`, `contextElement` gives
  `autoUpdate()` something to observe, Escape returns focus to `options.returnFocusTo`, else the
  `returnFocusTo` property, or skips focus-return. Omit the option or pass `null` or `undefined` to
  use the normal focus-return fallback. Re-call with fresh coordinates to re-anchor a moving point). Opens immediately,
  bypassing `show-delay`/`trigger`/`manual` (all are interaction-debounce concerns for a slotted
  trigger, not a deliberate programmatic call); while active it removes every DOM interaction/ARIA
  owner. Close it with `hide()` or `open = false`. Non-finite coordinates or dimensions are a no-op.

**Events:** `lr-show` (cancelable), `lr-after-show`, `lr-hide` (cancelable), `lr-after-hide` — the
same four-event contract, timing and veto semantics `<lr-popover>` documents
(`llms/components/lr-popover.md`).
A vetoed `lr-show` leaves the tooltip closed whether the delay
elapsed, `show()` was called, or `open` was assigned.

Tooltip motion resolves `tooltip.show` / `tooltip.hide` through the public animation registry.
The same per-element/global precedence, RTL keyframe selection, token-timing fallback,
reduced-motion flattening, and null-disable lifecycle rules documented for `lr-popover` apply.

**Slots:** both mapped shapes are supported, plus a Lyra-original addition. `trigger` (the
highest-priority interaction/ARIA owner, mirroring `<lr-popover>`'s own `trigger` slot) is not a
Web Awesome shape: `wa-tooltip` has only its single unnamed default slot for tooltip content, and
its own anchor mechanism is the `for` attribute plus the unrelated `trigger` activation-mode
attribute documented above. Shoelace uses the default slot for the trigger and `slot="content"`
(or the `content` property) for tooltip content. A named `trigger` slot always selects that shape;
without one, an explicit content source (`slot="content"` or the `content` property) makes the
default slot unambiguously the trigger, matching Shoelace.

**CSS parts:** `popup base tooltip base__popup tooltip__popup` are aliases on the same wrapper; `trigger`; `body`;
and `arrow base__arrow tooltip__arrow` (rendered unless suppressed). The arrow also carries the resolved side —
`arrow-top`, `arrow-bottom`, `arrow-left`, or `arrow-right`.
The popup resets `white-space` to `normal` and breaks long words, so content wraps inside the
bubble even when the trigger sits in a `nowrap` context such as a table header; style
`::part(popup)` (for example `white-space: pre-line`) to change that.

**Themeable custom properties:** mapped `--max-width`, `--show-delay`, `--hide-delay`, and
`--arrow-size`; retained `--lr-tooltip-max-inline-size`, `--lr-tooltip-bg`,
`--lr-tooltip-color`, `--lr-tooltip-line-height` (default `var(--lr-line-height-compact)`), and
`--lr-tooltip-arrow-size` remain fallbacks. With the default arrow,
`[part~="body"]` is the inner scroll wrapper: it caps its block size to the available space and
scrolls only when content overflows (non-overflowing tooltip and dialog bubbles clip instead of
painting phantom scrollbars). Under `forced-colors: active` the bubble
and its arrow draw a `CanvasText` edge, since forced colors drop the fill contrast and the shadow.

The bubble paints its high-contrast label with `--lr-tooltip-bg` and `--lr-tooltip-color`.
Its corner radius follows `--lr-overlay-radius` (default `--lr-radius-xs`) and its shadow follows
`--lr-overlay-shadow-anchored` (default `--lr-shadow-m`).

With `--lr-positioning-strategy`, the tooltip honors the same cascading
`absolute`/`fixed` override `<lr-popover>` documents (`llms/components/lr-popover.md`), ahead of
its own mirrored `absolute`
default, when neither `positioning-strategy` nor `hoist` is authored on the instance.

```html
<lr-tooltip
  trigger="hover focus click"
  show-delay="0"
  hide-delay="400"
  placement="right"
>
  Copied to clipboard
  <button slot="trigger" type="button">Copy</button>
</lr-tooltip>

<!-- Shoelace-compatible shape: default trigger, named content. -->
<lr-tooltip content="Save your changes">
  <button type="button">Save</button>
</lr-tooltip>
```

While open, and whenever focus is inside the trigger (when `focus` is among the active keywords),
trigger `aria-describedby` points to a hidden text proxy in the tooltip's light DOM,
not the shadow-private popup. Native triggers resolve that ID directly. A description is only
announced on the node that actually holds focus, so when the trigger is a custom element the same
proxy is applied to the first focusable descendant as well — across slots and nested open shadow
roots — which covers `lr-select`, `lr-switch`, `lr-chip` and any consumer-authored wrapper, not
just the components that forward their own host `aria-describedby`. A descendant in the same tree
receives the serialized ID; one inside a shadow root is linked through `ariaDescribedByElements`,
whose explicit element-reference assignment intentionally leaves that control's serialized
`aria-describedby` value empty in supporting browsers. Existing author-provided descriptions —
including a control's own internal hint/error text — are merged while described and restored once
the tooltip is neither open nor focused, when the trigger is replaced, or when the tooltip
disconnects. Late author writes remain the
release baseline while Lyra's active description stays composed into the owned value.

With no slotted trigger, a live HTML `for` target receives those same interactions and description;
target insertion, removal, replacement and `id` changes are tracked without requiring reinsertion.
Removing the sole connected direct or interaction anchor force-closes despite an `lr-hide` veto,
while a live slotted/`for` positioning fallback is rebound and keeps the tooltip open.

Plain content keeps `role="tooltip"`. If actionable content appears anywhere in the assigned
default-slot subtree — including native links/form/media controls, authored sequential focus stops,
explicit ARIA widget roles, or content inside a nested custom element's open shadow root — the popup
promotes to a named `role="dialog"` and remains open while pointer or focus is within it. Escape
from either the trigger or popup closes it; Escape from popup content returns focus to the trigger's
real composed focus target. Bubbling `focusin`/`focusout` keeps the tooltip open when focus moves
within a wrapper trigger or between interactive popup controls.
A closed tooltip does not inspect its content: the role is settled in the update that opens it, and the
description when the trigger takes focus. In `label` mode the content is always tracked.
The content scan follows the live composed assignment through forwarding slots. Reassignment,
external descendant text/actionability changes, and relevant composed-ancestor visibility changes
update both the hidden description proxy and popup role; when a forwarding slot becomes genuinely
unassigned, its own fallback content is restored. This classification also runs while the popup is
closed, without treating the popup's internal closed-state visibility as consumer-hidden content.
Image alternatives and `aria-labelledby` references contribute their accessible text; referenced
targets outside the tooltip subtree are observed too, so a sibling label's live text mutation
updates the proxy. Text, actionability, and observer enrollment share bounded, cycle-safe composed
traversal; content beyond the traversal ceiling fails closed instead of recursing without bound.
While open, rootless custom-element content receives a bounded initialization grace period for an
upgrade or newly attached open shadow root; later observable content mutations start a fresh
grace period. This catches normal lazy initialization without scheduling perpetual animation-frame
work for a legitimate custom element that intentionally has no shadow root. Content and trigger
observers plus delayed show/hide timers are bound to the tooltip's current owner window; disconnect
or cross-document adoption cancels the old realm, and reconnect creates fresh observers. Use
`lr-popover` when click-to-open ownership is desired.

**`showAt()` composed with `lr-graph`** — anchoring a popover to a clicked graph node. Note:
`lr-graph.getNodePosition()` and the `lr-node-activate` event's `{ x, y }` are in the graph's own
_local drawing space_ (pre pan/zoom), not viewport pixels, so they can't be passed to `showAt()`
directly. For `renderer="svg"` (the default), read the clicked node's own rendered element instead,
whose `getBoundingClientRect()` is already viewport-relative; for `renderer="canvas"` (no per-node
DOM element), use the click event's own `clientX`/`clientY`.

```js
const graph = document.querySelector("lr-graph");
const detail = document.querySelector("lr-popover"); // no slotted trigger needed for showAt()

graph.addEventListener("click", (event) => {
  const nodeEl = event
    .composedPath()
    .find((el) => el instanceof Element && el.matches('[part="node"]'));
  if (!nodeEl) return; // clicked empty canvas/background, not a node
  const rect = nodeEl.getBoundingClientRect();
  detail.showAt({
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
  });
});
```
