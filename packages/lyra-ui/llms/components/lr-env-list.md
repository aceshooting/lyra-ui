<!-- GENERATED from llms/data/lr-env-list.md -->

# `lr-env-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-env-list.js';` (stable alias, registers tag)
- **Class** `LyraEnvList`, unregistered from `@aceshooting/lyra-ui/components/data/env-list/env-list.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCopyButton` / `without-copy-button` since `unreleased`; use property `without-copy`; removal not before `41.0.0` — Components with a copy action share the name without-copy.
- **Optional peers** none
- **Themeable via** 8 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-env-list`

A masked key/value list for environment variables and secrets, with per-row reveal and copy.
Masking is presentational, not a security boundary: the real value sits in a DOM property
regardless of mask state. Names, revealed values, and localized action text wrap within narrow
allocations; the name track uses at most 40% of the available inline size.

**Properties:** `entries: readonly EnvEntry[] = []` (attribute: false; clone-owned/frozen snapshots
of at most the first 10,000 source entries; malformed records, blank names, and later duplicate
names are skipped first-wins before render, reveal state, copy actions, and events; the first 500
render as rows and the localized `[part="limit"]` note counts every entry not shown; reassign after
changes), `withoutReveal: boolean = false` (attribute `without-reveal`, reflected; omits every
secret entry's reveal toggle and re-masks any revealed entry), `withoutCopy: boolean = false`
(attribute `without-copy`, reflected; omits every entry's copy button; `withoutCopyButton`/`without-copy-button` is a
deprecated alias), and
`label?: string`. An omitted label uses localized `envListLabel`; an explicit empty string remains
empty. A host `aria-label` wins by attribute presence, including when empty.

An entry's `secret` defaults to `true` and is honored only as a boolean: a missing or non-boolean value (`null`, `0`, `''`, `NaN`) keeps the entry masked; only `secret: false` shows the value. Reveal and copy act only on a current entry of a connected list: a reveal is ignored while `withoutReveal` is set or once the row stops being secret, and a copy is ignored, or abandoned before the clipboard write starts, while `withoutCopy` is set or once that name/value pair is gone; turning `withoutCopy` on clears copy feedback. A reentrant `entries` write made while an assignment is being read wins over the outer one.

Names and values are bidi-isolated (`dir="auto"`). A whitespace-only `label` falls back to the localized default. Entries or `withoutReveal` changes that re-mask a revealed row emit `lr-reveal-change` with `revealed: false` for it. After a copy the button shows the localized copied or failed text for a moment (`data-copy-state`). The text buttons keep the minimum 24px target.

**Events:** `lr-reveal-change` (frozen readonly `detail: { envName, revealed }`); `lr-copy` (frozen
readonly `detail: { ok: true, text }`, emitted only after clipboard fulfillment, with `text` equal
to the real unmasked value); and `lr-copy-error` (frozen readonly
`detail: { ok: false, text, reason, error }`). Failure is announced through the localized `copyFailed` string
in the owning document's shared polite live region; copy intent is never announced as success.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base` (the `<dl>` root), `name` (the `<dt>` text), `value-cell` (the `<dd>` wrapping
an entry's value text and buttons), `value` (carries `data-masked`), `reveal-button`,
`copy-button`, and `limit` (a localized note shown when more entries exist than the first 500
rendered rows, counting both retained entries past that render cap and input beyond the
10,000-entry ceiling).

**Themeable custom properties:** `--lr-env-list-button-hover-bg` (default `var(--lr-color-brand-quiet)`)
and `--lr-env-list-button-active-bg` (reveal/copy button hover and pressed fills; when set they also
apply to a revealed entry's reveal button),
`--lr-env-list-reveal-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-env-list-reveal-active-border-color` (default
`var(--lr-color-brand)`) — the background and border color of a revealed entry's reveal button. The background is also the
base its hover/press mixes from. The button is named by its action ("Reveal {name}" / "Hide {name}")
and carries no `aria-pressed`, so its name never contradicts a pressed state.
Both are inline `var()` fallbacks at their point of use rather than `:host` declarations, so either
can be set on the element _or any ancestor_. They exist because Shadow Parts forbids an attribute
selector after `::part()`, so restyling the revealed state otherwise required overriding the
library-wide brand tokens.
