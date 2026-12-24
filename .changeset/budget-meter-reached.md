---
'@aceshooting/lyra-ui': minor
---

- `lr-budget-meter` has an opt-in `reached-at-limit` state for usage at exactly the limit, with its own text, `reached` part, `--lr-budget-meter-reached-color` token and announcement. Decimal rounding does not push it over the limit.
- `lr-budget-meter` can leave out the visible percentage (`without-percent`) and the used-of-limit line (`without-value`); its `role="meter"` element keeps both readings.
