---
"@aceshooting/lyra-cdn": major
---

`start()` of `lyra-ui.loader.js` loads the catalog of the page language and follows later changes of `lang`, as the automatic start does. A page that calls `start()` itself and sets another `lang` now shows translated texts; set `lang="en"` to keep English.
