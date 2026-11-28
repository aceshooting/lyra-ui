---
"@aceshooting/lyra-ui": patch
---
`lr-page` no longer exposes an empty navigation landmark: while nothing is assigned to `navigation`, `navigation-header` or `navigation-footer`, its internal `<nav>` has no landmark role or name, and the named landmark returns as soon as content is assigned.
