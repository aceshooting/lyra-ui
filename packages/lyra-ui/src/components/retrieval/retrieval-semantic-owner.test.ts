import { expect, fixture, html } from '@open-wc/testing';
import '../lr-rag-answer.js';
import '../lr-retrieval-search.js';
import type { LyraRagAnswer } from './rag-answer/rag-answer.class.js';
import type { LyraRetrievalSearch } from './retrieval-search/retrieval-search.class.js';

describe('retrieval semantic owner naming', () => {
  it('lets a JS-only accessibleLabel name the rag-answer article without stripping its role', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="Body"></lr-rag-answer>`);
    el.accessibleLabel = 'Programmatic answer';
    await el.updateComplete;
    const article = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(el.hasAttribute('aria-label')).to.equal(false);
    expect(article.getAttribute('role')).to.equal('article');
    expect(article.getAttribute('aria-label')).to.equal('Programmatic answer');
    await expect(el).to.be.accessible();

    el.setAttribute('aria-label', 'Host answer');
    await el.updateComplete;
    expect(article.getAttribute('role'), 'a markup host label owns the component').to.equal('presentation');
    expect(article.getAttribute('aria-label')).to.equal(null);
  });

  it('treats a whitespace-only host label as absent on rag-answer', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer aria-label="   " answer="Body"></lr-rag-answer>`);
    const article = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(article.getAttribute('role')).to.equal('article');
    expect(article.getAttribute('aria-label')?.trim().length, 'the localized default names the article').to.be.greaterThan(0);
  });

  it('lets a JS-only accessibleLabel name the retrieval-search landmark', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search></lr-retrieval-search>`);
    el.accessibleLabel = 'Programmatic search';
    await el.updateComplete;
    const landmark = el.shadowRoot!.querySelector('[role="search"]');
    expect(landmark?.getAttribute('aria-label')).to.equal('Programmatic search');
  });

  it('treats a whitespace-only host label as absent on retrieval-search', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search aria-label="   "></lr-retrieval-search>`);
    const landmark = el.shadowRoot!.querySelector('[role="search"]');
    expect(landmark?.getAttribute('aria-label')?.trim().length).to.be.greaterThan(0);
  });
});
