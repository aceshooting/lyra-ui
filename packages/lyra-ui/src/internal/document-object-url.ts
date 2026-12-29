type OwnerWindow = Window & typeof globalThis;

// The URL constructor identifies the realm even when an iframe's WindowProxy survives navigation.
const documents = new WeakMap<typeof URL, Map<string, Blob>>();
const rasterMimeTypes = new Set([
  'image/apng', 'image/avif', 'image/bmp', 'image/gif', 'image/jpeg', 'image/png',
  'image/tiff', 'image/vnd.microsoft.icon', 'image/webp', 'image/x-icon',
]);
const mediaMimeType = /^(audio|video)\/[a-z0-9][a-z0-9.+-]*$/;
const binaryMimeType = 'application/octet-stream';

/** `data` under a type that only a picture or media player reads, or a neutral one, so that opening it
 *  as a page never runs its markup. */
export function passiveBlob(data: Blob): Blob {
  const mime = data.type.split(';', 1)[0]!.trim();
  const type = rasterMimeTypes.has(mime) || mediaMimeType.test(mime) ? mime : binaryMimeType;
  return data.type === type ? data : data.slice(0, data.size, type);
}

/** One stable object URL per document source owner. Consumers clear it when the source or
 * connection ends. Native sinks see a passive MIME type so navigation cannot execute markup. */
export class DocumentObjectUrl {
  private entry?: { readonly URL: typeof URL; readonly url: string; readonly data: Blob };

  get(view: OwnerWindow | null, data: Blob): string {
    const URL = view?.URL;
    if (this.entry?.URL === URL && this.entry?.data === data) return this.entry.url;
    this.clear();
    if (!URL || typeof URL.createObjectURL !== 'function' || typeof URL.revokeObjectURL !== 'function') return '';

    const url = URL.createObjectURL(passiveBlob(data));
    const entries = documents.get(URL) ?? new Map<string, Blob>();
    entries.set(url, data);
    documents.set(URL, entries);
    this.entry = { URL, url, data };
    return url;
  }

  clear(): void {
    const entry = this.entry;
    if (!entry) return;
    this.entry = undefined;
    documents.get(entry.URL)?.delete(entry.url);
    entry.URL.revokeObjectURL(entry.url);
  }
}

/** A fresh local response for a live URL minted by Lyra in this realm. Its declared length
 * feeds the same early size checks as a fetched body. */
export function readDocumentObjectUrl(view: OwnerWindow | null, url: unknown): Response | undefined {
  if (!view || typeof url !== 'string') return undefined;
  const data = documents.get(view.URL)?.get(url);
  return data && new view.Response(data, { headers: { 'content-length': String(data.size) } });
}
