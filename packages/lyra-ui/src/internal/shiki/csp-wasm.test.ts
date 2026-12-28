import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../components/lr-code-block.js';
import type { LyraCodeBlock } from '../../components/lr-code-block.js';

// A meta policy inserted at runtime applies from that point on, for the rest of this page.
before(() => {
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = "script-src 'self'";
  document.head.append(meta);
});

it("highlights without 'wasm-unsafe-eval', and keeps a language that needs WebAssembly plain", async function () {
  this.timeout(60_000);
  const compiled = await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(() => true, () => false);
  expect(compiled, 'the policy refuses WebAssembly').to.equal(false);
  const uncaught: string[] = [];
  const record = (event: Event) => { uncaught.push(event.type); };
  window.addEventListener('error', record);
  window.addEventListener('unhandledrejection', record);
  try {
    const block = await fixture<LyraCodeBlock>(html`<lr-code-block language="typescript" .code=${'const x: number = 1;'}></lr-code-block>`);
    await waitUntil(() => block.shadowRoot!.querySelector('pre.shiki') !== null, 'typescript is highlighted', { timeout: 30_000 });
    const colours = new Set(Array.from(block.shadowRoot!.querySelectorAll<HTMLElement>('pre.shiki .line span'), (token) => token.style.color));
    expect(colours.size).to.be.greaterThan(2);

    const plain = await fixture<LyraCodeBlock>(html`<lr-code-block language="agda" .code=${'zero : Nat'}></lr-code-block>`);
    await waitUntil(() => (plain as unknown as { grammarUnavailable: boolean }).grammarUnavailable, 'agda has settled', { timeout: 30_000 });
    await plain.updateComplete;
    expect(plain.shadowRoot!.querySelector('pre.shiki') === null).to.equal(true);
    expect(plain.shadowRoot!.querySelector('.line-source')?.textContent).to.equal('zero : Nat');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(uncaught).to.deep.equal([]);
  } finally {
    window.removeEventListener('error', record);
    window.removeEventListener('unhandledrejection', record);
  }
});
