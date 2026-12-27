<!-- GENERATED from llms/utility/lr-transfer-manager.md -->

# `lr-transfer-manager`

- **Import** `import '@aceshooting/lyra-ui/components/lr-transfer-manager.js';` (stable alias, registers tag)
- **Class** `LyraTransferManager`, unregistered from `@aceshooting/lyra-ui/components/utility/transfer-manager/transfer-manager.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `experimental` since `33.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 25 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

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
  Optional row presentation: `statusText` replaces the built-in status word (localize it yourself)
  and `statusVariant` gives it a tone; `showProgress: false` and `showMetrics: false` leave out the
  bar and the bytes, rate and remaining time; `indeterminate: true` shows a moving bar that keeps
  "x of y" without a rate or remaining time, for example while the server checks a file after its
  last byte. `disabledActions` keeps a built-in action visible but unusable, for example while its
  request is pending: it stays focusable, and bulk actions skip the row for it.
- `placement: LyraTransferPlacement = 'header'` (reflected) — `'header'` places the component
  in normal layout, for example inside an application header. `'floating'` displays it as a
  fixed panel at the logical bottom-end of the viewport. A removed or unrecognized attribute
  reads as `'header'`.
- `collapsed: boolean = false` (reflected) — hides the queue and bulk actions. The named
  disclosure toggles this property and shows the queue count and the overall percentage when every byte total is known
  and at least one transfer is not failed or cancelled.
- `embedded: boolean = false` (reflected) — shows the rows only, without header, summary, bulk
  actions, empty message or frame, for use inside a form. `collapsed` has no effect meanwhile. Show
  more and the limit notice stay.
- `renderContent?: (transfer: LyraTransfer) => TemplateResult | string | typeof nothing | null |
  undefined` (property only) — content under a row, rendered in the component. Return `nothing` for
  a row without content. Use the `content-<id>` slot for controls that belong to your form.
- `focusAfterRemoval?: (transferId: string) => HTMLElement | null | undefined` (property only) —
  names the element that takes focus when the transfer holding it is removed. Return nothing for the
  default described below.
- `actionsIconOnly: boolean = false` (attribute `actions-icon-only`, reflected) — shows the built-in
  actions of each row as icons; their label stays in the accessible name and the tooltip. A custom action
  has its own `iconOnly`, and the actions for the whole queue keep their text.
- `withPagination: boolean = false` (attribute `with-pagination`, reflected) — shows one page of rows at a
  time with page controls instead of Show more. The summary, the queue actions and the announcements still
  cover every transfer, so keep the whole queue in `transfers`.
- `page: number = 1` — the page shown by `withPagination`, counted from 1. The page controls change it, and
  it becomes the last page when the queue shrinks below it.
- `pageSize: number = 100` (attribute `page-size`) — rows on one page, and rows that Show more adds, from 1
  to 1000.
- `omittedCount: number` (read-only) — how many entries of the last assigned array were left out
  beyond the first 10,000.

Give each transfer its real byte total when known. An unknown total shows indeterminate progress
and no estimated completion time. Active transfers calculate a smoothed rate and remaining time
from consecutive active progress snapshots. Keep the same ID across those updates. Frequent byte
updates stay visible without repeatedly interrupting the screen reader. Overall progress sums the
bytes across the queue, and the overall rate sums the active transfer rates. An unknown total in
the queue makes the overall progress indeterminate. The expanded list starts with 100 rows and
Show more reveals the next batch and moves keyboard focus into the revealed rows when the button
itself disappears. The summary and bulk actions include the whole queue, up to the first 10,000 transfers. A notice
counts the entries beyond that, also while collapsed, and `omittedCount` reports them. `transfers`
then returns only the admitted rows, so update your own array rather than the one read back. Put
transfers that need a decision first, since only shown rows show their content. Throughput and remaining
time expire after ten seconds without a new snapshot, so a stalled connection reads as unknown
rather than as its last speed; while transfers are active, assign a fresh snapshot (even with
unchanged counters) at least that often.

The region is named by the localized `transferManagerLabel` ("Transfers"); a non-blank host
`aria-label` takes precedence. A transfer entering `done` is announced politely and one entering
`error` assertively through the shared light-DOM announcer, including a transfer that first
appears already finished; the initial snapshot and counter updates are not announced. The
announcement uses `statusText` when the row has one, and a changed `statusText` on a done or failed
row is announced again. Set `announce: true` on a row to announce its other changes of `status` or
`statusText` too, politely, such as "Paused" or your own "Planned"; `announce: false` announces nothing for
the row, for example for finished rows your application loads later.

When the transfer holding focus is removed, whether focus was on an action or in the row's own
content, focus moves to the element named by `focusAfterRemoval`, else to the next row, else to the
previous row, else to the disclosure, or to the region when embedded. In a row it goes to the same action
when that is pause, resume or retry, and else to the row itself. The same holds when the focused action
disappears from a row that stays: moved focus never lands on cancel, remove or a custom action. Focus that
is already elsewhere stays there.

**Slots:** `content-<id>` — dynamic, one per transfer id (e.g. `slot="content-photo-7"`). Interactive
or rich content under that row, such as a form control that finishes the upload. It stays in your
document, so it takes part in the surrounding form, and it replaces the row's `renderContent` output.
`icon-<id>` — dynamic, one per transfer id. A decorative icon before the name, such as the file type; it is
hidden from assistive technology.

**Types:**

- `LyraTransfer { readonly id: string; readonly name: string; readonly status: LyraTransferStatus;
  readonly bytesDone: number; readonly bytesTotal?: number; readonly detail?: string;
  readonly allowedActions?: readonly LyraTransferAllowedAction[];
  readonly actions?: readonly LyraTransferCustomAction[]; readonly statusText?: string;
  readonly statusVariant?: LyraVariant; readonly showProgress?: boolean; readonly showMetrics?: boolean;
  readonly indeterminate?: boolean; readonly disabledActions?: readonly LyraTransferAllowedAction[];
  readonly announce?: boolean }`
- `LyraTransferActionDetail { readonly ids: readonly string[] }`
- `LyraTransferAction = 'pause' | 'resume' | 'cancel' | 'retry'`
- `LyraTransferAllowedAction = 'pause' | 'resume' | 'retry' | 'cancel' | 'remove'`
- `LyraTransferCustomAction { readonly id: string; readonly label: string; readonly icon?: string;
  readonly iconName?: string; readonly iconLibrary?: string; readonly iconOnly?: boolean; readonly disabled?: boolean }`
  — `icon` is literal text such as an arrow; `iconName` renders a vector `<lr-icon>` instead, from
  `iconLibrary` when given. `iconOnly` hides the label, which stays in the accessible name and the tooltip.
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
`lr-page-change` fires when the reader opens another page of `withPagination`, with
`{ page, pageSize, offset }`; `page` already has the new value then.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `header`, `disclosure`, `summary`, `overall-progress`, `panel`,
`bulk-actions`, `limit`, `list`, `item`, `name`, `status`, `detail`, `content` (wrapper of the
`renderContent` output), `metrics`, `bytes`, `rate`, `eta`,
`progress`, `item-actions`, `action`, `action-icon`, `pagination` (the page controls), and `empty`.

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

Inside a form, one file refused for good and one waiting for a decision:

```html
<form>
  <lr-transfer-manager id="uploads" embedded>
    <label slot="content-scan">Document type <input name="scan-type" required></label>
  </lr-transfer-manager>
</form>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-transfer-manager.js';

  document.querySelector('#uploads').transfers = [
    { id: 'scan', name: 'Scan 12.pdf', status: 'paused', statusText: 'Needs a type', statusVariant: 'warning',
      bytesDone: 740_000, bytesTotal: 740_000, showProgress: false, allowedActions: ['cancel'] },
    { id: 'tool', name: 'setup.exe', status: 'error', statusText: 'Wrong type', statusVariant: 'danger',
      bytesDone: 0, bytesTotal: 9_000_000, showProgress: false, showMetrics: false, allowedActions: ['remove'] },
    { id: 'photo', name: 'Cover photo.jpg', status: 'active', statusText: 'Checking', indeterminate: true,
      bytesDone: 3_600_000, bytesTotal: 3_600_000, disabledActions: ['pause', 'cancel'] },
  ];
</script>
```

Set `placement="floating" collapsed` on the same component for a compact floating queue.
