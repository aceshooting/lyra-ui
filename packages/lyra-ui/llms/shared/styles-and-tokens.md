# Styles and tokens

## The shared styling vocabulary

Four property names carry one meaning library-wide, so a value learned on one component transfers to
every other component that takes it. Each component's own section lists which it accepts and what it
defaults to; the meanings are fixed here.

- **`variant` — semantic tone, and only tone.** `neutral | brand | success | warning | danger`.
  It selects one row of the semantic colour grid below and changes nothing else: not shape, not
  density, not how much of the control is filled in. Nothing in the library spells this concept
  `tone` or `kind`.
- **`appearance` — how a control fills itself, and only that.**
  - `accent` — the loud semantic fill, for the one primary action in a view
  - `filled` — a quiet tint of the same tone, for secondary actions
  - `outlined` — a border with no fill
  - `filled-outlined` — both, for a control that must read as bounded on a busy surface
  - `plain` — neither; text and icon only
- **`frame` — how a container draws its own bounds.** `card | plain`: a bounded, elevated card, or
  dissolved into the surrounding layout. This is a _separate_ property from `appearance` on
  purpose — the two used to share one name for two unrelated jobs, so `appearance="plain"` meant
  "no fill" on a control and "no card chrome" on a panel.
- **`size` — one ladder: `2xs | xs | s | m | l | xl`, defaulting to `m`.** `small`/`medium`/`large`
  are accepted **everywhere** `s`/`m`/`l` are — the Web Awesome and Shoelace spellings, so migrating
  from either is a tag rename with no attribute rewrite. Neither spelling is normalised away in JS;
  the CSS matches both, so `size="medium"` and `size="m"` are the same control and `el.size` reads
  back whatever you assigned.

Every tier resolves through one set of `--lr-form-control-*` knobs — `height`, `font-size`,
`padding-inline`, `padding-block`, `gap`, `radius`. Set `--lr-theme-form-control-height-2xs` through `-xl` for tier heights and
`--lr-theme-form-control-radius` for the shared corner radius. Set
`--lr-theme-form-control-font-size` on a theme scope to choose the default text size for
buttons, inputs, number and date inputs, textareas, selects and comboboxes. The default `m`
and its `medium` alias use that input. Smaller and larger tiers use their own type sizes.
Per-component font-size overrides take precedence. Editable surfaces still apply their
coarse-pointer font-size minimum. Padding and gap follow the shared space scale.

These are exported TypeScript **type aliases**, never `enum`s: an `enum` is nominal, so
`el.variant = 'brand'` would stop type-checking, and it emits a runtime object that costs bytes in a
library whose delivery promise is tree-shaking. Each component's class module re-exports the exact
vocabulary it accepts (for example, `ButtonVariant` or the shared `LyraFrame`), so a consumer never
needs a separate types import.

A small number of components use `variant` for a rendering _mode_ rather than a tone — the shape a
visualizer draws, the skeleton a placeholder mimics. Those unions are component-specific and are
spelled out in that component's own section; the tone vocabulary above is what `variant` means
everywhere a tone is what the property is for.

## Theming and design tokens

Three layers, and **which one you set decides how far the override reaches**:

1. **`--lr-theme-*`** — the application input layer. `theme.css` supplies values on its root and
   light/dark mode selectors; component shadow styles never redeclare them. Set these to retheme.
2. **`--lr-*`** — internal tokens. Themeable base tokens read a `--lr-theme-*` input and use a
   built-in fallback when it is unset. Aliases and computed tokens may instead
   resolve through another internal token or a fixed contract value. See
   [the colour ramp and the semantic grid](./token-contracts.md#the-colour-ramp-and-the-semantic-grid) for how a colour
   resolves through this layer.
3. **`--lr-<component>-*`** — per-component properties, for one element at a time. Listed in each
   component's own section.

**Layer 2 (`--lr-*`) is declared once per document, not on each component**. The
_document token layer_ declares every shared output on `:root` and re-derives it only at
[theme scopes](#theme-scopes). `theme.css` carries it, so a page that imports `theme.css` has it from
first paint; on a page without `theme.css` or `tokens-root.css`, registering the first `lr-*` element
loads the same text on demand and adopts it as a constructed stylesheet, and components hold their
first render until it arrives. Components inherit the result, and so do your own elements —
`body { color: var(--lr-color-text) }` resolves everywhere the layer applies.
[`tokens-root.css`](#reading-the-resolved-tokens-from-your-own-components--tokens-rootcss) is the
layer alone, for pages that do not use `theme.css`. Retheme through layer 1 (`--lr-theme-*`) **on a theme scope**: `:root`, a
mode scope, a style-axis boundary, or any element marked `data-lr-theme-scope`.
See [Where an override actually reaches](./token-contracts.md#where-an-override-actually-reaches) below for the full
inheritance rules, including per-component `--lr-<component>-*` hooks (layer 3), which inherit
through wrappers.

### Lyra signature starter

Lyra's built-in profile is Shadcn, Glass, Emerald, System mode and comfortable density. Plain
component imports receive these defaults and a host-level Solid opt-out; `theme.css` provides the
full look/accent/mode resolver and the same profile for document scopes, including native chrome.
Explicit saved choices remain independent and win over missing or invalid fields. Use the existing style API to opt into Solid, the Lyra look, another accent or
mode; `accent: null` explicitly clears the accent, while `resetLyraStyle()` restores Emerald.

```css
@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;
@layer lr-theme-preset.look, lr-theme-preset.density, lr-theme-preset.surface, lr-theme-preset.accent, lr-theme-preset.mode;
@import "@aceshooting/lyra-ui/theme.css";
```

Keep both layer-order statements before these imports. Bundlers can hoist statements from imported
stylesheets; the declarations preserve the order when imports are flattened. See
[Cascade layers](./token-contracts.md#cascade-layers). Separate Shadcn, Glass and Emerald imports remain compatible,
but are unnecessary for this profile. Import other optional looks, accents and densities when
exposing those choices.

For first paint, run the synchronous `lyraThemeBootstrap` before blocking stylesheets, using the
[CSP-safe embedding or classic-script asset](./theme-runtime.md#style-runtime--aceshootinglyra-uithemejs). It restores
valid saved axes and fills missing or invalid choices with the built-in profile. Keep the
application's legacy-key precedence in an application adapter, and retain saved Solid, Lyra,
custom accents, runtime looks, overrides and historical records. Do not reconstruct a saved record
from the normalized `parseLyraStyleRecord()` snapshot: it is not a lossless persistence format.
`getLyraStyle()` reads the same choices at runtime; user changes use `setLyraStyle()`. An application
Reset can call `resetLyraStyle()` and restore any separate application preferences. Selectable
alternate looks and an explicitly cleared accent require `theme.css` or
[`theme-core.css`](./token-contracts.md#a-lean-entry-for-a-single-look--theme-corecss); the intrinsic component
profile does not replace that scope resolver.

#### Fonts are not bundled

Lyra ships no font files and performs no font downloads. `--lr-font` reads
`--lr-theme-font-family-body` and otherwise falls back to
`'Geist', 'Inter', ui-sans-serif, system-ui, sans-serif`; `--lr-font-mono` reads
`--lr-theme-font-family-mono` and otherwise falls back to
`'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`. The Shadcn look of the
built-in profile sets the same two stacks. Unless a device already has Geist or Inter installed,
text renders in that platform's system font. Line lengths, wrapping, control widths and screenshots
measured with one fallback therefore differ on another operating system, so pin the font before
taking layout measurements or visual baselines.

To get the intended face, self-host it and keep the stack, or point the theme inputs at a family
the application already serves. An `@font-face` family name must match a name in the stack:

```css
@font-face {
  font-family: 'Geist';
  src: url('/fonts/geist-variable.woff2') format('woff2');
  font-weight: 100 900;
  font-display: swap;
}
@font-face {
  font-family: 'Geist Mono';
  src: url('/fonts/geist-mono-variable.woff2') format('woff2');
  font-weight: 100 900;
  font-display: swap;
}
```

Geist, Geist Mono and Inter are SIL Open Font License fonts; a Fontsource-style npm package
(imported from the application's stylesheet or entry module) can supply the files and
`@font-face` rules instead. Check the family name the package registers: when it differs from the
stack (some variable-font packages append `Variable`), set the theme inputs to that name:

```css
:root {
  --lr-theme-font-family-body: 'Your Sans', ui-sans-serif, system-ui, sans-serif;
  --lr-theme-font-family-mono: 'Your Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
```

Under a Content Security Policy, self-hosted files need `font-src 'self'` (or the font host's
origin). Keep a generic family at the end of every stack so text stays readable while the files
load or if they fail.

Keep spotlights in application CSS, independent of the chosen control look. The public root-token
stylesheet makes this static recipe follow both light/dark mode and the current accent:

```css
body { isolation: isolate; min-block-size: 100svh; background: var(--lr-color-surface); }
body::before {
  content: '';
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(ellipse 46rem 30rem at 8% 4%, color-mix(in srgb, var(--lr-color-brand) 16%, transparent), transparent 60%),
    radial-gradient(ellipse 40rem 30rem at 96% 22%, color-mix(in srgb, var(--lr-color-brand) 12%, transparent), transparent 58%),
    radial-gradient(ellipse 44rem 32rem at 78% 96%, color-mix(in srgb, var(--lr-color-brand) 9%, transparent), transparent 60%),
    var(--lr-color-surface);
}
html[data-lr-contrast='more'] body::before { background: var(--lr-color-surface); }
@media (forced-colors: active) { body::before { background: Canvas; } }
```

Keep an existing application's multicolor spotlight palette when adopting a control look. For
example, an accent/violet/pink canvas should retain all three gradient colors across Lyra, Shadcn,
and Material; changing `look` must not replace those colors with the same-accent starter above.
Keep application background rules outside look selectors, while letting mode and accent update
their own inputs.

These are decorative application backgrounds, not an `accentBackground` value: that style field
accepts absolute colors used as contrast reference surfaces, not gradients or image URLs. Use
semantic surface/text pairings for content and keep the decorative layer behind it.

Use the existing [gemstoneAccentPicker composition](../components/lr-swatch-picker.md#gemstoneaccentpicker--the-signature-accent-selector),
with its single localized “Selected accent: {name}” heading, nine canonical gemstones, and shared
selected-glyph treatment. Update the name when selection changes. Use the same interpolated label
for the trigger's accessible name and hover title, dialog, radiogroup, and visible heading; do not
add a second selected-name row. Pass localized names as each swatch item's `label`, which supplies
its accessible name and title. Keep `--lr-swatch-picker-wrap: nowrap`: desktop hit size `1.75rem` and
gap `.25rem`; at widths up to `30rem`, hit size `1.5rem` and gap `.125rem` (28/4px and 24/2px at a
16px root). Leave its fill size unset. Bound the palette to the viewport and provide horizontal
overflow for unusually narrow allocations or enlarged text; keyboard focus must bring every swatch
into view. Do not shrink below the component's 24px floor or replace its Arrow/Home/End and RTL
behavior. For an independent Shine preference, set `--lr-gemstone-selected-animation: none` on the scope shared by the trigger
and picker; remove that declaration for Shine ON. OFF preserves the halo and selected accent.
Application and OS reduced motion still take precedence; persist Shine independently from motion.
See the composition guide for the controlled picker and preference wiring.

Use `<lr-style-panel layout="launcher"></lr-style-panel>` to apply the registered locale and style choices from a topbar.

The four separate topbar controls—language, mode, gemstone, design—stay square `2.75rem` targets
(44px at a 16px root), with localized names and tooltips. Use the built-in `gem`, `sun`/`moon` (`monitor` for System) and `palette`
`<lr-icon>` glyphs, and a country flag for language. Dense gemstone options do not reduce
those launcher targets. Size icon launchers through their tokens and keep their glyphs bounded:

```css
.appearance-launcher { --lr-icon-button-size: 2.75rem; --lr-icon-size: 1.125rem; }
.appearance-launcher > svg { inline-size: 1.125rem; block-size: 1.125rem; }
```

`--lr-icon-button-size` floors both axes of the button, so an icon-only launcher is already a
square of that size; a `::part(button)` size rule adds nothing. `--lr-icon-size` sizes both a named
`lr-icon` and a slotted `lr-icon`; only a raw slotted `<svg>` needs its own size. Apply
`appearance-launcher` to each `lr-icon-button`, including buttons slotted through a popover.
Keep the mode action separate from the design fields. Set the locale picker's
`--lr-locale-picker-trigger-height: 2.75rem`; its flag-only trigger is then a square of that height,
so it needs no `::part(trigger)` rule either. Set `appearance="plain"` on it so its rest, hover,
press and focus ring match the plain icon buttons beside it, giving the four launchers one resting
look; the default `outlined` trigger would be the only bordered one. Use that public flag-only
trigger with readable menu entries:

```ts
import '@aceshooting/lyra-ui/components/lr-locale-picker.js';
import '@aceshooting/lyra-ui/components/media/flag/flag-peer.js';
```

```html
<lr-locale-picker top-layer appearance="plain" trigger-display="flag" option-display="label"
  aria-label="Localized language action"></lr-locale-picker>
```

Install the optional `@aceshooting/lyra-flags` peer; the granular resolver import loads requested
flags without a bulk flag import. Leave `withoutFlags` false. Assign `locales` as a property with
`{ tag, label, country? }` entries: provide readable localized language names and an explicit ISO
country for regional entries when known, such as `en-US` → `US`. Keep flags as supplementary cues,
never the only accessible names, and preserve a valid saved locale in the controlled `value`.
Use the component's flag resolver rather than emoji, invented flag SVGs, or guessed display APIs.
Verify 320px and desktop, light/dark, RTL, enlarged text, keyboard focus, and saved preferences.

#### Two-column design panel

Compose a settings form inside `lr-popover`; use its dialog behavior rather than assigning menu or
ARIA grid roles to form fields. Import the existing native utility stylesheet and granular controls:

```css
@import "@aceshooting/lyra-ui/utilities.css";

.design-popover { --lr-overlay-max-inline-size: min(29rem, calc(100dvw - 1rem)); }
.design-popover::part(content) { padding: 0; }
.design-panel {
  box-sizing: border-box;
  inline-size: 29rem;
  max-inline-size: calc(100dvw - 1rem);
  padding: var(--lr-space-l);
  max-block-size: min(75dvh, 40rem);
  overflow: auto;
  overflow-wrap: anywhere;
}
.design-fields { --lr-grid-min-inline-size: 12rem; }
.design-fields > * { min-inline-size: 0; max-inline-size: 100%; }
.design-reset { inline-size: 100%; margin-block-start: var(--lr-space-l); }
```

```ts
import '@aceshooting/lyra-ui/components/lr-popover.js';
import '@aceshooting/lyra-ui/components/lr-icon-button.js';
import '@aceshooting/lyra-ui/components/lr-select.js';
import '@aceshooting/lyra-ui/components/lr-option.js';
import '@aceshooting/lyra-ui/components/lr-button.js';
```

```html
<lr-popover class="design-popover" top-layer placement="bottom-end" aria-label="Design settings">
  <lr-icon-button slot="trigger" class="appearance-launcher" label="Design settings">
    <!-- Application's decorative horizontal-slider glyph -->
  </lr-icon-button>
  <section class="design-panel">
    <div class="design-fields lr-grid-auto lr-gap-s">
      <lr-select label="Look" value="shadcn">
        <lr-option value="shadcn">Shadcn</lr-option>
        <lr-option value="lyra">Lyra</lr-option>
        <lr-option value="material">Material</lr-option>
      </lr-select>
      <lr-select label="Surface" value="glass">
        <lr-option value="glass">Glass</lr-option>
        <lr-option value="solid">Solid</lr-option>
      </lr-select>
      <lr-select label="Density" value="comfortable">
        <lr-option value="compact">Compact</lr-option>
        <lr-option value="comfortable">Comfortable</lr-option>
        <lr-option value="touch">Touch</lr-option>
      </lr-select>
      <!-- Further independent settings in their reading order -->
    </div>
    <lr-button class="design-reset" type="button">Reset appearance</lr-button>
  </section>
</lr-popover>
```

Localize the example's labels and options, bind values to the current application state, and handle
each select's `lr-change` through the relevant public style or preference API. Reset restores the
application profile and any separate application preferences.

`lr-grid-auto` already uses `auto-fit` with a `min(100%, minimum)` track floor. A bounded `29rem`
panel and `12rem` minimum give two columns when both fit, then one in narrow allocations; a third
column would need at least `36rem` before gaps. Keep those bounds together when customizing the
recipe. The existing `lr-gap-s` supplies the gap; no extra grid component or layout controller is
needed. The minimum is measured in rem, so enlarged text can also reduce the column count.

Keep every field in one row-major source list. Default grid placement and native Tab order then
agree: first row, second row, and so on; inherited RTL starts each row on the right. Do not split
fields into separate column wrappers, reorder with CSS, or add positive tabindex values. Leave the
full-width Reset action outside the field grid. Verify two columns at desktop allocation, one at
320px and enlarged text, long translated labels, RTL reading order, and Escape/focus return to the
design launcher. Keep these layout rules shared across application headers and administrative views.

### Reading the resolved tokens from your own components — `tokens-root.css`

The resolved layer lives in the document, so your own elements read it like any
component does: `var(--lr-color-border)` inside **your** component resolves wherever the layer
applies. `theme.css` carries the layer, so importing `theme.css` is enough, including for
server-rendered pages and for application elements that paint before any Lyra element exists.
`tokens-root.css` is the same layer alone, as a static stylesheet, for pages that do not use
`theme.css`. Link one of them on every page: the layer then costs components no JavaScript.

- **Every page, for size.** Component modules do not bundle the layer. Without a static copy, the
  first registration imports it as a separate module (about 4 KB gzip) and adopts it; with
  `theme.css` or `tokens-root.css` present, that module is never requested.
- **Server-rendered pages.** See
  [SSR and declarative shadow DOM](./frameworks-and-ssr.md#ssr-and-declarative-shadow-dom) and
  [Theme scopes](#theme-scopes) for application shadow roots.
- **Application elements that paint before the first Lyra element is registered**, for example
  ahead of a lazily loaded route; otherwise they change value when the layer is adopted.
- **Large pages that load Lyra late.** Without a static copy, the layer is adopted when the first
  Lyra element is registered, which usually happens while the document is still small. A route that
  imports Lyra only after the page already holds a large DOM pays a one-off, whole-document style
  invalidation then. A document whose root already resolves the layer (it links `theme.css` or
  `tokens-root.css`) keeps the static copy and adopts no constructed one.

Link one of the two, not both: the second copy changes no value, but every scope matches the layer
twice.

```css
@import "@aceshooting/lyra-ui/theme.css"; /* the --lr-theme-* inputs, Lyra's layer order, and the resolved --lr-* layer */
/* or, without theme.css: */
@import "@aceshooting/lyra-ui/tokens-root.css"; /* the resolved --lr-* layer alone */
```

```css
/* Valid in your own component's stylesheet, in plain application CSS, anywhere. */
.app-panel {
  padding: var(--lr-space-m);
  border: var(--lr-border-width-thin) solid var(--lr-color-border);
  border-radius: var(--lr-radius);
  background: var(--lr-color-surface-raised);
  color: var(--lr-color-text);
  font-family: var(--lr-font);
}
.app-panel:focus-visible {
  outline: var(--lr-focus-ring);
  outline-offset: var(--lr-focus-ring-offset);
}
```

**Every output is visible on `:root`; only a subset is public API.** `--lr-*` is internal precisely
so it can change without a major version. The stable subset is what an application's own component
needs to sit inside a Lyra UI without looking foreign, and the file's header lists it:

| Family                | Names                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ambient colour        | `--lr-color-surface`, `--lr-color-surface-raised`, `--lr-color-surface-overlay`, `--lr-color-overlay`, `--lr-color-text`, `--lr-color-text-quiet`, `--lr-color-border`, `--lr-color-border-strong`, `--lr-color-border-subtle` |
| The semantic grid     | all 45 `--lr-color-{brand,success,warning,danger,neutral}-{fill,border,on}-{quiet,normal,loud}` slots                                                                                                                       |
| Flat colour aliases   | `--lr-color-{brand,success,warning,danger,neutral}`, `--lr-color-{brand,success,warning,danger}-quiet`, `--lr-color-on-{brand,success,warning,danger,neutral}`                                                              |
| Spacing               | `--lr-space-2xs`, `--lr-space-xs`, `--lr-space-s`, `--lr-space-m`, `--lr-space-l`, `--lr-space-xl`, `--lr-space-2xl`, `--lr-space-3xl`, `--lr-space-4xl` (`xl`, `3xl`, `4xl` derive from the `l`/`2xl` theme inputs, so density and re-theming carry through) |
| Geometry              | `--lr-radius-xs`, `--lr-radius`, `--lr-radius-pill`, `--lr-border-width-thin`, `--lr-border-width-medium`, `--lr-border-width-thick`                                                                                       |
| Elevation             | `--lr-shadow-color`, `--lr-shadow-xs`, `--lr-shadow-s`, `--lr-shadow-m`, `--lr-shadow-l`, `--lr-shadow-xl`, `--lr-shadow`                                                                                                  |
| Typography            | `--lr-font`, `--lr-font-mono`, the twelve `--lr-font-size-*` steps (`--lr-font-size-4xl` and `-5xl` derive from the `3xl` theme input at 1.25x and 1.5x), the four `--lr-font-weight-*` steps                                                                                                                        |
| State and motion      | `--lr-focus-ring`, `--lr-focus-ring-color`, `--lr-focus-ring-width`, `--lr-focus-ring-offset`, `--lr-opacity-disabled`, `--lr-opacity-muted`, `--lr-duration-fast`, `--lr-duration-base`, `--lr-easing-standard`, `--lr-easing-emphasized`, `--lr-transition-fast`, `--lr-transition-base`, `--lr-transition-interactive` |
| Stacking              | `--lr-layer-base`, `--lr-layer-content`, `--lr-layer-sticky`, `--lr-layer-dropdown`, `--lr-layer-popover`, `--lr-layer-modal`, `--lr-layer-toast` ([order and meaning](./token-contracts.md#tokens-with-a-contract-attached)) |

The grid is stable as a whole because its [contrast contract](./token-contracts.md#semantic-colour-contrast-contract)
covers matching `on`/`fill` tiers **and** the loud-fill accent text used on quiet fills and page
surfaces. Custom palettes must preserve both kinds of pairing.

**Visible but internal** (read them at your own risk; they may change in any release): `--lr-size-*`,
`--lr-color-mix-*`, `--lr-hover-brightness`, `--lr-line-height-*`,
`--lr-otp-input-segment-size`, `--lr-scroll-fade-size`, `--lr-popover-viewport-clamp`,
`--lr-mask-opaque`, `--lr-color-no-data`, `--lr-safe-area-top`, `--lr-safe-area-bottom`, and the
private `--_lr-*` names. **Not in the document layer (`tokens-root.css` / adopted layer):**
`--lr-ramp-*` (tooling-only), `--lr-color-chart-*` (declared at document and colour scopes by
`theme.css` and `theme-core.css`, and per host on chart components), the graph and terminal
palettes (per host, on the components that draw with them), the eight form-control outputs
(`--lr-form-control-font-size`, `--lr-form-control-height-2xs`, `--lr-form-control-height-xs`,
`--lr-form-control-height-s`, `--lr-form-control-height-m`, `--lr-form-control-height-l`,
`--lr-form-control-height-xl`, and `--lr-form-control-radius`, resolved on form-control hosts), and the
per-element names `--lr-icon-button-size`, `--lr-radius-button`, `--lr-safe-area-inline-start` and
`--lr-safe-area-inline-end`. If you need one of these, ask for it to be added to the stable subset
rather than reading it from the document.

**Stability promise.** Every name in the table is public API from the release that introduced it: it
will not be renamed or removed outside a major version, and its meaning will not change. Its _value_
may change in a minor exactly as it may inside a component — a palette retune moves your elements
and the kit's together, which is the point.

**Modes follow the nearest mode scope.** The layer follows the OS preference at the root and accepts
`.lr-light` / `.lr-dark`, `data-lr-theme` and `data-lr-mode` scopes, in every engine, with or without
`theme.css`. When `theme.css` is installed its requested mode owns the switches. A mode-neutral
scope keeps its ancestor's mode. Forced colours, increased contrast and reduced motion apply at every
scope and again on every component host.

Public outputs sit in the `lr-theme` cascade layer (the fallback mode switches in `lr-base`), so any
unlayered application rule beats them regardless of load order, and the file declares custom
properties only — notably not `color-scheme` — so importing it paints nothing by itself.

### Theme scopes

A **theme scope** is an element that re-derives the whole token layer from the `--lr-theme-*` inputs
and the mode it sees. The list is closed: `:root`; the mode scopes `.lr-light`, `.lr-dark` and
`[data-lr-theme]` (any value); the style-axis boundaries `[data-lr-mode]`, `[data-lr-look]`,
`[data-lr-accent]`, the per-role `[data-lr-accent-neutral]`, `[data-lr-accent-success]`,
`[data-lr-accent-warning]`, `[data-lr-accent-danger]`, `[data-lr-density]`, `[data-lr-contrast]`,
`[data-lr-motion]`, `[data-lr-shape]`, `[data-lr-elevation]`, `[data-lr-typography]`, and
`[data-lr-chart-palette]`; a look's scoped
`.light` / `.dark` aliases; the design-token fixture scopes `.lr-token-light`, `.lr-token-dark`,
`[data-lr-design-token-mode]`; and the mode-neutral marker **`data-lr-theme-scope`**.

```html
<!-- Re-theme one region: mark it, then set inputs on it. -->
<section data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: #7c3aed">
  <lr-button variant="brand">Save</lr-button>
</section>

<!-- Mode scopes are already scopes; a marked region inside one keeps its mode. -->
<aside class="lr-dark"><div data-lr-theme-scope style="--lr-theme-space-m: 1rem">…</div></aside>

<!-- A single re-themed component. -->
<lr-button data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: #7c3aed">Save</lr-button>
```

- **The marker follows HTML presence semantics:** `data-lr-theme-scope="false"` still marks. React
  renders `data-*={false}` as `"false"`, so write `data-lr-theme-scope=""` (or omit the attribute);
  the development build warns on the literal `"false"`.
- **Nesting** works like inheritance: a scope re-derives from what it inherits plus what it sets, and
  its descendants inherit the result until the next scope. The marker only re-derives the `--lr-*`
  outputs, so an input set on `:root` (inline, in your stylesheet, or by `setLyraStyle()`) or on an
  outer scope reaches a marked region exactly as it reaches an unmarked one, and adding a marker
  where nothing needs it changes nothing. With `theme.css`, mode scopes and the style-axis
  boundaries also re-resolve the inputs from the selected look, accent and mode, so an input set
  above one of them stops there (set it on that boundary, or below it). A scope is cheap, so put inputs on a common ancestor rather than marking every
  row of a list.
- **`applyLyraStyleScope()`** writes the marker whenever it writes inline inputs.
- **Brand regions in the default look.** The marker re-derives outputs but is not a style boundary,
  so the roles that follow brand in the default Shadcn look (the neutral loud tier) keep the brand
  of the nearest boundary inside the first example above. For a brand region call
  `applyLyraStyleScope(el, { accent: '#7c3aed' })`, which writes the `data-lr-accent="custom"`
  boundary, or set the `--lr-theme-color-neutral-*-loud` inputs on the region too.
- **Which inputs need a scope.** Only the `--lr-theme-*` inputs the layer consumes (listed in
  `llms/tokens.md`). Inputs read directly on component hosts or utilities keep working on any
  element without a theme scope: the chart, graph and terminal palettes, the form-control heights,
  font size and radius, the icon-button size, the button radius, scrollbar inputs
  (`--lr-theme-scrollbar-*`), scroll-region hover outline inputs
  (`--lr-theme-scroll-region-hover-outline-*`), glass surface inputs (`--lr-theme-surface-*`),
  utility typography hooks (`--lr-theme-heading-letter-spacing`, `--lr-theme-font-weight-light`),
  and the component theme inputs (`--lr-theme-icon-stroke-width`,
  `--lr-theme-progress-ring-track-width`, `--lr-theme-swatch-picker-fill-size`).

**Application shadow roots.** Custom properties inherit across shadow boundaries; selectors do not.
A scope _inside_ your own component's shadow root therefore needs the layer adopted in that root.
Lyra does that on demand: when a Lyra element connects inside an application shadow root and it is,
or sits below, a scope in that root, an unlayered copy of the layer with zero-specificity
(`:where()`) selectors is appended to the root's `adoptedStyleSheets`, so your component's own rules
there still win (unless you put them in a cascade layer).
"Below" follows the flat tree, so a Lyra element slotted into your component (directly, or through
forwarded slots) counts as below the scopes around its slot, also when your component renders its
slots right after connecting, as Lit does. A Lyra element inside a slotted non-Lyra wrapper does not
trigger it. Library components' own shadow roots never receive it. Call
`adoptLyraTokens(root)` (from `@aceshooting/lyra-ui/utilities/tokens.js`, or the package root) for a
root whose scopes appear after its Lyra elements connected, a root that has scopes but no Lyra
element yet, or an iframe that holds application elements only. Server-rendered application roots
that contain scopes include `<link rel="stylesheet" href="…/tokens-root.css">`.

```js
// An application component whose shadow root holds scopes before any Lyra element connects in it.
import { adoptLyraTokens } from "@aceshooting/lyra-ui/utilities/tokens.js";
adoptLyraTokens(this.shadowRoot); // adoptLyraTokens(root: Document | ShadowRoot): void, idempotent
```

**Append, never replace.** Lyra appends its sheet to `document.adoptedStyleSheets` and to an
application root's. An application that later assigns a new array wholesale removes it until the next
Lyra element connects there; append to the existing array instead.
In Chromium, Lyra also appends a one-rule sheet to `document.adoptedStyleSheets`: a private root
property (`--_lr-root-inputs`) that follows every theme input. It lets Chromium skip a full
custom-property comparison per element when the root is re-themed (an accent or spacing input
written on `<html>` with dark islands or other scopes on the page costs about half as much). Firefox
and Safari do not get it; they already stop at unchanged scopes, which the property would defeat.
When `theme.css` or `tokens-root.css` provides the layer, that sheet goes in only at the first
attribute change on `<html>` (an inline input, a mode or look attribute, a class), so a route that registers Lyra late on a large page does not restyle every element for it.

**Layer order.** On a page with no Lyra stylesheet, the adopted sheet's layer statement is the last
the browser sees, so Lyra's layers sort after yours. Declare Lyra's order first (import `theme.css`,
or repeat `@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;` before your own
layers), or leave application overrides of `--lr-*` outputs unlayered.

**Finding unscoped inputs.** `findUnscopedThemeInputs(root?)` (from
`@aceshooting/lyra-ui/utilities/theme-scopes.js`; `findUnscopedThemeInputs(root?: Document |
DocumentFragment | Element): Element[]`) returns, without logging, every element under `root`
(through open shadow roots) whose inline style sets a layer-consumed input and that is not a scope. `lyra-ui-migrate --rule=theme-scopes`
adds the marker in HTML, Lit and JSX templates and reports dynamic inputs and stylesheet rules;
`lyra-ui-migrate --origin=lyra-v26` runs the same rule together with the other Lyra 27 moves (relocated
locale and editor-data specifiers, `ToolStatus`) and reports removed localization keys.

<!-- focused-token-contracts:start -->
### The colour ramp and the semantic grid

[Choose ramp stops and semantic roles](./token-contracts.md#the-colour-ramp-and-the-semantic-grid).

#### Semantic colour contrast contract

[Check foreground and fill contrast](./token-contracts.md#semantic-colour-contrast-contract).

### Interaction states: hover and press

[Derive hover and pressed colours](./token-contracts.md#interaction-states-hover-and-press).

### Elevation

[Choose an elevation level](./token-contracts.md#elevation).

### A lean entry for a single look — theme-core.css

[Load only the base theme and one look](./token-contracts.md#a-lean-entry-for-a-single-look--theme-corecss).

### Per-role accents — accent-roles.css

[Override individual accent roles](./token-contracts.md#per-role-accents--accent-rolescss).

### Cascade layers

[Set layer order](./token-contracts.md#cascade-layers).

### The shadcn look — looks/shadcn.css

[Apply the shadcn stylesheet](./token-contracts.md#the-shadcn-look--looksshadcncss).

### Where an override actually reaches

[Scope overrides across shadow roots](./token-contracts.md#where-an-override-actually-reaches).

### Tokens with a contract attached

[Check token constraints](./token-contracts.md#tokens-with-a-contract-attached).
<!-- focused-token-contracts:end -->

<!-- focused-theme-runtime:start -->
### Style runtime — @aceshooting/lyra-ui/theme.js

[Configure the theme at runtime](./theme-runtime.md#style-runtime--aceshootinglyra-uithemejs).

#### Vite theme bootstrap plugin types in v34

[Type the Vite bootstrap plugin](./theme-runtime.md#vite-theme-bootstrap-plugin-types-in-v34).

#### Load optional look stylesheets on demand

[Load a look on demand](./theme-runtime.md#load-optional-look-stylesheets-on-demand).

### Content Security Policy: `style-src`

[Use a strict style policy](./theme-runtime.md#content-security-policy-style-src).

### Invalidating canvas theme values

[Refresh colours in canvas views](./theme-runtime.md#invalidating-canvas-theme-values).
<!-- focused-theme-runtime:end -->

<!-- focused-native-styles:start -->
### Optional native styles and CSS utilities

The complete native CSS and utility contract is in the [native styles guide](./native-styles-and-utilities.md#optional-native-styles-and-css-utilities).

#### Utility class inventory

[Read the utility classes](./native-styles-and-utilities.md#utility-class-inventory).

#### Typography

[Read the light-DOM typography rules](./native-styles-and-utilities.md#typography).

#### Using the light-DOM stylesheets with a CSS reset (Tailwind v4 preflight and similar)

[Read the CSS reset guidance](./native-styles-and-utilities.md#using-the-light-dom-stylesheets-with-a-css-reset-tailwind-v4-preflight-and-similar).

#### Bundle-specific override hooks

[Read the override hooks](./native-styles-and-utilities.md#bundle-specific-override-hooks).
<!-- focused-native-styles:end -->

### Composing looks, surfaces and density

Each scope selects look, surface, density, mode and accent independently.

```js
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-ui/looks/material.css';
import '@aceshooting/lyra-ui/density.css';
import '@aceshooting/lyra-ui/accents.css';
import { setLyraStyle, resetLyraStyle, applyLyraStyleScope } from '@aceshooting/lyra-ui/theme.js';

setLyraStyle({ look: 'shadcn', mode: 'system', accent: 'sapphire' });
setLyraStyle({ surface: 'glass' }); // keeps others
applyLyraStyleScope(tableRegion, { density: 'compact' }); // others inherit
applyLyraStyleScope(previewRegion, { look: 'material', mode: 'dark' });
resetLyraStyle(['look']); // resets look only
applyLyraStyleScope(tableRegion, null); // restores authored values
```

`setLyraStyle()` persists supplied fields and retains omitted ones; null resets profile axes, while
`accent: null` clears it. `applyLyraStyleScope()` replaces an element's selection (omitted fields
inherit), without persistence or global events; clearing preserves later author changes. `getLyraStyle()`
reports requested axes and resolved mode.

Or set `data-lr-look`, `data-lr-surface`, `data-lr-density`, `data-lr-mode` and `data-lr-accent`
directly. `theme.css` includes Shadcn and Lyra; other looks need their sheet. Arbitrary ids neither
load nor register.

A named accent other than the default, Emerald, also seeds the eight categorical chart series
(`--lr-theme-color-chart-1` to `-8`): series 1 is the accent's loud brand fill, and the other seven
suit its hue, each at least 3:1 against every built-in surface and separable under the three common
colour-vision deficiencies, in light and in dark. Without an accent, and with Emerald, `none` or a
custom accent colour, charts keep the default series. An explicit `data-lr-chart-palette`, or chart
inputs set through `setLyraStyle()` / `applyLyraStyleScope()` overrides, wins over the accent on the
same element and in every accent region inside it; forced colours keep their system colours.

`defineLyraLook({ id, tokens })` defines a validated immutable runtime look;
`lyraLookCss()` from `theme/look-css.js` creates CSS without DOM access. In app-owned shadow roots
with local boundaries, install `theme.css` and selected sheets; selectors stop at roots, inheritance
crosses.

`@aceshooting/lyra-ui/design-tokens.json` exports `$extensions['com.aceshooting.lyra.looks']`
(schemaVersion 1, base `lyra`), definitions `lyra`, `material`, `shadcn`, `data`, `terminal`,
`high-contrast`, and `defaultStyle`: Shadcn/Glass/Emerald/System/comfortable. The original token tree remains
authoritative; empty `lyra` restores it. Runtime CSS/editor/preview project the default separately.
Portable `{ id, tokens }` works with `defineLyraLook()`; sparse/null branches stay sparse. Load its
resolver to apply a look.

The [theme builder](https://www.lyra-ui.com/docs/?path=/story/theming-theme-builder--editor) is a
documentation tool for modes, contrast, motion, fonts, shape, elevation and chart palettes.

Import/export uses `LyraLook`, `LyraThemeTokens`, version-2 saved-style records and separate
`LyraPreferences`. Preserve runtime look tokens; `getLyraStyle()` snapshots omit them. Imports are
atomic (256 KiB max), reject network-bearing/executable CSS and preserve the last preview on error.
Group reset removes its writes; resetting a token to its look value removes it from every group.

`lyraLookCss()` exports only look CSS (requires `theme.css`, selected sheets and axis attributes).
Use the runtime recipe for custom accent derivation or separate style/preference files. SSR helpers
`lyraStyleAttributes()` and `lyraPreferenceAttributes()` leave system mode unresolved. Install CSS
in every app-owned shadow root with a local boundary.

Diagnostics measure specimens, not certify accessibility; dynamic backgrounds are unmeasured. Keep
chart text/non-color cues. See [contrast guidance](#scoped-contrast-and-motion-preferences).

### Optional shape, typography and elevation presets

These granular modules export immutable token maps. Combine selected maps in `overrides` to retain
the selected look, surface, density, mode and accent:

```js
import '@aceshooting/lyra-ui/theme.css';
import { setLyraStyle } from '@aceshooting/lyra-ui/theme.js';
import { LYRA_SHAPE_PRESETS } from '@aceshooting/lyra-ui/theme/options/shape.js';
import { LYRA_TYPOGRAPHY_PRESETS } from '@aceshooting/lyra-ui/theme/options/typography.js';
import { LYRA_ELEVATION_PRESETS } from '@aceshooting/lyra-ui/theme/options/elevation.js';

setLyraStyle({ overrides: {
  ...LYRA_SHAPE_PRESETS.rounded,
  ...LYRA_TYPOGRAPHY_PRESETS.arabic,
  ...LYRA_ELEVATION_PRESETS.raised,
} });
```

The same maps work with `applyLyraStyleScope(element, { overrides })`. An override map replaces the
previous map as a whole, so rebuild it from the options still selected when changing one option.
`resetLyraStyle(['overrides'])` removes all application overrides and returns to the selected look's
values. For a scoped preview, `applyLyraStyleScope(element, null)` restores its previous authored
values. No preset is imported or applied automatically.

| Module | Presets | Effect |
| --- | --- | --- |
| `theme/options/shape.js` | `square`, `rounded` | Shared control, button and container corners; explicit circle and pill geometry stays intact |
| `theme/options/typography.js` | `system`, `arabic`, `urdu`, `hebrew`, `devanagari`, `thai`, `japanese`, `korean`, `simplified-chinese`, `traditional-chinese` | Body/heading font stacks, compact/snug/normal/loose line heights and line/word-breaking policies; code fonts and font sizes stay unchanged |
| `theme/options/elevation.js` | `flat`, `raised`, `tonal` | Five shadow levels; raised shadows adapt to mode, while tonal uses neutral container steps with no shadows |

Each module also exports its name union: `LyraShapePresetName`, `LyraTypographyPresetName`, or
`LyraElevationPresetName`. Component hooks such as `--lr-button-radius`, a card's `--border-radius`
and `--lr-overlay-shadow-modal` remain authoritative. Elevation presets affect consumers of the
shadow scale; a card whose default shadow is `none` remains flat unless the application opts in,
for example with `--lr-card-shadow: var(--lr-shadow-m)`. Flat and raised change only shadows.
Tonal also sets neutral light/dark container colors and matching quiet text so all five levels
retain readable secondary content. It does not derive a palette from the accent.
No elevation preset changes z-index or positioning.

The optional `--lr-theme-color-surface-container-lowest`, `-low`, the unsuffixed
`--lr-theme-color-surface-container`, `-high` and `-highest` inputs provide five surface levels.
Their shared aliases omit `theme-`. With these inputs unset, lowest and low retain the page surface,
the middle step retains the raised surface, and high/highest retain the overlay surface. Existing
page and overlay theme hooks therefore keep working. Outlined cards consume low, anchored overlay
surfaces consume high, and dialog/drawer panels consume highest. Material supplies warm tonal
steps in both stylesheet and runtime forms. Component hooks such as `--lr-card-outlined-bg` and
`--lr-overlay-surface` still win. Forced colors uses system surfaces and visible boundaries.

Typography presets name installed local fonts and end with system fallbacks; they perform no font
downloads. Choose the preset appropriate to the content and set the application's `lang` and `dir`
normally. Font availability and glyph metrics vary by platform. The presets do not change language,
direction, character shaping or the content itself. Applications should still inspect long text,
combining marks and mixed scripts with their actual fonts and text-zoom settings.

The `urdu` preset prefers Noto Nastaliq Urdu, Jameel Noori Nastaleeq and Urdu Typesetting before
Naskh/system fallbacks. Its compact, snug, normal and loose line heights are 2, 2.25, 2.5 and 2.75
to leave room for Nastaliq's vertical forms. These are adjustable starting values; the installed
font still determines glyph metrics.

`--lr-theme-line-break` and `--lr-theme-word-break` feed the inherited `--lr-line-break` and
`--lr-word-break` aliases. Shared component hosts, `.lr-prose`, typography headings/text and
`.lr-native` text/control descendants consume them. With both inputs unset, authored line/word
breaking continues to inherit. Component-specific overflow and wrapping rules remain authoritative,
and preformatted code retains its own whitespace behavior. Japanese and Chinese presets select
`strict` line breaking with `normal` word breaking; Korean selects `auto` with `keep-all`; the other
presets select `auto` with `normal`. Each preset sets both inputs, so switching scripts replaces
the previous policy. Thai word segmentation depends on the browser's dictionary support and the
content's `lang`; these tokens do not implement a dictionary or insert break characters.

Portable copies are included in `design-tokens.json` at
`$extensions['com.aceshooting.lyra.options']`, with `schemaVersion: 1` and
`presets.{shape,typography,elevation}`. Each named entry is the same token map as the corresponding
runtime export. The modules contain no runtime imports, font assets or chart engines.

### Scoped contrast and motion preferences

Accessibility preferences are independent of the five style axes. Import the optional stylesheet
and use attributes directly, or let the small optional helper manage one scope:

```js
import '@aceshooting/lyra-ui/preferences.css';
import {
  applyLyraPreferences, getLyraPreferences, lyraPreferenceAttributes,
} from '@aceshooting/lyra-ui/theme/preferences.js';

applyLyraPreferences(document.documentElement, { contrast: 'more', motion: 'reduce' });
applyLyraPreferences(preview, { contrast: 'system', motion: 'system' });
const { increasedContrast, reducedMotion } = getLyraPreferences(preview);
const attributes = lyraPreferenceAttributes({ motion: 'reduce' });
// attributes is { 'data-lr-motion': 'reduce' }; escape values through the template renderer.
```

`data-lr-contrast` accepts `system` or `more`; `data-lr-motion` accepts `system` or `reduce`.
Omitted preferences inherit independently through ordinary ancestors, shadow hosts and assigned
slots. A local `system` scope follows its own document's operating-system setting. It can reset an
explicit parent choice, but cannot turn off operating-system reduction or increased contrast.
Invalid attribute values inherit; invalid helper values throw before changing the scope.

Increased contrast promotes quiet component text and borders to the local foreground, keeps focus
rings at least 3px wide, and uses opaque chrome instead of glass. It works with every built-in look
and both modes. It strengthens existing semantic colors; it does not certify arbitrary author
colors or every possible foreground/background pairing. Component-specific color and focus hooks
remain available. Forced-colors mode continues using system colors.

Reduced motion reaches shared CSS transitions and looping indicators, registered animations,
autoplay, canvas animation and smooth scrolling. Running animation/autoplay components respond to
changes in the inherited scope. The explicit `respectReducedMotion: false` escape hatch on
animation utilities and the `ignoreReducedMotion` component properties keep their meaning. Preferences do
not pause an application's audio or video playback.

`applyLyraPreferences()` replaces only its own two attributes. Omitted fields and `null` restore the
previous authored values; later writes made by the application are preserved. It does not write
storage, change the selected look, or dispatch a global event. `getLyraPreferences(element?)`
returns requested `contrast`/`motion` and effective `increasedContrast`/`reducedMotion` booleans;
without an element it reads the document root when available. During SSR the default requests are
`system` and effective booleans are false; render known user choices with
`lyraPreferenceAttributes()`. Importing the helper does not access the DOM or storage.

Adopt `preferences.css` inside each application-owned shadow root that contains local preference
attributes. An inherited choice crosses a shadow boundary without reinstalling the sheet.
Components follow operating-system preferences even when the optional sheet is not imported.
Application-owned elements can import `@aceshooting/lyra-ui/tokens-root.css` and use the same
`--lr-color-text-quiet`, `--lr-color-border`, `--lr-focus-ring` and motion outputs. These outputs
resolve again at each preference boundary, including a nested look or a local `system` reset.

### Compatibility and saved preferences

Component rendering contracts that apply without opting into a style axis: `lr-button-group` sizes to
its content in narrow allocations and reserves no artificial intrinsic width. An explicit host width
remains respected; set `lr-button-group::part(base) { inline-size: 100%; }` when the internal row
should fill that width. The attachment menu inside `lr-prompt-input` follows its explicit
surrounding light/dark mode. Menus clamp their minimum width to the containing allocation and
viewport, and positioned submenus respect the positioner's available width, so the minimum never
forces overflow in narrow spaces or with enlarged text; it remains effective when sufficient space
exists. The default Lyra dark control boundary (`--lr-theme-color-surface-border` and its shared
fallback) clears 3:1 on raised and overlay surfaces; light boundaries, other looks and semantic
palettes are unaffected. Plain chromatic button text moves toward body text on hover/press, and
selected tree rows use on-quiet text in those states, retaining 4.5:1 as their fills change.
Resting plain-button/selected-row text and explicit component foreground overrides are unchanged.
Step numbers and interactive context-meter legend rows use matching semantic fill/text pairs;
control-border colors do not act as their text backgrounds. Material uses 8% hover and 12% press
state layers with its `currentColor` mix partner, keeping filled-action labels at 4.5:1.

Runtime custom accents, including `setLyraStyle({ accent })` and legacy gemstone presets, floor the
loud fill to 4.5:1 against its quiet fill and the built-in reference surfaces because the same token
paints accent text. Its on-loud foreground follows the corrected fill. Checked controls, brand text
and streaming accents follow that loud token; secondary neutral controls are unchanged. The
requested and persisted accent color is retained.

The runtime and no-flash bootstrap still read v1 records written by the retired theme API, whether
they carry `version: 1` or no version, and restore the same style from both. Each field is
validated as in a current record: `mode` must be light, dark, system, auto or unset, `accent` and
`surface` must be valid colors or color maps, and an invalid field keeps its default. A record with
an unknown version restores the defaults. On read, auto becomes system and the old accent
reference surface becomes accentBackground. A saved
`tokens` map remains runtime-look tokens (`lookForm: 'runtime'`), separate from public `overrides`;
without a valid saved look id, the runtime look is named `custom`. A CSS color such as aquamarine
remains a CSS color and is not converted into the named gemstone. New writes use the current style
record while retaining those runtime-look tokens. parseLyraStyleRecord() and
lyraStyleAttributes() provide DOM-free server-rendering helpers; render the returned attributes
through the framework's normal HTML escaping.

Glass is a treatment for eligible navigation and floating chrome. It does not make content panels,
editing controls, charts or base map layers translucent. Dialog and drawer panels, menus and
control-owned listboxes share the chrome treatment; their input interiors stay opaque. Unsupported blur, reduced transparency, increased contrast and
forced colors retain solid fills. Solid surfaces use `backdrop-filter: none`; forced colours paint
`Canvas`. Offer a solid choice wherever the application offers glass, since reduced-transparency
media-query support varies between browsers.

Regular glass defaults to 60% opacity with a 12px blur clamped to 16px.
The public `--lr-theme-surface-opacity` input accepts 0 through 1. Lower opacity exposes more
of the backdrop; the default foreground qualification covers 60%, while a custom lower setting
cannot guarantee contrast against every backdrop. Solid and accessibility preferences retain
opaque fills regardless of this input.
Dark Glass deepens the selected fill at opacity below 70% so light foregrounds remain readable
against bright backdrops; at 70% and above, the selected fill keeps its original color. The
deepening blends toward a darkened `--lr-color-surface` (10% of the surface, the rest black), not
pure black, so a lifted dark palette (for example a neutral grey `--lr-theme-color-surface-default`
and overlay tokens) lifts its Glass chrome with it. That share is small on purpose: the stock
palettes are qualified for 4.5:1 text over a pure white backdrop at 60% opacity, which caps how
light the pane can get. To paint a lifted palette's own overlay colour, set `--lr-theme-surface-opacity`
to 0.7 or higher.

`--lr-theme-surface-glass-dark-share` is the public input for that share. It is a percentage,
default `10%`, read in dark mode only, below 70% opacity. It sets how much of `--lr-color-surface`
the deepening anchor keeps (the rest is black), so raising it lifts dark Glass chrome toward the
surface. It inherits, so set it on `:root` for the whole app or on any container for that subtree;
values outside 0% to 100% clamp. It is deliberately not registered with `@property` (a registered
inherited property slows every re-theme in Chromium), so a value that is not a percentage voids the
dark fill; the development build warns about one set on `:root`. For a softer grey dark mode:

```css
:root {
  --lr-theme-color-surface-default: #1f2023;
  --lr-theme-color-surface-raised: #1f2023;
  --lr-theme-color-surface-overlay: #1f2023;
  --lr-theme-surface-glass-dark-share: 60%;
}
```

The trade-off is contrast: the 4.5:1 qualification over a white backdrop at 60% opacity holds for
the stock palettes only at the 10% default, and a lighter pane lowers light-text contrast over bright
backdrops. After raising the share, re-measure your own text colours, or raise
`--lr-theme-surface-opacity` to 0.7 or higher, where the fill keeps the palette's own colour.
Necessary control borders use the effective painted opacity: their glass adjustment grows as
transparency increases and disappears at 100% opacity. Ordinary and strong borders share this
adjustment; decorative borders and explicit component border overrides keep their own tokens.
Quiet text, focus indicators and transparent actions retain their separate local
contrast-qualified foreground; opaque accent fills retain their own on-colours. Supported chrome
includes app rails, navigation menus, menubars, menus and their context-menu composition, popovers,
selection toolbars, toast items and the owned playback-rate toolbar of `lr-av-player`. Nested glass
chrome is opaque, preventing repeated blur. Independently promoted menus and modal panels start a
new material root. Surface-colored outlined card and disclosure interiors let nested Lyra
controls use their solid border colors while preserving the enclosing edge against glass.
Filled accent interiors retain qualification. Native descendants retain inherited public color
aliases. Custom translucent content fills require the author to choose suitable control borders.
A design panel can offer a Glass opacity range, shown when the selected surface is Glass.
`setLyraStyle({ surfaceOpacity })` takes the same 0–1 scale as the token: it clamps to 0–1, writes
`--lr-theme-surface-opacity` on the document root, persists it with the other style choices,
reports it as `getLyraStyle().surfaceOpacity` and in `lr-style-change` (`changed` includes
`'surfaceOpacity'`), and `lyraThemeBootstrap` restores it before first paint. The factory value of 0.6 leaves the stylesheet token in place.
A finite user selection remains saved even when it matches the current profile. A `null` or non-finite
input, or `resetLyraStyle(['surfaceOpacity'])`, clears the saved selection and restores the active profile default. `applyLyraStyleScope(element, { surfaceOpacity })` sets it for one
subtree. Native `.lr-surface-chrome` wrappers and eligible component chrome consume the same input:

```js
import { getLyraStyle, resetLyraStyle, setLyraStyle } from '@aceshooting/lyra-ui/theme.js';

// <input type="range" min="0" max="1" step="0.01">
slider.value = String(getLyraStyle().surfaceOpacity);
slider.addEventListener('input', () => setLyraStyle({ surfaceOpacity: slider.valueAsNumber }));
resetButton.addEventListener('click', () => resetLyraStyle(['surfaceOpacity']));
```

Scrolling rail, popup, modal-panel and selection-toolbar surfaces keep a stationary decorative blur layer;
the public surface continues to own scrolling, focus and author overflow hooks.

`lr-av-player` additionally offers `controls-surface="clear"`, restricted to its owned toolbar and
backed by its own dark gradient scrim. It requires the glass stylesheet for translucency; without
that stylesheet it retains an opaque scrim. Native audio/video controls stay browser-owned.

### Scroll-region hover outlines

Set `--lr-theme-scroll-region-hover-outline-width` and `--lr-theme-scroll-region-hover-outline-color`
on a theme scope to change the pointer-hover outline on scrollers, virtual lists, tab panels,
carousel viewports, thinking-panel and tool-select-dialog bodies, and chart canvases. Use `0px`
for the width to hide the hover outline. Each component's own hover-outline tokens take precedence.
Keyboard focus continues to use the focus-ring tokens.
