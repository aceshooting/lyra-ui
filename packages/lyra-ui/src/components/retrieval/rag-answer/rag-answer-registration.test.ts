import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rag-answer.js';
import type { LyraRagAnswer } from './rag-answer.class.js';

it('registers conditional children only when first rendered', async () => {
  for (const tag of ['lr-markdown', 'lr-empty', 'lr-citation-badge', 'lr-source-list', 'lr-source-card', 'lr-spinner', 'lr-button', 'lr-grounding-summary']) {
    expect(Boolean(customElements.get(tag)), `${tag} not registered on import`).to.equal(false);
  }
  const answer = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="Grounded text."></lr-rag-answer>`);
  const Markdown = customElements.get('lr-markdown');
  expect(Boolean(Markdown && answer.shadowRoot!.querySelector('lr-markdown') instanceof Markdown)).to.equal(true);
  for (const tag of ['lr-grounding-summary', 'lr-empty', 'lr-citation-badge', 'lr-source-list', 'lr-source-card', 'lr-spinner', 'lr-button']) {
    expect(Boolean(customElements.get(tag)), `${tag} still deferred`).to.equal(false);
  }
  answer.assessment = { supportedClaims: 1, unsupportedClaims: 0, coverage: 1 };
  await answer.updateComplete;
  const summary = answer.shadowRoot!.querySelector('lr-grounding-summary');
  const Summary = customElements.get('lr-grounding-summary');
  expect(Boolean(Summary && summary instanceof Summary)).to.equal(true);
});

it('registers the empty-state element with its own entry', async () => {
  const answer = await fixture<LyraRagAnswer>(html`<lr-rag-answer></lr-rag-answer>`);
  const empty = answer.shadowRoot!.querySelector('lr-empty');
  const Empty = customElements.get('lr-empty');
  expect(Boolean(empty), 'empty state rendered').to.equal(true);
  expect(Boolean(Empty && empty instanceof Empty), 'empty state upgraded').to.equal(true);
});
