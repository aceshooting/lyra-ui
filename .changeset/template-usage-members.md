---
'@aceshooting/lyra-ui': patch
---

`npx --package @aceshooting/lyra-ui lyra-ui check-usage` now reports removed events, bound properties and named slots in Lit, JSX, Vue, Svelte and Angular templates. It flags deprecated slots and suggests replacements where available. It also recognizes Svelte shorthand properties and camel-case property names.
