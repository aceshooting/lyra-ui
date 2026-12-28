import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import {
  RICH_TEXT_MAX_HTML_LENGTH,
  richTextFragmentHtml,
  richTextLinkSchemes,
  safeRichTextImageSrc,
  sanitizeRichTextHtml,
  type RichTextImagePolicy,
} from './rich-text-sanitize.js';

function clean(input: string, images: RichTextImagePolicy = 'none', linkSchemes: string | null = null) {
  const result = sanitizeRichTextHtml(DOMPurify, input, { images, linkSchemes, document });
  return { html: richTextFragmentHtml(result.content), removed: result.removed, degraded: result.degraded };
}

describe('sanitizeRichTextHtml', () => {
  it('keeps the semantic subset unchanged', () => {
    const source = '<h2>T</h2><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s> <code>c</code> <a href="https://x.test/">l</a></p>'
      + '<ul><li><p>a</p></li></ul><ol start="3"><li>b</li></ol><blockquote><p>q</p></blockquote><pre><code>x</code></pre><hr><p>a<br>b</p>';
    const result = clean(source);
    expect(result.html).to.equal(source);
    expect(result.removed).to.equal(0);
  });

  it('drops scripts, handlers, styles, forms and foreign content, counting what mattered', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['<p>a<script>alert(1)</script></p>', '<p>a</p>'],
      ['<p onclick="alert(1)" style="color:red">a</p>', '<p>a</p>'],
      // Form controls are dropped; a button's label survives only as text.
      ['<form action="/x"><input value="v"><button>b</button></form><p>a</p>', 'b<p>a</p>'],
      ['<svg><script>alert(1)</script></svg><p>a</p>', '<p>a</p>'],
      ['<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>', ''],
      ['<p>a<iframe src="https://x.test/"></iframe></p>', '<p>a</p>'],
    ];
    for (const [input, expected] of cases) {
      const result = clean(input);
      expect(result.html, input).to.equal(expected);
      expect(result.removed, input).to.be.greaterThan(0);
      expect(result.html, input).not.to.match(/on\w+=|style=|<script|<img/i);
    }
    // A namespace-confusion payload only has to come out inert; what it loses is not a user edit.
    for (const input of ['<noscript><p title="</noscript><img src=x onerror=alert(1)>">', '<svg><p><style><img src=x onerror=alert(1)>']) {
      const result = clean(input);
      expect(result.html, input).not.to.match(/on\w+=|style=|<script|<img/i);
    }
  });

  it('unwraps layout wrappers and presentational attributes without reporting them', () => {
    const result = clean('<div class="x" style="font-weight:700"><span dir="ltr">a</span></div>');
    expect(result.html).to.equal('<div>a</div>');
    expect(result.removed).to.equal(0);
  });

  it('keeps every other block as a separate line, without its attributes, scripts or styles', () => {
    const hostile = ' id="x" class="x" style="color:red" onclick="alert(1)" href="javascript:alert(1)" src="x" start="3" alt="x" data-type="task-list"';
    for (const tag of ['address', 'article', 'dd', 'div', 'dt', 'figcaption', 'main', 'nav', 'section', 'summary']) {
      const result = clean(`<${tag}${hostile}>One<script>alert(1)</script><style>p{}</style></${tag}><${tag}>Two</${tag}>`, 'remote');
      expect(result.html, tag).to.equal('<div>One</div><div>Two</div>');
    }
    const table = clean(`<table${hostile}><tbody><tr${hostile}><td${hostile}>A</td><td>B</td></tr></tbody></table>`);
    expect(table.html).to.equal('<div><div><div><div>A</div><div>B</div></div></div></div>');
    expect(table.removed, 'a table is still reported').to.equal(5);
    for (const [input, expected] of [
      ['<pre><div>a</div><div>b</div>c</pre>', '<pre>a\nb\nc</pre>'],
      ['<pre>a\n<div>b\n</div><div><div>c</div></div></pre>', '<pre>a\nb\nc</pre>'],
      ['<pre><code><div>a</div></code><code><div>b</div></code></pre>', '<pre><code>a\n</code><code>b</code></pre>'],
      ['<pre><div>A<br></div><div>B</div></pre>', '<pre>A\nB</pre>'],
      ['<pre><div>A</div><div><br></div><div>B</div></pre>', '<pre>A\n\nB</pre>'],
      ['<pre><div><br></div><div>B</div></pre>', '<pre><br>B</pre>'],
    ] as const) expect(clean(input).html).to.equal(expected);
  });

  it('strips data-pm-slice attributes including crafted context payloads', () => {
    const benign = clean('<p data-pm-slice="1 1 []">copied</p>');
    expect(benign.html).to.equal('<p>copied</p>');
    expect(benign.removed).to.equal(0);
    const crafted = clean('<p data-pm-slice=\'0 0 ["heading",{"level":"script"}]\'>payload</p>');
    expect(crafted.html).to.equal('<p>payload</p>');
    expect(crafted.html).not.to.contain('data-pm-slice');
  });

  it('strips unsafe and unlisted link schemes including blob: while keeping the text', () => {
    expect(clean('<a href="javascript:alert(1)">x</a>').html).to.equal('<a>x</a>');
    expect(clean('<a href="data:text/html,<b>x</b>">x</a>').html).to.equal('<a>x</a>');
    expect(clean('<a href="blob:https://x.test/1">x</a>', 'none', 'blob https').html).to.equal('<a>x</a>');
    expect(clean('<a href="blob:https://x.test/1">x</a>', 'none', 'blob https').removed).to.equal(1);
    expect(clean('<a href="java\tscript:alert(1)">x</a>').removed).to.be.greaterThan(0);
    expect(clean('<a href="/relative">x</a>').html).to.equal('<a href="/relative">x</a>');
    expect(clean('<a href="mailto:a@b.test">x</a>').html).to.equal('<a href="mailto:a@b.test">x</a>');
    expect(clean('<a href="http://x.test/">x</a>', 'none', 'https').html).to.equal('<a>x</a>');
    expect(clean('<a href="/relative">x</a>', 'none', 'https').html).to.equal('<a>x</a>');
    expect(clean('<a href="https://x.test/" target="_blank" rel="opener">x</a>').html)
      .to.equal('<a href="https://x.test/">x</a>');
  });

  it('drops every image unless remote https images are allowed', () => {
    expect(clean('<p><img src="https://x.test/a.png" alt="a"></p>')).to.deep.equal({ html: '<p></p>', removed: 1, degraded: false });
    expect(clean('<p><img src="https://x.test/a.png" alt="a" srcset="https://y.test/b.png 2x"></p>', 'remote').html)
      .to.equal('<p><img src="https://x.test/a.png" alt="a"></p>');
    for (const src of ['http://x.test/a.png', 'data:image/png;base64,AAAA', 'blob:https://x.test/1', '/local.png', 'javascript:alert(1)']) {
      const result = clean(`<p><img src="${src}"></p>`, 'remote');
      expect(result.html, src).to.equal('<p></p>');
      expect(result.removed, src).to.be.greaterThan(0);
    }
  });

  it('reduces oversized input to plain text paragraphs', () => {
    const big = `<p onclick="x()">${'a'.repeat(RICH_TEXT_MAX_HTML_LENGTH)}</p><script>alert(1)</script>`;
    const result = clean(big);
    expect(result.degraded).to.equal(true);
    expect(result.removed).to.equal(1);
    expect(result.html.startsWith('<p>aaa')).to.equal(true);
    expect(result.html).not.to.contain('script');
    expect(result.html).not.to.contain('onclick');
  });

  it('parses into inert content that never loads images', () => {
    const result = sanitizeRichTextHtml(DOMPurify, '<p><img src="https://x.test/a.png"></p>', { images: 'remote', document });
    expect(result.content.ownerDocument === document).to.equal(false);
    expect(result.content.ownerDocument.defaultView).to.equal(null);
  });
});

describe('rich text URL helpers', () => {
  it('admits only absolute https images', () => {
    expect(safeRichTextImageSrc('https://x.test/a.png')).to.equal('https://x.test/a.png');
    expect(safeRichTextImageSrc(' https://x.test/a.png ')).to.equal('https://x.test/a.png');
    expect(safeRichTextImageSrc('http://x.test/a.png')).to.equal(null);
    expect(safeRichTextImageSrc('a.png')).to.equal(null);
    expect(safeRichTextImageSrc(42)).to.equal(null);
  });

  it('defaults link schemes to https, http, mailto and relative, never admitting blob:', () => {
    expect([...richTextLinkSchemes(null)].sort()).to.deep.equal(['http:', 'https:', 'mailto:', 'relative']);
    expect([...richTextLinkSchemes('https, javascript, blob')]).to.deep.equal(['https:']);
    expect([...richTextLinkSchemes('blob')]).to.deep.equal([]);
  });
});

it('allows no link scheme when the attribute lists none', () => {
  for (const value of ['', '  ', ',']) expect([...richTextLinkSchemes(value)], value).to.deep.equal([]);
});
