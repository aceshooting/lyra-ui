import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';

// A page whose modules evaluated Lit before the hydration entry has no hydration support in Lit.
for (const support of [true, false]) for (const fails of [false, true]) for (const direct of [false, true]) {
  it(`keeps the rendered nodes through later updates ${support ? 'with' : 'without'} hydration support when the chunk ${
    fails ? 'fails' : 'loads'}, ${direct ? 'rendered before it settles' : 'with two updates waiting for it'}`, async () => {
    const result = await inNewPage<Record<string, unknown>>(`
      if (${support}) await load('hydration.ts');
      const { LyraElement } = await load('internal/lyra-element.ts');
      class Served extends LyraElement {
        static properties = { step: { type: Number } };
        constructor() { super(); this.step = 0; }
        render() { return 'step ' + this.step; }
        updated() {
          this.kept ??= [...this.shadowRoot.childNodes];
          // The next update is requested while a second one still waits.
          if (this.step === 0) this.step = 1;
        }
      }
      const holder = document.createElement('div');
      holder.setHTMLUnsafe('<served-steps><template shadowrootmode="open"><!--lit-part-->step 0<!--/lit-part--></template></served-steps>');
      document.body.append(holder);
      const host = holder.firstElementChild;
      customElements.define('served-steps', Served);
      const early = host.hasUpdated;
      if (${direct}) host.performUpdate();
      else void host.scheduleUpdate();
      await Promise.resolve();
      releaseChunk();
      await settle(host);
      const texts = [host.shadowRoot.textContent];
      host.step = 2;
      await settle(host);
      texts.push(host.shadowRoot.textContent);
      const nodes = [...host.shadowRoot.childNodes];
      return { early, texts, kept: host.kept.length > 0 && host.kept.every((node) => nodes.includes(node)) };
    `, { held: { path: 'internal/lyra-element-hydration', fails } });
    expect(result).to.deep.equal({ early: false, texts: ['step 1', 'step 2'], kept: true });
  });
}
