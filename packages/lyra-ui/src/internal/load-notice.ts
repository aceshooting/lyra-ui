import { html, type TemplateResult } from 'lit';

/** A live region needs this long between mounting and its first text, or a reader can miss it. */
const LIVE_REGION_SETTLE_MS = 100;

/** Notice of a control whose inner part has no code, with an action that asks for the code again.
 *  Focus moves from the removed action to the part that `loaded` returns. `disabled` is read again
 *  at the click, because a fieldset disables its controls before they update. */
export function renderLoadNotice(
  localize: (key: 'agentQuestionFormLoadFailed' | 'retry') => string,
  retry: () => void,
  loaded: () => { focus(): void } | null | undefined,
  disabled: () => boolean,
): TemplateResult {
  const click = async (event: Event): Promise<void> => {
    if (disabled()) return;
    const button = event.currentTarget as HTMLElement;
    const host = (button.getRootNode() as ShadowRoot).host as HTMLElement & { readonly updateComplete: Promise<unknown> };
    retry();
    // The second update removes the notice after the code has arrived.
    await host.updateComplete;
    await host.updateComplete;
    const { activeElement, body } = host.ownerDocument;
    if (!button.isConnected && (!activeElement || activeElement === body)) loaded()?.focus();
  };
  return html`<div class="load-notice"><p part="load-error">${localize('agentQuestionFormLoadFailed')}</p>
    <button part="load-retry" type="button" ?disabled=${disabled()} @click=${click}>${localize('retry')}</button></div>`;
}

/** Announces the notice once; `current` tells whether the part is still missing. */
export async function announceLoadNotice(host: HTMLElement, message: () => string, current: () => boolean): Promise<void> {
  const { acquireAnnouncementSink } = await import('./announcer.js');
  if (!current()) return;
  const sink = acquireAnnouncementSink('assertive', { document: host.ownerDocument, source: host });
  setTimeout(() => {
    // The message stays readable for its own lifetime; an empty region goes at once.
    if (current() && sink.announce(message())) setTimeout(() => { sink.release(); }, sink.messageTtlMs);
    else sink.release();
  }, LIVE_REGION_SETTLE_MS);
}
