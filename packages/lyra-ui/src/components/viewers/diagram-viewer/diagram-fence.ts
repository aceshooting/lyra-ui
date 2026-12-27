import { createElementFor, missingInScope, reportMissingFor, scopeOf } from '../../../internal/definition-registry.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { resolveLyraDirection, resolveLyraLocale } from '../../../internal/localization-runtime.js';
import { tag } from '../../../internal/prefix.js';
import type { MarkdownFenceRenderer } from '../../../internal/markdown-render-types.js';
import type { LyraDiagramFormat } from './diagram-renderer.js';
import type { LyraDiagramViewer } from './diagram-viewer.class.js';

export type {
  MarkdownFence, MarkdownFenceContent, MarkdownFenceRenderer,
} from '../../../internal/markdown-render-types.js';
export type { LyraDiagramFormat } from './diagram-renderer.js';

/** Options for `createDiagramFenceRenderer()`; each one configures the `<lr-diagram-viewer>` it creates. */
export interface DiagramFenceOptions {
  /** Diagram format. Unset detects it from the source. */
  readonly format?: LyraDiagramFormat | undefined;
  /** Accessible label of each diagram. Unset uses the viewer's own localized label. */
  readonly label?: string | undefined;
  /** Whether the viewer shows its zoom, source and copy toolbar (default `true`). */
  readonly showToolbar?: boolean | undefined;
}

/**
 * Creates a `fenceRenderers` entry that shows a fence as an `<lr-diagram-viewer>`:
 * `markdown.fenceRenderers = { mermaid: createDiagramFenceRenderer() }`.
 *
 * The viewer and its renderer load when the first closed fence is shown. The source is rendered and
 * sanitized once before the viewer appears, so an unclosed, empty, unparseable or oversized fence, or
 * a missing `dompurify` peer, keeps the ordinary code block without an error banner or announcement.
 * In a scoped registry the viewer comes from that registry. One without `lr-diagram-viewer` keeps the
 * code block, names the missing element once with `console.error`, and loads nothing for the page.
 */
export function createDiagramFenceRenderer(options: DiagramFenceOptions = {}): MarkdownFenceRenderer {
  return async ({ source, closed, host }) => {
    if (!closed || !source.trim()) return null;
    const viewerTag = tag('diagram-viewer');
    if (missingInScope(host, [viewerTag]).length > 0) {
      reportMissingFor(host, viewerTag);
      return null;
    }
    const scoped = scopeOf(host) !== undefined;
    const [diagram, { readDiagramTheme }, , sanitizer] = await Promise.all([
      import('./diagram-renderer.js'),
      import('./diagram-theme.js'),
      scoped ? undefined : import('../../lr-diagram-viewer.js'),
      loadDompurify(),
    ]);
    if (!sanitizer) return null;
    const format = options.format ?? 'auto';
    const { ownerDocument } = host;
    // Another window has its own element registry: there the viewer would stay an empty element.
    if (!scoped && !ownerDocument.defaultView?.customElements.get(viewerTag)) return null;
    try {
      const { svg } = await diagram.resolveDiagramSvg(source, format, {
        theme: readDiagramTheme(host),
        direction: resolveLyraDirection(host),
        locale: resolveLyraLocale(host),
      });
      diagram.sanitizeDiagramSvg(sanitizer, svg, ownerDocument);
    } catch {
      return null;
    }
    const rawViewer = createElementFor(host, viewerTag);
    if (!isHtmlElement(rawViewer)) return null;
    const viewer = rawViewer as LyraDiagramViewer;
    viewer.code = source;
    viewer.format = format;
    if (options.label !== undefined) viewer.label = options.label;
    viewer.withoutToolbar = !(options.showToolbar ?? true);
    // The viewer's own lifecycle events must not read as the surrounding document's.
    for (const type of ['lr-load', 'lr-zoom-change']) viewer.addEventListener(type, (event) => event.stopPropagation());
    viewer.addEventListener('lr-render-error', (event) => {
      event.stopPropagation();
      // Only a later change (a newly registered renderer) gets here: show the source, not the banner.
      viewer.withSource = true;
    });
    return viewer;
  };
}
