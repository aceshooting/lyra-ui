<!-- GENERATED from llms/agent-tools/lr-commit-card.md -->

# `lr-commit-card`

- **Import** `import '@aceshooting/lyra-ui/components/lr-commit-card.js';` (stable alias, registers tag)
- **Class** `LyraCommitCard`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/commit-card/commit-card.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCopyButton` / `without-copy-button` since `unreleased`; use property `without-copy`; removal not before `41.0.0` — Every component with a copy control uses the same name to remove it.
- **Optional peers** none
- **Themeable via** 19 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-commit-card-bg`, `--lr-commit-card-compact-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-commit-card`

A compact commit summary (subject, author/time, diffstat, per-file changes) that links file rows out
to a diff view.
An expanded commit renders its first 500 files and shows `[part="limit"]` when more exist;
the diffstat and fold count still reflect the full file list.

The file rows share one Tab stop. ArrowUp, ArrowDown, Home and End move between files.

Removing the `message` attribute clears the displayed subject and body; the property retains the
normal `null` readback of a removed string attribute.

**Properties:** `hash: string = ''`, `message: string | null = ''`, `author: string = ''`, `timestamp?:
number` (attribute: false, epoch milliseconds), `files: CommitFileChange[] = []` (attribute: false) —
`CommitFileChange { path: string; additions: number; deletions: number; status?: GitStatus }`
(exported here), where `GitStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' |
'conflicted' | 'ignored'` (shared with `lr-file-tree`); the diffstat is summed from `additions`/
`deletions` across `files`. Counts are normalized to finite non-negative integers before per-file
display, total arithmetic, localization, and accessible summaries. `path` is the file identity;
empty/blank paths and later duplicates are omitted before both diffstat arithmetic and row events. `filesExpanded:
boolean = false` (attribute `files-expanded`, reflected), and `withoutCopy: boolean = false` (attribute
`without-copy`, reflected) — hides the hash copy button. `withoutCopyButton` / `without-copy-button` is
its deprecated alias.
`size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
`xs`/`2xs`) tightens `[part="base"]` padding for a commit rendered as a row in a list or PR
timeline, same convention as `<lr-agent-run>`'s own `size`; the border stays, so pair it with
`frame="plain"` to drop the chrome entirely. `frame: LyraFrame = 'card'` (reflected)
— container treatment, in the library-wide `frame` vocabulary (`'card' | 'plain'`), the same
property `<lr-agent-run>`/`<lr-card>` carry: `'card'` keeps the bordered, padded box, `'plain'`
removes the border, padding, and corner radius so a commit nested in a host list that already draws
its own row chrome doesn't double it; `plain` wins over the dense `size` tier when both are set. The
exported alias `CommitCardAppearance` is retained as a name for the same union.

**Slots:** `actions` — trailing header controls (e.g. an "open PR" button).

**Events:** `lr-file-select` (`detail: { filePath: string }`), cancelable `lr-toggle-request` (`detail: { expanded: boolean }`), `lr-toggle` (`detail: { expanded: boolean; collapsed: boolean }`), and `lr-copy` (`detail: { ok: true; text: string }`, fired only after the full-hash clipboard write
resolves successfully). A failed or unavailable write emits
`lr-copy-error` (`detail: { ok: false; text: string; reason:
'unsupported'|'denied'|'failed'; error: unknown }`) instead; failure never emits `lr-copy`.

**Toggle request and colours:** `lr-toggle-request` (`detail: { expanded }`) is a cancelable proposal dispatched before the file list folds; preventing it keeps the list as is. File rows, the copy button and the per-file counts follow `--lr-color-text`, `--lr-color-success` and `--lr-color-danger`.

**CSS parts:** `base`, `subject`, `body`, `hash`, `meta`, `author`, `time`, `diffstat`, `additions`,
`deletions`, `files-toggle` (its visible name is the constant `commitCardChangedFiles` count,
`{count} changed files`, while `aria-expanded` reports the state), `file` (carries `data-status`), `file-path`, `file-status`,
`file-additions`, `file-deletions`, `copy-button` (not rendered while `without-copy`),
`limit` (shown when the expanded file list exceeds the render cap or `files` exceeds the
collection input limit), and `actions`.

`file-status` is the one-letter git-status badge (`A`/`M`/`D`/`R`/`U`/`C`/`!`) rendered inside
`[part="file-path"]`, present only for a file that has a `status`. The letter alone is meaningless to
a screen reader, so visually hidden text supplies the localized expansion — "Modified", "Added",
… — in the file button's name, while the visual letter is hidden from assistive technology.
It reuses `<lr-file-tree>`'s shared `gitStatusAdded`/`gitStatusModified`/
`gitStatusDeleted`/`gitStatusRenamed`/`gitStatusUntracked`/`gitStatusConflicted`/`gitStatusIgnored`
message keys, so one `registerLyraLocale()` registration (or one `.strings` override) translates the
badge in both components at once.

**Themeable custom properties:** `--lr-commit-card-compact-padding` (default `var(--lr-space-s)`) —
`[part="base"]` padding while `size` is `s` or smaller. `--lr-commit-card-border-color` (default
`var(--lr-color-border-subtle)`) and `--lr-commit-card-radius` (default `var(--lr-radius-container)`) retune the
card's border and corner radius, and `--lr-commit-card-bg` (default `transparent`) gives it
a fill of its own — this card has never painted one, so it still takes the surface it sits on unless
you opt in. `frame="plain"` still removes the border and radius.
