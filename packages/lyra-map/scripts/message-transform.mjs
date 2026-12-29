import { replaceExact } from './transform-utils.mjs';

const FAST_PATHS = `/** Whether a message holds the value as it is: it needs none of the class checks of the codec. */
function isPlainValue(input: unknown): boolean {
    return input === null || input === undefined ||
        typeof input === 'number' || typeof input === 'string' || typeof input === 'boolean';
}

/** Whether an object belongs to no class and has no field name with a meaning of its own. */
function isPlainObject(input: object): input is SerializedObject {
    return Object.getPrototypeOf(input) === Object.prototype && !Object.hasOwn(input, '$name') && !Object.hasOwn(input, '__proto__');
}
`;

const SERIALIZE = 'export function serialize(input: unknown, transferables?: Transferable[] | null): Serialized {\n';
const DESERIALIZE = 'export function deserialize(input: Serialized): unknown {\n';

/**
 * Answer plain values, arrays and plain objects before the class checks of the message codec. They
 * make up nearly all of a large GeoJSON source, where the checks for every coordinate and property
 * cost far more than the copy. Class instances, buffers, reserved field names and values that cannot
 * cross still take the unchanged path. A plain object is data whatever its fields say, so one with a
 * field named `constructor` crosses even where the class checks took it for a buffer.
 *
 * @param {string} code Source of util/web_worker_transfer.ts.
 * @returns {string} Transformed source.
 */
export function transformMessageCodec(code) {
  code = replaceExact(
    code,
    SERIALIZE,
    `${SERIALIZE}    if (isPlainValue(input)) return input as Serialized;
    if (Array.isArray(input)) {
        const copy: Serialized[] = [];
        for (const value of input) copy.push(isPlainValue(value) ? value : serialize(value, transferables));
        return copy;
    }
    if (typeof input === 'object' && isPlainObject(input)) {
        const copy: SerializedObject = {};
        for (const key of Object.keys(input)) {
            const value = input[key];
            if (value !== undefined) copy[key] = isPlainValue(value) ? value : serialize(value, transferables);
        }
        return copy;
    }
`
  );
  code = replaceExact(
    code,
    DESERIALIZE,
    `${DESERIALIZE}    if (isPlainValue(input)) return input;
    if (Array.isArray(input)) return input.map(value => isPlainValue(value) ? value : deserialize(value));
    if (typeof input === 'object' && isPlainObject(input)) {
        const copy: Record<string, unknown> = {};
        for (const key of Object.keys(input)) {
            const value = input[key];
            copy[key] = isPlainValue(value) ? value : deserialize(value);
        }
        return copy;
    }
`
  );
  return `${code}\n${FAST_PATHS}`;
}
