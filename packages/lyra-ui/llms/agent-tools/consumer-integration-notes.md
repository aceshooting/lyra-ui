## Consumer integration notes

- **Tool selection:** `lr-tool-select-dialog` inspects at most 10,000 supplied positions. A usable
  row is a plain or null-prototype record with nonblank string `id` and `name`; malformed rows are
  omitted and the first usable duplicate wins. `selectedToolIds` independently retains its first
  nonblank ids, including ids that are not presently offered, and `lr-change` carries that bounded
  canonical sequence.
- **Parameter schemas:** `lr-tool-param-form` recursively admits only own-data fields from arrays,
  plain records, and null-prototype records. Unsafe branches are omitted while safe siblings remain;
  they cannot enter serialized values or `FormData`. A malformed enum omits only that field and
  leaves schema-shape validity false. Its semantic owner renders `aria-invalid="true"` only after
  interaction or `reportValidity()` when invalid and not barred from validation; otherwise it
  explicitly renders `"false"`.
- **Localized metrics:** `lr-span-waterfall` and `lr-test-results` format visual and spoken metrics
  with the effective locale, joining row and toggle labels with the localized accessible-label
  separator.
- **Terminal styling:** `--lr-terminal-surface-color` defaults to
  `var(--lr-color-surface-raised)` for the card frame and inverse ANSI fallback foreground; a plain
  frame stays transparent. `--lr-terminal-toolbar-button-hover-bg`,
  `--lr-terminal-toolbar-button-active-bg`, `--lr-terminal-line-hover-bg`, and
  `--lr-terminal-line-active-bg` independently theme the hover/pressed states of toolbar buttons and
  of highlighted lines without a `tone`; lines without a highlight have none, and a `tone` keeps its
  own background.
- **Approval lifecycle:** when a selected pending request disappears or resolves,
  `lr-approval-close.detail.reason` can be `'request-invalidated'`; selection and open state clear
  before that noncancelable event.
- **Tool result slots:** explicitly assigning `slot=""` is default detail content and can enable the
  tool-call tooltip; named slots do not. A renderer's synchronous `reportStatus()` applies only to
  its current render attempt, so late or stale reports are ignored.
- **Trace visibility:** `lr-agent-trace` contains the nested graph legend's proposal event. Its
  public `lr-span-visibility-change` event reports the resulting `{ hiddenKinds }` state. If an
  integration exposes the nested `lr-graph-legend`, attach a veto listener to that legend rather
  than to the wrapper.
- **Empty `label` overrides:** an empty `label` on `lr-json-schema-viewer` falls back to its
  localized default, because that region must stay named. On `lr-eval-dataset` and `lr-eval-result`
  an explicit empty `label` leaves the grid unnamed; omit it to keep the default. Visible heading text (`label` on
  `lr-eval-run`, `lr-agent-eval-dashboard` and `lr-change-review`; `heading` on `lr-prompt-studio`)
  renders any supplied string verbatim, so an empty string removes it; omit the property to keep
  the default.
- **Schema viewer input:** `lr-json-schema-viewer` uses a bounded descriptor-safe own-data snapshot.
  It recurses through arrays, plain records, and null-prototype records only; unsupported or unsafe
  branches are omitted while valid siblings and the valid prefix remain available.
