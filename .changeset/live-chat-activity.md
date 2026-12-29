---
"@aceshooting/lyra-live": minor
"@aceshooting/lyra-ui": minor
---

- `lr-live-chat` shows what happens before the first words of a reply. A headline names the running tool or says that the model thinks, with the seconds since the question. Below it the tool steps appear with their result and time, a failed one in words too, in a window of four lines that scrolls. When the reply begins, the block folds into the closed list of tools.
- New settings: `activity` (`steps`, `line`, `dots` for the earlier look, `none`), `activity-rows`, `activity-reasoning-lines`, `activity-after` (`collapse`, `open`, `hide`) and `without-activity-time`. `toolLabel` may return `null` to keep a tool out of the transcript.
- New setting `reasoning` (`off` by default, `titles`, `summary`): in browser mode the element asks the provider for the model's reasoning. A server and a `transport` you pass keep their own option.
- `@aceshooting/lyra-ui/utilities/follow-tail.js` exports `FollowTailController`, which keeps a scroller at its newest entry until the reader scrolls up.
