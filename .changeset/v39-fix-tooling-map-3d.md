---
"@aceshooting/lyra-ui": patch
---

`npx lyra-ui check-usage` reports the right line and column, and reads tags correctly, in files that have an emoji or another character outside the basic range in or after a comment.

`lyra-ui-migrate` finds more old uses. For every `--origin=lyra-v*`, a JSX or Svelte binding with a lowercase name, such as `<lr-table rows={records} />`, is matched against the properties too. `--origin=lyra-v38` also reports removed slots, deprecated types imported from a registration entry or a family entry, and `<lr-agent-workspace>` without `without-images`. Text in the CSS comments of `css` templates stays as it is.
