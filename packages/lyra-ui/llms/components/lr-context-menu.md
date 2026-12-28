<!-- GENERATED from llms/overlays/lr-context-menu.md -->

# `lr-context-menu`

- **Import** `import '@aceshooting/lyra-ui/components/lr-context-menu.js';` (stable alias, registers tag)
- **Class** `LyraContextMenu`, unregistered from `@aceshooting/lyra-ui/components/overlays/context-menu/context-menu.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `21.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-context-menu`

Turns any slotted region into a context-menu target. Each of these gestures opens the library's
menu engine exactly once: a platform `contextmenu` (right-click, or Ctrl+click on macOS), a touch or
pen press-and-hold, and Shift+F10 or the ContextMenu key while focus is inside the region. A pointer
gesture opens the menu just beside the pointer (never under it); a keyboard gesture opens it below
the focused element. It flips at the viewport edges, and mirrors under RTL. There is no Web
Awesome or Shoelace counterpart; the behaviour follows the WAI-ARIA menu pattern.

The menu content is exactly what `lr-dropdown` takes, so every row type composes unchanged:
`lr-menu-item` / `lr-dropdown-item` rows (with `type="checkbox"`, `type="radio" group="…"`,
`details` shortcut text, `variant="danger"`, `disabled` and `submenu` children), `lr-menu-label`,
`<hr>` separators, or one consumer `<lr-menu>` with its `header` / `footer`. Import
`lr-menu-label` and `lr-dropdown-item` yourself, as for `lr-dropdown`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-context-menu.js';
  import '@aceshooting/lyra-ui/components/lr-menu-label.js';
</script>

<lr-context-menu label="File actions">
  <div slot="trigger" class="file-card" tabindex="0">report.pdf</div>
  <lr-menu-label>Edit</lr-menu-label>
  <lr-menu-item value="copy">Copy<span slot="details">Ctrl+C</span></lr-menu-item>
  <lr-menu-item value="wrap" type="checkbox" checked>Wrap lines</lr-menu-item>
  <hr />
  <lr-menu-item value="list" type="radio" group="view" checked>List</lr-menu-item>
  <lr-menu-item value="grid" type="radio" group="view">Grid</lr-menu-item>
  <lr-menu-item value="share">
    Share
    <lr-menu-item slot="submenu" value="email">Email</lr-menu-item>
    <lr-menu-item slot="submenu" value="link">Copy link</lr-menu-item>
  </lr-menu-item>
  <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
</lr-context-menu>
```

**Properties:**

- `label?: string` — accessible name of the generated menu. Name precedence: a consumer
  `<lr-menu>`'s own `aria-label`, then its `label`; then a host `aria-label` on
  `lr-context-menu`; then `label`; then the localized "Menu" (`menuLabel`, resolved with this
  host's `.strings` / `lang`). An empty host `aria-label` and an empty `label` behave exactly like
  unset, so the menu is never left unnamed. It is an accessible-name override, not form chrome.
- `disabled: boolean = false` (reflected) — no gesture opens the menu, native events stay
  un-prevented (so an enclosing region, or the platform menu, handles them), and a pending
  press-and-hold is cancelled. Becoming disabled while open closes the menu; its `lr-hide`
  cannot be prevented.
- `size: LyraSize = 'm'` (reflected) — propagated to the directly owned rows.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-dropdown>`:
  shows the open menu in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in. No DOM node moves; it leaves the top
  layer once it settles closed, applies live while open, and without Popover API support keeps its
  ordinary `z-index`.
- `open: boolean` — **read-only**. `true` from the moment the menu opens until a close commits, so
  it still reads `true` inside `lr-hide` handlers. A context menu needs a point, so there is no
  `open` setter and no argument-less `show()`: open it with a gesture or `showAt()`.

**Methods:**

- `showAt(point: LyraContextMenuPoint, options?: { returnFocusTo?: HTMLElement }): void` — opens
  at a viewport point (`{ x, y, contextElement? }`), emitting a cancelable `lr-show` with
  `source: 'programmatic'`. Focus returns to `options.returnFocusTo` when supplied; otherwise to the
  element focused at call time **only if** it lies inside this region or inside `contextElement`;
  otherwise nowhere. **When opening from a control outside the region** (a toolbar "more" button,
  a map), pass `returnFocusTo`. `contextElement` is watched, so scrolling it away or removing it
  closes the menu. Called while open, it silently re-anchors the menu (no lifecycle events) and
  keeps the original return target unless a new one is passed. Before the first render, the
  last call takes effect once the menu has rendered. Non-finite coordinates, a disabled instance and
  a disconnected host are ignored.
- `hide(options?: { focusTrigger?: boolean }): Promise<void>` — closes and resolves after
  `lr-after-hide` (or once a new open supersedes the close). `focusTrigger: false` skips focus
  return. A no-op when closed.

Every event below bubbles and is composed.

**Events:**

| Event | Detail | Cancelable | Fires |
|---|---|---|---|
| `lr-show` | `LyraContextMenuShowDetail` | **yes** | synchronously inside the gesture, only when the menu is closed |
| `lr-after-show` | `null` | no | after placement and the enter animation |
| `lr-hide` | `null` | unless disabled | before closing, on every dismissal path except host removal; a veto keeps the menu open |
| `lr-after-hide` | `null` | no | after the exit animation; **not** delivered for an interrupted close |
| `lr-select` | `{ item }` | yes | the menu's own event bubbling through; preventing it keeps the menu open |

```ts
type LyraContextMenuSource = 'pointer' | 'long-press' | 'keyboard' | 'programmatic';
interface LyraContextMenuShowDetail {
  readonly source: LyraContextMenuSource;
  readonly target: Element | null;   // innermost element; pierces open shadow roots
  readonly path: readonly Element[]; // composed path, target up to the region element; frozen
  readonly clientX: number;          // viewport point the menu is anchored to
  readonly clientY: number;
  readonly originalEvent: Event | null; // contextmenu / keydown / starting pointerdown; null for showAt()
}
```

`source` is `'long-press'` for a press-and-hold and for a native `contextmenu` whose `pointerType`
is `'touch'`; a native `contextmenu` whose point lies outside its target (keyboard or assistive
technology synthesised) is element-anchored and reports `'keyboard'`. The detail, and its `path`
array, are frozen; `target`, `originalEvent` and each `path` entry keep their identity.

**The veto contract.** `lr-show` is a real veto: preventing it keeps the menu closed and leaves
the native `contextmenu` / `keydown` **un-prevented**, so the platform's own menu appears, and it
claims the gesture so no enclosing region asks. This is the opposite polarity from `lr-data-grid`'s
`lr-cell-contextmenu`, where preventing the event *suppresses* the native menu: here preventing
`lr-show` *allows* it. **iOS exception:** the region carries a static
`-webkit-touch-callout: none` so a press-and-hold can open the menu; a vetoed press-and-hold on
iOS therefore brings back no link or image callout unless you opt that element back in (recipe
below).

**Interrupted close.** A new gesture while the menu is open (a right-click or press-and-hold
elsewhere in the region) closes it and reopens it at the new point. That cycle emits `lr-hide` and
then the next `lr-show`, with **no** `lr-after-hide` between them; do not pair them one-to-one.

**Same-task reparent (drag-and-drop, etc.).** Removing and re-appending the same element within one
task while the menu is open closes it without emitting `lr-hide`/`lr-after-hide`/`lr-show` for that
move. This silence is *not* cleared on `connectedCallback`: the composed inner menu's own delayed
`lr-after-hide` is still pending when the host reconnects, and it must still arrive and settle
quietly rather than surface as a phantom host `lr-after-hide`. The silence is instead cleared by
whichever happens first — that delayed inner `lr-after-hide` arriving, or the next `lr-show` (which
always clears it unconditionally on open).

**Closing and focus.** Escape (topmost overlay only), activating an item, an outside pointer,
`disabled`, and `hide()` close the menu. Escape, activation and `hide()` return focus to the
captured target: an element focused inside the region when the gesture arrived (a right-click
that focused the clicked control, or the element Shift+F10 was pressed on), `showAt()`'s
`returnFocusTo`, or an element inside its `contextElement`; a press-and-hold that left focus on an
unrelated control elsewhere returns nowhere, so no virtual keyboard reopens and nothing scrolls. An
outside pointer lets the pointer keep its own focus. **Tab or Shift+Tab out of the menu closes it
without moving focus back**; this deliberately differs from `lr-dropdown`, which stays open when
focus tabs away. Tab still moves between a consumer `lr-menu`'s header / footer controls and the
rows without closing. Scrolling or a viewport resize that moves the anchor by more than 2 px, or
removing the anchor, closes the menu (once, even if `lr-hide` is vetoed); focus then returns
without scrolling, and only if it was inside the menu. Layout shift, the anchor's own resize and
transforms (a hover lift, a press spring-back) never close it. Removal is noticed as soon as the
anchor leaves the document, whether or not it has a box of its own (an inline text run,
`display: contents`). A `showAt()` `contextElement` that is already detached is not watched: the
menu stays at its point.

**Keyboard.** In the region, Shift+F10 or the ContextMenu key (no Ctrl / Alt / Meta) opens the
menu below the focused element and focuses the first enabled row; while open it silently
re-anchors. Every other key is untouched. In the open menu the `lr-menu` engine applies: arrows,
Home / End, type-ahead, Enter / Space, submenu keys that mirror under RTL, and Escape (innermost
submenu first). Shift+F10 / ContextMenu inside the menu is swallowed.

**Nesting and surfaces.** With nested regions the innermost **enabled** region wins; a disabled
inner region lets the gesture reach the outer one, and a vetoed inner one blocks it. A gesture
that starts inside an open menu, or inside an open `lr-dropdown` / `lr-popover` surface placed in
the region, never opens a second menu (a gesture on such a dropdown's slotted trigger is handled
normally). Right-clicks on rows, labels, separators and popup padding are prevented, so no native
menu appears on top of the custom one; an editable header / footer field keeps its native menu.

**Slots:** `trigger` — the region: any number of elements; every gesture that starts inside them,
including inside their open shadow roots, is considered. Default — the menu content above. **Rows
must be direct children** of `lr-context-menu` (or of the consumer `<lr-menu>`): a wrapper element
around rows silently removes them from keyboard navigation and selection.

**CSS parts:** `popup` — the positioned menu surface; `content` — its padding wrapper. **Custom
state:** `:state(open)` while open, for example
`lr-context-menu:state(open) [slot='trigger'] { outline: 2px solid var(--lr-color-brand); }`.
The host and its region wrapper are `display: contents`, so the region lays out in the host's
parent; set `lr-context-menu { display: block }` to get a box.

**Themeable custom properties** (inherited into the composed surface; set them on
`lr-context-menu` or any ancestor): `--max-width`
(`var(--lr-overlay-max-inline-size, var(--lr-size-20rem))`), `--lr-overlay-surface`
(`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (`var(--lr-color-border-subtle)`),
`--lr-overlay-radius` (`var(--lr-radius-container)`), `--lr-overlay-shadow-anchored` (`var(--lr-shadow-m)`),
`--lr-overlay-max-inline-size` (`var(--lr-size-20rem)`), `--lr-context-menu-min-inline-size`
(the menu's minimum inline size, capped by the available space; it wins over the shared
`--lr-overlay-min-inline-size`, default `0px`, which it falls back to while unset),
`--lr-context-menu-color` (default `var(--lr-overlay-color, inherit)` — text colour of the positioned menu popup),
`--lr-context-menu-font-family` (default `inherit` — font family of the positioned menu popup), and
`--show-duration` / `--hide-duration` (`var(--lr-transition-fast)`). Row styling uses the `--lr-menu-item-*` properties on your rows.
The popup always uses fixed positioning (the anchor is a viewport point), so the cascading
`--lr-positioning-strategy` is not consulted. Like `lr-dropdown`, it is promoted to the top layer
when a transformed, filtered or contained ancestor (such as an `lr-virtual-list` row) would trap
it, or always while `top-layer` is set; otherwise it stacks like `lr-dropdown`
(`--lr-overlay-stack-index`). Motion uses the `dropdown.show` /
`dropdown.hide` registry entries, flattened under `prefers-reduced-motion`; overriding those
entries also affects context menus.

**Accessibility.** The region gets no role or ARIA (there is no trigger control). For Shift+F10 to
be reachable the region must contain a focusable element, or give one slotted element
`tabindex="0"`. Offer every critical action through another visible path as well. The menu
exposes `role="menu"` and the usual row roles; focus entering it announces it, so no live region
is used.

**shadcn Context Menu mapping:**

| shadcn part | Lyra composition |
|---|---|
| Item | `lr-menu-item` / `lr-dropdown-item` |
| CheckboxItem | the same with `type="checkbox"` |
| RadioGroup / RadioItem | the same with `type="radio" group="…"` (the `group` attribute replaces the wrapper) |
| Label | `lr-menu-label` |
| Separator | `<hr>` |
| Group | **no wrapper element**: place the rows directly and delimit the group with `lr-menu-label` and / or `<hr>` |
| Shortcut | `<span slot="details">` on the row, plus your own `aria-keyshortcuts` |
| Sub / SubTrigger / SubContent | a row with `slot="submenu"` children, or `<lr-menu slot="submenu">` |
| destructive item | `variant="danger"` |
| disabled item | `disabled` |

**Recipe — per-target items.** Fill or filter the rows synchronously inside `lr-show`, reading the
gesture's `path`. `target` can sit inside a component's shadow root (a right-click on an
`lr-button` reports the button's internal element), where `target.closest()` stops at the shadow
boundary, so search `path` instead:

```html
<lr-context-menu id="rows">
  <div slot="trigger">
    <div data-id="7"><lr-button>Invoice 7</lr-button></div>
    <div data-id="8"><lr-button>Invoice 8</lr-button></div>
  </div>
  <lr-menu-item value="open">Open</lr-menu-item>
  <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
</lr-context-menu>
<script type="module">
  const menu = document.querySelector('#rows');
  let rowId;
  menu.addEventListener('lr-show', (event) => {
    const row = event.detail.path.find((el) => el.matches('[data-id]'));
    if (!row) return event.preventDefault(); // not on a row: keep the platform menu
    rowId = row.getAttribute('data-id');
  });
  menu.addEventListener('lr-select', (event) => {
    console.log(event.detail.item.value, rowId);
  });
</script>
```

**Recipe — native menu for editable targets.** The component does not exempt text fields in the
region automatically. Veto `lr-show` for them so the platform menu (paste, spelling) appears:

```js
menu.addEventListener('lr-show', (event) => {
  const target = event.detail.target;
  if (target?.matches('input, textarea, [contenteditable]') || target?.isContentEditable) {
    event.preventDefault();
  }
});
```

**Recipe — iOS callout.** To keep the native link / image callout on specific elements, opt them
back in and veto `lr-show` for the same targets:

```css
lr-context-menu a[href],
lr-context-menu img {
  -webkit-touch-callout: default;
}
```

**Recipe — maps and canvases.** `lr-map`'s map peer prevents `contextmenu` for right-drag rotation
(and whenever the map itself listens for `contextmenu`), and the component ignores an event that
is already prevented, so a region over a map never opens on its own. Open it from the map's own
event instead, registered after `lr-map-load` (`mapEl.map` is `undefined` until then):

```js
mapEl.addEventListener('lr-map-load', () => {
  mapEl.map.on('contextmenu', (e) => {
    menu.showAt(
      { x: e.originalEvent.clientX, y: e.originalEvent.clientY, contextElement: mapEl },
      { returnFocusTo: mapEl },
    );
  });
});
```

The same pattern fits a `<canvas>`: call `showAt()` from its own `contextmenu` handler (and
`preventDefault()` there).

**Recipe — composing with `lr-data-grid`.** Wrap the grid in the region and leave
`lr-cell-contextmenu` **un-prevented** (a prevented native event is ignored here). For a
right-click and for Shift+F10 the grid's `lr-cell-contextmenu` arrives **before** `lr-show`, so
store its `rowKey` and read it in `lr-show`. For the ContextMenu key the grid only emits
`lr-cell-contextmenu` from the platform's follow-up `contextmenu`, which arrives **after**
`lr-show` and not on every OS; update the rows again in `lr-cell-contextmenu` when the menu is
already open (rows changed while open are repaired by the engine), or fall back to
`selectedRowKeys`.

**Limitations.** Gestures inside `<iframe>` content belong to the frame's document and are never
seen. A scroller inside a closed shadow root is not observed by the anchor watcher. Two copies of
the library on one page arbitrate an opened gesture through `defaultPrevented` and open surfaces by
tag name, but a veto only claims the gesture within one copy.
