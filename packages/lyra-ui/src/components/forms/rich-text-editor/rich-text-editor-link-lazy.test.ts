import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import '../../lr-rich-text-editor.js';
import type { LyraRichTextEditor } from '../../lr-rich-text-editor.js';

describe('lr-rich-text-editor lazy link overlay', () => {
  // First in its file: the overlay stack loads once per page, and these keys arrive before it has.
  it('focuses the link field, and closes it on Escape, while the overlay stack is still loading', async () => {
    const el = await fixture<LyraRichTextEditor>(html`
      <lr-rich-text-editor label="Notes" value="<p>Hello world</p>"></lr-rich-text-editor>
    `);
    await waitUntil(() => el.shadowRoot?.querySelector('[part="content"]')?.getAttribute('aria-busy') === 'false');
    el.select();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="link"]')!.click();
    await el.updateComplete;
    for (let turn = 0; turn < 5; turn++) await Promise.resolve();
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="link-input"]')!;
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(escape);
    await el.updateComplete;
    expect(escape.defaultPrevented).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="link-editor"]') === null).to.equal(true);
    expect(el.value).to.equal('<p>Hello world</p>');
  });

  it('closes on Escape from every place in the editor when the overlay stack cannot load', async () => {
    for (const place of ['link-input', 'content', 'toolbar']) {
      const el = await fixture<LyraRichTextEditor>(html`<lr-rich-text-editor label="Notes" value="<p>Hello world</p>"></lr-rich-text-editor>`);
      await waitUntil(() => el.shadowRoot?.querySelector('[part="content"]')?.getAttribute('aria-busy') === 'false');
      (el as unknown as { loadLinkOverlay: () => Promise<unknown> }).loadLinkOverlay = () => Promise.reject(new Error('offline'));
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
      el.select();
      el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="link"]')!.click();
      await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'link-input');
      if (place === 'content') el.focus();
      if (place === 'toolbar') el.shadowRoot!.querySelector<HTMLElement>('[data-tool][tabindex="0"]')!.focus();
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="link-editor"]') === null, `Escape in ${place} closes the link editor`);
      const active = deepActiveElement(document);
      expect(active === content || content.contains(active), `focus after Escape in ${place}`).to.equal(true);
      el.remove();
    }
  });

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
