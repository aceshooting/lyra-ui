// Feedback that is saved at once and completed or changed later.
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback, LyraMessageFeedbackEventMap } from './message-feedback.class.js';

type SubmitDetail = LyraMessageFeedbackEventMap['lr-feedback-submit-request']['detail'];

const shared = { id: 'shared', label: 'Shared' };
const detail = { reasons: [shared, { id: 'wrong', label: 'Wrong' }], commentable: true };
const byRating = {
  up: { reasons: [shared, { id: 'clear', label: 'Clear' }], commentable: true },
  down: { reasons: [shared, { id: 'wrong', label: 'Wrong' }], commentable: true },
};

const query = <T extends HTMLElement = HTMLButtonElement>(el: LyraMessageFeedback, name: string): T =>
  el.shadowRoot!.querySelector<T>(`[part="${name}"]`)!;
const open = (el: LyraMessageFeedback): boolean => query(el, 'panel').hasAttribute('data-open');
const labels = (el: LyraMessageFeedback): string[] =>
  [...el.shadowRoot!.querySelectorAll('lr-chip')].map((chip) => chip.textContent!.trim());
const selected = (el: LyraMessageFeedback): string[] =>
  [...el.shadowRoot!.querySelectorAll('lr-chip')].filter((chip) => chip.selected).map((chip) => chip.textContent!.trim());

async function press(el: LyraMessageFeedback, name: string): Promise<void> {
  query(el, name).click();
  await el.updateComplete;
}
async function choose(el: LyraMessageFeedback, label: string): Promise<void> {
  const chip = [...el.shadowRoot!.querySelectorAll('lr-chip')].find((item) => item.textContent!.trim() === label)!;
  await chip.updateComplete;
  chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
  await el.updateComplete;
}
async function type(el: LyraMessageFeedback, value: string): Promise<void> {
  const field = query<HTMLTextAreaElement>(el, 'comment');
  field.value = value;
  field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await el.updateComplete;
}
function submissions(el: LyraMessageFeedback, hold = false): SubmitDetail[] {
  const seen: SubmitDetail[] = [];
  el.addEventListener('lr-feedback-submit-request', (event) => {
    if (hold) event.preventDefault();
    seen.push(event.detail);
  });
  return seen;
}

describe('feedback saved at once and completed later', () => {
  it('waits for the panel, sends no stage, clears the draft and shows no Close by default', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback detail-for="both" .detail=${detail}></lr-message-feedback>`);
    const seen = submissions(el);
    await press(el, 'down-button');
    expect(seen.length).to.equal(0);
    expect(query(el, 'close-button') === null).to.equal(true);
    await choose(el, 'Shared');
    await type(el, 'Draft');
    await press(el, 'up-button');
    expect(selected(el)).to.deep.equal([]);
    expect(query<HTMLTextAreaElement>(el, 'comment').value).to.equal('');
    await press(el, 'submit-button');
    expect(Object.hasOwn(seen[0]!, 'stage')).to.equal(false);
  });

  it('submits the rating at once and the details as a later update with immediate-rating', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback immediate-rating .detail=${detail}></lr-message-feedback>`);
    const seen = submissions(el);
    await press(el, 'down-button');
    expect(open(el)).to.equal(true);
    expect(el.pending).to.equal(false);
    await choose(el, 'Wrong');
    await type(el, 'Why');
    await press(el, 'submit-button');
    expect(open(el)).to.equal(false);
    await press(el, 'up-button');
    expect(seen.map(({ stage, rating, reasonIds, comment }) => ({ stage, rating, reasonIds, comment }))).to.deep.equal([
      { stage: 'rating', rating: 'down', reasonIds: [], comment: '' },
      { stage: 'details', rating: 'down', reasonIds: ['wrong'], comment: 'Why' },
      { stage: 'rating', rating: 'up', reasonIds: [], comment: '' },
    ]);
    expect(new Set(seen.map(({ submissionId }) => submissionId)).size).to.equal(3);
  });

  it('keeps the panel open when a held rating is saved and undoes the rating when it fails', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback immediate-rating .detail=${detail}></lr-message-feedback>`);
    const seen = submissions(el, true);
    await press(el, 'down-button');
    expect(el.pending).to.equal(true);
    expect(query(el, 'panel').getAttribute('aria-busy')).to.equal('true');
    expect(el.finalizePendingSubmit(seen[0]!.submissionId)).to.equal(true);
    await el.updateComplete;
    expect([el.pending, open(el), el.rating]).to.deep.equal([false, true, 'down']);
    await press(el, 'submit-button');
    expect(seen[1]!.stage).to.equal('details');
    expect(el.finalizePendingSubmit(seen[1]!.submissionId)).to.equal(true);
    await el.updateComplete;
    expect(open(el)).to.equal(false);

    el.rating = null;
    await el.updateComplete;
    await press(el, 'down-button');
    expect(el.revertPendingSubmit(seen[2]!.submissionId)).to.equal(true);
    await el.updateComplete;
    expect([el.rating, open(el)]).to.deep.equal([null, false]);
  });

  it('keeps the comment and the reasons that still apply with keep-comment', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback keep-comment .detailByRating=${byRating}></lr-message-feedback>`);
    const seen = submissions(el);
    await press(el, 'down-button');
    await choose(el, 'Shared');
    await choose(el, 'Wrong');
    await type(el, 'Still true');
    await press(el, 'up-button');
    expect(selected(el)).to.deep.equal(['Shared']);
    await press(el, 'submit-button');
    expect(seen[0]!.reasonIds).to.deep.equal(['shared']);
    expect(seen[0]!.comment).to.equal('Still true');
  });

  it('keeps the draft across a rating without a panel but never submits it there', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback keep-comment .detail=${detail}></lr-message-feedback>`);
    const seen = submissions(el);
    await press(el, 'down-button');
    await choose(el, 'Wrong');
    await type(el, 'Private draft');
    await press(el, 'up-button');
    expect(seen[0]!.reasonIds.length).to.equal(0);
    expect(seen[0]!.comment).to.equal('');
    await press(el, 'down-button');
    expect(selected(el)).to.deep.equal(['Wrong']);
    expect(query<HTMLTextAreaElement>(el, 'comment').value).to.equal('Private draft');
  });

  it('drops the kept draft when a rating without a panel is removed', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback keep-comment .detail=${detail}></lr-message-feedback>`);
    await press(el, 'down-button');
    await choose(el, 'Wrong');
    await type(el, 'Private draft');
    await press(el, 'up-button');
    await press(el, 'up-button');
    expect(el.rating).to.equal(null);
    await press(el, 'down-button');
    expect(selected(el)).to.deep.equal([]);
    expect(query<HTMLTextAreaElement>(el, 'comment').value).to.equal('');
  });
});

describe('feedback details per rating', () => {
  it('opens each rating with its own record, whatever detail-for selects', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detailByRating=${byRating}></lr-message-feedback>`);
    expect(query(el, 'up-button').getAttribute('aria-expanded')).to.equal('false');
    await press(el, 'up-button');
    expect(labels(el)).to.deep.equal(['Shared', 'Clear']);
    await press(el, 'down-button');
    expect(open(el)).to.equal(true);
    expect(labels(el)).to.deep.equal(['Shared', 'Wrong']);
  });

  it('falls back to detail, honours an empty entry and none', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback
      detail-for="both" .detail=${detail} .detailByRating=${{ up: {} }}></lr-message-feedback>`);
    const seen = submissions(el);
    await press(el, 'up-button');
    expect([open(el), seen.length]).to.deep.equal([false, 1]);
    await press(el, 'down-button');
    expect(labels(el)).to.deep.equal(['Shared', 'Wrong']);
    el.rating = null;
    el.detailByRating = byRating;
    el.detailFor = 'none';
    await el.updateComplete;
    await press(el, 'down-button');
    expect(open(el)).to.equal(false);
  });

  it('retires a pending submission when the records change', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detailByRating=${byRating}></lr-message-feedback>`);
    const seen = submissions(el, true);
    await press(el, 'down-button');
    await press(el, 'submit-button');
    el.detailByRating = { down: { commentable: true } };
    expect(el.finalizePendingSubmit(seen[0]!.submissionId)).to.equal(false);
    expect(el.pending).to.equal(false);
  });
});

describe('feedback panel Close button', () => {
  afterEach(async () => {
    await setForcedColors('none').catch(() => undefined);
  });

  it('closes without submitting, keeps the draft and returns focus', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback with-close .detail=${detail}
      .strings=${{ close: 'Schließen' }}></lr-message-feedback>`);
    const seen = submissions(el);
    await press(el, 'down-button');
    await type(el, 'Later');
    const close = query(el, 'close-button');
    expect(close.textContent!.trim()).to.equal('Schließen');
    expect(close.getBoundingClientRect().height).to.be.at.least(24);
    await expect(el).to.be.accessible();
    close.focus();
    await press(el, 'close-button');
    expect([open(el), el.rating, seen.length]).to.deep.equal([false, 'down', 0]);
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'down-button');
    await press(el, 'down-button');
    expect(query<HTMLTextAreaElement>(el, 'comment').value).to.equal('Later');
    el.disabled = true;
    await el.updateComplete;
    expect(query(el, 'close-button').disabled).to.equal(true);
  });

  it('keeps a visible border under forced colors', async function () {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback with-close .detail=${detail}></lr-message-feedback>`);
    await press(el, 'down-button');
    if (!(await enterForcedColors())) this.skip();
    expect(getComputedStyle(query(el, 'close-button')).borderTopStyle).to.equal('solid');
  });
});

it('keeps an edited reason through a reverted clear when the labels change', async () => {
  const single = (suffix: string) => ({ reasonSelection: 'single' as const, reasons: [{ id: 'a', label: `A${suffix}` }, { id: 'b', label: `B${suffix}` }] });
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback rating="down" keep-comment
    .reasonIds=${['a']} .detail=${single('')}></lr-message-feedback>`);
  await press(el, 'down-button');
  expect(selected(el)).to.deep.equal(['A']);
  await choose(el, 'B');
  await press(el, 'up-button');
  const held = submissions(el, true);
  await press(el, 'up-button');
  expect(el.revertPendingSubmit(held[0]!.submissionId)).to.equal(true);
  await el.updateComplete;
  await press(el, 'down-button');
  expect(selected(el)).to.deep.equal(['B']);
  el.detail = single(' translated');
  await el.updateComplete;
  expect(selected(el)).to.deep.equal(['B translated']);
});

describe('new reason labels while the panel is away', () => {
  const labelled = (suffix: string) => ({ reasons: ['a', 'b'].map((id) => ({ id, label: `${id}${suffix}` })) });
  const mount = () => fixture<LyraMessageFeedback>(html`<lr-message-feedback rating="down" keep-comment
    .reasonIds=${['a']} .detail=${labelled('')} .detailByRating=${{ up: {} }}></lr-message-feedback>`);

  it('keep the edited reasons that the other rating does not offer', async () => {
    const el = await mount();
    await press(el, 'down-button');
    await choose(el, 'a');
    await choose(el, 'b');
    await press(el, 'up-button');
    el.detail = labelled(' new');
    await el.updateComplete;
    el.detailByRating = { up: {} };
    await el.updateComplete;
    await press(el, 'down-button');
    expect(selected(el)).to.deep.equal(['b new']);
  });

  it('do not bring back the saved reasons of a removed rating', async () => {
    const el = await mount();
    await press(el, 'down-button');
    await press(el, 'down-button');
    expect(el.rating).to.equal(null);
    el.detail = labelled(' new');
    await el.updateComplete;
    await press(el, 'down-button');
    expect(selected(el)).to.deep.equal([]);
    el.reasonIds = ['b'];
    await el.updateComplete;
    expect(selected(el), 'a new saved answer').to.deep.equal(['b new']);
  });
});
