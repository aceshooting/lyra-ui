---
'@aceshooting/lyra-ui': minor
---

- `lr-transfer-manager` shows your own content under a row, through a `content-<id>` slot that takes part in the surrounding form or through `renderContent`.
- A transfer can carry its own `statusText`, also used in the announcement, and a `statusVariant` tone; leave out its bar or bytes with `showProgress: false` and `showMetrics: false`; and show an `indeterminate` check that keeps "x of y".
- Custom row actions take a vector icon with `iconName` and `iconLibrary`, and `iconOnly` hides the label while keeping it in the accessible name. `disabledActions` disables built-in actions while a request is pending without removing them.
- When the row holding focus is removed, focus moves to the next row, or to the element named by `focusAfterRemoval`.
- `embedded` shows the rows only, without header, summary, bulk actions and frame.
- Transfers beyond the first 10,000 are no longer left out silently: a notice counts them and `omittedCount` reports the number.
