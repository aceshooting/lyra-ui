import { LyraTransferManager } from '../src/components/lr-transfer-manager.js';
import type { LyraTransferAction } from '../src/lyra.js';

// Existing action consumers can still handle every action in an exhaustive map.
export const actionLabels: Record<LyraTransferAction, string> = {
  pause: 'Pause',
  resume: 'Resume',
  cancel: 'Cancel',
  retry: 'Retry',
};

// Subclasses can still provide the original protected static event configuration.
export class TransferManager extends LyraTransferManager {
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-transfer-pause': ['ids'],
    'lr-transfer-resume': ['ids'],
    'lr-transfer-cancel': ['ids'],
    'lr-transfer-retry': ['ids'],
  });
}
