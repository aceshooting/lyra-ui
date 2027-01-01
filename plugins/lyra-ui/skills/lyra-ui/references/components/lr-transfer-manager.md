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

An accessible queue for exports, downloads and uploads. Your application handles transport.
Assign a new `.transfers` array whenever progress or status changes.

**Properties:**

- `transfers: readonly LyraTransfer[] = []` (property only) — ordered transfer records. Each has
  a stable unique string `id`, a display `name`, `status`, `bytesDone`, and optional `bytesTotal`,
  plain-text `detail`, `allowedActions`, and custom `actions`.
  `LyraTransferStatus` is `'queued' | 'active' | 'paused' | 'done' | 'error' | 'cancelled'`.
  `allowedActions` overrides status rules for both row and bulk actions (Pause all, Resume all,
  Cancel all, Retry all and Clear finished). Supply a subset of
  `'pause' | 'resume' | 'retry' | 'cancel' | 'remove'`, or `[]` for none. `'remove'` adds a Remove
  button that emits `lr-transfer-clear` with `{ ids: [row.id] }`. Custom `actions` follow built-in
  buttons and emit `lr-transfer-action`. A built-in action listed in `disabledActions` stays visible
  and focusable but ignores activation. The corresponding bulk action skips this row.
  Supply localized `statusText` to replace the status word and `statusVariant` to set its tone.
  `showProgress: false` hides the bar. `showMetrics: false` hides bytes, rate and time remaining.
  Use `indeterminate: true` during final processing for a moving bar with "x of y" and no rate or ETA.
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
  returns the focus target when the focused transfer leaves the queue. Return nothing for the default below.
- `actionsIconOnly: boolean = false` (attribute `actions-icon-only`, reflected) — shows the built-in
  actions of each row as icons; their label stays in the accessible name and the tooltip. A custom action
  has its own `iconOnly`, and the actions for the whole queue keep their text.
- `withPagination: boolean = false` (attribute `with-pagination`, reflected) — replaces Show more with
  page controls. Supply the full queue in `transfers` for the summary, bulk actions and announcements.
- `page: number = 1` — one-based page with `withPagination`, capped at the last page. When the queue or
  `pageSize` changes, the page follows the focused transfer by ID without firing `lr-page-change` or
  calling `focusAfterRemoval`. An explicit page change wins.
- `pageSize: number = 100` (attribute `page-size`) — rows per page or Show more batch, from 1 to 1000.
- `omittedCount: number` (read-only) — how many entries of the last assigned array were left out
  beyond the first 10,000.

Supply byte totals when known. An unknown total makes row and overall progress indeterminate
and hides the row's time estimate. Overall progress sums bytes across the queue. Overall rate sums
active rates. Keep IDs stable across active snapshots to estimate smoothed rates and time remaining.
Both expire after ten seconds, so refresh at least that often, even with unchanged counters.

The list starts with 100 rows by default. When Show more reveals the final batch, focus moves into
it. Put decisions first because only visible rows render their content. The summary, bulk actions
and `transfers` getter cover the first 10,000 entries. Keep your own full array. A notice shows
`omittedCount` even while collapsed.

A non-blank host `aria-label` overrides the localized `transferManagerLabel` ("Transfers").
The initial snapshot and byte updates are silent. The shared light-DOM announcer reads `done`
politely and `error` assertively, including newly added finished rows. It reads `statusText`
when supplied and repeats the announcement if that text changes. Use `announce: true` for polite
announcements of other `status` or `statusText` changes, or `announce: false` to silence the row.

When reordering, move the existing `content-<id>` element to preserve focus on its controls.
When the focused transfer leaves, focus goes to the `focusAfterRemoval` target, next row, previous
row or disclosure (region when embedded), in that order. Only built-in Pause, Resume and Retry
can pass focus to the same action on another row. Otherwise the row takes focus. When only an
action disappears, focus stays on its row or a safe action. Focus never transfers to Cancel,
Remove or a custom action. Focus outside the row stays put.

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
