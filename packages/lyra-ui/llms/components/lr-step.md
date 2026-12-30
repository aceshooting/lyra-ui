<!-- GENERATED from llms/layout/lr-step.md -->

# `lr-step`

- **Import** `import '@aceshooting/lyra-ui/components/lr-step.js';` (stable alias, registers tag)
- **Class** `LyraStep`, unregistered from `@aceshooting/lyra-ui/components/layout/stepper/step.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `experimental` since `32.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 9 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-step`

One stage inside a child-driven `<lr-stepper>`: marker (number, check mark, spinner or `icon` slot),
label, optional description and status text. Mirrors `wa-step`. Granular import:
`@aceshooting/lyra-ui/components/lr-step.js`.

**Properties:** `name: string = ''` (reflected; matched by the stepper's `active`, `goTo()` and events);
`completed`, `loading` (spinner, `aria-busy`), `disabled` (unreachable, disables the button if present) — booleans, reflected; `variant: 'neutral' | 'brand' | 'success' | 'warning' |
'danger' = 'brand'` (cosmetic marker color; an upcoming `brand` step keeps a neutral outline, and
`neutral` paints from the neutral normal fill and border rather than the brand-tied loud tier; an
unsupported or removed value, from markup or script, falls back to `brand`, as an unsupported
`attention` does to `none`);
`attention: 'none' | 'pulse' | 'bounce' = 'none'` (marker animation, off when the application scope or system requests reduced motion);
`active` (reflected; the stepper keeps it in sync); `with-description`
(server rendering hint). The stepper sets the step's number, `locked` state (a `linear` stepper) and
`clickable`. A step with `aria-hidden="true"` keeps its number but has no button or `:state(clickable)`.

More properties: `focus` (`focus()`): Focuses the button if present, otherwise the host.
Calls before the first render take effect after it. `blur()` releases that button.
`withDescription` (attribute `with-description`, default `false`): Server rendering only: set it
when a `description` is slotted so the server markup includes it before hydration.

**Slots:** default (label), `description`, `icon` (replaces number/check/spinner).
**CSS parts:** `step`, `connector` (both half lines), `button` (only for steps with `:state(clickable)`),
`marker`, `spinner`, `content`, `label`, `status` (visually hidden: Completed, Loading, Unavailable,
Locked or Not started), `description`. **Custom property:** `--lr-step-pulse-color` (legacy
`--pulse-color` accepted as fallback; `--lr-step-pulse-color` wins when both are set); layout hooks
are the stepper's `--lr-stepper-*` properties (which win over their unprefixed fallback aliases). **Custom states:** `:state(active)`, `:state(completed)`,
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
