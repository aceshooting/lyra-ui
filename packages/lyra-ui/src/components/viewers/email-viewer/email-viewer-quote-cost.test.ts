import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-email-viewer.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';
import { clearEmailDepsCache, postalMime } from './email-loader.js';
import { measureArrayProbeReads } from '../../../../test/array-probe-reads.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

it('folds many expanded quotes with linear membership work and retains quote order and localized toggles', async () => {
  const body = Array.from({ length: 128 }, (_, index) => `<div class="gmail_quote"><p>Quoted ${index}</p></div>`).join('');
  const message = ['Subject: Quoted conversation', 'Content-Type: text/html; charset=utf-8', '', body].join('\r\n');
  const fetch = window.fetch;
  window.fetch = async (): Promise<Response> => new Response(message, { status: 200 });
  let viewer: LyraEmailViewer | undefined;
  try {
    viewer = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/quote-cost.eml"></lr-email-viewer>`);
    const element = viewer;
    await waitUntil(() => element.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length === 128, 'Loaded quote toggles did not populate', { timeout: 10_000 });
    const expanded = Array.from({ length: 128 }, (_, index) => 127 - index);
    const seam = viewer as unknown as { expandedHtmlQuoteIndices: number[] };
    seam.expandedHtmlQuoteIndices = expanded;
    const measured = measureArrayProbeReads((array) => array === expanded, () => element.render());
    await viewer.updateComplete;
    const blocks = [...viewer.shadowRoot!.querySelectorAll('[part="quoted"]')];
    expect(blocks.length).to.equal(128);
    expect(blocks.map((block) => block.textContent!.trim())).to.deep.equal(Array.from({ length: 128 }, (_, index) => `Quoted ${index}`));
    expect(blocks.every((block) => !block.hasAttribute('hidden'))).to.equal(true);
    expect(Array.from(viewer.shadowRoot!.querySelectorAll('[part="quote-toggle"]'), (toggle) => toggle.getAttribute('aria-expanded')))
      .to.deep.equal(Array<string>(128).fill('true'));
    viewer.strings = { emailViewerQuotedText: 'This quote' };
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelector('[part="quote-toggle"]')!.textContent).to.equal('This quote');
    viewer.shadowRoot!.querySelector<HTMLButtonElement>('[data-quote-toggle="7"]')!.click();
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelector('[data-quote-index="7"]')!.hasAttribute('hidden')).to.equal(true);
    expect(viewer.shadowRoot!.querySelector('[data-quote-toggle="7"]')!.textContent).to.equal('This quote');
    expect(viewer.shadowRoot!.querySelector('[data-quote-toggle="7"]')!.getAttribute('aria-expanded')).to.equal('false');
    expect(viewer.shadowRoot!.querySelector('[data-quote-index="8"]')!.hasAttribute('hidden')).to.equal(false);
    const cached = measureArrayProbeReads((array) => array === seam.expandedHtmlQuoteIndices, () => element.render());
    expect(cached.reads).to.equal(0);
    expect(measured.reads).to.be.at.most(blocks.length * 4);
  } finally {
    viewer?.remove();
    window.fetch = fetch;
  }
});

it('stops scanning folded HTML quotes once the quote search budget is exhausted', async function () {
  this.timeout(20_000);
  const fetch = window.fetch;
  const line = `${'a'.repeat(999)}\n`;
  const block100k = `${line.repeat(99)}${'a'.repeat(1_000)}`;
  const block1100k = `${line.repeat(1_099)}${'a'.repeat(1_000)}`;
  const block900k = `${line.repeat(899)}${'a'.repeat(1_000)}`;
  const block800k = `${line.repeat(799)}${'a'.repeat(1_000)}`;
  try {
    // Positive control: a folded quote within the 4M budget opens and matches 'needle'.
    const withinBudget = [
      'Subject: Within budget quote',
      'Content-Type: text/html; charset=utf-8',
      '',
      `<p>Lead</p><blockquote type="cite">${block100k} needle</blockquote>`,
    ].join('\r\n');
    window.fetch = async (): Promise<Response> => new Response(withinBudget, { status: 200 });
    const viewerControl = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/within-budget.eml"></lr-email-viewer>`);
    await waitUntil(() => viewerControl.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length === 1, 'control quote loaded', { timeout: 10_000 });
    expect(await viewerControl.search('needle')).to.equal(1);
    expect(viewerControl.shadowRoot!.querySelector('[data-quote-index="0"]')!.hasAttribute('hidden')).to.equal(false);
    viewerControl.remove();

    // 1. Block 1 (1.1M) spends 3.3M (scope + fold + scan), leaving 700k; block 2 (900k + ' needle')
    //    crosses <= 0 on scope accounting so 'needle' inside block 2 stays unexpanded and unmatched.
    const dropInScope = [
      'Subject: Budget drop in scope',
      'Content-Type: text/html; charset=utf-8',
      '',
      `<p>Lead</p><blockquote type="cite">${block1100k}</blockquote><blockquote type="cite">${block900k} needle</blockquote>`,
    ].join('\r\n');
    window.fetch = async (): Promise<Response> => new Response(dropInScope, { status: 200 });
    const viewer1 = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/huge-quote.eml"></lr-email-viewer>`);
    await waitUntil(() => viewer1.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length === 2, 'two quotes loaded', { timeout: 10_000 });
    expect(await viewer1.search('needle')).to.equal(0);
    expect(viewer1.shadowRoot!.querySelector('[data-quote-index="1"]')!.hasAttribute('hidden')).to.equal(true);
    viewer1.remove();

    // 2. Block 1 (800k -> -2.4M, rem=1.6M) + block 2 (800k -> -800k scope, -800k fold, rem=0) exhausts
    //    budget before block 3, so block 3 exits at loop-top and leaves 'secondneedle' hidden.
    const dropBeforeBlock = [
      'Subject: Budget drop before block',
      'Content-Type: text/html; charset=utf-8',
      '',
      `<p>Lead</p><blockquote type="cite">${block800k}</blockquote><blockquote type="cite">${block800k}</blockquote><blockquote type="cite">secondneedle</blockquote>`,
    ].join('\r\n');
    window.fetch = async (): Promise<Response> => new Response(dropBeforeBlock, { status: 200 });
    const viewer2 = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/two-quotes.eml"></lr-email-viewer>`);
    await waitUntil(() => viewer2.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length === 3, 'three quotes loaded', { timeout: 10_000 });
    expect(await viewer2.search('secondneedle')).to.equal(0);
    expect(viewer2.shadowRoot!.querySelector('[data-quote-index="2"]')!.hasAttribute('hidden')).to.equal(true);
    viewer2.remove();
  } finally {
    window.fetch = fetch;
  }
});

it('reports the missing parser error when PostalMime is unavailable for an opaque non-MSG stream', async () => {
  const fetch = window.fetch;
  let viewer: LyraEmailViewer | undefined;
  try {
    await captureConsoleWarnings(async () => {
      postalMime.override(() => Promise.reject(new Error('missing postal-mime')));
      clearEmailDepsCache();
      window.fetch = async (): Promise<Response> => new Response('Subject: Plain\r\n\r\nBody', {
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
      });
      viewer = await fixture<LyraEmailViewer>(html`<lr-email-viewer></lr-email-viewer>`);
      const failed = oneEvent(viewer, 'lr-render-error');
      viewer.src = 'https://example.test/opaque-message.bin';
      const event = await failed as CustomEvent<{ error: Error }>;
      await viewer.updateComplete;
      const errorText = viewer.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim() ?? '';
      expect(errorText).to.equal('This viewer needs the optional "postal-mime" package installed to parse this message.');
      expect(event.detail.error.message).to.equal(errorText);
    });
  } finally {
    viewer?.remove();
    window.fetch = fetch;
    postalMime.override(undefined);
    clearEmailDepsCache();
  }
});
