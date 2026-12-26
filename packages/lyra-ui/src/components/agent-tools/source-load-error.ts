import { html, type TemplateResult } from 'lit';

/** The notice in place of a `treeSource` view whose code could not be loaded. It stays until the
 *  view replaces it, so a retry never removes the button that has focus. */
export function sourceLoadError(message: string, retryLabel: string, retry: () => void): TemplateResult {
  return html`<div part="source-error">${message}<button part="source-toggle" type="button" @click=${retry}>${retryLabel}</button></div>`;
}
