import { expect } from '@open-wc/testing';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { parseParquetBuffer } from './parquet-reader.js';

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function encodeVarint(value: number | bigint): Uint8Array {
  let v = typeof value === 'bigint' ? value : BigInt(value);
  const out: number[] = [];
  do {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) byte |= 0x80;
    out.push(byte);
  } while (v !== 0n);
  return new Uint8Array(out);
}

function encodeZigzag(value: number | bigint): Uint8Array {
  const v = typeof value === 'bigint' ? value : BigInt(value);
  return encodeVarint((v << 1n) ^ (v >> 63n));
}

function u32le(value: number): Uint8Array {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setUint32(0, value, true);
  return new Uint8Array(buf);
}

type ThriftField =
  | { id: number; type: 'bool'; value: boolean }
  | { id: number; type: 'i32' | 'i64'; value: number | bigint }
  | { id: number; type: 'binary'; value: Uint8Array | string }
  | { id: number; type: 'list'; elemType: number; values: Uint8Array[] }
  | { id: number; type: 'struct'; value: Uint8Array };

function encodeStruct(fields: ThriftField[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let lastId = 0;
  for (const field of fields) {
    const wire = field.type === 'bool'
      ? (field.value ? 1 : 2)
      : field.type === 'i32' ? 5
        : field.type === 'i64' ? 6
          : field.type === 'binary' ? 8
            : field.type === 'list' ? 9
              : 12;
    const delta = field.id - lastId;
    if (delta > 0 && delta <= 15) {
      parts.push(new Uint8Array([(delta << 4) | wire]));
    } else {
      parts.push(new Uint8Array([wire]), encodeZigzag(field.id));
    }
    lastId = field.id;
    if (field.type === 'i32' || field.type === 'i64') {
      parts.push(encodeZigzag(field.value));
    } else if (field.type === 'binary') {
      const bytes = typeof field.value === 'string' ? new TextEncoder().encode(field.value) : field.value;
      parts.push(encodeVarint(bytes.length), bytes);
    } else if (field.type === 'list') {
      if (field.values.length < 15) {
        parts.push(new Uint8Array([(field.values.length << 4) | field.elemType]));
      } else {
        parts.push(new Uint8Array([0xf0 | field.elemType]), encodeVarint(field.values.length));
      }
      parts.push(...field.values);
    } else if (field.type === 'struct') {
      parts.push(field.value);
    }
  }
  parts.push(new Uint8Array([0]));
  return concatBytes(parts);
}

function makeDataPageV2(
  defLevels: Uint8Array,
  rawValues: Uint8Array,
  compressedValues: Uint8Array,
  numValues: number,
  encoding = 0,
): Uint8Array {
  const header = encodeStruct([
    { id: 1, type: 'i32', value: 3 },
    { id: 2, type: 'i32', value: defLevels.length + rawValues.length },
    { id: 3, type: 'i32', value: defLevels.length + compressedValues.length },
    {
      id: 8,
      type: 'struct',
      value: encodeStruct([
        { id: 1, type: 'i32', value: numValues },
        { id: 2, type: 'i32', value: 0 },
        { id: 3, type: 'i32', value: numValues },
        { id: 4, type: 'i32', value: encoding },
        { id: 5, type: 'i32', value: defLevels.length },
        { id: 6, type: 'i32', value: 0 },
        { id: 7, type: 'bool', value: true },
      ]),
    },
  ]);
  return concatBytes([header, defLevels, compressedValues]);
}

function makeDataPageV1(uncompressedSize: number, compressed: Uint8Array, numValues: number, encoding = 0): Uint8Array {
  const header = encodeStruct([
    { id: 1, type: 'i32', value: 0 },
    { id: 2, type: 'i32', value: uncompressedSize },
    { id: 3, type: 'i32', value: compressed.length },
    {
      id: 5,
      type: 'struct',
      value: encodeStruct([
        { id: 1, type: 'i32', value: numValues },
        { id: 2, type: 'i32', value: encoding },
        { id: 3, type: 'i32', value: 3 },
        { id: 4, type: 'i32', value: 3 },
      ]),
    },
  ]);
  return concatBytes([header, compressed]);
}

function buildSingleColumnParquet(opts: {
  schema: Uint8Array[];
  codec: number;
  page: Uint8Array;
  numRows: number;
  type: number;
}): ArrayBuffer {
  const magic = new Uint8Array([0x50, 0x41, 0x52, 0x31]);
  const dataOffset = 4;
  const colMeta = encodeStruct([
    { id: 1, type: 'i32', value: opts.type },
    { id: 4, type: 'i32', value: opts.codec },
    { id: 5, type: 'i64', value: opts.numRows },
    { id: 6, type: 'i64', value: opts.page.length },
    { id: 7, type: 'i64', value: opts.page.length },
    { id: 9, type: 'i64', value: dataOffset },
  ]);
  const rg = encodeStruct([
    { id: 1, type: 'list', elemType: 12, values: [encodeStruct([{ id: 3, type: 'struct', value: colMeta }])] },
    { id: 3, type: 'i64', value: opts.numRows },
  ]);
  const footer = encodeStruct([
    { id: 1, type: 'i32', value: 1 },
    { id: 2, type: 'list', elemType: 12, values: opts.schema },
    { id: 3, type: 'i64', value: opts.numRows },
    { id: 4, type: 'list', elemType: 12, values: [rg] },
  ]);
  const full = concatBytes([magic, opts.page, footer, u32le(footer.length), magic]);
  const out = new ArrayBuffer(full.byteLength);
  new Uint8Array(out).set(full);
  return out;
}

async function gzipBytes(input: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('gzip');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const writeDone = writer.write(input as Uint8Array<ArrayBuffer>).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  await writeDone;
  return concatBytes(chunks);
}

/** Encodes a 4-byte length prefix followed by `repeatLen` copies of 0x41 ('A') using Snappy copy tokens. */
function encodeSnappyRepeatedString(repeatLen: number): Uint8Array {
  const totalUncompressed = 4 + repeatLen;
  const parts: Uint8Array[] = [encodeVarint(totalUncompressed)];
  // 5-byte literal: 4-byte LE length + first 'A' byte.
  parts.push(new Uint8Array([(5 - 1) << 2]), u32le(repeatLen), new Uint8Array([0x41]));
  // Emit 2-byte-offset copy tokens (tagType 2, max length 64, offset = 1) to expand 'A'.
  let remaining = repeatLen - 1;
  while (remaining > 0) {
    const chunk = Math.min(64, remaining);
    parts.push(new Uint8Array([((chunk - 1) << 2) | 2, 1, 0]));
    remaining -= chunk;
  }
  return concatBytes(parts);
}

const LIMITS = { maxRows: 100, maxColumns: 10, maxBytes: 1_000_000 };

describe('parquet-reader decompression, decimal, and schema boundaries', () => {
  it('handles zero-byte Snappy pages and grows the Snappy output buffer past initial capacity', async () => {
    // 1) Zero-byte Snappy payload in DataPage V2 for an all-null optional column.
    const optionalSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
      encodeStruct([
        { id: 1, type: 'i32', value: 6 },
        { id: 3, type: 'i32', value: 1 },
        { id: 4, type: 'binary', value: 'note' },
        { id: 6, type: 'i32', value: 0 },
      ]),
    ];
    // RLE run of 1 zero def-level: header = (1 << 1) = 2, value = 0.
    const allNullDef = new Uint8Array([2, 0]);
    const zeroSnappy = new Uint8Array([0]);
    const zeroPage = makeDataPageV2(allNullDef, new Uint8Array(0), zeroSnappy, 1);
    const zeroBuf = buildSingleColumnParquet({ schema: optionalSchema, codec: 1, page: zeroPage, numRows: 1, type: 6 });
    const zeroResult = await parseParquetBuffer(zeroBuf, LIMITS);
    expect(zeroResult.rows).to.deep.equal([{ note: '' }]);

    // 2) Highly compressible Snappy page (> 4096 initial capacity) forces ensureCapacity growth.
    const textLen = 10_000;
    const compressed = encodeSnappyRepeatedString(textLen);
    const grownSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
      encodeStruct([
        { id: 1, type: 'i32', value: 6 },
        { id: 3, type: 'i32', value: 0 },
        { id: 4, type: 'binary', value: 'blob' },
        { id: 6, type: 'i32', value: 0 },
      ]),
    ];
    const grownPage = makeDataPageV1(4 + textLen, compressed, 1);
    const grownBuf = buildSingleColumnParquet({ schema: grownSchema, codec: 1, page: grownPage, numRows: 1, type: 6 });
    const grownResult = await parseParquetBuffer(grownBuf, LIMITS);
    expect(grownResult.rows[0]!['blob']!.length).to.equal(textLen);
    expect(grownResult.rows[0]!['blob']!.startsWith('AAAA')).to.equal(true);
  });

  it('handles zero-byte gzip pages and multi-chunk gzip decompression output', async () => {
    const optionalSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
      encodeStruct([
        { id: 1, type: 'i32', value: 6 },
        { id: 3, type: 'i32', value: 1 },
        { id: 4, type: 'binary', value: 'empty' },
        { id: 6, type: 'i32', value: 0 },
      ]),
    ];
    const allNullDef = new Uint8Array([2, 0]);
    const emptyGzip = await gzipBytes(new Uint8Array(0));
    const emptyPage = makeDataPageV2(allNullDef, new Uint8Array(0), emptyGzip, 1);
    const emptyBuf = buildSingleColumnParquet({ schema: optionalSchema, codec: 2, page: emptyPage, numRows: 1, type: 6 });
    const emptyResult = await parseParquetBuffer(emptyBuf, LIMITS);
    expect(emptyResult.rows).to.deep.equal([{ empty: '' }]);

    // 256 KiB payload yields multiple chunks from DecompressionStream('gzip').
    const bigLen = 256 * 1024;
    const raw = new Uint8Array(4 + bigLen);
    new DataView(raw.buffer).setUint32(0, bigLen, true);
    raw.fill(0x42, 4);
    const bigGzip = await gzipBytes(raw);
    const bigSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
      encodeStruct([
        { id: 1, type: 'i32', value: 6 },
        { id: 3, type: 'i32', value: 0 },
        { id: 4, type: 'binary', value: 'big' },
        { id: 6, type: 'i32', value: 0 },
      ]),
    ];
    const bigPage = makeDataPageV1(raw.length, bigGzip, 1);
    const bigBuf = buildSingleColumnParquet({ schema: bigSchema, codec: 2, page: bigPage, numRows: 1, type: 6 });
    const bigResult = await parseParquetBuffer(bigBuf, LIMITS);
    expect(bigResult.rows[0]!['big']!.length).to.equal(bigLen);
    expect(bigResult.rows[0]!['big']!.startsWith('BBBB')).to.equal(true);
  });

  it('reads unsigned integers and times before 1970', async () => {
    const read = async (type: 1 | 2, annotation: ThriftField, values: bigint[]): Promise<string[]> => {
      const schema = [
        encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
        encodeStruct([{ id: 1, type: 'i32', value: type }, { id: 3, type: 'i32', value: 0 }, { id: 4, type: 'binary', value: 'n' }, annotation]),
      ];
      const width = type === 1 ? 4 : 8;
      const bytes = new Uint8Array(values.length * width);
      const view = new DataView(bytes.buffer);
      values.forEach((value, index) => {
        if (type === 1) view.setUint32(index * width, Number(value), true);
        else view.setBigUint64(index * width, BigInt.asUintN(64, value), true);
      });
      const page = makeDataPageV1(bytes.length, bytes, values.length);
      const { rows } = await parseParquetBuffer(buildSingleColumnParquet({ schema, codec: 0, page, numRows: values.length, type }), LIMITS);
      return rows.map((row) => row['n']!);
    };
    const converted = (value: number): ThriftField => ({ id: 6, type: 'i32', value });
    const logical = (id: number, value: Uint8Array): ThriftField => ({ id: 10, type: 'struct', value: encodeStruct([{ id, type: 'struct', value }]) });
    const integer = (isSigned: boolean): ThriftField => logical(10, encodeStruct([{ id: 2, type: 'bool', value: isSigned }]));
    for (const annotation of [converted(13), integer(false)]) {
      expect(await read(1, annotation, [0x80000001n, 0xffffffffn, 7n])).to.deep.equal(['2147483649', '4294967295', '7']);
    }
    for (const annotation of [converted(14), integer(false)]) {
      expect(await read(2, annotation, [0x8000000000000001n, 0xffffffffffffffffn])).to.deep.equal(['9223372036854775809', '18446744073709551615']);
    }
    expect(await read(1, integer(true), [0xffffffffn]), 'signed').to.deep.equal(['-1']);
    expect(await read(2, converted(18), [-7n]), 'signed').to.deep.equal(['-7']);
    const unit = (id: number): ThriftField => logical(8, encodeStruct([
      { id: 1, type: 'bool', value: true }, { id: 2, type: 'struct', value: encodeStruct([{ id, type: 'struct', value: encodeStruct([]) }]) },
    ]));
    for (const annotation of [converted(10), unit(2), unit(3)]) {
      expect(await read(2, annotation, [-1n, 0n])).to.deep.equal(['1969-12-31T23:59:59.999Z', '1970-01-01T00:00:00.000Z']);
    }
  });

  it('rejects oversized binary decimals and negative schema child counts', async () => {
    // Binary decimal cell exceeding MAX_DECIMAL_BINARY_BYTES (32).
    const decSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
      encodeStruct([
        { id: 1, type: 'i32', value: 6 },
        { id: 3, type: 'i32', value: 0 },
        { id: 4, type: 'binary', value: 'amount' },
        { id: 6, type: 'i32', value: 5 },
        { id: 7, type: 'i32', value: 2 },
      ]),
    ];
    const hugeBinary = new Uint8Array(33);
    hugeBinary.fill(1);
    const decPayload = concatBytes([u32le(hugeBinary.length), hugeBinary]);
    const decPage = makeDataPageV1(decPayload.length, decPayload, 1);
    const decBuf = buildSingleColumnParquet({ schema: decSchema, codec: 0, page: decPage, numRows: 1, type: 6 });
    let decError: unknown;
    try {
      await parseParquetBuffer(decBuf, LIMITS);
    } catch (error) {
      decError = error;
    }
    expect(decError).to.be.instanceOf(LyraResourceLimitError);

    // Negative root num_children in schema.
    const negRootSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: -1 }]),
    ];
    const negRootBuf = buildSingleColumnParquet({ schema: negRootSchema, codec: 0, page: new Uint8Array(0), numRows: 0, type: 6 });
    let rootError: unknown;
    try {
      await parseParquetBuffer(negRootBuf, LIMITS);
    } catch (error) {
      rootError = error;
    }
    expect(rootError).to.be.instanceOf(Error);

    // Negative child num_children in schema.
    const negChildSchema = [
      encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
      encodeStruct([
        { id: 1, type: 'i32', value: 6 },
        { id: 3, type: 'i32', value: 0 },
        { id: 4, type: 'binary', value: 'bad' },
        { id: 5, type: 'i32', value: -2 },
      ]),
    ];
    const negChildBuf = buildSingleColumnParquet({ schema: negChildSchema, codec: 0, page: new Uint8Array(0), numRows: 0, type: 6 });
    let childError: unknown;
    try {
      await parseParquetBuffer(negChildBuf, LIMITS);
    } catch (error) {
      childError = error;
    }
    expect(childError).to.be.instanceOf(Error);
  });

  const plainSchema = (type: number): Uint8Array[] => [
    encodeStruct([{ id: 4, type: 'binary', value: 'root' }, { id: 5, type: 'i32', value: 1 }]),
    encodeStruct([{ id: 1, type: 'i32', value: type }, { id: 3, type: 'i32', value: 0 }, { id: 4, type: 'binary', value: 'x' }]),
  ];
  const caught = async (source: ArrayBuffer): Promise<unknown> => {
    try { await parseParquetBuffer(source, LIMITS); } catch (error) { return error; }
    return undefined;
  };

  it('keeps every row of a column that is split over several pages', async () => {
    const page = (...values: number[]): Uint8Array => {
      const payload = concatBytes(values.map(u32le));
      return makeDataPageV1(payload.length, payload, values.length);
    };
    const source = buildSingleColumnParquet({
      schema: plainSchema(1), codec: 0, page: concatBytes([page(10, 20), page(30), page(40, 50)]), numRows: 5, type: 1,
    });
    expect((await parseParquetBuffer(source, LIMITS)).rows.map(row => row['x'])).to.deep.equal(['10', '20', '30', '40', '50']);
  });

  it('keeps the null rows of a later page in place', async () => {
    const schema = plainSchema(1);
    schema[1] = encodeStruct([{ id: 1, type: 'i32', value: 1 }, { id: 3, type: 'i32', value: 1 }, { id: 4, type: 'binary', value: 'x' }]);
    const page = (levels: number[], value: number): Uint8Array =>
      makeDataPageV2(new Uint8Array(levels), u32le(value), u32le(value), 2);
    const source = buildSingleColumnParquet({
      schema, codec: 0, page: concatBytes([page([3, 0b01], 7), page([3, 0b10], 8)]), numRows: 4, type: 1,
    });
    expect((await parseParquetBuffer(source, LIMITS)).rows.map(row => row['x'])).to.deep.equal(['7', '', '', '8']);
  });

  it('skips the length in front of the booleans of a V2 page', async () => {
    const run = new Uint8Array([3, 0b1101]);
    const payload = concatBytes([u32le(run.length), run]);
    const page = makeDataPageV2(new Uint8Array(0), payload, payload, 4, 3);
    const source = buildSingleColumnParquet({ schema: plainSchema(0), codec: 0, page, numRows: 4, type: 0 });
    expect((await parseParquetBuffer(source, LIMITS)).rows.map(row => row['x'])).to.deep.equal(['true', 'false', 'true', 'true']);
  });

  it('reads one byte for each boolean of a metadata list, so a list cannot claim more than the file holds', async () => {
    const footerFile = (list: Uint8Array[]): ArrayBuffer => {
      const magic = new Uint8Array([0x50, 0x41, 0x52, 0x31]);
      const footer = encodeStruct([
        { id: 2, type: 'list', elemType: 12, values: plainSchema(1) },
        { id: 3, type: 'i64', value: 0 },
        { id: 4, type: 'list', elemType: 12, values: [] },
        { id: 9, type: 'list', elemType: 9, values: list },
      ]);
      const bytes = concatBytes([magic, footer, u32le(footer.length), magic]);
      return bytes.buffer as ArrayBuffer;
    };
    const flags = concatBytes([new Uint8Array([0x31, 1, 2, 1])]);
    expect((await parseParquetBuffer(footerFile([flags]), LIMITS)).fields).to.deep.equal(['x']);
    const claim = concatBytes([new Uint8Array([0xf1]), encodeVarint(100_000)]);
    const error = await caught(footerFile(Array.from({ length: 20 }, () => claim)));
    expect(error).to.be.instanceOf(Error);
    expect(error).not.to.be.instanceOf(LyraResourceLimitError);
    // Empty structs take one byte each and far more memory.
    const structs = concatBytes([new Uint8Array([0xfc]), encodeVarint(100_000), new Uint8Array(100_000)]);
    expect(await caught(footerFile(Array.from({ length: 11 }, () => structs)))).to.be.instanceOf(LyraResourceLimitError);
  });
});
