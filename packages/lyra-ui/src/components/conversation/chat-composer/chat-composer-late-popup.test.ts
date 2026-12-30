import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-chat-composer.js';
import type { LyraChatComposer } from '../../lr-chat-composer.js';

// Alone in its file: the code of the popup must not be loaded yet.
it('does not open its popup late after it was disabled meanwhile', async () => {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer lang="en" actions-layout="below" toolbar-overflow="collapse"
    style="display: block; inline-size: 200px">${['One', 'Two', 'Three'].map((label) =>
      html`<button slot="toolbar" style="inline-size: 110px">${label}</button>`)}</lr-chat-composer>`);
  for (let frame = 0; frame < 4; frame++) await nextFrame();
  const more = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar-overflow-button"]')!;
  const expanded: (string | null)[] = [];
  const observer = new MutationObserver(() => expanded.push(more.getAttribute('aria-expanded')));
  observer.observe(more, { attributeFilter: ['aria-expanded'] });
  more.click();
  el.disabled = true;
  await el.updateComplete;
  el.disabled = false;
  await import('../../../internal/nonmodal-popup.js');
  for (let frame = 0; frame < 4; frame++) await nextFrame();
  expect(expanded, 'opened unasked').to.deep.equal([]);
  more.click();
  for (let frame = 0; frame < 4; frame++) await nextFrame();
  expect(expanded, 'opens when asked again').to.deep.equal(['true']);
  observer.disconnect();
});
