import { html } from '@open-wc/testing';

// Returns a real lit-html TemplateResult (not a plain HTML string) -- a plain string
// interpolated via `${...}` in an `html` tagged template renders as escaped text, not parsed
// markup, which would leave `el.children` empty and defeat every index-based assertion below.
export function row(text: string, heightPx = 40) {
  return html`<div style="block-size:${heightPx}px;box-sizing:border-box;">
    ${text}
  </div>`;
}

export function dispatchScrollbarPointerDown(
  scroll: HTMLElement,
  owner: Window = window
): void {
  const rect = scroll.getBoundingClientRect();
  const width = Math.max(100, rect.width);
  Object.defineProperty(scroll, "offsetWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(scroll, "clientWidth", {
    configurable: true,
    value: width - 16,
  });
  scroll.dispatchEvent(
    new owner.PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      button: 0,
      clientX: rect.right - 1,
      clientY: rect.top + 1,
    })
  );
}
