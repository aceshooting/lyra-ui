<!-- GENERATED from llms/forms/lr-signature-pad.md -->

# `lr-signature-pad`

- **Import** `import '@aceshooting/lyra-ui/components/lr-signature-pad.js';` (stable alias, registers tag)
- **Class** `LyraSignaturePad`, unregistered from `@aceshooting/lyra-ui/components/forms/signature-pad/signature-pad.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `26.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 24 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-signature-pad`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form control that captures a drawn signature with a mouse, touch, a stylus or the keyboard and
submits it as a PNG data URL. Strokes are stored as fractions of the pad box and drawn as SVG, so a
resize, zoom or theme change never redraws or distorts them; the surface fills its allocation's
inline size at a fixed aspect ratio. Pressure-sensitive ink, undo, image import and colour pickers
are out of scope.

**Form behaviour.** An empty pad submits **no** `FormData` entry; a signed pad submits `value`.
`required` makes an empty pad `valueMissing` ("This field is required.", anchored to the surface).
`form.reset()` clears it, browser form-state restoration brings the strokes back, and a
`<fieldset disabled>` disables it like its own `disabled`. It publishes the shared `:state()` set
(`required`, `optional`, `valid`, `invalid`, `user-valid`, `user-invalid`) and the cancelable
`lr-invalid` alias.

**Keyboard and assistive technology.** The surface is one tab stop with `role="application"` and the
role description "signature pad". An empty `aria-label` clears the name. Whitespace alone falls back to the visible label, then
"Signature". The focused surface follows the host’s `aria-describedby` references as they change,
then announces the error, the hint, the keyboard instructions and its state ("No signature",
"Signed, 2 strokes"). The arrow keys move a visible pen cursor by 1 % of the box (10 % with Shift),
Space or Enter lowers or lifts the pen, moves draw while it is down, and Escape lifts it. Pen changes
are announced through the shared polite live region. **The arrow keys keep their physical direction
under `dir="rtl"`**: the deliberate exception to the ArrowLeft/ArrowRight swap, because a signature
must never be mirrored.

`appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`,
`'plain'` or `'accent'`, painting the drawing surface exactly like `lr-input`'s `appearance`. The
property and the attribute are equivalent: `el.appearance = 'filled'` repaints the drawing surface.

**Properties:**

- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — `'hidden'` removes the label visually while it stays the accessible name; hint, error and required semantics are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `'start'` puts the label in an inline-start column with hint and error under the field (see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement)).
- `readonly` (default `false`) keeps the signature focusable and submittable while blocking drawing
  and clearing. Setting it, or disabling the pad or its fieldset, discards an in-progress stroke.

- `name: string = ''` (reflected) — the form entry name.
- `label: string = ''` — visible label text, before the `label` slot.
- `hint: string = ''` — hint text, before the `hint` slot.
- `errorText: string = ''` (attribute `error-text`) — error text, before the `error` slot.
- `required: boolean = false` (reflected) — an empty pad is `valueMissing`.
- `disabled: boolean = false` (reflected) — blocks drawing and clearing and removes the surface from
  the tab order.
- `strokes: readonly SignatureStroke[]` — the signature, empty by default. Assign saved strokes to
  restore one: own data is copied without invoking accessors or iterators, non-finite points are
  dropped, and coordinates are clamped to 0–1. Only the first `SIGNATURE_PAD_MAX_STROKES` (256)
  stroke positions and `SIGNATURE_PAD_MAX_POINTS` (2048) point positions per stroke are inspected.
  Drawing follows the same limits. A polite announcement reports a refused stroke or the first
  refused point in the active stroke.
  Assigning the current array is a no-op.
- `value: string` (read-only) — PNG data URL, `''` while empty: black ink on a transparent
  background, 1024 px on the long side at the surface's last measured aspect ratio (3:1 before the
  first layout). It never depends on `devicePixelRatio`, the theme or the rendered size, so the same
  strokes give the same PNG on any screen.
- There is no default value: `form.reset()` clears every stroke.
- `form` — the owning form; assign a form element or its `id` (reflected to `form`) to associate
  the pad with a form elsewhere in the document.
- `validity`, `validationMessage`, `willValidate`, `labels` (read-only) — the native form-control
  readbacks.
- `effectiveDisabled` (read-only `boolean`) — own `disabled` or an ancestor `<fieldset disabled>`.
- `customError: string | null` (attribute `custom-error`, reflected) — the consumer validation
  message; setting it is `setCustomValidity()`, and `null` or `''` clears it.

**Methods:** `clear()` removes every stroke without firing events. `checkValidity()`,
`reportValidity()`, `setCustomValidity(message)` and `resetValidity()` follow the native contract:
`resetValidity()` clears only consumer-supplied custom validity and recomputes the current intrinsic
constraints without changing `strokes` or interaction state; a pad barred from
validation (disabled, readonly, or inside a disabled fieldset) reports valid, and `reportValidity()` then does
not count as interaction. `getForm()` returns the resolved form owner. Drawing, clearing, focus and
the keyboard pen refuse in the same task an ancestor fieldset is disabled, and disabling the pad
mid-stroke discards the stroke and releases its pointer capture. `focus(options?)`
and `click()` focus the drawing surface (both do nothing while disabled), and `blur()` blurs whichever internal control (surface or Clear
button) holds focus.
When emptying the pad (the Clear button, `clear()`, a reset or restore, or assigning empty
`strokes`) or `readonly` disables a
focused Clear button, focus moves to the drawing surface instead of dropping to the page.

**Events:**

- `focus` — native focus event relayed when focus enters the pad from outside (moving focus between
  the surface and Clear button does not emit it).
- `blur` — native blur event relayed when focus leaves the pad to outside (moving focus between the
  surface and Clear button does not emit it).
- `lr-clear` follows the change pair when the user empties the pad with its Clear button.
- `change` — native event, after the user finishes a stroke or clears the pad. Releasing the
  pointer, cancelling it, or losing capture commits the portion drawn so far exactly once. A
  pointer the browser cannot capture still ends its stroke wherever it is released; released
  outside the page, its stroke ends on its next buttonless move or the next pointer press. Points
  are measured against the surface's current position, so a scroll mid-stroke keeps the ink under
  the pointer. Lifting the keyboard pen also commits the stroke.
- `lr-change` — not cancelable, `detail: { value }` carrying the current PNG data URL (or `''` when cleared); fired with every `change`.
- `lr-invalid` — cancelable; the validity alias.

Assigning `strokes`, `clear()`, a form reset and state restoration fire none of them.

**Types:** `SignatureStroke = ReadonlyArray<readonly [number, number]>` (one stroke's `[x, y]` points
as fractions of the box) and `LyraSignaturePadEventMap`; constants `SIGNATURE_PAD_MAX_STROKES` and
`SIGNATURE_PAD_MAX_POINTS`.

**Slots:** `label`, `hint`, `error` — rich content after the matching text property.

**CSS parts:** `form-control`, `form-control-label`, `base` (the surface and the clear button),
`surface`, `cursor` (shown while the surface has keyboard focus), `clear-button`, `error`, `hint`.

**Themeable custom properties** (not declared on the host): `--lr-signature-pad-ink` (default
`var(--lr-color-text)`), `--lr-signature-pad-stroke-width` (default
`var(--lr-border-width-medium)`) and `--lr-signature-pad-aspect-ratio` (default `3 / 1`).
`--lr-signature-pad-fill`, `--lr-signature-pad-border-color` and `--lr-signature-pad-radius`
style the drawing surface. Use `--lr-signature-pad-hover-border-color` and
`--lr-signature-pad-invalid-border-color` for its hover and validation states. The invalid border
falls back to `--lr-form-control-invalid-border-color`, then `--lr-color-danger`, and yields while
the surface holds focus.
`--lr-signature-pad-clear-hover-bg` and `--lr-signature-pad-clear-active-bg` set the clear
button's hover and pressed backgrounds independently. The
required marker takes the shared `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` (see
[The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker)).

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-signature-pad.js';
</script>

<form>
  <lr-signature-pad name="signature" label="Signature" hint="Sign inside the box." required></lr-signature-pad>
  <button>Submit</button>
</form>
```

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
