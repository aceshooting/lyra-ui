import type { LyraMarkdown } from '../src/components/lr-markdown.js';
import { supportsCustomHighlights } from '../src/internal/text-highlights.js';

/** Whether a `text-quote` highlight painted with `tone` is currently visible, via whichever paint
 *  path this browser uses -- the CSS Custom Highlight API registers ranges with no DOM element to
 *  query, so this checks the shared `CSS.highlights` registry directly there, and falls back to the
 *  `<mark data-lr-highlight-tone>` element the fallback path creates otherwise. Mirrors
 *  `text-highlights.test.ts`'s own branching. */
export function highlightPainted(el: LyraMarkdown, tone = "accent"): boolean {
  if (supportsCustomHighlights()) {
    const registry = (
      globalThis as unknown as {
        CSS: { highlights: Map<string, { size: number }> };
      }
    ).CSS.highlights;
    return (registry.get(`lr-highlight-${tone}`)?.size ?? 0) > 0;
  }
  return (
    el.shadowRoot!.querySelector(
      `[part="content"] mark[data-lr-highlight-tone="${tone}"]`
    ) !== null
  );
}
