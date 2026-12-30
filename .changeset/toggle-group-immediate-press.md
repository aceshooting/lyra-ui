---
"@aceshooting/lyra-ui": patch
---

`lr-toggle-group` honours clicks and `pressed` writes immediately after a toggle joins the group. Moving a toggle out and back in the same task also preserves its group membership. In single mode, `lr-change` now reports only the new choice. Assigning a single value also searches the options only once for a match.
