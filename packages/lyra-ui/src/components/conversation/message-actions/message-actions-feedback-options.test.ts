import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-message-actions.js';
import type { LyraMessageActions } from './message-actions.class.js';

const feedback = (el: LyraMessageActions) => el.shadowRoot!.querySelector('lr-message-feedback')!;

describe('lr-message-actions built-in feedback options', () => {
  it('leaves the built-in feedback at its own defaults when unset', async () => {
    const el = await fixture<LyraMessageActions>(html`<lr-message-actions .controls=${['feedback']}></lr-message-actions>`);
    const built = feedback(el);
    const plain = document.createElement('lr-message-feedback');
    for (const name of ['commentHint', 'withCount', 'maxCommentLength', 'errorText', 'immediateRating', 'keepComment', 'withClose', 'detailByRating'] as const) {
      expect(built[name], name).to.equal(plain[name]);
    }
  });

  it('forwards every option to the built-in feedback', async () => {
    const el = await fixture<LyraMessageActions>(html`<lr-message-actions
      .controls=${['feedback']}
      .feedbackDetailByRating=${{ up: { commentable: true } }}
      feedback-immediate-rating feedback-keep-comment feedback-with-close feedback-with-count
      feedback-comment-hint="No personal data" feedback-max-comment-length="40" feedback-error-text="Not saved"
    ></lr-message-actions>`);
    const built = feedback(el);
    await built.updateComplete;
    expect([built.immediateRating, built.keepComment, built.withClose, built.withCount]).to.deep.equal([true, true, true, true]);
    expect([built.commentHint, built.maxCommentLength, built.errorText]).to.deep.equal(['No personal data', 40, 'Not saved']);
    const stages: (string | undefined)[] = [];
    el.addEventListener('lr-feedback-submit-request', (event) => stages.push(event.detail.stage));
    const part = (name: string) => built.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
    part('up-button').click();
    await built.updateComplete;
    expect(part('comment').getAttribute('maxlength')).to.equal('40');
    expect(part('comment-hint').textContent).to.contain('No personal data');
    part('submit-button').click();
    expect(stages).to.deep.equal(['rating', 'details']);
    el.setAttribute('feedback-max-comment-length', '');
    await el.updateComplete;
    expect(built.maxCommentLength).to.equal(undefined);
  });
});
