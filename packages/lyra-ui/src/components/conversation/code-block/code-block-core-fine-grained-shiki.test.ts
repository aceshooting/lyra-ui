import { adoptedClipboardProbe } from '../../../../test/contracts/adopted-clipboard.js';
import { fixture, expect, html, waitUntil, aTimeout, oneEvent } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block-core.js';
import '../../../translations/ar/conversation.js';
import '../../../translations/ar/shared.js';
import type { LyraCodeBlockCore } from '../../lr-code-block-core.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { expect as cacheExpect, fixture as cacheFixture, html as cacheHtml, waitUntil as cacheWaitUntil } from '@open-wc/testing';
import '../../lr-code-block-core.js';
import type { LyraCodeBlockCore as CacheCodeBlock } from '../../lr-code-block-core.js';
import {
  loadShikiHighlighterCore as cacheLoad,
  resolvedShikiLanguages as cacheResolve,
  type ShikiLanguageInput as CacheLanguage,
  type ShikiHighlighterCore as CacheCore,
} from './shiki-types.js';

const sharedJsonLanguages = { json: jsonGrammar };

async function el2Ready(el: LyraCodeBlockCore): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}

describe("copy button", () => {
  it("fires lr-copy with the raw code and writes it to the clipboard, then reverts the confirmation label after the timeout", async function () {
    this.timeout(5000);
    const writes: string[] = [];
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) => (writes.push(text), Promise.resolve()),
      },
      configurable: true,
    });

    try {
      const el = (await fixture(
        html`<lr-code-block-core .code=${"const x = 1;"}></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;
      expect(button.textContent!.trim()).to.equal("Copy");

      const listener = oneEvent(el, "lr-copy");
      button.click();
      const { detail } = await listener;
      expect(detail).to.deep.equal({ ok: true, text: "const x = 1;" });
      expect(Object.isFrozen(detail)).to.be.true;
      expect(writes).to.deep.equal(["const x = 1;"]);
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copied!");

      await waitUntil(() => button.textContent!.trim() === "Copy", "the copied feedback never reverted", { timeout: 5000 });
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("uses the adopted owner clipboard and timer and fails closed while ownerless", async () => {
    const probe = adoptedClipboardProbe();
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless');
    const nativeMainSetTimeout = window.setTimeout;
    let ownerlessMainTimers = 0;
    const el = (await fixture(
      html`<lr-code-block-core
        .code=${"const owner = true;"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const button = el.shadowRoot!.querySelector(
      '[part~="copy-button"]'
    ) as HTMLButtonElement;

    try {
      probe.frameDocument.body.append(probe.frameDocument.adoptNode(el));
      await el.updateComplete;
      const copied = oneEvent(el, "lr-copy");
      button.click();
      await copied;
      await el.updateComplete;
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.deep.equal(["const owner = true;"]);
      expect(probe.frameTimers).to.be.greaterThan(0);

      el.remove();
      ownerlessDocument.adoptNode(el);
      window.setTimeout = ((
        handler: TimerHandler,
        timeout?: number,
        ...args: unknown[]
      ) => {
        ownerlessMainTimers++;
        return nativeMainSetTimeout(handler, timeout, ...args);
      }) as typeof window.setTimeout;
      button.click();
      await Promise.resolve();
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.have.length(1);
      expect(ownerlessMainTimers).to.equal(0);
    } finally {
      el.remove();
      window.setTimeout = nativeMainSetTimeout;
      probe.close();
    }
  });

  it("fires lr-copy-error, not lr-copy, when navigator.clipboard is unavailable", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });

    try {
      const el = (await fixture(
        html`<lr-code-block-core .code=${"const x = 1;"}></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;

      let copied = false;
      el.addEventListener("lr-copy", () => {
        copied = true;
      });
      const genericError = oneEvent(el, "lr-error");
      const listener = oneEvent(el, "lr-copy-error");
      button.click();
      const { detail } = await listener;
      await genericError;
      expect(detail).to.include({
        ok: false,
        text: "const x = 1;",
        reason: "unsupported",
      });
      expect((detail as { error: unknown }).error).to.be.instanceOf(Error);
      expect(Object.isFrozen(detail)).to.be.true;
      expect(copied).to.be.false;
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy failed");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("fires lr-copy-error when navigator.clipboard throws synchronously", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      get() {
        throw new Error("blocked by permissions policy");
      },
      configurable: true,
    });

    try {
      const el = (await fixture(
        html`<lr-code-block-core .code=${"const x = 1;"}></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;

      let copied = false;
      el.addEventListener("lr-copy", () => {
        copied = true;
      });
      const listener = oneEvent(el, "lr-copy-error");
      button.click();
      const { detail } = await listener;
      expect(detail).to.include({
        ok: false,
        text: "const x = 1;",
        reason: "failed",
      });
      expect((detail as { error: Error }).error.message).to.equal(
        "blocked by permissions policy"
      );
      expect(copied).to.be.false;
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("does not render a copy button while without-copy-button is set", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy-button
        .code=${"x"}
        filename="x.ts"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.shadowRoot!.querySelector('[part~="copy-button"]') == null).to.be
      .true;
  });
});

describe("collapsible / collapsed", () => {
  it("renders no toggle when collapsible is false, and the body is always visible", async () => {
    const el = (await fixture(
      html`<lr-code-block-core .code=${"x"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.shadowRoot!.querySelector('[part="toggle"]') == null).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hidden
    ).to.be.false;
  });

  it("hides the body when collapsible and collapsed, and toggling the header button flips it, firing lr-toggle", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        collapsible
        collapsed
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    expect(body.hidden).to.be.true;
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
    expect(toggle.getAttribute("aria-controls")).to.equal(body.id);

    let firing = oneEvent(el, "lr-toggle");
    toggle.click();
    let event = await firing;
    await el.updateComplete;
    expect(el.collapsed).to.be.false;
    expect(body.hidden).to.be.false;
    expect(toggle.getAttribute("aria-expanded")).to.equal("true");
    expect((event as CustomEvent).detail).to.deep.equal({ expanded: true });

    firing = oneEvent(el, "lr-toggle");
    toggle.click();
    event = await firing;
    await el.updateComplete;
    expect(el.collapsed).to.be.true;
    expect(body.hidden).to.be.true;
    expect((event as CustomEvent).detail).to.deep.equal({ expanded: false });
  });

  it("allows a cancelable request to veto mutation and the committed event", async () => {
    const el = (await fixture(
      html`<lr-code-block-core collapsible code="x"></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    let commits = 0;
    el.addEventListener("lr-toggle", () => commits++);
    el.addEventListener("lr-toggle-request", (event) => event.preventDefault());
    const requested = oneEvent(el, "lr-toggle-request");
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    const event = (await requested) as CustomEvent<{ expanded: boolean }>;
    await el.updateComplete;
    expect(event.cancelable).to.be.true;
    expect(event.defaultPrevented).to.be.true;
    expect(event.detail).to.deep.equal({ expanded: false });
    expect(el.collapsed).to.be.false;
    expect(commits).to.equal(0);
  });
});

describe("header content", () => {
  it("shows filename as visible header text when set", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        filename="app.ts"
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(
      el.shadowRoot!.querySelector('[part="filename"]')!.textContent!.trim()
    ).to.equal("app.ts");
  });

  it("renders no header at all when there is nothing to put in it", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy-button
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.shadowRoot!.querySelector('[part="header"]') == null).to.be.true;
  });

  it("applies max-height as a CSS custom property on the body", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        max-height="10rem"
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(
      body.style.getPropertyValue("--lr-code-block-max-height").trim()
    ).to.equal("10rem");
  });

  it("applies a direct-host max-height hook independently of the attribute", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        style="--lr-code-block-max-height: 43px"
        without-copy-button
        .code=${"a\nb\nc\nd"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(el.hasAttribute("max-height")).to.be.false;
    expect(getComputedStyle(body).maxBlockSize).to.equal("43px");
  });
});

describe("shiki dark-theme signal", () => {
  it('marks part="body" as dark-theme once the resolved --lr-color-text is lighter than --lr-color-surface', async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
      >
        <lr-code-block-core></lr-code-block-core>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.getAttribute("data-dark-theme")).to.equal("true");
  });

  it('does not mark part="body" as dark-theme with the default light --lr-color-* fallbacks', async () => {
    const el = (await fixture(
      html`<lr-code-block-core></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.hasAttribute("data-dark-theme")).to.be.false;
  });

  it("refreshes after a live CSSOM token mutation", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#202020; --lr-theme-color-surface-default:#f8f8f8;"
      >
        <lr-code-block-core></lr-code-block-core>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.hasAttribute("data-dark-theme")).to.be.false;
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty("--lr-theme-color-text-normal", "#f2f2f2");
    wrapper.style.setProperty("--lr-theme-color-surface-default", "#1a1a1a");
    await waitUntil(() => body.getAttribute("data-dark-theme") === "true");
  });

  it("resolves highlighted token paint from the light and component-resolved dark Shiki palettes", async function () {
    this.timeout(20_000);

    async function firstDarkAwareSpan(
      wrapperStyle: string
    ): Promise<{ span: HTMLElement; body: Element }> {
      const wrapper = (await fixture(html`
        <div data-lr-theme-scope style=${wrapperStyle}>
          <lr-code-block-core
            language="json"
            .languages=${sharedJsonLanguages}
            .code=${'{"answer":42}'}
          ></lr-code-block-core>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector(
        "lr-code-block-core"
      ) as LyraCodeBlockCore;
      await waitUntil(
        () => el.shadowRoot!.querySelectorAll(".shiki").length === 1,
        "highlighted core output never appeared",
        { timeout: 15000 }
      );
      const body = el.shadowRoot!.querySelector('[part="body"]')!;
      const spans = Array.from(
        el.shadowRoot!.querySelectorAll<HTMLElement>('[part="pre"] span')
      );
      const span = spans.find(
        (candidate) => candidate.style.getPropertyValue("--shiki-dark") !== ""
      );
      expect(span !== undefined).to.be.true;
      return { span: span!, body };
    }

    const light = await firstDarkAwareSpan("");
    expect(light.body.hasAttribute("data-dark-theme")).to.be.false;
    expect(getComputedStyle(light.span).color).to.equal(light.span.style.color);

    const dark = await firstDarkAwareSpan(
      "--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
    );
    expect(dark.body.getAttribute("data-dark-theme")).to.equal("true");
    const probe = document.createElement("span");
    probe.setAttribute("style", dark.span.getAttribute("style")!);
    probe.style.color = "var(--shiki-dark, inherit)";
    dark.span.parentElement!.appendChild(probe);
    const expectedDarkColor = getComputedStyle(probe).color;
    probe.remove();
    expect(getComputedStyle(dark.span).color).to.equal(expectedDarkColor);
    expect(getComputedStyle(dark.span).color).to.not.equal(
      dark.span.style.color
    );
  });
});

describe("lean/full parity with <lr-code-block>", () => {
  // <lr-code-block>'s own willUpdate()/updated() both chain to super with the changed map, with a
  // comment stating why (a future mixin layered under the class must still run). Its lean sibling
  // silently dropped both chain-ups, which is exactly the kind of drift `code-block-shared.ts`
  // exists to end -- these assertions pin the chain-up on the lean variant too.
  it("chains willUpdate()/updated() to the base class with the changed map", async () => {
    const proto = LyraElement.prototype as unknown as Record<string, unknown>;
    const hadWillUpdate = Object.prototype.hasOwnProperty.call(
      proto,
      "willUpdate"
    );
    const hadUpdated = Object.prototype.hasOwnProperty.call(proto, "updated");
    const originalWillUpdate = proto["willUpdate"];
    const originalUpdated = proto["updated"];
    const willUpdateArgs: unknown[] = [];
    const updatedArgs: unknown[] = [];
    proto["willUpdate"] = function (changed: unknown): void {
      willUpdateArgs.push(changed);
    };
    proto["updated"] = function (changed: unknown): void {
      updatedArgs.push(changed);
    };
    try {
      const el = (await fixture(
        html`<lr-code-block-core
          .code=${"const answer = 42;"}
        ></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      el.code = "const answer = 43;";
      await el.updateComplete;
      // Compare counts/shapes only -- never a DOM node as chai's actual/expected.
      expect(
        willUpdateArgs.length,
        "super.willUpdate() was never reached"
      ).to.be.greaterThan(0);
      expect(
        updatedArgs.length,
        "super.updated() was never reached"
      ).to.be.greaterThan(0);
      expect(willUpdateArgs.every((arg) => arg instanceof Map)).to.be.true;
      expect(updatedArgs.every((arg) => arg instanceof Map)).to.be.true;
    } finally {
      if (hadWillUpdate) proto["willUpdate"] = originalWillUpdate;
      else delete proto["willUpdate"];
      if (hadUpdated) proto["updated"] = originalUpdated;
      else delete proto["updated"];
    }
  });
});

let cacheGrammarSequence = 0;

function cacheGrammar() {
  const name = `lyra-cache-${++cacheGrammarSequence}`;
  return { name, scopeName: `source.${name}`, patterns: [{ match: 'alpha', name: 'keyword.control' }] };
}

function cacheOwn(grammar: CacheLanguage): Record<string, CacheLanguage> {
  const element = document.createElement('lr-code-block-core') as CacheCodeBlock;
  element.languages = { example: grammar };
  // `languages` accepts lazy loaders as well as resolved grammars; resolve back down to the
  // already-loaded subset, exactly as the component itself does before seeding a core.
  return cacheResolve(element.languages);
}

function cacheFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value)))
      if ('value' in descriptor) cacheFreeze(descriptor.value);
    Object.freeze(value);
  }
  return value;
}

function cacheRender(core: CacheCore, language: string): string {
  return core.codeToHtml('alpha', { lang: language, theme: 'github-light' });
}

// These tests use the real optional peer. Dispose only their unique, locally owned grammar cores.
describe('fine-grained Shiki immutable snapshot reuse', () => {
  const cores = new Set<CacheCore>();
  const load = async (map: Record<string, CacheLanguage>) => {
    const core = await cacheLoad(map);
    cacheExpect(core !== null).to.equal(true);
    cores.add(core!);
    return core!;
  };
  afterEach(() => {
    for (const core of cores) {
      const disposable = core as CacheCore & { dispose?: () => void };
      disposable.dispose?.();
    }
    cores.clear();
  });

  it('shares the actual core across twelve equal detached component grammar snapshots', async () => {
    const grammar = cacheGrammar();
    const maps = Array.from({ length: 12 }, () => cacheOwn(grammar));
    cacheExpect(new Set(maps).size).to.equal(12);
    cacheExpect(maps.every(map => Object.isFrozen(map) && Object.isFrozen(map['example']))).to.equal(true);
    const promises = maps.map(map => cacheLoad(map));
    for (const core of await Promise.all(promises)) if (core) cores.add(core);
    cacheExpect(new Set(promises).size).to.equal(1);
    const core = await load(maps[0]!);
    cacheExpect(cacheRender(core, grammar.name)).to.contain('alpha');
    cacheExpect(await load(maps[11]!) === core).to.equal(true);
  });

  it('preserves caller isolation, same-source no-op, and replacement grammar contents', async () => {
    const grammar = cacheGrammar();
    const source = { example: grammar };
    const element = document.createElement('lr-code-block-core') as CacheCodeBlock;
    element.languages = source;
    const retained = element.languages;
    const first = await load(cacheResolve(retained));
    const firstHtml = cacheRender(first, grammar.name);
    grammar.patterns[0]!.name = 'string.quoted';
    element.languages = source;
    cacheExpect(element.languages === retained).to.equal(true);
    cacheExpect(cacheRender(first, grammar.name)).to.equal(firstHtml);
    element.languages = { ...source };
    const second = await load(cacheResolve(element.languages));
    cacheExpect(second === first).to.equal(false);
    cacheExpect(cacheRender(second, grammar.name) === firstHtml).to.equal(false);
    cacheExpect(await load(cacheOwn(grammar)) === second).to.equal(true);
  });

  it('preserves map and grammar-array order when duplicate grammar names have different rules', async () => {
    const grammar = cacheGrammar();
    const other = { ...grammar, patterns: [{ match: 'alpha', name: 'string.quoted' }] };
    const ordered = await load(cacheFreeze({ first: grammar, second: other }));
    const reversed = await load(cacheFreeze({ second: other, first: grammar }));
    cacheExpect(ordered === reversed).to.equal(false);
    cacheExpect(cacheRender(ordered, grammar.name) === cacheRender(reversed, grammar.name)).to.equal(false);
    const array = await load(cacheOwn([grammar, other]));
    const reverseArray = await load(cacheOwn([other, grammar]));
    cacheExpect(array === reverseArray).to.equal(false);
    cacheExpect(cacheRender(array, grammar.name) === cacheRender(reverseArray, grammar.name)).to.equal(false);
  });

  it('keeps mutable input maps on their existing identity cache', async () => {
    const grammar = cacheGrammar();
    const map = { example: grammar };
    const first = await load(map);
    cacheExpect(await load(map) === first).to.equal(true);
    cacheExpect(await load({ example: grammar }) === first).to.equal(false);
  });

  for (const [label, decorate] of [
    ['callbacks', (grammar: ReturnType<typeof cacheGrammar>) => ({ ...grammar, marker: () => 1 })],
    ['symbol properties', (grammar: ReturnType<typeof cacheGrammar>) => ({ ...grammar, [Symbol.for('lyra-cache-marker')]: true })],
    ['custom prototypes', (grammar: ReturnType<typeof cacheGrammar>) => Object.assign(Object.create({ marker: true }), grammar)],
    ['accessors', (grammar: ReturnType<typeof cacheGrammar>) => Object.defineProperty({ ...grammar }, 'marker', { get() { throw new Error('cache must not read grammar getters'); } })],
  ] as const) {
    it(`uses identity-only fallback for grammar ${label}`, async () => {
      const grammar = cacheGrammar();
      const firstMap = cacheFreeze({ example: decorate(grammar) });
      const secondMap = cacheFreeze({ example: decorate(grammar) });
      const first = await load(firstMap);
      cacheExpect(await load(firstMap) === first).to.equal(true);
      cacheExpect(await load(secondMap) === first).to.equal(false);
      cacheExpect(cacheRender(first, grammar.name)).to.contain('alpha');
    });
  }

  it('uses identity-only fallback for cyclic grammar metadata without recursing forever', async () => {
    const grammar = cacheGrammar();
    const makeMap = () => {
      const value: ReturnType<typeof cacheGrammar> & { marker?: unknown } = { ...grammar };
      Object.defineProperty(value, 'marker', { value });
      Object.freeze(value.patterns[0]); Object.freeze(value.patterns); Object.freeze(value);
      return Object.freeze({ example: value });
    };
    const map = makeMap();
    const first = await load(map);
    cacheExpect(await load(map) === first).to.equal(true);
    const second = await load(makeMap());
    cacheExpect(second === first).to.equal(false);
    cacheExpect(cacheRender(first, grammar.name)).to.contain('alpha');
    cacheExpect(cacheRender(second, grammar.name)).to.equal(cacheRender(first, grammar.name));
  });

  it('never disposes live callers when the eight-entry recent index evicts their map', async () => {
    const originalGrammar = cacheGrammar();
    const originalMap = cacheOwn(originalGrammar);
    const original = await load(originalMap);
    for (let index = 0; index < 9; index += 1) {
      const core = await load(cacheOwn(cacheGrammar()));
      (core as CacheCore & { dispose(): void }).dispose();
      cores.delete(core);
    }
    cacheExpect(await load(originalMap) === original).to.equal(true);
    cacheExpect(cacheRender(original, originalGrammar.name)).to.contain('alpha');
    const replacement = await load(cacheOwn(originalGrammar));
    cacheExpect(replacement === original).to.equal(false);
    cacheExpect(cacheRender(original, originalGrammar.name)).to.contain('alpha');
  });

  it('keeps connected owners usable after an equivalent component disconnects and reconnects', async () => {
    const grammar = cacheGrammar();
    const container = await cacheFixture<HTMLDivElement>(cacheHtml`<div>
      <lr-code-block-core language=${grammar.name} .languages=${{ [grammar.name]: grammar }} .code=${'alpha'}></lr-code-block-core>
      <lr-code-block-core language=${grammar.name} .languages=${{ [grammar.name]: grammar }} .code=${'alpha'}></lr-code-block-core>
    </div>`);
    const [first, second] = Array.from(container.children) as CacheCodeBlock[];
    await cacheWaitUntil(() => !!first?.shadowRoot?.querySelector('pre.shiki') && !!second?.shadowRoot?.querySelector('pre.shiki'));
    const shared = await load(cacheResolve(first!.languages));
    cacheExpect(await load(cacheResolve(second!.languages)) === shared).to.equal(true);
    first!.remove();
    second!.code = 'alpha alpha';
    await second!.updateComplete;
    await cacheWaitUntil(() => second!.shadowRoot?.querySelector('pre.shiki')?.textContent?.includes('alpha alpha') === true);
    container.append(first!);
    await cacheWaitUntil(() => !!first!.shadowRoot?.querySelector('pre.shiki'));
    cacheExpect(await load(cacheResolve(first!.languages)) === shared).to.equal(true);
  });
});

describe("fill chain (block-size)", () => {
  it("fills a bounded parent through the base and body chain with no header", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 240px; inline-size: 320px">
        <lr-code-block-core
          style="block-size: 100%"
          without-copy-button
          .code=${"const answer = 42;"}
        ></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const expected = wrapper.getBoundingClientRect().height;

    expect(el.shadowRoot!.querySelector('[part="header"]') === null, 'no header should render').to.be.true;
    expect(el.getBoundingClientRect().height, "host").to.be.closeTo(
      expected,
      1
    );
    expect(base.getBoundingClientRect().height, "base").to.be.closeTo(
      expected,
      1
    );
    // The body fills the base's CONTENT box, not the wrapper: the base is border-box and carries its
    // own border and padding, so the body is exactly that much shorter than the wrapper.
    const baseStyle = getComputedStyle(base);
    const baseContentHeight =
      base.clientHeight -
      parseFloat(baseStyle.paddingBlockStart) -
      parseFloat(baseStyle.paddingBlockEnd);
    expect(body.getBoundingClientRect().height, "body").to.be.closeTo(
      baseContentHeight,
      1
    );
    expect(baseContentHeight, "base content box is smaller than the wrapper").to.be.lessThan(expected);
  });

  it("keeps a header inside a definite-height host instead of overflowing it, with body filling what's left", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 240px; inline-size: 320px">
        <lr-code-block-core
          style="block-size: 100%"
          filename="answer.ts"
          .code=${"const answer = 42;"}
        ></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const expected = wrapper.getBoundingClientRect().height;

    expect(base.getBoundingClientRect().height, "base").to.be.closeTo(
      expected,
      1
    );
    expect(
      header.getBoundingClientRect().height + body.getBoundingClientRect().height,
      "header + body stay within the host instead of overflowing it"
    ).to.be.closeTo(expected, 2);
  });

  it("leaves an ordinary auto-height host content-sized, so the fill chain is a no-op by default", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy-button
        .code=${"const answer = 42;"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(
      body.getBoundingClientRect().height,
      "still the intrinsic content height, not stretched to the viewport"
    ).to.be.lessThan(200);
  });

  it("keeps max-height capping the body inside a definite-height host", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 400px; inline-size: 320px">
        <lr-code-block-core
          without-copy-button
          max-height="3rem"
          style="block-size: 100%"
          .code=${Array.from({ length: 20 }, (_, index) => `line ${index}`).join(
            "\n"
          )}
        ></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const max = parseFloat(getComputedStyle(body).maxBlockSize);
    expect(
      body.getBoundingClientRect().height,
      "the max-height attribute still caps the body, not the host's own 400px"
    ).to.be.at.most(max + 0.5);
    expect(getComputedStyle(body).overflowY).to.equal("auto");
  });
});

describe('languages lazy grammar loaders', () => {
  let lazySequence = 0;
  function lazyGrammar() {
    const name = `lyra-lazy-${++lazySequence}`;
    return { name, scopeName: `source.${name}`, patterns: [{ match: 'alpha', name: 'keyword.control' }] };
  }

  it('resolves a loader entry and highlights, calling it exactly once across a re-render', async () => {
    const grammar = lazyGrammar();
    let calls = 0;
    const languages = {
      [grammar.name]: () => {
        calls += 1;
        return Promise.resolve(grammar);
      },
    };
    const el = (await fixture(
      html`<lr-code-block-core
        language=${grammar.name}
        .languages=${languages}
        .code=${'alpha'}
      ></lr-code-block-core>`,
    )) as LyraCodeBlockCore;
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, undefined, { timeout: 8000 });
    expect(calls, 'the loader must run exactly once').to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="code"]')!.innerHTML).to.contain('alpha');

    // Re-render (a code change, not a languages/language change) must not re-invoke the loader --
    // ensureShikiLanguageLoaded() memoizes per (core, key).
    el.code = 'alpha alpha';
    await el.updateComplete;
    // wait-reason: asserts the memoized loader is not re-invoked by a later re-render
    await aTimeout(50);
    expect(calls, 'a later re-render must not re-invoke an already-resolved loader').to.equal(1);
  });

  it('unwraps a { default } ES module namespace shape returned by the loader', async () => {
    const grammar = lazyGrammar();
    const languages = { [grammar.name]: () => Promise.resolve({ default: grammar }) };
    const el = (await fixture(
      html`<lr-code-block-core
        language=${grammar.name}
        .languages=${languages}
        .code=${'alpha'}
      ></lr-code-block-core>`,
    )) as LyraCodeBlockCore;
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, undefined, { timeout: 8000 });
    expect(el.shadowRoot!.querySelector('[part="code"]')!.innerHTML).to.contain('alpha');
  });

  it('a function value survives the languages ownership snapshot by reference', async () => {
    const loader = () => Promise.resolve(lazyGrammar());
    const el = (await fixture(
      html`<lr-code-block-core .languages=${{ demo: loader }}></lr-code-block-core>`,
    )) as LyraCodeBlockCore;
    expect(typeof el.languages['demo']).to.equal('function');
    expect(el.languages['demo']).to.equal(loader);
  });

  it('falls back to plain text without throwing when a loader rejects', async () => {
    const grammar = lazyGrammar();
    const languages = { [grammar.name]: () => Promise.reject(new Error('network down')) };
    // ensureShikiLanguageLoaded()'s catch() reports a rejected loader through a one-time
    // console.warn by design, so capture it rather than letting the expected diagnostic reach a
    // strict-console lane -- and assert it, since that warning is the contract for how the
    // failure surfaces. The dedupe key is cleared first so the assertion holds on a retry too.
    (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(
      'lyra-shiki-lazy-language-source-failed',
    );
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    let el: LyraCodeBlockCore;
    try {
      el = (await fixture(
        html`<lr-code-block-core
          language=${grammar.name}
          .languages=${languages}
          .code=${'alpha'}
        ></lr-code-block-core>`,
      )) as LyraCodeBlockCore;
      type Internals = { shikiReady: boolean };
      await waitUntil(() => (el as unknown as Internals).shikiReady, undefined, { timeout: 8000 });
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.map((w) => String(w[0])).join('\n')).to.include(
      'could not load a lazy `languages` grammar loader',
    );
    expect(el.shadowRoot!.querySelector('.shiki') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.include('alpha');
  });
});

describe('shiki engine seam public reachability', () => {
  it('re-exports setShikiCoreEngine from the public lr-code-block-core.js entry, not only shiki-types.js', async () => {
    // A consumer asked for a callable engine seam. Before this, the function was
    // only importable from the internal `shiki-types.js` support module, which has no
    // package.json#exports entry at all -- so no consumer-supported path could ever reach it.
    const entry = (await import('../../lr-code-block-core.js')) as { setShikiCoreEngine?: unknown };
    expect(typeof entry.setShikiCoreEngine).to.equal('function');
  });
});

describe('template whitespace', () => {
  const TAG = 'lr-code-block-core';
  type CodeBlockElement = LyraCodeBlockCore;
  const source = '{\n  "answer": 42\n}';

  async function mountPlain(attributes = ''): Promise<CodeBlockElement> {
    const wrapper = await fixture<HTMLElement>(
      `<div ${attributes}><${TAG} line-numbers activatable-lines></${TAG}></div>`,
    );
    const el = wrapper.firstElementChild as CodeBlockElement;
    el.code = source;
    await el.updateComplete;
    return el;
  }

  async function mountHighlighted(): Promise<CodeBlockElement> {
    const wrapper = await fixture<HTMLElement>(`<div><${TAG} line-numbers activatable-lines></${TAG}></div>`);
    const el = wrapper.firstElementChild as CodeBlockElement;
    el.languages = { json: jsonGrammar };
    el.code = source;
    el.language = 'json';
    await waitUntil(() => !!el.shadowRoot!.querySelector('pre.shiki'), 'real Shiki output', { timeout: 10000 });
    await el.updateComplete;
    return el;
  }

  const lineButtons = (el: CodeBlockElement): HTMLElement[] =>
    Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="line-button"]'));

  /** The resolved --lr-icon-button-size, in px, measured on a probe inside the host. */
  function iconButtonSizePx(el: CodeBlockElement): number {
    const probe = document.createElement('div');
    probe.style.inlineSize = 'var(--lr-icon-button-size)';
    el.shadowRoot!.appendChild(probe);
    const size = probe.getBoundingClientRect().width;
    probe.remove();
    return size;
  }

  function sourceOffset(el: CodeBlockElement): number {
    const line = el.shadowRoot!.querySelector<HTMLElement>('[data-line="1"]')!;
    const lineSource = line.querySelector<HTMLElement>('.line-source')!;
    return lineSource.getBoundingClientRect().left - line.getBoundingClientRect().left;
  }

  it('renders the plain activatable gutter with exact numbers and no template whitespace', async () => {
    const el = await mountPlain();
    expect(el.shadowRoot!.querySelector('pre.shiki') === null).to.be.true;
    expect(lineButtons(el).map((button) => button.textContent)).to.deep.equal(['1', '2', '3']);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    expect(lineButtons(el)[0]!.getBoundingClientRect().width).to.be.closeTo(iconButtonSizePx(el), 1);
    const plainOffset = sourceOffset(el);

    const highlighted = await mountHighlighted();
    expect(sourceOffset(highlighted)).to.be.closeTo(plainOffset, 1);
  });

  it('keeps the plain gutter exact under dir="rtl" with localized digits', async () => {
    // Arabic-Indic digits through the English catalog: a locale with no registered catalog would
    // log the partial-catalog fallback warning, which the strict-console lanes reject.
    const locale = 'en-u-nu-arab';
    const el = await mountPlain(`dir="rtl" lang="${locale}"`);
    const digits = [1, 2, 3].map((line) => new Intl.NumberFormat(locale).format(line));
    expect(digits[0]).to.equal('\u0661');
    await waitUntil(
      () => lineButtons(el)[0]!.textContent === digits[0],
      'localized digits on the plain gutter',
    );
    expect(lineButtons(el).map((button) => button.textContent)).to.deep.equal(digits);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    expect(lineButtons(el)[0]!.getBoundingClientRect().width).to.be.closeTo(iconButtonSizePx(el), 1);
    await expect(el).to.be.accessible();
  });
});
