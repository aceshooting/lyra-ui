---
'@aceshooting/lyra-ui': patch
---

With Shiki 4.7, a language that `languages` loads on demand under a name of your own (`{ 'my-json': () => import('shiki/langs/json.mjs') }`) is highlighted again instead of staying plain text. Earlier Shiki 4 versions keep working.
