---
"@aceshooting/lyra-ui": patch
---
`lr-date-picker` (and the `lr-date-input` popup) no longer hides custom day content from a day's accessible name. A day whose `dayContent` output or `day-YYYY-MM-DD` slot replaced the day number kept an `aria-label` holding only the full date, which overrode the text the cell shows (axe `label-content-name-mismatch`, WCAG 2.5.3). Such a day is now named from its visible content followed by a visually hidden full date; days showing the built-in number keep their full-date label.
