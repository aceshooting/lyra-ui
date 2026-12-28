---
"@aceshooting/lyra-ui": patch
---

- `lr-gantt`: a drop requests no change when a listener of the same pointer or key event has just turned `editable` off.
- `lr-chart`: a range band no longer joins the stack of a line whose `stack` is `lr-band-` and a number.
- `lr-audio-player`: a click on a playlist row that the list just lost no longer selects another track that shares its `id`.
- `lr-table`: the search passes the name of the field to `toJSON(key)`, as `JSON.stringify()` does, so a row no longer disappears from the results because of a nested value that depends on it. The name of a field that `toJSON()` leaves out no longer matches.
- `lr-comment-thread`: the notice about the first 64 reactions also appears when none of those 64 can be shown.
- `lr-context-meter`: many tiny bands take at most half of the used share of the track, so a large band stays visible in a narrow meter, also in forced colors, and the bar never looks fuller than it is. The seam between two bands no longer adds to their width.
