import { activeFocusFromHost, safeDeepActiveElement } from '../../../internal/active-element.js';
import {
  clipboardWriteFailure,
  clipboardWriteSuccess,
  writeClipboardText,
  type LyraClipboardWriteOutcome,
} from '../../../internal/clipboard.js';
import { copyOutcome, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import type { GridHost, GridServices } from './data-grid-projection.js';

export type DirectClipboardAttempt =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: unknown };

export interface ClipboardCopyContext<Row> {
  readonly host: GridHost<Row>;
  readonly services: GridServices<Row>;
  readonly isMounting: () => boolean;
  readonly announce: (message: string) => void;
}

/** Completes an asynchronous clipboard write with legacy textarea fallback and accessible feedback. */
export async function finalizeClipboardCopy<Row>(
  context: ClipboardCopyContext<Row>,
  text: string,
  owner: Window | null,
  directAttempt: Promise<DirectClipboardAttempt> | undefined,
  current: () => boolean,
): Promise<boolean> {
  let outcome: LyraClipboardWriteOutcome;
  if (directAttempt) {
    const settled = await directAttempt;
    outcome = settled.ok
      ? clipboardWriteSuccess(text)
      : clipboardWriteFailure(text, settled.error);
  } else {
    outcome = await writeClipboardText(owner, text);
  }
  if (!outcome.ok && current()) {
    outcome = legacyTextareaCopy(context.host, text, outcome);
  }
  reportCopyOutcome(
    {
      emit: (_name, detail) => {
        if (detail?.ok) context.services.emit('lr-copy', detail);
        else if (detail) context.services.emit('lr-copy-error', detail);
      },
      announce: (ok) => {
        if (!context.isMounting()) {
          context.announce(context.services.localize(ok ? 'copied' : 'copyFailed'));
        }
      },
    },
    outcome,
    current,
  );
  return outcome.ok && current();
}

function legacyTextareaCopy(
  host: HTMLElement,
  text: string,
  fallbackOutcome: LyraClipboardWriteOutcome,
): LyraClipboardWriteOutcome {
  const { ownerDocument } = host;
  if (!ownerDocument.body) return fallbackOutcome;
  // The temporary clipboard field takes focus. Restore the original target after removal.
  const previous = activeFocusFromHost(host, safeDeepActiveElement);
  const textarea = ownerDocument.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  ownerDocument.body.append(textarea);
  try {
    textarea.select();
    if (ownerDocument.execCommand?.('copy')) return copyOutcome('success', { text });
  } catch {
    // A throwing legacy command is one more failed copy, reported through `fallbackOutcome`.
  } finally {
    textarea.remove();
    if (previous && previous !== ownerDocument.body && previous.isConnected && 'focus' in previous) {
      (previous as HTMLElement).focus({ preventScroll: true });
    }
  }
  return fallbackOutcome;
}
