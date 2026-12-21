
export function makeFile(name: string, type: string, sizeBytes = 1): File {
  return new File([new Uint8Array(sizeBytes)], name, { type, lastModified: 1700000000000 });
}
