<!-- GENERATED from llms/agent-tools/lr-tool-timeline.md -->

# `lr-tool-timeline`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tool-timeline.js';` (stable alias, registers tag)
- **Class** `LyraToolTimeline`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 20 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tool-timeline`

If a review or result view fails to load, `part="load-error"` displays `toolTimelineLoadError`. Activating the review or reopening the details retries the download.

`disabled` prevents review actions. `lr-approval-open` and `lr-approval-close` identify the invocation. Decision request listeners can call `detail.waitUntil(promise)` during dispatch to defer settlement. A close event from content inside the review dialog leaves the review open.

Chronological list of agent tool/function calls composed from tool-call, result, and approval
primitives, with retry counts and sensitive-field redaction.

**Properties:**

- `entries: readonly ToolTimelineEntry[] = []` (attribute: false) — `ToolTimelineEntry` **extends
  `ToolInvocation` from `@aceshooting/lyra-ui/ai`** (`{ id: string; name: string; displayName?:
string; args: Record<string, unknown>; status: ToolStatus; result?: unknown; error?: string }`, where
  `ToolStatus = 'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete'`) with `{ startedAt?:
number; endedAt?: number; retryCount?: number; redactedFields?: readonly string[]; needsApproval?: boolean;
approved?: boolean; sourceKey?: string; icon?: string }`. `sourceKey` identifies the owning run or
  source generation when invocation ids can be reused; every expansion, activation, renderer error,
  and approval draft is correlated by `(sourceKey, id)`. Entries with empty/blank invocation ids
  are omitted; a blank optional `sourceKey` is treated as absent. Duplicate occurrences of the same
  pair are normalized before any lookup with a deterministic first-occurrence-wins policy. `icon` is a
  literal hint forwarded to the composed tool-call chip. A foreign runtime `status` normalizes once
  to `pending` before both the timeline row and its composed chip render. `displayName` (21.1.0),
  the application's own translated tool label, is forwarded to the chip's `displayName` and names
  the entry's details disclosure (`Details for Lecture d’un fichier`); an empty, omitted or
  non-string value shows `name`. `name` still selects the result renderer, is still the `toolName`
  in `lr-tool-render-error`, and still names the tool in the approval dialog, so the reviewer
  authorizes the exact tool.
  Timestamps are epoch milliseconds; entries sort ascending by `startedAt`,
  and an entry with none sorts after every timed entry (keeping its relative position among other
  untimed ones) and renders no visible timestamp. `startedAt`+`endedAt` derive the `durationMs`
  handed to the per-entry `lr-tool-call-chip`. `retryCount: 2` means the call reached its current
  state on its third try; `0`/omitted renders no retry indicator. `redactedFields` are dotted paths
  within `args`/`result`/`error` to mask in the rendered detail view (e.g.
  `['args.apiKey', 'result.rows.0.ssn']`, or a bare `'args'`/`'result'`/`'error'` to mask a whole
  branch); an unmatched path is a no-op, never an error — and redaction is **never** applied to the
  copy of `args` handed to the approval dialog. While `needsApproval` is `true` and `approved` is
  still `undefined`, activating the entry's chip opens the shared approval dialog instead of merely
  firing the chip's own selection event. Assign a new array to update; mutating an array and assigning it again does not.
- `disabled: boolean = false` (reflected) — disables review actions across the timeline and its
  approval dialog.
- `approvalReadonly: boolean = false` (attribute `approval-readonly`, reflected) — forwarded to the
  shared approval dialog's `readonly`: withholds editing an entry's arguments before approving.
- `grouped: boolean = false` (reflected) — wraps the timeline in one initially closed disclosure. Its
  default summary words the group by its worst status (`toolCallBlockHeader*`), like a single call block.
  The summary lists distinct tool display names in chronological order with a locale-aware
  conjunction. The first status present in `error`, `denied`, `running`, `pending`, `incomplete`,
  `success` order supplies the group glyph and accessible status text. Empty timelines still show
  the empty state.
- `groupSummary?: string` (attribute `group-summary`) — overrides the generated summary text
  in grouped mode; an explicit empty string shows no summary text. The `summary` slot takes precedence over this property.
- `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the default
  `hour:minute` rendering of each entry's `startedAt`; a formatter that throws, or returns
  `null`/`undefined`, falls back to the default
- `pendingApproval: ToolTimelineApprovalPending = null` (read-only) — `'approve'` or `'deny'` while
  a listener has vetoed `lr-approval-decision-request` and the timeline is holding the shared dialog for
  host persistence; otherwise `null`

**Methods:** `finalizePendingApproval(): void` closes a held dialog after the host has persisted and
applied its controlled `entries` update (it never mutates `entries` itself). `revertPendingApproval():
void` releases a held dialog after persistence fails, retaining the reviewer’s current argument edit
so they can retry. Both are no-ops when no decision is held.

Assignment retains the newest 10,000 source entries (the array end is newest) in a bounded readonly
outer snapshot. Source records and opaque `args`/`result` payloads retain identity, while a closed
descriptor-safe projection copies the display fields once per admitted array. Reassign the
collection to publish record changes; approval lookups reuse canonical identity indexes.

After first-wins duplicate canonicalization, the newest 500 unique entries are selected before
timestamp sorting. Open disclosures and the entry under approval review reserve positions within
that same 500-row budget, displacing the oldest unreserved rows. Separate localized
`[part="limit"]` notes disclose input retention and the rendered window; their counts use the
effective locale. Initial truncation stays silent; a later transition into either limit is
announced politely. Redaction is deferred until a disclosure opens and memoized while the entry's
payload and path list are unchanged. It is bounded to 100 paths, 64 levels, 10,000 visited nodes,
and 4,096 characters per path; crossing a ceiling masks the affected branch instead of exposing
data or exhausting the page.

**Events:** `lr-tool-activate` (`detail: { invocationId: string; sourceKey?: string }`) for a
non-approval entry activation and `lr-tool-render-error` (`detail: { invocationId: string;
sourceKey?: string; toolName: string; error: unknown }`) for a contained nested renderer failure.
`lr-approval-open` (`detail: { invocationId: string; sourceKey?: string }`) reports an
opened approval review. `lr-approval-close` adds `reason: ToolTimelineApprovalCloseReason` to that detail when the
review closes: the review dialog's own close reason (`'approve'`, `'deny'`, `'escape'`,
`'backdrop'`, `'api'`), or `'superseded'` when another pending entry is selected for review,
`'request-invalidated'` when an `entries` update removes the reviewed entry or settles its
approval, and `'load-error'` when the approval surface fails to load. The timeline contains the raw child chip-selection, renderer-error, details, and
dialog events. `lr-approval-decision-request` (`detail: ToolTimelineApprovalDetail` =
`ToolApprovalEventDetail & { args?: unknown; sourceKey?: string; waitUntil?: ApprovalWaitUntil }` =
`{ invocationId: string; approved: boolean; args?: unknown; sourceKey?: string; waitUntil?: ApprovalWaitUntil }`,
extending the shared detail from `@aceshooting/lyra-ui/ai`). `args` is present only when
`approved` is `true`, and may differ from what the entry originally proposed — the dialog's inline
edit step can hand back different arguments. A listener that only needs `{ invocationId, approved }`
can ignore it; one actually executing the tool needs it. This is a cancelable veto point:
`preventDefault()` preserves the pending approval dialog and its current inline argument edits
instead of closing/resetting them, sets `pendingApproval`, and requires the host to call
`finalizePendingApproval()` after persistence succeeds or `revertPendingApproval()` after it fails.
A host may instead resolve the decision synchronously by reassigning `entries` (with the entry's
`approved` field set) from within that same listener, without ever calling
`finalizePendingApproval()`: the entry's live state is re-checked immediately after dispatch, so
`pendingApproval` — and the shared dialog's pending presentation — is never set or left set for
an entry that no longer needs a decision.

```ts
timeline.addEventListener("lr-approval-decision-request", async (event) => {
  event.preventDefault();
  try {
    await persistDecision(event.detail);
    timeline.entries = applyDecision(timeline.entries, event.detail);
    timeline.finalizePendingApproval();
  } catch {
    timeline.revertPendingApproval();
  }
});
```


**Registration:** `lr-tool-result-view` registers when the first entry's details open, and `lr-tool-approval-dialog` registers when the first entry needs approval, so timelines that never open details or review approvals do not load them; both upgrade in place.

**Slots:** `summary` supplies custom content for the grouped disclosure while retaining the
group status.

**CSS parts:** `base`,
`entry`, `entry-marker`, `entry-header`, `entry-timestamp`, `entry-body`, `entry-details`,
`entry-result`, `entry-error`, `entry-retries`, `entry-retries-count`, `entry-retries-label`,
`entry-redacted-indicator`, `entry-approval-status`, `approval-dialog`, `empty`, `limit` (input-retention
and rendered-window notices), `group` (the grouped disclosure), and `group-summary` (its glyph and
summary content, with the aggregate status in `data-status`).
Each entry's `lr-details` disclosure has a localized contextual summary naming that tool call, not a
repeated bare "Details" label. Also `load-error` (the localized fallback shown when a review or result view fails to load).

**Themeable custom properties:** `--lr-tool-timeline-gap` (default `var(--lr-space-l)`) — vertical
gap between entries; `--lr-tool-timeline-marker-size` (default `var(--lr-size-0-625rem)`) — the
per-entry timeline marker dot's size, which also sets the entry grid's leading column width;
`--lr-tool-timeline-denied-marker-color` (default `var(--lr-color-warning)`) — rail-dot color for a
`status="denied"` entry, decoupled from the pending-approval border color below so either can be
retinted independently; `--lr-tool-timeline-pending-marker-color` (default
`var(--lr-color-text-quiet)`) — rail-dot color for a `status="pending"` entry;
`--lr-tool-timeline-incomplete-marker-color` (21.1.0, default `var(--lr-color-text-quiet)`) —
rail-dot color for a `status="incomplete"` entry, independent of the pending one;
`--lr-tool-timeline-pending-approval-border-color` (default
`var(--lr-color-warning)`) — color of the entry body's leading border while that entry's
`data-pending-approval` is `"true"`.

**Additional API surface:**

- `--lr-tool-timeline-running-marker-color` — Running rail dot. Default: `var(--lr-color-brand)`.
- `--lr-tool-timeline-success-marker-color` — Success rail dot. Default: `var(--lr-color-success)`.
- `--lr-tool-timeline-error-marker-color` — Error rail dot. Default: `var(--lr-color-danger)`.
- `--lr-tool-timeline-approved-bg` — Approved badge background. Default: `var(--lr-color-success-quiet)`.
- `--lr-tool-timeline-approved-color` — Approved badge foreground. Default: `var(--lr-color-success)`.
- `--lr-tool-timeline-denied-bg` — Denied badge background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-tool-timeline-denied-color` — Denied badge foreground. Default: `var(--lr-color-danger)`.
- `--lr-tool-timeline-error-color` — Expanded error text. Default: `var(--lr-color-danger)`.
