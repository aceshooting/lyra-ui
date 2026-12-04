---
'@aceshooting/lyra-gen': minor
---

Catalog roles can declare a trusted `validateProperties(props)` check for rules the bounded schema
cannot express. Validation reports each problem as an isolatable `props.invalid` at the node's own
property path, with a repair hint. The table, shared number `format` (bar-list, treemap, slider)
and map choropleth roles use it: a currency format without a currency, a unit format without a
unit, a currency code that is not three letters, or an undeclared region id now fails validation at
that node instead of throwing while rendering. Table and number-format currency codes are accepted
in either case and displayed uppercase.

A node whose values cannot be prepared at render time no longer puts every node of its role into
the error state: only that node renders a fallback, the `lr-gen-error` diagnostic names its path,
and under `recovery="isolate"` it is isolated while the rest of the view becomes ready.
