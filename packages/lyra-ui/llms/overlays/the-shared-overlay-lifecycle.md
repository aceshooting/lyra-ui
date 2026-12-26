## The shared overlay lifecycle

`lr-dialog`, `lr-drawer`, `lr-popover`, `lr-dropdown` and `lr-tooltip` all open and close over the
page, and they do it through one contract. Each component's own section below documents
what it _adds_ to that contract, not a private variant of it. They differ in where a close can be
vetoed: on the event table below, `lr-popover`, `lr-dropdown` and `lr-tooltip` are the anchored
overlays, `lr-dialog` and `lr-drawer` the modal family. `lr-context-menu` emits the same four events
as the anchored overlays, with the same timing and cancelability; the differences are noted below.

**One way to open, one way to close.** All five expose `show()`, `hide()` and a reflected `open`
boolean, and all three drive the same code path: `el.show()` is indistinguishable from
`el.open = true`, and `el.hide()` from `el.open = false`. The property, the reflected attribute and
the two methods can therefore never disagree, and each method is a no-op when the overlay is already
in the requested state. `lr-dialog` and `lr-drawer` keep `close(reason)` alongside — `hide()` plus
the `detail.reason` string that `lr-close` carries.

**Four events, and where the veto sits.**

| Event           | Anchored overlays                                 | `lr-dialog`, `lr-drawer`                              |
| --------------- | ------------------------------------------------- | ----------------------------------------------------- |
| `lr-show`       | cancelable, before it opens                       | cancelable, before it opens                           |
| `lr-after-show` | once the enter animation has finished             | once the enter animation has finished                 |
| `lr-hide`       | cancelable, before it closes on every dismissal path | not cancelable, right after an accepted close      |
| `lr-after-hide` | once the exit animation has finished              | once the exit animation has finished                  |

**`lr-close-request` is the one close veto of `lr-dialog` and `lr-drawer`.** It fires before the
state changes, for Escape, the backdrop, the close button, `hide()`, `close(reason)` and
`open = false` alike, with `{ reason: DialogCloseReason }`; `preventDefault()` keeps the dialog open.
Calling `preventDefault()` on their `lr-hide` does nothing, and `lr-request-close` is not emitted.
An unsaved-changes guard listens to `lr-close-request`:

```js
dialog.addEventListener("lr-close-request", (event) => {
  if (event.target === event.currentTarget && form.dirty) event.preventDefault();
});
```

> **These four names are not overlay-instance-scoped — filter by target.** Overlay-family
> descendants emit the same bubbling, composed lifecycle events, so a listener on an
> `<lr-dialog>` also receives (for example) a nested popover's or tooltip's event. This applies to
> every event in this section. When the handler is intended only for the element
> it is attached to, start with `if (event.target !== event.currentTarget) return;`.

A cancelable event fires **before** the state changes, so `el.open` read inside its handler is still
the _old_ value, and `preventDefault()` cancels the transition rather than undoing it: a vetoed
`lr-show` leaves the overlay closed for the trigger interaction, `show()` and `open = true` alike; a
vetoed `lr-hide` leaves an anchored overlay open for Escape, light dismiss, `hide()` and
`open = false` alike. The two `lr-after-*` events are never cancelable, and none of the four fires
for markup that renders open from the start. The anchored overlays' events carry no detail;
dialog/drawer `lr-hide` carries `{ reason: DialogCloseReason }`. On the anchored overlays that is the
timing `wa-show`/`wa-hide` have, so a mechanical `wa-*` → `lr-*` rename keeps timing and
cancelability. On a dialog or drawer, move a `wa-hide`/`sl-hide` or `sl-request-close` veto to
`lr-close-request`.

`lr-context-menu` differs in three ways: its `lr-show` carries `LyraContextMenuShowDetail`; it has
no `open` setter and no `show()` (a context menu needs a point, so it opens through a gesture or
`showAt()`); and a close that a new gesture interrupts emits no `lr-after-hide`.

Four surfaces deliberately keep their own lifecycle instead of the four-event shape above:
`lr-command-palette` opens through `show()`/`hide()` or `open` and emits `lr-show`,
`lr-close-request`, a non-cancelable `lr-hide`, `lr-close`, and `lr-after-show` /
`lr-after-hide` once rendered (the veto is `lr-close-request`); `lr-tour` follows
`start()`/`end()` with `lr-tour-start`, `lr-close-request` (its only veto) and `lr-tour-end`, and an `open`
write routes through them; `lr-mention-popover` reports dismissal as `lr-mention-close` and a
commit as `lr-mention-select`; `lr-toast-item` shows itself once connected (usually created by
`toast()` or an `<lr-toast>` region's `create()`), so it has no `show()` or `open`, and emits
`lr-show`, `lr-after-show`, `lr-hide`, `lr-close-request`, `lr-close` and `lr-after-hide` itself.

`lr-dialog` and `lr-drawer` also emit the upstream cancelable `lr-initial-focus`. Their close
sequence is `lr-close-request`, then `open` becomes false, then `lr-hide` and `lr-close` with the
same `{ reason }`, then `lr-after-hide` after the transition. `lr-sheet`, `lr-alert`,
`lr-toast-item` and `lr-action-bar` close in the same order with the same single veto. Tool dialogs
also report `{ reason }` on `lr-close`.

Close events bubble from descendants. Check `event.target === event.currentTarget` when handling
only the owning dialog. The upstream-mirrored `lr-tab` close event retains its null detail.

**The top layer.** An open `lr-dialog` or modal `lr-drawer` is promoted into the browser **top layer**
(normally through `popover="manual"`) rather than stacked with `z-index`. It therefore escapes every
ancestor stacking context and every ancestor `overflow` clip: a `transform`ed parent, an `isolation: isolate`
wrapper or a `z-index: 2147483647` sticky header can no longer paint over it or crop it, which no
`z-index` value alone can guarantee. If you raised `--lr-layer-modal` to win one of those fights,
that override no longer decides anything for their modal instances and can be dropped — the token
still resolves the `z-index` in their stylesheet, but only as the fallback for a user agent without
popover support. A `contained` drawer is deliberately nonmodal and is not promoted. The token keeps
doing real work everywhere else it is used: `lr-popover`, `lr-dropdown` and `lr-tooltip` are not
promoted unless trapped (below) or opted in with `top-layer`, and otherwise go on stacking at
`--lr-overlay-stack-index`, falling back to `--lr-layer-popover`.

A native `<dialog>` opened with `showModal()` also makes outside content inert; popover promotion
alone cannot escape that restriction. When a Lyra dialog or modal drawer is opened outside the
active native modal, it uses an internal native modal carrier to remain interactive. The authored
host stays in place, preserving slots, inherited styles and reactive ancestry. Escape and dismissal
still follow Lyra's cancellable lifecycle, and closing it leaves the original native modal open.

**Anchored overlays and the top layer.** An anchored overlay that resolves the `fixed` strategy
(dropdowns, popovers, tooltips, selects, comboboxes, date/time inputs, colour pickers, submenus,
context menus, navigation-menu panels, chips' and badges' popovers, `lr-popup strategy="fixed"`,
and `lr-selection-toolbar`) is promoted into the browser top layer only while it is **trapped**: when
a `transform`ed, `filter`ed, `contain`ed (or `will-change: transform`, `content-visibility`,
`offset-path`, `transform-style: preserve-3d`) ancestor would otherwise become its containing block
and clip it. It then opens at full size, positioned against the viewport, in left-to-right and
right-to-left documents, without moving any DOM node, so slots, styling, ARIA relationships and
events are unchanged. The check is repeated on every placement update, so an ancestor that becomes
transformed while the overlay is open (a hover lift, an animation wrapper) is handled too. A
promoted instance no longer stacks at `--lr-overlay-stack-index`/`--lr-layer-popover` while open:
it paints above everything outside the top layer, including toasts. A promoted overlay whose
trigger scrolls out of its scroller is hidden until the trigger returns. An overlay that is not
trapped keeps the z-index layering above. Promotion needs the native Popover API; a popover
polyfill does not count, and without it (Firefox before 125 and Safari before 17, both outside the support window)
such an ancestor still contains and clips the overlay, except inside `lr-virtual-list` rows (see
`lr-virtual-list`). Overlays opened inside `lr-pan-zoom` content align with their trigger and render
at UI scale with either strategy. The full-viewport modal surfaces that are not anchored overlays
(`lr-command-palette`, `lr-lightbox`, the tool approval/result/select dialogs, a fullscreen
`lr-widget`, the `lr-responsive-panel` overlay and `lr-tour`'s spotlight) still stack with
`z-index`: do not place them under a transformed, filtered or contained ancestor.

An ancestor that is only a **stacking context** does not trap an overlay, so it is not promoted: a
popover inside a `position: fixed` (or `sticky`) header with `z-index: 1000` still paints beneath a
sibling surface at `z-index: 1100`, and no `z-index` on the popup can lift it out of the header's
context. For that case `lr-popover`, `lr-dropdown`, `lr-context-menu`, `lr-tooltip`, `lr-select`,
`lr-combobox`, `lr-locale-picker`, `lr-navigation-menu` (every item panel) and `lr-app-rail-item`
(its icon-only label flyout) take an explicit opt-in, `top-layer`: the open popup is always shown in the browser
top layer, placed `fixed`, with anchoring, the arrow, RTL placement, focus, Escape, light dismiss
and the transitions unchanged, and no DOM node moved. Stacking contexts are deliberately not
detected automatically: every `fixed` or `sticky` ancestor creates one, and so does almost every
`z-index`ed, translucent (`opacity`) or `isolation: isolate`d one; most of them never cover the
overlay, and promoting through each would lift overlays above layers that pages order on purpose
(including their own toasts and sticky chrome). Whether a stacking context actually hides an overlay
depends on sibling layering elsewhere on the page, which only the page knows, so the page opts in
per instance.

Two hosts raise the box that holds an open overlay themselves, so a per-row actions menu needs no
`top-layer` there: an `lr-table` `sticky` column cell (each is a stacking context, so the next row's
sticky cell would otherwise cover the panel) and an `lr-virtual-list` row. Both match an open
`lr-dropdown`, `lr-popover`, `lr-select` or `lr-combobox` and a focused descendant. Keep `top-layer`
for a stacking context outside the table or list, such as a sticky toolbar or rail around it.

```html
<header style="position: fixed; inset-block-start: 0; inset-inline: 0; z-index: 1000">
  <lr-popover top-layer placement="bottom-start">
    <button slot="trigger">Account</button>
    <nav aria-label="Account"><a href="/profile">Profile</a></nav>
  </lr-popover>
</header>
<div class="search-panel" style="position: fixed; z-index: 1100">…</div>
```

**Initial focus.** An `[autofocus]` element anywhere in the slotted content takes focus when the
overlay opens — including one inside a slotted custom element's own open shadow root, so
`<lr-input autofocus>` behaves like `<input autofocus>`. A marked custom element whose controls render
after the first pass (for example `<lr-style-panel autofocus>`) is retried once on the next frame while
focus has not moved elsewhere. With nothing marked, a modal (`lr-dialog`,
modal `lr-drawer`) prefers the first focusable body control and otherwise focuses the panel itself,
so the default close button never wins merely because it appears first in shadow DOM. With nothing
marked, a non-modal `lr-popover` deliberately leaves focus on the trigger, while an `lr-dropdown`
opened by click or ArrowDown/ArrowUp focuses its menu's active item; a hover- or focus-opened one
leaves focus on the trigger. A marked control wins over the dropdown's active item.

**Arrows and external anchors.** `lr-popover`, `lr-dropdown`, `lr-tooltip` and the low-level
`lr-popup` share one anchoring vocabulary.

- An arrow pointing at the anchor is exposed as the `arrow` CSS part. Popover, dropdown and tooltip render
  it by default and `without-arrow` (boolean, reflected) suppresses it. Popup retains its own
  false-defaulting `arrow` opt-in. Dropdown uses the shared `without-arrow` control. The part's
  attribute also carries the **resolved side** as a second token — `arrow-top`, `arrow-bottom`,
  `arrow-left`, `arrow-right` — so
  `::part(arrow arrow-top)` styles one side. `::part(arrow)[data-side]` and
  `::part(arrow) .inner` are invalid selectors that silently never match; the state is in the part
  name.
- `arrow-placement` (`anchor` | `start` | `end` | `center`, default `anchor`) — `anchor` tracks the
  anchor's centre, `center` pins the arrow to the middle of the popup's edge wherever the anchor is,
  and `start`/`end` pin it `arrow-padding` from one _logical_ end of that edge. On a top/bottom
  placement those two ends are the inline ones, so they swap under RTL; on a left/right placement
  they are the block ends, which do not.
- `arrow-padding` (number of px) keeps the arrow that far from the popup's corners. It defaults to
  `10` on the low-level popup and `0` on the three policy overlays.
- `--arrow-size` is the mapped size custom property and its value is **half** the square's width —
  the rendered arrow is twice it in both axes. Retained fallbacks are `--lr-overlay-arrow-size` on
  `lr-popover`/`lr-dropdown`, `--lr-tooltip-arrow-size` on `lr-tooltip`, and
  `--lr-popup-arrow-size` on `lr-popup`; they default to `var(--lr-size-0-375rem)`.
- `skidding` (number of px, default `0`) offsets the popup _along_ the anchor's edge — the
  cross-axis counterpart to `distance`.
- `for` (string, reflected) anchors the popup to an element it does not contain, by id. The id is
  resolved in the overlay's **own root**, so it works inside a shadow tree where a plain idref could
  not cross the boundary. On popover/tooltip, a slotted trigger wins interaction and ARIA ownership;
  only when no trigger is slotted does a live HTML `for` target own both. Direct `.anchor` is always
  positioning-only. A `showAt()` virtual anchor wins positioning and has no DOM interaction/ARIA
  owner while active.

---
