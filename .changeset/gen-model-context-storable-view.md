---
'@aceshooting/lyra-gen': patch
---

`parseModelContext` now accepts the `storable` form of a `keepDefective` validation result as `view`, besides the accepted view: a node the browser reports as an isolation marker matches the same id in either. The option documents that the accepted view (`validateView(...).value`) is the one to pass.
