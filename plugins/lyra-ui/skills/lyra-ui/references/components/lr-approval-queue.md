<!-- GENERATED from llms/agent-tools/lr-approval-queue.md -->

# `lr-approval-queue`

- **Import** `import '@aceshooting/lyra-ui/components/lr-approval-queue.js';` (stable alias, registers tag)
- **Class** `LyraApprovalQueue`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/approval-queue/approval-queue.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `6.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `request`: `--lr-approval-queue-row-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-approval-queue`

The title defaults to heading level 2. Set `heading-level` to 1–6 or `none` to control its place in the outline.

`disabled` prevents review actions. `lr-approval-open` and `lr-approval-close` identify the invocation. Decision request listeners can call `detail.waitUntil(promise)` during dispatch to defer settlement. A close event from content inside the review dialog leaves the review open.

Keyboard-accessible queue of pending tool calls backed by one reusable `lr-tool-approval-dialog`,
which the default entry registers the first time a request opens;
`updateComplete` waits for that registration and the child's first render.
The host executes tools and persists decisions. The queue reports the outcome through
`lr-approval-close` and contains the nested dialog’s `lr-decision-settled` event.

**Properties:** `requests: ToolApprovalRequest[] = []` (attribute: false), where each request is
`{ id, toolName, args, status?: 'pending' | 'approved' | 'denied' }`;
`selectedInvocationId: string | null = null` (attribute `selected-invocation-id`);
`open: boolean = false` (reflected); `readonly: boolean = false` withholds argument editing in the nested
approval dialog; `label?: string` — omission localizes the
heading while an explicit empty string hides the visible heading (the `<section>` keeps the localized
accessible name unless host `aria-label=""` is set). Later duplicate request
ids and empty/blank ids are omitted before count, selection, dialog lookup, or decision events are
derived.

**Events:** `lr-approval-select` and `lr-approval-open` (each `{ invocationId }`),
`lr-approval-decision-request` (`{ invocationId, approved, args?, waitUntil? }`), and `lr-approval-close`
(`{ invocationId, reason }`).
`lr-approval-decision-request` is cancelable; calling `preventDefault()` vetoes the nested approve/deny
request and keeps the decision dialog pending.
The selection, open, and close events are non-cancelable notifications.

**Settling a vetoed decision:** `pendingApproval` (read-only, `'approve' | 'deny' | null`) is the
held decision; after persisting it call `finalizePendingApproval()` (or resolve the request), after a
failure `revertPendingApproval()` to retry in the same dialog.

Resolved rows (`approved`/`denied`) are never actionable. Replacing `requests` reconciles stale
selection and dialog state before another activation can use it; a request that disappears or is
resolved while open closes the dialog, and reentrant host updates during selection cannot reopen a
stale request. An open request with unchanged arguments keeps its draft and pending decision across
new arrays. A resolved decision is announced once, and focus lost with it moves to the next pending row
(else the `count` part). A held decision that its `waitUntil()` promise rejected, that was reverted, or
whose review the host closed or deselected is not announced when the request resolves later. Newly arriving pending requests (after the first render) announce the
updated `approvalQueuePendingCount` politely. Rows are keyed by request id.


When the review dialog cannot be loaded, the queue closes the review with
`lr-approval-close` reason `'load-failed'`, shows and announces a notice, and tries
again the next time a request is opened.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `heading-row`, `heading`, `count`, `list`, `request`, `request-info`,
`tool-name`, `request-id`, `status`, `empty`, `limit` (localized notice shown when `requests`
exceeds the 500-row render ceiling or the collection limits). The `[part='request']` row matching
`selectedInvocationId`
carries both `data-selected="true"` (the styling hook) and `aria-current="true"` (the semantic
state), so the selection is announced, not merely painted. Other request rows explicitly render
`data-selected="false"` and `aria-current="false"`.

**Additional API surface:**

- `--lr-approval-queue-selected-border-color` — Selected request border. Default: `var(--lr-color-brand)`.

**Heading level:** `headingLevel` (attribute `heading-level`, default `'2'`) sets the outline level of the title; `'none'` preserves its text without a heading role.

**Pointer-state tokens:** `--lr-approval-queue-row-hover-bg` (default `var(--lr-color-surface-raised)`), `--lr-approval-queue-row-active-bg`.
