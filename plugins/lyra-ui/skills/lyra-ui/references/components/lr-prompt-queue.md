<!-- GENERATED from llms/conversation/lr-prompt-queue.md -->

# `lr-prompt-queue`

- **Import** `import '@aceshooting/lyra-ui/components/lr-prompt-queue.js';` (stable alias, registers tag)
- **Class** `LyraPromptQueue`, unregistered from `@aceshooting/lyra-ui/components/conversation/prompt-queue/prompt-queue.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-prompt-queue`

Whitespace-only name overrides use the same fallback as an omitted name.

Host `aria-labelledby` and `aria-describedby` name and describe the queue region. `--lr-prompt-queue-bg`, `--lr-prompt-queue-border-color`, `--lr-prompt-queue-radius` and `--lr-prompt-queue-padding` style each queued item.

Controlled editable queue of follow-up turns. Reordering, editing, and removal emit a complete
proposed queue; send-now emits the complete selected item.
Admission inspects at most 10,000 item positions and 10,000 attachment positions across one
assignment, including invalid positions. Internal pages contain at most 20 rows, with localized
first/previous/next/last controls reaching every admitted item. Each row previews at most 50
retained attachment names. Separate notices distinguish input loss from the attachment preview.

When a focused row action requests removal and the host applies the proposed queue, focus moves to
the equivalent action on the nearest surviving row. If the queue becomes empty, its stable region
receives focus. Removing an unfocused row does not move focus. An accepted Move up/down keeps focus on
the moved row's action, or its nearest enabled action once that one is disabled at the queue's edge.
Once the host applies a requested move or removal, the outcome is announced politely through the
shared live region: the new position (`reorderItemMoved`) or the removal and remaining count
(`promptQueueItemRemoved`). A host that rejects or reshapes the request is not announced.

**Properties:** `items: readonly PromptQueueItem[] = []` (attribute: false); `readonly: boolean = false`
(reflected) — renders each queued prompt as read-only text instead of an editor;
`disabled: boolean = false` (reflected);
`label?: string`; `accessibleLabel: string | null = null` (attribute `aria-label`);
`headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — the visible label's heading
level; `'none'` renders it as plain text.
`PromptQueueItem = { id: string; value: string; attachments?: readonly DocumentRef[]; createdAt?: number;
metadata?: Record<string, unknown> }`.

Item ids are occurrence identities. Empty ids and later duplicates are ignored before rendering or
proposing a mutation, preserving one unambiguous `itemId`. Attachment names render visibly for both
editable and read-only rows; the host `label` is also the visible queue heading. Omitting `label`
localizes the default `promptQueueLabel` message; an explicit empty string suppresses that default
and renders no heading element at all (`accessibleLabel` still overrides the region's accessible name
independently).

Supported item and attachment fields are read once when `items` is assigned; create and reassign a
new collection after changes, because changing an assigned record or reassigning the same mutated
array does not update the view. Rows or attachments without valid direct data are ignored. Duplicate IDs are resolved
after validation, so the first valid item wins. `metadata` is opaque and retains identity in
proposed queue/send-now payloads. Proposals contain the complete admitted queue in a frozen array;
unchanged frozen exported rows and attachment arrays are reused, including after the host accepts
a proposal. Send-now includes all retained attachments and the currently visible editor draft, even
while the host defers applying the edit proposal. In read-only mode it sends the displayed
controlled value. Draft text survives page navigation.

**Events:** `lr-queue-change` (`PromptQueueChangeDetail = { items, reason, itemId }`, with
`reason: 'edit' | 'remove' | 'reorder'`), `lr-send-now` (`{ item }`). The queue is controlled:
these events propose complete next values without mutating `items`.

**CSS parts:** `base`, `heading`, `list`, `item`, `value`, `editor`, `attachments`, `attachment`,
`actions`, `action`, `empty`, `input-limit`, `attachment-limit`, `pagination`, `page-status`,
`page-button`. Each `attachments` list is named `Attachments` for a single queued prompt and
`Attachments for prompt {index}` (`promptQueueItemAttachments`) while several are queued. Initial input-limit notes are quiet; later changed omissions and user page changes
are politely announced.

**Slots:** none. **Themeable custom properties:** `--lr-prompt-queue-bg` (default `var(--lr-color-surface)`),
`--lr-prompt-queue-border-color` (default `var(--lr-color-border-subtle)`),
`--lr-prompt-queue-radius` (default `var(--lr-radius)`), and `--lr-prompt-queue-padding` (default
`var(--lr-space-xs)`) style each queued item. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-prompt-queue.js";
```
