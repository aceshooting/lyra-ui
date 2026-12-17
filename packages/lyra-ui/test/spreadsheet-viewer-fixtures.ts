import * as XLSX from 'xlsx';

export function buffer(workbook: Record<string, unknown[][]>): ArrayBuffer {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(workbook))
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  const binary = XLSX.write(book, {
    type: 'binary',
    bookType: 'xlsx',
  }) as string;
  const result = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++)
    result[i] = binary.charCodeAt(i) & 255;
  return result.buffer;
}

export function fetchBuffer(value: ArrayBuffer): () => void {
  const original = window.fetch;
  window.fetch = (() =>
    Promise.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: () => Promise.resolve(value),
    } as Response)) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

export const GRID_WORKBOOK = {
  Sheet1: [
    ['Name', 'Role'],
    ['Ada', 'Mathematician'],
    ['Grace', 'Scientist'],
    ['Ada', 'Programmer'],
  ],
};
