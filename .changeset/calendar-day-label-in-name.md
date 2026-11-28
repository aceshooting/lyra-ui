---
"@aceshooting/lyra-ui": patch
---
`lr-calendar` month-view day cells no longer carry an `aria-label` holding only the full date, which overrode the day number, event titles and "+N more" notice the cell shows (axe `label-content-name-mismatch`, WCAG 2.5.3). Each `gridcell` is now named from its content: the visible day number first, then a visually hidden full date, any `dayContent`, the event titles and the overflow notice. `dayContent` output is part of that name instead of an `aria-describedby` description, so it is not announced twice. Arrow-key navigation and the roving tab stop are unchanged.
