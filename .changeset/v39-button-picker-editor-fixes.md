---
'@aceshooting/lyra-ui': patch
---

A listener that cancels a user's click on a submit or reset button now always stops the form action. Changing `loading` updates the validity the form reads at once. Enter also submits through `lr-button` from fields associated with the form from outside, and a button in link mode is no longer taken for the default button.

A checkbox group no longer submits an option that was just removed, and a value assigned after a form restore wins. A code editor with `wrap="hard"` no longer raises `formdata` events on the page.

The color picker rejects colors with a second `/`, resolves `var()` and system colors anew for each document and theme, reports no change for a color a listener replaced, and ignores presses on a palette that was already replaced. An icon button repaints replaced bare SVG shapes and is no longer left without a name by hidden or inert text.

The Markdown editor formats very large selections and an empty first line, and Code can be switched off again around text with backticks. A week with an impossible last day is rejected, and period objects with the granularity `range` keep their end.
