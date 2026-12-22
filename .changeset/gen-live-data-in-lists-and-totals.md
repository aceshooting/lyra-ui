---
'@aceshooting/lyra-gen': minor
---

`<lr-gen-view>` with live data:

- A `repeat` that shows no items because its live data is not a list, holds more than 10,000 items or cannot be read reports it: one `lr-gen-error` with `rejected: false` and a `live.refused` warning that names the `repeat`. A query result or state value that is not a list is reported the same way. One that is above its limits is still a failed query or a rejected state, with `rejected: true`.
- A live value that is `undefined` counts as missing and gives no `live.refused` warning, like one that is absent or `null`. Neither does a value that only a cancelled `partial` preview read. A property with `liveReads` used to report both.
- While only `liveData` changes, a ready view stays `ready`, with `busy` false and `aria-busy="false"`. Before, each update reported `loading` for a moment. An update that fails still ends in `error`, and one that shows a component that has to load still reports `loading`.
- The built-in functions `sum`, `count` and `multiply` take up to 10,000 items, as many as a live value may hold, instead of 2,000. Prompts that describe the functions change, which invalidates cached prompts.

`period-picker` role: a picker with an authored `value` and a bound `period`, or an authored `period` and a bound `value`, shows the authored period from the start and again after a reset. Before, it was empty until the reader picked a period.
