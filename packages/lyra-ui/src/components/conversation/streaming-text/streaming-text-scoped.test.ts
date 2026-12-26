import { expect, waitUntil } from '@open-wc/testing';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraMarkdown } from '../markdown/markdown.class.js';
import { LyraStreamingText } from './streaming-text.class.js';

it('shows no source text beside Markdown that only a scoped registry defines', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-streaming-text': LyraStreamingText, 'lr-markdown': LyraMarkdown });
  expect(customElements.get('lr-markdown') === undefined).to.equal(true);
  const el = scope.createElement('lr-streaming-text') as LyraStreamingText;
  try {
    el.contentMode = 'markdown';
    el.content = 'A **bold** answer';
    document.body.append(el);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-markdown')?.shadowRoot?.querySelector('strong'), 'Markdown renders');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('.plain').length).to.equal(0);
  } finally { el.remove(); }
});
