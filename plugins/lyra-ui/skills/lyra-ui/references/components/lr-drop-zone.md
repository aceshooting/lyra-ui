<!-- GENERATED from llms/media/lr-drop-zone.md -->

# `lr-drop-zone`

- **Import** `import '@aceshooting/lyra-ui/components/lr-drop-zone.js';` (stable alias, registers tag)
- **Class** `LyraDropZone`, unregistered from `@aceshooting/lyra-ui/components/media/drop-zone/drop-zone.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `16.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 6 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `overlay`: `--lr-drop-zone-accept-bg`, `--lr-drop-zone-accept-border-color`, `--lr-drop-zone-overlay-bg`, `--lr-drop-zone-overlay-border-color`, `--lr-drop-zone-overlay-padding`, `--lr-drop-zone-radius`, `--lr-drop-zone-reject-bg`, `--lr-drop-zone-reject-border-color`; `overlay-icon`: `--lr-drop-zone-overlay-icon-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-drop-zone`

A drag-and-drop region wrapper with no file input of its own. Wrap it around an arbitrary region —
a chat composer, a whole conversation viewport, a panel far larger than any single control — to
make that entire region a file-drop target: it owns the drag-session state, renders a themeable
drag-over overlay, applies `accept`/size/count limits, and emits the same `lr-files` event shape
`lr-file-input` does. It never renders a native file picker, a selected-file list, or any focusable
control of its own; wrap `lr-file-input` itself (or any other focusable content) inside it when the
region also needs a click-to-browse affordance. Dragging has no keyboard equivalent, so a page that
accepts files only through a drop zone must also offer such a keyboard-operable picker. It can also sit beside a region that already exists
in the page instead of wrapping it (`for`/`target`, below). The drag-session mechanics are the exact ones
`lr-file-input` uses, shared through `internal/drop-session-controller.ts` rather than
reimplemented.

**Properties:**

- `disabled: boolean = false` (reflected) — disables drag/drop handling entirely, leaving every
  drag's native behavior (including the browser's own file-drop handling) in place; the wrapped
  content keeps its own interactivity
- `blockWhenDisabled: boolean = false` (reflected, attribute `block-when-disabled`) — while `disabled`,
  suppresses the browser's own action for file drags, so a file dropped a moment too early does not
  replace the page and an unsaved draft. The drop effect is `none`, no overlay shows and no `lr-files`
  fires. Text and link drags stay native. Works with `for`/`target` too. Use it for a zone that is
  disabled for a short time, for example while an answer is being written.
- `multiple: boolean = false` (reflected) — opts into more than one file per drop and recursive
  folder-drop traversal, matching `lr-file-input`. Explicit `multiple="false"` remains false;
  removal restores single-file mode.
- `accept: string = ''` — identical native-`accept`-style parsing to `lr-file-input`'s `accept`, via
  the same shared `matchesAccept()`
- `maxFileSize: number = 0` (attribute `max-file-size` — bytes; `0` disables the check), `maxFiles:
  number = 0` (attribute `max-files`), `maxTotalSize: number = 0` (attribute `max-total-size`) —
  identical contract and invalid-override fail-safe fallback to `lr-file-input`'s own three limits.
  Since this component retains nothing of its own between drops, `maxFiles`/`maxTotalSize` would
  otherwise always cover only the current drop — `heldFileCount`/`heldTotalSize` below are what let
  a cumulative cap span separate drops.
- `heldFileCount: number = 0` (attribute `held-file-count`) and `heldTotalSize: number = 0`
  (attribute `held-total-size`) — externally held baseline added to the running count/byte-total
  `maxFiles`/`maxTotalSize` evaluate against, identical contract to `lr-file-input`'s own
  `heldFileCount`/`heldTotalSize`: `0` (the default) means "nothing held", and a negative, `NaN`, or `Infinity` override is normalized to `0` via
  `finiteCount` rather than corrupting every later comparison.
- `allowedMimeTypes` / `forbiddenMimeTypes: readonly string[] = []` (property only) — exact MIME
  allow/deny lists, identical to `lr-file-input`'s (denylist first); a mismatch rejects with `'type'`.
  Assignment takes a bounded immutable snapshot, so a later in-place change to the assigned array
  has no effect; assign a new array instead.
- `acceptedMessage?: string` / `rejectedMessage?: string` (attributes `accepted-message` / `rejected-message`) —
  caller-owned outcome copy with `{count}`; unset uses the localized default.
- `for: string = ''` — id of an existing element, resolved in the zone's own root (like a label's
  `for`), to attach to instead of the default slot. The zone then handles drags over that element,
  lays its overlay over the element's box (a fixed box measured from the element and clamped to
  the viewport, so a region taller than the viewport keeps the message on screen; also correct
  inside a transformed ancestor, re-measured on scroll and resize during the drag), adds no box of its own
  (`display: contents`) and still emits `lr-files` from itself. An id matching nothing binds nothing
  and is re-resolved when elements or ids in the root change, so a region rendered later is picked
  up. The default slot is not a drop target while a target is bound. The zone itself and an
  element of another document never bind; a bound element removed from its root, including
  another shadow root, unbinds.
- `withoutRejectionList: boolean = false` (reflected, attribute `without-rejection-list`) — omits
  the visible `[part="rejection"]` list, for an application that renders its own banner from the
  `lr-files` detail. The assertive announcement and the `rejected` detail are unchanged.
- `withoutAnnouncements: boolean = false` (reflected, attribute `without-announcements`) —
  suppresses both drop-outcome announcements (the polite accepted/rejected summary and the
  assertive rejection reasons), for an application that validates further and announces the
  outcome itself. The `lr-files` detail is identical, the visible list still follows
  `without-rejection-list`, and the drag instruction is still announced.
- `target: Element | null = null` (property only) — the same, with an element reference; takes
  precedence over `for` while it is connected.
- `readonly dragging: boolean` — `true` during an active drag session. Assignment is ignored, so a framework binding that spreads every property cannot throw.
- `size: LyraSize = 'm'` (reflected; an unsupported value or a removed attribute reads back as `m`,
  and a foreign token is repaired) — density tier for the overlay's padding, icon and
  instructional text; identical contract and scale to `lr-file-input`'s own `size`, so a drop-zone
  can match a neighboring small-tier `lr-file-input` in the same dense layout.

Every completed selection announces its outcome (unless `without-announcements`), including
consecutive selections of the same count.
The `fileInputAccepted` and `fileInputRejected` messages are plural messages (`one` / `other`
forms) selected with the numeric count.

**Events:** `lr-files` (`detail: LyraDropZoneFilesDetail`, with fresh frozen readonly `files` and
`rejected` arrays and frozen rejected-file records, plus `remainingFiles`/`remainingTotalSize`
reporting the allowance still left under `maxFiles`/`maxTotalSize` after this drop (`null` while
that limit is unset), fired on drop; immutable `File` objects retain identity) — typed as
`LyraDropZoneFilesEvent`: in a listener on the zone, `event.currentTarget` is `LyraDropZone` without a
cast, but it is `null` after an `await`. `event.target` can be a file control inside the zone, whose own
`lr-files` bubbles to the same listener; compare `event.target === event.currentTarget` for drops of
the zone itself. `LyraDropZoneRejectedFile = { readonly file: File; readonly reason: 'type' | 'count' | 'size'
| 'directory' | 'read' | 'limit' | 'maxFiles' | 'maxTotalSize' }`, the same reason vocabulary as
`lr-file-input`'s `LyraFileInputRejectedFile`.

**Slots:** the default slot is the wrapped region, rendered as ordinary light DOM; `overlay`
overrides the localized accept/reject overlay text.

**CSS parts:** `base` (wraps the default slot and the overlay), `overlay` (the drag-over overlay,
layered above the slotted content via `position: absolute; inset: 0`, hidden outside an active drag
session), `overlay-icon`, `overlay-text`, `status` (a visually-hidden, `aria-hidden` mirror of the
drag state and counts — announcements go through the shared light-DOM regions, same as
`lr-file-input`), `rejection` (the first 20 rejection reasons, followed by a localized count of further rejections).

**CSS custom states:** `dragging`, matching `lr-file-input`'s; `targeted` while `for`/`target`
resolves to an element the zone is attached to.

A targeted overlay uses `--lr-drop-zone-overlay-z-index`, which defaults to `--lr-layer-dropdown`. In forced colors, accepted drags have a double border and rejected drags have a dotted border.

**Themeable custom properties:** `--lr-drop-zone-radius` (default `var(--lr-radius)`),
`--lr-drop-zone-overlay-border-color` (default `var(--lr-color-brand)`, the dashed overlay border in
its neutral drag state, before an accept/reject verdict) and `--lr-drop-zone-overlay-bg` (default
`color-mix(in srgb, var(--lr-color-brand) 8%, transparent)`, that same neutral state's fill),
`--lr-drop-zone-overlay-color` (default `var(--lr-color-text)`, the text and icon foreground
in all drag states),
`--lr-drop-zone-overlay-font-size` (default `var(--lr-font-size-md-sm)`, retuned per `size` tier),
`--lr-drop-zone-overlay-icon-size` (default `var(--lr-font-size-xl)`, retuned per `size` tier),
`--lr-drop-zone-overlay-padding` (default `var(--lr-space-l)`, retuned per `size` tier),
`--lr-drop-zone-overlay-gap` (default `var(--lr-space-xs)`), and the drag accept/reject highlight —
`--lr-drop-zone-accept-border-color`/`--lr-drop-zone-accept-bg` (defaults `var(--lr-color-success)`/
`color-mix(in srgb, var(--lr-color-success) 12%, transparent)`) and
`--lr-drop-zone-reject-border-color`/`--lr-drop-zone-reject-bg` (defaults `var(--lr-color-danger)`/
`color-mix(in srgb, var(--lr-color-danger) 12%, transparent)`) — independently overridable on the
element or any ancestor, mirroring `lr-file-input`'s equivalent hooks.
When customizing the overlay fill or foreground, check their contrast against the surface beneath
the veil, including each accept or reject fill that you use.

**Optional peer deps:** none.

```html
<lr-drop-zone id="chat-surface" accept="image/*,.pdf" max-files="5">
  <div class="chat-panel">
    <!-- an existing chat composer / viewport, unrelated to this component -->
  </div>
</lr-drop-zone>
<script>
  document.querySelector("#chat-surface").addEventListener("lr-files", (e) => {
    console.log("accepted:", e.detail.files, "rejected:", e.detail.rejected);
  });
</script>
```

Composing `lr-file-input` inside the wrapped region gives that region both a click-to-browse picker
and a drop target covering the whole surrounding panel. A drop on the nested input is handled by the
input alone (the zone only ends its own drag session), so one drop fires one `lr-files`; the nested
input's and `lr-attachment-trigger`'s `lr-files` still bubble through the zone with the same detail
shape, so check `event.target` when a zone-level listener must react to the zone's own drops only:

```html
<lr-drop-zone>
  <div class="chat-panel">
    <lr-file-input></lr-file-input>
  </div>
</lr-drop-zone>
```

Attaching to an existing, statically rendered region without wrapping it — the region keeps its own
layout tree, and the zone's script can load after first paint:

```html
<section id="chat-area"><!-- server-rendered chat --></section>
<lr-drop-zone for="chat-area" multiple></lr-drop-zone>
```

**Known gotchas:**

- Only file drags are claimed: a text or link drag (and any drag while `disabled` without `block-when-disabled`) is left to the
  browser, so an `<input>` or `<textarea>` inside a large region still accepts ordinary drops. The
  zone accepts no non-file payloads.
- In `for`/`target` mode the overlay is a fixed box stacked by `--lr-drop-zone-overlay-z-index`
  (default `var(--lr-layer-dropdown)`) and painted in the zone's own place in the tree. That token
  orders the overlay only within the stacking context that contains the zone: raise it when
  positioned descendants of the region cover the overlay. No value lifts the overlay out of that
  context, so it stays behind a region in a modal dialog, popover or other top-layer element, and
  behind a region whose ancestor forms a higher stacking context. Place the `lr-drop-zone` inside
  that dialog, popover or ancestor, next to the region. The overlay never takes pointer events, so drags keep reaching the
  region. A visible `rejection` list renders where the zone itself sits.
- No paste-from-clipboard handling (unlike `lr-file-input`, which accepts pasted files unless
  `without-paste` is set) — this component is drag/drop only.
- Dragged folders are traversed recursively while `multiple` (not the default here), with the same
  10,000-entry budget and `'read'`/`'limit'` failure reasons as `lr-file-input`. While not
  `multiple`, a dropped folder is rejected outright with reason `'directory'`.

---
