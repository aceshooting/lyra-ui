import type { DocxChartPlacement } from './eigenpal-charts.js';
import type { DocxTableLabels } from './engine-port.js';
import type { DocxSelectionLease, DocxSession } from './types.js';

/** Component-only hooks registered by `InternalDocxSession` so UI modules avoid eagerly importing `session.ts`. */
export interface InternalDocxSessionBridge {
  refreshTableLabels(labels: DocxTableLabels): boolean;
  charts(): readonly DocxChartPlacement[];
  setZoom(zoom: number | 'fit'): boolean;
  selectedImageElement(): HTMLElement | null;
  paragraphIndexes(): ReadonlyMap<string, number> | null;
  leaseActive(lease: DocxSelectionLease | null): boolean;
  hasContent(): boolean;
  pendingInput(): boolean;
  onContentLeftOut(listener: () => void): void;
}

const bridges = new WeakMap<DocxSession, InternalDocxSessionBridge>();

export function registerInternalDocxSession(session: DocxSession, bridge: InternalDocxSessionBridge): void {
  bridges.set(session, bridge);
}

/** Component-only localization bridge; deliberately absent from the public package barrels. */
export function refreshInternalDocxTableLabels(session: DocxSession, labels: DocxTableLabels): boolean {
  return bridges.get(session)?.refreshTableLabels(labels) ?? false;
}

/** Component-only chart bridge; absent from the public package barrels. */
export function internalDocxCharts(session: DocxSession | null): readonly DocxChartPlacement[] {
  return session ? bridges.get(session)?.charts() ?? [] : [];
}

/** Component-only zoom bridge; absent from the public package barrels. */
export function setInternalDocxZoom(session: DocxSession | null, zoom: number | 'fit'): boolean {
  return session ? bridges.get(session)?.setZoom(zoom) ?? false : false;
}

/** Component-only painted-image bridge for resize handles; absent from the public package barrels. */
export function internalDocxSelectedImageElement(session: DocxSession | null): HTMLElement | null {
  return session ? bridges.get(session)?.selectedImageElement() ?? null : null;
}

/** Component-only bridge for annotating painted body paragraphs. */
export function internalDocxParagraphIndexes(session: DocxSession): ReadonlyMap<string, number> | null {
  return bridges.get(session)?.paragraphIndexes() ?? null;
}

/** Component-only: whether the document holds anything to lose; true when nobody can tell. */
export function internalDocxHasContent(session: DocxSession | null): boolean {
  return session ? bridges.get(session)?.hasContent() ?? true : false;
}

/** Component-only: whether a paste or drop was accepted that is not in the document, and so not in its snapshot, yet. */
export function internalDocxPendingInput(session: DocxSession | null): boolean {
  return session ? bridges.get(session)?.pendingInput() ?? false : false;
}

/** Component-only: calls `listener` after a paste or drop from which something did not reach the document. */
export function onInternalDocxContentLeftOut(session: DocxSession, listener: () => void): void {
  bridges.get(session)?.onContentLeftOut(listener);
}

/** Component-only bridge checking whether a retained selection lease is still active in the session. */
export function internalDocxLeaseActive(session: DocxSession | null, lease: DocxSelectionLease | null): boolean {
  const bridge = session ? bridges.get(session) : undefined;
  return bridge ? bridge.leaseActive(lease) : true;
}
