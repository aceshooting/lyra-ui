import type { ReactiveControllerHost } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';

export interface StagedKeypadRuntime {
  setExclusiveChannel(active: boolean): void;
  announcePolite(message: string): void;
  armDismiss(): void;
  disarmDismiss(): void;
  adopted(): void;
}

/**
 * Lazily loaded announcer and outside-pointer dismiss runtime for `<lr-input keypad-commit="staged">`,
 * keeping ordinary text inputs free of announcement-sink and document-pointer code.
 */
export function createStagedKeypadRuntime(
  host: HTMLElement & ReactiveControllerHost,
  onOutsidePointer: () => void,
): StagedKeypadRuntime {
  const announcements = new AnnouncementSinkController(host);
  const pointer = new DocumentPointerListener(host, (event) => {
    if (!event.composedPath().includes(host)) onOutsidePointer();
  });
  return {
    setExclusiveChannel(active: boolean): void {
      announcements.setExclusiveChannel(active ? 'polite' : undefined);
    },
    announcePolite(message: string): void {
      announcements.announcePolite(message);
    },
    armDismiss(): void {
      if (host.isConnected) pointer.bind();
    },
    disarmDismiss(): void {
      pointer.unbind();
    },
    adopted(): void {
      announcements.adopted();
    },
  };
}
