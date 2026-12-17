import type { LyraModelSelect } from '../src/components/lr-model-select.js';

export const CATALOG = ["llama3.1", "mistral", "qwen2.5-coder"];

export const OBJECT_CATALOG = [
  { id: "gpt-4.1", label: "GPT-4.1" },
  { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
];

export function trigger(el: LyraModelSelect): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}

export function input(el: LyraModelSelect): HTMLInputElement {
  return el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
}

export function rows(el: LyraModelSelect): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('[part="option"]');
}

// Not every engine ships CustomStateSet, and `:state()` landed after it in some of them -- these
// guards are why the shared form-associated suite has the same pair, and a test without them fails
// on WebKit rather than reporting an unsupported feature.
export const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === "function";
  } catch {
    return false;
  }
})();

export const supportsStateSelector = (() => {
  try {
    document.createElement("div").matches(":state(x)");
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
