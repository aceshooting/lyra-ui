---
"@aceshooting/lyra-ui": patch
---

Date inputs keep the selected day in the submitted week when the week start and constraints change together. Controls built with `FormAssociated(LitElement)` can derive a constraint in `willUpdate` without starting a second render.
