import type { nothing, TemplateResult } from 'lit';

/** How raw HTML inside Markdown source is treated. */
export type MarkdownHtmlMode = 'sanitize' | 'escape' | 'trusted';
/** Whether a streaming Markdown tail renders as plain text or as progressively parsed blocks. */
export type MarkdownStreamingRender = 'plain' | 'progressive';

/** Decides whether a `$...$` or `$$...$$` span is a formula; `false` keeps the source text. `tex` is
 *  untrusted document text without its delimiters. */
export type MarkdownMathFilter = (tex: string, context: { readonly display: boolean }) => boolean;

/** One fenced code block, as given to a `MarkdownFenceRenderer`. */
export interface MarkdownFence {
  /** First word of the fence's info string, as written (`mermaid`). Untrusted document text. */
  readonly language: string;
  /** The complete source inside the fence, without its final line break. Untrusted document text. */
  readonly source: string;
  /** `false` when the document (or the list item or quote around the fence) ended before a closing fence. */
  readonly closed: boolean;
  /** The Markdown element showing the fence, for its document, language, direction and theme. */
  readonly host: HTMLElement;
}
/** What to show in place of the code block; `nothing`, `null` or `undefined` keeps the code block. */
export type MarkdownFenceContent = TemplateResult | Node | typeof nothing | null | undefined;
/** Renders one fence. While a returned promise is pending, or when it rejects, the code block shows. */
export type MarkdownFenceRenderer = (fence: MarkdownFence) => MarkdownFenceContent | PromiseLike<MarkdownFenceContent>;
/** Fence renderers keyed by fence language. */
export type MarkdownFenceRenderers = Readonly<Record<string, MarkdownFenceRenderer>>;
