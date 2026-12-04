---
'@aceshooting/lyra-gen': minor
---

The `board` role states its column grid and `planDashboard()` warns about an unfilled last row (fr_iY_vNCmlAXgVp2Sb9AC56Q). The role description now says the grid has 3 columns on desktop (2 on medium, 1 on narrow), that a panel takes one column, `span: 2` two and `span: 'full'` or a `metric-row` a whole row, and asks for rows that add up to 3. `planDashboard()` flows a board's children through that grid like CSS auto-placement and reports `layout.last-row` at the last child (also on its panel entry) when the final row is partly empty; it is a warning, so stored boards keep validating. The opt-in fill mode that stretches the last row is not included.
