## `lr-transfer-manager`

An accessible queue for transfers such as photo exports, archive downloads, and file uploads.
Keep the transport in your application and assign a new `.transfers` array whenever progress or
status changes. The disclosure keeps the transfer count and overall progress visible when the list
is collapsed.

**Properties:**

- `transfers: readonly LyraTransfer[] = []` (property only) — ordered transfer records. Each has
  a stable unique string `id`, a display `name`, `status`, `bytesDone`, and optional `bytesTotal`,
  plain-text `detail`, `allowedActions`, and custom `actions`.
  `LyraTransferStatus` is `'queued' | 'active' | 'paused' | 'done' | 'error' | 'cancelled'`.
  When `allowedActions` is supplied (an explicit subset of `'pause' | 'resume' | 'retry' |
  'cancel' | 'remove'`, or `[]` for none), both per-row buttons and bulk actions (`Pause all`,
  `Resume all`, `Cancel all`, `Retry all`, `Clear finished`) respect it instead of deriving
  eligibility from `status`; including `'remove'` also shows a per-row Remove button that emits
  `lr-transfer-clear` with `{ ids: [row.id] }`. Optional `actions` renders custom per-row buttons
  after built-in actions and reports clicks through `lr-transfer-action`.
- `placement: LyraTransferPlacement = 'header'` (reflected) — `'header'` places the component
  in normal layout, for example inside an application header. `'floating'` displays it as a
  fixed panel at the logical bottom-end of the viewport. A removed or unrecognized attribute
  reads as `'header'`.
- `collapsed: boolean = false` (reflected) — hides the queue and bulk actions. The named
  disclosure toggles this property and shows the queue count and the overall percentage when every byte total is known
  and at least one transfer is not failed or cancelled.

Give each transfer its real byte total when known. An unknown total shows indeterminate progress
and no estimated completion time. Active transfers calculate a smoothed rate and remaining time
from consecutive active progress snapshots. Keep the same ID across those updates. Frequent byte
updates stay visible without repeatedly interrupting the screen reader. Overall progress sums the
bytes across the queue, and the overall rate sums the active transfer rates. An unknown total in
the queue makes the overall progress indeterminate. The expanded list starts with 100 rows and
Show more reveals the next batch and moves keyboard focus into the revealed rows when the button
itself disappears. The summary and bulk actions include the whole queue, up to the first 10,000 transfers. Throughput and remaining
time expire after ten seconds without a new snapshot, so a stalled connection reads as unknown
rather than as its last speed; while transfers are active, assign a fresh snapshot (even with
unchanged counters) at least that often.

The region is named by the localized `transferManagerLabel` ("Transfers"); a non-blank host
`aria-label` takes precedence. A transfer entering `done` is announced politely and one entering
`error` assertively through the shared light-DOM announcer, including a transfer that first
appears already finished; the initial snapshot and counter updates are not announced.

**Types:**

- `LyraTransfer { readonly id: string; readonly name: string; readonly status: LyraTransferStatus;
  readonly bytesDone: number; readonly bytesTotal?: number; readonly detail?: string;
  readonly allowedActions?: readonly LyraTransferAllowedAction[];
  readonly actions?: readonly LyraTransferCustomAction[] }`
- `LyraTransferActionDetail { readonly ids: readonly string[] }`
- `LyraTransferAction = 'pause' | 'resume' | 'cancel' | 'retry'`
- `LyraTransferAllowedAction = 'pause' | 'resume' | 'retry' | 'cancel' | 'remove'`
- `LyraTransferCustomAction { readonly id: string; readonly label: string; readonly icon?: string; readonly disabled?: boolean }`
- `LyraTransferCustomActionDetail { readonly transferId: string; readonly actionId: string }`
- `LyraTransferPlacement = 'header' | 'floating'`

**Events:** `lr-transfer-pause`, `lr-transfer-resume`, `lr-transfer-cancel`,
`lr-transfer-retry`, and `lr-transfer-clear` bubble and cross shadow boundaries. Each carries
`LyraTransferActionDetail = { ids: readonly string[] }`. A row action sends one ID. A bulk action
sends eligible IDs in the supplied order, honoring each transfer's `allowedActions` override when
present. `lr-transfer-action` carries frozen `LyraTransferCustomActionDetail = { transferId,
actionId }` when an enabled custom action from `transfer.actions` is activated. Pause applies to queued and active transfers, resume to
paused transfers, cancel to queued, active and paused transfers, and retry to failed and cancelled
transfers. The bulk Clear finished action appears when there are completed, failed, or cancelled
transfers and requests removing their IDs from the queue. Handle the request and publish the next
snapshot back to the component. A paused job may still be waiting for its first worker. On resume,
return it to `queued` until a worker starts it. A worker resuming an existing stream can report
`active` immediately. Keep the completed byte count on resume and reset it when retrying from scratch.

**CSS parts:** `base`, `header`, `disclosure`, `summary`, `overall-progress`, `panel`,
`bulk-actions`, `list`, `item`, `name`, `status`, `detail`, `metrics`, `bytes`, `rate`, `eta`,
`progress`, `item-actions`, `action`, `action-icon`, and `empty`.

**CSS custom properties:** `--lr-transfer-manager-z-index` (default `var(--lr-layer-popover)`) —
stacking layer of the floating manager when `placement="floating"`.

```html
<header>
  <lr-transfer-manager id="downloads"></lr-transfer-manager>
</header>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-transfer-manager.js';

  const manager = document.querySelector('#downloads');
  const controller = new EventTarget();
  const statusByAction = {
    'lr-transfer-pause': 'paused',
    'lr-transfer-resume': 'queued',
    'lr-transfer-cancel': 'cancelled',
    'lr-transfer-retry': 'queued',
  };
  manager.transfers = [
    { id: 'archive', name: 'Travel photos.zip', status: 'active', bytesDone: 12_000_000, bytesTotal: 48_000_000 },
    { id: 'cover', name: 'Cover photo.jpg', status: 'queued', bytesDone: 0 },
  ];
  for (const [action, status] of Object.entries(statusByAction)) {
    manager.addEventListener(action, ({ detail }) => {
      const ids = new Set(detail.ids);
      manager.transfers = manager.transfers.map(transfer => ids.has(transfer.id)
        ? { ...transfer, status, bytesDone: action === 'lr-transfer-retry' ? 0 : transfer.bytesDone }
        : transfer);
    });
  }
  manager.addEventListener('lr-transfer-clear', ({ detail }) => {
    const ids = new Set(detail.ids);
    manager.transfers = manager.transfers.filter(transfer => !ids.has(transfer.id));
  });
  controller.addEventListener('progress', ({ detail }) => {
    manager.transfers = manager.transfers.map(transfer => transfer.id === detail.id && ['queued', 'active'].includes(transfer.status)
      ? { ...transfer, status: 'active', bytesDone: detail.bytesDone, bytesTotal: detail.bytesTotal }
      : transfer);
  });
  // In an application, call the transport for each action and use its progress events.
  controller.dispatchEvent(new CustomEvent('progress', {
    detail: { id: 'archive', bytesDone: 16_000_000, bytesTotal: 48_000_000 },
  }));
</script>
```

Set `placement="floating" collapsed` on the same component for a compact floating queue.
