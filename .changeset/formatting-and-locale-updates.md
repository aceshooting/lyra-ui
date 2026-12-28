---
"@aceshooting/lyra-ui": patch
---

Formatters now read current options even when a proxy wraps a frozen object. Locale changes reach every subscriber if an earlier callback throws, and the resulting `AggregateError` preserves each thrown value.

Gantt charts and schedulers place tasks and events that start together faster.
