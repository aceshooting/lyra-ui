import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-icon.js';
import '../../lr-transfer-manager.js';
import type {
  LyraTransfer,
  LyraTransferActionDetail,
  LyraTransferManager,
  LyraTransferStatus,
} from '../../lr-transfer-manager.js';

const meta: Meta = {
  title: 'Utility/Transfer Manager',
  component: 'lr-transfer-manager',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const archive: LyraTransfer = {
  id: 'photos',
  name: 'Travel photos.zip',
  status: 'active',
  bytesDone: 18_000_000,
  bytesTotal: 72_000_000,
};
const credits: LyraTransfer = {
  id: 'credits', name: 'Photo credits.txt', status: 'done', bytesDone: 8_400, bytesTotal: 8_400,
};
const files: readonly LyraTransfer[] = [
  { id: 'cover', name: 'Cover photo.jpg', status: 'paused', bytesDone: 1_200_000, bytesTotal: 3_600_000 },
  { id: 'notes', name: 'Trip notes.pdf', detail: 'The connection closed before the download started.',
    status: 'error', bytesDone: 0, bytesTotal: 740_000 },
  credits,
];

const nextStatus = new Map<string, LyraTransferStatus>([
  ['lr-transfer-pause', 'paused'],
  ['lr-transfer-resume', 'active'],
  ['lr-transfer-cancel', 'cancelled'],
  ['lr-transfer-retry', 'queued'],
]);

function updateQueue(event: CustomEvent<LyraTransferActionDetail>): void {
  const manager = event.currentTarget as LyraTransferManager;
  const ids = new Set(event.detail.ids);
  if (event.type === 'lr-transfer-clear') {
    manager.transfers = manager.transfers.filter(transfer => !ids.has(transfer.id));
    return;
  }
  const status = nextStatus.get(event.type);
  if (!status) return;
  manager.transfers = manager.transfers.map(transfer =>
    ids.has(transfer.id)
      ? { ...transfer, status, bytesDone: status === 'queued' ? 0 : transfer.bytesDone,
        detail: status === 'queued' ? undefined : transfer.detail }
      : transfer,
  );
}

function simulateTransfer(event: Event): void {
  const trigger = event.currentTarget as HTMLButtonElement;
  const manager = trigger.nextElementSibling as LyraTransferManager;
  trigger.disabled = true;
  const timer = window.setInterval(() => {
    if (!manager.isConnected || !manager.transfers.some(transfer => transfer.status === 'active')) {
      window.clearInterval(timer);
      trigger.disabled = false;
      return;
    }
    manager.transfers = manager.transfers.map(transfer => {
      if (transfer.status !== 'active' || transfer.bytesTotal === undefined) return transfer;
      const bytesDone = Math.min(transfer.bytesDone + 2_000_000, transfer.bytesTotal);
      return { ...transfer, bytesDone, status: bytesDone === transfer.bytesTotal ? 'done' : 'active' };
    });
  }, 500);
}

export const Default: Story = {
  render: () => html`
    <header>
      <lr-transfer-manager
        .transfers=${[archive, ...files]}
        @lr-transfer-pause=${updateQueue}
        @lr-transfer-resume=${updateQueue}
        @lr-transfer-cancel=${updateQueue}
        @lr-transfer-retry=${updateQueue}
        @lr-transfer-clear=${updateQueue}
      ></lr-transfer-manager>
    </header>
  `,
};

export const LiveArchiveQueue: Story = {
  render: () => html`
    <button type="button" @click=${simulateTransfer}>Simulate transfer progress</button>
    <lr-transfer-manager
      .transfers=${[archive, ...files]}
      @lr-transfer-pause=${updateQueue}
      @lr-transfer-resume=${updateQueue}
      @lr-transfer-cancel=${updateQueue}
      @lr-transfer-retry=${updateQueue}
      @lr-transfer-clear=${updateQueue}
    ></lr-transfer-manager>
  `,
};

export const Floating: Story = {
  render: () => html`
    <div style="transform: translateZ(0); min-block-size: var(--lr-size-16rem); max-inline-size: var(--lr-size-20rem);">
      <lr-transfer-manager
        placement="floating"
        collapsed
        .transfers=${[{ ...archive, bytesTotal: undefined }, ...files]}
        @lr-transfer-pause=${updateQueue}
        @lr-transfer-resume=${updateQueue}
        @lr-transfer-cancel=${updateQueue}
        @lr-transfer-retry=${updateQueue}
        @lr-transfer-clear=${updateQueue}
      ></lr-transfer-manager>
    </div>
  `,
};

const folder: readonly LyraTransfer[] = [
  { id: 'scan', name: 'Scan 12.pdf', status: 'paused', statusText: 'Needs a type', statusVariant: 'warning',
    bytesDone: 740_000, bytesTotal: 740_000, showProgress: false, allowedActions: ['cancel'] },
  { id: 'tool', name: 'setup.exe', status: 'error', statusText: 'Wrong type', statusVariant: 'danger',
    bytesDone: 0, bytesTotal: 9_000_000, showProgress: false, showMetrics: false, allowedActions: ['remove'],
    actions: [{ id: 'help', label: 'Allowed types', iconName: 'external-link', iconOnly: true }] },
  { id: 'cover', name: 'Cover photo.jpg', status: 'active', statusText: 'Checking', indeterminate: true,
    bytesDone: 3_600_000, bytesTotal: 3_600_000, disabledActions: ['pause', 'cancel'] },
];

const uploads: readonly LyraTransfer[] = Array.from({ length: 48 }, (_, index) => ({
  id: `upload-${index}`, name: `Photo ${index + 1}.jpg`, status: index < 3 ? 'active' : 'queued',
  bytesDone: index < 3 ? 900_000 : 0, bytesTotal: 3_600_000, announce: true,
}));

/** One page of rows at a time, icon buttons, an icon for the first file, and announced pauses. */
export const PagesAndIcons: Story = {
  render: () => html`
    <lr-transfer-manager
      with-pagination
      page-size="5"
      actions-icon-only
      .transfers=${uploads}
      @lr-transfer-pause=${updateQueue}
      @lr-transfer-resume=${updateQueue}
      @lr-transfer-cancel=${updateQueue}
      @lr-transfer-retry=${updateQueue}
      @lr-transfer-clear=${updateQueue}
    >
      <lr-icon slot="icon-upload-0" name="file"></lr-icon>
    </lr-transfer-manager>
  `,
};

/** Tab to the checkbox under Photo 2 and press Space. The file moves between pages as the
 *  finished transfer leaves and returns. Press Space again without moving focus. */
export const FollowFocusedTransfer: Story = {
  render: () => html`
    <lr-transfer-manager
      embedded with-pagination page="2" page-size="2"
      .transfers=${[credits, ...uploads.slice(0, 4)]}
      @change=${(event: Event) => {
        const manager = event.currentTarget as LyraTransferManager;
        const include = (event.target as HTMLInputElement).checked;
        manager.transfers = include ? [credits, ...manager.transfers] : manager.transfers.filter(row => row.id !== credits.id);
      }}
      @lr-transfer-pause=${updateQueue}
      @lr-transfer-resume=${updateQueue}
      @lr-transfer-cancel=${updateQueue}
      @lr-transfer-retry=${updateQueue}
    >
      <label slot="content-upload-1"><input type="checkbox" checked> Include finished transfer</label>
    </lr-transfer-manager>
  `,
};

export const EmbeddedInForm: Story = {
  render: () => html`
    <form @submit=${(event: SubmitEvent) => event.preventDefault()}>
      <lr-transfer-manager
        embedded
        .transfers=${folder}
        @lr-transfer-cancel=${updateQueue}
        @lr-transfer-clear=${updateQueue}
      >
        <label slot="content-scan">Document type <input name="scan-type" required /></label>
      </lr-transfer-manager>
      <button type="submit">Continue</button>
    </form>
  `,
};
