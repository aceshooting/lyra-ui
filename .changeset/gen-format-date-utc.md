---
'@aceshooting/lyra-gen': minor
---

The `format-date` role shows a date-only value (`YYYY-MM-DD`) as that calendar day: it now formats
in UTC, like a table date column, instead of showing the previous day for readers west of UTC. A new
optional `timeZone` property (`'UTC'` or `'local'`) chooses the zone explicitly; `'local'` keeps the
reader's zone. Static template export still accepts `format-date` nodes and writes the chosen zone
as a literal property.
