import { expect, fixture, html } from '@open-wc/testing';
import { SERVER_TEXTAREA_TEXT, withServerTextareaText } from '../../../internal/server-textarea.js';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';

describe('lr-message-feedback SSR textarea serialization', () => {
  it('exposes commentDraft via SERVER_TEXTAREA_TEXT and serializes it into server textarea markup', async () => {
    const el = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback
        rating="down"
        comment="Needs clearer citation"
        .detail=${{ commentable: true }}
      ></lr-message-feedback>
    `);
    await el.updateComplete;
    const provider = el as unknown as { [SERVER_TEXTAREA_TEXT]: () => string };
    expect(typeof provider[SERVER_TEXTAREA_TEXT]).to.equal('function');
    expect(provider[SERVER_TEXTAREA_TEXT]()).to.equal('Needs clearer citation');

    const serialized = withServerTextareaText(
      '<textarea part="comment"></textarea>',
      provider[SERVER_TEXTAREA_TEXT](),
    );
    expect(serialized).to.equal('<textarea part="comment">Needs clearer citation</textarea>');
  });

  it('escapes HTML special characters and leading newlines via withServerTextareaText', async () => {
    const el = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback
        rating="down"
        comment=${'\n</textarea><script>x</script>'}
        .detail=${{ commentable: true }}
      ></lr-message-feedback>
    `);
    await el.updateComplete;
    const provider = el as unknown as { [SERVER_TEXTAREA_TEXT]: () => string };
    const serialized = withServerTextareaText(
      '<textarea part="comment"></textarea>',
      provider[SERVER_TEXTAREA_TEXT](),
    ) as string;
    expect(serialized).to.include('\n\n&lt;/textarea&gt;&lt;script&gt;x&lt;/script&gt;');
  });
});
