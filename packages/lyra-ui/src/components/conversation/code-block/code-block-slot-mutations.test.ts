import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-code-block.js';
import '../../lr-code-block-core.js';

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

for (const tag of ['lr-code-block', 'lr-code-block-core'] as const) {
  it(`${tag} follows template edits and a slot that a child gains or loses`, async () => {
    const el = document.createElement(tag);
    el.innerHTML = '<template>one</template><span>two</span>';
    (await fixture<HTMLElement>(html`<div></div>`)).append(el);
    const text = (): string => el.shadowRoot!.querySelector('[part~="code"], code')?.textContent?.trim() ?? '';
    await waitUntil(() => text() === 'onetwo');
    const template = el.querySelector('template')!;
    template.content.textContent = '1';
    await waitUntil(() => text() === '1two');
    template.content.firstChild!.nodeValue = '2';
    await waitUntil(() => text() === '2two');
    el.querySelector('span')!.slot = 'header-actions';
    await waitUntil(() => text() === '2');
    template.slot = 'header-actions';
    await waitUntil(() => text() === '');
    el.querySelector('span')!.removeAttribute('slot');
    template.removeAttribute('slot');
    template.content.append('3');
    await waitUntil(() => text() === '23two');
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    template.content.textContent = '4';
    await waitUntil(() => text() === '4two');
  });
}

for (const tag of ['lr-code-block', 'lr-code-block-core'] as const) {
  it(`${tag} releases a template while code is set, and follows its content again afterwards`, async () => {
    const el = document.createElement(tag);
    el.innerHTML = '<template>one</template>';
    (await fixture<HTMLElement>(html`<div></div>`)).append(el);
    const text = (): string => el.shadowRoot!.querySelector('[part~="code"], code')?.textContent?.trim() ?? '';
    const watched = (): number => (el as unknown as { slottedObserver: { observations: Map<Node, unknown> } }).slottedObserver.observations.size;
    await waitUntil(() => text() === 'one');
    expect(watched()).to.equal(2);
    el.code = 'explicit';
    await el.updateComplete;
    el.querySelector('template')!.remove();
    expect(watched()).to.equal(0);
    el.innerHTML = '<template>two</template>';
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([text(), watched()]).to.deep.equal(['explicit', 0]);
    el.code = '';
    await waitUntil(() => text() === 'two');
    el.querySelector('template')!.content.textContent = 'three';
    await waitUntil(() => text() === 'three');
  });
}
