<!-- GENERATED from llms/overlays/lr-help.md -->

# `lr-help`

- **Import** `import '@aceshooting/lyra-ui/components/lr-help.js';` (stable alias, registers tag)
- **Class** `LyraHelp`, unregistered from `@aceshooting/lyra-ui/components/overlays/help/help.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `experimental` since `32.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 5 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-help`

A compact "?" explanation disclosure: an `<lr-icon-button>` trigger that opens an `<lr-popover>`
holding the slotted explanation. Use it beside headings and table headers, in `<lr-stat>`'s
`actions` slot, or in `<lr-card>`'s `header-actions` slot, instead of hand-rolling a focus-ring
button around a popover.

**Properties:**

- `label: string = ''` — accessible name of the trigger and its explanation popup. A host
  `aria-label` with text wins over it; blank uses the localized `details` message (`'Details'` in
  English).
- `placement: Placement = 'top'` (reflected) — preferred side of the explanation; flips when space
  is short and mirrors under RTL.
- `trigger: string = 'click focus'` — space-separated interactions that open the explanation, with
  `<lr-popover>`'s vocabulary (`click`, `hover`, `focus`, `manual`, `hover-card`).
- `showDelay: number = 0` (`show-delay`) and `hideDelay: number = 0` (`hide-delay`) — milliseconds
  before a hover or focus reveal, and before the close once that interaction ends.
- `hoverBridge: boolean = false` (`hover-bridge`, reflected) — with `hover` in `trigger`, bridges
  the gap so a pointer travelling onto the bubble keeps it open.
- `group: string = ''` — opening one explanation closes any other open popover or help
  in the same named group.
- `icon: string = ''` and `library?: string` — a named glyph (resolved like `<lr-icon-button>`'s
  `icon`) that replaces the built-in "?". Decorative; the trigger keeps its `label` or localized
  name. A name that resolves in no library keeps the "?", and a development build warns once per
  name; registering or removing that library later updates the glyph. `lr-help.js` registers
  `<lr-icon>`, so a built-in name renders without another import.
- `topLayer: boolean = false` (`top-layer`, reflected) — shows the open explanation in the browser
  top layer, forwarded to `<lr-popover>`'s `top-layer`. Use it for a help inside a fixed or sticky
  header or toolbar whose stacking context would otherwise cover the bubble.
- `open: boolean = false` (reflected) — whether the explanation is open. Setting it runs the same
  `lr-show`/`lr-hide` lifecycle as `show()` and `hide()`.
- `disabled: boolean = false` (reflected) — disables the trigger. Setting it closes an open
  explanation and keeps it closed until it is cleared.

**Behavior:** a click or Enter/Space opens the explanation and pins it until a second activation,
Escape, or a click outside. Keyboard focus alone reveals it without moving focus (tooltip rules);
pointer focus does not, whatever `trigger` lists. Escape closes it through the shared overlay
manager and keeps focus on the trigger. With `hover` added, pointer rest reveals it and leaving both
trigger and bubble closes it after `hide-delay`; a click pins it. One touch tap is one opening.
Keep the default localized name rather than repeating the heading text in `label`, so the heading
is not announced twice. The composed popover resets inherited prose typography (`white-space`,
`overflow-wrap`, `text-align`, `text-transform`, `letter-spacing`, `font-weight`) so placing
`<lr-help>` inside uppercase, nowrap, or bold headings and table headers keeps explanation prose
legible.

**Methods:** `show(options?)` opens the explanation popover and resolves after `lr-after-show`,
`hide(options?)` closes it and resolves after `lr-after-hide`, and `toggle()` toggles it.
`focus(options?)`, `blur()` and `click()` forward to the internal trigger button.

**Events:** `lr-show` (cancelable — `preventDefault()` keeps it closed), `lr-after-show`, `lr-hide`
(cancelable unless `disabled` — `preventDefault()` keeps it open), and `lr-after-hide`, bubbling from the composed
`<lr-popover>` targeted at `<lr-help>`.

**Slots:** default — the explanation; `icon` — decorative content replacing the "?" (and any
`icon` glyph), hidden from assistive technology, inert, and sized by `--lr-help-icon-size` when it
uses `em` units.

**CSS parts:** `trigger` (the `<lr-icon-button>` host), `trigger-control` (its native button),
`popover` (the `<lr-popover>` host), `popup` and `content` (forwarded from the popover).

**CSS custom properties:** `--lr-help-icon-size` (default `var(--lr-size-1em)`),
`--lr-help-max-inline-size` (default `var(--lr-size-20rem)`), and `--lr-help-trigger-size`
(default: inherited `--lr-icon-button-size-scope`, else `--lr-theme-icon-button-size`, else
`var(--lr-size-2-25rem)`, and at least 2.75rem on touch screens — sizes the trigger
hit box without clobbering an ancestor `--lr-icon-button-size-scope`); the trigger also reads every
`--lr-icon-button-*` token.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-help.js';
</script>

<h3>Monthly active users <lr-help label="About monthly active users">Distinct accounts that signed in during the last 30 days.</lr-help></h3>

<h3>Revenue <lr-help trigger="hover focus click" hover-bridge hide-delay="150" group="metric-help">Invoiced amounts net of refunds.</lr-help></h3>

<header class="sticky-toolbar">
  Usage <lr-help icon="calendar" top-layer>Counted per calendar month.</lr-help>
</header>

<lr-stat label="Uptime" value="99.95" unit="%">
  <lr-help slot="actions">Share of one-minute probes that succeeded this month.</lr-help>
</lr-stat>
```
