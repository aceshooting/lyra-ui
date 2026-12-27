<!-- GENERATED from llms/layout/lr-tab-panel.md -->

# `lr-tab-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tab-panel.js';` (stable alias, registers tag)
- **Class** `LyraTabPanel`, unregistered from `@aceshooting/lyra-ui/components/layout/tab-group/tab-panel.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tab-panel`

The content revealed by the `<lr-tab>` whose `panel` matches this element's `name`. Mirrors
`wa-tab-panel` / `sl-tab-panel`.

Deliberately carries **no `role="tabpanel"` of its own**: the group renders the `role="tabpanel"`
wrapper this element is projected into, and a second nested tabpanel role would leave the panel
announced twice. Show/hide is the group's job too — this element is always present in the DOM.

**Properties:** `name: string = ''` (reflected) — matches the `panel` of the `<lr-tab>` that reveals
it; `active: boolean = false` (reflected) — SSR visibility hint, synchronized by the owning group
after hydration; `fill: boolean = false` (reflected) — turns the panel and its `base` wrapper into
a height-filling flex column (`min-block-size: 0`) so nested scroll containers or full-height
layouts stretch cleanly inside `<lr-tab-group fill-body>`. **Events:** none. **Slots:** default
(the panel's content). **CSS parts:** `base`, also named `tab-panel` (the content wrapper); the
owning group also exposes its outer `panel` wrapper. **Themeable custom properties:** `--padding`
(default `0`) — inner padding on the panel's own `base` wrapper; `--lr-tab-panel-overflow` (default
`visible`, or `auto` inside `<lr-tab-group fill-body>`) — controls `overflow` on the panel's own
`base` wrapper.

---
