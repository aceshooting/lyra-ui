import { unsafeCSS, type CSSResult } from 'lit';

/**
 * Token defaults a prose consumer can override with its own component tokens. Every value is an
 * author-controlled CSS expression; an omitted one keeps the shared default.
 */
export interface ProseContentTokens {
  readonly linkColor?: string;
  readonly codeFill?: string;
  readonly quoteBorderColor?: string;
  /** Text color of quotes. */
  readonly quoteColor?: string;
  /** Block-end gap after headings, quotes, preformatted blocks and rules. */
  readonly blockGap?: string;
  /** Block-end gap after paragraphs (defaults to `blockGap`). */
  readonly paragraphGap?: string;
  /** Block-end gap after lists (defaults to `blockGap`). */
  readonly listGap?: string;
  readonly listIndent?: string;
  readonly headingMarginBlockStart?: string;
  /** Block-end gap after headings (defaults to `blockGap`). */
  readonly headingMarginBlockEnd?: string;
  readonly headingLineHeight?: string;
  readonly headingFontWeight?: string;
  /** Heading color; omitted, headings inherit. */
  readonly headingColor?: string;
  /** Heading letter spacing; omitted, headings inherit. */
  readonly headingLetterSpacing?: string;
  /** Font sizes of `h1` onward; levels past the end of the list keep the browser's size. */
  readonly headingFontSizes?: readonly string[];
  readonly codeFont?: string;
  readonly codeFontSize?: string;
  /** Inline code color; omitted, inline code inherits. */
  readonly codeColor?: string;
  readonly codeRadius?: string;
  /** Inline code border; omitted, inline code has none. */
  readonly codeBorder?: string;
  readonly codePadding?: string;
}

/**
 * Narrows which elements the shared rules reach. A qualifier is a compound selector appended to the
 * element's tag (for example `[part='heading']`), so content without it keeps the browser's own
 * styles. `false` leaves that element family entirely to the consumer.
 */
export interface ProseContentScope {
  readonly heading?: string;
  readonly quote?: string;
  readonly link?: string;
  readonly image?: string;
  /** Preformatted blocks and the code inside them. */
  readonly preformatted?: boolean;
  /** Horizontal rules. */
  readonly rule?: boolean;
  /** Paragraphs directly inside list items lose their block-end gap. */
  readonly tightListParagraphs?: boolean;
}

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;
const DEFAULT_HEADING_SIZES = [
  'var(--lr-font-size-2xl)', 'var(--lr-font-size-xl)', 'var(--lr-font-size-lg)',
  'var(--lr-font-size-m)', 'var(--lr-font-size-m)', 'var(--lr-font-size-m)',
];

/**
 * Typography for semantic rich content (headings, paragraphs, lists, quotes, code, rules, links and
 * images) rendered inside `scope`. Logical properties only, so lists and quotes mirror under
 * right-to-left text. Every rule sits in `:where()`, so it carries only the specificity of `scope`
 * and a consumer's own rules layer over it. `scope`, the tokens and the qualifiers are
 * author-controlled CSS, never user input.
 */
export function proseContentStyles(scope: string, tokens: ProseContentTokens = {}, elements: ProseContentScope = {}): CSSResult {
  const link = tokens.linkColor ?? 'var(--lr-color-brand)';
  const code = tokens.codeFill ?? 'var(--lr-color-surface-raised)';
  const quote = tokens.quoteBorderColor ?? 'var(--lr-color-border)';
  const gap = tokens.blockGap ?? 'var(--lr-space-s)';
  const headings = (qualifier: string) => HEADING_TAGS.map(tag => `${tag}${qualifier}`).join(', ');
  const h = elements.heading ?? '';
  const q = elements.quote ?? '';
  const a = elements.link ?? '';
  const img = elements.image ?? '';
  const preformatted = elements.preformatted ?? true;
  const rule = elements.rule ?? true;
  const sizes = (tokens.headingFontSizes ?? DEFAULT_HEADING_SIZES)
    .map((size, index) => `${scope} :where(${HEADING_TAGS[index]}${h}) { font-size: ${size}; }`)
    .slice(0, HEADING_TAGS.length);
  const blocks = [preformatted ? 'pre' : '', rule ? 'hr' : ''].filter(Boolean).join(', ');
  return unsafeCSS(`
    ${scope} :where(p) {
      margin-block: 0 ${tokens.paragraphGap ?? gap};
    }
    ${scope} :where(${headings(h)}) {
      margin-block: ${tokens.headingMarginBlockStart ?? '0'} ${tokens.headingMarginBlockEnd ?? gap};
      line-height: ${tokens.headingLineHeight ?? 'var(--lr-line-height-snug)'};
      font-weight: ${tokens.headingFontWeight ?? 'var(--lr-font-weight-semibold)'};
      ${tokens.headingLetterSpacing ? `letter-spacing: ${tokens.headingLetterSpacing};` : ''}
      ${tokens.headingColor ? `color: ${tokens.headingColor};` : ''}
    }
    ${sizes.join('\n    ')}
    ${scope} :where(ul, ol) {
      margin-block: 0 ${tokens.listGap ?? gap};
      padding-inline-start: ${tokens.listIndent ?? 'var(--lr-space-xl)'};
    }
    ${blocks ? `${scope} :where(${blocks}) { margin-block: 0 ${gap}; }` : ''}
    ${scope} :where(blockquote${q}) {
      margin-block: 0 ${gap};
      margin-inline: 0;
      padding-inline-start: var(--lr-space-m);
      border-inline-start: var(--lr-border-width-thick) solid ${quote};
      color: ${tokens.quoteColor ?? 'var(--lr-color-text-quiet)'};
    }
    ${scope} > :where(:last-child) {
      margin-block-end: 0;
    }
    ${(elements.tightListParagraphs ?? true) ? `${scope} :where(li > p) { margin-block-end: 0; }` : ''}
    ${scope} :where(code) {
      font-family: ${tokens.codeFont ?? 'var(--lr-font-mono)'};
      font-size: ${tokens.codeFontSize ?? 'var(--lr-font-size-sm)'};
      ${tokens.codeColor ? `color: ${tokens.codeColor};` : ''}
      background: ${code};
      ${tokens.codeBorder ? `border: ${tokens.codeBorder};` : ''}
      border-radius: ${tokens.codeRadius ?? 'var(--lr-radius-xs)'};
      padding: ${tokens.codePadding ?? '0 var(--lr-space-2xs)'};
    }
    ${preformatted ? `${scope} :where(pre) {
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
    }` : ''}
    ${rule ? `${scope} :where(hr) {
      border: 0;
      border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
    }` : ''}
    ${scope} :where(a${a}) {
      color: ${link};
      text-decoration: underline;
    }
    ${scope} :where(img${img}) {
      max-inline-size: 100%;
      block-size: auto;
    }
  `);
}
