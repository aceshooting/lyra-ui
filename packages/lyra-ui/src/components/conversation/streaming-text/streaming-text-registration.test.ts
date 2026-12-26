import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-streaming-text.js';
import type { LyraStreamingText } from './streaming-text.class.js';
import { fetchedModule } from '../../../../test/resource-entries.js';

describe('lr-streaming-text lazy markdown registration', () => {
  it('avoids loading lr-markdown for plain-only streaming and upgrades on auto-mode Markdown transition', async () => {
    const plain = await fixture<LyraStreamingText>(
      html`<lr-streaming-text content-mode="plain" .content=${'# Not markdown in plain mode'}></lr-streaming-text>`,
    );
    expect(customElements.get('lr-markdown')).to.equal(undefined);
    expect(fetchedModule('/markdown/markdown.class.ts', { control: '/lr-streaming-text.ts' })).to.equal(false);
    expect(plain.shadowRoot!.querySelector('.plain')?.textContent).to.include('# Not markdown');

    const auto = await fixture<LyraStreamingText>(
      html`<lr-streaming-text streaming .content=${'Plain prose without formatting.'}></lr-streaming-text>`,
    );
    expect(customElements.get('lr-markdown')).to.equal(undefined);

    auto.content = '# Heading\n\nNow with **bold** syntax.';
    auto.streaming = false;
    await auto.updateComplete;
    expect(customElements.get('lr-markdown')).to.not.equal(undefined);
    expect(auto.shadowRoot!.querySelector('lr-markdown')?.matches(':defined')).to.equal(true);
  });
});
