import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { richTextFragmentHtml, sanitizeRichTextHtml, type RichTextImagePolicy } from './rich-text-sanitize.js';

const TAGS = ['p', 'h1', 'h2', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'hr', 'br', 'strong', 'b', 'em', 'i',
  'u', 's', 'del', 'a', 'img', 'div', 'span', 'script', 'style', 'iframe', 'svg', 'math', 'form', 'input', 'table', 'td', 'noscript', 'template'];
const ATTRS = ['href', 'src', 'alt', 'start', 'style', 'onclick', 'onerror', 'class', 'id', 'target', 'rel', 'srcset', 'data-x', 'data-pm-slice', 'xlink:href'];
const VALUES = ['https://x.test/', 'http://x.test/', 'javascript:alert(1)', 'data:text/html,x', '/rel', 'mailto:a@b.test', 'blob:https://x.test/1', 'x" onload="y', '3', 'color:red', '0 0 ["heading",{"level":"script"}]'];

const ALLOWED_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'hr', 'br',
  'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'a', 'img', 'div']);
const ALLOWED_ATTRS = new Set(['href', 'src', 'alt', 'start']);

interface Tree { tag: string; attrs: [string, string][]; children: (Tree | string)[] }

const tree: fc.Arbitrary<Tree | string> = fc.letrec<{ node: Tree | string }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.string({ maxLength: 8 }),
    fc.record({
      tag: fc.constantFrom(...TAGS),
      attrs: fc.array(fc.tuple(fc.constantFrom(...ATTRS), fc.constantFrom(...VALUES)), { maxLength: 3 }),
      children: fc.array(tie('node'), { maxLength: 3 }),
    }),
  ),
})).node;

function markup(node: Tree | string): string {
  if (typeof node === 'string') return node.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
  const attrs = node.attrs.map(([name, value]) => ` ${name}="${value.replace(/"/g, '&quot;')}"`).join('');
  return `<${node.tag}${attrs}>${node.children.map(markup).join('')}</${node.tag}>`;
}

function run(input: string, images: RichTextImagePolicy): string {
  return richTextFragmentHtml(sanitizeRichTextHtml(DOMPurify, input, { images, document }).content);
}

/** Every tag and attribute name in serialized output, read back by an independent parser. */
function inventory(html: string): { tags: string[]; attrs: string[]; urls: string[] } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const tags: string[] = [];
  const attrs: string[] = [];
  const urls: string[] = [];
  for (const element of doc.body.querySelectorAll('*')) {
    tags.push(element.localName);
    for (const attr of element.attributes) {
      attrs.push(attr.name);
      if (attr.name === 'href' || attr.name === 'src') urls.push(attr.value);
    }
  }
  return { tags, attrs, urls };
}

describe('sanitizeRichTextHtml (properties)', () => {
  it('only ever emits allowlisted tags and attributes, never a style', async () => {
    await fc.assert(fc.property(fc.array(tree, { maxLength: 4 }), fc.constantFrom<RichTextImagePolicy>('none', 'remote'), (nodes, images) => {
      const output = run(nodes.map(markup).join(''), images);
      const { tags, attrs, urls } = inventory(output);
      expect(tags.filter((tag) => !ALLOWED_TAGS.has(tag) || (tag === 'img' && images === 'none'))).to.deep.equal([]);
      expect(attrs.filter((attr) => !ALLOWED_ATTRS.has(attr))).to.deep.equal([]);
      expect(/<div[^>]/.test(output), 'a wrapper keeps no attribute').to.equal(false);
      expect(urls.filter((url) => /^\s*(?:javascript|data|blob|vbscript):/i.test(url))).to.deep.equal([]);
    }), propertyRuns());
  });

  it('is idempotent', async () => {
    await fc.assert(fc.property(fc.array(tree, { maxLength: 4 }), fc.constantFrom<RichTextImagePolicy>('none', 'remote'), (nodes, images) => {
      const once = run(nodes.map(markup).join(''), images);
      expect(run(once, images)).to.equal(once);
    }), propertyRuns());
  });
});
