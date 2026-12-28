<!-- GENERATED from llms/layout/lr-tab.md -->

# `lr-tab`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tab.js';` (stable alias, registers tag)
- **Class** `LyraTab`, unregistered from `@aceshooting/lyra-ui/components/layout/tab-group/tab.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 4 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tab`

One tab descriptor for `<lr-tab-group>`. Mirrors `wa-tab` / `sl-tab`. The native `hidden`
attribute omits the button from the strip while leaving a paired panel reachable through the
group's `show(name)` method.

A **declarative descriptor, not the interactive control**: the group renders the real `role="tab"`
button and projects this element's content into it, so the whole ARIA and roving-tabindex contract
stays in one place. The host is `display: contents`, contributing no box of its own inside that
button, except with `closable`: then it is a flex row that shortens a long label and not the close glyph. Direct default-slot element roots in the visual label are inert while projected, while their flattened
accessibility-exposed text explicitly names the real tab button; author-hidden, inert, and CSS-hidden
branches do not contribute. Use text/glyph markup rather than a second action.

**Properties:** `panel: string = ''` (reflected) — the `name` of the `<lr-tab-panel>` this tab
reveals; `disabled: boolean = false` (reflected) — removes the tab from keyboard navigation and
prevents activation; `active: boolean = false` (reflected) — synchronized by the owning group, also in
a server render; selects the tab initially when the group has no `active` key; `closable: boolean = false` (reflected) — shows the mapped close
affordance. Set the reflected `href: string = ''` property or `href` attribute to render a link tab.
Removing the `panel` or `href` attribute restores `''`. With `static-fallback` on the group, the
server output already contains that link.

**Methods:** `focus(options?: FocusOptions): void` forwards to the owning group's real tab button,
exactly as the group's `focusTab(panel)` (under `activation="auto"` that also selects the tab); a
hidden, disabled or inert tab, or a descriptor outside an upgraded group, is not focusable and is left
alone. `blur(): void` removes focus from that button when it has it. `click(): void` selects the tab as
a click on that button does, so it does nothing on a disabled tab; a call before the group has rendered
takes effect once it has.

**Events:** `lr-close` (no detail) — the Lyra-convention mapping of Shoelace's `sl-close`, emitted
when the close affordance is clicked or Delete is pressed on the focused owning tab. It bubbles, is
composed and noncancelable. A disabled tab never emits it. The tab never removes itself or its
panel; the consumer handles the request. The owning group separately emits
`lr-tab-show`/`lr-tab-hide`. This name is not dialog-scoped: a tab strip nested inside a consumer's
own `<lr-dialog>` has this event observed by that dialog's own `lr-close` listener too — see
`<lr-dialog>`'s `lr-close` section (in `overlays.md`) for the full list of emitters and the
target-filtering guard. **Slots:** default (the tab's visual label content; direct default-slot element roots
are inert while projected, and its accessibility-exposed flattened text names the real tab button).
**CSS parts:** `base`
and `tab` are aliases on the same projected-content slot; `close-button` and
`close-button__base` are aliases on the same non-focusable visual close affordance. Style the
group's `tab` part for the real interactive tab button.

**Themeable custom properties:** `--lr-tab-close-hover-bg` and `--lr-tab-close-active-bg` for the
close affordance; the group's tab tokens are not settable here. The button
this tab is projected into lives in `<lr-tab-group>`'s shadow root, so it inherits
`--lr-tab-group-selected-color`, `--lr-tab-group-indicator-color` and `--lr-tab-group-hover-color`
from the group host or an ancestor of it. Declaring one on the `<lr-tab>` itself does nothing: this
element is _inside_ that button in the flattened tree, and inheritance only runs the other way.
`<lr-tab>`'s own host is `color: inherit; font: inherit;` for exactly this reason — it makes the
projected element (and therefore its visible label) pick up the real tab button's own computed
color and font, so `--lr-tab-group-selected-color`/`--lr-tab-group-hover-color` reach the rendered
tab text rather than being shadowed by the library's own default text color.

Before group hydration, an unassigned tab places itself in the public `nav` slot. The group then
writes its internal per-tab `slot` attribute itself. A labeled tab with no `panel` gets a stable
synthetic name from its position; the allocator avoids every authored tab and panel name, so mixed
paired/unpaired markup cannot collapse two tabs into one key. An unpaneled descriptor with no
accessibility-exposed label is omitted instead of exposing the synthetic key as its spoken name.

The visual close affordance is non-focusable because `<lr-tab-group>` projects this descriptor
inside the real `role="tab"` button. Rendering another focusable button there would create a
nested-interactive accessibility violation and break the APG's one-stop roving-tabindex model. The
glyph carries a localized `title`, stays out of the accessible name, and stops propagation so
closing an inactive tab never selects it first. Keyboard users focus the same real tab button and
press Delete, advertised through `aria-keyshortcuts`. A separate action following the tablist uses
`tabCloseAction` (English `Close {label}`) for screen readers. Remove the corresponding `<lr-tab>` and
`<lr-tab-panel>` in an `lr-close` listener; the group then reconciles selection automatically.

```html
<lr-tab-group id="documents" aria-label="Open documents">
  <lr-tab panel="overview" active>Overview</lr-tab>
  <lr-tab panel="notes" closable>Notes</lr-tab>
  <lr-tab-panel name="overview" active>Overview content</lr-tab-panel>
  <lr-tab-panel name="notes">Notes content</lr-tab-panel>
</lr-tab-group>
```

```js
const group = document.querySelector("#documents");
group.addEventListener("lr-close", (event) => {
  const tab = event.target;
  // A dialog or a nested tab group inside a panel emits lr-close too.
  if (tab.localName !== "lr-tab" || tab.parentElement !== group) return;
  const name = tab.panel;
  tab.remove();
  group.querySelector(`:scope > lr-tab-panel[name="${CSS.escape(name)}"]`)?.remove();
});
```

---
