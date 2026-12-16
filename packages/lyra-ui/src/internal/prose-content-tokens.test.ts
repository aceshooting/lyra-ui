import { expect, fixture, html } from '@open-wc/testing';
import { proseContentStyles, type ProseContentTokens } from './prose-content.styles.js';

const defaults = { '--lr-color-brand': 'rgb(1, 2, 3)', '--lr-color-surface-raised': 'rgb(4, 5, 6)', '--lr-color-border': 'rgb(7, 8, 9)', '--lr-border-width-thick': '2px' };

async function paint(tokens?: ProseContentTokens): Promise<string[]> {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  for (const [name, value] of Object.entries(defaults)) host.style.setProperty(name, value);
  const root = host.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [proseContentStyles('.prose', tokens).styleSheet!];
  root.innerHTML = '<div class="prose"><a href="#x">Link</a> <code>code</code><blockquote>Quote</blockquote></div>';
  const style = (selector: string): CSSStyleDeclaration => getComputedStyle(root.querySelector(selector)!);
  return [style('a').color, style('code').backgroundColor, style('blockquote').borderInlineStartColor];
}

it('paints links, code and quotes from the shared theme unless a component overrides them', async () => {
  expect(await paint()).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', 'rgb(7, 8, 9)']);
  expect(await paint({ linkColor: 'rgb(10, 0, 0)', codeFill: 'rgb(20, 0, 0)', quoteBorderColor: 'rgb(30, 0, 0)' }))
    .to.deep.equal(['rgb(10, 0, 0)', 'rgb(20, 0, 0)', 'rgb(30, 0, 0)']);
});
