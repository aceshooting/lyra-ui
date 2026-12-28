import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import './dataset-viewer-register.js';
import { DATASET_VIEWER_TAG } from './dataset-viewer-register.js';
import { findDocumentRenderer, loadDocumentRenderer, type LyraDocumentFile } from '../document-viewer/registry.js';
import { hasParquetMagic } from '../../../internal/file-signatures.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { parseParquetBuffer } from './parquet-reader.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';
import '../../lr-dataset-viewer.js';

// -- Minimal Apache Thrift Compact Protocol encoder for synthetic Parquet test fixtures -----------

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

type ThriftFieldSpec =
  | { id: number; type: 'bool'; value: boolean }
  | { id: number; type: 'i8'; value: number }
  | { id: number; type: 'i16' | 'i32' | 'i64'; value: number | bigint }
  | { id: number; type: 'double'; value: number }
  | { id: number; type: 'binary'; value: Uint8Array | string }
  | { id: number; type: 'list' | 'set'; elemType: number; values: Uint8Array[] }
  | { id: number; type: 'map'; keyType: number; valType: number; entries: [Uint8Array, Uint8Array][] }
  | { id: number; type: 'struct'; value: Uint8Array };

function encodeThriftStruct(fields: ThriftFieldSpec[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let lastId = 0;
  for (const field of fields) {
    const wireType = field.type === 'bool'
      ? (field.value ? 1 : 2)
      : field.type === 'i8' ? 3
        : field.type === 'i16' ? 4
          : field.type === 'i32' ? 5
            : field.type === 'i64' ? 6
              : field.type === 'double' ? 7
                : field.type === 'binary' ? 8
                  : field.type === 'list' ? 9
                    : field.type === 'set' ? 10
                      : field.type === 'map' ? 11
                        : 12;
    const delta = field.id - lastId;
    if (delta > 0 && delta <= 15) {
      parts.push(new Uint8Array([(delta << 4) | wireType]));
    } else {
      parts.push(new Uint8Array([wireType]), encodeZigzag(field.id));
    }
    lastId = field.id;
    if (field.type === 'i8') {
      parts.push(new Uint8Array([field.value & 0xff]));
    } else if (field.type === 'i16' || field.type === 'i32' || field.type === 'i64') {
      parts.push(encodeZigzag(field.value));
    } else if (field.type === 'double') {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setFloat64(0, field.value, true);
      parts.push(new Uint8Array(buf));
    } else if (field.type === 'binary') {
      const bytes = typeof field.value === 'string' ? new TextEncoder().encode(field.value) : field.value;
      parts.push(encodeVarint(bytes.length), bytes);
    } else if (field.type === 'list' || field.type === 'set') {
      if (field.values.length < 15) {
        parts.push(new Uint8Array([(field.values.length << 4) | field.elemType]));
      } else {
        parts.push(new Uint8Array([0xf0 | field.elemType]), encodeVarint(field.values.length));
      }
      parts.push(...field.values);
    } else if (field.type === 'map') {
      parts.push(encodeVarint(field.entries.length));
      if (field.entries.length > 0) {
        parts.push(new Uint8Array([(field.keyType << 4) | field.valType]));
        for (const [k, v] of field.entries) parts.push(k, v);
      }
    } else if (field.type === 'struct') {
      parts.push(field.value);
    }
  }
  parts.push(new Uint8Array([0]));
  return concatBytes(parts);
}

function encodeSnappyLiteral(input: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [encodeVarint(input.length)];
  if (input.length === 0) return concatBytes(parts);
  const len = input.length - 1;
  if (len < 60) {
    parts.push(new Uint8Array([len << 2]), input);
  } else if (len < 256) {
    parts.push(new Uint8Array([(60 << 2), len & 0xff]), input);
  } else {
    parts.push(new Uint8Array([(61 << 2), len & 0xff, (len >>> 8) & 0xff]), input);
  }
  return concatBytes(parts);
}

function wrapParquetFooter(footer: Uint8Array, body: Uint8Array = new Uint8Array(0), declaredLen?: number): ArrayBuffer {
  const magic = new Uint8Array([0x50, 0x41, 0x52, 0x31]);
  const full = concatBytes([magic, body, footer, u32le(declaredLen ?? footer.length), magic]);
  const out = new ArrayBuffer(full.byteLength);
  new Uint8Array(out).set(full);
  return out;
}

async function encodeGzip(input: Uint8Array): Promise<Uint8Array> {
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

function u32le(value: number): Uint8Array {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setUint32(0, value, true);
  return new Uint8Array(buf);
}

function i32le(value: number): Uint8Array {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setInt32(0, value, true);
  return new Uint8Array(buf);
}

function i64le(value: bigint): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigInt64(0, value, true);
  return new Uint8Array(buf);
}

function f32le(value: number): Uint8Array {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, value, true);
  return new Uint8Array(buf);
}

function f64le(value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, true);
  return new Uint8Array(buf);
}

function plainByteArray(values: (string | Uint8Array)[]): Uint8Array {
  return concatBytes(values.map((v) => {
    const b = typeof v === 'string' ? new TextEncoder().encode(v) : v;
    return concatBytes([u32le(b.length), b]);
  }));
}

interface SyntheticColumn {
  name: string;
  type: number;
  typeLength?: number;
  rep?: number;
  convertedType?: number;
  scale?: number;
  logicalType?: Uint8Array;
  codec?: number;
  pages: Uint8Array[];
  dictPage?: Uint8Array;
  numValues: number;
}

function makeDataPageV1(payload: Uint8Array, compressed: Uint8Array, numValues: number, encoding: number): Uint8Array {
  const header = encodeThriftStruct([
    { id: 1, type: 'i32', value: 0 },
    { id: 2, type: 'i32', value: payload.length },
    { id: 3, type: 'i32', value: compressed.length },
    {
      id: 5,
      type: 'struct',
      value: encodeThriftStruct([
        { id: 1, type: 'i32', value: numValues },
        { id: 2, type: 'i32', value: encoding },
        { id: 3, type: 'i32', value: 3 },
        { id: 4, type: 'i32', value: 3 },
      ]),
    },
  ]);
  return concatBytes([header, compressed]);
}

function makeDictPage(payload: Uint8Array, compressed: Uint8Array, numValues: number): Uint8Array {
  const header = encodeThriftStruct([
    { id: 1, type: 'i32', value: 2 },
    { id: 2, type: 'i32', value: payload.length },
    { id: 3, type: 'i32', value: compressed.length },
    {
      id: 7,
      type: 'struct',
      value: encodeThriftStruct([
        { id: 1, type: 'i32', value: numValues },
        { id: 2, type: 'i32', value: 0 },
      ]),
    },
  ]);
  return concatBytes([header, compressed]);
}

function makeDataPageV2(
  defLevels: Uint8Array,
  rawValues: Uint8Array,
  compressedValues: Uint8Array,
  numValues: number,
  encoding: number,
  isCompressed = true,
): Uint8Array {
  const uncompressedSize = defLevels.length + rawValues.length;
  const compressedSize = defLevels.length + compressedValues.length;
  const header = encodeThriftStruct([
    { id: 1, type: 'i32', value: 3 },
    { id: 2, type: 'i32', value: uncompressedSize },
    { id: 3, type: 'i32', value: compressedSize },
    {
      id: 8,
      type: 'struct',
      value: encodeThriftStruct([
        { id: 1, type: 'i32', value: numValues },
        { id: 2, type: 'i32', value: 0 },
        { id: 3, type: 'i32', value: numValues },
        { id: 4, type: 'i32', value: encoding },
        { id: 5, type: 'i32', value: defLevels.length },
        { id: 6, type: 'i32', value: 0 },
        { id: 7, type: 'bool', value: isCompressed },
      ]),
    },
  ]);
  return concatBytes([header, defLevels, compressedValues]);
}

function buildParquet(
  schema: Uint8Array[],
  rowGroups: { numRows: number; columns: SyntheticColumn[] }[],
  declaredRows?: number,
): ArrayBuffer {
  const magic = new Uint8Array([0x50, 0x41, 0x52, 0x31]);
  const bodyParts: Uint8Array[] = [magic];
  let cursor = 4;

  const rgStructs: Uint8Array[] = [];
  let totalRows = 0;
  for (const rg of rowGroups) {
    totalRows += rg.numRows;
    const chunkStructs: Uint8Array[] = [];
    for (const col of rg.columns) {
      const dictOffset = col.dictPage ? cursor : undefined;
      if (col.dictPage) {
        bodyParts.push(col.dictPage);
        cursor += col.dictPage.length;
      }
      const dataOffset = cursor;
      let totalComp = col.dictPage ? col.dictPage.length : 0;
      for (const page of col.pages) {
        bodyParts.push(page);
        cursor += page.length;
        totalComp += page.length;
      }
      const metaFields: ThriftFieldSpec[] = [
        { id: 1, type: 'i32', value: col.type },
        { id: 4, type: 'i32', value: col.codec ?? 0 },
        { id: 5, type: 'i64', value: col.numValues },
        { id: 6, type: 'i64', value: totalComp },
        { id: 7, type: 'i64', value: totalComp },
        { id: 9, type: 'i64', value: dataOffset },
      ];
      if (dictOffset !== undefined) metaFields.push({ id: 11, type: 'i64', value: dictOffset });
      chunkStructs.push(encodeThriftStruct([{ id: 3, type: 'struct', value: encodeThriftStruct(metaFields) }]));
    }
    rgStructs.push(encodeThriftStruct([
      { id: 1, type: 'list', elemType: 12, values: chunkStructs },
      { id: 3, type: 'i64', value: rg.numRows },
    ]));
  }

  const footer = encodeThriftStruct([
    { id: 1, type: 'i32', value: 1 },
    { id: 2, type: 'list', elemType: 12, values: schema },
    { id: 3, type: 'i64', value: declaredRows ?? totalRows },
    { id: 4, type: 'list', elemType: 12, values: rgStructs },
  ]);
  bodyParts.push(footer, u32le(footer.length), magic);
  const full = concatBytes(bodyParts);
  const out = new ArrayBuffer(full.byteLength);
  new Uint8Array(out).set(full);
  return out;
}

function schemaRoot(children: number): Uint8Array {
  return encodeThriftStruct([
    { id: 4, type: 'binary', value: 'schema' },
    { id: 5, type: 'i32', value: children },
  ]);
}

function schemaLeaf(opts: {
  name: string;
  type: number;
  rep?: number;
  typeLength?: number;
  convertedType?: number;
  scale?: number;
  logicalType?: Uint8Array;
}): Uint8Array {
  const fields: ThriftFieldSpec[] = [
    { id: 1, type: 'i32', value: opts.type },
    { id: 3, type: 'i32', value: opts.rep ?? 0 },
    { id: 4, type: 'binary', value: opts.name },
  ];
  if (opts.typeLength !== undefined) fields.push({ id: 2, type: 'i32', value: opts.typeLength });
  if (opts.convertedType !== undefined) fields.push({ id: 6, type: 'i32', value: opts.convertedType });
  if (opts.scale !== undefined) fields.push({ id: 7, type: 'i32', value: opts.scale });
  if (opts.logicalType) fields.push({ id: 10, type: 'struct', value: opts.logicalType });
  return encodeThriftStruct(fields);
}

describe('dataset-viewer-register parquet support', () => {
  it('claims application/vnd.apache.parquet and .parquet filenames lazily', async () => {
    const byMime: LyraDocumentFile = {
      name: 'events',
      mimeType: 'application/vnd.apache.parquet',
      src: 'https://example.test/events',
    };
    const byExt: LyraDocumentFile = {
      name: 'Metrics.PARQUET',
      mimeType: 'application/octet-stream',
      src: 'https://example.test/Metrics.PARQUET',
    };
    for (const file of [byMime, byExt]) {
      const def = findDocumentRenderer(file);
      expect(def, file.name).to.exist;
      expect(def!.capabilities).to.deep.equal({
        anchors: ['cell-range'],
        search: true,
        textSelect: false,
      });
    }
    const resolved = await loadDocumentRenderer(findDocumentRenderer(byMime)!);
    const host = document.createElement('div');
    render(resolved.render!(byExt) as never, host);
    const el = host.querySelector(DATASET_VIEWER_TAG) as LyraDatasetViewer;
    expect(el).to.exist;
    expect(el.name).to.equal('Metrics.PARQUET');
  });
});

describe('parquet-reader unit tests', () => {
  it('decodes physical types, logical types, nullable columns, dictionaries, Snappy, gzip, and DataPage V2', async () => {
    expect(hasParquetMagic(new Uint8Array([0x50, 0x41, 0x52, 0x31]))).to.equal(true);
    expect(hasParquetMagic(new Uint8Array([0x50, 0x41]))).to.equal(false);

    // 1. Snappy-compressed dictionary string column (nullable: row 1 is null)
    const dictRaw = plainByteArray(['Alpha', 'Beta']);
    const dictPage = makeDictPage(dictRaw, encodeSnappyLiteral(dictRaw), 2);
    // defLevels: 3 rows -> [1, 0, 1] bit-packed (1 group of 8 bits = 0b00000101 = 5), header = (1 << 1) | 1 = 3
    const defRle = new Uint8Array([0x03, 0x05]);
    // dict indices for 2 present values: bitWidth=1, RLE bit-packed [0, 1] -> 0b10 = 2
    const dictData = concatBytes([u32le(defRle.length), defRle, new Uint8Array([1, 0x03, 0x02])]);
    const namePage = makeDataPageV1(dictData, encodeSnappyLiteral(dictData), 3, 8);

    // 2. GZIP INT32 DATE column
    const datesRaw = concatBytes([i32le(0), i32le(19723), i32le(2_932_897)]);
    const datePage = makeDataPageV1(datesRaw, await encodeGzip(datesRaw), 3, 0);

    // 3. Uncompressed INT64 TIMESTAMP_MILLIS, INT64 DECIMAL, FLOAT, DOUBLE, BOOLEAN RLE, INT96, FIXED_LEN UUID + DECIMAL
    const tsRaw = concatBytes([i64le(0n), i64le(1_704_067_200_000n), i64le(1_704_153_600_000n)]);
    const tsPage = makeDataPageV1(tsRaw, tsRaw, 3, 0);

    const decRaw = concatBytes([i64le(-12345n), i64le(0n), i64le(500n)]);
    const decPage = makeDataPageV1(decRaw, decRaw, 3, 0);

    const fltRaw = concatBytes([f32le(1.5), f32le(Number.NaN), f32le(-2.5)]);
    const fltPage = makeDataPageV1(fltRaw, fltRaw, 3, 0);

    const dblRaw = concatBytes([f64le(3.25), f64le(Number.POSITIVE_INFINITY), f64le(0)]);
    const dblPage = makeDataPageV1(dblRaw, dblRaw, 3, 0);

    // DataPage V2 RLE boolean (uncompressed)
    const rleBool = new Uint8Array([0x06, 0x01]); // RLE run of 3 ones
    const boolPage = makeDataPageV2(new Uint8Array(0), rleBool, rleBool, 3, 3, false);

    // INT96 timestamp (2024-01-01T00:00:00.000Z => julian day 2440588 + 19723 = 2460311)
    const int96One = concatBytes([i64le(0n), u32le(2_460_311)]);
    const int96Raw = concatBytes([int96One, int96One, int96One]);
    const int96Page = makeDataPageV1(int96Raw, int96Raw, 3, 0);

    // FIXED_LEN_BYTE_ARRAY (16-byte UUID)
    const uuidBytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    const uuidRaw = concatBytes([uuidBytes, uuidBytes, uuidBytes]);
    const uuidPage = makeDataPageV1(uuidRaw, uuidRaw, 3, 0);

    // Raw non-UTF8 BYTE_ARRAY falls back to hex; duplicate column name gets _2 suffix
    const rawBin = plainByteArray([new Uint8Array([0xff, 0xfe]), 'ok', new Uint8Array([0xab])]);
    const binPage = makeDataPageV1(rawBin, rawBin, 3, 0);

    const uuidLogical = encodeThriftStruct([{ id: 14, type: 'struct', value: encodeThriftStruct([]) }]);
    const decLogical = encodeThriftStruct([
      { id: 5, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 2 }, { id: 2, type: 'i32', value: 10 }]) },
    ]);
    const tsMicrosLogical = encodeThriftStruct([
      { id: 8, type: 'struct', value: encodeThriftStruct([{ id: 2, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'struct', value: encodeThriftStruct([]) }]) }]) },
    ]);

    const schema = [
      schemaRoot(10),
      schemaLeaf({ name: 'label', type: 6, rep: 1, convertedType: 0 }),
      schemaLeaf({ name: 'day', type: 1, convertedType: 6 }),
      schemaLeaf({ name: 'ts', type: 2, logicalType: tsMicrosLogical }),
      schemaLeaf({ name: 'amount', type: 2, logicalType: decLogical }),
      schemaLeaf({ name: 'ratio', type: 4 }),
      schemaLeaf({ name: 'score', type: 5 }),
      schemaLeaf({ name: 'active', type: 0 }),
      schemaLeaf({ name: 'legacy_ts', type: 3 }),
      schemaLeaf({ name: 'id', type: 7, typeLength: 16, logicalType: uuidLogical }),
      schemaLeaf({ name: 'label', type: 6 }),
    ];

    const buffer = buildParquet(schema, [{
      numRows: 3,
      columns: [
        { name: 'label', type: 6, codec: 1, dictPage, pages: [namePage], numValues: 3 },
        { name: 'day', type: 1, codec: 2, pages: [datePage], numValues: 3 },
        { name: 'ts', type: 2, codec: 0, pages: [tsPage], numValues: 3 },
        { name: 'amount', type: 2, codec: 0, pages: [decPage], numValues: 3 },
        { name: 'ratio', type: 4, codec: 0, pages: [fltPage], numValues: 3 },
        { name: 'score', type: 5, codec: 0, pages: [dblPage], numValues: 3 },
        { name: 'active', type: 0, codec: 0, pages: [boolPage], numValues: 3 },
        { name: 'legacy_ts', type: 3, codec: 0, pages: [int96Page], numValues: 3 },
        { name: 'id', type: 7, codec: 0, pages: [uuidPage], numValues: 3 },
        { name: 'label', type: 6, codec: 0, pages: [binPage], numValues: 3 },
      ],
    }]);

    const result = await parseParquetBuffer(buffer, { maxRows: 100, maxColumns: 20, maxBytes: 1_000_000 });
    expect(result.fields).to.deep.equal(['label', 'day', 'ts', 'amount', 'ratio', 'score', 'active', 'legacy_ts', 'id', 'label_2']);
    expect(result.rows.length).to.equal(3);
    expect(result.rows[0]!['label']).to.equal('Alpha');
    expect(result.rows[1]!['label']).to.equal('');
    expect(result.rows[2]!['label']).to.equal('Beta');
    expect(result.rows[0]!['day']).to.equal('1970-01-01');
    expect(result.rows[1]!['day']).to.equal('2024-01-01');
    expect(result.rows[2]!['day']).to.equal('+010000-01-01');
    expect(result.rows[1]!['ts']).to.equal('2024-01-01T00:00:00.000Z');
    expect(result.rows[0]!['amount']).to.equal('-123.45');
    expect(result.rows[1]!['amount']).to.equal('0.00');
    expect(result.rows[0]!['ratio']).to.equal('1.5');
    expect(result.rows[1]!['ratio']).to.equal('');
    expect(result.rows[0]!['score']).to.equal('3.25');
    expect(result.rows[1]!['score']).to.equal('');
    expect(result.rows[0]!['active']).to.equal('true');
    expect(result.rows[0]!['legacy_ts']).to.equal('2024-01-01T00:00:00.000Z');
    expect(result.rows[0]!['id']).to.equal('00010203-0405-0607-0809-0a0b0c0d0e0f');
    expect(result.rows[0]!['label_2']).to.equal('fffe');
    expect(result.rows[1]!['label_2']).to.equal('ok');
  });

  it('handles Snappy copy opcodes, nested non-repeated groups, PLAIN booleans, multi-row-groups, and zero-row datasets', async () => {
    // Build a Snappy stream exercising literal + copy-1 + copy-2 + copy-4 opcodes
    // Output: 8 bytes [1, 0, 0, 0, 1, 0, 0, 0] -> two INT32(1) values
    const snappyCopy1 = new Uint8Array([
      8, // uncompressed len = 8
      (3 << 2) | 0, 1, 0, 0, 0, // 4-byte literal [1,0,0,0]
      ((0 << 2) | 1), 4, // copy-1: len=4, offset=4
    ]);
    const snappyCopy2 = new Uint8Array([
      8,
      (3 << 2) | 0, 2, 0, 0, 0,
      (3 << 2) | 2, 4, 0, // copy-2: len=4, offset=4
    ]);
    const snappyCopy4 = new Uint8Array([
      8,
      (3 << 2) | 0, 3, 0, 0, 0,
      (3 << 2) | 3, 4, 0, 0, 0, // copy-4: len=4, offset=4
    ]);
    const boolPlain = new Uint8Array([0b10]); // [false, true]
    const decFixed = new Uint8Array([0xff, 0xf6, 0x00, 0x0a]); // -10, +10 (2-byte signed BE)

    const schema = [
      schemaRoot(3),
      encodeThriftStruct([
        { id: 3, type: 'i32', value: 1 },
        { id: 4, type: 'binary', value: 'meta' },
        { id: 5, type: 'i32', value: 1 },
      ]),
      schemaLeaf({ name: 'num', type: 1, rep: 0 }),
      schemaLeaf({ name: 'flag', type: 0, rep: 0 }),
      schemaLeaf({ name: 'fixed_dec', type: 7, typeLength: 2, convertedType: 5, scale: 1 }),
    ];
    // Column 0 is inside an optional group so maxDefLevel = 1
    const def2 = new Uint8Array([0x04, 0x01]); // RLE run of 2 ones
    const c0p1 = concatBytes([u32le(def2.length), def2, new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0])]);
    const v2p1 = makeDataPageV2(def2, new Uint8Array(8), snappyCopy1, 2, 0, true);
    const v2p2 = makeDataPageV2(def2, new Uint8Array(8), snappyCopy2, 2, 0, true);
    const v2p3 = makeDataPageV2(def2, new Uint8Array(8), snappyCopy4, 2, 0, true);
    const bPage = makeDataPageV1(boolPlain, boolPlain, 2, 0);
    const dPage = makeDataPageV1(decFixed, decFixed, 2, 0);
    expect(c0p1.length).to.be.greaterThan(0);

    let checkpoints = 0;
    const buffer = buildParquet(schema, [
      {
        numRows: 2,
        columns: [
          { name: 'num', type: 1, codec: 1, pages: [v2p1], numValues: 2 },
          { name: 'flag', type: 0, codec: 0, pages: [bPage], numValues: 2 },
          { name: 'fixed_dec', type: 7, codec: 0, pages: [dPage], numValues: 2 },
        ],
      },
      {
        numRows: 2,
        columns: [
          { name: 'num', type: 1, codec: 1, pages: [v2p2], numValues: 2 },
          { name: 'flag', type: 0, codec: 0, pages: [bPage], numValues: 2 },
          { name: 'fixed_dec', type: 7, codec: 0, pages: [dPage], numValues: 2 },
        ],
      },
      {
        numRows: 2,
        columns: [
          { name: 'num', type: 1, codec: 1, pages: [v2p3], numValues: 2 },
          { name: 'flag', type: 0, codec: 0, pages: [bPage], numValues: 2 },
          { name: 'fixed_dec', type: 7, codec: 0, pages: [dPage], numValues: 2 },
        ],
      },
    ]);
    const res = await parseParquetBuffer(
      buffer,
      { maxRows: 100, maxColumns: 20, maxBytes: 1_000_000 },
      async () => { checkpoints += 1; },
    );
    expect(checkpoints).to.equal(2);
    expect(res.fields).to.deep.equal(['meta.num', 'flag', 'fixed_dec']);
    expect(res.rows.map((r) => r['meta.num'])).to.deep.equal(['1', '1', '2', '2', '3', '3']);
    expect(res.rows[0]!['flag']).to.equal('false');
    expect(res.rows[1]!['flag']).to.equal('true');
    expect(res.rows[0]!['fixed_dec']).to.equal('-1.0');
    expect(res.rows[1]!['fixed_dec']).to.equal('1.0');

    // Zero-row valid Parquet returns empty rows without error.
    const emptyBuf = buildParquet([schemaRoot(1), schemaLeaf({ name: 'only', type: 1 })], [], 0);
    const empty = await parseParquetBuffer(emptyBuf, { maxRows: 10, maxColumns: 10, maxBytes: 10_000 });
    expect(empty).to.deep.equal({ fields: ['only'], rows: [] });
  });

  it('rejects corrupt files, unsupported codecs, repeated columns, and resource-limit violations', async () => {
    const limits = { maxRows: 2, maxColumns: 2, maxBytes: 1_000, maxCells: 6 };
    const expectReject = async (buf: ArrayBuffer, resourceLimit: boolean): Promise<void> => {
      let caught: unknown;
      try {
        await parseParquetBuffer(buf, limits);
      } catch (error) {
        caught = error;
      }
      expect(caught).to.be.instanceOf(Error);
      expect(caught instanceof LyraResourceLimitError).to.equal(resourceLimit);
    };

    // Invalid magic / truncated
    await expectReject(new Uint8Array([1, 2, 3, 4]).buffer, false);

    // Oversized row count
    const tooManyRows = buildParquet([schemaRoot(1), schemaLeaf({ name: 'a', type: 1 })], [], 5);
    await expectReject(tooManyRows, true);

    // Oversized column count
    const tooManyCols = buildParquet([
      schemaRoot(3),
      schemaLeaf({ name: 'a', type: 1 }),
      schemaLeaf({ name: 'b', type: 1 }),
      schemaLeaf({ name: 'c', type: 1 }),
    ], [], 0);
    await expectReject(tooManyCols, true);

    // Unsupported ZSTD codec (codec = 6) fails closed
    const raw = concatBytes([i32le(1)]);
    const zstdPage = makeDataPageV1(raw, raw, 1, 0);
    const zstdBuf = buildParquet(
      [schemaRoot(1), schemaLeaf({ name: 'a', type: 1 })],
      [{ numRows: 1, columns: [{ name: 'a', type: 1, codec: 6, pages: [zstdPage], numValues: 1 }] }],
    );
    await expectReject(zstdBuf, false);

    // Repeated schema fails closed
    const repeatedBuf = buildParquet([schemaRoot(1), schemaLeaf({ name: 'tags', type: 6, rep: 2 })], [], 0);
    await expectReject(repeatedBuf, false);

    // Unsupported encoding (e.g. DELTA_BINARY_PACKED = 5) fails closed
    const deltaPage = makeDataPageV1(raw, raw, 1, 5);
    const deltaBuf = buildParquet(
      [schemaRoot(1), schemaLeaf({ name: 'a', type: 1 })],
      [{ numRows: 1, columns: [{ name: 'a', type: 1, codec: 0, pages: [deltaPage], numValues: 1 }] }],
    );
    await expectReject(deltaBuf, false);
  });

  it('decodes logical/converted types, plain INT64, V1 RLE booleans, 0-bit/32-bit dict RLE, Snappy extended literals, skipped pages, and all Thrift wire types', async () => {
    const emptyStruct = encodeThriftStruct([]);
    const logicalStr = encodeThriftStruct([{ id: 1, type: 'struct', value: emptyStruct }]);
    const logicalDecNoScale = encodeThriftStruct([{ id: 5, type: 'struct', value: emptyStruct }]);
    const logicalDate = encodeThriftStruct([{ id: 6, type: 'struct', value: emptyStruct }]);
    const logicalTsNanos = encodeThriftStruct([
      { id: 8, type: 'struct', value: encodeThriftStruct([{ id: 2, type: 'struct', value: encodeThriftStruct([{ id: 3, type: 'struct', value: emptyStruct }]) }]) },
    ]);
    const logicalTsMicros = encodeThriftStruct([
      { id: 8, type: 'struct', value: encodeThriftStruct([{ id: 2, type: 'struct', value: encodeThriftStruct([{ id: 2, type: 'struct', value: emptyStruct }]) }]) },
    ]);
    const logicalTsDefault = encodeThriftStruct([{ id: 8, type: 'struct', value: emptyStruct }]);
    // Field 12 is JsonType per parquet.thrift; 16-byte JSON must not be mangled into a UUID.
    const logicalJson = encodeThriftStruct([{ id: 12, type: 'struct', value: emptyStruct }]);

    const schema = [
      schemaRoot(15),
      // Omit repetition_type (field 3) to exercise default 0.
      encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 4, type: 'binary', value: 'date_log' }, { id: 10, type: 'struct', value: logicalDate }]),
      schemaLeaf({ name: 'i32_dec_log', type: 1, logicalType: logicalDecNoScale }),
      schemaLeaf({ name: 'i32_dec_conv', type: 1, convertedType: 5, scale: 2 }),
      schemaLeaf({ name: 'i32_dec_noscale', type: 1, convertedType: 5 }),
      schemaLeaf({ name: 'ts_nanos', type: 2, logicalType: logicalTsNanos }),
      schemaLeaf({ name: 'ts_micros', type: 2, logicalType: logicalTsMicros }),
      schemaLeaf({ name: 'ts_millis_conv', type: 2, convertedType: 9 }),
      schemaLeaf({ name: 'ts_micros_conv', type: 2, convertedType: 10 }),
      schemaLeaf({ name: 'i64_dec_noscale', type: 2, convertedType: 5 }),
      schemaLeaf({ name: 'i64_plain', type: 2 }),
      schemaLeaf({ name: 'str_log', type: 6, logicalType: logicalStr }),
      schemaLeaf({ name: 'json_16', type: 6, logicalType: logicalJson }),
      schemaLeaf({ name: 'fixed_dec_noscale', type: 7, typeLength: 2, convertedType: 5 }),
      schemaLeaf({ name: 'v1_bool', type: 0 }),
      schemaLeaf({ name: 'all_null', type: 6, rep: 1, logicalType: logicalTsDefault }),
    ];

    // Row 0 = valid, Row 1 = edge case (out-of-range date -> numeric fallback, out-of-range ts -> '')
    const dateRaw = concatBytes([i32le(19723), i32le(200_000_000)]);
    const i32DecRaw = concatBytes([i32le(-42), i32le(125)]);
    const tsNanosRaw = concatBytes([i64le(1_704_067_200_000_000_000n), i64le(1_704_153_600_000_000_000n)]);
    const tsMicrosRaw = concatBytes([i64le(1_704_067_200_000_000n), i64le(1_704_153_600_000_000n)]);
    const tsMillisRaw = concatBytes([i64le(1_704_067_200_000n), i64le(99_999_999_999_999_999n)]);
    const i64Raw = concatBytes([i64le(-9876543210n), i64le(42n)]);
    // Long string > 260 bytes forces Snappy 2-byte extended literal header (extraBytes = 2)
    const longStrA = 'A'.repeat(70);
    const longStrB = 'B'.repeat(270);
    const strRaw = plainByteArray([longStrA, longStrB]);
    const jsonRaw = plainByteArray(['{"ok":123456789}', '{"ok":987654321}']);
    const fixedDecRaw = new Uint8Array([0x00, 0x07, 0xff, 0xf9]); // +7, -7
    // DataPage V1 RLE boolean: 4-byte length prefix + bit-packed [0, 1] -> ['false', 'true']
    const v1BoolPayload = concatBytes([u32le(2), new Uint8Array([0x03, 0x02])]);
    // All-null V1 nullable page: defLevels = RLE run of 2 zeros (header 0x04, value 0x00) -> presentCount = 0
    const allNullPayload = concatBytes([u32le(2), new Uint8Array([0x04, 0x00])]);
    // Non-data index page (pageType = 1) ahead of data page must be skipped cleanly
    const indexPage = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'i32', value: 0 },
      { id: 3, type: 'i32', value: 0 },
    ]);
    // DataPage V2 omitting defByteLen (5) and repByteLen (6) defaults both to 0
    const v2MinimalHeader = encodeThriftStruct([
      { id: 1, type: 'i32', value: 3 },
      { id: 2, type: 'i32', value: i64Raw.length },
      { id: 3, type: 'i32', value: i64Raw.length },
      {
        id: 8,
        type: 'struct',
        value: encodeThriftStruct([
          { id: 1, type: 'i32', value: 2 },
          { id: 4, type: 'i32', value: 0 },
          { id: 7, type: 'bool', value: false },
        ]),
      },
    ]);
    const v2MinimalPage = concatBytes([v2MinimalHeader, i64Raw]);

    // Build custom Parquet file including extra Thrift wire types (i8, i16, double, set, >=15 list, empty & non-empty map),
    // a 0-row group followed by a 2-row group, and a column chunk omitting codec (meta[4]).
    const magic = new Uint8Array([0x50, 0x41, 0x52, 0x31]);
    const bodyParts: Uint8Array[] = [magic];
    let cursor = 4;
    const addChunk = (pages: Uint8Array[], type: number, codec?: number): Uint8Array => {
      const dataOffset = cursor;
      let totalComp = 0;
      for (const page of pages) {
        bodyParts.push(page);
        cursor += page.length;
        totalComp += page.length;
      }
      const metaFields: ThriftFieldSpec[] = [
        { id: 1, type: 'i32', value: type },
        { id: 5, type: 'i64', value: 2 },
        { id: 6, type: 'i64', value: totalComp },
        { id: 7, type: 'i64', value: totalComp },
        { id: 9, type: 'i64', value: dataOffset },
      ];
      if (codec !== undefined) metaFields.push({ id: 4, type: 'i32', value: codec });
      return encodeThriftStruct([{ id: 3, type: 'struct', value: encodeThriftStruct(metaFields) }]);
    };

    const chunks = [
      addChunk([indexPage, makeDataPageV1(dateRaw, dateRaw, 2, 0)], 1), // omits codec -> UNCOMPRESSED
      addChunk([makeDataPageV1(i32DecRaw, i32DecRaw, 2, 0)], 1, 0),
      addChunk([makeDataPageV1(i32DecRaw, i32DecRaw, 2, 0)], 1, 0),
      addChunk([makeDataPageV1(i32DecRaw, i32DecRaw, 2, 0)], 1, 0),
      addChunk([makeDataPageV1(tsNanosRaw, tsNanosRaw, 2, 0)], 2, 0),
      addChunk([makeDataPageV1(tsMicrosRaw, tsMicrosRaw, 2, 0)], 2, 0),
      addChunk([makeDataPageV1(tsMillisRaw, tsMillisRaw, 2, 0)], 2, 0),
      addChunk([makeDataPageV1(tsMicrosRaw, tsMicrosRaw, 2, 0)], 2, 0),
      addChunk([makeDataPageV1(i64Raw, i64Raw, 2, 0)], 2, 0),
      addChunk([v2MinimalPage], 2, 0),
      addChunk([makeDataPageV1(strRaw, encodeSnappyLiteral(strRaw), 2, 0)], 6, 1),
      addChunk([makeDataPageV1(jsonRaw, jsonRaw, 2, 0)], 6, 0),
      addChunk([makeDataPageV1(fixedDecRaw, fixedDecRaw, 2, 0)], 7, 0),
      addChunk([makeDataPageV1(v1BoolPayload, v1BoolPayload, 2, 3)], 0, 0),
      addChunk([makeDataPageV1(allNullPayload, allNullPayload, 2, 0)], 6, 0),
    ];

    const zeroRowGroup = encodeThriftStruct([
      { id: 1, type: 'list', elemType: 12, values: [] },
      { id: 3, type: 'i64', value: 0 },
    ]);
    const mainRowGroup = encodeThriftStruct([
      { id: 1, type: 'list', elemType: 12, values: chunks },
      { id: 3, type: 'i64', value: 2 },
    ]);

    const encodeBinary = (s: string): Uint8Array => {
      const b = new TextEncoder().encode(s);
      return concatBytes([encodeVarint(b.length), b]);
    };
    const footer = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'list', elemType: 12, values: schema }, // 16 elements >= 15 exercises extended list length!
      { id: 3, type: 'i64', value: 2 },
      { id: 4, type: 'list', elemType: 12, values: [zeroRowGroup, mainRowGroup] },
      // Extra ignored fields exercising Thrift i8, i16, double, set, empty map, and populated map
      { id: 20, type: 'i8', value: 7 },
      { id: 21, type: 'i16', value: 512 },
      { id: 22, type: 'double', value: 1.25 },
      { id: 23, type: 'set', elemType: 5, values: [encodeZigzag(1), encodeZigzag(2)] },
      { id: 24, type: 'map', keyType: 8, valType: 8, entries: [] },
      { id: 25, type: 'map', keyType: 8, valType: 8, entries: [[encodeBinary('k1'), encodeBinary('v1')]] },
    ]);
    bodyParts.push(footer, u32le(footer.length), magic);
    const full = concatBytes(bodyParts);
    const buf = new ArrayBuffer(full.byteLength);
    new Uint8Array(buf).set(full);

    const parsed = await parseParquetBuffer(buf, { maxRows: 10, maxColumns: 20, maxBytes: 100_000 });
    expect(parsed.rows.length).to.equal(2);
    expect(parsed.rows[0]!['date_log']).to.equal('2024-01-01');
    expect(parsed.rows[1]!['date_log']).to.equal('200000000');
    expect(parsed.rows[0]!['i32_dec_log']).to.equal('-42');
    expect(parsed.rows[0]!['i32_dec_conv']).to.equal('-0.42');
    expect(parsed.rows[1]!['i32_dec_conv']).to.equal('1.25');
    expect(parsed.rows[0]!['i32_dec_noscale']).to.equal('-42');
    expect(parsed.rows[0]!['ts_nanos']).to.equal('2024-01-01T00:00:00.000Z');
    expect(parsed.rows[0]!['ts_micros']).to.equal('2024-01-01T00:00:00.000Z');
    expect(parsed.rows[0]!['ts_millis_conv']).to.equal('2024-01-01T00:00:00.000Z');
    expect(parsed.rows[1]!['ts_millis_conv']).to.equal('');
    expect(parsed.rows[0]!['ts_micros_conv']).to.equal('2024-01-01T00:00:00.000Z');
    expect(parsed.rows[0]!['i64_dec_noscale']).to.equal('-9876543210');
    expect(parsed.rows[0]!['i64_plain']).to.equal('-9876543210');
    expect(parsed.rows[1]!['i64_plain']).to.equal('42');
    expect(parsed.rows[0]!['str_log']).to.equal(longStrA);
    expect(parsed.rows[1]!['str_log']).to.equal(longStrB);
    expect(parsed.rows[0]!['json_16']).to.equal('{"ok":123456789}');
    expect(parsed.rows[0]!['fixed_dec_noscale']).to.equal('7');
    expect(parsed.rows[1]!['fixed_dec_noscale']).to.equal('-7');
    expect(parsed.rows[0]!['v1_bool']).to.equal('false');
    expect(parsed.rows[1]!['v1_bool']).to.equal('true');
    expect(parsed.rows[0]!['all_null']).to.equal('');
    expect(parsed.rows[1]!['all_null']).to.equal('');

    // Dictionary encodings with bitWidth=0 (PLAIN_DICTIONARY=2) and bitWidth=32, plus 3 duplicate column names & root with no num_children.
    const dictOneRaw = plainByteArray(['Only']);
    const dictTwoRaw = plainByteArray(['Zero', 'One']);
    const dictZeroBitData = new Uint8Array([0]); // bitWidth = 0 -> all indices 0
    // bitWidth = 32: RLE run of 1 value (header 0x02) -> 4-byte LE index 1, then bit-packed group of 8 (header 0x03) -> 8 * 4 bytes starting with 0
    const dict32BitData = concatBytes([
      new Uint8Array([32, 0x02]),
      u32le(1),
      new Uint8Array([0x03]),
      u32le(0), u32le(0), u32le(0), u32le(0), u32le(0), u32le(0), u32le(0), u32le(0),
    ]);
    const dictBuf = buildParquet(
      [
        schemaRoot(3),
        schemaLeaf({ name: 'dup', type: 6 }),
        schemaLeaf({ name: 'dup', type: 6 }),
        schemaLeaf({ name: 'dup', type: 1 }),
      ],
      [{
        numRows: 2,
        columns: [
          { name: 'dup', type: 6, dictPage: makeDictPage(dictOneRaw, dictOneRaw, 1), pages: [makeDataPageV1(dictZeroBitData, dictZeroBitData, 2, 2)], numValues: 2 },
          { name: 'dup', type: 6, dictPage: makeDictPage(dictTwoRaw, dictTwoRaw, 2), pages: [makeDataPageV1(dict32BitData, dict32BitData, 2, 8)], numValues: 2 },
          { name: 'dup', type: 1, pages: [makeDataPageV1(concatBytes([i32le(1), i32le(2)]), concatBytes([i32le(1), i32le(2)]), 2, 0)], numValues: 2 },
        ],
      }],
    );
    const dictRes = await parseParquetBuffer(dictBuf, { maxRows: 10, maxColumns: 10, maxBytes: 10_000 });
    expect(dictRes.fields).to.deep.equal(['dup', 'dup_2', 'dup_3']);
    expect(dictRes.rows[0]!['dup']).to.equal('Only');
    expect(dictRes.rows[1]!['dup']).to.equal('Only');
    expect(dictRes.rows[0]!['dup_2']).to.equal('One');
    expect(dictRes.rows[1]!['dup_2']).to.equal('Zero');

    // Schema root omitting num_children yields empty table cleanly
    const noChildFooter = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'list', elemType: 12, values: [encodeThriftStruct([{ id: 4, type: 'binary', value: 'root' }])] },
      { id: 3, type: 'i64', value: 0 },
      { id: 4, type: 'list', elemType: 12, values: [] },
    ]);
    const noChildRes = await parseParquetBuffer(wrapParquetFooter(noChildFooter), { maxRows: 10, maxColumns: 10, maxBytes: 10_000 });
    expect(noChildRes).to.deep.equal({ fields: [], rows: [] });
  });

  it('rejects malformed Thrift streams, nesting/collection bombs, invalid footers/schemas, and cell/byte ceilings', async () => {
    const limits = { maxRows: 50, maxColumns: 10, maxBytes: 1_000, maxCells: 20 };
    const expectReject = async (buf: ArrayBuffer, resourceLimit: boolean, customLimits = limits): Promise<void> => {
      let caught: unknown;
      try {
        await parseParquetBuffer(buf, customLimits);
      } catch (error) {
        caught = error;
      }
      expect(caught).to.be.instanceOf(Error);
      expect(caught instanceof LyraResourceLimitError).to.equal(resourceLimit);
    };

    // Footer length invalid (0, > MAX_PARQUET_FOOTER_BYTES, or > file size)
    await expectReject(wrapParquetFooter(new Uint8Array([0]), new Uint8Array(0), 0), false);
    await expectReject(wrapParquetFooter(new Uint8Array([0]), new Uint8Array(0), 8 * 1024 * 1024 + 1), true);
    await expectReject(wrapParquetFooter(new Uint8Array([0]), new Uint8Array(0), 999), false);

    // Truncated Thrift struct (missing 0x00 terminator)
    await expectReject(wrapParquetFooter(new Uint8Array([0x15, 0x02])), false);
    // Truncated varint (continuation bit at EOF)
    await expectReject(wrapParquetFooter(new Uint8Array([0x15, 0x80])), false);
    // Overlong varint (> 10 bytes with continuation bit set)
    await expectReject(wrapParquetFooter(new Uint8Array([0x15, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x00])), false);
    // Unsigned varint overflow in readVarintNumber (binary length > MAX_SAFE_INTEGER)
    await expectReject(wrapParquetFooter(new Uint8Array([0x18, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01, 0x00])), false);
    // Signed zigzag overflow in zigzagToNumber (> MAX_SAFE_INTEGER)
    await expectReject(wrapParquetFooter(new Uint8Array([0x16, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01, 0x00])), false);
    // Truncated i8 (wire type 3)
    await expectReject(wrapParquetFooter(new Uint8Array([0x13])), false);
    // Truncated double (wire type 7 with only 3 bytes)
    await expectReject(wrapParquetFooter(new Uint8Array([0x17, 1, 2, 3])), false);
    // Truncated binary (wire type 8 claiming 10 bytes with 1 available)
    await expectReject(wrapParquetFooter(new Uint8Array([0x18, 10, 0x41])), false);
    // Truncated list header (wire type 9 at EOF)
    await expectReject(wrapParquetFooter(new Uint8Array([0x19])), false);
    // Oversized list (> MAX_THRIFT_COLLECTION = 100_000)
    await expectReject(wrapParquetFooter(concatBytes([new Uint8Array([0x19, 0xf5]), encodeVarint(100_001)])), true);
    // Oversized map (> MAX_THRIFT_COLLECTION = 100_000)
    await expectReject(wrapParquetFooter(concatBytes([new Uint8Array([0x1b]), encodeVarint(100_001)])), true);
    // Truncated map kv byte (size = 1 at EOF)
    await expectReject(wrapParquetFooter(new Uint8Array([0x1b, 0x01])), false);
    // Unknown Thrift wire type (15)
    await expectReject(wrapParquetFooter(new Uint8Array([0x1f, 0x00])), false);

    // Nesting depth > MAX_THRIFT_DEPTH (32) via nested structs (readThriftStruct) and nested lists (readThriftValue)
    let deepStruct: Uint8Array = new Uint8Array([0]);
    for (let i = 0; i < 34; i += 1) deepStruct = encodeThriftStruct([{ id: 1, type: 'struct', value: deepStruct }]);
    await expectReject(wrapParquetFooter(deepStruct), true);

    let deepList: Uint8Array = new Uint8Array([0x05]); // empty list<i32>
    for (let i = 0; i < 34; i += 1) deepList = concatBytes([new Uint8Array([0x19]), deepList]);
    await expectReject(wrapParquetFooter(concatBytes([new Uint8Array([0x19]), deepList, new Uint8Array([0])])), true);

    // Missing/invalid top-level footer fields (no schema / negative rows / missing rowGroups)
    await expectReject(wrapParquetFooter(encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }])), false);
    await expectReject(wrapParquetFooter(encodeThriftStruct([
      { id: 2, type: 'list', elemType: 12, values: [schemaRoot(0)] },
      { id: 3, type: 'i64', value: -1 },
      { id: 4, type: 'list', elemType: 12, values: [] },
    ])), false);

    // > MAX_PARQUET_ROW_GROUPS (10_001 empty structs = 10 KB)
    const manyRowGroups = Array.from({ length: 10_001 }, () => new Uint8Array([0]));
    const tooManyGroupsFooter = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'list', elemType: 12, values: [schemaRoot(0)] },
      { id: 3, type: 'i64', value: 0 },
      { id: 4, type: 'list', elemType: 12, values: manyRowGroups },
    ]);
    await expectReject(wrapParquetFooter(tooManyGroupsFooter), true);

    // Schema errors: empty schemaElements, truncated children, missing element name, missing leaf type
    await expectReject(buildParquet([], [], 0), false);
    await expectReject(buildParquet([schemaRoot(2), schemaLeaf({ name: 'a', type: 1 })], [], 0), false);
    await expectReject(buildParquet([schemaRoot(1), encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }])], [], 0), false);
    await expectReject(buildParquet([schemaRoot(1), encodeThriftStruct([{ id: 4, type: 'binary', value: 'notype' }])], [], 0), false);

    // Cell ceiling exceeded: (10 + 1) * 2 = 22 > maxCells (20)
    await expectReject(buildParquet([schemaRoot(2), schemaLeaf({ name: 'a', type: 1 }), schemaLeaf({ name: 'b', type: 1 })], [], 10), true);

    // Header field name byte budget exceeded
    await expectReject(buildParquet([schemaRoot(1), schemaLeaf({ name: 'x'.repeat(30), type: 1 })], [], 0), true, { maxRows: 10, maxColumns: 10, maxBytes: 10, maxCells: 100 });

    // Cell text byte budget exceeded during materialization
    const bigText = plainByteArray(['x'.repeat(25)]);
    const bigTextBuf = buildParquet(
      [schemaRoot(1), schemaLeaf({ name: 's', type: 6 })],
      [{ numRows: 1, columns: [{ name: 's', type: 6, pages: [makeDataPageV1(bigText, bigText, 1, 0)], numValues: 1 }] }],
    );
    await expectReject(bigTextBuf, true, { maxRows: 10, maxColumns: 10, maxBytes: 10, maxCells: 100 });
  });

  it('rejects malformed row groups, column chunks, page headers, negative uncompressed sizes, and decompression/RLE/plain-value errors', async () => {
    const limits = { maxRows: 100, maxColumns: 10, maxBytes: 100_000, maxCells: 500 };
    const expectReject = async (buf: ArrayBuffer, resourceLimit: boolean): Promise<void> => {
      let caught: unknown;
      try {
        await parseParquetBuffer(buf, limits);
      } catch (error) {
        caught = error;
      }
      expect(caught).to.be.instanceOf(Error);
      expect(caught instanceof LyraResourceLimitError).to.equal(resourceLimit);
    };

    const singleIntSchema = [schemaRoot(1), schemaLeaf({ name: 'a', type: 1 })];
    const oneInt = i32le(7);
    const oneIntPage = makeDataPageV1(oneInt, oneInt, 1, 0);

    // Helper for a single-column file with custom page bytes & codec/schema
    const singleCol = (
      pages: Uint8Array[],
      opts: { type?: number; rep?: number; typeLength?: number; codec?: number; numRows?: number; declaredRows?: number; dictPage?: Uint8Array } = {},
    ): ArrayBuffer => buildParquet(
      [schemaRoot(1), schemaLeaf({ name: 'c', type: opts.type ?? 1, rep: opts.rep, typeLength: opts.typeLength })],
      [{ numRows: opts.numRows ?? 1, columns: [{ name: 'c', type: opts.type ?? 1, codec: opts.codec ?? 0, dictPage: opts.dictPage, pages, numValues: opts.numRows ?? 1 }] }],
      opts.declaredRows ?? (opts.numRows ?? 1),
    );

    // Row group validation: missing chunkList / negative groupRows, groupRows > declaredRows, chunkList mismatch, rowBase < declaredRows
    const badRgFooter = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'list', elemType: 12, values: singleIntSchema },
      { id: 3, type: 'i64', value: 1 },
      { id: 4, type: 'list', elemType: 12, values: [encodeThriftStruct([{ id: 3, type: 'i64', value: -1 }])] },
    ]);
    await expectReject(wrapParquetFooter(badRgFooter), false);
    await expectReject(singleCol([oneIntPage], { numRows: 2, declaredRows: 1 }), false);
    await expectReject(buildParquet(
      [schemaRoot(2), schemaLeaf({ name: 'a', type: 1 }), schemaLeaf({ name: 'b', type: 1 })],
      [{ numRows: 1, columns: [{ name: 'a', type: 1, pages: [oneIntPage], numValues: 1 }] }],
      1,
    ), false);
    await expectReject(buildParquet(singleIntSchema, [], 2), false);

    // Column chunk metadata errors: missing meta, missing dataOffset / totalCompressed / out-of-bounds offset
    const makeChunkMetaBuf = (chunkStruct: Uint8Array): ArrayBuffer => wrapParquetFooter(encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'list', elemType: 12, values: singleIntSchema },
      { id: 3, type: 'i64', value: 1 },
      { id: 4, type: 'list', elemType: 12, values: [encodeThriftStruct([{ id: 1, type: 'list', elemType: 12, values: [chunkStruct] }, { id: 3, type: 'i64', value: 1 }])] },
    ]), oneIntPage);
    await expectReject(makeChunkMetaBuf(encodeThriftStruct([])), false);
    await expectReject(makeChunkMetaBuf(encodeThriftStruct([{ id: 3, type: 'struct', value: encodeThriftStruct([{ id: 7, type: 'i64', value: 10 }]) }])), false);
    await expectReject(makeChunkMetaBuf(encodeThriftStruct([{ id: 3, type: 'struct', value: encodeThriftStruct([{ id: 9, type: 'i64', value: 4 }]) }])), false);
    await expectReject(makeChunkMetaBuf(encodeThriftStruct([{ id: 3, type: 'struct', value: encodeThriftStruct([{ id: 7, type: 'i64', value: 9999 }, { id: 9, type: 'i64', value: 4 }]) }])), false);

    // > MAX_PARQUET_PAGES_PER_COLUMN (10_001 empty index pages)
    const emptyIdxPage = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'i32', value: 0 },
      { id: 3, type: 'i32', value: 0 },
    ]);
    await expectReject(singleCol(Array.from({ length: 10_001 }, () => emptyIdxPage)), true);

    // Invalid page header: missing fields, negative compressedSize, compressedSize past chunkEnd
    await expectReject(singleCol([encodeThriftStruct([{ id: 1, type: 'i32', value: 0 }])]), false);
    await expectReject(singleCol([encodeThriftStruct([{ id: 1, type: 'i32', value: 0 }, { id: 2, type: 'i32', value: 4 }, { id: 3, type: 'i32', value: -1 }])]), false);
    await expectReject(singleCol([encodeThriftStruct([{ id: 1, type: 'i32', value: 0 }, { id: 2, type: 'i32', value: 4 }, { id: 3, type: 'i32', value: 500 }])]), false);

    // Negative uncompressed_page_size on a skipped index page must fail closed (never credit totalUncompressedSeen)
    const negUncompIdx = encodeThriftStruct([
      { id: 1, type: 'i32', value: 1 },
      { id: 2, type: 'i32', value: -200_000_000 },
      { id: 3, type: 'i32', value: 0 },
    ]);
    await expectReject(singleCol([negUncompIdx, oneIntPage]), false);

    // totalUncompressedSeen > maxUncompressedTotal (100 MiB + 1 declared on 0-byte compressed page)
    const hugeDeclaredPage = encodeThriftStruct([
      { id: 1, type: 'i32', value: 0 },
      { id: 2, type: 'i32', value: 100 * 1024 * 1024 + 1 },
      { id: 3, type: 'i32', value: 0 },
    ]);
    await expectReject(singleCol([hugeDeclaredPage]), true);

    // Dictionary page errors: missing header, dictCount > maxCells
    const badDictNoHeader = encodeThriftStruct([{ id: 1, type: 'i32', value: 2 }, { id: 2, type: 'i32', value: 0 }, { id: 3, type: 'i32', value: 0 }]);
    await expectReject(singleCol([badDictNoHeader, oneIntPage]), false);
    await expectReject(singleCol([makeDictPage(new Uint8Array(0), new Uint8Array(0), 1_000), oneIntPage]), false);

    // DataPage V1 errors: missing header / negative numValues / valuesRead > groupRows / truncated nullable defLevels
    const v1NoHeader = encodeThriftStruct([{ id: 1, type: 'i32', value: 0 }, { id: 2, type: 'i32', value: 0 }, { id: 3, type: 'i32', value: 0 }]);
    await expectReject(singleCol([v1NoHeader]), false);
    await expectReject(singleCol([makeDataPageV1(concatBytes([oneInt, oneInt]), concatBytes([oneInt, oneInt]), 2, 0)], { numRows: 1 }), false);
    await expectReject(singleCol([makeDataPageV1(new Uint8Array([1, 2]), new Uint8Array([1, 2]), 1, 0)], { rep: 1 }), false);
    await expectReject(singleCol([makeDataPageV1(u32le(99), u32le(99), 1, 0)], { rep: 1 }), false);

    // DataPage V2 errors: missing header, negative defByteLen, levelsLen > pageSlice/uncompressedSize, uncompressed length mismatch
    const v2NoHeader = encodeThriftStruct([{ id: 1, type: 'i32', value: 3 }, { id: 2, type: 'i32', value: 0 }, { id: 3, type: 'i32', value: 0 }]);
    await expectReject(singleCol([v2NoHeader]), false);
    const v2NegDef = encodeThriftStruct([
      { id: 1, type: 'i32', value: 3 },
      { id: 2, type: 'i32', value: 4 },
      { id: 3, type: 'i32', value: 4 },
      { id: 8, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 4, type: 'i32', value: 0 }, { id: 5, type: 'i32', value: -1 }]) },
    ]);
    await expectReject(singleCol([concatBytes([v2NegDef, oneInt])]), false);
    const v2BadLevels = encodeThriftStruct([
      { id: 1, type: 'i32', value: 3 },
      { id: 2, type: 'i32', value: 4 },
      { id: 3, type: 'i32', value: 4 },
      { id: 8, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 4, type: 'i32', value: 0 }, { id: 5, type: 'i32', value: 10 }]) },
    ]);
    await expectReject(singleCol([concatBytes([v2BadLevels, oneInt])]), false);
    const v2UncompMismatch = encodeThriftStruct([
      { id: 1, type: 'i32', value: 3 },
      { id: 2, type: 'i32', value: 8 },
      { id: 3, type: 'i32', value: 4 },
      { id: 8, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 4, type: 'i32', value: 0 }, { id: 7, type: 'bool', value: false }]) },
    ]);
    await expectReject(singleCol([concatBytes([v2UncompMismatch, oneInt])]), false);

    // Dictionary data page errors: no dictionary, empty value payload, index out of range
    await expectReject(singleCol([makeDataPageV1(new Uint8Array([1, 0x02, 0x00]), new Uint8Array([1, 0x02, 0x00]), 1, 8)]), false);
    const smallDict = makeDictPage(oneInt, oneInt, 1);
    await expectReject(singleCol([makeDataPageV1(new Uint8Array(0), new Uint8Array(0), 1, 8)], { dictPage: smallDict }), false);
    await expectReject(singleCol([makeDataPageV1(new Uint8Array([1, 0x02, 0x01]), new Uint8Array([1, 0x02, 0x01]), 1, 8)], { dictPage: smallDict }), false);

    // V1 RLE boolean with < 4-byte prefix
    await expectReject(singleCol([makeDataPageV1(new Uint8Array([1, 2]), new Uint8Array([1, 2]), 1, 3)], { type: 0 }), false);

    // Fewer values read than groupRows (valuesRead !== groupRows)
    await expectReject(singleCol([oneIntPage], { numRows: 2, declaredRows: 2 }), false);

    // Uncompressed page size mismatch
    const uncompMismatch = encodeThriftStruct([
      { id: 1, type: 'i32', value: 0 },
      { id: 2, type: 'i32', value: 8 },
      { id: 3, type: 'i32', value: 4 },
      { id: 5, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 2, type: 'i32', value: 0 }]) },
    ]);
    await expectReject(singleCol([concatBytes([uncompMismatch, oneInt])]), false);

    // Snappy error paths: size mismatch, truncated extended literal, literal overflow, copy-1/2/4 truncation, bad copy offset, truncated output
    const snappyCases = [
      new Uint8Array([8, 0x00, 1]), // declared 8 != expected 4
      new Uint8Array([4, 60 << 2]), // extra literal length byte missing
      new Uint8Array([4, 3 << 2, 1, 2]), // literal runs past input end
      new Uint8Array([4, 0x00, 1, 0x01]), // copy-1 missing offset byte
      new Uint8Array([4, 0x00, 1, 0x02, 1]), // copy-2 missing 2nd byte
      new Uint8Array([4, 0x00, 1, 0x03, 1, 2]), // copy-4 missing bytes
      new Uint8Array([4, 0x00, 1, 0x02, 0, 0]), // copyOffset === 0
      new Uint8Array([4, 0x00, 1, 0x02, 5, 0]), // copyOffset > outPos
      new Uint8Array([4, 0x00, 1]), // truncated stream (outPos 1 !== expected 4)
    ];
    for (const badSnappy of snappyCases) {
      await expectReject(singleCol([makeDataPageV1(oneInt, badSnappy, 1, 0)], { codec: 1 }), false);
    }

    // Gzip error paths: expanded size > declared (LyraResourceLimitError), corrupt gzip stream, truncated gzip (< declared)
    const gz8 = await encodeGzip(concatBytes([oneInt, oneInt]));
    const gz2 = await encodeGzip(new Uint8Array([1, 2]));
    await expectReject(singleCol([makeDataPageV1(oneInt, gz8, 1, 0)], { codec: 2 }), true);
    await expectReject(singleCol([makeDataPageV1(oneInt, new Uint8Array([0x1f, 0x8b, 0xff, 0xff]), 1, 0)], { codec: 2 }), false);
    await expectReject(singleCol([makeDataPageV1(oneInt, gz2, 1, 0)], { codec: 2 }), false);

    // RLE hybrid error paths: bitWidth > 32, RLE runLength=0, RLE truncated value, bit-packed groups=0, bit-packed truncated
    const rleBadCases = [
      new Uint8Array([33, 0x02, 0x00]), // bitWidth = 33
      new Uint8Array([1, 0x00]), // runLength = 0
      new Uint8Array([1, 0x02]), // RLE value byte missing
      new Uint8Array([1, 0x01]), // bit-packed groups = 0
      new Uint8Array([1, 0x03]), // bit-packed payload byte missing
    ];
    for (const badRle of rleBadCases) {
      await expectReject(singleCol([makeDataPageV1(badRle, badRle, 1, 8)], { dictPage: smallDict }), false);
    }

    // Plain value truncation for every physical type + unknown physical type (99)
    const truncCases: Array<{ type: number; payload: Uint8Array; typeLength?: number }> = [
      { type: 0, payload: new Uint8Array(0) }, // BOOLEAN
      { type: 1, payload: new Uint8Array(2) }, // INT32
      { type: 2, payload: new Uint8Array(4) }, // INT64
      { type: 3, payload: new Uint8Array(8) }, // INT96
      { type: 4, payload: new Uint8Array(2) }, // FLOAT
      { type: 5, payload: new Uint8Array(4) }, // DOUBLE
      { type: 6, payload: new Uint8Array(2) }, // BYTE_ARRAY truncated length
      { type: 6, payload: concatBytes([u32le(10), new Uint8Array([1, 2])]) }, // BYTE_ARRAY truncated data
      { type: 7, payload: new Uint8Array(4), typeLength: 0 }, // FIXED_LEN len <= 0
      { type: 7, payload: new Uint8Array(2), typeLength: 4 }, // FIXED_LEN truncated
      { type: 99, payload: oneInt }, // unknown physical type
    ];
    for (const tc of truncCases) {
      await expectReject(singleCol([makeDataPageV1(tc.payload, tc.payload, 1, 0)], { type: tc.type, typeLength: tc.typeLength }), false);
    }
  });

  it('bounds decimal scale, schema depth, dictionary text budget, untrusted uncompressed sizes, and yields across pages/columns', async () => {
    const limits = { maxRows: 100, maxColumns: 100, maxBytes: 100_000, maxCells: 10_000 };
    const expectReject = async (buf: ArrayBuffer, resourceLimit: boolean, customLimits = limits): Promise<void> => {
      let caught: unknown;
      try {
        await parseParquetBuffer(buf, customLimits);
      } catch (error) {
        caught = error;
      }
      expect(caught).to.be.instanceOf(Error);
      expect(caught instanceof LyraResourceLimitError).to.equal(resourceLimit);
    };

    // 1. Decimal scale > 76 rejected with LyraResourceLimitError (prevents padStart OOM), negative scale rejected as malformed
    const oneI32 = i32le(1);
    const makeDecimalBuf = (scale: number): ArrayBuffer => buildParquet(
      [schemaRoot(1), schemaLeaf({ name: 'd', type: 1, convertedType: 5, scale })],
      [{ numRows: 1, columns: [{ name: 'd', type: 1, pages: [makeDataPageV1(oneI32, oneI32, 1, 0)], numValues: 1 }] }],
    );
    await expectReject(makeDecimalBuf(77), true);
    await expectReject(makeDecimalBuf(500_000_000), true);
    await expectReject(makeDecimalBuf(-1), false);
    const maxValidDecimal = await parseParquetBuffer(makeDecimalBuf(76), limits);
    expect(maxValidDecimal.rows[0]!['d']!.length).to.equal(78); // "0." + 76 digits

    // 2. Recursive schema nesting > 64 rejected iteratively without stack overflow
    const deepSchema: Uint8Array[] = [schemaRoot(1)];
    for (let depth = 0; depth < 70; depth += 1) {
      deepSchema.push(encodeThriftStruct([
        { id: 3, type: 'i32', value: 0 },
        { id: 4, type: 'binary', value: `g${depth}` },
        { id: 5, type: 'i32', value: 1 },
      ]));
    }
    deepSchema.push(schemaLeaf({ name: 'leaf', type: 1 }));
    await expectReject(buildParquet(deepSchema, [], 0), true);

    // 3. Oversized unused dictionary enforces textByteBudget before materializing rows
    const hugeDictRaw = plainByteArray(['x'.repeat(200)]);
    const unusedDictPage = makeDictPage(hugeDictRaw, hugeDictRaw, 1);
    const plainSmall = plainByteArray(['ok']);
    const dictBudgetBuf = buildParquet(
      [schemaRoot(1), schemaLeaf({ name: 's', type: 6 })],
      [{ numRows: 1, columns: [{ name: 's', type: 6, dictPage: unusedDictPage, pages: [makeDataPageV1(plainSmall, plainSmall, 1, 0)], numValues: 1 }] }],
    );
    await expectReject(dictBudgetBuf, true, { maxRows: 10, maxColumns: 10, maxBytes: 50, maxCells: 100 });

    // 4. Truncated Snappy/GZIP claiming huge uncompressedSize fails cleanly without preallocating declared size
    const hugeDeclared = 50 * 1024 * 1024;
    const fakeSnappy = concatBytes([encodeVarint(hugeDeclared), new Uint8Array([0x00, 0x41])]);
    const fakeSnappyHeader = encodeThriftStruct([
      { id: 1, type: 'i32', value: 0 },
      { id: 2, type: 'i32', value: hugeDeclared },
      { id: 3, type: 'i32', value: fakeSnappy.length },
      { id: 5, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 2, type: 'i32', value: 0 }]) },
    ]);
    await expectReject(
      buildParquet(
        [schemaRoot(1), schemaLeaf({ name: 'a', type: 1 })],
        [{ numRows: 1, columns: [{ name: 'a', type: 1, codec: 1, pages: [concatBytes([fakeSnappyHeader, fakeSnappy])], numValues: 1 }] }],
      ),
      false,
    );
    const shortGzip = await encodeGzip(new Uint8Array([1, 2, 3, 4]));
    const fakeGzipHeader = encodeThriftStruct([
      { id: 1, type: 'i32', value: 0 },
      { id: 2, type: 'i32', value: hugeDeclared },
      { id: 3, type: 'i32', value: shortGzip.length },
      { id: 5, type: 'struct', value: encodeThriftStruct([{ id: 1, type: 'i32', value: 1 }, { id: 2, type: 'i32', value: 0 }]) },
    ]);
    await expectReject(
      buildParquet(
        [schemaRoot(1), schemaLeaf({ name: 'a', type: 1 })],
        [{ numRows: 1, columns: [{ name: 'a', type: 1, codec: 2, pages: [concatBytes([fakeGzipHeader, shortGzip])], numValues: 1 }] }],
      ),
      false,
    );

    // 5. Async checkpoint runs across pages/columns even within a single row group
    const colCount = 40;
    const wideSchema: Uint8Array[] = [schemaRoot(colCount)];
    const wideCols: SyntheticColumn[] = [];
    for (let i = 0; i < colCount; i += 1) {
      wideSchema.push(schemaLeaf({ name: `c${i}`, type: 1 }));
      wideCols.push({ name: `c${i}`, type: 1, codec: 0, pages: [makeDataPageV1(oneI32, oneI32, 1, 0)], numValues: 1 });
    }
    const wideBuf = buildParquet(wideSchema, [{ numRows: 1, columns: wideCols }]);
    let singleGroupCheckpoints = 0;
    const wideRes = await parseParquetBuffer(wideBuf, limits, async () => { singleGroupCheckpoints += 1; });
    expect(wideRes.rows.length).to.equal(1);
    expect(singleGroupCheckpoints).to.be.greaterThan(0);
  });
});

describe('lr-dataset-viewer parquet integration', () => {
  it('renders a fetched .parquet file, supports search, and shows localized errors on corrupt input without requiring PapaParse', async () => {
    const names = plainByteArray(['Ada', 'Grace']);
    const nums = concatBytes([i32le(10), i32le(20)]);
    const buffer = buildParquet(
      [
        schemaRoot(2),
        schemaLeaf({ name: 'Name', type: 6, convertedType: 0 }),
        schemaLeaf({ name: 'Score', type: 1 }),
      ],
      [{
        numRows: 2,
        columns: [
          { name: 'Name', type: 6, codec: 1, pages: [makeDataPageV1(names, encodeSnappyLiteral(names), 2, 0)], numValues: 2 },
          { name: 'Score', type: 1, codec: 0, pages: [makeDataPageV1(nums, nums, 2, 0)], numValues: 2 },
        ],
      }],
    );
    const original = window.fetch;
    try {
      window.fetch = async () => new Response(buffer, { headers: { 'content-type': 'application/vnd.apache.parquet' } });
      const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer name="Scores"></lr-dataset-viewer>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/scores.parquet';
      await loaded;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="table"]') !== null, 'parquet table');
      const headers = [...el.shadowRoot!.querySelectorAll('[part="header-cell"]')].map((c) => c.textContent!.trim());
      expect(headers).to.deep.equal(['Name', 'Score']);
      expect(await el.search('Grace')).to.equal(1);

      // Corrupt parquet fails closed with localized error state
      window.fetch = async () => new Response(new Uint8Array([0, 1, 2, 3]), { headers: { 'content-type': 'application/vnd.apache.parquet' } });
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/broken.parquet';
      await failed;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'parquet error');
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Failed to load document.');
    } finally {
      window.fetch = original;
    }
  });

  it('replays a search made while a Parquet file loads', async () => {
    const value = plainByteArray(['Alpha', 'Beta']);
    const bytes = buildParquet([schemaRoot(1), schemaLeaf({ name: 'label', type: 6, rep: 0, convertedType: 0 })], [{
      numRows: 2, columns: [{ name: 'label', type: 6, codec: 0, pages: [makeDataPageV1(value, value, 2, 0)], numValues: 2 }],
    }]);
    const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer name="letters.parquet"></lr-dataset-viewer>`);
    const counts: number[] = [];
    viewer.addEventListener('lr-search-change', (event) => { counts.push(event.detail.matchCount); });
    const original = window.fetch;
    let respond!: (response: Response) => void;
    window.fetch = () => new Promise((resolve) => { respond = resolve; });
    try {
      viewer.src = 'https://example.test/download?id=1';
      await waitUntil(() => respond !== undefined, 'request');
      expect(await viewer.search('alpha')).to.equal(0);
      respond(new Response(bytes));
      await waitUntil(() => counts.at(-1) === 1, 'replayed search');
    } finally { window.fetch = original; }
  });

  it('keeps a search cleared by an lr-load listener of a Parquet file', async () => {
    const value = plainByteArray(['Alpha', 'Beta']);
    const bytes = buildParquet([schemaRoot(1), schemaLeaf({ name: 'label', type: 6, rep: 0, convertedType: 0 })], [{
      numRows: 2, columns: [{ name: 'label', type: 6, codec: 0, pages: [makeDataPageV1(value, value, 2, 0)], numValues: 2 }],
    }]);
    const source = URL.createObjectURL(new Blob([bytes]));
    try {
      const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer name="letters.parquet"></lr-dataset-viewer>`);
      const queries: string[] = [];
      viewer.addEventListener('lr-search-change', (event) => { queries.push(event.detail.query); });
      const loaded = new Promise<void>((resolve) => {
        viewer.addEventListener('lr-load', () => { viewer.clearSearch(); resolve(); }, { once: true });
      });
      await captureReentrantUpdateWarning('lr-dataset-viewer', async () => {
        viewer.src = source;
        await viewer.updateComplete;
        expect(await viewer.search('alpha')).to.equal(0);
        await loaded;
        await new Promise((resolve) => { setTimeout(resolve, 50); });
      });
      expect(queries).to.deep.equal(['alpha', '']);
      expect(await viewer.searchNext()).to.equal(false);
    } finally { URL.revokeObjectURL(source); }
  });

  it('shows an empty Parquet file as empty, and only the newest of two sources', async () => {
    const fields = [schemaRoot(1), schemaLeaf({ name: 'label', type: 6, rep: 0, convertedType: 0 })];
    const value = plainByteArray(['Old']);
    const old = buildParquet(fields, [{
      numRows: 1, columns: [{ name: 'label', type: 6, codec: 0, pages: [makeDataPageV1(value, value, 1, 0)], numValues: 1 }],
    }]);
    const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer name="letters.parquet"></lr-dataset-viewer>`);
    const original = window.fetch;
    window.fetch = async (input) => new Response(String(input).includes('old') ? old : buildParquet(fields, []));
    let loaded = false;
    viewer.addEventListener('lr-load', () => { loaded = true; });
    const empty = (): boolean => loaded && viewer.shadowRoot!.querySelector('[part="table"], [part="error"]') === null;
    try {
      // The source changes a few steps later each time, so it also lands inside the reader.
      for (const steps of [0, 2, 4, 8, 16, 32]) {
        viewer.src = `https://example.test/old-${steps}`;
        await viewer.updateComplete;
        for (let step = 0; step < steps; step++) await Promise.resolve();
        loaded = false;
        viewer.src = `https://example.test/new-${steps}`;
        await waitUntil(empty, `empty after ${steps}`);
        expect(viewer.shadowRoot!.textContent).to.not.include('Old');
      }
    } finally { window.fetch = original; }
  });

  it('recognises a Parquet file from an object URL that announces no format', async () => {
    const nums = concatBytes([i32le(10), i32le(20)]);
    const buffer = buildParquet([schemaRoot(1), schemaLeaf({ name: 'Score', type: 1 })], [{
      numRows: 2,
      columns: [{ name: 'Score', type: 1, codec: 0, pages: [makeDataPageV1(nums, nums, 2, 0)], numValues: 2 }],
    }]);
    const url = URL.createObjectURL(new Blob([buffer]));
    try {
      const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer></lr-dataset-viewer>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = url;
      await loaded;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="table"]') !== null, 'parquet table');
      expect(el.shadowRoot!.querySelector('[part="header-cell"]')!.textContent!.trim()).to.equal('Score');
      expect(await el.search('20')).to.equal(1);
    } finally {
      URL.revokeObjectURL(url);
    }
  });
});
