---
"@aceshooting/lyra-ui": patch
---
`lr-tab-group` keeps an `active` name assigned while it has no tabs and selects that tab once the tabs load, instead of falling back to the first tab.
