<!-- GENERATED from llms/overlays/lr-popover.md -->

# `lr-popover`

- **Import** `import '@aceshooting/lyra-ui/components/lr-popover.js';` (stable alias, registers tag)
- **Class** `LyraPopover`, unregistered from `@aceshooting/lyra-ui/components/overlays/overlay/popover.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 26 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `content`: `--lr-overlay-content-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-popover`

Set `group="toolbar"` on popovers and dropdowns to coordinate openings across shadow roots in the same document. Opening a member closes open peers with the same nonempty name through cancelable `lr-hide`, without returning focus to their triggers. A veto keeps the newcomer closed. A nested member keeps its enclosing popover or dropdown open. Changing a name applies to subsequent openings.

A click-triggered, light-dismiss floating surface positioned with the shared Floating UI positioner.

An open lr-popover repositions when its effective host or inherited text direction changes,
preserving open state without emitting lifecycle events.

**First-interaction registration.** A performance-sensitive navigation shell can keep a native
`<details>` disclosure working before JavaScript, then load only the granular popover registration
when that fallback first opens. The interaction that starts an async import is not replayed after
the custom element upgrades, so finish the handoff explicitly with `show()`:

```html
<details id="account-fallback">
  <summary>Account</summary>
  <nav aria-label="Account"><a href="/profile">Profile</a></nav>
</details>
<lr-popover id="account-popover" popup-role="none" hidden>
  <button slot="trigger">Account</button>
  <nav aria-label="Account"><a href="/profile">Profile</a></nav>
</lr-popover>
<script type="module">
  const fallback = document.querySelector("#account-fallback");
  const popover = document.querySelector("#account-popover");
  let registration;
  fallback.addEventListener("toggle", async () => {
    if (!fallback.open || !popover.hidden) return;
    registration ??= import(
      "@aceshooting/lyra-ui/components/lr-popover.js"
    ).catch((error) => {
      registration = undefined; // let a later interaction retry
      console.error(error);
    });
    if (!(await registration)) return;
    // The reader may have closed the disclosure while the module loaded.
    if (!fallback.open || !popover.hidden || !popover.isConnected) return;
    fallback.hidden = true;
    popover.hidden = false;
    await popover.show();
  });
</script>
```

This keeps the fallback's markup and semantics in the initial document. The registration, Lyra
base, nonmodal stack, and first-open positioning runtime remain outside that initial module graph.
If the import fails, leave the native disclosure visible and usable.

**Properties:**

- `open: boolean = false` (reflected) — assigning it runs the same `lr-show`/`lr-hide` lifecycle as
  `show()`/`hide()`, so the property, the reflected attribute and the two methods can never disagree
- `placement: Placement = 'top'` (reflected) — the full Floating UI vocabulary, mirrored
  under RTL
- `positioningStrategy: PlaceStrategy = 'fixed'` (attribute `positioning-strategy`, reflected) — CSS
  positioning scheme the popup is laid out with, `'absolute' | 'fixed'`. The one property
  `<lr-popover>`, `<lr-dropdown>`, `<lr-select>`, `<lr-tooltip>` and `<lr-color-picker>` all spell
  the same way; each keeps its own default, so setting nothing changes nothing. An unsupported value
  resolves back to that default. This property always reports the instance's own authored value (or
  its mirrored default) — see the cascading `--lr-positioning-strategy` custom property below for a
  theme-level way to change the *rendered* strategy of every instance that sets neither. `fixed`
  escapes transformed, filtered or contained ancestors by promoting the popup into the browser top
  layer where the native Popover API exists; otherwise, as before, such an ancestor contains and
  clips it (see **Anchored overlays and the top layer**).
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — always shows the open popup in
  the browser top layer where the native Popover API exists, so it paints above every page layer
  whatever the stacking contexts around it: the fix for a popover in a `z-index`ed fixed or sticky
  header, toolbar or rail that a sibling surface stacked higher would otherwise cover. While set the
  popup is placed with the `fixed` strategy whatever `positioning-strategy` resolves to (the
  property still reads back its own value). Anchoring, the arrow, RTL placement, focus, Escape,
  light dismiss, the hover bridge and the show/hide transition are unchanged, because no DOM node
  moves; the popup stays promoted through its hide transition and leaves the top layer once it
  settles closed. Changes apply live while open. Without native Popover API support the popup keeps
  its ordinary `z-index` stacking. Unset, nothing changes: only a trapping ancestor promotes it.
- `trigger: string = 'click'` — a _space-separated_ list of `click` (the shipped behaviour),
  `hover`, `focus` and `manual`, spelled exactly the way `<lr-tooltip>`'s `trigger` is, so
  `trigger="hover focus"` means the same thing on both. `LyraPopoverTrigger` is the type of one
  keyword. The two transient modes open after `showDelay`, close after `hideDelay` once the
  interaction ends, never move focus into the surface they opened themselves, and stay open while
  focus rests anywhere inside it. `focus` means keyboard focus: the focused element must match
  `:focus-visible` and the last input must not have been a pointer press, so pointer, touch and
  scripted focus that follows them do not open it; call `show()` for scripted reveals. A click on
  the trigger pins a transient surface open, including a list that explicitly contains `click`
  alongside `hover` or `focus`; the next click releases the pin and closes it. A click
  that opens a *closed* transient surface opens it pinned like click mode, including pulling
  `[autofocus]` (and, for `lr-dropdown`, focusing the active menu item); a click on a surface
  already opened by hover or focus only pins it, without a hide lifecycle or moving focus. A disabled or vetoed
  click opening leaves no pin behind for a later transient reveal; a vetoed close preserves an
  existing pin. Migrating from `wa-popover`/`wa-dropdown`/`sl-dropdown`: the same
  keyboard-focus narrowing as `lr-tooltip` applies. `manual` refuses every interaction, leaves the surface to `show()`/`hide()`/`open`,
  and wins over any keyword beside it. Unrecognized tokens are dropped and the property reads back
  as the canonical list; unlike `<lr-tooltip>`, a list left with no recognized keyword resolves to
  `'click'` rather than to manual, so a typo can never strand a popover's content behind `show()`.
  Both the slotted trigger and a `for=`-resolved external trigger honour every keyword.
  `hover-card` (popover only: not a tooltip keyword, and `lr-dropdown` treats it as `hover focus`) is a supplementary preview, the hover-card or
  link-preview pattern: it opens like `hover focus` (pointer rest after `showDelay`, or keyboard
  focus) and stays open while the pointer is over the owner or the popup (`hideDelay`,
  `hover-bridge`), but a click on the owner never pins it — the click passes through to the owner
  (navigation, selection) and dismisses the card without moving focus — and the owner receives no
  generated `aria-haspopup`/`aria-expanded`/`aria-controls`. It wins over every keyword beside it
  except `manual`. Keep the card's content reachable elsewhere, since it is a preview, not a
  disclosure.
- `showDelay: number = 0` (attribute `show-delay`) — ms before a `hover`/`focus` interaction opens
  the popover.
- `hideDelay: number = 0` (attribute `hide-delay`) — ms before the interaction ending closes it; the
  grace period that lets a pointer cross the gap to the popup.
- `hoverBridge: boolean = false` (attribute `hover-bridge`, reflected) — clips an invisible
  `[part='hover-bridge']` quad across the `distance` gap while a `hover` popover is open, so a
  pointer travelling between trigger and popup never leaves both at once.
- `distance: number = 8` — anchor-offset distance in px (Floating UI's main-axis `offset()`). May
  legitimately be negative to overlap the trigger; a non-finite value falls back to the default.
- `skidding: number = 0` — offset _along_ the anchor's edge, in px (Floating UI's cross-axis
  offset).
- `for: string = ''` (reflected) — id of an element resolved in this element's own root. It is the
  positioning source behind a direct `.anchor`; when it resolves to a live HTML element and no
  trigger is slotted, it also owns click and generated ARIA. A slotted trigger wins interaction/ARIA
  ownership even when positioning uses `for`, and a `showAt()` virtual anchor wins positioning while
  suppressing every DOM interaction owner.
  Assigning `null` is the mapped setter-only clearing spelling: it removes the attribute and the
  getter continues to return `''`
- `forElement: HTMLElement | null = null` (property only) — element-reference counterpart of `for`,
  for an owner with no id or outside this popover's root. While connected it wins over `for` for
  both positioning and interaction (a slotted trigger still wins interaction, a direct `.anchor`
  still wins positioning); removing it while open closes the surface. Under `hover-card`,
  re-pointing it at an element that the pointer is already over or that has keyboard focus starts the
  `showDelay` timer, and an open card moves to the new owner without closing, so one popover can serve
  a whole list:

  ```js
  const card = document.querySelector('lr-popover[trigger="hover-card"]');
  list.addEventListener('pointerover', (event) => {
    const row = event.target.closest('li');
    if (row && card.forElement !== row) card.forElement = row;
  });
  ```
- `anchor: Element | null = null` (property only) — positioning-only element anchor, taking
  priority over `for` and the interaction owner but never receiving click listeners or generated
  ARIA; a `showAt()` virtual anchor and a `virtualElement` still win. Without a slotted trigger, a
  popover driven by `for`, `forElement`, `anchor` or `virtualElement` lays its host out as
  `display: contents`, so it leaves no empty box (or flex/grid gap) in the page.
- `virtualElement: LyraPopoverVirtualElement | null = null` (property only) — positioning-only
  virtual element: any object with `getBoundingClientRect()` and an optional `contextElement`
  (scroll, scale and direction context), such as a text-selection range or a cursor point. It wins
  over `anchor`, `for` and the interaction owner; a `showAt()` virtual anchor still wins. Unlike
  `showAt()`, it persists across close and reopen until replaced; assign a new object to move the
  popover. Clearing it while open closes the popover when nothing else anchors it; a value with no
  callable `getBoundingClientRect` is ignored. Web Awesome's `wa-popover` takes the virtual element
  through `anchor` itself; here `anchor` keeps its element-only contract.
  `popover.virtualElement = { getBoundingClientRect: () => range.getBoundingClientRect() };`
- `interactionBoundary: Element | null = null` (property only) — additional light-dismiss
  containment for DOM anchoring. Pointer presses within this connected element and its composed
  descendants keep the popup open, so a collection's own activation handler can change `.anchor`
  without a hide/show cycle. Automatic DOM anchor tracking remains active. The boundary must belong
  to the popover's document; detached or foreign-document elements are ignored. It supplies no
  positioning, activation or generated ARIA. Escape with focus inside it returns focus as from
  inside the popup: to `returnFocusTo`, else to the slotted/`for` owner. Focus already inside that
  owner stays unless `returnFocusTo` is set. Changes apply live, and configuration persists across
  close and reconnect. Containment uses the event's composed path; when the
  collection lives inside a closed shadow tree, supply its exposed host. Unset, existing dismissal
  behavior is unchanged. Virtual `showAt()` anchors use only their independent per-call
  `options.interactionBoundary`.
- `returnFocusTo: HTMLElement | (() => HTMLElement | null | undefined) | null = null` (property only) — persistent focus-return target for
  Escape, light dismiss and `hide()`, for a popover opened by code next to an element that is not
  its interaction owner (`.anchor` plus `trigger="manual"`), where focus would otherwise fall to
  the page. It writes no `aria-haspopup`/`aria-expanded`/`aria-controls` on the element (unlike
  `for`/`forElement`), so it is safe to point at another component's trigger, such as an
  `lr-dropdown` trigger carrying `aria-haspopup="menu"`. It replaces the slotted/`for` owner as the
  target and also applies to `showAt()`. Precedence: a per-call `show()`/`showAt()`
  `options.returnFocusTo`, then this property, then the default target. A target that is
  disconnected, disabled, inert or otherwise unfocusable at close falls back to the default.
  A callback looks up the current target at close; an empty result uses the same fallback.
  `hide({ focusTrigger: false })` still skips focus return. Persists across close and reconnect.
  Unset, focus return is unchanged.
- `withoutArrow: boolean = false` (attribute `without-arrow`, reflected) — suppresses the arrow
  that otherwise points at the anchor.
- `arrowPlacement: 'anchor'|'start'|'end'|'center' = 'anchor'` (attribute `arrow-placement`) —
  `anchor` tracks the anchor's centre; `start`/`end` pin the arrow `arrow-padding` from one logical
  end of the edge (the two ends are the inline ones on a top/bottom placement, so they swap under
  RTL; on a left/right placement they are the block ends, which do not); `center` pins it to the
  middle of the edge regardless of where the anchor is
- `arrowPadding: number = 0` (attribute `arrow-padding`) — keeps the arrow this many px from the
  popup's corners
- `fullWidthTrigger: boolean = false` (attribute `full-width-trigger`, reflected) — lays the
  trigger out at full width: the host becomes `display: block` and the `trigger` part and the
  slotted trigger element stretch to the host's inline size (a trigger in a form column or
  sidebar). Unset, the host and trigger keep the width of the trigger. It does not size the popup; pair it
  with `--lr-overlay-inline-size` (or `lr-dropdown`'s `sync`) for that.
- `accessibleLabel: string = ''` (attribute **`aria-label`**) — names the popup. An authored host
  attribute wins by presence, including `aria-label=""` (whitespace-only is ignored); otherwise the property
  or localized "Popover" ("Menu" when `popupRole` is `menu`) fallback apply
- `popupRole: 'dialog'|'menu'|'none' = 'dialog'` (attribute `popup-role`). `none`
  renders **no** `role` and no generated `aria-label` on the popup surface, and leaves
  `aria-haspopup` off the trigger, so slotted content owns its own semantics and accessible name.
  Unsupported attribute values and untyped property writes normalize to `dialog` before any role
  or trigger ARIA is rendered.
  It exists for the WAI-ARIA **disclosure navigation** pattern: a flyout of links is not an
  application action menu (`menu` announces "menu, menu item" and expects `menuitem` children) and
  is not an interruptive surface (`dialog`). The `aria-expanded`/`aria-controls` wiring that pattern
  requires is unchanged, as are light dismiss, Escape, focus return, and positioning:

  ```html
  <lr-popover popup-role="none">
    <button slot="trigger">Products</button>
    <nav aria-label="Products">
      <ul><li><a href="/overview">Overview</a></li><li><a href="/pricing">Pricing</a></li></ul>
    </nav>
  </lr-popover>
  ```

  Note there is deliberately no `aria-haspopup="none"` — that is an invalid attribute value, not a
  neutral one, and axe reports it as a critical violation. `lr-dropdown` still pins `popupRole` to
  `menu`; the escape hatch lives on the general-purpose primitive.
  For a whole bar of such flyouts — coordinated so one opens at a time, sharing one panel region,
  with arrow keys between triggers and an optional collapsed layout — use `lr-navigation-menu`
  (documented in `layout.md`) instead of several popovers.
- `disabled: boolean = false` (reflected) — prevents opening the popover; pointer,
  keyboard, and programmatic `show()`/`open = true` are all refused while set. Becoming disabled also
  closes an already-open popover, and initial `disabled` plus `open` normalizes closed in either
  attribute order
- `closable: boolean = false` (reflected) — shows a localized `close-button` above the content; it
  closes through `hide()`, so the cancelable lifecycle and focus return apply
- `group: string = ''` (reflected) — named document-wide dismissal group shared with dropdowns:
  opening a member closes open peers with the same nonempty name. Changes apply to later openings
- `resolvedPlacement: Placement | null` (read-only) — the Floating UI placement the open popup
  actually settled on after flipping and RTL mirroring, or `null` while closed or before initial
  placement completes.

To preserve the previous Lyra-shaped defaults explicitly, use
`placement="bottom-start" distance="4" without-arrow`; origin-aware migration emits those tokens.

The slotted trigger owns interaction; with no slotted trigger, a live HTML `for` target owns it.
Only its semantic focus target receives `aria-haspopup`, `aria-expanded`, and `aria-controls`.
For wrapper/custom triggers such as `lr-button`, the composed native control receives these
attributes and becomes the focus-return target; the generic host receives no generated trigger
ARIA, including when the host forwards a roving `tabindex` to its native control. Native triggers
and focusable hosts with an authored role supporting expansion (such as `button`) own their state
directly; roles such as `img` and ordinary text fields receive no generated expansion state.
Ownership follows replacement controls and waits for an unresolved slotted or `for` custom trigger
to upgrade.
The component supplies the real popup to the shared relationship owner;
because current browsers reject a light-DOM reference into a private shadow tree, that inward edge
is exposed as the public `lr-popover` host. Target insertion, removal, replacement, `id` changes,
and late custom-element upgrade are tracked live. Authored relationship tokens compose, generated
whole-value attributes stay authoritative while owned, and exact late-authored baselines return
when ownership moves or disconnects.
An enabled, non-inert light-DOM descendant with `data-popover="close"` requests its closest owning
popover to close when activated. Disabled/`aria-disabled` actions are inert, and a nested popover
consumes its own action so the same click never closes an ancestor.
**Methods:** `show(options?: { returnFocusTo?: HTMLElement | (() => HTMLElement | null | undefined) | null }): Promise<void>` opens the
popover programmatically — identical to `el.open = true`, including the veto point — and resolves
after `lr-after-show`. A no-op or vetoed transition returns an already-resolved promise.
`options.returnFocusTo` is the per-call form of the `returnFocusTo` property: it wins over the
property for this opening only, is cleared on close (a later bare `show()` falls back to the
property or the default) and, passed while already open, re-targets the pending close. Omitted or
`null`, nothing changes.

```js
popover.anchor = rowButton;          // positioning only
popover.trigger = 'manual';
await popover.show({ returnFocusTo: rowButton }); // Escape/light dismiss/hide() refocus rowButton
```

`showAt(rect: { x, y, width?, height?, contextElement? }, options?: { returnFocusTo?:
HTMLElement | (() => HTMLElement | null | undefined); interactionBoundary?: Element })` opens the popover anchored to an arbitrary rectangle instead of any DOM anchor —
for a graph node, a canvas pixel, a chart datum, or any other non-DOM location
(`width` and `height` default to `0` when omitted or `undefined`). Escape and light-dismiss return focus to
`options.returnFocusTo` when supplied, else to the `returnFocusTo` property when set, or skip
focus-return entirely otherwise, since a virtual
anchor has no `.focus()`. The virtual anchor has no DOM node of its own for `autoUpdate()` to
track ancestor scroll/resize against — pass `rect.contextElement` (a real, still-connected element
near the virtual point) when one is available to give it something to observe; otherwise, or when
the anchor point moves on its own (e.g. a graph pan/zoom tick), re-call `showAt()` with fresh
coordinates to re-anchor — the popover stays open across such a call. A popover that never calls
`showAt()` anchors to its slotted/`for` element. Non-finite coordinates or dimensions are a no-op and leave
the current open/anchor state unchanged. While virtual anchoring is active, no slotted/`for` DOM
element owns click or generated ARIA. Optional `interactionBoundary` includes a connected element
and its composed descendants in light-dismiss containment, so its own click handler can toggle
`open` or re-anchor without a document capture listener. It supplies no positioning, activation or
ARIA. Escape with focus inside it moves focus only to a `returnFocusTo` target. SVG elements and canvas
wrappers are valid boundaries. The element must belong to the popover's document. Each valid
`showAt()` call replaces the boundary (omitting it clears the previous one); successful close or
disconnect clears it. Vetoed transitions retain the previous state. Non-finite rectangles remain
no-ops, including for the boundary.
When slotted custom elements have pending asynchronous updates (for example right after appending
them before calling `showAt()`), initial placement waits for their updates before revealing the
popup so edge flipping uses the rendered box rather than an initial 0px measurement.
`hide(options?: { focusTrigger?: boolean }): Promise<void>` programmatically closes the popover and
resolves after `lr-after-hide`; pass
`{ focusTrigger: false }` to opt out of focus restoration. By default, `hide()`, Escape, light
dismiss, and a bare `el.open = false` all return focus to an explicit `returnFocusTo` (per-call
option, then property), else to the slotted/`for` owner's real composed focus target; a virtual
anchor or bare `.anchor` with no return target closes without moving focus. No-op when already closed.
`getPopupRect(): DOMRect | null` returns the bounding rectangle of the visible positioned popup
surface (`[part~="popup"]`), or `null` while closed, hidden, or before initial placement completes.
**Events:** `lr-show` (cancelable), `lr-after-show`, `lr-hide` (cancelable unless disabled),
`lr-after-hide` — none carries a detail, and the two `lr-after-*` events are never cancelable.
Neither pair fires for markup that renders open from the start, nor when only `placement`/`distance` change on an
already-open popover.

Removing the sole connected direct anchor or sole interaction anchor from an open popover is
structural teardown: it force-closes even if an `lr-hide` listener would veto an ordinary close. If
a live slotted/`for` positioning fallback remains, the popover rebinds to it and stays open instead.

Ungrouped public DOM-anchored `lr-popover` instances form a same-root singleton. A later ordinary `show()`
first requests the existing peer's cancelable close and remains closed if that peer vetoes. Initial
open markup stays lifecycle-silent: after the hydration-safe first-render boundary, the
later-connected instance wins and the earlier peer closes structurally without a veto or lifecycle
event. `lr-dropdown`, `showAt()` virtual surfaces, popovers in separate document/shadow roots, and
an open ancestor popover containing the newcomer or its trigger remain independent. Re-entering
the same `show()` or `hide()` request from its own before-event coalesces onto one transition
promise and emits the lifecycle once. The opposite request from a before-event listener abandons the
transition, as a veto does; the last request of the listener counts.

`lr-show`/`lr-hide` fire _before_ the state changes and are cancelable —
`preventDefault()` on `lr-show` leaves the popover closed for the trigger click, `show()` and
`open = true` alike, and on `lr-hide` keeps it open for every dismissal path (Escape, light dismiss,
`hide()`, `open = false`) except disabling, which always closes.
Reading `el.open` inside such a handler therefore returns the _old_ value. `lr-after-show`/`lr-after-hide` settle after the public `popover.show` / `popover.hide` registry animation.
Per-element overrides win over page defaults; keyframes-only overrides retain the popup's
`--show-duration` / `--hide-duration` and shared easing. Reduced motion flattens timing to zero, and
a `null` registration skips interpolation, but neither path skips the after-event or its
method-promise settlement.

**Slots:** `trigger` (the interactive element that toggles the popover), default (popover content;
an enabled, non-inert descendant with `data-popover="close"` closes its nearest owning popover).

**CSS parts:** `close-button` (localized dismiss action shown when `closable` is set), `trigger`; `popup dialog popup__popup`; `content body`;
`arrow popup__arrow` (rendered unless suppressed); and `hover-bridge` (the invisible quad, rendered
only while a `hover` popover with `hover-bridge` set is open). Names grouped together are aliases on
the same node. The arrow's part attribute also carries the **resolved side** as a second token — `arrow-top`,
`arrow-bottom`, `arrow-left`, `arrow-right` — so `::part(arrow arrow-top)` styles one side.
`::part(arrow)[data-side]` and `::part(arrow) .inner` are invalid selectors that silently never
match; the state is in the part name.

**Themeable custom properties:** mapped `--max-width`, `--arrow-size`, `--show-duration`, and
`--hide-duration`, with retained `--lr-overlay-max-inline-size` and `--lr-overlay-arrow-size`
fallbacks. Arrow size is half the square's width. `--lr-overlay-inline-size` (default `auto`, the
popup shrink-wraps) is an assertive popup width; with it set and no maximum given, the maximum
falls back to that width instead of `20rem`, and the available viewport space is always a hard
limit. `--lr-overlay-min-inline-size` (default `0px`) floors the popup for short content, itself
capped by the available space. `--lr-overlay-content-padding` (default `var(--lr-space-m)`) pads
`[part~="content"]`. Set `--lr-overlay-content-max-block-size` to cap and scroll that content with or
without an arrow. Set `closable` (default `false`) to keep a localized `close-button` above the
scrolling content. It follows `hide()` for the cancelable close lifecycle and focus return, and
reads the shared icon-button tokens `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`,
`--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`,
`--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`,
`--lr-icon-button-active-color`, and `--lr-icon-button-radius`.
Without an arrow, `[part~="popup"]` keeps `overflow: hidden` so rounded corners clip cleanly while
`[part~="content"]` owns scrolling. Rendering the arrow switches `[part~="popup"]` to
`overflow: visible` so it is not clipped, keeping the scroll container on `[part~="content"]`.
`[part~="popup"]` resets inherited prose typography (`white-space: normal`,
`overflow-wrap: break-word`, `text-align: start`, `text-transform: none`, `letter-spacing: normal`,
`font-weight: var(--lr-font-weight-normal)`) so triggers placed inside uppercase, nowrap, bold or
end-aligned headers do not distort popup content.

The popup and its arrow paint from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-color`
(default `inherit`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`), `--lr-overlay-radius` (default `var(--lr-radius-container)`) and
`--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). The arrow takes the fill and the
edge but never the radius — its corners are already cut by its clip path. None of the four is
declared on `:host`, so a single declaration on `:root` retints every floating surface in the
application, and the same declaration on one component's own ancestor scopes the retint to that
subtree. `--lr-overlay-shadow-anchored` is deliberately a different name from the modal tier
`--lr-overlay-shadow-modal` that `lr-dialog`/`lr-drawer` read, so raising popups never raises
dialogs.

**Edge tier.** The `var(--lr-color-border-subtle)` edge default is the decorative tier, shared by
every floating panel — popover, dropdown and menu, detail and preview cards, the selection
toolbar, the dialog panel. A panel's outline is not what identifies a control (WCAG 2.2 SC 1.4.11):
the panel itself is not operable, the anchored shadow lifts it off the page, and every item inside
identifies itself, so a theme may set `--lr-theme-color-surface-border-subtle` below 3:1 for a
hairline edge. Popups that belong to a form control — the listboxes of `lr-select`,
`lr-combobox`, `lr-locale-picker`, `lr-model-select`, `lr-voice-picker` and `lr-mention-popover`,
and the `lr-color-picker` and `lr-time-input` panels — instead default to the control tier,
`var(--lr-color-border)`, keeping the 3:1 boundary of the field they open from. A consumer
`--lr-overlay-border` wins on both kinds. While the subtle input is unset the two tiers resolve to
the same colour.

**`--lr-positioning-strategy` (16.0.0)** — a cascading `absolute`/`fixed` override for
`positioningStrategy`, read from computed style each time the popup is (re)positioned (open, or a
placement/anchor change while open — never per animation frame). Setting nothing anywhere leaves
every default in place. Precedence: an explicit `positioning-strategy`/`hoist` on the
instance always wins; otherwise this inherited custom property; otherwise `fixed` inside
`lr-virtual-list` rows and `lr-flow-canvas` nodes; otherwise the component's own mirrored default. Because it is a plain cascading custom property, one declaration on `:root`, a
theme, or a single clipping ancestor (an `overflow: hidden` card or a scroller) changes every unset
overlay beneath it — no need to author `positioning-strategy`/`hoist` on each instance individually,
or to remember it on every new one:

```html
<lr-card style="--lr-positioning-strategy: fixed; overflow: hidden">
  <lr-dropdown>
    <button slot="trigger">Actions</button>
    <lr-dropdown-item>Rename</lr-dropdown-item>
  </lr-dropdown>
</lr-card>
```

`<lr-popover>`, `<lr-dropdown>`, `<lr-select>`, `<lr-tooltip>` and `<lr-color-picker>` all honor it.

```html
<lr-popover
  arrow-placement="center"
  placement="bottom"
  distance="8"
  skidding="12"
>
  <button slot="trigger" type="button">Details</button>
  <p>Anchored content.</p>
</lr-popover>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-popover.js";

  const popover = document.querySelector("lr-popover");
  let ready = false;
  popover.addEventListener("lr-show", (event) => {
    // vetoes the open; popover.open is still false inside this handler
    if (!ready) event.preventDefault();
  });
  popover.addEventListener("lr-after-show", () => console.log("fully open"));
</script>
```
