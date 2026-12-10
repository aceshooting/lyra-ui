---
"@aceshooting/lyra-gen": minor
---

`createScriptedConversation()` accepts `controlsOnNavigate: 'keep' | 'reset'` (default `'keep'`, unchanged behaviour). With `'reset'`, each `restart()`, `choose()`, `back()` or `goTo()` rebuilds the control values from the initial `controls` merged with the entered step's new optional `controls`, so Back re-enters a step from its defaults; `retry()` and edits on the same step keep the current values and still coalesce. `validateScriptedTree()` reports invalid step `controls` as `scripted.controls`.
