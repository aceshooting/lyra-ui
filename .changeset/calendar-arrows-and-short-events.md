---
"@aceshooting/lyra-ui": patch
---

- In right-to-left layouts the previous and next arrows of `lr-calendar` and `lr-scheduler` point the right way. The browser and the component both mirrored them, so they kept their left-to-right direction.
- `lr-scheduler` keeps the title of a short event whole, and opens with the first business hour label fully visible.
