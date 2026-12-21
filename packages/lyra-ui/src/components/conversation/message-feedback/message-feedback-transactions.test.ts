import { fixture, expect, html, oneEvent, aTimeout } from "@open-wc/testing";
import "../../lr-message-feedback.js";
import type { LyraMessageFeedback } from "../../lr-message-feedback.js";
import type { LyraChip } from "../../overlays/chip/chip.class.js";
import { reasons, expectFeedbackSubmission } from '../../../../test/message-feedback-fixtures.js';

it('uses frozen, nonblank, never-reused submission ids and queues the first synchronous settlement', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]'
  ) as HTMLButtonElement;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  const details: Array<{
    readonly submissionId?: unknown;
    readonly reasonIds: readonly string[];
  }> = [];
  let firstFinalize = false;
  let secondSettlement = true;
  el.addEventListener('lr-feedback-submit-request', (event) => {
    const detail = (event as CustomEvent<{
      readonly submissionId?: unknown;
      readonly reasonIds: readonly string[];
    }>).detail;
    details.push(detail);
    event.preventDefault();
    firstFinalize = el.finalizePendingSubmit(detail.submissionId as string);
    secondSettlement = el.revertPendingSubmit(detail.submissionId as string);
  });

  up.click();
  down.click();

  expect(details).to.have.length(2);
  expect(typeof details[0]!.submissionId).to.equal('string');
  expect((details[0]!.submissionId as string).trim().length).to.be.greaterThan(0);
  expect(details[1]!.submissionId).to.not.equal(details[0]!.submissionId);
  expect(Object.isFrozen(details[0])).to.be.true;
  expect(Object.isFrozen(details[0]!.reasonIds)).to.be.true;
  expect(firstFinalize).to.be.true;
  expect(secondSettlement).to.be.false;
  expect(el.pending).to.be.false;
});

it('invalidates a pending transaction before a same-dispatch controlled write can settle it', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  let settlement = true;
  el.addEventListener('lr-feedback-submit-request', (event) => {
    const submissionId = (event as CustomEvent<{ readonly submissionId?: string }>).detail
      .submissionId;
    event.preventDefault();
    el.rating = null;
    settlement = el.finalizePendingSubmit(submissionId);
  });

  (
    el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
  ).click();

  expect(settlement).to.be.false;
  expect(el.pending).to.be.false;
  expect(el.rating).to.equal(null);
});

it('auto-finalizes an uncanceled submission only after listeners observe its live transaction', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  let pendingDuringDispatch = false;
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    pendingDuringDispatch = el.pending;
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });

  (el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement).click();

  expect(pendingDuringDispatch).to.be.true;
  expect(el.pending).to.be.false;
  expect(el.finalizePendingSubmit(submissionId)).to.be.false;
  expect(el.revertPendingSubmit(submissionId)).to.be.false;
});

it('rejects stale, wrong, duplicate, and legacy no-argument settlements after a later transaction', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  const submissions: string[] = [];
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissions.push(
      (event as CustomEvent<{ readonly submissionId: string }>).detail.submissionId,
    );
  });
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]',
  ) as HTMLButtonElement;

  up.click();
  const first = submissions[0]!;
  expect(el.finalizePendingSubmit('wrong')).to.be.false;
  expect(el.revertPendingSubmit(first)).to.be.true;
  await el.updateComplete;

  up.click();
  const second = submissions[1]!;
  expect(el.finalizePendingSubmit()).to.be.false;
  expect(el.finalizePendingSubmit(first)).to.be.false;
  expect(el.revertPendingSubmit('wrong')).to.be.false;
  expect(el.finalizePendingSubmit(second)).to.be.true;
  expect(el.finalizePendingSubmit(second)).to.be.false;
});

it('compare-restores feedback thumb tab stops without overwriting a consumer takeover', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]',
  ) as HTMLButtonElement;
  const action = el.getToolbarActions()[0]!;
  up.setAttribute('tabindex', '7');
  action.setTabIndex(-1);
  action.releaseTabIndex?.();
  expect(up.getAttribute('tabindex')).to.equal('7');

  action.setTabIndex(-1);
  up.setAttribute('tabindex', '5');
  action.releaseTabIndex?.();
  expect(up.getAttribute('tabindex')).to.equal('5');

  action.setTabIndex(-1);
  el.remove();
  expect(up.getAttribute('tabindex')).to.equal('5');
});

it('invalidates a held transaction synchronously for controlled ownership changes but not strings or disabled', async () => {
  const beginHeldSubmission = async (): Promise<{
    readonly element: LyraMessageFeedback;
    readonly submissionId: string;
  }> => {
    const element = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`,
    )) as LyraMessageFeedback;
    let submissionId = '';
    element.addEventListener('lr-feedback-submit-request', (event) => {
      event.preventDefault();
      submissionId = (
        event as CustomEvent<{ readonly submissionId: string }>
      ).detail.submissionId;
    });
    (
      element.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
    ).click();
    expect(element.pending).to.be.true;
    return { element, submissionId };
  };

  for (const change of [
    (element: LyraMessageFeedback) => {
      element.rating = null;
    },
    (element: LyraMessageFeedback) => {
      element.detail = { commentable: true };
    },
    (element: LyraMessageFeedback) => {
      element.detailFor = 'both';
    },
    (element: LyraMessageFeedback) => {
      element.pending = false;
    },
  ]) {
    const { element, submissionId } = await beginHeldSubmission();
    change(element);
    expect(element.pending).to.be.false;
    expect(element.finalizePendingSubmit(submissionId)).to.be.false;
  }

  const { element, submissionId } = await beginHeldSubmission();
  element.strings = { feedbackPositive: 'Positive' };
  element.disabled = true;
  expect(element.pending).to.be.true;
  expect(element.finalizePendingSubmit(submissionId)).to.be.true;
});

it('retires a held id across removal, reconnect, and adoption', async () => {
  const wrapper = await fixture(html`<div><button id="outside">Outside</button></div>`);
  const el = document.createElement('lr-message-feedback') as LyraMessageFeedback;
  wrapper.append(el);
  await el.updateComplete;
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });
  (
    el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
  ).click();
  expect(el.pending).to.be.true;

  el.remove();
  expect(el.pending).to.be.false;
  wrapper.append(el);
  await el.updateComplete;
  expect(el.finalizePendingSubmit(submissionId)).to.be.false;

  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
    await el.updateComplete;
    expect(el.revertPendingSubmit(submissionId)).to.be.false;

  } finally {
    el.remove();
    frame.remove();
  }
});

it('does not move focus after a finalized transaction is removed before its continuation', async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>
      <button id="feedback-focus-outside">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector('lr-message-feedback') as LyraMessageFeedback;
  const outside = wrapper.querySelector<HTMLButtonElement>(
    '#feedback-focus-outside',
  )!;
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });
  (
    el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  (
    el.shadowRoot!.querySelector('[part="submit-button"]') as HTMLButtonElement
  ).click();
  expect(el.pending).to.be.true;

  expect(el.finalizePendingSubmit(submissionId)).to.be.true;
  el.remove();
  outside.focus();
  await aTimeout(0);

  expect(document.activeElement === outside).to.be.true;
});

describe("thumbs-only (no detail configuration)", () => {
  it("toggles rating and emits one terminal submit on click, with no panel ever rendered", async () => {
    const el = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;

    const first = oneEvent(el, "lr-feedback-change");
    const firstSubmit = oneEvent(el, "lr-feedback-submit-request");
    up.click();
    expect((await first).detail).to.deep.equal({ rating: "up" });
    expectFeedbackSubmission((await firstSubmit).detail, {
      rating: "up",
      reasonIds: [],
      comment: "",
    });
    expect(el.rating).to.equal("up");
    expect(el.shadowRoot!.querySelector('[part="panel"]') == null).to.be.true;

    const second = oneEvent(el, "lr-feedback-change");
    const secondSubmit = oneEvent(el, "lr-feedback-submit-request");
    up.click(); // re-activating the pressed thumb clears it
    expect((await second).detail).to.deep.equal({ rating: null });
    expectFeedbackSubmission((await secondSubmit).detail, {
      rating: null,
      reasonIds: [],
      comment: "",
    });
    expect(el.rating).to.equal(null);
  });

  it("uses the same cancelable pending/finalize/revert transaction as detailed feedback", async () => {
    const el = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;
    const submissions: CustomEvent[] = [];
    el.addEventListener("lr-feedback-submit-request", (event) => {
      submissions.push(event as CustomEvent);
      event.preventDefault();
    });

    up.click();
    expect(submissions).to.have.length(1);
    expect(submissions[0]!.cancelable).to.be.true;
    expect(el.pending).to.be.true;
    expect(el.rating).to.equal("up");

    const firstSubmissionId = submissions[0]!.detail.submissionId as string;
    expect(el.revertPendingSubmit(firstSubmissionId)).to.be.true;
    await el.updateComplete;
    expect(el.pending).to.be.false;
    expect(el.rating).to.equal(null);

    up.click();
    expect(el.pending).to.be.true;
    const secondSubmissionId = submissions[1]!.detail.submissionId as string;
    expect(el.finalizePendingSubmit(secondSubmissionId)).to.be.true;
    await el.updateComplete;
    expect(el.pending).to.be.false;
    expect(el.rating).to.equal("up");
  });

  it("reflects aria-pressed both true and false", async () => {
    const el = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    expect(down.getAttribute("aria-pressed")).to.equal("false");
    down.click();
    await el.updateComplete;
    expect(down.getAttribute("aria-pressed")).to.equal("true");
  });
});

it('does not leave pendingInternalRating stale after reverting an in-place panel submit', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback .detail=${{ reasons, commentable: true }}></lr-message-feedback>
  `);
  const down = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
  const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;

  down.click();
  await el.updateComplete;
  const chip = el.shadowRoot!.querySelector<LyraChip>('[part="reasons"] lr-chip')!;
  await chip.updateComplete;
  chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
  textarea.value = 'Draft for message 1';
  textarea.dispatchEvent(new Event('input'));
  await el.updateComplete;

  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail.submissionId;
  });

  submit.click();
  await el.updateComplete;
  expect(el.revertPendingSubmit(submissionId)).to.equal(true);
  await el.updateComplete;

  el.rating = null;
  el.rating = 'down';
  await el.updateComplete;
  await chip.updateComplete;
  expect(panel.hasAttribute('data-open')).to.equal(false);
  expect(textarea.value).to.equal('');
  expect(chip.selected).to.equal(false);
});
