<!-- GENERATED from llms/forms/lr-toggle.md -->

# `lr-toggle`

- **Import** `import '@aceshooting/lyra-ui/components/lr-toggle.js';` (stable alias, registers tag)
- **Class** `LyraToggle`, unregistered from `@aceshooting/lyra-ui/components/forms/toggle/toggle.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `21.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-toggle`

The live `:state(pressed)` hook follows user and programmatic `pressed` writes; the reflected
`pressed` attribute remains available. State publication does not emit value events.

A two-state button that owns its `pressed` state — the self-managed counterpart of
`<lr-button aria-pressed>`. It renders a native `<button type="button">` whose `aria-pressed` is
always `"true"` or `"false"`, and takes the shared `variant`/`appearance`/`size` vocabulary. It is
not a form control: it is not form-associated and submits nothing, so an ancestor
`<fieldset disabled>` does not reach it and it is absent from `form.elements` (disable each toggle
explicitly). A value that must be submitted belongs on `lr-switch`, `lr-checkbox`,
`lr-checkbox-group` or `lr-radio-group`. For the same reason it renders no label/hint/error chrome:
its content is its name. For a tri-state `mixed` button use `<lr-button aria-pressed="mixed">`.

**Naming.** The accessible name comes from the host `aria-label` (forwarded by presence, including
an explicitly empty value), the host `aria-labelledby` (resolved onto the internal button through
`ariaLabelledByElements`, following same-ID replacement, reconnect and adoption, and winning over
`aria-label` and content per ARIA), or the content. A host `aria-describedby` is resolved onto the
internal button the same way. An **icon-only** toggle must be named by one of those — a labelled
icon (`<lr-icon label="Bold">`) or visually hidden text also works — and there is deliberately no
generic fallback name. **Keep the label constant while `pressed` changes** (WAI-ARIA APG toggle
button): state is conveyed by `aria-pressed` alone, so a "Mute"/"Unmute" swap is wrong. A host
`aria-pressed` is not supported — the host has no role; use `pressed`.

In a compact toggle, graphic-only start and end adornments keep their width up to the available
row width. Text-bearing adornments remain capped so they leave space for the label.

With a `data-compact` attribute on the host and one `lr-icon`, `svg` or `img` in `start`, only that graphic
is painted. The label stays the accessible name. A control without such a graphic keeps its label.
`lr-chat-composer toolbar-overflow="collapse"` sets the attribute on the controls of a crowded toolbar.

**Properties:**

- `pressed: boolean` (reflected, default `false`) — the toggle state. Programmatic writes are silent.
- `disabled: boolean = false` (reflected) — an owning group's `disabled` is projected without
  changing it.
- `value: string = ''` — item identity inside an `lr-toggle-group`, echoed in event details; never
  submitted. Removing the `value` attribute or assigning `null`/`undefined` restores `''`.
- `variant: LyraVariant` (reflected, default `'neutral'`) — the semantic row for the pressed fill and
  indicator. Unsupported values fall back to `neutral`.
- `appearance: LyraToggleAppearance` (reflected, default `'plain'`) — `plain` (text-only chrome with a
  transparent border, so geometry matches) or `outlined` (a full `--lr-color-border` control
  boundary). Unsupported values fall back to `plain`.
- `size: LyraSize` (reflected, default `'m'`) — the shared ladder, accepting `2xs`/`xs`/`s`/`m`/`l`/`xl`
  and `small`/`medium`/`large`. Unsupported values fall back to `m`.
- `effectiveDisabled: boolean` (read-only) — `disabled` or an owning group's `disabled`.

**Events:**

- `lr-change-request` — cancelable; a user activation (click, Enter on keydown, Space on keyup, or host `click()`) is about to flip `pressed`.
- `lr-change` is the sole value notification after a committed user toggle.
- `lr-toolbar-actions-change` — no detail; the toggle joined or left an `lr-toggle-group`.
- `focus` / `blur` — relayed once from the internal button, bubbling and composed.

Both toggle events carry `detail: { pressed, value }` (`LyraToggleChangeDetail`). On the request,
`pressed` is the proposed state while the property still holds the old one; `preventDefault()` keeps
the current state and no `lr-change` follows, and a listener may instead resolve the request by
assigning `pressed` itself during the dispatch, which suppresses the built-in commit the same way;
a listener that disables, removes or adopts the toggle into another document also drops the commit. Neither fires for a
programmatic write or while disabled. The toggle never emits the library's
disclosure events `lr-toggle` or `lr-toggle-request`; its request is `lr-change-request`, as
on every other value control. **Inside an `lr-toggle-group` the group raises both events itself**, with
its own details, so listeners on an individual grouped toggle receive neither.

**Types:**

- `LyraToggleChangeDetail { readonly pressed: boolean; readonly value: string }` — the detail of
  `lr-change-request` and `lr-change`.
- `LyraToggleAppearance = 'plain' | 'outlined'` — the `appearance` set.
- `LyraToggleEventMap` — the typed event map for `addEventListener`.

**Methods:** `focus(options?)`, `blur()` and `click()` forward to the internal button; `click()` runs
the full activation path (request, then `lr-change`), and `focus()`/`click()` are no-ops while
disabled. `getToolbarActions()` implements the `lr-message-actions` logical-toolbar protocol: a
standalone toggle returns one stable action (`id: 'toggle'`) that leases the internal button's
`tabindex`, so a slotted pin or read-aloud toggle shares the toolbar's single roving tab stop. A
grouped toggle returns `[]`, because the group owns that tab stop.

**Slots:** default — the label or icon content; `start` — leading adornment; `end` — trailing
adornment. `start` and `end` are hidden while empty.

**CSS parts:** `base` / `button` (both on the native button), `start`, `label` (a long label
ellipsizes), `end`. There are no state parts: style the reflected host attribute
(`lr-toggle[pressed]::part(button)`).

**Hit area.** Unlike `lr-icon-button`, the toggle keeps the size ladder, including for icon-only
content. Every tier floors both axes at 1.5rem (24px, the WCAG 2.5.8 minimum) and an icon-only
toggle is at least square; the default `m` tier equals the 2.25rem (36px) `--lr-icon-button-size`
floor; under a coarse pointer every tier floors at 2.75rem (44px). Only fine-pointer `2xs`/`xs`/`s`
sit below it — keep `m` or larger, or use `lr-icon-button` with a consumer-managed `aria-pressed`,
where the icon-button floor matters.

**Pressed look.** The pressed state paints `--lr-color-fill-quiet` from the `variant` row plus a loud
`--lr-color-border-loud` border. That border is the state's 3:1 non-text indicator (WCAG 1.4.11): a
quiet fill alone is not. Override it through `--lr-toggle-pressed-border-color` if you accept that
trade-off. Under forced colours the pressed state paints `Highlight`/`HighlightText`, unpressed hover
and press get outline affordances, and disabled toggles read as `GrayText` at full opacity.

**Themeable custom properties** (not declared on the host, so ancestor values win):
`--lr-toggle-radius` (default `var(--lr-form-control-radius)`), `--lr-toggle-padding-inline`
(default `var(--lr-space-s)`), `--lr-toggle-min-inline-size` (unset; a minimum inline size that only
raises the built-in floor, the larger of the control height and `1.5rem`), `--lr-toggle-gap` (default `var(--lr-form-control-gap)`),
`--lr-toggle-color` (default `var(--lr-color-text)`), `--lr-toggle-bg` (default
`transparent`), `--lr-toggle-border-color` (built-in default transparent for `plain`,
`var(--lr-color-border)` for `outlined`), `--lr-toggle-hover-bg` (default
`color-mix(in oklab, var(--lr-toggle-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-hover))`,
the unpressed pointer fill only), `--lr-toggle-pressed-hover-bg` (default a hover mix of
`--lr-toggle-pressed-bg`, falling back to `var(--lr-color-fill-quiet)`, the pressed pointer fill),
`--lr-toggle-pressed-bg` (default `var(--lr-color-fill-quiet)`), `--lr-toggle-pressed-color`
(default `var(--lr-color-on-quiet)`) and `--lr-toggle-pressed-border-color` (default
`var(--lr-color-border-loud)`).

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-toggle.js';
</script>

<lr-toggle value="bold">Bold</lr-toggle>
<lr-toggle aria-label="Pin message" value="pin" pressed>
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 7 4 3v2H6v-2l4-3z"></path></svg>
</lr-toggle>
```
