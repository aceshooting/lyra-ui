import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import { preloadMarkdown } from '../../lr-markdown.js';

type MarkdownHost = HTMLElement & {
  content: string;
  streaming: boolean;
  codeBlockHeader: boolean;
  withoutSyntaxHighlighting: boolean;
  headingAnchors: boolean;
  updateComplete: Promise<boolean>;
};

const mounted: HTMLElement[] = [];
before(async () => { await preloadMarkdown(); });
afterEach(() => {
  for (const element of mounted.splice(0)) element.remove();
  window.getSelection()?.removeAllRanges();
});

function mount(options: Partial<MarkdownHost> = {}): MarkdownHost {
  const el = Object.assign(document.createElement('lr-markdown') as MarkdownHost, { streaming: true, withoutSyntaxHighlighting: true }, options);
  mounted.push(el);
  document.body.append(el);
  return el;
}

const root = (el: MarkdownHost): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
const markup = (el: MarkdownHost): string => root(el).innerHTML.replace(/<!--.*?-->/g, '');

/** Appends what `el` does not show yet of `source`, `size` characters at a time. */
async function stream(el: MarkdownHost, source: string, size: number, each: (shown: number) => void = () => {}): Promise<void> {
  for (let end = Math.min((el.content ?? '').length + size, source.length); ; end = Math.min(end + size, source.length)) {
    el.content = source.slice(0, end);
    await el.updateComplete;
    each(end);
    if (end === source.length) return;
  }
}

const answer = [
  '# A title with *emphasis*',
  'Some **bold words**, a `code span`, ~~old~~ and a [link to it](https://example.com/some/path).',
  '- first **point**\n- second [point](https://example.com/2)\n  - nested *item*',
  '| Name | Value |\n| --- | ---: |\n| alpha | **1** |\n| beta | 2 |',
  '```js\nconst answer = 42;\n```',
  '> a quoted `remark`',
  'The end.',
].join('\n\n');

it('renders Markdown while it streams, without raw markup, and ends as the unstreamed document', async () => {
  const el = mount();
  await stream(el, answer, 3, (end) => {
    const text = root(el).textContent;
    for (const mark of ['**', '~~', '](', '`', '| ', '---', '# ', 'https:']) {
      expect(text.includes(mark), `${JSON.stringify(mark)} shows after ${end} characters`).to.equal(false);
    }
  });
  el.streaming = false;
  await el.updateComplete;
  const whole = mount({ streaming: false, content: answer });
  await whole.updateComplete;
  expect(markup(el)).to.equal(markup(whole));
});

it('keeps the nodes and the selection of a paragraph while it arrives, settles and is followed by more', async () => {
  const el = mount();
  await stream(el, 'First words of a **strong** para', 4);
  const paragraph = root(el).querySelector('p')!;
  const text = paragraph.firstChild as Text;
  const range = document.createRange();
  range.setStart(text, 6);
  range.setEnd(text, 11);
  await stream(el, 'First words of a **strong** paragraph that ends.\n\nThen another one\n\n- and\n- a list\n', 5);
  el.streaming = false;
  await el.updateComplete;
  expect(root(el).querySelector('p') === paragraph, 'same paragraph element').to.equal(true);
  expect(range.startContainer === text && range.endContainer === text, 'same text node').to.equal(true);
  expect(range.toString()).to.equal('words');
});

it('adds each item of a long list once', async () => {
  const el = mount();
  const items = Array.from({ length: 60 }, (_, index) => `- item ${index} with **bold** text\n`).join('');
  await stream(el, items.slice(0, 40), 40);
  let added = 0, removed = 0;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      added += [...record.addedNodes].filter((node) => node.nodeName === 'LI').length;
      removed += [...record.removedNodes].filter((node) => node.nodeType === 1).length;
    }
  });
  observer.observe(root(el), { childList: true, subtree: true });
  const before = root(el).querySelectorAll('li').length;
  await stream(el, items, 40);
  await Promise.resolve();
  observer.disconnect();
  expect(added).to.equal(60 - before);
  expect(removed).to.equal(0);
});

it('catches up with a tail that is long enough to be parsed in fewer frames', async () => {
  const el = mount();
  const items = Array.from({ length: 500 }, (_, index) => `- item ${index} with some more words in it\n`).join('');
  el.content = items;
  await el.updateComplete;
  el.content = `${items}- last one`;
  await waitUntil(() => root(el).textContent.includes('last one'), 'the preview never followed the source');
  expect(root(el).querySelectorAll('li').length).to.equal(501);
});

it('highlights a code block once, whatever follows it', async () => {
  const el = mount({ withoutSyntaxHighlighting: false });
  const host = el as unknown as { tokenizePendingHighlight: (...args: unknown[]) => Promise<unknown> };
  const tokenize = host.tokenizePendingHighlight.bind(el);
  const keys: string[] = [];
  host.tokenizePendingHighlight = (...args) => {
    keys.push((args[0] as { key: string }).key);
    return tokenize(...args);
  };
  const source = `Intro.\n\n\`\`\`json\n{ "only": "once" }\n\`\`\`\n\n${'More words follow. '.repeat(20)}\n\nEnd.`;
  await stream(el, source, 10);
  await waitUntil(() => root(el).querySelector('pre span') !== null, 'the code was never highlighted', { timeout: 10_000 });
  const intro = root(el).querySelector('p');
  await stream(el, `${source} And more.\n\nAgain.`, 10);
  el.streaming = false;
  await el.updateComplete;
  expect(keys.length).to.equal(1);
  expect(root(el).querySelector('p') === intro, 'the highlight result leaves its neighbours alone').to.equal(true);
});

it('keeps the header, the copy button and its focus when an open code block settles', async () => {
  const el = mount({ codeBlockHeader: true });
  await stream(el, 'Intro.\n\n```js\nconst a = 1;\nconst b', 7);
  const button = root(el).querySelector<HTMLButtonElement>('[part="code-block-copy"]')!;
  const pre = root(el).querySelector('pre');
  button.focus();
  await stream(el, 'Intro.\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nDone.', 7);
  expect(root(el).querySelectorAll('[part="code-block-copy"]').length).to.equal(1);
  expect(el.shadowRoot!.activeElement === button, 'focus stays on the copy button').to.equal(true);
  expect(root(el).querySelector('pre') === pre, 'same code element').to.equal(true);
  expect(pre!.textContent).to.equal('const a = 1;\nconst b = 2;\n');
});

it('sanitizes every intermediate state', async () => {
  const el = mount();
  const source = 'Text <img src="data:," onerror="window.lyraPreviewLeak = 1"> and <b onclick="x()">bold</b> [go](javascript:alert(1)) end.\n\n'
    + '<div><script>window.lyraPreviewLeak = 1</script><iframe srcdoc="x"></iframe>\n\ninside\n\n</div>\n\nDone.';
  await stream(el, source, 1, (end) => {
    const unsafe = [...root(el).querySelectorAll('*')].some((node) => node.matches('script, iframe, [onerror], [onclick], [href^="javascript"]'));
    expect(unsafe, `unsafe markup after ${end} characters`).to.equal(false);
  });
  expect('lyraPreviewLeak' in window).to.equal(false);
});

it('names a table as soon as it appears and keeps it when the second one arrives', async () => {
  const el = mount();
  const table = '| a | b |\n| - | - |\n| 1 | 2 |\n';
  await stream(el, table, 5);
  const first = root(el).querySelector('[part="table-wrapper"]')!;
  const label = first.getAttribute('aria-label');
  expect(label).to.be.a('string').and.not.equal('');
  await stream(el, `${table}| 3 | 4 |\n\nand\n\n${table}`, 5);
  const wrappers = [...root(el).querySelectorAll('[part="table-wrapper"]')];
  expect(wrappers[0] === first, 'same table').to.equal(true);
  expect(new Set(wrappers.map((wrapper) => wrapper.getAttribute('aria-label'))).size).to.equal(2);
});

it('replaces what an edited source no longer holds', async () => {
  const el = mount();
  await stream(el, 'One.\n\nTwo.\n\nThree is', 6);
  el.content = 'One.\n\nOther **text';
  await el.updateComplete;
  expect([...root(el).querySelectorAll('p')].map((node) => node.textContent)).to.deep.equal(['One.', 'Other text']);
  expect(root(el).querySelector('strong')?.textContent).to.equal('text');
  el.content = '';
  await el.updateComplete;
  expect(root(el).textContent.trim()).to.equal('');
});

const tricky = [
  '# Same\n\ntext\n\n# Same\n\nSetext title\n===\n\nEnd *of* it.\n',
  '1. one\n\n   ```js\n   let a = "`";\n   ```\n\n2. two\n   - [ ] open\n   - [x] done **now**\n\nAfter.\n',
  'See [the guide][ref] and ![alt text](data:image/gif;base64,R0lGODlhAQABAAAAACw=).\n\n[ref]: /guide "Title"\n\nMore [ref].\n',
  '<div class="a">\n\ninside **html**\n\n<details><summary>S</summary>text</details>\n\n</div>\n\nAfter<br>it.\n',
  '| a | b |\n| - | :-: |\n| `x \\| y` | **1** |\n| 2 |\n\n> quote\n> - item\n>\n> > deeper\n\n---\n\n    indented\n\nPrice $5 or $6, a_b_c, 2 * 3 * 4, x < y & z.\n',
  '~~~\nno language\n~~~\n~~~js\nconst a = `~`;\n\n~~~\ntext right after ***both*** ~~gone~~\n',
];

/** The rendered nodes without template markers, so two elements can be compared whatever their history. */
function normalized(el: MarkdownHost): Node {
  const copy = root(el).cloneNode(true);
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
  const comments: ChildNode[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode as ChildNode);
  for (const comment of comments) comment.remove();
  copy.normalize();
  return copy;
}

tricky.forEach((source, index) => {
  it(`shows after every chunk what a new element shows for the same source (document ${index})`, async () => {
    const el = mount();
    for (let end = 3; ; end = Math.min(end + 5, source.length)) {
      el.content = source.slice(0, end);
      await el.updateComplete;
      const fresh = mount({ content: el.content });
      await fresh.updateComplete;
      expect(normalized(el).isEqualNode(normalized(fresh)), `after ${end}: ${markup(el)} instead of ${markup(fresh)}`).to.equal(true);
      fresh.remove();
      if (end === source.length) break;
    }
    el.streaming = false;
    await el.updateComplete;
    const whole = mount({ streaming: false, content: source });
    await whole.updateComplete;
    expect(normalized(el).textContent).to.equal(normalized(whole).textContent);
    expect(root(el).querySelectorAll('*').length).to.equal(root(whole).querySelectorAll('*').length);
  });
});

it('drops the replaced end of a fence when the stream corrects itself', async () => {
  const el = mount();
  for (const content of ['```js\na\n', '```js\na\nb', '```js\na\n```\n\nend']) {
    el.content = content;
    await el.updateComplete;
  }
  expect(root(el).querySelector('code')!.textContent!.trim()).to.equal('a');
});

it('finds the closing fence of a text that replaced a longer one while streaming', async () => {
  const el = mount();
  el.content = `\`\`\`js\n${'a'.repeat(256)}`;
  await el.updateComplete;
  el.content = '```js\nx';
  await el.updateComplete;
  el.content = '```js\nx\n```\n\n# After';
  await el.updateComplete;
  expect(root(el).querySelector('h1')?.textContent).to.equal('After');
  expect(root(el).querySelector('code')?.textContent?.trim()).to.equal('x');
});
