import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';
import { ownFeedbackDetail, projectFeedbackDetail } from './feedback-detail-projection.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

describe('feedback toolbar ownership', () => {
  it('lets a provider be queried before its first render without creating a focusable action', () => {
    const element = document.createElement('lr-message-feedback') as LyraMessageFeedback;
    const actions = element.getToolbarActions();
    expect(actions.map(action => action.id)).to.deep.equal(['up', 'down']);
    for (const action of actions) {
      expect(action.disabled).to.equal(true);
      action.setTabIndex(-1);
      expect(action.matchesEventPath([])).to.equal(false);
      action.releaseTabIndex?.();
    }
  });

  it('preserves a consumer tabindex edit through subsequent toolbar updates and releases', async () => {
    const element = await fixture<LyraMessageFeedback>(html`<lr-message-feedback></lr-message-feedback>`);
    const button = element.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!;
    const action = element.getToolbarActions()[0]!;
    action.setTabIndex(-1);
    button.setAttribute('tabindex', '3');
    action.setTabIndex(0);
    expect(button.tabIndex).to.equal(3);
    action.setTabIndex(-1);
    expect(button.tabIndex).to.equal(3);
    action.releaseTabIndex?.();
    expect(button.tabIndex).to.equal(3);
  });

  it('drops an uninspectable detail collection without rendering a partial editor', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-message-feedback', 'detail'));
    const reasons = new Proxy([], { getOwnPropertyDescriptor() { throw new Error('opaque collection'); } });
    for (const commentable of [false, true]) {
      const element = await fixture<LyraMessageFeedback>(html`<lr-message-feedback
        rating="down" .detail=${{ reasons, commentable }}
      ></lr-message-feedback>`);
      expect(element.shadowRoot!.querySelectorAll('lr-chip').length).to.equal(0);
      expect(element.shadowRoot!.querySelectorAll('[part="comment"]').length).to.equal(0);
    }
  });

  it('forwards an explicitly enabled native autocorrect attribute to its comment editor', async () => {
    const element = await fixture<LyraMessageFeedback>(html`<lr-message-feedback
      rating="down" autocorrect="on" .detail=${{ commentable: true }}
    ></lr-message-feedback>`);
    expect(element.shadowRoot!.querySelector('[part="comment"]')!.getAttribute('autocorrect')).to.equal('on');
  });
});

it('drops an open-panel clear when its feedback change immediately disables persistence', async () => {
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>`);
  const down = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!;
  down.click();
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;
  expect(panel.hasAttribute('data-open')).to.equal(true);
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-feedback-submit-request', () => { requests++; });
  el.addEventListener('lr-feedback-change', () => { changes++; el.disabled = true; }, { once: true });
  down.click();
  await el.updateComplete;
  expect(changes).to.equal(1);
  expect(el.rating).to.equal(null);
  expect(el.pending).to.equal(false);
  expect(panel.hasAttribute('data-open')).to.equal(false);
  expect(requests).to.equal(0);
});

it('offers no reasons for a detail that is not a readable record', () => {
  const unreadableLength = new Proxy([{ id: 'a', label: 'A' }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new TypeError('denied');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  for (const detail of [null, 'reasons', { reasons: unreadableLength, commentable: true }, ownFeedbackDetail({ up: null }, 'up')]) {
    const projected = projectFeedbackDetail(detail);
    expect(projected.reasons.length).to.equal(0);
    expect(projected.commentable).to.equal(typeof detail === 'object' && detail !== null);
  }
});
