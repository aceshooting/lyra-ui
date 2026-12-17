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

export const OBJECT_CATALOG = [
  {
    id: 'aria',
    label: 'Aria',
    language: 'en-US',
    description: 'Warm, narrative',
    previewUrl: 'https://example.test/aria.mp3',
  },
  { id: 'sage', label: 'Sage', language: 'en-GB' },
];

export const SILENT_AUDIO_DATA_URL =
  'data:audio/wav;base64,UklGRiUAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQEAAACA';

export const PREVIEW_CATALOG = [
  { ...OBJECT_CATALOG[0]!, previewUrl: SILENT_AUDIO_DATA_URL },
  OBJECT_CATALOG[1]!,
  {
    id: 'nova',
    label: 'Nova',
    previewUrl: SILENT_AUDIO_DATA_URL,
  },
];

/**
 * Stubs `HTMLMediaElement.play()` for the duration of a test so internal-preview playback timing is
 * deterministic instead of racing a real (always-unreachable, since `example.test` never resolves)
 * network load -- returns a restore function that must be called (e.g. from a `finally`) to put the
 * original back before the next test.
 */
export function stubMediaPlay(impl: () => Promise<void>): () => void {
  const proto = HTMLMediaElement.prototype;
  const original = proto.play;
  proto.play = impl;
  return () => {
    proto.play = original;
  };
}
