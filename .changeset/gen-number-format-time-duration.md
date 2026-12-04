---
'@aceshooting/lyra-gen': minor
---

fr_P1iAs_3N7s-t8u5HoOxt9g: the shared number format adds `style: 'time'` and `style: 'duration'`.
`time` shows a fractional `unit` (`hour` by default, or `minute` or `second`) as a locale clock
time of day through `Intl.DateTimeFormat` (8.5 hours reads `8:30 AM` in English and `08:30` in
German; `hourCycle` `h12` or `h23` overrides the locale; values wrap every 24 hours). `duration` shows
it as an elapsed span (`unit` `millisecond`, `second`, `minute`, `hour` or `day`; 2.5 hours reads
`2 hr 30 min`) through `Intl.DurationFormat` where the engine has it, otherwise a localized unit list
of the same fields; `unitDisplay` picks `short`, `long` or `narrow`. Slider labels, tooltips and
`aria-valuetext`, every other role that takes `format`, `stat` values and computation results all use
it, so a what-if slider over opening hours needs no custom prop or `prepareProperties` override.
A format that mixes fields (`hourCycle` outside `time`, `unit` `day` for `time`) fails validation with
`compute.format` for computations and fails the node otherwise.

Prompt and schema changes (they invalidate cached prompts): the number-format schema's `style` gains
`time` and `duration`, and the schema gains `hourCycle` (`h12`, `h23`); the computation format repair
hint lists the new styles.
