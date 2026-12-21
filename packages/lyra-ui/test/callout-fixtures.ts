import type { LyraCallout } from '../src/components/lr-callout.js';

/** The close control's own native button, one shadow boundary deeper than `[part="close-button"]`
 *  since 16.0.0 composed it from `<lr-icon-button>`. Every painted surface lives here. */
export function closeControl(el: LyraCallout): HTMLButtonElement {
  const host = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  return host.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
}

export async function settleLiveRegion(el: LyraCallout): Promise<void> {
  const view = el.ownerDocument.defaultView;
  if (view) {
    await new Promise<void>((resolve) =>
      view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve())),
    );
  } else {
    await Promise.resolve();
  }
  await el.updateComplete;
}

export async function flushMutations(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}
