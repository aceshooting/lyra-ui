import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import { loadMarkdownDeps } from './markdown-loader.js';

const tags = ['lr-markdown', 'lr-markdown-core'] as const;
const content = '# Title\n\nSome `inline` code.\n\n```\nfenced\n```';

async function mount(tag: (typeof tags)[number], style: string, header = false) {
  await loadMarkdownDeps();
  const wrapper = await fixture<HTMLElement>(html`<div style=${`color: rgb(10, 20, 30); ${style}`}></div>`);
  const el = document.createElement(tag) as HTMLElement & { content: string; codeBlockHeader: boolean; updateComplete: Promise<unknown> };
  el.content = content;
  el.codeBlockHeader = header;
  wrapper.append(el);
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="code-block"]') && el.shadowRoot!.querySelector('[part="inline-code"]'), 'never rendered', { timeout: 4000 });
  const q = (sel: string) => getComputedStyle(el.shadowRoot!.querySelector(sel) as HTMLElement);
  return { q, el };
}

for (const tag of tags) {
  describe(`${tag} heading, inline-code and code-block border tokens`, () => {
    it('applies heading and inline code colors without touching code inside a fenced block', async () => {
      const { q } = await mount(tag, '--lr-markdown-heading-color: rgb(1, 2, 3); --lr-markdown-code-color: rgb(4, 5, 6);');
      expect(q('[part~="heading"]').color).to.equal('rgb(1, 2, 3)');
      expect(q('[part="inline-code"]').color).to.equal('rgb(4, 5, 6)');
      expect(q('[part="code-block"] code').color).to.equal(q('[part="code-block"]').color);
      expect(q('[part="code-block"]').color).to.not.equal('rgb(4, 5, 6)');
    });

    it('unset: heading and inline code inherit the content color; plain block has no border', async () => {
      const { q } = await mount(tag, '--lr-markdown-color: rgb(10, 20, 30);');
      expect(q('[part~="heading"]').color).to.equal('rgb(10, 20, 30)');
      expect(q('[part="inline-code"]').color).to.equal('rgb(10, 20, 30)');
      expect(q('[part="code-block"]').borderTopWidth).to.equal('0px');
    });

    it('applies the border color and width to the plain block', async () => {
      const { q } = await mount(tag, '--lr-markdown-code-block-border-color: rgb(7, 8, 9); --lr-markdown-code-block-border-width: 3px;');
      expect(q('[part="code-block"]').borderTopColor).to.equal('rgb(7, 8, 9)');
      expect(q('[part="code-block"]').borderTopWidth).to.equal('3px');
    });

    it('framed block: unset keeps the thin subtle border; tokens override it', async () => {
      const base = await mount(tag, '', true);
      const frame = '[part~="code-block-frame"]';
      const unsetColor = base.q(frame).borderTopColor;
      const unsetWidth = base.q(frame).borderTopWidth;
      expect(unsetWidth).to.not.equal('0px');
      expect(base.q('[part="code-block"]').borderTopWidth).to.equal('0px');
      const themed = await mount(tag, '--lr-markdown-code-block-border-color: rgb(7, 8, 9); --lr-markdown-code-block-border-width: 4px;', true);
      expect(themed.q(frame).borderTopColor).to.equal('rgb(7, 8, 9)');
      expect(themed.q(frame).borderTopWidth).to.equal('4px');
      expect(themed.q('[part="code-block"]').borderTopWidth).to.equal('0px');
      expect(unsetColor).to.not.equal('rgb(7, 8, 9)');
    });

    it('keeps high-contrast foreground on inline code inside blockquotes and clears raw pre code chips', async () => {
      await loadMarkdownDeps();
      const wrapper = await fixture<HTMLElement>(html`<div
        data-lr-theme-scope
        style="--lr-theme-color-brand-fill-quiet: rgb(229, 239, 255); --lr-theme-color-brand-on-quiet: rgb(0, 0, 1); --lr-theme-color-text-quiet: rgb(107, 114, 128);"
      ></div>`);
      const el = document.createElement(tag) as HTMLElement & {
        content: string;
        htmlMode: string;
        withoutSyntaxHighlighting: boolean;
        updateComplete: Promise<unknown>;
      };
      el.htmlMode = 'sanitize';
      el.withoutSyntaxHighlighting = true;
      el.content = '> Set `html-mode="trusted"` carefully.\n\n<pre><code>raw block</code></pre>';
      wrapper.append(el);
      await el.updateComplete;
      await waitUntil(
        () =>
          el.shadowRoot!.querySelector('[part="blockquote"] [part="inline-code"]') &&
          el.shadowRoot!.querySelector('pre code'),
        'blockquote code never rendered',
        { timeout: 4000 },
      );
      const quote = el.shadowRoot!.querySelector('[part="blockquote"]') as HTMLElement;
      const inlineCode = quote.querySelector('[part="inline-code"]') as HTMLElement;
      const rawPreCode = el.shadowRoot!.querySelector('pre code') as HTMLElement;
      expect(getComputedStyle(quote).color).to.equal('rgb(107, 114, 128)');
      expect(getComputedStyle(inlineCode).color).to.equal('rgb(0, 0, 1)');
      expect(getComputedStyle(rawPreCode).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    });

    it('themes code-block color, inline code font-size, code-header border, and blockquote surface via custom properties', async () => {
      await loadMarkdownDeps();
      const themedStyle = [
        '--lr-markdown-code-font-size: 15px',
        '--lr-markdown-code-block-color: rgb(12, 34, 56)',
        '--lr-markdown-code-header-border-color: rgb(90, 80, 70)',
        '--lr-markdown-blockquote-bg: rgb(240, 244, 248)',
        '--lr-markdown-blockquote-border-width: 6px',
        '--lr-markdown-blockquote-radius: 8px',
        '--lr-markdown-blockquote-padding-block: 10px',
        '--lr-markdown-blockquote-padding-inline: 18px 12px',
      ].join('; ');
      const wrapper = await fixture<HTMLElement>(html`<div style=${themedStyle}></div>`);
      const el = document.createElement(tag) as HTMLElement & {
        content: string;
        codeBlockHeader: boolean;
        withoutSyntaxHighlighting: boolean;
        updateComplete: Promise<unknown>;
      };
      el.codeBlockHeader = true;
      el.withoutSyntaxHighlighting = true;
      el.content = '> Quoted text\n\nSome `inline` code.\n\n```txt\nfenced\n```';
      wrapper.append(el);
      await el.updateComplete;
      await waitUntil(
        () =>
          el.shadowRoot!.querySelector('[part="blockquote"]') &&
          el.shadowRoot!.querySelector('[part="inline-code"]') &&
          el.shadowRoot!.querySelector('[part="code-block"]') &&
          el.shadowRoot!.querySelector('[part~="code-block-header"]'),
        'markdown parts never rendered',
        { timeout: 4000 },
      );
      const quote = getComputedStyle(el.shadowRoot!.querySelector('[part="blockquote"]')!);
      const inlineCode = getComputedStyle(el.shadowRoot!.querySelector('[part="inline-code"]')!);
      const codeBlock = getComputedStyle(el.shadowRoot!.querySelector('[part="code-block"]')!);
      const codeHeader = getComputedStyle(el.shadowRoot!.querySelector('[part~="code-block-header"]')!);
      expect(inlineCode.fontSize).to.equal('15px');
      expect(codeBlock.color).to.equal('rgb(12, 34, 56)');
      expect(codeHeader.borderBottomColor).to.equal('rgb(90, 80, 70)');
      expect(quote.backgroundColor).to.equal('rgb(240, 244, 248)');
      expect(quote.borderInlineStartWidth).to.equal('6px');
      expect(quote.borderTopLeftRadius).to.equal('8px');
      expect(quote.paddingTop).to.equal('10px');
      expect(quote.paddingInlineStart).to.equal('18px');
      expect(quote.paddingInlineEnd).to.equal('12px');
    });

    it('sets link decoration, blockquote margins and the space after headings; unset keeps the block gap', async () => {
      await loadMarkdownDeps();
      const read = async (style: string) => {
        const wrapper = await fixture<HTMLElement>(html`<div style=${`--lr-markdown-block-gap: 11px; ${style}`}></div>`);
        const el = document.createElement(tag) as HTMLElement & { content: string; updateComplete: Promise<unknown> };
        el.content = 'Text\n\n## Title\n\n> Quote\n\n[Link](https://example.com)\n\n> Last';
        wrapper.append(el);
        await el.updateComplete;
        await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="blockquote"]').length === 2, 'never rendered', { timeout: 4000 });
        const [quote, last] = Array.from(el.shadowRoot!.querySelectorAll('[part="blockquote"]'), node => getComputedStyle(node));
        return [getComputedStyle(el.shadowRoot!.querySelector('[part="link"]')!).textDecorationLine,
          getComputedStyle(el.shadowRoot!.querySelector('[part~="heading"]')!).marginBlockEnd,
          quote!.marginBlockStart, quote!.marginBlockEnd, quote!.marginInlineStart, quote!.marginInlineEnd, last!.marginBlockEnd];
      };
      expect(await read('')).to.deep.equal(['underline', '11px', '0px', '11px', '0px', '0px', '0px']);
      expect(await read(`--lr-markdown-link-text-decoration: none; --lr-markdown-heading-margin-block-end: 3px;
        --lr-markdown-blockquote-margin-block: 4px 5px; --lr-markdown-blockquote-margin-inline: 6px 7px`))
        .to.deep.equal(['none', '3px', '4px', '5px', '6px', '7px', '0px']);
    });
  });
}
