import { LyraResourceLimitError } from './resource-loader.js';

/** A binary document whose structure contradicts itself or its own length. */
export class BinaryFormatError extends Error {
  constructor(message = 'The binary document is malformed.') {
    super(message);
    this.name = 'BinaryFormatError';
  }
}

/**
 * Little-endian reads over untrusted bytes. Every access is checked against the view first, so a
 * forged offset or length throws `BinaryFormatError` and never reads a neighbouring structure.
 */
export class BinaryReader {
  readonly bytes: Uint8Array;
  private readonly view: DataView;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get length(): number {
    return this.bytes.byteLength;
  }

  /** Whether `[offset, offset + length)` lies inside the view. */
  has(offset: number, length: number): boolean {
    return Number.isSafeInteger(offset) && Number.isSafeInteger(length)
      && offset >= 0 && length >= 0 && offset <= this.length && length <= this.length - offset;
  }

  private at(offset: number, length: number): number {
    if (!this.has(offset, length)) throw new BinaryFormatError('The binary document points outside its data.');
    return offset;
  }

  u8(offset: number): number { return this.view.getUint8(this.at(offset, 1)); }
  u16(offset: number): number { return this.view.getUint16(this.at(offset, 2), true); }
  i16(offset: number): number { return this.view.getInt16(this.at(offset, 2), true); }
  u32(offset: number): number { return this.view.getUint32(this.at(offset, 4), true); }
  i32(offset: number): number { return this.view.getInt32(this.at(offset, 4), true); }
  f32(offset: number): number { return this.view.getFloat32(this.at(offset, 4), true); }

  /** A view of the range, sharing memory with the source. */
  slice(offset: number, length: number): Uint8Array {
    const start = this.at(offset, length);
    return this.bytes.subarray(start, start + length);
  }

  /** A reader confined to the range. */
  sub(offset: number, length: number): BinaryReader {
    return new BinaryReader(this.slice(offset, length));
  }
}

/** A ceiling shared by every loop that produces one kind of output. */
export class BinaryWorkBudget {
  private used = 0;

  constructor(private readonly limit: number, private readonly message: string) {}

  /** Records `amount` units; throws `LyraResourceLimitError` once the ceiling is passed. */
  spend(amount = 1): void {
    if (!(amount >= 0) || amount > this.limit - this.used) throw new LyraResourceLimitError(this.message);
    this.used += amount;
  }
}
