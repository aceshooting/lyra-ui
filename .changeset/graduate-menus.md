---
'@aceshooting/lyra-ui': minor
---

`lr-menubar`, `lr-menubar-item`, `lr-navigation-menu`, `lr-navigation-menu-item` and `lr-context-menu` are now stable. Their public API (attributes, properties, methods, events, slots, CSS parts, custom properties and custom states) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release.

This release also fixes three keyboard issues in these components:

- An `lr-menubar` first rendered inside a hidden or inert container (for example an inactive tab panel or the page behind a modal dialog) now keeps one title reachable with Tab once that container is shown again. Before, the whole bar could drop out of the Tab order until a title was clicked.
- In a collapsed `lr-navigation-menu`, or a standalone `lr-navigation-menu-item`, Escape pressed inside a popover, dropdown, dialog or tooltip open in the panel now closes only that overlay. The next Escape closes the panel. Before, the first Escape closed the panel and left the overlay open and hidden.
- A standalone `lr-navigation-menu-item` no longer closes its panel on Escape while text is being composed with an input method, or when Escape is pressed with Ctrl, Alt or Meta.
