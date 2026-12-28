import { render } from 'lit';
import { expect } from '@open-wc/testing';
import {
  CodeBlockInteractionController,
  codeBlockActiveHighlightLineSet,
  codeBlockEventLine,
  codeBlockLineAnchor,
  codeBlockLineHasFocus,
  codeBlockLineHighlightSet,
  codeBlockLineTransformer,
  parseHighlightLines,
  renderCodeBlockPlainCode,
  resolveCodeBlockPreSuppliedGrammar,
  restoreCodeBlockLineFocus,
  scrollCodeBlockToAnchor,
  tokenizeCodeBlock,
} from './code-block-shared.js';
import { SHIKI_SOURCE_MAX_CODE_UNITS, type ShikiHighlighterCore } from '../../../internal/shiki/core.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

type LitWarningRuntime = typeof globalThis & { litIssuedWarnings?: Set<string> };

function breakActiveElement(root: DocumentOrShadowRoot): () => void {
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get(): never {
      throw new Error('active-element getter failed');
    },
  });
  return () => {
    delete (root as unknown as Record<string, unknown>)['activeElement'];
  };
}

describe("parseHighlightLines", () => {
  it("parses a single range", () => {
    expect([...parseHighlightLines("3-5")].sort((a, b) => a - b)).to.deep.equal(
      [3, 4, 5]
    );
  });

  it("parses multiple comma-separated segments, tolerating whitespace", () => {
    expect(
      [...parseHighlightLines(" 3-5, 7 ")].sort((a, b) => a - b)
    ).to.deep.equal([3, 4, 5, 7]);
  });

  it("normalizes a reversed range", () => {
    expect([...parseHighlightLines("5-3")].sort((a, b) => a - b)).to.deep.equal(
      [3, 4, 5]
    );
  });

  it("merges overlapping ranges into a set with no duplicates", () => {
    expect(
      [...parseHighlightLines("1-3,2-4")].sort((a, b) => a - b)
    ).to.deep.equal([1, 2, 3, 4]);
  });

  it('uses one fixed, bounded development diagnostic without exposing highlight values', () => {
    const runtime = globalThis as LitWarningRuntime;
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const originalWarn = console.warn;
    const messages: string[] = [];
    runtime.litIssuedWarnings = new Set();
    console.warn = (...args: unknown[]) => messages.push(args.map(String).join(' '));
    try {
      expect(
        [...parseHighlightLines('2,private-highlight-value,4')].sort((a, b) => a - b)
      ).to.deep.equal([2, 4]);
      expect(
        [...parseHighlightLines('2,private-highlight-value,4')].sort((a, b) => a - b)
      ).to.deep.equal([2, 4]);
      expect(messages).to.have.lengthOf(1);
      expect(messages[0]).to.contain('highlight-lines');
      const diagnostics = messages.join('\n');
      expect(diagnostics).to.not.contain('private-highlight-value');

      messages.length = 0;
      delete runtime.litIssuedWarnings;
      expect(
        [...parseHighlightLines('2,private-highlight-value,4')].sort((a, b) => a - b)
      ).to.deep.equal([2, 4]);
      expect(messages).to.deep.equal([]);
    } finally {
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
      console.warn = originalWarn;
    }
  });

  it("returns an empty set for an empty string", () => {
    expect(parseHighlightLines("").size).to.equal(0);
  });

  it("bounds arbitrarily large ranges to the rendered line count", () => {
    expect([...parseHighlightLines("1-999999999", 3)]).to.deep.equal([1, 2, 3]);
  });
});

describe('malformed highlight boundaries', () => {
  const malformedCollections: readonly unknown[] = [
    null,
    [null],
    'not-a-collection',
    [{ id: 'missing-anchor' }],
  ];

  for (const malformed of malformedCollections) {
    const label = malformed === null ? 'null' : JSON.stringify(malformed);

    it(`ignores ${label} while building the merged line-highlight set`, () => {
      const result = codeBlockLineHighlightSet(
        '',
        malformed as readonly LyraHighlight[],
        10,
      );
      expect(result.size).to.equal(0);
    });

    it(`ignores ${label} while building the active-highlight set`, () => {
      const result = codeBlockActiveHighlightLineSet(
        malformed as readonly LyraHighlight[],
        'missing-anchor',
        10,
      );
      expect(result.size).to.equal(0);
    });
  }
});

describe("codeBlockLineTransformer", () => {
  it('normalizes scalar and absent pre classes while removing shiki tabindex', () => {
    const transformer = codeBlockLineTransformer({
      lineNumbers: true,
      activatableLines: false,
      focusedLine: 1,
      highlightedLines: new Set(),
      activeLines: new Set(),
      lineLabel: String,
      lineNumberText: String,
    });
    const scalar = { properties: { class: 'language-ts', tabindex: '0' } as Record<string, unknown> };
    const array = { properties: { class: ['language-js', 7] } as Record<string, unknown> };
    const absent = { properties: {} as Record<string, unknown> };

    transformer.pre!(scalar);
    transformer.pre!(array);
    transformer.pre!(absent);

    expect(scalar.properties['class']).to.deep.equal(['language-ts', 'line-numbers']);
    expect(scalar.properties).not.to.have.property('tabindex');
    expect(array.properties['class']).to.deep.equal(['language-js', '7', 'line-numbers']);
    expect(absent.properties['class']).to.deep.equal(['line-numbers']);
  });

  it("stamps data-line, data-highlighted, and part on a highlighted line node", () => {
    const transformer = codeBlockLineTransformer({
      lineNumbers: false,
      activatableLines: false,
      focusedLine: 1,
      highlightedLines: new Set([2]),
      activeLines: new Set(),
      lineLabel: () => "",
      lineNumberText: String,
    });
    const node = { properties: {} as Record<string, unknown> };
    transformer.line!(node, 2);
    expect(node.properties["data-line"]).to.equal("2");
    expect(node.properties["data-highlighted"]).to.equal("");
    expect(node.properties['part']).to.deep.equal(["line-highlight"]);
  });

  it("does not stamp part on a non-highlighted line", () => {
    const transformer = codeBlockLineTransformer({
      lineNumbers: false,
      activatableLines: false,
      focusedLine: 1,
      highlightedLines: new Set([2]),
      activeLines: new Set(),
      lineLabel: () => "",
      lineNumberText: String,
    });
    const node = { properties: {} as Record<string, unknown> };
    transformer.line!(node, 5);
    expect(node.properties['part']).to.equal(undefined);
    expect(node.properties["data-highlighted"]).to.equal(undefined);
  });

  it("stamps data-active for an active line", () => {
    const transformer = codeBlockLineTransformer({
      lineNumbers: false,
      activatableLines: false,
      focusedLine: 1,
      highlightedLines: new Set(),
      activeLines: new Set([3]),
      lineLabel: () => "",
      lineNumberText: String,
    });
    const node = { properties: {} as Record<string, unknown> };
    transformer.line!(node, 3);
    expect(node.properties["data-active"]).to.equal("");
  });

  it('keeps highlighted tokens in order beside a noninteractive line number', () => {
    const transformer = codeBlockLineTransformer({
      lineNumbers: true,
      activatableLines: false,
      focusedLine: 1,
      highlightedLines: new Set(),
      activeLines: new Set(),
      lineLabel: () => '',
      lineNumberText: String,
    });
    const tokens = [{ type: 'text', value: 'const ' }, { type: 'text', value: 'x' }];
    const node = { properties: {}, children: [...tokens] as unknown[] };
    transformer.line!(node, 3);
    expect(node.children).to.deep.equal([
      {
        type: 'element',
        tagName: 'span',
        properties: { class: ['line-number'], 'aria-hidden': 'true' },
        children: [{ type: 'text', value: '3' }],
      },
      {
        type: 'element',
        tagName: 'span',
        properties: { class: ['line-source'] },
        children: tokens,
      },
    ]);
  });

  it("prepends a named gutter button without turning highlighted source text into a control", () => {
    const transformer = codeBlockLineTransformer({
      lineNumbers: true,
      activatableLines: true,
      focusedLine: 2,
      highlightedLines: new Set(),
      activeLines: new Set(),
      lineLabel: (line) => `Line ${line}`,
      lineNumberText: String,
    });
    const node = {
      properties: {} as Record<string, unknown>,
      children: [] as unknown[],
    };
    transformer.line!(node, 2);
    expect(node.properties['part']).to.equal(undefined);
    expect(node.properties['role']).to.equal(undefined);
    const gutter = node.children[0] as {
      tagName: string;
      properties: Record<string, unknown>;
      children: unknown[];
    };
    expect(gutter.tagName).to.equal("button");
    expect(gutter.properties['part']).to.deep.equal(["line-button"]);
    expect(gutter.properties['tabindex']).to.equal("0");
    expect(gutter.properties["aria-label"]).to.equal("Line 2");
    const source = node.children[1] as {
      tagName: string;
      properties: Record<string, unknown>;
    };
    expect(source.tagName).to.equal("span");
    expect(source.properties['class']).to.deep.equal(["line-source"]);
  });
});

// renderCodeBlockPlainCode() replaces a formerly duplicated private method on both
// <lr-code-block> and <lr-code-block-core>. It is
// exercised here directly (in isolation from either custom element) so both components' own tests
// only need to prove they delegate to it, not re-prove its rendering logic.
describe("renderCodeBlockPlainCode", () => {
  function renderInto(
    options: Parameters<typeof renderCodeBlockPlainCode>[0]
  ): HTMLElement {
    const container = document.createElement("div");
    render(renderCodeBlockPlainCode(options), container);
    return container;
  }

  it('renders one non-interactive <span class="line"> per line, carrying data-line', () => {
    const container = renderInto({
      code: 'first\nsecond',
      lineNumbers: true,
      activatableLines: false,
      focusedLine: 1,
      highlightedLines: new Set(),
      activeLines: new Set(),
      lineLabel: (line) => `Line ${line}`,
      lineNumberText: String,
    });
    const lines = container.querySelectorAll('.line');
    expect(lines).to.have.lengthOf(2);
    expect(lines[0]!.tagName).to.equal('SPAN');
    expect(lines[0]!.getAttribute('data-line')).to.equal('1');
    expect(lines[1]!.getAttribute('data-line')).to.equal('2');
  });

  it('renders a separately named gutter button and keeps source text outside it', () => {
    const container = renderInto({
      code: 'a\nb\nc',
      lineNumbers: true,
      activatableLines: true,
      focusedLine: 2,
      highlightedLines: new Set([2]),
      activeLines: new Set(),
      lineLabel: (line) => `Line ${line}`,
      lineNumberText: String,
    });
    const buttons = container.querySelectorAll('button.line-gutter');
    expect(buttons).to.have.lengthOf(3);
    expect(buttons[0]!.getAttribute('tabindex')).to.equal('-1');
    expect(buttons[1]!.getAttribute('tabindex')).to.equal('0');
    expect(buttons[1]!.getAttribute('part')).to.equal('line-button');
    expect(buttons[1]!.getAttribute('aria-label')).to.equal('Line 2');
    expect(buttons[1]!.closest('.line')?.getAttribute('part')).to.equal(
      'line-highlight'
    );
  });
});

describe("owner-realm line interactions", () => {
  const matchMedia = (ownerWindow: Window, matches: boolean): typeof window.matchMedia => {
    const originalMatchMedia = ownerWindow.matchMedia;
    return (query: string) => {
      const nativeQuery = originalMatchMedia.call(ownerWindow, query);
      return new Proxy(nativeQuery, {
        get(target, property) {
          if (property === 'matches') return matches;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
  };

  function anchorHost(ownerDocument: Document): {
    host: Parameters<typeof scrollCodeBlockToAnchor>[0];
    readBehavior: () => ScrollBehavior | undefined;
  } {
    const root = ownerDocument.createElement("div");
    const body = ownerDocument.createElement("div");
    const line = ownerDocument.createElement("span");
    body.setAttribute("part", "body");
    line.dataset["line"] = "1";
    body.append(line);
    root.append(body);
    let behavior: ScrollBehavior | undefined;
    body.scrollTo = ((options: ScrollToOptions) => {
      behavior = options.behavior;
    }) as typeof body.scrollTo;
    return {
      host: {
        sourceCode: "line one",
        highlights: [],
        renderRoot: root,
        updateComplete: Promise.resolve(true),
      },
      readBehavior: () => behavior,
    };
  }

  it("uses an iframe-owned body's reduced-motion preference when scrolling to an anchor", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const ownerWindow = frame.contentWindow!;
    const originalTopMatchMedia = window.matchMedia;
    const originalOwnerMatchMedia = ownerWindow.matchMedia;
    const { host, readBehavior } = anchorHost(frame.contentDocument!);
    try {
      window.matchMedia = matchMedia(window, false);
      ownerWindow.matchMedia = matchMedia(ownerWindow, true);
      expect(
        await scrollCodeBlockToAnchor(host, { kind: "line-range", start: 1 })
      ).to.be.true;
      expect(readBehavior()).to.equal("instant");
    } finally {
      window.matchMedia = originalTopMatchMedia;
      ownerWindow.matchMedia = originalOwnerMatchMedia;
      frame.remove();
    }
  });

  it("fails closed to non-animated scrolling when the body belongs to an ownerless document", async () => {
    const ownerlessDocument =
      document.implementation.createHTMLDocument("ownerless");
    const originalMatchMedia = window.matchMedia;
    const { host, readBehavior } = anchorHost(ownerlessDocument);
    try {
      window.matchMedia = matchMedia(window, false);
      expect(ownerlessDocument.defaultView === null).to.be.true;
      expect(
        await scrollCodeBlockToAnchor(host, { kind: "line-range", start: 1 })
      ).to.be.true;
      expect(readBehavior()).to.equal("instant");
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("recognizes an interactive line from a foreign-realm composed path", () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    try {
      const line = frame.contentDocument!.createElement("button");
      line.dataset["line"] = "4";
      line.setAttribute("part", "line-button");
      const event = { composedPath: () => [line] } as unknown as Event;
      expect(codeBlockEventLine(event)).to.equal(4);
    } finally {
      frame.remove();
    }
  });

  it('rejects non-element and invalid line event targets', () => {
    expect(codeBlockEventLine({ composedPath: () => ['line'] } as unknown as Event)).to.equal(null);
    const button = document.createElement('button');
    button.dataset['line'] = '0';
    button.setAttribute('part', 'line-button');
    expect(codeBlockEventLine({ composedPath: () => [button] } as unknown as Event)).to.equal(null);
  });

  it('does not steal focus from an external control during line restoration', () => {
    const element = document.createElement('div');
    const root = element.attachShadow({ mode: 'open' });
    const host = Object.assign(element, { renderRoot: root });
    const line = document.createElement('button');
    line.dataset['line'] = '1';
    line.setAttribute('part', 'line-button');
    root.append(line);
    const external = document.createElement('button');
    document.body.append(host, external);
    try {
      external.focus();
      expect(restoreCodeBlockLineFocus(host, 1)).to.equal(false);
      expect(document.activeElement === external).to.equal(true);
    } finally {
      host.remove();
      external.remove();
    }
  });

  it('restores a replaced focused line when the owner document activeElement getter throws', () => {
    const element = document.createElement('div');
    const root = element.attachShadow({ mode: 'open' });
    const host = Object.assign(element, { renderRoot: root });
    const focusedLine = document.createElement('button');
    focusedLine.dataset['line'] = '1';
    focusedLine.setAttribute('part', 'line-button');
    const replacement = focusedLine.cloneNode() as HTMLButtonElement;
    root.append(focusedLine);
    document.body.append(host);
    let restore: (() => void) | undefined;
    try {
      focusedLine.focus();
      focusedLine.remove();
      root.append(replacement);
      restore = breakActiveElement(host.ownerDocument);
      let restored = false;
      expect(() => {
        restored = restoreCodeBlockLineFocus(host, 1);
      }).to.not.throw();
      expect(restored).to.equal(true);
      expect(root.activeElement === replacement).to.equal(true);
    } finally {
      restore?.();
      host.remove();
    }
  });

  it('restores a replaced focused line when a partial owner document has no activeElement', () => {
    const element = document.createElement('div');
    const root = element.attachShadow({ mode: 'open' });
    const host = Object.assign(element, { renderRoot: root });
    const focusedLine = document.createElement('button');
    focusedLine.dataset['line'] = '1';
    focusedLine.setAttribute('part', 'line-button');
    const replacement = focusedLine.cloneNode() as HTMLButtonElement;
    root.append(focusedLine);
    document.body.append(host);
    try {
      focusedLine.focus();
      focusedLine.remove();
      root.append(replacement);
      Object.defineProperty(host, 'ownerDocument', {
        configurable: true,
        value: { body: document.body },
      });
      expect(restoreCodeBlockLineFocus(host, 1)).to.equal(true);
      expect(root.activeElement === replacement).to.equal(true);
    } finally {
      delete (host as unknown as Record<string, unknown>)['ownerDocument'];
      host.remove();
    }
  });

  it('contains a throwing shadow-root activeElement getter during update focus checks', () => {
    const element = document.createElement('div');
    const root = element.attachShadow({ mode: 'open' });
    const host = Object.assign(element, { renderRoot: root });
    const line = document.createElement('button');
    line.dataset['line'] = '1';
    line.setAttribute('part', 'line-button');
    root.append(line);
    document.body.append(host);
    const restore = breakActiveElement(root);
    try {
      expect(() => codeBlockLineHasFocus(host)).to.not.throw();
      expect(codeBlockLineHasFocus(host)).to.equal(false);
      expect(() => restoreCodeBlockLineFocus(host, 1)).to.not.throw();
    } finally {
      restore();
      host.remove();
    }
  });

  it('routes delegated gutter key events through roving focus', async () => {
    const element = document.createElement('div');
    const root = element.attachShadow({ mode: 'open' });
    const host = Object.assign(element, {
      renderRoot: root,
      updateComplete: Promise.resolve(true),
      code: 'first\nsecond',
      sourceCode: 'first\nsecond',
      collapsed: false,
    });
    const code = document.createElement('code');
    root.append(code);
    const first = document.createElement('button');
    const second = document.createElement('button');
    for (const [index, button] of [first, second].entries()) {
      button.dataset['line'] = String(index + 1);
      button.setAttribute('part', 'line-button');
      code.append(button);
    }
    const focused: number[] = [];
    const controller = new CodeBlockInteractionController({
      host,
      setFocusedLine: (line) => focused.push(line),
      setJustCopied: () => undefined,
      setCopyFailed: () => undefined,
      setDarkTheme: () => undefined,
      emitLineActivate: () => undefined,
      reportCopy: () => undefined,
      emitTextSelect: () => undefined,
    });
    root.addEventListener('keydown', controller.onBodyKeyDown as EventListener);
    document.body.append(host);
    controller.syncLineButtons(1);
    try {
      await focusByKeyboard(first);
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      first.dispatchEvent(event);
      await Promise.resolve();

      expect(event.defaultPrevented).to.equal(true);
      expect(focused).to.deep.equal([2]);
      expect(root.activeElement === second).to.equal(true);
      expect(first.tabIndex).to.equal(-1);
      expect(second.tabIndex).to.equal(0);
    } finally {
      host.remove();
    }
  });
});

describe('codeBlockLineAnchor', () => {
  function renderCodeTree(source: string): { pre: HTMLPreElement; code: HTMLElement } {
    const pre = document.createElement('pre');
    render(
      renderCodeBlockPlainCode({
        code: source,
        lineNumbers: true,
        activatableLines: true,
        focusedLine: 1,
        highlightedLines: new Set(),
        activeLines: new Set(),
        lineLabel: (line) => `Line ${line}`,
        lineNumberText: String,
      }),
      pre,
    );
    document.body.append(pre);
    return { pre, code: pre.querySelector('code')! };
  }

  function firstTextNode(element: Element): Text {
    const text = Array.from(element.childNodes).find(
      (node): node is Text => node.nodeType === Node.TEXT_NODE,
    );
    if (!text) throw new Error('Expected a text node inside line-source');
    return text;
  }

  it('resolves Select-All on <code> and <pre>, single-line blocks, and ancestor child offsets', () => {
    const multi = renderCodeTree('alpha\nbeta\ngamma');
    const single = renderCodeTree('only');
    try {
      const range = document.createRange();
      range.selectNodeContents(multi.code);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 3 });

      range.selectNodeContents(multi.pre);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 3 });

      range.selectNodeContents(single.code);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 1 });

      const children = Array.from(multi.code.childNodes);
      const line2 = multi.code.querySelector('.line[data-line="2"]')!;
      const line3 = multi.code.querySelector('.line[data-line="3"]')!;
      range.setStart(multi.code, children.indexOf(line2));
      range.setEnd(multi.code, children.indexOf(line3));
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 2, end: 2 });

      // Start on <pre> padding before <code> and end mid-way through line 2.
      const line2Text = firstTextNode(line2.querySelector('.line-source')!);
      range.setStart(multi.pre, 0);
      range.setEnd(line2Text, 2);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });
    } finally {
      multi.pre.remove();
      single.pre.remove();
    }
  });

  it('resolves inter-line newline endpoints and returns null for newline-only or collapsed ranges', () => {
    const { pre, code } = renderCodeTree('alpha\nbeta\ngamma');
    try {
      const newlines = Array.from(code.childNodes).filter(
        (node): node is Text => node.nodeType === Node.TEXT_NODE && node.nodeValue === '\n',
      );
      expect(newlines.length).to.equal(2);
      const line1Text = firstTextNode(code.querySelector('.line[data-line="1"] .line-source')!);
      const line2Text = firstTextNode(code.querySelector('.line[data-line="2"] .line-source')!);

      const range = document.createRange();
      range.setStart(newlines[0]!, 0);
      range.setEnd(line2Text, 4);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 2, end: 2 });

      range.setStart(line1Text, 0);
      range.setEnd(newlines[1]!, 1);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });

      range.setStart(newlines[0]!, 0);
      range.setEnd(newlines[0]!, 1);
      expect(codeBlockLineAnchor(range)).to.equal(null);

      range.setStart(line1Text, 2);
      range.collapse(true);
      expect(codeBlockLineAnchor(range)).to.equal(null);
    } finally {
      pre.remove();
    }
  });

  it('trims a trailing line when endOffset === 0 selects zero characters on that line, without dropping earlier tokens', () => {
    const { pre, code } = renderCodeTree('alpha\nbeta\ngamma');
    try {
      const line1Text = firstTextNode(code.querySelector('.line[data-line="1"] .line-source')!);
      const line2 = code.querySelector('.line[data-line="2"]')!;
      const line2Source = line2.querySelector('.line-source')!;
      const line2Text = firstTextNode(line2Source);
      const line3 = code.querySelector('.line[data-line="3"]')!;

      // Triple-click line 1 landing at text offset 0 of line 2.
      const range = document.createRange();
      range.setStart(line1Text, 0);
      range.setEnd(line2Text, 0);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 1 });

      // Landing on line 2's .line-source at offset 0.
      range.setStart(line1Text, 0);
      range.setEnd(line2Source, 0);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 1 });

      // Landing on line 3's .line wrapper at offset 0 selects lines 1..2.
      range.setStart(line1Text, 0);
      range.setEnd(line3, 0);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });

      // Multi-token highlighted line 2: offset 0 on the second token still selected the first token.
      line2Source.replaceChildren();
      const firstToken = document.createElement('span');
      firstToken.textContent = 'const';
      const secondToken = document.createElement('span');
      secondToken.textContent = ' x';
      line2Source.append(firstToken, secondToken);

      range.setStart(line1Text, 0);
      range.setEnd(firstToken.firstChild!, 0);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 1 });

      range.setStart(line1Text, 0);
      range.setEnd(secondToken.firstChild!, 0);
      expect(codeBlockLineAnchor(range)).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });
    } finally {
      pre.remove();
    }
  });
});

describe('CodeBlockInteractionController async focus guard', () => {
  function setupControllerHost(): {
    host: HTMLDivElement & {
      renderRoot: ShadowRoot;
      updateComplete: Promise<boolean>;
      code: string;
      sourceCode: string;
    };
    root: ShadowRoot;
    buttons: HTMLButtonElement[];
    controller: CodeBlockInteractionController;
    setNextUpdate: () => (value: boolean) => void;
  } {
    const element = document.createElement('div');
    const root = element.attachShadow({ mode: 'open' });
    let pending: Promise<boolean> = Promise.resolve(true);
    const host = Object.assign(element, {
      renderRoot: root,
      get updateComplete(): Promise<boolean> {
        return pending;
      },
      set updateComplete(value: Promise<boolean>) {
        pending = value;
      },
      code: 'one\ntwo\nthree',
      sourceCode: 'one\ntwo\nthree',
    });
    const code = document.createElement('code');
    root.append(code);
    const buttons = [1, 2, 3].map((line) => {
      const button = document.createElement('button');
      button.dataset['line'] = String(line);
      button.setAttribute('part', 'line-button');
      code.append(button);
      return button;
    });
    const controller = new CodeBlockInteractionController({
      host,
      setFocusedLine: () => undefined,
      setJustCopied: () => undefined,
      setCopyFailed: () => undefined,
      setDarkTheme: () => undefined,
      emitLineActivate: () => undefined,
      reportCopy: () => undefined,
      emitTextSelect: () => undefined,
    });
    root.addEventListener('keydown', controller.onBodyKeyDown as EventListener);
    document.body.append(host);
    controller.syncLineButtons(1);
    const setNextUpdate = (): ((value: boolean) => void) => {
      let resolve!: (value: boolean) => void;
      pending = new Promise<boolean>((r) => {
        resolve = r;
      });
      return resolve;
    };
    return { host, root, buttons, controller, setNextUpdate };
  }

  it('does not steal focus when an external control is focused before updateComplete resolves', async () => {
    const { host, buttons, setNextUpdate } = setupControllerHost();
    const external = document.createElement('button');
    external.textContent = 'Outside';
    document.body.append(external);
    try {
      await focusByKeyboard(buttons[0]!);
      const resolveUpdate = setNextUpdate();
      buttons[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }),
      );
      external.focus();
      expect(document.activeElement === external).to.equal(true);
      resolveUpdate(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(document.activeElement === external).to.equal(true);
    } finally {
      host.remove();
      external.remove();
    }
  });

  it('does not let a superseded navigation move focus back after a newer key press', async () => {
    const { host, root, buttons, setNextUpdate } = setupControllerHost();
    try {
      await focusByKeyboard(buttons[0]!);
      const resolveFirst = setNextUpdate();
      buttons[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }),
      );
      const resolveSecond = setNextUpdate();
      buttons[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }),
      );
      resolveSecond(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(root.activeElement === buttons[2]).to.equal(true);

      resolveFirst(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(root.activeElement === buttons[2]).to.equal(true);
    } finally {
      host.remove();
    }
  });

  it('skips focusing when the host disconnects before updateComplete resolves', async () => {
    const { host, buttons, setNextUpdate } = setupControllerHost();
    const line2 = buttons[1]!;
    const originalFocus = line2.focus;
    let focusCalls = 0;
    line2.focus = (...args: Parameters<HTMLElement['focus']>) => {
      focusCalls += 1;
      return originalFocus.apply(line2, args);
    };
    try {
      await focusByKeyboard(buttons[0]!);
      const resolveUpdate = setNextUpdate();
      buttons[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }),
      );
      host.remove();
      resolveUpdate(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(focusCalls).to.equal(0);
    } finally {
      delete (line2 as unknown as Record<string, unknown>)['focus'];
      host.remove();
    }
  });
});

describe('line-range anchors that cannot be trusted', () => {
  const valid = { id: 'target', anchor: { kind: 'line-range', start: 2, end: 3 } } as LyraHighlight;

  it('keeps looking past a highlight whose anchor or identity cannot be read', () => {
    const unreadableAnchor = { id: 'target', get anchor(): never { throw new Error('anchor denied'); } };
    const unreadableIdentity = { get id(): never { throw new Error('identity denied'); } };
    const highlights = [unreadableIdentity, unreadableAnchor, valid] as unknown as readonly LyraHighlight[];

    expect([...codeBlockActiveHighlightLineSet(highlights, 'target', 10)]).to.deep.equal([2, 3]);
  });

  it('draws no active range for a non-finite span or a block without lines', () => {
    for (const anchor of [
      { kind: 'line-range', start: Number.NaN, end: 3 },
      { kind: 'line-range', start: 1, end: Number.POSITIVE_INFINITY },
    ]) {
      const highlights = [{ id: 'target', anchor }] as unknown as readonly LyraHighlight[];
      expect(codeBlockActiveHighlightLineSet(highlights, 'target', 10).size, JSON.stringify(anchor)).to.equal(0);
    }
    expect(codeBlockActiveHighlightLineSet([valid], 'target', 0).size).to.equal(0);
  });

  it('declines to scroll to a line when the host has no code or the line is out of range', async () => {
    const host = {
      sourceCode: undefined as unknown as string,
      highlights: [] as readonly LyraHighlight[],
      renderRoot: document.createElement('div'),
      updateComplete: Promise.resolve(true),
    };

    expect(await scrollCodeBlockToAnchor(host, { kind: 'line-range', start: 99 })).to.equal(false);
    expect(await scrollCodeBlockToAnchor({ ...host, sourceCode: 'one\ntwo' }, { kind: 'line-range', start: 0 })).to.equal(false);
    expect(await scrollCodeBlockToAnchor({ ...host, sourceCode: 'one\ntwo' }, { kind: 'line-range', start: 3 })).to.equal(false);
    expect(await scrollCodeBlockToAnchor({ ...host, sourceCode: 'one\ntwo' }, { kind: 'line-range', start: Number.NaN })).to.equal(false);
    expect(await scrollCodeBlockToAnchor({ ...host, sourceCode: 'one\ntwo' }, { kind: 'line-range', start: 1.5 })).to.equal(false);
    expect(
      await scrollCodeBlockToAnchor(
        { ...host, sourceCode: 'one\ntwo' },
        { kind: 'line-range', start: '1"]' as unknown as number },
      ),
    ).to.equal(false);
  });

  it('scrolls relative to [part="body"] rather than document offsetParent', async () => {
    const root = document.createElement('div');
    const body = document.createElement('div');
    body.setAttribute('part', 'body');
    const line = document.createElement('span');
    line.setAttribute('data-line', '2');
    body.append(line);
    root.append(body);
    Object.defineProperty(body, 'clientHeight', { configurable: true, value: 100 });
    Object.defineProperty(body, 'scrollTop', { configurable: true, value: 40 });
    body.getBoundingClientRect = () => ({ top: 300 } as DOMRect);
    line.getBoundingClientRect = () => ({ top: 420 } as DOMRect);
    Object.defineProperty(line, 'offsetTop', { configurable: true, value: 900 });
    let scrollTopTarget: number | undefined;
    body.scrollTo = ((options?: ScrollToOptions) => {
      scrollTopTarget = options?.top;
    }) as HTMLElement['scrollTo'];

    const ok = await scrollCodeBlockToAnchor(
      {
        sourceCode: 'one\ntwo\nthree',
        highlights: [],
        renderRoot: root,
        updateComplete: Promise.resolve(true),
      },
      { kind: 'line-range', start: 2 },
    );
    expect(ok).to.equal(true);
    // 40 + (420 - 300) - 100 / 2 = 110 (not offsetTop-based 850).
    expect(scrollTopTarget).to.equal(110);
  });
});

describe('resolveCodeBlockPreSuppliedGrammar', () => {
  it('ignores prototype-chain properties and preserves non-normalized map keys', () => {
    const empty: Record<string, string> = {};
    expect(resolveCodeBlockPreSuppliedGrammar(empty, 'constructor')).to.equal(undefined);
    expect(resolveCodeBlockPreSuppliedGrammar(empty, 'toString')).to.equal(undefined);
    expect(resolveCodeBlockPreSuppliedGrammar(empty, 'valueOf')).to.equal(undefined);

    const map = { MyLang: 'custom-grammar' };
    expect(resolveCodeBlockPreSuppliedGrammar(map, 'MyLang')).to.deep.equal({
      key: 'MyLang',
      source: 'custom-grammar',
    });
  });
});

describe('tokenizeCodeBlock source ceiling', () => {
  const options = {
    lang: 'ts',
    lineNumbers: false,
    activatableLines: false,
    focusedLine: 1,
    highlightedLines: new Set<number>(),
    activeLines: new Set<number>(),
    lineLabel: (line: number) => String(line),
    lineNumberText: (line: number) => String(line),
  };

  it('declines source beyond the synchronous limit without invoking the highlighter', () => {
    let calls = 0;
    const highlighter = {
      codeToHtml: () => {
        calls += 1;
        return '<pre></pre>';
      },
      getLoadedLanguages: () => [],
      loadLanguage: async () => undefined,
    } as ShikiHighlighterCore;

    expect(tokenizeCodeBlock(highlighter, { ...options, code: 'x'.repeat(SHIKI_SOURCE_MAX_CODE_UNITS + 1) })).to.equal(null);
    expect(calls).to.equal(0);
    expect(tokenizeCodeBlock(highlighter, { ...options, code: 'x'.repeat(SHIKI_SOURCE_MAX_CODE_UNITS) })).to.equal('<pre></pre>');
    expect(calls, 'the grammar is prepared once, then the source is highlighted').to.equal(2);
  });

  it('asks for token scopes unless brackets nest more than 200 deep', () => {
    const asked = (code: string): boolean => {
      let result = false;
      tokenizeCodeBlock({
        codeToHtml: (_code, given) => { result = 'includeExplanation' in given; return ''; },
        getLoadedLanguages: () => [],
        loadLanguage: async () => {},
      }, { ...options, code });
      return result;
    };
    expect(['([{'.repeat(66), '()'.repeat(300), '}'.repeat(300) + '{'.repeat(200)].map(asked)).to.deep.equal([true, true, true]);
    expect(['['.repeat(201), '([{\n'.repeat(67)].map(asked)).to.deep.equal([false, false]);
  });
});
