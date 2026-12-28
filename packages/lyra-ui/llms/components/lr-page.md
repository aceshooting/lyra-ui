<!-- GENERATED from llms/layout/lr-page.md -->

# `lr-page`

- **Import** `import '@aceshooting/lyra-ui/components/lr-page.js';` (stable alias, registers tag)
- **Class** `LyraPage`, unregistered from `@aceshooting/lyra-ui/components/layout/page/page.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 22 parts, 31 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `aside`: `--lr-page-aside-bg`; `banner`: `--lr-page-banner-bg`; `header`: `--lr-page-header-bg`, `--lr-page-header-position`; `menu`: `--lr-page-menu-bg`; `subheader`: `--lr-page-subheader-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-page`

The mobile navigation drawer enters the browser top layer, escaping fixed headers and transformed
or clipped ancestors while keeping its host and navigation content in place. It also remains
interactive when opened outside an existing native `dialog.showModal()`, using an internal native
modal surface. Escape, close vetoes, and focus return keep their usual behavior; desktop navigation
remains in the page grid.

Semantic application/page shell with page-wide banner/header/subheader/footer regions, a compact
menu, primary navigation, main header/content/footer, and an aside. It derives mobile versus
desktop presentation from **its own allocated inline size**, not the viewport: a Page inside a
narrow split pane becomes mobile even on a wide monitor. The first/server-safe state is desktop;
the first live measurement corrects it before normal interaction.

Navigation has one static shadow subtree and one `navigation` slot in both presentations. Desktop
places it in the grid; mobile promotes that exact subtree into a logical-edge modal drawer. Assigned
nodes are never cloned or recreated, so focus, custom-element instances, form state, scroll state,
and event listeners survive every breakpoint crossing.

In both presentations the `body` part takes the page height left over by the banner, header,
subheader, and footer, and the `main` part stretches to fill it, so a short main still reaches the
bottom of the page. Desktop does this in the grid; mobile stacks menu, main, and aside in a column
whose main grows.

**Properties:**

- `view: 'mobile' | 'desktop' = 'desktop'` (reflected) — current allocation-derived presentation.
  Unsupported values normalize to `desktop`, and an unsupported attribute is rewritten to the
  normalized value.
- `navOpen: boolean = false` (attribute `nav-open`, reflected) — mobile drawer state. Navigation is
  visible on desktop independently. The state is retained through a desktop crossing, so returning
  to mobile restores the same open drawer rather than replacing its content.
- `mobileBreakpoint: string = '768px'` (attribute `mobile-breakpoint`, not reflected) — accepts a
  bare number/px length, `rem` resolved against the live root font size, or `em` resolved against
  the Page's live font size. Inline allocation changes reclassify the Page using its resolved
  threshold. Changes to height alone skip this work. Changing the breakpoint or its font size,
  or reconnecting the Page, resolves the threshold again. `vw` and `vh` track the size of the
  owner window. Invalid values, including `%`, `calc()`, and `var()`, fall back to `768px`.
- `autoStickyOffsets: boolean = false` (attribute `auto-sticky-offsets`, reflected) — positions
  sticky regions below the measured banner, header, and subheader. Their height properties still
  set minimum sizes and provide offsets during server rendering and before measurement.
- `disableSticky: string | null` (accessor over the existing `disable-sticky` attribute; reads `null` when absent, `null` removes it) — the
  whitespace-separated regions whose sticky positioning is disabled (see below); `null` keeps every
  region sticky.
- `nonce` (reflected, no default) — accepted so migrated `wa-page` markup keeps it; it changes
  nothing, because the Page injects no `<style>` or `<script>` element (its styles are constructable
  stylesheets, which a `style-src` nonce does not govern).
- `navigationPlacement: 'start' | 'end' = 'start'` (attribute `navigation-placement`, reflected) —
  a logical placement: `start` is left in LTR and right in RTL; `end` is the reverse. Unsupported
  values normalize to `start` (an unsupported attribute is rewritten to it), and the drawer also
  uses the start edge while the attribute is absent.
- The native `tabIndex` property reflects the host's `tabindex` attribute. The Page sets it to `-1` by default
  and preserves an authored value. The default keeps the host programmatically focusable so a
  skip link or URL fragment can transfer focus into the main content.
- `withoutNavigationToggle: boolean = false` (attribute `without-navigation-toggle`, reflected) and
  `disableNavigationToggle: boolean = false` (attribute `disable-navigation-toggle`, the Web Awesome
  name, not reflected) are one switch; either one is enough —
  hides the built-in mobile toggle and suppresses the unused fixed `[part~="dialog-wrapper"]`
  layer while closed on mobile. One or more custom controls assigned to `navigation-toggle`, or
  a slotted control carrying `data-toggle-nav`, can still open the drawer (`nav-open`). While no
  toggle is shown, its container takes no part in the header layout, so slotted header content
  spans the header.
- `fillMain: boolean = false` (attribute `fill-main`, reflected) — turns `[part~="main"]` and
  `[part~="main-content"]` into full-height flex columns with `min-block-size: 0` so full-height
  workspace content fills the remaining page height without overflowing.
- `strings`/`locale` and host `aria-label` follow the shared localization contract. `aria-label`
  overrides the localized name of the internal navigation landmark and mobile drawer dialog; an
  empty, blank or whitespace-only value keeps the localized `navigation` name, since both need one.

**Methods:** `showNavigation(): void`, `hideNavigation(): void`, and
`toggleNavigation(): void` update `navOpen`. `visiblePixelsInViewport(element: HTMLElement | null):
number` returns the element's finite, viewport-clamped vertical intersection in CSS pixels (`0` for
`null`, invalid geometry, no intersection, or an element in a detached document with no viewport).
This is a deliberate owner-realm safety divergence from Web Awesome 3.15, whose method returns
`null` for a null input and measures detached-document geometry against the ambient page viewport;
code migrating from `wa-page` should treat Lyra's always-finite `number` result as canonical.

**Events:** `lr-nav-toggle-request` (cancelable; `detail: { open }` is the `navOpen` state proposed
by `showNavigation()`/`hideNavigation()`/`toggleNavigation()` or a built-in dismissal — backdrop
click, Escape, or an available default/custom navigation-toggle or `data-toggle-nav` control, all of
which route through those same methods. Call `preventDefault()` to leave `navOpen` unchanged.), then `lr-nav-open-change`
(non-cancelable; `detail: { open }`) once an accepted request has changed `navOpen`; setting
`navOpen` directly fires neither.

The default mobile toggle is a native button. Its localized `toggleNavigation` accessible name
(`Toggle navigation` by default) stays the same when activation opens the drawer and Escape closes it.
`aria-expanded` changes between `true` and `false`. The button also has `aria-haspopup="dialog"`
and `aria-controls` pointing to this Page's unique drawer. Opening
uses Lyra's shared modal overlay stack for inerting, scroll lock, Escape/backdrop dismissal, focus
trapping, stacking, reconnect suspension, and focus return. Moving an open Page (a same-instance
reparent) re-resolves its native modal presentation for the new position, for example out of or
into an open modal `<dialog>`, and adopting it into another document forgets openers recorded in
the previous one. Modal inerting is scoped to the live
drawer root, so header/main/footer siblings inside the Page become inert without inerting the
drawer itself. Every custom `navigation-toggle` and the composed descendant that actually receives
focus are wired to the same state with `aria-haspopup="dialog"`, synchronized `aria-expanded`, and
the localized `toggleNavigation` label when unnamed (a blank or whitespace-only `aria-label` counts
as unnamed). Any available assigned control opens the same Page-owned drawer, including one
forwarded through another component's slot, while disabled (natively, or by a custom element's
`disabled` attribute or property), `aria-disabled`, hidden, and inert controls — or ones inside a
hidden, inert or `aria-hidden` ancestor — remain non-actions. One that matches `:disabled` or has `disabled` or `aria-disabled="true"` also
takes no hover or pressed fill; a custom element that is disabled only by its property must reflect it
for that. The same holds for
`data-toggle-nav` controls, and one inside a nested Page toggles only that nested Page. The component
supplies the real drawer to the shared controls owner; current browsers normalize that inward
private relationship to the public Page host. Generated whole-value state remains authoritative
while assigned, authored relationship tokens compose, and exact initial or late-authored baselines
return when a toggle is replaced, removed, or the Page disconnects. If the opening toggle is
replaced while the drawer is open, both the ARIA owner and eventual focus-return target retarget to
the next available assigned toggle's real composed control.

Closing the drawer returns focus to the control that opened it: the activated `navigation-toggle`
or `data-toggle-nav` control, or — for `showNavigation()`/`navOpen` opened from script — whatever
held focus outside the drawer when it opened. When that control cannot take focus, the default
navigation toggle, then the main landmark, receive it instead. The return is attempted as the
drawer closes and, if that attempt could not reach the opening control (a host commonly hides its
menu button while the drawer is open and re-shows it from its own render in response to
`lr-nav-toggle-request`), again once the close's update has completed and one animation frame has passed.
That second pass only acts while focus is still inside the closed drawer, on the fallback the first
attempt chose, or lost to `<body>` — focus moved elsewhere in the meantime (a router focusing the
new view's heading, say) is never taken back — and it follows the same order.

`navigation-toggle-icon` is decorative visual content: its assigned subtree is inert and hidden
from assistive technology, while the native toggle retains the sole action and localized name.
Likewise, `skip-to-content` replaces only visible skip-link text; its assigned subtree is inert and
hidden from assistive technology, but its text names the Page's sole skip link. Supply text or a
glyph as appropriate to the slot, not a separate interactive control: `skip-to-content` needs
descriptive text, while `navigation-toggle-icon` needs a glyph.

The focus-visible skip link has a localized `Skip to content` fallback and focuses the unique
internal `<main>`. Native URL fragments cannot address an id inside a shadow root, so the Page host
is the unique, programmatically focusable fragment target; activation then focuses and scrolls its
own main landmark, instantly under reduced motion (`prefers-reduced-motion` or
`data-lr-motion="reduce"`) even when the page sets `scroll-behavior: smooth`. Multiple Page instances therefore never share a global `#main-content` target.

**Slots (15):** default (main content), `aside`, `banner`, `footer`, `header`, `main-footer`,
`main-header`, `menu`, `navigation`, `navigation-footer`, `navigation-header`,
`navigation-toggle`, `navigation-toggle-icon`, `skip-to-content`, and `subheader`.

**CSS parts (22):** `aside`, `banner`, `base` and `page` (same root node), `body`,
`dialog-wrapper`, `drawer`, `footer`, `header`, `main`, `main-content`, `main-footer`,
`main-header`, `menu`, `navigation` and `navigation-desktop` (same navigation landmark),
`navigation-footer`, `navigation-header`, `navigation-toggle`, `navigation-toggle-icon`,
`skip-to-content`, and `subheader`.

Set `accessibleLabel` to name the navigation landmark programmatically. Empty aside and footer
slots expose no landmarks. Likewise, while nothing is assigned to `navigation`,
`navigation-header` or `navigation-footer`, the internal `<nav>` (`navigation` part) is
`role="presentation"` with no name, so a shell whose navigation lives in its header exposes no
empty navigation landmark; assigning content to any of those slots restores the named landmark.
Server markup keeps the landmark until the browser resolves the slots. The default mobile toggle
is unaffected; set `without-navigation-toggle` on a shell without side navigation. The header
becomes a landmark when it contains header content or a visible navigation toggle. A navigation request listener can write `navOpen` to resolve the
request before the component commits it.

**Themeable custom properties:** `--lr-page-aside-width` (default `auto`),
`--lr-page-banner-height` (`0px`), `--lr-page-header-height` (`0px`), `--lr-page-header-position`
(default `sticky`, or `static` when `disable-sticky` includes `header`),
`--lr-page-main-width` (`1fr`), `--lr-page-menu-width` (`auto`), and
`--lr-page-subheader-height` (`0px`). The six Web Awesome spellings remain accepted as aliases:
`--aside-width`, `--banner-height`, `--header-height`, `--main-width`, `--menu-width`, and
`--subheader-height`. Set either spelling on the Page itself; the prefixed name is Lyra's canonical
form. The following interaction and overlay paints are inherited inline fallbacks, so an element or
ancestor may retheme only the named state: `--lr-page-skip-to-content-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-page-skip-to-content-hover-color` (default
`var(--lr-color-brand)`), `--lr-page-skip-to-content-active-bg` (default `color-mix(in oklab,
var(--lr-page-skip-to-content-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`),
`--lr-page-skip-to-content-active-color` (default `var(--lr-color-brand)`),
`--lr-page-navigation-toggle-hover-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-page-navigation-toggle-hover-color` (default `var(--lr-color-brand)`),
`--lr-page-navigation-toggle-active-bg` (default `color-mix(in oklab,
var(--lr-page-navigation-toggle-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`),
`--lr-page-navigation-toggle-active-color` (default `var(--lr-color-brand)`),
`--lr-page-navigation-backdrop-bg` (default `var(--lr-color-overlay)`),
`--lr-page-navigation-drawer-bg` (default `var(--lr-overlay-surface, var(--lr-color-surface-container-highest))`), and
`--lr-page-navigation-drawer-shadow` (default `var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`).
Behind these hooks the drawer reads the same shared modal family as `lr-dialog` and `lr-drawer`
(`--lr-overlay-surface`, `--lr-overlay-shadow-modal`), so one declaration retints every modal panel.

The sticky banner, header, subheader, menu and aside each paint an opaque surface. Their background
properties are `--lr-page-banner-bg`, `--lr-page-header-bg`, `--lr-page-subheader-bg`,
`--lr-page-menu-bg`, and `--lr-page-aside-bg` (each default `var(--lr-color-surface)`, so they follow light and dark
themes). They are inherited inline fallbacks like the paints above, so set one on the Page or any
ancestor to retheme only that region; `::part(header)` and its siblings still win. A region named in
`disable-sticky` drops back to a transparent background, and the non-sticky `footer` is never
painted.

The stuck banner, header and subheader stack at `--lr-layer-sticky` (theme input
`--lr-theme-z-index-sticky`, default `100`): above positioned page content, including anything at
`--lr-layer-content` that scrolls underneath them, and below dropdowns, popovers, modals and toasts.
Page content therefore never paints over the bars or takes their clicks. The sticky menu and aside
keep their own columns and pass under the top regions at the end of the body. A sticky header
inside a component in the page content, such as an `lr-table` header row, stays in the content tier
below the Page's bars.

`disable-sticky` is a whitespace-token attribute, not a comma-separated value. Accepted tokens are
`banner`, `header`, `subheader`, `menu`, and `aside`; each only disables that region. By default,
sticky offsets use the three configured height properties. Enable `auto-sticky-offsets` for rows
whose height can change, such as a banner that wraps in a narrow pane. Measured offsets omit
hidden rows and regions named in `disable-sticky`. The sticky menu and aside use the remaining
viewport block size, including when `auto-sticky-offsets` is combined with disabled top regions.
Motion uses Lyra transition tokens and stops under `prefers-reduced-motion`. Under
`forced-colors: active` the open drawer draws a `CanvasText` inline edge in place of its shadow.
Every region has a zero-minimum inline size and `overflow-wrap: break-word` (which, unlike
`anywhere`, leaves consumer content's min-content size intact); the drawer clamps inside a 320px
allocation, and long localized or consumer-provided text cannot widen the Page.

Import only the Page registration when it is the only layout component this bundle needs:

```js
import "@aceshooting/lyra-ui/components/lr-page.js";
```

```html
<lr-page
  mobile-breakpoint="48rem"
  navigation-placement="start"
  disable-sticky="aside"
  style="--lr-page-main-width: 1fr; --lr-page-aside-width: 14rem"
>
  <strong slot="header">Workspace</strong>
  <button slot="header" data-toggle-nav>Sections</button>
  <h2 slot="navigation-header">Sections</h2>
  <a slot="navigation" href="/overview">Overview</a>
  <a slot="navigation" href="/reports">Reports</a>
  <h1 slot="main-header">Overview</h1>
  <p>Main content</p>
  <aside slot="aside">Related reports</aside>
  <small slot="footer">Workspace footer</small>
</lr-page>
```
