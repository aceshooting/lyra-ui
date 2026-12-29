# Token contracts and cascade layers

## The colour ramp and the semantic grid

Colour uses a tooling ramp to generate the semantic `--lr-*` tokens you normally read.

**The ramp — `--lr-ramp-<variant>-<step>`.** Five variants (`brand`, `success`, `warning`,
`danger`, `neutral`) × eleven steps (`05 10 20 30 40 50 60 70 80 90 95`). The step number is
approximate perceptual lightness: `-05` is nearly black, `-95` nearly white, `-50` the mid tone. The
ramp is generated in OKLCH and retained in canonical token data, so the same step number reads as the same _apparent_ lightness across
every variant — which is what makes the grid above it predictable rather than 45 separate
decisions.

**Never reference a ramp step directly — from application CSS or from a component's own styles.**
A step encodes a light-mode choice: `-50` can be comfortable on white and unreadable on a dark
surface. The ramp values are tooling data, not CSS properties declared on component hosts. Read
the semantic grid instead; it picks the right value per mode and supports theme overrides.

**The grid — `--lr-color-<variant>-<role>-<emphasis>`.** `{brand|success|warning|danger|neutral}` ×
`{fill|border|on}` × `{quiet|normal|loud}` = 45 slots. This is the layer components consume and the
layer to build on. Its _shape_ is identical in light and dark; the generator resolves different
ramp steps into each mode's literal fallback, so a rule written against it is mode-independent.

- `fill` — a background; `fill-loud` also supplies accent text and icons. `on` — text and icons
  that sit **on** the matching `fill`. `border` — an outline.
- `emphasis` runs `quiet → normal → loud`. Louder means more prominent, not lighter or darker: in
  light mode it descends the ramp and in dark mode it climbs it.

### Semantic colour contrast contract

The built-in palettes and looks meet these minimum ratios
for every variant in both modes:

| Foreground or boundary | Background | Minimum contrast |
| --- | --- | --- |
| `on-quiet`, `on-normal`, `on-loud` | The matching `fill-quiet`, `fill-normal`, `fill-loud` | 4.5:1 |
| `fill-loud`, when used as accent text | The same variant's `fill-quiet` | 4.5:1 |
| `fill-loud`, when used as accent text | Page and raised surfaces | 4.5:1 |
| `border-normal`, `border-loud` | Page surface | 3:1 |

For example, a non-neutral `lr-badge` with `appearance="filled-outlined"` or `"filled"` uses
`fill-loud` text on `fill-quiet`; its `"outlined"` and `"plain"` appearances use that text on the
surrounding surface. A current `lr-app-rail-item` uses brand loud-fill text on the brand quiet
fill. The flat `--lr-color-brand` alias is the loud fill, so it inherits these accent-text
requirements. A matching `on-loud`/`fill-loud` pair alone does not qualify a custom palette.

`border-quiet` is deliberately exempt: it exists for decoration that is not load-bearing — a rule
between table rows, a hairline inside an already-bounded card — so never use it as a control's only
boundary. Other cross-tier pairings require their own contrast check.

**Every slot has its own `--lr-theme-*` override**, named after the slot, so one decision can be
rethemed without forking anything beneath it:

```css
/* Both the grid slot and the flat alias below now resolve to this, for every component inside
   the panel (mark the panel <div class="invoice-panel" data-lr-theme-scope>, or use :root). */
.invoice-panel[data-lr-theme-scope] {
  --lr-theme-color-brand-fill-loud: #7c3aed;
}
```

The full runtime chain for one colour is your `--lr-theme-*` input, else the grid slot's generated
fallback. To move a whole tone, set its nine `--lr-theme-color-<variant>-*` inputs; the ramp remains
a design-tool input rather than a consumer override point. Static CSS inputs are applied as
authored: Lyra does not repair their contrast. Qualify every affected pairing above in light and
dark mode, including inherited slots when overriding only part of a row. Also check the actual
surrounding surface and rendered hover/press states, especially with component foreground or
background overrides and translucent surfaces.

Control borders do not follow your surface colours either. When you lift `--lr-theme-color-surface-*`,
check `--lr-color-border` at 3:1 on each surface and raise `--lr-theme-color-surface-border` where it
falls below. The unchecked `lr-switch` track uses that colour as its fill; to change only the switch, set
[`--lr-switch-track-fill` and `--lr-switch-thumb-fill`](../components/lr-switch.md).

For a complete static brand row, this example meets the contract on the **Lyra look with a solid
surface**: its page/raised colours are `#ffffff`/`#f6f8fa` in light mode and
`#1a1a1a`/`#22272e` in dark mode. Put the inputs on an explicit scope such as
`<section class="app-brand" data-lr-look="lyra" data-lr-surface="solid" data-lr-accent="custom" data-lr-theme="light" data-lr-theme-scope>`;
change `data-lr-theme` to `dark` to select the second row. Import `theme.css` as usual.

```css
.app-brand[data-lr-theme='light'] {
  --lr-theme-color-brand-fill-quiet: #eef2ff;
  --lr-theme-color-brand-fill-normal: #c7d2fe;
  --lr-theme-color-brand-fill-loud: #4338ca;
  --lr-theme-color-brand-on-quiet: #312e81;
  --lr-theme-color-brand-on-normal: #312e81;
  --lr-theme-color-brand-on-loud: #ffffff;
  --lr-theme-color-brand-border-quiet: #c7d2fe;
  --lr-theme-color-brand-border-normal: #6366f1;
  --lr-theme-color-brand-border-loud: #4338ca;
}
.app-brand[data-lr-theme='dark'] {
  --lr-theme-color-brand-fill-quiet: #1e1b4b;
  --lr-theme-color-brand-fill-normal: #3730a3;
  --lr-theme-color-brand-fill-loud: #a5b4fc;
  --lr-theme-color-brand-on-quiet: #e0e7ff;
  --lr-theme-color-brand-on-normal: #ffffff;
  --lr-theme-color-brand-on-loud: #1e1b4b;
  --lr-theme-color-brand-border-quiet: #3730a3;
  --lr-theme-color-brand-border-normal: #818cf8;
  --lr-theme-color-brand-border-loud: #a5b4fc;
}
```

Recheck these values when changing the look, surfaces, interaction fills or component overrides.

The flat names are aliases into the grid, kept because they read well at the call site:

```css
--lr-color-brand      /* == --lr-color-brand-fill-loud  */
--lr-color-brand-quiet/* == --lr-color-brand-fill-quiet */
--lr-color-on-brand   /* == --lr-color-brand-on-loud    */
```

**Nine generic slots follow the active `variant`.** On a component that takes `variant`,
`--lr-color-{fill,border,on}-{quiet,normal,loud}` — the same shape as the grid, with the variant
segment dropped — resolve to that element's current variant row. `variant="danger"` re-points
`--lr-color-fill-loud` at `--lr-color-danger-fill-loud`, and so on for all nine. The names keep the
grid's tiers so its contrast promise stays readable at the call site: `on-loud` is legible on
`fill-loud` whatever the variant happens to be. Use them in a `::part()` rule that should track the
element's variant instead of pinning one tone:

```css
/* Follows whatever variant the element is set to. */
lr-callout::part(base) {
  background: var(--lr-color-fill-quiet);
  color: var(--lr-color-on-quiet);
}
```

They are declared only on components whose surface follows `variant`, such as `lr-button`,
`lr-callout`, `lr-alert`, `lr-badge`, `lr-tag` and `lr-chip`. On any other component, including one
whose `variant` colors a single mark (`lr-timeline-item`, `lr-icon`, `lr-menu-item`), use the
fully-qualified grid slot, for example `--lr-color-danger-on-quiet`.

## Interaction states: hover and press

Two knobs plus a partner colour describe every hover and press in the library:

```css
--lr-color-mix-hover    /* 12% — how far a hovered surface moves */
--lr-color-mix-active   /* 22% — how far a pressed one moves */
--lr-color-mix-partner  /* what it moves toward; defaults to #737373 */
```

**Hover and press are a colour mix, not a brightness filter.** The distinction is the whole design:
`filter: brightness()` multiplies every channel, so it lightens a dark control and darkens a light
one only by coincidence, does nothing whatsoever to a pure white or pure black fill, and — because a
filter applies to the element _and its descendants_ — drags the control's text and icons along with
its background. Mixing toward a partner colour has none of those properties: it is defined on the
fill alone, it always moves, and it moves in the direction the surface actually needs.

The default neutral mid-gray `#737373` (shared by the base fallback and the built-in Shadcn look)
keeps the direction automatic across both modes with one value: mixing toward mid-gray darkens a
light surface and lightens a dark one. Looks that prefer a foreground-tracking mix (such as
Material) override `--lr-theme-color-mix-partner: currentColor` so hover and press move toward the
element's text colour instead. Components write it as:

```css
background: color-mix(
  in oklab,
  var(--lr-button-hover-base),
  var(--lr-color-mix-partner) var(--lr-color-mix-hover)
);
```

where the first argument is the colour the surface moves _away from_ — the fill that tier actually
paints. A chrome-less tier (outlined, plain, link) paints no fill of its own and mixes from the page
surface it sits on instead, which is why hovering one still moves.

Because the two knobs are percentages, a theme can flatten or exaggerate **every** interaction in
the library at once — `--lr-theme-color-mix-hover: 4%` for a restrained UI, `20%` for a punchy one —
without touching a single component. Set `--lr-theme-color-mix-partner` to `currentColor` or another
concrete colour when a theme wants a different mix target.

## Elevation

Five shadow steps, so elevation carries information instead of one shadow serving every surface:

| Token            | For                                                                              |
| ---------------- | -------------------------------------------------------------------------------- |
| `--lr-shadow-xs` | a raised affordance inside a control — a segmented control's selected thumb      |
| `--lr-shadow-s`  | a small floating handle or a card lifted off the page — slider thumb, stat card  |
| `--lr-shadow-m`  | an anchored, transient surface — menus, dropdowns, popovers, tooltips            |
| `--lr-shadow-l`  | a persistent panel that owns its own region — drawer, toast, app rail                    |
| `--lr-shadow-xl` | the topmost surface on screen — dialog, command palette, fullscreen widget, tool dialogs |

`--lr-shadow` is an alias for `--lr-shadow-m`.

**The steps are mode-aware, and that is not cosmetic.** Elevation is a luminance difference, and a
12%-alpha black shadow against a near-black surface is not one — so in dark mode the alphas roughly
triple and the geometry of the two largest steps grows, because a wider, softer shadow is what still
reads as depth when the surface underneath is already dark. The shadow _colour_ is its own token,
`--lr-shadow-color` (a bare `R G B` triple, not a full colour, so each step can apply its own
alpha), which lets a theme tint every shadow in the library from one place:

```css
:root {
  --lr-theme-shadow-color: 30 27 75;
} /* every step now casts an indigo shadow */
```

Reach for the tier that matches what the surface _is_, not the one that happens to look right on the
page you are on — that is what keeps two overlapping surfaces reading in the correct order.

## A lean entry for a single look — theme-core.css

An application with one fixed style can import `theme-core.css` in place of `theme.css`. It has the
same inputs, mode rules and document token layer, without the built-in Shadcn look, Glass surface and
Emerald accent: about 83 KB against 104 KB raw, and 10.8 KB against 13.6 KB gzipped. Import one of the
two, not both.

The two entries differ when no style attribute is set. `theme.css` without `data-lr-look`,
`data-lr-surface` or `data-lr-accent` renders the built-in profile: the Shadcn look, Glass surface,
Emerald accent and System mode. `theme-core.css` without attributes renders the Lyra look, Solid
surface, no accent and System mode, which is what `theme.css` renders only when those choices are
named explicitly (`data-lr-look="lyra" data-lr-surface="solid" data-lr-accent="none"`). Switching an
attribute-free page from `theme.css` to bare `theme-core.css` therefore changes its rendering, for
example the form-control font size, radii and widths.

The exact lean equivalent of attribute-free `theme.css` is `theme-core.css` plus `looks/shadcn.css`,
`surfaces/glass.css` and `accents.css`, with the three choices named on `<html>`; the opt-in sheets
apply only under their attribute:

```html
<html data-lr-look="shadcn" data-lr-surface="glass" data-lr-accent="emerald">
```

That combination is larger than `theme.css`, so keep `theme.css` for the built-in profile and use
`theme-core.css` when the page adopts the Lyra look or another single look:

```css
@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;
@layer lr-theme-preset.look, lr-theme-preset.density, lr-theme-preset.surface, lr-theme-preset.accent, lr-theme-preset.mode;
@import "@aceshooting/lyra-ui/theme-core.css";
```

Add only the sheets for the choices you select, then select them with attributes or the style API.
Each sheet is the one that style needs under `theme-core.css`:

| Choice | Add |
|---|---|
| `look: 'shadcn'`, `'material'`, `'data'`, `'terminal'`, `'high-contrast'` | `looks/<look>.css` |
| `surface: 'glass'`, or the `.lr-surface-chrome` class | `surfaces/glass.css` |
| a named `accent` such as `'emerald'` | `accents.css` |
| a per-role `data-lr-accent-<role>` remap | `accent-roles.css` |
| `density: 'compact'` or `'touch'` | `density.css` |

An application that keeps the whole built-in profile should stay on `theme.css`, which is smaller
than `theme-core.css` plus those three sheets.

The style runtime's defaults remain Shadcn, Glass and Emerald, so name all three axes before relying
on the runtime. `setLyraStyle({ look: 'lyra', surface: 'solid', accent: null })` does this once;
development builds warn when a selected choice has no stylesheet. For first paint, declare the fixed
axes on `<html>` and restore only the mode, as in
[Fixed host axes with saved mode](./theme-runtime.md#style-runtime--aceshootinglyra-uithemejs):

```html
<html data-lr-look="lyra" data-lr-surface="solid" data-lr-accent="none">
  <head>
    <meta charset="utf-8" />
    <script src="/theme-bootstrap.js" data-lr-theme-restore="mode"></script>
    <link rel="stylesheet" href="/theme-core.css" />
  </head>
</html>
```

## Per-role accents — accent-roles.css

`data-lr-accent` names the brand palette. To recolor another semantic role declaratively, import
`accent-roles.css` and name a gemstone on the role's own attribute: `data-lr-accent-neutral`,
`data-lr-accent-success`, `data-lr-accent-warning` or `data-lr-accent-danger`. The values are the
nine gemstones that `data-lr-accent` accepts (`emerald`, `peridot`, `topaz`, `ruby`, `tourmaline`,
`amethyst`, `aquamarine`, `sapphire`, `hematite`), plus `none`.

```css
@import "@aceshooting/lyra-ui/theme.css";
@import "@aceshooting/lyra-ui/accent-roles.css";
```

```html
<html data-lr-accent-success="aquamarine" data-lr-accent-danger="tourmaline">
  …
  <section data-lr-accent-success="sapphire">…</section>   <!-- this region only -->
  <aside data-lr-accent-success="none">…</aside>           <!-- the look's own success colours -->
</html>
```

- **Same ramp as brand.** A remapped role gets exactly the quiet, normal and loud fill, border and
  `on` ramp that `data-lr-accent="<gemstone>"` gives brand, in both light and dark mode, qualified
  by the same rules: every `on` colour meets 4.5:1 on its fill, the loud fill meets 4.5:1 as text on
  the quiet fill and on every built-in reference surface (each look's page and raised surfaces),
  and normal and loud borders meet 3:1 against those surfaces. Every component that reads `--lr-color-<role>-*` follows, including
  `variant="success"` and friends.
- **Defaults are unchanged.** Without a role attribute, or without `accent-roles.css`, each role
  keeps the look's colours. Brand and the focus ring belong to `data-lr-accent`; a role attribute
  never moves them, and remapping one role leaves the others alone.
- **Scoping.** Each attribute is a theme scope, so it works on any element and nests: a closer
  attribute wins, `none` restores the look's colours for that role below it, and an unknown value
  changes nothing. A `data-lr-accent` element starts a fresh accent scope for every role, so set the
  role attributes on that element (or inside it) as well when you nest a brand accent. Both
  attributes compose on one element.
- **Mode, contrast and forced colours.** The role follows the mode of its nearest scope
  (`data-lr-mode`, `.lr-dark`, System). `prefers-contrast: more` and `data-lr-contrast="more"` still
  strengthen control borders and focus rings exactly as they do with a brand accent. Under `forced-colors: active` the role aliases resolve to system colours, so
  a remap never overrides the user's palette.
- **Runtime precedence.** `setLyraStyle({ accent: { success: '#0d9488' } })` and
  `applyLyraStyleScope()` write inline per-role ramps, which win over the attribute on the same
  element; use them for arbitrary colours, and the attributes for the built-in palette with no
  JavaScript and no first-paint flash.
- **Cost.** `theme.css` and `theme-core.css` carry only the four scope selectors;
  `accent-roles.css` (under 3 KB gzipped) holds the palettes, so pages that never remap a role pay
  nothing.

## Cascade layers

`theme.css` declares its layer order up front, with base inputs in `lr-theme` and built-in profile
rules in the `lr-theme-preset` sublayers:

```css
@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;
```

- **`lr-reservations`** — the lowest layer; holds the `:not(:defined)` footprint rules only when
  the optional `reservations.css` asset is imported, so any utility or override outranks them.
- **`lr-base`** — contains the explicitly scoped native-element rules only when the optional
  `native.css` asset is imported.
- **`lr-theme`** — contains the base theme inputs and token resolvers.
- **`lr-theme-preset`** — the compatibility layer name for look, density, surface, accent and mode
  rules. `theme.css` already supplies the built-in Shadcn, Glass and Emerald profile here; optional
  look stylesheets add their own rules to the same sublayers.
- **`lr-utilities`** — contains exact `lr-*` classes only when the optional `utilities.css` asset is
  imported.
- **`lr-overrides`** — named so an application can opt its own rules into a defined position
  relative to Lyra's rather than inventing one.

**The consequence, stated plainly: any _unlayered_ declaration you write beats _every_ layered one,
whatever its specificity and whatever the load order.** So a plain
`:root { --lr-theme-color-brand-fill-loud: … }` in your own stylesheet wins even when your file is
loaded _before_ `theme.css`, and it needs no `!important` and no extra specificity. That is the
point of layering the theme at all: before this, `theme.css` declared its tokens unlayered at
`:root` — specificity (0,1,0), identical to a consumer's own `:root` rule — so whether your
override won came down to which stylesheet the bundler, the `<link>` and the `@import` happened to
emit first. Declaring the order up front also fixes it regardless of the order the stylesheets
themselves load in.

To place your overrides deliberately rather than relying on being unlayered:

```css
@layer lr-overrides {
  :root {
    --lr-theme-color-brand-fill-loud: #7c3aed;
  }
}
```

Lyra's styles use six named cascade layers. Layer order is fixed by the first order statement the
browser sees, so an application layer declared before Lyra's names can lose even when it appears
later in the stylesheet. Either leave overrides unlayered, which outranks the named layers, or
declare the complete Lyra order before your application layer:

```css
/* 1. Unlayer them — an unlayered rule outranks all six Lyra layers unconditionally,
      whatever the load order. This is the one that cannot be broken by an import move. */
:root {
  --lr-theme-color-brand-fill-loud: #7c3aed;
}

/* 2. Or keep your layer and pin it after Lyra's, once, before anything else loads. */
@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides, app-theme;
@layer app-theme {
  :root {
    --lr-theme-color-brand-fill-loud: #7c3aed;
  }
}
```

The second form is the one to reach for when the application already has a layer architecture:
re-declaring the order is additive, and the first occurrence of each name is what fixes its
position — so stating all seven names yourself pins `app-theme` last no matter when `theme.css`
loads. Name **every** Lyra layer when you do, `lr-theme-preset` included: a name missing from the
first statement the browser sees is appended at the end, so an older four-name statement (without
`lr-theme-preset`) would rank an imported look preset above `lr-overrides` and your own layer. Every Lyra stylesheet that declares an order repeats the same six names for exactly this
reason.

The same rule decides application **fallback fills**. A page that keeps plain `background` rules
for dialogs or panels (so it also renders without the component bundle) and uses an unlayered rule
on an `.lr-surface-chrome` element overrides the Glass fill; declare a low-priority layer before
Lyra's names (`@layer app-base, lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;`)
for those fallbacks, or set `--lr-surface-background`. See
[Application fallback fills and cascade layers](native-styles-and-utilities.md#application-fallback-fills-and-cascade-layers).

<a id="the-shadcn-look--themesshadcncss"></a>

## The shadcn look — looks/shadcn.css

`theme.css` already installs Shadcn as the built-in default and supports explicit
`data-lr-look="shadcn"` scopes. Import it once; the separate Shadcn sheet is unnecessary for this
profile:

~~~ts
import "@aceshooting/lyra-ui/theme.css";
import { setLyraStyle } from "@aceshooting/lyra-ui/theme.js";

setLyraStyle({ look: "shadcn" });
~~~

Shadcn composes with the independent mode, surface, density and accent axes. For a local region,
set data-lr-look="shadcn" on that region or use applyLyraStyleScope(). A nested data-lr-mode="dark"
still changes mode without changing the look.

The separate `looks/shadcn.css` sheet remains compatible. Besides the same scoped look values, it
adds legacy `.light` and `.dark` mode aliases inside a Shadcn scope. Import that sheet only when
those aliases are needed; prefer `data-lr-mode`, `data-lr-theme` or `.lr-light`/`.lr-dark` for new
code. Explicit Lyra mode selectors on the same element take precedence over the compatibility aliases.

The look sets --lr-theme-* inputs, so no component API changes. Its rules use Lyra's named cascade layers: unlayered application rules still win, and runtime accent ramps still take precedence over look values for the roles they paint. Import order between theme.css and looks/shadcn.css does not change the layer order.

The shadcn look uses Neutral for primary and secondary controls. Its default button appearance is primary; filled is secondary, outlined is outline, plain is ghost, and danger remains destructive. The measured palette keeps control borders at least 3:1, uses an opaque focus color, keeps chart series contrast-qualified, and mixes hover and press toward mid grey so the monochrome primary still has a visible interaction state. Code-fence syntax colors continue to use the built-in light/dark Shiki themes.

Accents are independent from the look. A named accent such as emerald recolors the default button, checked controls, and focus ring while secondary and muted neutral tiers stay grey. Select mode with setLyraStyle({ mode: "system" }) or an explicit light/dark choice so the runtime resolves the accent ramp and updates data-lr-theme. Toggling an application class alone does not update an accent ramp managed by the runtime.

Override the look through an unlayered application rule or the lr-overrides layer:

~~~css
@layer lr-overrides {
  [data-lr-look="shadcn"] {
    --lr-theme-color-brand-fill-loud: #4f46e5;
  }
}
~~~

Use theme.css and the data-lr-look axis for new styling; looks/shadcn.css is needed only for the
compatibility aliases above.

## Where an override actually reaches

**Shared computed `--lr-*` outputs are resolved at theme scopes and inherited everywhere else.** That
includes palette, spacing, radius, typography and motion outputs such as `--lr-color-brand`,
`--lr-space-m` and `--lr-radius`. No component re-declares them on its host, so:

- **A `--lr-theme-*` input** retunes everything below it **when it is set on a theme scope**. Set on a
  plain wrapper, a component's inline style, or an application component's own `:host` rule, it no
  longer re-derives the components below; add `data-lr-theme-scope` to that element.
- **A `--lr-*` output** set on an ancestor now reaches every component below it, until the next theme
  scope (which re-derives every output). The outputs _derived_ from it (`--lr-focus-ring` from
  `--lr-focus-ring-color`, `--lr-color-brand` from `--lr-color-brand-fill-loud`,
  `--lr-transition-interactive` from `--lr-transition-fast`) keep the scope's values unless the
  element is itself a scope.
- **Border outputs stop at an opaque content interior.** The bodies of `lr-card`, `lr-details` and
  `lr-accordion-item` restore the nearest scope's unqualified `--lr-color-border` and
  `--lr-color-border-strong` for their content (inside a glass surface the surface would otherwise
  hand its translucency-qualified borders to opaque content). A `--lr-color-border` set on such a
  component, or above it, still applies to the chrome that reads it, but not to the content; set
  `--lr-theme-color-surface-border` on a theme scope, or a component hook such as
  `--lr-input-border-color`, to reach the content.

```css
/* Reaches everything in the subtree, however deeply nested: the element is a theme scope. */
.invoice-panel[data-lr-theme-scope] {
  --lr-theme-color-brand-fill-loud: #7c3aed;
}

/* An output reaches the subtree down to the next scope; its dependants do not follow it. */
.invoice-panel {
  --lr-color-brand: #7c3aed;
}
```

Documented component hooks are different: `--lr-<component>-*` properties (plus an upstream
mirror's documented unprefixed spellings) are public inputs. Components consume each public input
through a use-site fallback backed by a private default; they do not redeclare the public name on
`:host`. A component hook therefore inherits through wrappers and nested shadow hosts, while a
value set directly on the component remains authoritative. This makes one wrapper declaration a
reliable way to theme a group of matching components:

```css
.invoice-actions {
  --lr-button-radius: var(--lr-radius-pill);
  --lr-button-fill: var(--lr-color-brand-quiet);
}
```

State and size selectors change only the private fallback. An inherited or direct public value
continues to win in every state and size tier.

Retune one control through its component hook, not by setting a shared output such as
`--lr-color-text` or `--lr-font-size-md-sm` on its host: the shared output also reaches every other
surface inside that control, and a theme scope re-derives it. For example, `--lr-checkbox-label-color`
and `--lr-checkbox-label-font-size` (and the `lr-radio` / `lr-switch` equivalents) restyle a choice
label alone.

**Diagnostic:** if a `--lr-theme-*` input has no effect on a nested component, check that the element
carrying it is a theme scope (the development build warns once per page about an inline input on an
element that is not, and `findUnscopedThemeInputs()` lists them). If a documented component-specific hook
fails when inherited from a wrapper, that is a component bug; setting the same hook directly on
every host should not be necessary.

**There is no way to tell a live `--lr-*` declaration from a dead one without rendering.** A dead
declaration is byte-identical to a working one in the stylesheet; a stylesheet-text check cannot
distinguish it. Verify with `getComputedStyle` on the real element in the real state, and perturb
the value deliberately to confirm the assertion actually bites.

The same trap has a second form inside a component's own styles: a _declared_ value always wins
over a `var()` fallback arm, and `auto` is a declared value. That is why the exact-height escape
hatches (`--lr-input-control-height`, `--lr-select-trigger-height`, `--lr-chip-height`, …) are
undeclared by default rather than set to `auto`. Setting one _to_ `auto` is therefore not the same
as leaving it alone: it wins over the fallback arm and makes the per-size minimum-height floor dead
code. See each control's own reference page for its exact pair.

## Tokens with a contract attached

- **The `--lr-layer-*` stacking scale** orders every z-index the library sets. It is part of the
  [stable subset](./styles-and-tokens.md), so application chrome can read it; a site header uses
  `z-index: var(--lr-layer-sticky)`. Lowest first:
  `--lr-layer-base` (`0`), `--lr-layer-content` (`1`, positioned content inside a component),
  `--lr-layer-sticky` (`100`, page-level sticky chrome such as `lr-page`'s banner, header and
  subheader), `--lr-layer-dropdown` (`900`), `--lr-layer-popover` and `--lr-layer-modal` (`1000`)
  and `--lr-layer-toast` (`9999`). Each reads a `--lr-theme-z-index-*` input of the same suffix
  (`--lr-theme-z-index-sticky` for the sticky layer) on `:root` or a theme scope. Keep the order when
  you retheme: a sticky value at or below content lets scrolled page content paint over the bars and
  take their clicks, and one at or above dropdown covers anchored menus opened from page content.
  Sticky headers inside a component in the page content (an `lr-table` header row, a viewer's header
  row) stay in the content tier, below the page's sticky layer.

- **`--lr-form-control-touch-font-size-min`** (default `16px`) floors the font size of every text
  field under a coarse or hover-less pointer, so mobile Safari does not zoom on focus. Keep it at
  16px or above for that guarantee; `0px` opts out. See `llms/components/lr-input.md`.

- **`--lr-theme-icon-button-size`** (default `2.25rem`) backs `--lr-icon-button-size`, the tappable
  box of **every** icon-only control in the library — `lr-icon-button` itself, and the
  expand/clear/toggle affordances inside `lr-date-input`, `lr-combobox`, `lr-input`, and
  `lr-select`, plus the interactive `lr-switch` target. It is a minimum size. Keep the resolved value **at or above 24px**
  (WCAG 2.2 SC 2.5.8 target size); the default leaves headroom. Lowering it below that shrinks
  every affordance in the library at once.
- **`--lr-icon-button-size-scope`** resizes icon buttons for **one subtree** instead of the whole
  application. Set it on any wrapper; it inherits past intervening components and reaches every
  icon-only control below it. Three names, three scopes — pick by how far you want the change to
  reach:

  | Property | Scope | Set it on |
  | --- | --- | --- |
  | `--lr-theme-icon-button-size` | application-wide | `:root`, or any ancestor |
  | `--lr-icon-button-size-scope` | one subtree | the wrapper you want affected |
  | `--lr-icon-button-size` | one element | the icon-only control itself |

  `--lr-icon-button-size-scope` wins wherever both ancestor inputs are set — the narrower scope
  takes precedence, and it has to: the shipped `design-tokens.css` declares
  `--lr-theme-icon-button-size` on `:root`, and a `var()` chain only falls through for a property
  that is unset *everywhere*, not merely shadowed nearer the element. Reading the theme tier first
  therefore made this knob inert for anyone loading that stylesheet. `--lr-icon-button-size`
  is **element-scoped on purpose** and is not a wrapper knob: every component re-declares it on its
  own host so the touch-target floor can apply per element, so a value set on a wrapper is replaced
  at the first component in between and never reaches anything nested inside one. That behaviour is
  unchanged — use `--lr-icon-button-size-scope` for the wrapper case.

  ```css
  /* A dense toolbar, without touching the rest of the app. */
  .message-toolbar {
    --lr-icon-button-size-scope: 1.75rem;
  }
  ```

  The coarse-pointer floor still applies to both ancestor inputs: on a touch device (`hover: none`
  or `pointer: coarse`) a resolved value below `2.75rem` is raised back to it, so the new subtree
  knob is not a way around WCAG 2.2 SC 2.5.8 — a deliberately dense desktop toolbar still becomes
  tappable on a phone.
- **Optional shape and heading inputs.** `--lr-theme-border-radius-button` feeds the button radius;
  unset, it falls through `--lr-radius` to `--lr-theme-border-radius-m`. Native buttons follow the
  same input when the optional `native.css` sheet is imported inside `.lr-native`.
  `--lr-theme-border-radius-container` sets card, disclosure, table, grid and floating-panel
  corners; unset, these keep their existing radius.
  Component hooks such as `--lr-button-radius`, a card's `--border-radius`, and
  `--lr-overlay-radius` still win. Explicit circle, pill, plain and edge-attached presentations
  keep their geometry. `--lr-theme-font-family-heading` changes semantic heading wrappers, the
  light-DOM heading utilities, and native headings inside `.lr-native` when `native.css` is imported;
  unset, headings inherit their surrounding font as before.
  Body, code and locally styled heading text keep their own fonts.
- **Optional row minimum.** `--lr-theme-table-row-height` supplies a minimum for `lr-table` and
  `lr-data-grid`. It has no global baseline: a table remains content-driven, and a grid keeps its
  own size ladder. Density scales this minimum together with each grid size baseline; row content
  can grow beyond it. A table's `--lr-table-row-height` or a grid's `--row-height` overrides that
  calculation, subject to density target floors. These inputs inherit through component boundaries.
- **`--lr-color-border-subtle`** is the decorative border tier
  (`#e5e5e5` in light, white at 10% in dark by default). Components draw only purely
  decorative edges with it — a divider or rule, a card, panel, table or section edge, a separator
  between items, a gutter line — never the only visible boundary of an interactive control or of a
  meaningful graphic, which WCAG 2.2 SC 1.4.11 holds to 3:1 and which therefore stay on
  `--lr-color-border`. Form controls never read it (a build gate enforces that). Set
  `--lr-theme-color-surface-border-subtle` to retune decoration without weakening a single control
  boundary — it may be well below 3:1, or translucent. To change control borders, set
  `--lr-theme-color-surface-border` instead and keep it at 3:1 against both the page and the raised
  surface. Forced-colours mode maps both tokens to the same system colour. Use the same split in your
  own components: `tokens-root.css` publishes `--lr-color-border-subtle` at `:root`.
- **`--lr-color-surface-overlay` is its own input.** It is the panel colour behind every floating
  surface — dropdowns, listboxes, menus, toasts, popovers, dialogs, and the `lr-app-rail` mobile
  drawer — and defaults to `#ffffff` in light and `#171717` in dark. It does not follow
  `--lr-theme-color-surface-default`: when you re-skin the page surface, set
  `--lr-theme-color-surface-overlay` (or `--lr-theme-color-surface-container-high`) to match.
- **Aligning your own content next to a checkbox or radio.** `--lr-checkbox-label-indent` /
  `--lr-radio-label-indent` publish the label offset, but custom properties inherit _down_, not
  sideways, so a sibling node in your tree cannot read them off the control. Set the token on a
  wrapper of both instead; it then moves the label and your content together:
  ```css
  .option { --lr-checkbox-label-indent: 2.5rem; }
  .option .note { padding-inline-start: var(--lr-checkbox-label-indent); }
  ```

**`llms/tokens.md` is the full generated catalog** of every token. It records the theme input and
fallback for themeable tokens, and the resolved alias, ramp, or fixed value for derived tokens —
consult it rather than guessing a token name.

```css
@import "@aceshooting/lyra-ui/theme.css"; /* optional ready-made light + dark base */
:root {
  --lr-theme-color-brand-fill-loud: #7c3aed;
}
```

Switch modes by putting `class="lr-light"`/`class="lr-dark"` (or `data-lr-theme="light"`/`"dark"`,
or `data-lr-mode`) on any element, including a component itself; with `theme.css` imported it also
sets `color-scheme`. **Every engine follows the nearest mode scope, with or without `theme.css`:** the
document layer carries mode to every scope through two inherited private switches, so a `.lr-light`
island inside a `.lr-dark` region is light, a mode-neutral scope keeps its ancestor's mode, and the
OS preference decides the root unless the root carries an explicit mode. A real `--lr-theme-*` value
still wins over the built-in light or dark default.

Each component host also keeps `:host([hidden]) { display: none !important; }` and an inherited
`box-sizing: border-box` reset.

**Prefer tokens over parts.** Before writing a `::part()` rule, check the component's CSS custom
properties: its reference page lists them beside its parts, and most geometry and paint already has
one, for example `--lr-icon-button-size` and `--lr-icon-button-padding-inline` for an icon button,
`--lr-button-padding-*`, `--lr-button-min-height` and `--lr-button-font-size` for a button, or the
`--lr-code-block-padding` and `--lr-code-block-radius` for a code block. A token survives internal
restructuring, follows the component's own state rules (hover, pressed, disabled), and reaches nested
compositions; a part rule does none of these. Reach for `::part()` only for a declaration no token
covers.

**Scrollbars.** Three opt-in theme inputs restyle the library's internal scroll containers at once:
`--lr-theme-scrollbar-width` (`auto`, `thin` or `none`), `--lr-theme-scrollbar-gutter` (`auto` or
`stable`) and `--lr-theme-scrollbar-color` (a thumb and a track color, for example
`var(--lr-color-border-strong) transparent`). Each defaults to the container's own value (`auto` for
color) and inherits, so set it on `:root` for the whole application or on any ancestor for one
region. Engines without `scrollbar-color` support ignore the color input.
