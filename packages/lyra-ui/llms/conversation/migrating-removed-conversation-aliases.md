## Migrating removed conversation aliases

The aliases removed in 23.0.0 no longer control rendering. Use the documented `without-*` controls
for features enabled by default; for example, replace `copyable="false"` with
`without-copy-button`, `gfm="false"` with `without-gfm`, and `submit-on-enter="false"` with
`without-enter-submit`. Use `code-block-header`, `actions-placement`, `attachments-placement`,
`with-archived`, `with-timestamps`, and `readonly` for their respective controls. Conversation-item
density uses `size="s"`.

Style composed controls through `copy-button-control`, `edit-button-control`, and
`regenerate-button-control`. Use the documented `-bg` and `-color` tokens and the
`--lr-typing-indicator-*` namespace. The old double-underscore parts and replaced tokens have no effect.

Use `size` for thread-list density, native host `aria-label` for message-parts naming, and the
canonical request and activation events described in each component section.
