import { oneEvent } from '@open-wc/testing';
import type { LyraExportButton } from '../src/components/lr-export-button.js';

export const rows = [{ id: 'a', name: 'Alpha' }];

export const columns = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: 'Name' },
];

/** `Blob.text()` decodes via the WHATWG Encoding Standard's UTF-8 decoder, which -- with its
 *  default `ignoreBOM: false` -- silently *strips* a leading BOM instead of reporting it, so it
 *  cannot tell "no BOM was written" apart from "a BOM was written and then swallowed on read".
 *  Decoding with `ignoreBOM: true` instead surfaces the raw downloaded bytes faithfully. */
export function decodeKeepingBom(bytes: ArrayBuffer): string {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

export async function exportedCsv(el: LyraExportButton): Promise<string> {
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    trigger.click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
  return decodeKeepingBom(await capturedBlob!.arrayBuffer());
}
