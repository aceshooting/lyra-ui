/** Minimal OLE2 / CFBF writer for synthetic compound-file fixtures. */

export const END_OF_CHAIN = 0xfffffffe;
const FREE_SECTOR = 0xffffffff;
const FAT_SECTOR = 0xfffffffd;
const NO_STREAM = 0xffffffff;

export interface CfbfNodeSpec {
  name: string;
  type: 1 | 2 | 5;
  data?: Uint8Array;
  children?: CfbfNodeSpec[];
}

export function encodeUtf16Le(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i += 1) view.setUint16(i * 2, text.charCodeAt(i), true);
  return out;
}

export interface CfbfBuildOptions {
  majorVersion?: 3 | 4;
  balanced?: boolean;
  useDifat?: boolean;
}

export function buildCfbf(rootChildren: CfbfNodeSpec[], versionOrOpts: 3 | 4 | CfbfBuildOptions = 3): ArrayBuffer {
  const opts: CfbfBuildOptions = typeof versionOrOpts === 'number' ? { majorVersion: versionOrOpts } : versionOrOpts;
  const majorVersion = opts.majorVersion ?? 3;
  const sectorShift = majorVersion === 4 ? 12 : 9;
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 64;
  const miniCutoff = 4096;

  interface FlatNode {
    id: number;
    name: string;
    type: 1 | 2 | 5;
    data: Uint8Array;
    left: number;
    right: number;
    child: number;
    startSector: number;
    size: number;
  }

  const nodes: FlatNode[] = [];
  const linkBalanced = (ids: number[]): number => {
    if (ids.length === 0) return NO_STREAM;
    const mid = ids.length >>> 1;
    const rootId = ids[mid]!;
    nodes[rootId]!.left = linkBalanced(ids.slice(0, mid));
    nodes[rootId]!.right = linkBalanced(ids.slice(mid + 1));
    return rootId;
  };
  const addNode = (spec: CfbfNodeSpec): number => {
    const id = nodes.length;
    nodes.push({
      id,
      name: spec.name,
      type: spec.type,
      data: spec.data ?? new Uint8Array(0),
      left: NO_STREAM,
      right: NO_STREAM,
      child: NO_STREAM,
      startSector: END_OF_CHAIN,
      size: spec.data?.byteLength ?? 0,
    });
    const childSpecs = spec.children ?? [];
    if (childSpecs.length > 0) {
      const childIds = childSpecs.map((child) => addNode(child));
      if (opts.balanced) {
        nodes[id]!.child = linkBalanced(childIds);
      } else {
        nodes[id]!.child = childIds[0]!;
        for (let i = 0; i < childIds.length - 1; i += 1) {
          nodes[childIds[i]!]!.right = childIds[i + 1]!;
        }
      }
    }
    return id;
  };

  addNode({ name: 'Root Entry', type: 5, children: rootChildren });

  // Build mini-stream and mini-FAT for streams < miniCutoff.
  const miniChunks: Uint8Array[] = [];
  const miniFat: number[] = [];
  let miniSectorCursor = 0;
  for (const node of nodes) {
    if (node.type !== 2 || node.size === 0 || node.size >= miniCutoff) continue;
    const needed = Math.ceil(node.size / miniSectorSize);
    node.startSector = miniSectorCursor;
    for (let i = 0; i < needed; i += 1) {
      const sector = new Uint8Array(miniSectorSize);
      const start = i * miniSectorSize;
      sector.set(node.data.subarray(start, Math.min(node.size, start + miniSectorSize)));
      miniChunks.push(sector);
      miniFat.push(i === needed - 1 ? END_OF_CHAIN : miniSectorCursor + 1);
      miniSectorCursor += 1;
    }
  }
  const miniStreamBytes = new Uint8Array(miniChunks.length * miniSectorSize);
  miniChunks.forEach((chunk, index) => miniStreamBytes.set(chunk, index * miniSectorSize));

  // Allocate regular sectors: regular streams, mini-stream, mini-FAT, directory, then FAT.
  const sectors: Uint8Array[] = [];
  const fat: number[] = [];
  const allocChain = (data: Uint8Array): number => {
    if (data.byteLength === 0) return END_OF_CHAIN;
    const needed = Math.ceil(data.byteLength / sectorSize);
    const first = sectors.length;
    for (let i = 0; i < needed; i += 1) {
      const sec = new Uint8Array(sectorSize);
      const start = i * sectorSize;
      sec.set(data.subarray(start, Math.min(data.byteLength, start + sectorSize)));
      sectors.push(sec);
      fat.push(i === needed - 1 ? END_OF_CHAIN : first + i + 1);
    }
    return first;
  };

  for (const node of nodes) {
    if (node.type !== 2 || node.size < miniCutoff) continue;
    node.startSector = allocChain(node.data);
  }
  if (miniStreamBytes.byteLength > 0) {
    nodes[0]!.startSector = allocChain(miniStreamBytes);
    nodes[0]!.size = miniStreamBytes.byteLength;
  }

  let firstMiniFat = END_OF_CHAIN;
  let numMiniFatSectors = 0;
  if (miniFat.length > 0) {
    const miniFatBytes = new Uint8Array(Math.ceil((miniFat.length * 4) / sectorSize) * sectorSize);
    const mfView = new DataView(miniFatBytes.buffer);
    for (let i = 0; i < miniFatBytes.byteLength / 4; i += 1) {
      mfView.setUint32(i * 4, i < miniFat.length ? miniFat[i]! : FREE_SECTOR, true);
    }
    firstMiniFat = allocChain(miniFatBytes);
    numMiniFatSectors = miniFatBytes.byteLength / sectorSize;
  }

  // Serialize directory entries (128 bytes each).
  const dirSectors = Math.ceil((nodes.length * 128) / sectorSize);
  const dirBytes = new Uint8Array(dirSectors * sectorSize);
  const dirView = new DataView(dirBytes.buffer);
  nodes.forEach((node, index) => {
    const base = index * 128;
    const nameBytes = encodeUtf16Le(`${node.name}\u0000`);
    dirBytes.set(nameBytes.subarray(0, 64), base);
    dirView.setUint16(base + 64, Math.min(64, nameBytes.byteLength), true);
    dirBytes[base + 66] = node.type;
    dirBytes[base + 67] = 1; // black
    dirView.setUint32(base + 68, node.left, true);
    dirView.setUint32(base + 72, node.right, true);
    dirView.setUint32(base + 76, node.child, true);
    dirView.setUint32(base + 116, node.startSector, true);
    dirView.setUint32(base + 120, node.size, true);
  });
  const firstDirSector = allocChain(dirBytes);

  // Allocate optional DIFAT sector + FAT sectors.
  const entriesPerFatSector = sectorSize / 4;
  let numFatSectors = opts.useDifat ? 2 : 1;
  while (Math.ceil((sectors.length + numFatSectors + (opts.useDifat ? 1 : 0)) / entriesPerFatSector) > numFatSectors) {
    numFatSectors += 1;
  }
  const fatSectorIds: number[] = [];
  for (let i = 0; i < numFatSectors; i += 1) {
    fatSectorIds.push(sectors.length);
    sectors.push(new Uint8Array(sectorSize));
    fat.push(FAT_SECTOR);
  }
  let firstDifatSector = END_OF_CHAIN;
  let numDifatSectors = 0;
  if (opts.useDifat) {
    firstDifatSector = sectors.length;
    numDifatSectors = 1;
    const difatSec = new Uint8Array(sectorSize);
    const dv = new DataView(difatSec.buffer);
    const perDifat = entriesPerFatSector - 1;
    // Leave slot 0 FREE_SECTOR and put remaining FAT sector IDs starting at slot 1.
    dv.setUint32(0, FREE_SECTOR, true);
    for (let i = 1; i < perDifat; i += 1) {
      dv.setUint32(i * 4, i < fatSectorIds.length ? fatSectorIds[i]! : FREE_SECTOR, true);
    }
    dv.setUint32(perDifat * 4, END_OF_CHAIN, true);
    sectors.push(difatSec);
    fat.push(0xfffffffc); // DIFAT sector marker
  }
  for (let i = 0; i < numFatSectors; i += 1) {
    const sec = sectors[fatSectorIds[i]!]!;
    const v = new DataView(sec.buffer);
    for (let j = 0; j < entriesPerFatSector; j += 1) {
      const idx = i * entriesPerFatSector + j;
      v.setUint32(j * 4, idx < fat.length ? fat[idx]! : FREE_SECTOR, true);
    }
  }

  // Write CFBF header.
  const totalBytes = (1 + sectors.length) * sectorSize;
  const out = new Uint8Array(totalBytes);
  const header = new DataView(out.buffer);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  header.setUint16(24, 0x003e, true);
  header.setUint16(26, majorVersion, true);
  header.setUint16(28, 0xfffe, true);
  header.setUint16(30, sectorShift, true);
  header.setUint16(32, 6, true);
  header.setUint32(40, majorVersion === 4 ? dirSectors : 0, true);
  header.setUint32(44, numFatSectors, true);
  header.setUint32(48, firstDirSector, true);
  header.setUint32(56, miniCutoff, true);
  header.setUint32(60, firstMiniFat, true);
  header.setUint32(64, numMiniFatSectors, true);
  header.setUint32(68, firstDifatSector, true);
  header.setUint32(72, numDifatSectors, true);
  const inlineFatLimit = opts.useDifat ? 1 : fatSectorIds.length;
  for (let i = 0; i < 109; i += 1) {
    header.setUint32(76 + i * 4, i < inlineFatLimit ? fatSectorIds[i]! : FREE_SECTOR, true);
  }
  sectors.forEach((sec, index) => out.set(sec, (index + 1) * sectorSize));
  return out.buffer;
}
