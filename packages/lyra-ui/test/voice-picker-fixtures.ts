import type { LyraVoicePicker } from '../src/components/lr-voice-picker.js';

export const CATALOG = ['alloy', 'verse'];

export function trigger(el: LyraVoicePicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}

export function input(el: LyraVoicePicker): HTMLInputElement {
  return el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
}

export function rows(el: LyraVoicePicker): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('[part="option"]');
}

export function previewButton(el: LyraVoicePicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="preview-button"]') as HTMLButtonElement;
}

export function listbox(el: LyraVoicePicker): HTMLElement {
  return el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
}

export function syntheticRow(el: LyraVoicePicker): HTMLElement {
  const row = Array.from(rows(el)).find((candidate) => candidate.hasAttribute('data-synthetic'));
  if (!row) throw new Error('Expected a synthetic stale-value row.');
  return row;
}

// Not every engine ships CustomStateSet, and `:state()` landed after it in some of them -- these
// guards are why the shared form-associated suite has the same pair, and a test without them fails
// on WebKit rather than reporting an unsupported feature.
export const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();

export const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

export class DisabledProbe extends HTMLElement {
  static formAssociated = true;
  onDisabled?: () => void;
  formDisabledCallback(disabled: boolean): void {
    if (disabled) this.onDisabled?.();
  }
}
