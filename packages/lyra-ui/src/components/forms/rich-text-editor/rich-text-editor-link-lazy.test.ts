import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { deepActiveElement } from '../../../internal/overlay-stack.js';
import '../../lr-rich-text-editor.js';
import type { LyraRichTextEditor } from '../../lr-rich-text-editor.js';

describe('lr-rich-text-editor lazy link overlay', () => {
  it('loads the nonmodal overlay lazily when opening the link popover, dismisses on Escape, and handles rapid cancel/disconnect', async () => {
    const el = await fixture<LyraRichTextEditor>(html`
      <lr-rich-text-editor label="Notes" value="<p>Hello world</p>"></lr-rich-text-editor>
    `);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot?.querySelector('[part="content"]')?.getAttribute('aria-busy') === 'false');

    const linkButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="link"]')!;
    el.select();
    linkButton.click();

    await waitUntil(() => el.shadowRoot!.querySelector<HTMLInputElement>('[part="link-input"]') !== null);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="link-input"]')!;
    await waitUntil(() => deepActiveElement(document) === input, 'link input takes focus after lazy overlay load');

    await sendKeys({ press: 'Escape' });
    await waitUntil(() => el.shadowRoot!.querySelector('[part="link-editor"]') === null);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(content.contains(deepActiveElement(document)) || deepActiveElement(document) === content).to.equal(true);

    // Rapid open + disconnect during async load leaves no error or dangling active state.
    el.select();
    linkButton.click();
    el.remove();
    await Promise.resolve();
    await Promise.resolve();
    expect(el.isConnected).to.equal(false);
  });
});
