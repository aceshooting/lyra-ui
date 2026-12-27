<!-- GENERATED from llms/layout/lr-section-nav.md -->

# `lr-section-nav`

- **Import** `import '@aceshooting/lyra-ui/components/lr-section-nav.js';` (stable alias, registers tag)
- **Class** `LyraSectionNav`, unregistered from `@aceshooting/lyra-ui/components/layout/section-nav/section-nav.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `openDetails` / `open-details` since `unreleased`; use property `without-open-details`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 2 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-section-nav`

Import `@aceshooting/lyra-ui/components/lr-section-nav.js` for a sticky section jump bar. Set `for` to a content container's ID in the same document or shadow root. The bar discovers its descendant `section` and `details` elements. Set `selector` to a CSS selector for different markup; removing the `for`, `selector` or `label` attribute restores its default, and a non-string `selector` matches nothing. An explicit `aria-label`, heading text, or details summary supplies each link's visible name. Unnamed, hidden, and inert sections are omitted. Use stable IDs for shareable destinations. Named sections without an ID receive one.

```html
<article id="report">
  <lr-section-nav for="report" label="Report sections"></lr-section-nav>
  <section id="overview"><h2>Overview</h2></section>
  <details id="sources"><summary>Sources</summary></details>
</article>
```

Links follow document order and expose `aria-current="location"` as the visible section changes. Tab to a link and press Enter to move focus to its destination. A plain jump keeps the current URL, opens enclosing native details, and scrolls smoothly unless reduced motion is enabled. Set `without-open-details` (`.withoutOpenDetails = true`) to preserve disclosure state (the inverse `open-details` / `.openDetails` is deprecated). Modified clicks retain native fragment-link behavior. Set `--lr-section-nav-inset` for a sticky header; the current section is then read below the stuck bar, while a bar placed beside the container (in a sidebar) never shifts the reading line. Use native `scroll-margin-block-start` on your sections to reserve space above the destination. Set `accessibleLabel` through the host’s `aria-label` attribute to name the navigation landmark.

**CSS parts:** `base` styles the navigation landmark and `link` styles each native fragment link.
