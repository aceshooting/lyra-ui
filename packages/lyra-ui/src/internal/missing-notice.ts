import { css, html, nothing, type TemplateResult } from 'lit';
import { hasMissingLazyChildren } from './lazy-children.js';

/** Visible message of a composite whose inner element has no code. It is apart from
 *  `renderLoadNotice()`, so a composite does not carry the action and focus code of that notice. */
export const missingNoticeStyles = css`
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
`;

/** For a host that calls `ensureLazyChildren()` with `notice`. The shared loader announces the same
 *  text and asks for the code again at each update of the host; the message goes once it arrived. */
export function renderMissingNotice(host: object): TemplateResult | typeof nothing {
  return hasMissingLazyChildren(host)
    ? html`<p part="load-error">${(host as { localize(key: string): string }).localize('agentQuestionFormLoadFailed')}</p>`
    : nothing;
}
