### Building an app sidebar

The rail's shortcut uses the same grammar and per-window owner registry as `lr-command-palette`.
The last-connected eligible owner acts once. Rails ignore repeat/composition/key-less events,
`defaultPrevented`, text-entry and contenteditable targets, invisible/inert rails, and pinned modes.
A pinned rail still accepts explicit `toggle()` calls to record a preference. Chords match the
printed key; ASCII letter/digit chords fall back to `event.code` only when the event key is
non-ASCII, preserving Dvorak/AZERTY printed-letter behavior. Mod resolves to Meta on macOS and
Control elsewhere. Built-in controls and applicable external triggers expose `aria-keyshortcuts`.
`lr-button` and `lr-icon-button` forward this and `aria-expanded` to their focused control; other
custom triggers must implement forwarding themselves. Cross-shadow element-reference
`aria-controls` forwarding by those custom triggers is not claimed.

A hidden rail is not a desktop-offcanvas mode: `toggle()` never clears `hidden`, hotkeys ignore it,
and a `trigger-collapses` trigger reports the last inline presentation. Collapse normally preserves
focus. A focused resizer returns focus to the rail, and a hidden nested control returns it to the
visible parent item.

Set `publish-footprint` (`publishFootprint`, default false) to publish the rail host's live
border-box inline size in CSS pixels as `--lr-app-rail-inline-footprint` on its immediate HTML
parent, or the shadow host for a direct shadow child. Use a flex or grid shell that allocates
the rail its intended sidebar width. Siblings inherit the value during resize and collapse.
Mobile mode publishes `0px` even while its overlay is open. If two publishers share a parent,
the latest takes precedence until removed. Removing the last publisher or clearing the option
restores the parent’s previous declaration. The measurement is in layout pixels, so a transformed
ancestor (for example `scale()`) does not distort the published value.

```html
<section style="display:flex">
  <lr-app-rail publish-footprint collapsible resizable label="Navigation"></lr-app-rail>
  <lr-widget expandable label="Activity"
    style="--lr-widget-fullscreen-inset-inline-start: var(--lr-app-rail-inline-footprint, 0px)">
    Recent activity
  </lr-widget>
</section>
```

For a docked inspector or filter panel, set `content-only` (`contentOnly`, default false).
The default slot accepts arbitrary controls. The inline landmark is complementary, the body hides
in icon-only mode, and clicks inside the mobile dialog keep it open. Supply a descriptive label.
Use `collapsible` for the strip control and persist the preferred desktop mode independently of
the mobile overlay.

```html
<lr-app-rail content-only collapsible label="Filters" storage-key="filters" persist="preferred-mode">
  <label><input type="checkbox"> Show archived items</label>
</lr-app-rail>
```

`placement` (default `'start'`) names the inline edge the rail belongs to; `placement="end"` suits
an inspector or assistant docked after the content. The mobile overlay then anchors at the
inline-end edge and slides in from it, and the docked edge border, `resizable` handle (dragging or
arrowing toward the content widens it), `auto-hide` peek and default collapse chevron all face the
content; everything mirrors under RTL. Place the host itself last in your layout. The
`toggle-icon` slot replaces the closed mobile toggle's menu glyph (the open panel keeps its close
glyph and the toggle its localized name), and `--lr-app-rail-mobile-max-inline-size` (default
`85vw`) caps `--lr-app-rail-mobile-width`, so setting both to `100%` gives a full-screen overlay.
Focus trapping, Escape and focus return behave exactly as for the start placement.

```html
<div style="display: flex">
  <main>…</main>
  <lr-app-rail content-only collapsible placement="end" label="Assistant"
    style="--lr-app-rail-mobile-width: 100%; --lr-app-rail-mobile-max-inline-size: 100%">
    <svg slot="toggle-icon" aria-hidden="true">…</svg>
    <form>…</form>
  </lr-app-rail>
</div>
```

**Standalone recipe: viewport offcanvas, one trigger.**

```html
<div class="shell">
  <lr-app-rail id="sidebar" label="Workspace" frame="card" without-toggle trigger-collapses
    for="sidebar-trigger" hotkey="mod+b" storage-key="app" persist="preferred-mode">
    <lr-app-rail-group heading="Platform">
      <lr-app-rail-item href="/projects" current tooltip><span slot="start">▦</span>Projects</lr-app-rail-item>
    </lr-app-rail-group>
    <lr-divider></lr-divider>
  </lr-app-rail>
  <main><button id="sidebar-trigger" type="button">Toggle sidebar</button></main>
</div>
```

```css
.shell { display: flex; block-size: 100dvh; }
.shell main { flex: 1; min-inline-size: 0; }
lr-app-rail lr-divider { align-self: stretch; }
```

```js
const rail = document.getElementById('sidebar');
document.getElementById('sidebar-trigger').addEventListener('click', () => rail.toggle());
```

Import the rail, group, item and divider from their granular `components/lr-*.js` entries. The
rail owns mobile offcanvas at its viewport breakpoint (600px default). For an inset composition,
use `frame="plain"` and style the sibling main region as a card with surface, radius, border and
shadow tokens. A raised sidebar tint is opt-in with
`--lr-app-rail-bg: var(--lr-color-surface-raised)`.

**Page recipe: allocation offcanvas, two view-scoped controls.**

```html
<lr-page id="workspace">
  <lr-app-rail slot="navigation" id="workspace-nav" label="Workspace" frame="plain"
    mobile-breakpoint="0px" icon-only-breakpoint="0px" collapsible hotkey="mod+b"
    storage-key="app" persist="preferred-mode">
    <lr-app-rail-item href="/projects"><span slot="start">▦</span>Projects</lr-app-rail-item>
  </lr-app-rail>
  <p>Main content</p>
</lr-page>
```

```css
lr-page[view='mobile'] lr-app-rail::part(collapse-toggle) { display: none; }
lr-app-rail lr-divider { align-self: stretch; }
```

```js
const page = document.getElementById('workspace');
const nav = document.getElementById('workspace-nav');
const syncRail = () => { nav.forceMode = page.view === 'mobile' ? 'full' : 'auto'; };
const observer = new MutationObserver(syncRail);
observer.observe(page, { attributes: true, attributeFilter: ['view'] });
syncRail();
// Call observer.disconnect() when disposing this application composition.
```

`lr-page` owns the sole drawer at narrow allocations and its built-in or slotted
`navigation-toggle` owns mobile trigger ARIA. The rail's built-in collapse control owns desktop
collapse. An external desktop control may use `trigger-collapses` if hidden in mobile view.
The pin shows the full rail inside the drawer and preserves its desktop preference. The shortcut
acts only on desktop; it cannot open the page drawer. Give the rail a distinct `label`, since the
page and rail navigation landmarks nest. This recipe uses the page's default start-side placement.
