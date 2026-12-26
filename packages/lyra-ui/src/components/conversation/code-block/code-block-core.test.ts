import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block-core.js';
import '../../../translations/ar/conversation.js';
import '../../../translations/ar/shared.js';
import type { LyraCodeBlockCore } from '../../lr-code-block-core.js';
import { __setShikiHighlighterCoreLoaderForTesting, type ShikiLanguageInput } from '../../../internal/shiki/core.js';
import '../../lr-code-block-core.js';

async function el2Ready(el: LyraCodeBlockCore): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}

describe("lr-code-block-core under a right-to-left document", () => {
  function glyphs(root: Node, needle: string): DOMRect {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = (node as Text).data.indexOf(needle);
      if (index === -1) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      return range.getClientRects()[0] ?? range.getBoundingClientRect();
    }
    throw new Error(`text ${JSON.stringify(needle)} not rendered`);
  }
  const code = "int main() {\n  std::cout << \"A deliberately long line that must scroll horizontally inside the body of the block\";\n  short();\n}\n";

  async function mount(dir: "rtl" | "ltr", filename = "./src/main.cpp", lineNumbers = false): Promise<HTMLElement> {
    const host = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 360px">
      <lr-code-block-core .languages=${{}} language="c++" filename=${filename} ?line-numbers=${lineNumbers} .code=${code}></lr-code-block-core>
    </div>`);
    const el = host.querySelector("lr-code-block-core") as HTMLElement & { updateComplete: Promise<boolean> };
    await el.updateComplete;
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="body"]')?.textContent?.includes("short")));
    return el;
  }

  it("lays the body out left-to-right from the start of the code while the header follows the page", async () => {
    const el = await mount("rtl");
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(getComputedStyle(body).direction).to.equal("ltr");
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="header"]')!).direction).to.equal("rtl");
    const rect = body.getBoundingClientRect();
    const first = glyphs(body, "short");
    expect(first.left).to.be.within(rect.left, rect.right);
    expect(first.right).to.be.within(rect.left, rect.right);
  });

  it("keeps the language badge and file name in their own character order", async () => {
    const el = await mount("rtl");
    const language = el.shadowRoot!.querySelector<HTMLElement>('[part="language"]')!;
    expect(glyphs(language, "c").left).to.be.lessThan(glyphs(language, "+").left);
    const filename = el.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!;
    expect(filename.textContent).to.equal("./src/main.cpp");
    expect(glyphs(filename, ".").left).to.be.lessThan(glyphs(filename, "src").left);
    const arabic = await mount("rtl", "تقرير.md");
    const arabicName = arabic.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!;
    expect(arabicName.textContent).to.equal("تقرير.md");
    expect(glyphs(arabicName, "تقرير").left).to.be.greaterThan(glyphs(arabicName, "md").left);
  });

  it("places the file name at the header start and the copy control after it", async () => {
    const el = await mount("rtl");
    const filename = el.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!.getBoundingClientRect();
    const copy = el.shadowRoot!.querySelector<HTMLElement>('[part~="copy-button"]')!.getBoundingClientRect();
    expect(copy.right).to.be.at.most(filename.left + 0.5);
  });

  it("keeps the line-number gutter at the physical left under RTL", async () => {
    const el = await mount("rtl", "./src/main.cpp", true);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const number = glyphs(body, "1");
    expect(number.left).to.be.lessThan(glyphs(body, "short").left);
    expect(number.left - body.getBoundingClientRect().left).to.be.lessThan(body.getBoundingClientRect().width / 2);
  });

  it("is unchanged in a left-to-right document and passes axe under RTL", async () => {
    const ltr = await mount("ltr");
    expect(getComputedStyle(ltr.shadowRoot!.querySelector('[part="body"]')!).direction).to.equal("ltr");
    expect(getComputedStyle(ltr.shadowRoot!.querySelector('[part="header"]')!).direction).to.equal("ltr");
    const rtl = await mount("rtl");
    await expect(rtl).to.be.accessible();
  });
});

describe('unsized host in a stretched grid row', () => {
  it('stays content-sized beside siblings, while an explicit host size still fills', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 400px">
        <div style="display: grid">
          <div class="row">
            <div style="block-size: 40px"></div>
            <lr-code-block-core class="subject" without-copy></lr-code-block-core>
            <div style="block-size: 40px"></div>
          </div>
        </div>
        <lr-code-block-core class="reference" without-copy></lr-code-block-core>
        <div class="bounded" style="block-size: 480px">
          <lr-code-block-core
            class="filled"
            style="block-size: 100%"
            without-copy
          ></lr-code-block-core>
        </div>
      </div>
    `);
    const subject = wrapper.querySelector<HTMLElement>('.subject')!;
    const reference = wrapper.querySelector<HTMLElement>('.reference')!;
    const filled = wrapper.querySelector<HTMLElement>('.filled')!;
    await Promise.all([subject, reference, filled].map((el) => el2Ready(el as LyraCodeBlockCore)));
    expect(
      subject.getBoundingClientRect().height,
      'unsized host ignores sibling height',
    ).to.be.closeTo(reference.getBoundingClientRect().height, 1);
    expect(filled.getBoundingClientRect().height, 'explicitly sized host fills').to.be.closeTo(
      480,
      1,
    );
  });
});

it('patches highlighted line parts on engines without Element.part', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'part')!;
  const el = document.createElement('lr-code-block-core'); el.code = 'first\nsecond'; document.body.append(el);
  const errors: unknown[] = [];
  const onError = (event: PromiseRejectionEvent) => { errors.push(event.reason); event.preventDefault(); };
  window.addEventListener('unhandledrejection', onError);
  try {
    await el.updateComplete;
    Object.defineProperty(Element.prototype, 'part', { configurable: true, get: () => undefined });
    el.highlightLines = '2'; await el.updateComplete;
    el.highlightLines = '1'; await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll('.line[data-line]')];
    expect(errors.length).equal(0);
    expect(lines.map((line) => line.hasAttribute('data-highlighted'))).deep.equal([true, false]);
  } finally {
    Object.defineProperty(Element.prototype, 'part', descriptor);
    window.removeEventListener('unhandledrejection', onError);
    el.remove();
  }
});

describe('code-block-core grammar lookup, loader lifecycle, and stale-token guards', () => {
  it('ignores Object.prototype keys like constructor/toString and skips eager loading when unmapped', async () => {
    let loaderCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(async () => {
      loaderCalls += 1;
      return null;
    });
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.language = 'constructor';
    el.code = 'const a = 1;';
    el.languages = {};
    document.body.append(el);
    try {
      await el.updateComplete;
      await aTimeout(0);
      expect(loaderCalls).to.equal(0);
      expect(el.matches(':state(error)')).to.equal(true);
      expect(el.matches(':state(loading)')).to.equal(false);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it('highlights concrete grammars registered under a non-normalized key', async () => {
    const el = await fixture<LyraCodeBlockCore>(html`
      <lr-code-block-core language="MyJson" code='{"ok": true}' .languages=${{ MyJson: jsonGrammar }}></lr-code-block-core>
    `);
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, 'non-normalized concrete key highlighted', {
      timeout: 15_000,
    });
    expect(el.matches(':state(highlighted)')).to.equal(true);
  });

  it('skips eager core loading without a language and avoids a duplicate failing load when core resolves null', async () => {
    let loaderCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(async () => {
      loaderCalls += 1;
      return null;
    });
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.languages = { json: jsonGrammar };
    el.code = '{"a":1}';
    document.body.append(el);
    try {
      await el.updateComplete;
      await aTimeout(0);
      expect(loaderCalls, 'no language set: skip eager load').to.equal(0);

      el.language = 'json';
      await waitUntil(() => el.matches(':state(error)'), 'error state reached');
      // Disconnect past DeferredTeardown, then reconnect without changing reactive props so only
      // connectedCallback() triggers the load; a null core must not call syncHighlight() a second time.
      el.remove();
      await aTimeout(0);
      loaderCalls = 0;
      document.body.append(el);
      await waitUntil(
        () => (el as unknown as { shikiReady: boolean }).shikiReady,
        'shikiReady settled after reconnect',
      );
      await aTimeout(20);
      expect(el.matches(':state(error)')).to.equal(true);
      expect(loaderCalls).to.equal(1);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it('emits lr-load { highlighted: false } again when switching between two unavailable languages', async () => {
    const el = await fixture<LyraCodeBlockCore>(html`<lr-code-block-core code="x"></lr-code-block-core>`);
    const loads: boolean[] = [];
    el.addEventListener('lr-load', (event) => loads.push(event.detail.highlighted));

    el.language = 'missing-a';
    await el.updateComplete;
    el.language = 'missing-b';
    await el.updateComplete;
    expect(loads).to.deep.equal([false, false]);
  });

  it('invalidates an in-flight mapped loader when language is cleared before shikiReady settles', async () => {
    let resolveCore!: (value: import('../../../internal/shiki/core.js').ShikiHighlighterCore | null) => void;
    const pending = new Promise<import('../../../internal/shiki/core.js').ShikiHighlighterCore | null>((resolve) => {
      resolveCore = resolve;
    });
    __setShikiHighlighterCoreLoaderForTesting(() => pending);
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.language = 'json';
    el.languages = { json: jsonGrammar };
    el.code = '{"stale":true}';
    document.body.append(el);
    try {
      await el.updateComplete;
      el.language = '';
      await el.updateComplete;
      resolveCore({
        codeToHtml: (code: string) => `<pre class="shiki"><code>${code}</code></pre>`,
        getLoadedLanguages: () => ['json'],
        loadLanguage: async () => undefined,
      } as unknown as import('../../../internal/shiki/core.js').ShikiHighlighterCore);
      await aTimeout(20);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.shiki') === null).to.equal(true);
      expect(el.matches(':state(highlighted)')).to.equal(false);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it('keeps aria-busy and skeleton while a lazy grammar loader is pending after core settles, and calls core once when it resolves null', async () => {
    let resolveCore!: (value: import('../../../internal/shiki/core.js').ShikiHighlighterCore | null) => void;
    const corePromise = new Promise<import('../../../internal/shiki/core.js').ShikiHighlighterCore | null>((resolve) => {
      resolveCore = resolve;
    });
    let resolveGrammar!: (grammar: ShikiLanguageInput) => void;
    const grammarPromise = new Promise<ShikiLanguageInput>((resolve) => {
      resolveGrammar = resolve;
    });
    let coreCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(() => {
      coreCalls += 1;
      return corePromise;
    });

    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.language = 'lazy-core-check';
    el.code = '{"ok":true}';
    el.languages = { 'lazy-core-check': () => grammarPromise };
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.getAttribute('aria-busy')).to.equal('true');
      expect(el.shadowRoot!.querySelector('lr-skeleton') !== null).to.equal(true);
      expect(coreCalls).to.equal(1);

      resolveCore({
        codeToHtml: (code: string) => `<pre class="shiki" part="pre"><code part="code">${code}</code></pre>`,
        getLoadedLanguages: () => ['lazy-core-check'],
        loadLanguage: async () => undefined,
      });
      await aTimeout(0);
      await el.updateComplete;

      // Core settled, but the lazy grammar loader is still pending: skeleton and aria-busy stay.
      expect(el.getAttribute('aria-busy')).to.equal('true');
      expect(el.shadowRoot!.querySelector('lr-skeleton') !== null).to.equal(true);
      expect(coreCalls).to.equal(1);

      resolveGrammar(jsonGrammar);
      await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, 'lazy grammar highlighted');
      await el.updateComplete;
      expect(el.hasAttribute('aria-busy')).to.equal(false);
      expect(el.shadowRoot!.querySelector('lr-skeleton') === null).to.equal(true);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }

    // Initial mount when loadShikiHighlighterCore resolves null must invoke it once, not twice.
    let nullCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(async () => {
      nullCalls += 1;
      return null;
    });
    const nullEl = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    nullEl.language = 'json';
    nullEl.code = '{"a":1}';
    nullEl.languages = { json: jsonGrammar };
    document.body.append(nullEl);
    try {
      await waitUntil(() => nullEl.matches(':state(error)'), 'null core reaches error state');
      await aTimeout(20);
      expect(nullCalls).to.equal(1);
    } finally {
      nullEl.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });
});
