import type { html, nothing, ReactiveControllerHost, TemplateResult } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { backspaceIcon } from '../../../internal/icons.js';
import { KEYPAD_DIGIT_ROWS, renderKeypad } from './keypad.js';
import { buildKeypadCssText } from './keypad.styles.js';
export {
  formatMaskedValue,
  invokeInputAdapter,
  maskPrefixLength,
  parseMaskedValue,
  projectCaretAfterFormat,
} from './input-mask.js';

export interface StagedKeypadRuntime {
  setExclusiveChannel(active: boolean): void;
  announcePolite(message: string): void;
  armDismiss(): void;
  disarmDismiss(): void;
  adopted(): void;
}

export interface InputKeypadRenderOptions {
  readonly label: string;
  readonly disabled: boolean;
  readonly staged: boolean;
  readonly draftActive: boolean;
  readonly output: string;
  readonly backspaceName: string;
  readonly cancelLabel: string;
  readonly applyLabel: string;
  readonly onKey: (key: string) => void;
}

/** Adopts the shared keypad stylesheet onto `root`. */
export function adoptInputKeypadStyles(root: ShadowRoot, focusRingDeclarations: string): void {
  adoptStyles(root, buildKeypadCssText(focusRingDeclarations));
}

/** Renders `<lr-input>`'s on-screen digit keypad and optional staged draft controls. */
export function renderInputKeypad(
  options: InputKeypadRenderOptions,
  tpl: typeof html,
  empty: typeof nothing,
): TemplateResult {
  return renderKeypad(
    {
      label: options.label,
      keys: [
        ...[...KEYPAD_DIGIT_ROWS, '0'].map((key) => ({ key, text: key })),
        { key: 'backspace', text: backspaceIcon(), name: options.backspaceName },
      ],
      disabled: options.disabled,
      onKey: options.onKey,
      ...(options.staged
        ? {
            output: options.output,
            actions: [
              { key: 'cancel', text: options.cancelLabel, disabled: !options.draftActive },
              { key: 'apply', text: options.applyLabel, disabled: !options.draftActive },
            ],
          }
        : {}),
    },
    tpl,
    empty,
  );
}

/**
 * Lazily loaded keypad rendering, styles, announcer and outside-pointer dismiss runtime for
 * `<lr-input keypad>`, keeping ordinary text inputs free of keypad UI, style-adoption,
 * announcement-sink and document-pointer code.
 */
export class StagedKeypadController implements StagedKeypadRuntime {
  private readonly host: HTMLElement & ReactiveControllerHost;
  private readonly announcements: AnnouncementSinkController;
  private readonly pointer: DocumentPointerListener;

  constructor(host: HTMLElement & ReactiveControllerHost, onOutsidePointer: () => void) {
    this.host = host;
    this.announcements = new AnnouncementSinkController(host);
    this.pointer = new DocumentPointerListener(host, (event) => {
      if (!event.composedPath().includes(host)) onOutsidePointer();
    });
  }

  setExclusiveChannel(active: boolean): void {
    this.announcements.setExclusiveChannel(active ? 'polite' : undefined);
  }

  announcePolite(message: string): void {
    this.announcements.announcePolite(message);
  }

  armDismiss(): void {
    if (this.host.isConnected) this.pointer.bind();
  }

  disarmDismiss(): void {
    this.pointer.unbind();
  }

  adopted(): void {
    this.announcements.adopted();
  }
}
