// The hydration entry has to be evaluated before anything loads Lit, so it stays the first import.
import '../../../hydration.js';
import { digestForTemplateResult } from '@lit-labs/ssr-client';
import { expect, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { captureKeyedWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import type { LyraMarkdown } from '../../lr-markdown.js';
import type { LyraMarkdownCore } from '../../lr-markdown-core.js';

type MarkdownTag = 'lr-markdown' | 'lr-markdown-core';
type MarkdownElement = LyraMarkdown | LyraMarkdownCore;

function serverFallbackShadow(tagName: MarkdownTag, content: string): string {
  const sample = document.createElement(tagName) as MarkdownElement;
  sample.content = content;
  const rootTemplate = sample.render();
  const rootDigest = digestForTemplateResult(rootTemplate);
  const liveRegionDigest = digestForTemplateResult(rootTemplate.values.at(-1) as TemplateResult);
  return (
    `<template shadowrootmode="open"><!--lit-part ${rootDigest}-->` +
    `<!--lit-node 0--><div part="content" role="document" tabindex="0" data-fallback>` +
    `<!--lit-part-->${content}<!--/lit-part-->` +
    `</div><!--lit-part ${liveRegionDigest}-->` +
    `<div part="anchor-live-region" class="sr-only" aria-hidden="true"><!--lit-part--><!--/lit-part--></div>` +
    `<!--/lit-part--><!--/lit-part--></template>`
  );
}

describe('hydrating markdown after another instance loaded the parser', () => {
  let container: HTMLElement & { setHTMLUnsafe(markup: string): void };

  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div')) as typeof container;
  });

  afterEach(() => {
    container.remove();
  });

  for (const tagName of ['lr-markdown', 'lr-markdown-core'] as const) {
    it(`${tagName} renders Markdown without a mismatch warning and reflects later content updates`, async () => {
      // Another instance on the page loads marked + DOMPurify into the shared cache first.
      const primer = document.createElement('lr-markdown') as LyraMarkdown;
      primer.content = 'Warm **cache**';
      container.append(primer);
      await waitUntil(() => primer.shadowRoot?.querySelector('strong')?.textContent === 'cache');
      primer.remove();

      const hydrationWarnings = { captures: (key: string) => key.startsWith('lyra-hydration:') };
      const initial = 'Hello **world**';
      const shadow = serverFallbackShadow(tagName, initial);
      let el!: MarkdownElement;
      let serverContent!: Element;

      const warnings = await captureKeyedWarnings(hydrationWarnings, async () => {
        container.setHTMLUnsafe(`<${tagName} content="${initial}">${shadow}</${tagName}>`);
        el = container.firstElementChild as MarkdownElement;
        serverContent = el.shadowRoot!.querySelector('[part="content"]')!;
        expect(serverContent !== null).to.equal(true);
        await waitUntil(
          () => el.shadowRoot?.querySelector('strong')?.textContent === 'world',
          `${tagName} did not render Markdown after hydration`,
          { timeout: 5_000 },
        );
      });

      expect(warnings).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector('[part="content"]') === serverContent).to.equal(true);
      expect(serverContent.hasAttribute('data-fallback')).to.equal(false);
      expect(el.hasAttribute('aria-busy')).to.equal(false);

      el.content = 'Later _change_';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('em')?.textContent).to.equal('change');
      expect(el.shadowRoot!.querySelector('strong') === null).to.equal(true);

      el.content = 'Later *change*';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('em')?.textContent).to.equal('change');

      el.content = 'Third `code`';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('code')?.textContent).to.equal('code');
      expect(el.shadowRoot!.querySelector('em') === null).to.equal(true);
    });
  }
});
