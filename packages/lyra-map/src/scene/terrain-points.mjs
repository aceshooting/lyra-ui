import { exactArray, ownDataField, validateFixedTypedView } from './validation.mjs';

const fail = () => { throw new TypeError('Invalid terrain point request.'); };
let identity = 0;
const data = (value, key) => ownDataField(value, key, fail);
const array = (value, limit) => exactArray(value, fail, { limit });
const fixedView = (value, Type, length, owned = false) => validateFixedTypedView(value, Type, length, fail, owned);

/** Shares exact selected-world terrain samples within one externally owned sampling generation. */
export function createTerrainPointQueue({ reserve, allocateFloat64 = n => new Float64Array(n), allocateFloat32 = n => new Float32Array(n) } = {}) {
  if (typeof reserve !== 'function' || typeof allocateFloat64 !== 'function' || typeof allocateFloat32 !== 'function') fail();
  const prefix = `terrain-points-${++identity}`;
  let disposed = false, stamp, revision = 0, mutation = 0, serial = 0, batch = null;
  const owners = new Map(), points = new Map(), leases = new Set(), backings = new WeakSet();
  const pending = new Set();
  let cursor;
  const release = lease => { if (leases.delete(lease)) lease.release(); };
  function retire(owner) {
    if (!owner.live) return;
    owner.live = false;
    for (const point of owner.points) {
      point.references--;
      if (point.references === 0) {
        points.delete(point.key);
        pending.delete(point);
        if (!pending.size) cursor = undefined;
      }
    }
    const retiredLeases = owner.leases; owner.leases = []; owner.storage = null;
    let failure;
    for (const lease of retiredLeases) { try { release(lease); } catch (error) { failure ??= error; } }
    if (failure) throw new Error('Terrain cleanup unavailable.');
  }
  function allocate(length, Type, factory, current) {
    const lease = reserve([{ kind: 'bytes', key: `${prefix}-${++serial}`, pool: 'cpu-buffer', byteLength: length * Type.BYTES_PER_ELEMENT }]);
    if (!lease || typeof lease.release !== 'function') fail();
    leases.add(lease);
    if (!current()) { release(lease); throw new Error('Terrain admission retired.'); }
    let storage;
    try {
      storage = factory(length);
      const backing = fixedView(storage, Type, length, true);
      if (backings.has(backing)) fail();
      backings.add(backing);
      if (!current()) throw new Error('Terrain admission retired.');
    } catch (error) { release(lease); throw error; }
    return { lease, storage };
  }
  function valid() { if (disposed || !stamp) throw new Error('Terrain queue unavailable.'); }
  const api = {
    setStamp(value) {
      if (!value || typeof value !== 'object') fail();
      if (disposed || value === stamp) return;
      stamp = value; revision++; batch = null;
      pending.clear(); cursor = undefined;
      for (const point of points.values()) { point.state = 'queued'; point.height = null; pending.add(point); }
    },
    request(ownerID, samples) {
      valid();
      const admitted = array(samples, 65536).map(sample => {
        const coordinate = array(data(sample, 'coordinate'), 2), offset = data(sample, 'offsetMeters');
        if (coordinate.length !== 2 || !coordinate.every(Number.isFinite) || coordinate[1] < 0 || coordinate[1] > 1 || !Number.isFinite(offset)) fail();
        const x = coordinate[0] === 0 ? 0 : coordinate[0], y = coordinate[1] === 0 ? 0 : coordinate[1];
        return { x, y, offset, key: `${x},${y}` };
      });
      const unique = new Set(admitted.map(sample => sample.key));
      const previous = owners.get(ownerID);
      const previousCounts = new Map();
      for (const point of previous?.points ?? []) previousCounts.set(point, (previousCounts.get(point) ?? 0) + 1);
      // The next live set differs from the current one only by these two owners' points.
      let size = points.size;
      for (const [point, count] of previousCounts) if (point.references <= count && !unique.has(point.key)) size--;
      for (const key of unique) if (!points.has(key)) size++;
      if (size > 65536) fail();
      const generation = revision, admission = mutation, previousOwner = previous;
      const current = () => !disposed && revision === generation && mutation === admission && owners.get(ownerID) === previousOwner;
      const allocations = [];
      try {
        if (admitted.length) {
          allocations.push(allocate(admitted.length * 3, Float64Array, allocateFloat64, current));
          allocations.push(allocate(admitted.length, Float32Array, allocateFloat32, current));
        }
        if (!current()) throw new Error('Terrain admission retired.');
      } catch (error) {
        for (const allocation of allocations) { try { release(allocation.lease); } catch { /* Continue retiring admitted storage. */ } }
        throw error;
      }
      const record = { live: true, points: [], leases: allocations.map(item => item.lease), storage: allocations.map(item => item.storage) };
        // Preserve shared cached identities while replacing this owner's references.
        for (const item of admitted) {
          let point = points.get(item.key);
          if (!point) {
            point = { key: item.key, coordinate: Object.freeze([item.x, item.y]), references: 0, state: 'queued', height: null };
            points.set(item.key, point);
            pending.add(point);
          }
          const index = record.points.length;
          if (record.storage[0]) {
            record.storage[0][index * 3] = item.x; record.storage[0][index * 3 + 1] = item.y; record.storage[0][index * 3 + 2] = item.offset;
          }
          point.references++; record.points.push(point);
        }
        mutation++; owners.set(ownerID, record);
      const handle = Object.freeze({
          resolve() {
            if (disposed || !record.live || record.points.some(point => point.state !== 'resolved')) return { status: 'terrain-pending' };
            const altitudes = record.points.map((point, index) => {
              record.storage[1][index] = point.height;
              return record.storage[1][index] + record.storage[0][index * 3 + 2];
            });
            if (!altitudes.every(Number.isFinite)) return { status: 'terrain-pending' };
            return { status: 'resolved', altitudes };
          },
          release() { if (record.live) mutation++; if (owners.get(ownerID) === record) owners.delete(ownerID); retire(record); }
      });
      // Committed storage cannot enter precommit rollback when predecessor cleanup reports failure.
      if (previous) retire(previous);
      return handle;
    },
    beginBatch() {
      if (disposed || batch || !pending.size) return null;
      // An unfinished batch stays at the head. On full completion the live iterator already
      // points to the next batch, even when requests arrive or retire between calls.
      cursor ??= pending.values();
      const selected = [];
      const count = Math.min(8, pending.size);
      while (selected.length < count) selected.push(cursor.next().value);
      const token = Object.freeze({});
      batch = { token, revision, selected };
      return Object.freeze({ token, points: Object.freeze(selected.map(point => point.coordinate)) });
    },
    complete(token, value) {
      if (disposed || !batch || token !== batch.token || batch.revision !== revision) return false;
      const current = batch, rgba = data(value, 'rgba'), count = data(value, 'count');
      if (!Number.isInteger(count) || count < 1 || count > current.selected.length) fail();
      fixedView(rgba, Float32Array, count * 4);
      if (disposed || batch !== current || token !== current.token || current.revision !== revision) return false;
      for (let index = 0; index < count; index++) {
        const coverage = rgba[index * 4 + 3];
        if ((coverage !== 0 && coverage !== 1) || (coverage === 1 && !Number.isFinite(rgba[index * 4]))) fail();
      }
      for (let index = 0; index < count; index++) {
        const point = current.selected[index];
        pending.delete(point);
        point.state = rgba[index * 4 + 3] === 1 ? 'resolved' : 'blocked'; point.height = rgba[index * 4];
      }
      if (!pending.size || count < current.selected.length) cursor = undefined;
      batch = null; return true;
    },
    cancelBatch(token) { if (batch?.token === token) { batch = null; cursor = undefined; } },
    dispose() {
      if (disposed) return;
      disposed = true; revision++; batch = null;
      const retired = [...owners.values()]; owners.clear();
      let failure;
      for (const record of retired) { try { retire(record); } catch (error) { failure ??= error; } }
      points.clear(); pending.clear(); cursor = undefined;
      for (const lease of [...leases]) { try { release(lease); } catch (error) { failure ??= error; } }
      if (failure) throw new Error('Terrain cleanup unavailable.');
    }
  };
  return Object.freeze(api);
}
