import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import '../../lr-streaming-text-core.js';
import type { LyraStreamingTextCore } from '../../lr-streaming-text-core.js';

type ComposedMarkdown = HTMLElement & { updateComplete: Promise<boolean> };

const composed = (el: LyraStreamingTextCore): ComposedMarkdown =>
  el.shadowRoot!.querySelector('lr-markdown-core') as ComposedMarkdown;

const injection = globalThis as typeof globalThis & { __lyraStreamingInjected?: boolean };

// First in this file on purpose: the Markdown dependencies are cached once complete, so the
// missing-sanitizer path must run before any later test loads the real peer.
it('fails closed to visible plain text, never raw HTML, when the DOMPurify sanitizer peer cannot load', async () => {
  expectDevWarning('lyra-dompurify-unavailable');
  expectDevWarning('lyra-markdown-dompurify-unavailable');
  __setDompurifyImporterForTesting(async () => {
    throw new Error('missing peer');
  });
  try {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-streaming-text-core') as LyraStreamingTextCore;
    el.contentMode = 'markdown';
    el.content = '**Bold** reply <img src="data:," onerror="globalThis.__lyraStreamingInjected = true">';
    const failed = oneEvent(el, 'lr-render-error');
    wrapper.append(el);
    const { detail } = await failed;
    expect(detail.error instanceof Error).to.equal(true);
    const markdown = composed(el);
    await markdown.updateComplete;
    const content = markdown.shadowRoot!.querySelector('[part="content"]')!;
    expect(content.hasAttribute('data-fallback')).to.equal(true);
    expect(content.textContent).to.contain('**Bold** reply');
    expect(markdown.shadowRoot!.querySelectorAll('img, strong').length).to.equal(0);
    expect(injection.__lyraStreamingInjected).to.equal(undefined);
  } finally {
    __setDompurifyImporterForTesting(undefined);
    delete injection.__lyraStreamingInjected;
  }
});

for (const mode of ['plain', 'progressive'] as const) {
  it(`sanitizes streamed raw HTML and refuses script links with streaming-render="${mode}"`, async () => {
    const el = await fixture<LyraStreamingTextCore>(
      html`<lr-streaming-text-core content-mode="markdown" streaming-render=${mode} coalesce-ms="0" streaming></lr-streaming-text-core>`,
    );
    const chunks = [
      'Intro <img src="data:," onerror="globalThis.__lyraStreamingInjected = true">',
      '\n\n[run](javascript:globalThis.__lyraStreamingInjected=true) <script>globalThis.__lyraStreamingInjected = true</script>',
      '\n\nRead [the docs](https://example.com/docs).',
    ];
    try {
      let text = '';
      for (const chunk of chunks) {
        text += chunk;
        el.content = text;
        await el.updateComplete;
      }
      el.streaming = false;
      await el.updateComplete;
      const markdown = composed(el);
      await waitUntil(
        () => markdown.shadowRoot?.querySelector('a[href="https://example.com/docs"]') != null,
        'the settled reply never rendered its safe link',
      );
      const root = markdown.shadowRoot!;
      expect(root.querySelectorAll('script').length).to.equal(0);
      expect(root.querySelectorAll('[onerror]').length).to.equal(0);
      expect(Array.from(root.querySelectorAll('a'), (anchor) => anchor.getAttribute('href'))).to.deep.equal([
        'https://example.com/docs',
      ]);
      expect(root.querySelector('[part="content"]')!.textContent).to.contain('run');
      expect(injection.__lyraStreamingInjected).to.equal(undefined);
    } finally {
      delete injection.__lyraStreamingInjected;
    }
  });
}

it('activates an internal link from the keyboard and reports it instead of navigating', async () => {
  const el = await fixture<LyraStreamingTextCore>(
    html`<lr-streaming-text-core
      content-mode="markdown"
      internal-link-prefix="/app/"
      .content=${'Open [settings](/app/settings) next.'}
    ></lr-streaming-text-core>`,
  );
  const markdown = composed(el);
  await waitUntil(() => markdown.shadowRoot?.querySelector('a[href="/app/settings"]') != null);
  const link = markdown.shadowRoot!.querySelector<HTMLAnchorElement>('a[href="/app/settings"]')!;
  const before = location.href;
  const activated = oneEvent(el, 'lr-link-activate');
  await focusByKeyboard(link);
  expect(link.matches(':focus-visible')).to.equal(true);
  await sendKeys({ press: 'Enter' });
  const { detail } = await activated;
  expect(detail.href).to.equal('/app/settings');
  expect(location.href).to.equal(before);
});

for (const mode of ['plain', 'markdown'] as const) {
  it(`keeps long unbroken ${mode} content inside a 320px allocation, also as a shrinking flex item`, async () => {
    const long = `https://example.com/${'segment'.repeat(40)}`;
    for (const layout of ['block', 'flex'] as const) {
      const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px; display: ${layout};"
        ><lr-streaming-text-core content-mode=${mode} .content=${`Reply ${long} done`}></lr-streaming-text-core
      ></div>`);
      const el = wrapper.querySelector('lr-streaming-text-core') as LyraStreamingTextCore;
      await el.updateComplete;
      if (mode === 'markdown') {
        const markdown = composed(el);
        await waitUntil(() => markdown.shadowRoot?.querySelector('[part~="paragraph"]') != null);
        await markdown.updateComplete;
      }
      const width = el.getBoundingClientRect().width;
      expect(width, `${layout} host width`).to.be.at.most(320.5);
      expect(wrapper.scrollWidth, `${layout} wrapper overflow`).to.be.at.most(wrapper.clientWidth);
    }
  });
}
