---
"@aceshooting/lyra-gen": patch
---

Number and date formats in generated views, tables and time ranges treat an invalid, private-use-only (`x-acme`) or undetermined (`und`) locale as English, and an underscore tag (`fr_FR`) as `fr-FR`, instead of throwing a `RangeError` or dropping the formatting.
