---
'@aceshooting/lyra-ui': patch
---

A Node process that prepares chart or table data with `@aceshooting/lyra-ui/utilities/data-preparation.js` ends when its work is done. It stayed open before, because the channel that spreads the work over several turns kept it alive.
