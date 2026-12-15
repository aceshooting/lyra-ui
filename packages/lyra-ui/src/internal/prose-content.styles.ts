import { unsafeCSS, type CSSResult } from 'lit';

/** Token defaults a prose consumer can override with its own component tokens. */
export interface ProseContentTokens {
  readonly linkColor?: string;
  readonly codeFill?: string;
  readonly quoteBorderColor?: string;
}

/**
 * Typography for semantic rich content (headings, paragraphs, lists, quotes, code, rules, links and
 * images) rendered inside `scope`. Logical properties only, so lists and quotes mirror under
 * right-to-left text. `scope` and the token expressions are author-controlled CSS, never user input.
 */
export function proseContentStyles(scope: string, tokens: ProseContentTokens = {}): CSSResult {
  const link = tokens.linkColor ?? 'var(--lr-color-brand)';
  const code = tokens.codeFill ?? 'var(--lr-color-surface-raised)';
  const quote = tokens.quoteBorderColor ?? 'var(--lr-color-border)';
  return unsafeCSS(`
    ${scope} :where(p, h1, h2, h3, h4, h5, h6, blockquote, ul, ol, pre, hr) {
      margin-block: 0 var(--lr-space-s);
    }
    ${scope} > :where(:last-child) {
      margin-block-end: 0;
    }
    ${scope} :where(h1, h2, h3, h4, h5, h6) {
      line-height: var(--lr-line-height-snug);
      font-weight: var(--lr-font-weight-semibold);
    }
    ${scope} :where(h1) { font-size: var(--lr-font-size-2xl); }
    ${scope} :where(h2) { font-size: var(--lr-font-size-xl); }
    ${scope} :where(h3) { font-size: var(--lr-font-size-lg); }
    ${scope} :where(h4, h5, h6) { font-size: var(--lr-font-size-m); }
    ${scope} :where(ul, ol) {
      padding-inline-start: var(--lr-space-xl);
    }
    ${scope} :where(li > p) {
      margin-block-end: 0;
    }
    ${scope} :where(blockquote) {
      margin-inline: 0;
      padding-inline-start: var(--lr-space-m);
      border-inline-start: var(--lr-border-width-thick) solid ${quote};
      color: var(--lr-color-text-quiet);
    }
    ${scope} :where(code) {
      font-family: var(--lr-font-mono);
      font-size: var(--lr-font-size-sm);
      background: ${code};
      border-radius: var(--lr-radius-xs);
      padding-inline: var(--lr-space-2xs);
    }
    ${scope} :where(pre) {
      overflow-inline: auto;
      padding: var(--lr-space-s);
      background: ${code};
      border-radius: var(--lr-radius);
      white-space: pre-wrap;
    }
    ${scope} :where(pre code) {
      padding: 0;
      background: none;
      font-size: inherit;
    }
    ${scope} :where(hr) {
      border: 0;
      border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
    }
    ${scope} :where(a) {
      color: ${link};
      text-decoration: underline;
    }
    ${scope} :where(img) {
      max-inline-size: 100%;
      block-size: auto;
    }
  `);
}
