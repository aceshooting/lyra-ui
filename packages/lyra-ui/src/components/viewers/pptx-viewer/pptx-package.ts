import type { PptxFitMode, PptxRendererModule, PptxViewerAdapter } from './pptx-loader.js';
import { adaptPptxViewer } from './pptx-loader.js';
import { preparePptxContent } from './pptx-content.js';
import { assertPptxArchiveWithinLimits, pptxMetafileEntries } from './pptx-resource-guard.js';

/** Checks a `.pptx` package and turns it into the one that the renderer opens; `null` when its load went stale. */
export async function preparePptxPackage(
  source: ArrayBuffer,
  document: Document,
  limits: PptxRendererModule['RECOMMENDED_ZIP_LIMITS'],
  isStale: () => boolean,
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  await assertPptxArchiveWithinLimits(source, { signal });
  if (isStale()) return null;
  let prepared = await preparePptxContent(source, document, limits, isStale, signal);
  if (isStale()) return null;
  const metafiles = pptxMetafileEntries(prepared);
  if (metafiles) {
    const { drawPptxMetafiles } = await import('./pptx-metafiles.js');
    prepared = await drawPptxMetafiles(prepared, metafiles, document, limits, isStale, signal);
  }
  return isStale() ? null : prepared;
}

/** Opens a prepared package in the container; `null` when its load went stale. */
export async function openPptxPackage(
  module: PptxRendererModule,
  source: ArrayBuffer,
  container: HTMLElement,
  view: { fit: PptxFitMode; zoomPercent: number },
  isStale: () => boolean,
  guardLinks: (openedViewer: Awaited<ReturnType<PptxRendererModule['PptxViewer']['open']>>) => void,
): Promise<PptxViewerAdapter | null> {
  const openedViewer = await module.PptxViewer.open(source, container, {
    externalMedia: 'block',
    lazyMedia: true,
    zipLimits: module.RECOMMENDED_ZIP_LIMITS,
    listOptions: { windowed: true },
    ...(view.fit === 'contain' ? {} : { fitMode: view.fit }),
    ...(view.zoomPercent === 100 ? {} : { zoomPercent: view.zoomPercent }),
  });
  const destroyOpened = (): void => {
    const destroy = (openedViewer as { destroy?: unknown } | null | undefined)?.destroy;
    if (typeof destroy !== 'function') return;
    try { destroy.call(openedViewer); } catch { /* Retiring a malformed or superseded peer must not mask the outcome. */ }
  };
  if (isStale()) { destroyOpened(); return null; }
  const viewer = adaptPptxViewer(openedViewer);
  if (!viewer) {
    destroyOpened();
    throw new TypeError('The PPTX renderer did not expose the required viewer capabilities.');
  }
  guardLinks(openedViewer);
  return viewer;
}
