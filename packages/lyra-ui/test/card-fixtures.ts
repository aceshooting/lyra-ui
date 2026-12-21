import type { LyraCard } from "../src/components/lr-card.js";

export function base(el: LyraCard): HTMLElement {
  return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
}
