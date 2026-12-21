
export class ChipLabelForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const chip = this.ownerDocument.createElement('lr-chip');
    chip.setAttribute('removable', '');
    chip.append(this.ownerDocument.createElement('slot'));
    root.append(chip);
  }
}

/** Resolves a `--lr-*` token to the concrete computed string `getComputedStyle` reports for a
 *  rendered element, via a throwaway probe in the chip's own light DOM (custom properties inherit
 *  into slotted children, so the probe sees the identical cascade the shadow tree does). Reading
 *  the custom property directly reports its substituted token text (`0.375rem`), never the used
 *  value the matching layout property reports (`6px`). */
export function resolved(host: HTMLElement, property: string, token: string): string {
  const probe = document.createElement('span');
  probe.style.setProperty(property, `var(${token})`);
  host.append(probe);
  const value = getComputedStyle(probe).getPropertyValue(property);
  probe.remove();
  return value;
}
