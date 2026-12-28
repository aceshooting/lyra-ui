import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import { RICH_TEXT_MAX_HTML_LENGTH, richTextFragmentHtml, richTextLinkSchemes, sanitizeRichTextHtml } from './rich-text-sanitize.js';

type Purifier = Parameters<typeof sanitizeRichTextHtml>[0];
const purifier = (sanitize: (input: string) => unknown, removed?: unknown): Purifier => ({ sanitize, removed }) as unknown as Purifier;
const options = { images: 'none', linkSchemes: null, document } as const;

describe('rich text sanitizer boundaries', () => {
  it('refuses a sanitizer that does not return markup, and keeps no text from it for oversized input', () => {
    const broken = purifier(() => document.createElement('p'));
    expect(() => sanitizeRichTextHtml(broken, '<p>a</p>', options)).to.throw(TypeError);
    const oversized = sanitizeRichTextHtml(broken, 'x'.repeat(RICH_TEXT_MAX_HTML_LENGTH + 1), options);
    expect([oversized.degraded, oversized.content.textContent]).to.deep.equal([true, '']);
  });

  it('counts only readable removal records', () => {
    const echo = (input: string): string => input;
    const counted = (removed: unknown): number => sanitizeRichTextHtml(purifier(echo, removed), '<p>a</p>', options).removed;
    expect(counted('script')).to.equal(0);
    expect(counted([null, 'script', {}, { element: document.createElement('script') }])).to.equal(1);
  });

  it('consumes the sanitized paste fragment while serializing its markup', () => {
    const { content } = sanitizeRichTextHtml(DOMPurify, '<p>A <strong>B</strong></p>', options);
    expect(richTextFragmentHtml(content)).to.equal('<p>A <strong>B</strong></p>');
    expect(content.childNodes.length).to.equal(0);
  });

  it('treats input that is not text as empty', () => {
    const result = sanitizeRichTextHtml(DOMPurify, null as unknown as string, options);
    expect([richTextFragmentHtml(result.content), result.removed]).to.deep.equal(['', 0]);
  });

  it('writes the checked address back when it differs from the authored one', () => {
    const result = sanitizeRichTextHtml(purifier((input) => input), '<a href="  https://x.test/a  ">a</a>', options);
    expect(result.content.querySelector('a')!.getAttribute('href')).to.equal('https://x.test/a');
  });

  it('admits no link scheme at all from an unusable scheme list', () => {
    expect([...richTextLinkSchemes('java script:')]).to.deep.equal([]);
  });
});
