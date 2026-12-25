const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

/** The running register of a CRC-32: starts at `0xffffffff` and is inverted once every byte is in. */
export function updateCrc32(crc: number, chunk: Uint8Array): number {
  for (const byte of chunk) crc = (crc >>> 8) ^ TABLE[(crc ^ byte) & 255]!;
  return crc >>> 0;
}

/** The CRC-32 that ZIP entries and PNG chunks store. */
export function crc32(bytes: Uint8Array): number {
  return (updateCrc32(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
}
