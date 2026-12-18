import { snapshotStructuredData } from '../../../internal/structured-snapshot.js';

export type Fields = Readonly<Record<string, unknown>>;

export function fields(value: unknown): Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
}

/** Shared references can have thousands of entries. Materialize only the visible prefix. */
export function firstEntries(value: unknown, limit: number): [string, unknown][] {
  const record = fields(value);
  const items: [string, unknown][] = [];
  for (const key in record) {
    if (items.length >= limit) break;
    if (Object.hasOwn(record, key)) items.push([key, record[key]]);
  }
  return items;
}

export function stringField(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 8192) : '';
}

/** Resolve local JSON pointers only. Cycles, missing targets and external references stay literal. */
export function resolveReference(doc: Fields, value: unknown): Fields {
  let node = fields(value);
  const seen = new Set<string>();
  while (typeof node['$ref'] === 'string' && node['$ref'].startsWith('#/') && seen.size < 16) {
    const ref = node['$ref'];
    if (seen.has(ref) || ref.length > 4096) break;
    seen.add(ref);
    let target: unknown = doc;
    try {
      for (const token of decodeURIComponent(ref.slice(2)).split('/')) {
        const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
        if (Array.isArray(target)) {
          // RFC 6901 array index: zero or a decimal without leading zeros.
          target = /^(0|[1-9]\d{0,8})$/.test(key) ? target[Number(key)] : undefined;
          continue;
        }
        const record = fields(target);
        target = Object.hasOwn(record, key) ? record[key] : undefined;
      }
    } catch { break; }
    // An array is not a reference object; the `$ref` stays literal instead of becoming `{}`.
    if (!target || typeof target !== 'object' || Array.isArray(target)) break;
    node = fields(target);
  }
  return node;
}

interface Operation {
  path: string;
  method: string;
  group: string;
  operation: Fields;
  parameters: readonly unknown[];
}

const methods = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

export function readReference(input: unknown) {
  const snapshot = snapshotStructuredData(input, { profile: 'openapi' });
  if (snapshot.truncated) throw new RangeError();
  const doc = fields(snapshot.value);
  if (snapshot.invalid || !/^3\.(0|1|2)\.\d+$/.test(stringField(doc['openapi'])) ||
      !doc['paths'] || typeof doc['paths'] !== 'object' || Array.isArray(doc['paths'])) throw new TypeError();
  const operations: Operation[] = [];
  for (const [path, entry] of Object.entries(fields(doc['paths']))) {
    if (!path.startsWith('/')) continue;
    const item = resolveReference(doc, entry);
    for (const method of methods) {
      const operation = fields(item[method]);
      if (!item[method] || typeof item[method] !== 'object' || Array.isArray(item[method])) continue;
      if (operations.length >= 1000 || path.length > 4096) throw new RangeError();
      const group = Array.isArray(operation['tags']) ? stringField(operation['tags'][0]) : '';
      const parameters = Array.isArray(item['parameters']) ? item['parameters'] : [];
      operations.push({ path, method: method.toUpperCase(), group, operation, parameters });
    }
  }
  return { doc, operations };
}

/** Serialize a bounded JSON example. Returning no preview also handles cyclic inline data. */
export function exampleCode(example: unknown): string | undefined {
  let remaining = 8192;
  let nodes = 256;
  try {
    return JSON.stringify(example, (key, value: unknown) => {
      remaining -= key.length + (typeof value === 'string' ? value.length : 1);
      if (--nodes < 0 || remaining < 0) throw new RangeError();
      return value;
    }, 2);
  } catch { return undefined; }
}
