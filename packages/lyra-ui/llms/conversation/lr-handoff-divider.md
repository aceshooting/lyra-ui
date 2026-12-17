## `lr-handoff-divider`

Customize the appearance with `--lr-handoff-divider-gap`, `--lr-handoff-divider-bg`, `--lr-handoff-divider-color`, `--lr-handoff-divider-border-color`, `--lr-handoff-divider-radius` and `--lr-handoff-divider-padding-inline`.

A labeled semantic separator marking control transfer between agents in a transcript ("Transferred
to Research Agent"), with an optional agent avatar. Purely presentational: no events, no
interactivity, no restore semantics. It never announces itself: like other transcript content it is
silent on mount, so a live container such as `<lr-chat-viewport live="polite">` announces a newly
appended handoff.

**Properties:** `toAgent: string = ''` (attribute `to-agent`), `fromAgent: string = ''` (attribute
`from-agent`), and `label: string = ''`. With both agent names the localized text is “Transferred
from {from} to {to}”; `label` overrides it. An explicit host `aria-label`, including an empty one,
wins for the separator.

**Slots:** `avatar` — the incoming agent's `<lr-avatar>` (or icon), hidden entirely while empty.

**CSS parts:** `base` (the separator root, `role="separator"`), `line` (each of the two flanking
rules), `chip` (the visual `aria-hidden` chip wrapping the avatar and label), `avatar` (wrapper
around the `avatar` slot, only shown while the slot has content), and `label`.
