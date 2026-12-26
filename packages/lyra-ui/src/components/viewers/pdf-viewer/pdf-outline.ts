import type { PdfDocumentApi, PdfOutlineEntryApi } from './pdf-loader.js';

const MAX_OUTLINE_ITEMS = 10_000;
const MAX_OUTLINE_DEPTH = 100;

/** One entry of a PDF's table of contents, as returned by `getOutline()`. `page` is a 1-based page
 *  number; it's omitted when the entry's destination couldn't be resolved to a page. */
export interface PdfOutlineItem {
  title: string;
  page?: number;
  children?: PdfOutlineItem[];
}

async function resolveOutlineDestPage(
  doc: PdfDocumentApi,
  dest: unknown,
): Promise<number | undefined> {
  if (!dest) return undefined;
  try {
    const explicitDest = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    const ref = Array.isArray(explicitDest) ? explicitDest[0] : undefined;
    if (ref == null) return undefined;
    const pageIndex = typeof ref === 'number' ? ref : await doc.getPageIndex(ref);
    return Number.isInteger(pageIndex) && pageIndex >= 0 && pageIndex < doc.numPages
      ? pageIndex + 1
      : undefined;
  } catch {
    return undefined;
  }
}

async function mapOutlineItems(
  doc: PdfDocumentApi,
  rawItems: PdfOutlineEntryApi[],
  isCurrent: () => boolean,
  depth = 1,
  seen = new WeakSet<object>(),
  budget = { count: 0 },
): Promise<PdfOutlineItem[]> {
  if (depth > MAX_OUTLINE_DEPTH || budget.count >= MAX_OUTLINE_ITEMS) return [];
  const mapped: PdfOutlineItem[] = [];
  for (const rawItem of rawItems) {
    if (budget.count >= MAX_OUTLINE_ITEMS) break;
    if (!rawItem || typeof rawItem !== 'object' || seen.has(rawItem)) continue;
    seen.add(rawItem);
    budget.count++;
    const page = await resolveOutlineDestPage(doc, rawItem.dest);
    if (!isCurrent()) return [];
    const rawChildren = Array.isArray(rawItem.items) ? rawItem.items : [];
    const children = depth < MAX_OUTLINE_DEPTH
      ? await mapOutlineItems(doc, rawChildren, isCurrent, depth + 1, seen, budget)
      : [];
    mapped.push({
      title: String(rawItem.title ?? ''),
      ...(page !== undefined ? { page } : {}),
      ...(children.length > 0 ? { children } : {}),
    });
  }
  return mapped;
}

/** Maps pdf.js's `getOutline()` tree to bounded `PdfOutlineItem[]`, aborting if the document is replaced. */
export async function readPdfOutline(
  doc: PdfDocumentApi | undefined,
  isCurrent: () => boolean,
  pendingRaw?: Promise<PdfOutlineEntryApi[] | null>,
): Promise<PdfOutlineItem[]> {
  if (!doc?.getOutline) return [];
  const raw = await (pendingRaw ?? doc.getOutline());
  if (!Array.isArray(raw) || !isCurrent()) return [];
  const result = await mapOutlineItems(doc, raw, isCurrent);
  return isCurrent() ? result : [];
}
