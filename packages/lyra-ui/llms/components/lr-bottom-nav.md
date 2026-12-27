<!-- GENERATED from llms/layout/lr-bottom-nav.md -->

# `lr-bottom-nav`

- **Import** `import '@aceshooting/lyra-ui/components/lr-bottom-nav.js';` (stable alias, registers tag)
- **Class** `LyraBottomNav`, unregistered from `@aceshooting/lyra-ui/components/layout/bottom-nav/bottom-nav.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `experimental` since `38.4.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 3 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-bottom-nav`

The navigation bar at the bottom edge of a phone screen, as installable web applications use it: three to five links that share the width equally, each with its icon above a short label. Import `@aceshooting/lyra-ui/components/lr-bottom-nav.js`; it registers `<lr-app-rail-item>` too.

```html
<lr-bottom-nav>
  <lr-app-rail-item href="/" current><lr-icon slot="start" name="home"></lr-icon>Home</lr-app-rail-item>
  <lr-app-rail-item href="/search"><lr-icon slot="start" name="search"></lr-icon>Search</lr-app-rail-item>
  <lr-app-rail-item href="/inbox">
    <lr-icon slot="start" name="mail"></lr-icon>Inbox
    <lr-badge slot="meta" size="s" variant="danger">
      <span aria-hidden="true">3</span><span class="lr-visually-hidden">3 unread messages</span>
    </lr-badge>
  </lr-app-rail-item>
</lr-bottom-nav>
```

Items are the same `<lr-app-rail-item>` elements an `<lr-app-rail>` takes, so one list can feed a rail on wide screens and this bar on phones. The bar sets `stacked` on each item slotted into it and removes it when the item leaves; write `stacked` in server-rendered markup to have the final layout before scripts run. Set `current` on the item for the open page: its link gets `aria-current="page"`. An item without `href` is a button, for example to open a “More” sheet; handle its `lr-activate` event. Content in `meta` sits at the icon's corner and describes the link, so keep it non-interactive and give a bare count some explaining text. Items keep the normal Tab order.

**Room for the bar.** The bar is fixed to the bottom of the viewport and adds the device's safe-area inset below the items (the page needs `viewport-fit=cover` in its viewport meta tag for a non-zero inset). While it is fixed, the height it covers, inset included, is published on the document's root element as `--lr-bottom-nav-block-footprint`. The value is `0px` while CSS hides the bar, and unset without a bar. Bottom `<lr-toast>` regions already add it to their distance from the edge. Reserve it for everything else:

```css
body { padding-block-end: var(--lr-bottom-nav-block-footprint, 0px); }
html { scroll-padding-block-end: var(--lr-bottom-nav-block-footprint, 0px); }
.sticky-actions { position: sticky; inset-block-end: var(--lr-bottom-nav-block-footprint, 0px); }
lr-action-bar { --lr-action-bar-offset: calc(var(--lr-space-l) + var(--lr-bottom-nav-block-footprint, 0px)); }

@media (min-width: 48rem) { lr-bottom-nav { display: none; } }
```

The scroll padding keeps a control focused with the keyboard from ending up behind the bar. Place the bar outside any ancestor with a `transform`, `filter` or containment, which would otherwise take the place of the viewport; a direct child of the body is safest. The bar does not print.

**Properties:**

- `inline: boolean = false` (reflected) — lays the bar out in the normal flow instead of fixing it to the viewport, for example as the last row of an application shell. No height is published then.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name of the navigation landmark. Unset, the localized `navigation` message (`Navigation`) names it. Give each landmark its own name when a page has several.

Labels stay on one line and truncate, so keep them to one short word. Items are at least 3rem tall. Restyle them through the `--lr-app-rail-item-*` custom properties set on the bar.

**Slots:** default — three to five `<lr-app-rail-item>` elements.

**CSS parts:** `base` — the navigation landmark that lays out the items.

**Themeable custom properties:** `--lr-bottom-nav-bg` (default `var(--lr-color-surface)`), `--lr-bottom-nav-border-color` (default `var(--lr-color-border-subtle)`) and `--lr-bottom-nav-z-index` (default `var(--lr-layer-sticky)`, below dropdowns, drawers and dialogs).

**Optional peer deps:** none.
