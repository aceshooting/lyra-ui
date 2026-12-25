import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-code-block.js';

describe('lr-code-block light-DOM changes', () => {
  it('follows nested source text but not changes inside named-slot content', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-code-block']>(html`<lr-code-block><pre><code id="source">first</code></pre><span slot="header-actions"><b id="action">Run</b></span></lr-code-block>`);
    const code = (): string => el.shadowRoot!.querySelector('[part~="code"], code')!.textContent!.trim();
    await waitUntil(() => code().includes('first'));
    el.querySelector('#action')!.firstChild!.nodeValue = 'Stop';
    el.querySelector('#action')!.append(document.createElement('i'));
    await Promise.resolve();
    await el.updateComplete;
    expect(code()).to.equal('first');
    el.querySelector('#source')!.firstChild!.nodeValue = 'second';
    await waitUntil(() => code().includes('second'));
    expect(code()).to.not.include('Stop');
  });
});

it('shows no code after the source is edited and removed in one step', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-code-block']>(html`<lr-code-block><pre><code>first</code></pre></lr-code-block>`);
  const text = (): string => el.shadowRoot!.querySelector('[part~="code"], code')?.textContent?.trim() ?? '';
  await waitUntil(() => text() === 'first');
  el.querySelector('code')!.firstChild!.nodeValue = 'second';
  el.querySelector('pre')!.remove();
  await waitUntil(() => text() === '', 'the removed source is still shown');
});
