<!-- GENERATED from llms/forms/lr-icon-button.md -->

# `lr-icon-button`

- **Import** `import '@aceshooting/lyra-ui/components/lr-icon-button.js';` (stable alias, registers tag)
- **Class** `LyraIconButton`, unregistered from `@aceshooting/lyra-ui/components/forms/icon-button/icon-button.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 4 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-icon-button`

Host `aria-keyshortcuts` is forwarded reactively to the internal native button or link, including
attribute removal and button/link presentation changes.

An accessible icon-only action/link with a native `<button>` inside. It is deliberately not a
form-associated submitter; use `<lr-button circle type="submit|reset">` with an icon-only default
slot when a form action is required. Because it is not form-associated, an ancestor
`<fieldset disabled>` does not disable it and it is absent from `form.elements`; set `disabled`
directly on each icon button.

External descriptions follow the current source element identity when an element with the same ID
replaces it, when a source is removed or reinserted, and when the control reconnects or moves to
another document. Host-root lookup and ordering follow the current `aria-describedby` list,
including unresolved IDs and duplicates. Switching between native button and anchor modes keeps the
relationship on the current action. Existing accessible names and `aria-controls` relationships
retain their separate contracts.

Its public `--lr-icon-button-*` theme inputs stay undeclared on the host, so an ancestor theme
wrapper can override the built-in fallbacks; a value set directly on the element still wins.

Host `aria-labelledby` IDREFs are resolved onto the internal control through
`ariaLabelledByElements`, so a composing component can name the button from elements in its own
shadow root — an idref cannot cross that boundary, the reflected element reference can. Per ARIA it
wins over `aria-label`/`label` and the localized fallback name.

**Lean registration entry.** `components/lr-icon-button.js` eagerly imports
`<lr-icon>` so the nested glyph paints synchronously. A consumer who only ever slots their
own SVG can import `components/forms/icon-button/icon-button-register.js` instead, which registers
`<lr-icon-button>` and nothing else — no `<lr-icon>` implementation in the entry chunk and no
unreachable sanitizer chunk. To use `icon`, `path` or `src` with the lean entry, also register
`<lr-icon>`.

**Properties:**

- `icon: string = ''` — an `lr-icon` glyph name (see `llms/components/lr-icon.md`)
- `name: string = ''` — Shoelace alias for `icon`; reads and writes stay synchronized. Assigning
  the upstream `undefined` spelling clears both names to the canonical `''` read value
- `path: string = ''` — raw SVG path data in the nested icon's `0 0 24 24` viewBox.
  The nested icon resolves the registered library or `src` first. With no resolved source, the
  path takes precedence over a built-in glyph. Use a complete slotted
  `<svg>` for other viewBoxes. The path inherits the glyph's size and color, and the native
  action receives its accessible name from `aria-label` or `label`.
- `library?: string` / `src?: string` — forwarded to the nested `lr-icon`, preserving Shoelace
  icon-library and remote-SVG markup. Remote SVG loading inherits `lr-icon`'s URL, byte-ceiling,
  sanitization, and stale-generation guards
- `flip?: LyraIconFlip` / `rotate: number = 0` — `lr-icon`'s `flip`/`rotate` semantics; unset by
  default. `flip="rtl"` mirrors the glyph only under a right-to-left direction, so a directional
  chevron follows reading order. The nested `lr-icon` receives both settings.
  slotted custom icon content (an `<svg>`, an `lr-icon`, bare geometry) is transformed as one group
  by its internal wrapper, so a slotted directional glyph mirrors without app code, and nothing is
  transformed twice
- `accessibleLabel: string = ''` (attribute: `aria-label`) — the typed override for the button's
  accessible name; wins over `label`
- `label: string = ''` — accessible name when `accessibleLabel` is unset
- `badge: number = 0` — positive count rendered at the top inline-end corner in the `badge` part.
  Blank, invalid, and nonpositive values hide it.
- `badgeMax: number = 99` (attribute: `badge-max`) — largest count displayed in full. A count of
  120 displays “99+” by default. Override the visible cap pattern with
  `strings.iconButtonBadgeOverflow` (`{max}`). The accessible name includes the localized exact count.
- `badgeAttention: boolean = false` (attribute: `badge-attention`) — pulse once per count change
  when reduced motion is off.
- `disabled: boolean = false` (reflected)
- `href?: string`, `target?: string`, `download?: string` — a safe `href` (the same
  `http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/relative allowlist as `<lr-button>`) renders a native anchor;
  `target` force-adds the non-removable `noopener noreferrer` guard, and download presence (including `download=""`)
  selects the stricter downloadable-URL allowlist. A disabled link keeps the anchor but removes
  `href`; it takes no `tabindex`, so it cannot take focus, and its clicks do not reach host
  listeners
- `rel?: string` — author relationship tokens for the anchor (no default), e.g. `nofollow me`.
  `opener` is always stripped; with `target` set the `noopener noreferrer` guard is merged in

The accessible name is the host `aria-label` (forwarded by presence, so an explicitly empty value
stays empty; whitespace-only is ignored), then `label`, then a name the slotted content already carries — visible text, an
`aria-label` or an `alt` (for example `<span>Close</span>` or `<svg role="img" aria-label="Close">`).
Only when none of them supplies one does it fall back to the localized `iconButtonLabel` string
rather than being empty — override it per instance with `.strings` or app-wide with
`registerLyraLocale()` (see `llms/shared/localization-and-rtl.md`); don't rely on the fallback for a button whose purpose
isn't generic. Text that never renders (an exported SVG's inline `<style>`, `<script>`, `<template>`,
`<noscript>`, `<defs>`) does not count, while text a slotted custom element renders through its own
`<slot>` does. Slotted content is re-checked on `slotchange`, not on text edits inside it.

For icon-only toggles (mute, favorite, pin), assign the non-reflected `pressed` property (`true`,
`false`, `'mixed'` or `null`), as on `lr-button`; it renders `aria-pressed` on the internal
`<button>` and wins over a host `aria-pressed` attribute.

Host `aria-haspopup` and `aria-expanded` values are forwarded reactively to the shadow-internal
native button. `aria-pressed` (`true`, `false`, `mixed`) supports icon-only toggle actions such as
mute, favorite, or pin, and reaches the `<button>` rendering only — a link icon-button (`href` set)
never receives it, since `role="link"` has no pressed state; `aria-current` (`page`, `step`,
`location`, `date`, `time`, `true`, `false`) is global and supports current-item icon buttons such
as an active nav/pagination target in both renderings. Both follow attribute
changes, removal, and button/link replacement without changing the native role of an enabled
control; an empty or unsupported token is omitted — mirroring `lr-button`'s own
`aria-pressed`/`aria-current` forwarding. A disabled link icon-button drops `href` and renders an
explicit `role="link"` in place of the implicit role that goes with it, keeping its forwarded
accessible name legal. Host `aria-describedby` targets in the host's own root are resolved through
`ariaDescribedByElements`; the raw IDs are never copied onto the internal control, so a dangling or
removed target leaves no unresolvable reference behind. Host `aria-controls` targets use the corresponding
`ariaControlsElements` API, so using `<lr-icon-button slot="trigger">` inside `<lr-menu>` exposes
the menu relationship and expanded state on the element that actually receives focus. Supporting
browsers intentionally clear each serialized internal IDREF attribute after its explicit element
list is assigned. Browsers without those APIs retain the forwarded string attributes as
best-effort fallbacks.
For an icon-only toggle that owns its pressed state (with a vetoable request and `lr-change`), use
`lr-toggle` with a host `aria-label` instead of managing `aria-pressed` yourself.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the native interactive root,
activating the action button or a safe anchor through the same path as pointer/keyboard input.
`getToolbarActions(): readonly LyraToolbarAction[]` contributes this control as one logical action
to `<lr-message-actions>` and any other `LyraToolbarAction` toolbar. A roving-tabindex owner needs
it: writing `tabindex` on a custom-element host neither adds nor removes its shadow-internal
button's tab stop, so without it a slotted icon button either stays permanently tabbable or drops
out of the toolbar's stop list. A disabled link holds no leased `tabindex`, so it stays
unfocusable, and the toolbar's value applies again once it is enabled. `control: HTMLButtonElement | HTMLAnchorElement | null` (read-only)
is the internal native control that owns the role, for projecting a host IDREF relationship onto it;
it is `null` before the first render, mirroring `<lr-virtual-list>`'s `scrollContainer`.

**Events:** a plain native `click` crosses the shadow boundary unmodified. The internal button's
`focus` and `blur` are re-dispatched from the host as bubbling, composed events.

**Slots:** (default) — custom icon content. It is rendered **beside** the `icon` glyph, as a
sibling of it, not piped through `<lr-icon>`: the internal `<lr-icon>` mounts only when `icon` (or
`name`), `path` or `src` is set, so with all of them empty your content is the button's only child. That is what lets a
complete element — an `<svg>`, an `<img>`, an `<lr-flag>` — render at its own natural aspect ratio
instead of being forced into a 1:1 box. Setting both `icon` and slotted content renders both, side
by side. The native control allows overflow. A glow painted around slotted content
therefore keeps its full silhouette instead of being cut to the glyph's box. The
`gemstoneAccentPicker` trigger's `gemstoneSelectedGlyphStyles` halo relies on this.

**Bare SVG geometry fallback:** slotted bare SVG _geometry_ (`path`, `circle`, `rect`, `line`,
`polygon`, `polyline`, `ellipse`, `g`, `use`) with no enclosing `<svg>` of its own (whether or not
`icon` is also set) has no real SVG parent as parsed, and is detected and cloned into an internal
`[part="fallback"]` SVG-namespaced element so it still paints — the same fallback `<lr-icon>`'s own
custom-content slot uses. The `[part="fallback"]` svg carries the same `fill="none"
stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"` defaults
`<lr-icon>`'s own wrapper svg does, so bare stroke-style geometry (the common lucide/feather/tabler
path-data shape, which carries no fill/stroke of its own) renders outlined instead of as a solid
shape; an explicit `fill`/`stroke`/etc. already present on the slotted node still wins for that
node. This is narrowly scoped to that whitelist: a complete `<svg>`, `<img>`, or custom element
(e.g. `<lr-flag>`) is never touched by it and keeps rendering as an untouched sibling at its own
natural aspect ratio.

**CSS parts:** `base`/`button` (the same native button or anchor), `badge` (visible count indicator),
`fallback` (present when a top-level slotted element needs the bare-geometry fallback).

`lr-icon-button` already rests plain (transparent fill, no border, inherited colour), so it needs
no appearance attribute or reset rules to sit quietly in a toolbar.

**An exact square.** Because `--lr-icon-button-padding-inline` defaults to `0`, a glyph smaller than
the floor makes the button exactly `--lr-icon-button-size` on both axes; no `::part(button)`
width/height rule is needed. Set the size on the element for one button, or
`--lr-icon-button-size-scope` on a wrapper for a toolbar, and keep the slotted glyph (or
`--lr-icon-size`) at or below it. The native button sets `line-height: 1`, so a glyph wrapped in an
inline element (a `<span>` around an `<svg>`) does not grow the box to the page's line-height at a
large root font size:

```html
<lr-icon-button icon="search" label="Search" style="--lr-icon-button-size: 2rem"></lr-icon-button>
```

Under a coarse pointer the ancestor levers still floor the box at the touch target; that is the
accessible behaviour, not a sizing bug. The same recipe gives `lr-locale-picker`'s flag-only
trigger an exact square through `--lr-locale-picker-trigger-height`.

**Themeable custom properties:** `--lr-icon-button-size` (default `2.25rem`) is the **minimum**
tappable inline and block size of the native button — a floor, not a fixed size. Content larger
than it grows the button and keeps its own aspect ratio; a small glyph pads out to it. It is a
library-wide token (declared on every `lr-*` host by the shared token layer, and the shared minimum tappable size
that several other components size their icon-only controls against), so overriding
`--lr-theme-icon-button-size` globally resizes all of them together. Keep the resolved value at or
above 24px — see `llms/shared/token-contracts.md`. **`--lr-icon-button-size` is element-scoped, unlike every other
token in this section:** the shared token layer re-declares it on every `lr-*` host's own `:host`,
so a rule that sets `--lr-icon-button-size` on an ancestor wrapper is reset the moment it crosses
into any intervening `lr-*` component and never reaches a `<lr-icon-button>` composed inside it
(e.g. one slotted through `<lr-popover>`). The three levers that actually reach it are: setting
`--lr-icon-button-size` directly on the icon button element itself, where no intervening component
sits between the rule and the property; setting `--lr-icon-button-size-scope` on any ancestor to
resize one subtree; or setting `--lr-theme-icon-button-size` on an ancestor to resize the whole
application. The shared layer reads the latter two through `var()` at every level, so both reach a
`<lr-icon-button>` composed inside another component, e.g. `<lr-copy-button>`/
`<lr-message-actions>` -- see `llms/shared/token-contracts.md` for the full scope table.

Lowering the floor for a dense action row below 24px is safe **only through the two ancestor
levers**. The coarse-pointer/no-hover media rule reads those, and floors the RENDERED hit area back
at 2.75rem/44px however far the override lowered it, so the control stays comfortably tappable the
moment the pointer reaching it is a finger rather than a mouse. It does **not** rescue
`--lr-icon-button-size` set directly on the element: that declaration comes from the outer tree and
outranks the shadow tree's own `:host` rule, so the media rule never wins and the rendered hit area
is exactly the value set -- `--lr-icon-button-size: 1rem` really does render a 16px target under a
coarse pointer, which fails WCAG 2.2 SC 2.5.8. Prefer `--lr-icon-button-size-scope` when the intent
is a denser row; reach for the element-scoped name only as a deliberate, localized trade-off. `--lr-icon-button-radius` (default
`--lr-radius`) is not re-declared anywhere in the shared layer, so — like every other token below —
it inherits normally from an ancestor even through an intervening component; it is the
`[part='button']` corner radius, retunable without a `::part(button)` rule — the same
`--lr-button-radius` pattern; `lr-icon-button` has no `size` tiers, so there is no per-tier gap
counterpart to it. The internal control sets `font: inherit`, so an `em`-sized slotted glyph takes
the surrounding text's font-size rather than the native button's UA default.

`--lr-icon-button-padding-inline` (default `0`) is the logical inline padding of the
`[part='button']` control, for a compact trigger that shows a short text value (a currency, unit or
locale code) instead of a square glyph. It inherits from an ancestor like the radius. The default
keeps an icon-only button at exactly its `--lr-icon-button-size` floor; padding adds to the
content, so a label grows the button and the hit-area floor still applies. Block padding stays 0.

```html
<lr-icon-button aria-label="Currency: euro" style="--lr-icon-button-padding-inline: var(--lr-space-s)">
  <span>€ EUR</span>
</lr-icon-button>
```

The rest come in resting/hover/pressed triples, each falling through to the next-quieter state so
setting only one still behaves:

- `--lr-icon-button-bg` (default `transparent`),
  `--lr-icon-button-hover-bg` (default `color-mix(in oklab, var(--lr-color-surface),
var(--lr-color-mix-partner) var(--lr-color-mix-hover))`) and
  `--lr-icon-button-active-bg` (the same mix at the stronger `--lr-color-mix-active` share,
  so a press reads as more than a hover) — the `[part='button']` background in each state.
- `--lr-icon-button-color` (default `inherit`), `--lr-icon-button-hover-color` (default
  `var(--lr-icon-button-color, inherit)`) and `--lr-icon-button-active-color` (default
  `var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))`) — the icon/text colour.
- `--lr-icon-button-border` (default `0`), `--lr-icon-button-hover-border` (default
  `var(--lr-icon-button-border, 0)`) and `--lr-icon-button-active-border` (default
  `var(--lr-icon-button-hover-border, var(--lr-icon-button-border, 0))`) — the _complete_ native
  border shorthand, replaced wholesale in each state rather than merged.

These are the same per-component indirection `lr-button`'s
`--lr-button-fill`/`--lr-button-on-fill` provide, letting a single button be bordered and tinted
without a `::part(button)` rule. All nine are undeclared by default and read as inline `var()`
fallbacks, so setting only the resting value carries through hover and press, and setting none of
them leaves rendering unchanged.

```html
<lr-icon-button name="search" library="default" label="Search"></lr-icon-button>
<lr-icon-button
  name="chevron-right"
  flip="rtl"
  label="Open documentation"
  href="https://example.com/docs"
  target="_blank"
></lr-icon-button>
<lr-icon-button flip="rtl" label="Next">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>
</lr-icon-button>
```
