<!-- GENERATED from llms/forms/lr-button.md -->

# `lr-button`

- **Import** `import '@aceshooting/lyra-ui/components/lr-button.js';` (stable alias, registers tag)
- **Class** `LyraButton`, unregistered from `@aceshooting/lyra-ui/components/forms/button/button.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 9 parts, 50 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-button-gap`, `--lr-button-outlined-fill`, `--lr-button-padding-block`, `--lr-button-shadow`; `caret`: `--lr-button-caret-display`; `end`: `--lr-button-label-grow`; `label`: `--lr-button-label-grow`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-button`

Renders a native `<button>` or, with a safe `href`, a native `<a>`. Submit/reset use the
browser-resolved form owner, including an external `form` owner, and run as default actions of the
composed `click`; `preventDefault()` vetoes them, while `stopPropagation()` alone does not. The
form's later `submit`/`reset` event can be canceled separately. A click listener that disables the
button or its fieldset, detaches it, or gives it an `href` cancels the pending submit/reset; `type`
and the form owner are read when the action runs, as a native button reads them. Link mode
navigates instead, and a disabled or loading link has `aria-disabled="true"` with no `href`, no
`tabindex` and no navigation: it cannot take focus, and its clicks do not reach host listeners.

Host `aria-keyshortcuts` and `aria-describedby` follow the internal button or link reactively.
Description IDs resolve in the host root, preserving order, unresolved IDs, and duplicates; source
replacement, removal, reconnection, and adoption update the relationship. Accessible names and
`aria-controls` have separate contracts below.
For toggle buttons, assign the non-reflected `pressed` property. It renders `aria-pressed` on the
internal native button without placing the state on the generic host. `null` leaves toggle mode
unset; an existing host `aria-pressed` attribute remains a compatibility fallback. Links never
receive toggle state. For example, `<lr-button .pressed=${isActive}>Bold</lr-button>` in a Lit
template binds an explicit boolean, including `false`.

`[part="label"]` shrink-wraps with `text-align: start`, keeping ellipsis at the trailing edge.
The icon and label stay centered under `--lr-button-justify`, separated by `--lr-button-gap`.
`with-caret` or an `end`/`suffix` adornment makes the label grow to pin trailing content; use
`--lr-button-label-grow: 1` to opt into that stretch or `0` to opt out.

A prerendered link or native button can take this look without hydration: the `utilities.css` class
`lr-button` (with `lr-<variant>`, `lr-size-<step>` and an appearance class) reads the same
`--lr-button-*` hooks and tokens. See [component looks without hydration](../shared/native-styles-and-utilities.md#component-looks-without-hydration-lr-button-and-lr-card).

**Properties:**

- `href?: string` — when set to a safe link URL (`http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/
  relative; see `safeActionLinkHref`), the root renders as an `<a href=…>` instead of a `<button>`.
  `tel:` and `sms:` hand off to the dialer or messaging app, like `mailto:` to the mail client
  (`<lr-button href="tel:+40700000100">Call</lr-button>`). Setting `download` narrows the allowlist
  to `http:`/`https:`/`blob:`/relative — a handoff names no retrievable bytes, so a `mailto:`,
  `tel:` or `sms:` href paired with `download` falls back to the native `<button>`. Unset (the default)
  renders a plain `<button>`, unchanged. `type` (submit/reset) has no effect while the anchor
  renders. While the button is disabled the anchor is rendered **without** `href` (keeping
  `aria-disabled="true"`), so it cannot navigate; it also uses `--lr-opacity-disabled`, a
  `not-allowed` cursor, and no hover/press feedback. An unsafe/unparseable value
  falls back to the native `<button>`
- `target?: string` — native anchor `target`, used only while `href` resolves to a link. Setting it
  (e.g. `'_blank'`) automatically force-adds `noopener noreferrer` to the rendered anchor's
  relationship tokens. Ignored in `<button>` mode
- `rel?: string` — independently settable native relationship tokens with no default. Author tokens
  such as `nofollow`, `me`, `license`, `external`, and `tag` are preserved on same-tab and targeted
  links. `opener` is always stripped, and whenever `target` is set the non-removable
  `noopener noreferrer` floor is merged in. When neither `target` nor author tokens are present the
  anchor omits `rel`
- `download?: string` — native anchor `download` attribute, used only while `href` resolves to a
  link. Presence remains meaningful when the value is empty: `download=""` derives a filename and
  still selects the stricter downloadable-URL policy. Ignored in `<button>` mode
- `variant: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' = 'neutral'` (reflected). Reads
  stay in Lyra's shared vocabulary; migrated Shoelace inputs normalize `default` → `neutral`,
  `primary` → `brand`, and `text` → neutral `appearance="plain"`. The Lyra/Web Awesome default is
  intentionally still `neutral`
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' | 'quiet' | 'link' =
'accent'` (reflected) — the shared fill vocabulary plus two button-specific tiers. `'accent'`
  takes the active `variant`'s **loud** fill
  (`--lr-button-accent-fill`) with the foreground guaranteed legible on it, while `'filled'` takes
  that variant's **quiet** tint (`--lr-button-fill`) — a secondary-action fill that still reads as a
  fill rather than as the page surface. `'filled-outlined'` is `'filled'`'s fill and
  foreground carrying the outlined tier's border colour, for a filled button that must still read as
  bounded on a same-toned surface. `'quiet'` is a de-emphasized tier:
  transparent background with a bordered, muted-text chrome; its text/border tokens are **not**
  variant-swapped, so `variant` has no effect on it.
  `'link'` is a true inline-link tier:
  zero chrome (no padding, border, border-radius, or `min-block-size` floor), underlined
  (`text-underline-offset: var(--lr-button-link-underline-offset, var(--lr-size-0-15rem))`), colored from `--lr-button-accent` (the same token `'plain'`
  uses, so `variant` still selects the link color) and inheriting the surrounding font-size/weight
  — for a text link that flows within a sentence rather than a button-shaped control. Declared
  after the per-`size` rules, so it overrides them whatever `size` is set. Unsupported values, and
  removing the attribute, normalize back to `'accent'`
- `size: LyraSize = 'm'` (reflected) — the shared control ladder. `'2xs'` is the tightest tier,
  below `'xs'`, for dense chrome; `'m'` is the standard one. Both spellings of every tier are
  accepted — `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large` — and the same ladder drives
  `lr-input`/`lr-select`/`lr-combobox`/`lr-date-input`, so same-`size` controls share density and
  minimum-height tokens rather than separate scales. That is not a blanket pixel-height promise:
  content and nested action hit-target floors can make a composed control such as `lr-date-input`
  taller
- `pill: boolean = false` (reflected) — fully rounded ends. It changes the private radius default
  to `--lr-radius-pill` rather than declaring a radius on `[part="base"]`, so an inherited or
  direct `--lr-button-radius` remains authoritative. `appearance="link"` renders with zero chrome,
  pill or not
- `circle: boolean = false` (reflected) — Shoelace-compatible circular icon-button treatment: a
  square control with the pill radius and compact inline padding. It is additive to, not a rename
  of, `pill`. Circle and automatically detected icon-only buttons retain the shared
  `--lr-icon-button-size` minimum clickable box at every `size`; the tier still scales their glyph
  and chrome. A visually hidden label does not count as content, so an icon plus an `.sr-only` name
  still gets the square, `--lr-icon-button-size`-floored treatment. `<lr-visually-hidden>`,
  `hidden`/`display: none`/`visibility: hidden`, and the standard absolutely-positioned
  `clip-path: inset(50%)` algorithm are all recognised from computed style, so a consumer's own
  utility class works whatever it is called
- `wrap: boolean = false` (reflected) — wraps a long label onto multiple lines instead of
  ellipsis-truncating it to one, the same opt-in `<lr-chip>` ships. Unset, `[part="label"]` keeps
  its single-line, ellipsis-truncated rule exactly
- `outline: boolean = false` (reflected) — Shoelace-compatible outlined treatment. It does not
  overwrite `appearance`, so removing `outline` restores the canonical Lyra appearance
- `withCaret: boolean = false` (attribute `with-caret`, reflected) — renders a decorative trailing
  chevron (`[part="caret"]`, `aria-hidden`) marking the button as a dropdown/menu trigger. It
  carries no accessible name of its own: the button's label already names the action, and the popup
  relationship is expressed by a host `aria-haspopup`/`aria-expanded`, which are forwarded to the
  internal control. Like the label and the two adornment slots it fades to `opacity: 0` while
  `loading`, so the spinner has the button to itself
- `caret: boolean = false` (attribute `caret`, reflected) — Shoelace alias for `withCaret`; either spelling renders the same part
- `withStart: boolean = false` / `withEnd: boolean = false` (attributes `with-start`/`with-end`) —
  Web Awesome SSR presence hints that keep the matching adornment wrapper mounted before slot
  assignment is observable
- `type: 'button' | 'submit' | 'reset' = 'button'` — matched ASCII case-insensitively like the native
  attribute (`type="Submit"` submits); an unknown value is `'button'`
- `loading: boolean = false` (reflected) — shows an internal spinner and disables the button without
  clearing `disabled`. A button that holds keyboard focus when `loading` turns on keeps it on the
  host (through a temporary `tabindex="-1"`) and gets it back when `loading` clears, so an
  async-submit flow does not lose the user's place. A button disabled meanwhile does not take it
  back
- `disabled: boolean = false` (reflected)
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name forwarded
  reactively to the internal native button or anchor; changing or removing the attribute after
  mount updates the actual focused control. An explicitly empty value is forwarded; a
  whitespace-only one counts as absent, so slotted text or an associated external `<label>` names
  the button
- `pressed: boolean | 'mixed' | null = null` (property only) — toggle state on the internal native
  button. `true`, `false`, and `'mixed'` render the matching `aria-pressed` value; `null` omits it
  unless a valid host `aria-pressed` attribute supplies the compatibility fallback. An explicit
  property value takes precedence over that attribute. Anchor mode omits the state
- `required: boolean = false` (reflected), `validity`, `validationMessage`, and `willValidate` —
  Web Awesome's form-validity surface. A required button needs a non-empty submitter `value`; this
  validation never makes the button a persistent form-data entry. Disabled, loading, and actual
  anchor modes clear effective validity while retaining intrinsic/custom state for restoration
- `customError: string | null` (attribute `custom-error`, reflected) — consumer validation message

**Submitter overrides (`type="submit"` in `<button>` mode).** `name`/`value` plus the five native
`form*` overrides describe the submission this button triggers, not the button itself:

- `formAction?: string` (attribute `formaction`) — overrides the form owner's `action`. Unset leaves
  the form's own action in place; an explicitly present empty string is forwarded and follows
  native resolution against the current document. Non-empty values are validated with
  `safeDocumentNavigationUrl()` (relative URLs, `http:`, and `https:` are allowed); unsafe schemes
  such as `javascript:`, `data:`, or `vbscript:` fail closed and suppress the submission
- `formEnctype?: 'application/x-www-form-urlencoded' | 'multipart/form-data' | 'text/plain'`
  (attribute `formenctype`) — overrides the form owner's `enctype`
- `formMethod?: 'get' | 'post' | 'dialog'` (attribute `formmethod`) — overrides the form owner's
  `method`; `'dialog'` closes an ancestor `<dialog>` instead of submitting
- `formNoValidate: boolean = false` (attribute `formnovalidate`) — skips the form owner's
  constraint validation. Without it an invalid form is reported and not submitted, exactly as with
  a native submit button
- `formTarget?: string` (attribute `formtarget`) — overrides the form owner's `target`. Distinct
  from `target`, which is the anchor target used in link mode

All five default to `undefined`/`false`. When one or `name`/`value` is set, the component inserts a
transient native submit button after the host (or appends it to an external `form` owner), passes it to `requestSubmit()`, and removes it in the
same synchronous step even if submission fails. Its `name`/`value` reaches `FormData`, its `form*`
overrides apply, and **`SubmitEvent.submitter` is that native button, not the host**. With none
set, `requestSubmit()` has a `null` submitter. Presence, including an explicitly empty string,
selects the transient path; string attributes are copied verbatim. Link mode ignores all of this.

While it is the form's default button (the first submit control; a button in link mode is none),
Enter in a native single-line `<input>` of that form, also one associated from outside through its
`form` attribute, submits through it, following the platform's implicit-submission rules: a
disabled default button blocks the submission, an enabled one applies its `name`/`value` and `form*`
overrides, and several native fields no longer leave Enter inert.

**Getters/methods:** `click()`, `focus(options?)`, and `blur()` — forwarded to the internal base
element (the `<button>`, or the `<a>` in anchor mode); `click()` also runs the component's
submit/reset behavior in `<button>` mode. `getForm()` returns the browser-resolved form owner,
including an external owner selected by the `form` attribute. `checkValidity()`, `reportValidity()`,
and `setCustomValidity(message)` delegate to `ElementInternals`; `resetValidity()` clears only the
consumer error and restores the current `required`/`value` constraint. `formStateRestoreCallback()`
restores `value` for session history/autofill without changing submitter-only form-data semantics,
and `formAssociatedCallback()` re-arms the default-button Enter handling when the form owner changes.

**Events:** a plain native `click` bubbles and composes through the shadow boundary unmodified
(disabled while `disabled` or `loading`). The internal button's
`focus` and `blur` — which do not
cross the shadow boundary on their own — are re-dispatched from the host as bubbling, composed
events. `lr-invalid` (no
detail, cancelable) fires when a validity check finds the button invalid; `preventDefault()` on it
suppresses the native validation bubble and `reportValidity()`'s focus/scroll.

**Slots:** default (label content), `start` (leading icon/content), `end` (trailing icon/content),
plus Shoelace aliases `prefix` → `start` and `suffix` → `end`.

In a constrained button the default label ellipsizes. A single `lr-icon`, `svg` or `img` in
a leading or trailing slot keeps its natural width up to the available row width. Text and mixed
adornments are capped at 40% of the row, including through the `prefix` and `suffix` aliases.

With a `data-compact` attribute on the host and one `lr-icon`, `svg` or `img` in `start`, only that graphic
is painted. The label stays the accessible name. A control without such a graphic keeps its label.
`lr-chat-composer toolbar-overflow="collapse"` sets the attribute on the controls of a crowded toolbar.

A detected icon-only label (the `icon-button` state) has no text to ellipsize, so it does not clip
paint. A glow drawn around the glyph extends past the label box instead of being cut to a square,
for example `gemstoneSelectedGlyphStyles`' drop-shadow halo on a `data-lr-gemstone-selected`
wrapper. A text label keeps the truncation clip, even beside a glowing glyph. The `start`/`end`
wrappers always clip, so put a glowing glyph in the default slot on its own. Hit area, focus ring,
and label box are unchanged.

**CSS parts:** `base` (compatibility name for the internal control; use `button`),
`button` (the internal native `<button>`, or an `<a>` when `href` resolves to a safe link; it is
the same node as `base`), `label`, `start`/`prefix` (the same wrapper), `end`/`suffix` (the same
wrapper), `caret` (the decorative dropdown chevron, present only while either caret spelling is
set), `spinner` (present only while `loading`).

**CSS custom states:** `disabled` (including fieldset-disablement and loading), `icon-button`
(one text-free default-slot element), `link` (safe anchor mode), `loading`, and the validity states
`required`/`optional`, `valid`/`invalid` (both absent while disabled, loading or a link) and
`user-valid`/`user-invalid` (after an enabled click, a failed form submission or `reportValidity()`;
clearing on form reset).

**Themeable custom properties.** Colour slots follow the active `variant`'s semantic colour row
unless marked variant-independent:

- `--lr-button-accent` (default `--lr-color-fill-loud`) — text/glyph colour for the chrome-less
  tiers (`outlined`, `plain`, `link`), i.e. the variant's loud fill borrowed as a foreground.
  `variant="neutral"` is the one exception: its loud fill is a mid grey picked to carry _light_
  text, so reusing it as dark-on-surface text would wash out every plain and link button — neutral
  keeps `--lr-color-text` instead.
- `--lr-button-fill` (default `--lr-color-fill-quiet`) and `--lr-button-on-fill` (default
  `--lr-color-on-quiet`) — the `appearance="filled"`/`"filled-outlined"` fill and its
  guaranteed-legible foreground.
- `--lr-button-accent-fill` (default `--lr-color-fill-loud`) and `--lr-button-accent-on-fill`
  (default `--lr-color-on-loud`) — the same pair for `appearance="accent"`, the default tier. The
  accent fill is also that tier's border colour.
- `--lr-button-border` (default `--lr-color-border-normal`) — the border colour, from the active
  variant's row.
- `--lr-button-border-width` (default `var(--lr-border-width-thin)`) — border width of the internal
  button across bordered and `plain` appearances (unset, `appearance="plain"` keeps its transparent
  thin border; `appearance="link"` keeps `border: 0`).
- `--lr-button-outlined-border` (default `--lr-color-border-strong`) — the border colour of
  `appearance="outlined"` _and_ `"filled-outlined"`, overriding `--lr-button-border`. Deliberately
  variant-independent.
- `--lr-button-outlined-fill` (default `transparent`) — the `appearance="outlined"` background, also
  variant-independent. Set it to tint an outlined button (a faint surface wash behind the outline)
  without a `::part(base)` rule, and point `--lr-button-hover-base` at the same colour so the hover
  and press states keep moving away from what is actually painted.
- `--lr-button-plain-bg` (default `transparent`) — resting background of `appearance="plain"`.
- `--lr-button-quiet-color` (default `--lr-color-text-quiet`) and `--lr-button-quiet-border` (default
  `--lr-color-border`) — the `appearance="quiet"` foreground/border pair, variant-independent too.

Hover and press are **colour mixes, not a filter** — `--lr-button-hover-base` (default
`--lr-color-surface`) is the colour both move away from, and each painted tier re-points it at the
fill it actually paints (`--lr-button-fill` for `filled`/`filled-outlined`, `--lr-button-accent-fill`
for `accent`); the chrome-less tiers paint nothing, so they mix from the page surface.
`--lr-button-hover-bg` (default `color-mix(in oklab, var(--lr-button-hover-base),
var(--lr-color-mix-partner) var(--lr-color-mix-hover))`) is the hovered background and
`--lr-button-active-bg` (or its fallback alias `--lr-button-pressed-bg`) the same mix at the stronger `--lr-color-mix-active` share, so a
press reads as more than a hover. `appearance="link"` moves its text colour by those two shares
instead of taking a background. `--lr-button-hover-color` and `--lr-button-hover-border-color` are the
text/border counterparts, letting e.g. `appearance="quiet"` (which has its own resting
`--lr-button-quiet-color`/`-border`) theme its hover state independently. Both are **undeclared by
default**. `quiet` and chromatic `plain` text move toward body text during hover/press to retain contrast
against the moving fill; the other appearances keep their resting text colour. The hover colour
override also applies while pressed, and the border fallback remains the resting border colour.
For `appearance="link"`, use `--lr-button-link-hover-color` and `--lr-button-link-active-color`.
Each defaults to the corresponding color mix of the link accent. Retuning either fill token also retunes its tier's
hover and press. For removed historical tokens, see the [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).

`--lr-button-width` (default `100%`) is the internal control's inline size, so it follows the host's
own width; override it to `auto` for a compact inline composition. `appearance="link"` shrinks to
its text by default but honours an explicitly set `--lr-button-width`, so a full-width link-look
row is `style="inline-size: 100%; --lr-button-width: 100%"` on the host.

`--lr-button-min-inline-size` (default `var(--lr-size-1-5rem)`, raised to `44px` on coarse pointers,
or `0` for `appearance="link"`) floors the internal button's inline size and grows the host with it,
so a short "Cancel" and a longer "Save" can share one width (for example `8rem`).

`--lr-button-line-height` (default `inherit`) sets the internal button's line height in every
appearance. For `appearance="link"`, `--lr-button-link-text-decoration` (default `underline`) is the
resting decoration and `--lr-button-link-hover-text-decoration` (default `underline`) the enabled
hover one, so `--lr-button-link-text-decoration: none` alone gives an underline on hover only.
`--lr-button-link-min-height` (default `0`) floors the link's block size, for example
`var(--lr-size-24px)` for a tappable inline link. `--lr-button-link-underline-offset` (default
`var(--lr-size-0-15rem)`) sets `text-underline-offset` for `appearance="link"`.

**Long labels.** Set `wrap` to let the label break onto several lines instead of overriding
`::part(base)` or `::part(label)` white-space; without it the label stays on one line and
ellipsizes.

**A menu-item look without part rules.** The geometry is all public tokens:

```css
.menu-like lr-button {
  inline-size: 100%;
  --lr-button-width: 100%;
  --lr-button-justify: flex-start;
  --lr-button-padding-inline: var(--lr-space-s);
  --lr-button-min-height: var(--lr-form-control-height-s);
  --lr-button-shadow: none;
}
```

```html
<div class="menu-like">
  <lr-button appearance="plain">Rename</lr-button>
  <lr-button appearance="plain">Duplicate</lr-button>
</div>
```
 `--lr-button-active-scale`
(default `0.9875`) is the `:active` press-scale, dropped under `prefers-reduced-motion`.
`--lr-button-spinner-duration` (default `var(--lr-duration-ambient) linear`, i.e. `1.8s linear`) is
the `loading` spinner's rotation period and timing; that token itself collapses to `0.001ms` under
`prefers-reduced-motion`, so the spinner effectively stops.

The per-`size` `min-block-size` floors are `--lr-button-size-2xs`, `--lr-button-size-xs`,
`--lr-button-size-s`, `--lr-button-size-m`, `--lr-button-size-l` and
`--lr-button-size-xl`. Each defaults to the matching tier of the shared form-control ladder
(`--lr-form-control-height-2xs` … `-xl`, i.e. 1.25rem, 1.5rem, 2rem, 2.25rem, 2.5rem, 3.5rem).
These are minimum-height floors; content and nested actions can make a composed control taller.
Each token is read only by its own tier
(`--lr-button-size-s` also serves `size="small"`, and so on for the other two aliases), and all are
ignored by `appearance="link"`. Under `@media (hover: none), (pointer: coarse)`, every tier floors
at `2.75rem` (44px) via `--lr-form-control-height` (`appearance="link"` excepted); setting the
tier's `--lr-button-size-*` token overrides that floor directly.
Retheming `--lr-theme-form-control-height-*` moves every control on the ladder together.
Circle and automatically detected icon-only buttons add the shared `--lr-icon-button-size` floor
on both axes, so the compact `2xs`/`xs` tiers cannot collapse those standalone targets below it.
Ordinary single-line labelled buttons keep the exact ladder heights above unless their content
requires more room.

`--lr-button-gap` (default `--lr-form-control-gap`, the gap between the icon/label and any slotted
content) does not vary by tier. `--lr-button-radius` (default `--lr-form-control-radius`, the corner
radius) _does_ follow the tier — the two tightest tiers take a smaller radius, since a 6px corner on
a 20px-tall control reads as a lozenge. Both are inheritable and retunable without a
`::part(base)` rule; `appearance="link"` ignores the radius (it renders with zero), and `pill`
changes its private default to `--lr-radius-pill`. `--lr-button-caret-display` (default `inline-flex`) controls the `display` of `[part="caret"]` so
consumers can hide the chevron responsively via CSS (`none`). `--lr-button-caret-size` (default
`var(--lr-size-0-75em)`) is the `with-caret`
chevron's font size — declared in `em`, so it tracks every `size` tier through the button's own font
size instead of needing a per-tier value.
`--lr-button-shadow` is **undeclared by default**, so `box-shadow` falls back to `none`; set it
for a drop shadow without a `::part(base)` rule. `appearance="link"` always renders
with no shadow regardless of this token — a zero-chrome inline link has no box to elevate.
`--lr-button-justify` (default `center`) is the `justify-content` of the internal button's row. With
the label no longer growing, this is what positions the icon+label pair inside a stretched control:
`flex-start` packs it against the leading edge, `space-between` pushes the adornments apart.
`--lr-button-label-grow` (default `0`) is the `flex-grow` of `[part="label"]`; `1` fills spare
space, and an explicit value overrides the grow applied by `with-caret`/`end` adornments.
`--lr-button-label-wrap` (default `nowrap`) is inherited, so a container can make every button label in an
action row wrap: set `--lr-button-label-wrap: normal` on the row. The per-button `wrap` attribute stays and
wins.

**Retuning one `size` tier's geometry, without a `::part(base)` rule.** Five more properties carry
the active tier's geometry. Every `:host([size='…'])` rule changes only private defaults — no
per-tier rule redeclares a public hook or styles `[part='base']` directly. An inherited or direct
public value therefore retunes whatever tier is active (e.g. pinning a `size="s"` button into a compact toolbar row), the same
pattern `lr-input`/`lr-select`/`lr-combobox`/`lr-segmented`/`lr-date-input` follow. Each defaults to
the shared ladder's value for the active tier, which at the default `m` tier resolves to the values
in brackets:

- `--lr-button-padding-block` (default `--lr-form-control-padding-block`; `--lr-space-xs` at `m`)
- `--lr-button-padding-inline` (default `--lr-form-control-padding-inline`; `--lr-space-m` at `m`)
- `--lr-button-font-family` (default `inherit`) sets the font family of the internal button or link.
- `--lr-button-font-weight` (default `var(--lr-font-weight-semibold)`) controls the label weight.
- `--lr-button-font-size` (default `--lr-form-control-font-size`; `--lr-font-size-m` at `m`)
- `--lr-button-min-height` (default `--lr-form-control-height`) — the active tier's `min-block-size`
  floor. Its private default follows that tier's own `--lr-button-size-*` token, and it is used as the
  fallback when `--lr-button-height` is unset.
- `--lr-button-height` — an **exact** height (both floor and cap), for pinning the button to a
  fixed toolbar row. **Undeclared by default**, so the button keeps the active tier's floor and an
  `auto` height; see "exact-height hatches" under `lr-input`.

`appearance="link"` ignores all five: it is declared after the `size` rules and resets padding,
font, and both height properties with literals, so an inline link can never take a button-shaped
box no matter what tier or override is in play.

**Optional peer deps:** none.

```html
<!-- appearance defaults to "accent": the loud fill, for the one primary action in a view. -->
<lr-button variant="brand">Save</lr-button>
<!-- "filled" is the quiet tint of the same tone, for a secondary action beside it. -->
<lr-button variant="brand" appearance="filled">Save a copy</lr-button>
<lr-button appearance="plain" aria-label="Close dialog"
  ><svg slot="start">...</svg></lr-button
>
<p>
  The message failed.
  <lr-button appearance="link" variant="brand">Retry</lr-button>
</p>

<lr-button pill with-caret aria-haspopup="menu" aria-expanded="false"
  >Actions</lr-button
>
<lr-button variant="primary" outline caret
  ><span slot="prefix">★</span>Migrated</lr-button
>
<lr-button circle aria-label="Settings"
  ><svg aria-hidden="true">...</svg></lr-button
>

<form action="/save" method="post">
  <lr-input name="title" label="Title" required></lr-input>
  <lr-button
    type="submit"
    name="intent"
    value="draft"
    formnovalidate
    formaction="/save-draft"
  >
    Save draft
  </lr-button>
  <lr-button type="submit" name="intent" value="publish">Publish</lr-button>
</form>
```

**Known gotchas:**

- Host `aria-describedby` targets resolve onto the focused internal control through
  `ariaDescribedByElements`; external `aria-labelledby` is not copied across the shadow boundary.
- For a toggle that owns its pressed state — a vetoable request, `lr-change`, and optional grouping
  behind one tab stop — use `lr-toggle` / `lr-toggle-group` rather than flipping host `aria-pressed`
  in a click handler.
- Host `aria-haspopup` and `aria-expanded` values are forwarded to the internal semantic control.
  For toggle buttons, host `aria-pressed="true|false|mixed"` reaches the focused native button —
  BUTTONS only. A link button (`href` set) never receives it, because `role="link"` does not support
  `aria-pressed`; remove `href` and the same host attribute starts reaching the `<button>` that
  replaces the anchor. Navigation can
  use the global `aria-current="page|step|location|date|time|true|false"`, which does reach the
  anchor. Both states update reactively, including native `ariaPressed`/`ariaCurrent` property
  assignments, attribute removal and `href` changes. Empty or unsupported tokens are omitted. The native button/link role
  remains unchanged for an enabled control: use pressed state for button toggles and current state
  for navigation links. A disabled link button drops `href` and
  therefore also drops the anchor's implicit role, so it renders an explicit `role="link"` — without
  it, the forwarded `aria-label`/`aria-haspopup`/`aria-expanded`/`aria-current` would sit on a
  role-less generic element, which is prohibited.
  For host `aria-controls`, targets in the host's own root are resolved through the reflected
  element-reference API so a popup relationship survives the component's shadow boundary; browsers
  with that API expose the relationship through `ariaControlsElements` and intentionally serialize
  the `aria-controls` content attribute as an empty string. Browsers without the API retain the
  forwarded string attribute as a best-effort fallback. A reflected element list and a non-empty
  serialized string cannot coexist; this is what lets either button serve as an `lr-menu` trigger.
- Is form-associated (`static formAssociated = true` + `attachInternals()`), so it participates in
  an ancestor `<form>.elements` the same way `wa-button` does — a sibling text field's own
  Enter-to-submit lookup (which looks through the form's submit controls) finds it.
- A `submit` listener can read the transient native submitter's `name`, `value`, and `form*` fields
  while it remains connected during synchronous `requestSubmit()` handling.

---
