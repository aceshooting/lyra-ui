import type {
  AnchorResultDetail,
  AnchorTargetCapabilities,
  HighlightActivateDetail,
  LyraAnchor,
  LyraAnchorKind,
  LyraDocumentViewerEventMap,
  LyraHighlight,
  LyraHighlightTone,
  TextSelectDetail,
  } from '../src/components/lr-document-viewer.js';
import type { LyraDocumentPreview } from '../src/components/viewers/document-preview/document-preview.class.js';
// @ts-expect-error The retired constructor is available through its granular class route, not the curated root.
import type { LyraDocumentPreview as RemovedRootDocumentPreview } from '../src/lyra.js';

const anchor: LyraAnchor = { kind: 'page', page: 1 };
const kind: LyraAnchorKind = anchor.kind;
const tone: LyraHighlightTone = 'accent';
const highlight: LyraHighlight = { id: 'result', anchor, tone };
const capabilities: AnchorTargetCapabilities = { anchors: [kind], search: true };
const activated: HighlightActivateDetail = { highlightId: highlight.id };
const selected: TextSelectDetail = { text: '', anchor, rects: [] };
const result: AnchorResultDetail = { found: true };

void [capabilities, activated, selected, result];

type LoadDetail = LyraDocumentViewerEventMap['lr-load']['detail'];
const model: LoadDetail = { format: 'obj' };
const media: LoadDetail = { kind: 'video', duration: 12 };
function describeLoad(detail: LoadDetail): string {
  if (!detail) return '';
  if ('pageCount' in detail) return String(detail.pageCount);
  if ('slideCount' in detail) return String(detail.slideCount);
  if ('format' in detail) return detail.format;
  if ('kind' in detail) return detail.kind;
  return detail.language;
}
void [describeLoad(model), describeLoad(media)];

declare const preview: LyraDocumentPreview;
preview.suppressDownload = true;
declare const removedRootPreview: RemovedRootDocumentPreview;
void removedRootPreview;
