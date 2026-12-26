import type { html, nothing, ReactiveControllerHost, TemplateResult } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { KEYPAD_BACKSPACE_GLYPH, KEYPAD_DIGIT_ROWS, renderKeypad } from './keypad.js';
import { keypadCssText } from './keypad.styles.js';
export {
  formatMaskedValue,
  invokeInputAdapter,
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
export function adoptInputKeypadStyles(root: ShadowRoot): void {
  adoptStyles(root, keypadCssText);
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
        { key: 'backspace', text: KEYPAD_BACKSPACE_GLYPH, name: options.backspaceName },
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
