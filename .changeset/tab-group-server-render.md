---
'@aceshooting/lyra-ui': minor
---

- A server-rendered `lr-tab-group` shows its active panel before hydration when only the group has `active`. It showed no panel until the script ran. An `active` tab, or else the first enabled tab, selects the panel when the group has no key; such a group showed no panel after hydration either.
- `lr-tab-group` has a new `static-fallback` attribute for server-rendered pages that must work without JavaScript. Tabs with an `href` are real links in the server output, and all panels show one under the other where scripting is off. Hydration then turns the links into the usual tabs.
