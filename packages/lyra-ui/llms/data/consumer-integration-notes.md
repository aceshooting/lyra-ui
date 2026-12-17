## Consumer integration notes

- **Data grid:** variable-height rows use `[part="body"]` as the only vertical and horizontal scroll
  viewport; header and footer mirror its logical inline position. Resize `aria-valuenow` stays in
  CSS pixels while `aria-valuetext` is localized with the effective locale. Row/group measurement is
  cached by stable identity: after width, columns, locale, or display structure changes, a pending
  `scrollToIndex()` target realigns after measurement unless a user scroll supersedes the correction.
  `--lr-data-grid-control-hover-bg`, `--lr-data-grid-control-active-bg`,
  `--lr-data-grid-page-size-active-bg`, `--lr-data-grid-row-active-bg`,
  `--lr-data-grid-sortable-header-hover-bg`, and
  `--lr-data-grid-sortable-header-active-bg` theme those independent state surfaces.
- **Table:** resize-handle numeric ARIA ranges remain CSS pixels, with localized current-pixel
  `aria-valuetext`. Adjacent row-expand controls inherit table typography and use a `1em` glyph.
- **Flow canvas:** only direct child cards participate. A matching `node-id` receives the managed
  `node-{id}` slot. When the canvas stops managing a card, it restores that card's original `slot`
  only if it has not changed in the meantime; a later author-set `slot` is left intact. Unmatched
  direct cards do not render because there is no catch-all slot. The first completed connected
  layout is silent even if truncated; it still shows the limit and emits `lr-layout-change`, while
  only a later false-to-true truncation transition announces.
