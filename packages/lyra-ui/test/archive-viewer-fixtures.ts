import { fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraArchiveViewer } from '../src/components/lr-archive-viewer.js';
import type JSZipType from 'jszip';

/** Adopted constructed sheets in a root that carry the archive's nested highlight rules. */
export const highlightSheetCount = (root: ShadowRoot | null | undefined): number =>
  (root?.adoptedStyleSheets ?? []).filter((sheet) =>
    Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n').includes('--lr-archive-viewer-highlight-active-outline')).length;

export function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

export async function buildZip(files: Record<string, string>, createFolders = true): Promise<ArrayBuffer> {
  const module = (await import('jszip')) as unknown as { default: new () => JSZipType };
  const zip = new module.default();
  for (const [name, content] of Object.entries(files)) zip.file(name, content, { createFolders });
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function stubFetch(buffer: ArrayBuffer, ok = true): () => void { const original = window.fetch; window.fetch = (() => Promise.resolve({ ok, status: ok ? 200 : 404, statusText: ok ? 'OK' : 'Not Found', arrayBuffer: () => Promise.resolve(buffer) } as Response)) as typeof window.fetch; return () => { window.fetch = original; }; }

export async function listingWithEntries(names: string[]): Promise<{
  el: LyraArchiveViewer;
  list: HTMLElement & {
    items: { name: string }[];
    rowHeight: number | 'auto';
    scrollToIndex(index: number, options?: { behavior?: ScrollBehavior }): void;
    updateComplete: Promise<boolean>;
  };
  restore: () => void;
}> {
  const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
  const restore = stubFetch(await buildZip(
    Object.fromEntries(names.map((name) => [name, name.endsWith('/') ? '' : 'x'])),
    false,
  ));
  el.src = 'https://example.test/archive.zip';
  await waitUntil(() => {
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as
      | { items?: unknown[]; shadowRoot?: ShadowRoot }
      | null;
    return list?.items?.length === names.length
      && list.shadowRoot?.querySelector('[part~="entry-name"]') !== null;
  });
  return {
    el,
    list: el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
      items: { name: string }[];
      rowHeight: number | 'auto';
      scrollToIndex(index: number, options?: { behavior?: ScrollBehavior }): void;
      updateComplete: Promise<boolean>;
    },
    restore,
  };
}

export async function settleVirtualList(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
