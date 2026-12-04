---
'@aceshooting/lyra-gen': patch
---

`planDashboard` plans a board's desktop rows per state of its `visible` conditions: a conditional panel takes no slot while hidden, children whose conditions on one state are provably exclusive (`equals` with distinct literals, or a truthy/falsy pair) share one slot, and a `layout.last-row` warning names the state that leaves the last row unfilled (for example "when /range = year"). The what-if pattern with week and year alternatives no longer gets a false warning.
