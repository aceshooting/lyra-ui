---
'@aceshooting/lyra-gen': minor
---

Exports show what the view shows.

- `exportLyraTemplate()` accepts views with `alert`, `panel`, `rating`, `entity-card`, `graph`, `markdown`, `stream-status`, `generation-metrics` and `number-input`, which it rejected because these roles always set some fixed properties. Those properties are written out too, so your mapping has to list them and your policy has to allow them.
- The printable document writes numbers and dates that have a format as they read on screen, in the given `locale` or else in English. CSV exports keep the raw values.
