// Validates notebook JSON and copies it into a detached document.

const MAX_OUTPUTS = 20_000;

const MAX_JSON_NODES = 100_000;

export interface NotebookOutput {
  readonly output_type: 'stream' | 'error' | 'display_data' | 'execute_result';
  readonly name?: 'stdout' | 'stderr';
  readonly text?: string | readonly string[];
  readonly ename?: string;
  readonly evalue?: string;
  readonly traceback?: readonly string[];
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface NotebookCell {
  readonly cell_type: 'markdown' | 'code' | 'raw';
  readonly id?: string;
  readonly source: string | readonly string[];
  readonly execution_count?: number | null;
  readonly outputs?: readonly NotebookOutput[];
  readonly metadata?: Readonly<{ language_info?: unknown }>;
}

export interface NotebookDoc {
  readonly nbformat: number;
  readonly nbformat_minor: number;
  readonly cells: readonly NotebookCell[];
  readonly metadata?: Readonly<{
    language_info?: Readonly<{ name?: string }>;
    kernelspec?: Readonly<{ language?: string }>;
  }>;
}

export const OMIT_NOTEBOOK_SNAPSHOT = Symbol('omit-notebook-snapshot');

interface NotebookSnapshotTask {
  readonly source: object;
  readonly target: unknown[] | Record<string, unknown>;
  readonly keys: readonly string[];
  readonly array: boolean;
}

function isNotebookRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    // A revoked proxy throws from Array.isArray(); it is no notebook.
    return false;
  }
}

/** Custom-prototype JSON records are valid notebook payloads, but class/platform instances are
 * not. Admit an ordinary/null-prototype record or one data-only prototype layer; the prototype's
 * keys are never enumerated or copied. */
function isNotebookDataRecord(value: object): boolean {
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === null) return true;
    const parent = Object.getPrototypeOf(prototype);
    const constructor = Object.getOwnPropertyDescriptor(prototype, 'constructor');
    if (parent === null) {
      return !constructor || (
        'value' in constructor &&
        typeof constructor.value === 'function' &&
        constructor.value.name === 'Object'
      );
    }
    if (constructor) return false;
    const parentConstructor = Object.getOwnPropertyDescriptor(parent, 'constructor');
    return Boolean(
      Object.getPrototypeOf(parent) === null &&
      parentConstructor &&
      'value' in parentConstructor &&
      typeof parentConstructor.value === 'function' &&
      parentConstructor.value.name === 'Object'
    );
  } catch {
    return false;
  }
}

/** Notebook assignments need their own schema-domain budget: unlike the generic public collection
 * boundary, nbformat explicitly permits custom-prototype JSON records and validates up to 100,000
 * JSON nodes. Reflection stays local to this opt-in boundary; values are read only from own data
 * descriptors, traversal is iterative, repeated object references fail atomically, and every
 * admitted container is frozen before the setter publishes it. */
export function snapshotNotebookDocument(value: unknown): NotebookDoc | typeof OMIT_NOTEBOOK_SNAPSHOT {
  if (!isNotebookRecord(value))
    return OMIT_NOTEBOOK_SNAPSHOT;

  let remaining = MAX_JSON_NODES;
  const seen = new WeakSet<object>();
  const created: Array<unknown[] | Record<string, unknown>> = [];
  const pending: NotebookSnapshotTask[] = [];

  const createContainer = (
    source: object
  ): unknown[] | Record<string, unknown> | typeof OMIT_NOTEBOOK_SNAPSHOT => {
    let array = false;
    try {
      array = Array.isArray(source);
    } catch {
      return OMIT_NOTEBOOK_SNAPSHOT;
    }
    let keys: string[];
    let target: unknown[] | Record<string, unknown>;
    if (array) {
      let lengthDescriptor: PropertyDescriptor | undefined;
      try {
        lengthDescriptor = Object.getOwnPropertyDescriptor(source, 'length');
      } catch {
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (
        !lengthDescriptor ||
        !('value' in lengthDescriptor) ||
        typeof lengthDescriptor.value !== 'number' ||
        !Number.isSafeInteger(lengthDescriptor.value) ||
        lengthDescriptor.value < 0 ||
        lengthDescriptor.value > remaining
      )
        return OMIT_NOTEBOOK_SNAPSHOT;
      keys = Array.from({ length: lengthDescriptor.value }, (_, index) => String(index));
      target = new Array(lengthDescriptor.value) as unknown[];
    } else {
      if (!isNotebookDataRecord(source)) return OMIT_NOTEBOOK_SNAPSHOT;
      try {
        // Own-key reflection is intentionally confined to this notebook-specific boundary. The
        // generic LyraElement snapshot rejects custom prototypes because no incremental own-key
        // reflection API exists; nbformat's 100k domain budget governs the resulting projection.
        keys = Object.keys(source);
      } catch {
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (keys.length > remaining) return OMIT_NOTEBOOK_SNAPSHOT;
      target = {};
    }
    seen.add(source);
    created.push(target);
    pending.push({ source, target, keys, array });
    return target;
  };

  remaining -= 1;
  const root = createContainer(value);
  if (root === OMIT_NOTEBOOK_SNAPSHOT) return root;

  while (pending.length) {
    const task = pending.pop()!;
    for (const key of task.keys) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(task.source, key);
      } catch {
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (!descriptor) {
        if (task.array) continue;
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (!descriptor.enumerable || !('value' in descriptor))
        return OMIT_NOTEBOOK_SNAPSHOT;
      if (remaining <= 0) return OMIT_NOTEBOOK_SNAPSHOT;
      remaining -= 1;
      const entry = descriptor.value as unknown;
      let snapshot = entry;
      if (entry !== null && (typeof entry === 'object' || typeof entry === 'function')) {
        if (typeof entry === 'function' || seen.has(entry))
          return OMIT_NOTEBOOK_SNAPSHOT;
        snapshot = createContainer(entry);
        if (snapshot === OMIT_NOTEBOOK_SNAPSHOT) return snapshot;
      }
      Object.defineProperty(task.target, key, {
        value: snapshot,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
  }

  for (let index = created.length - 1; index >= 0; index -= 1)
    Object.freeze(created[index]!);
  return root as unknown as NotebookDoc;
}

export function isDenseArray(value: readonly unknown[]): boolean {
  for (let index = 0; index < value.length; index++) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) return false;
  }
  return true;
}

function isTextValue(value: unknown): value is string | readonly string[] {
  return typeof value === 'string' ||
    (Array.isArray(value) && isDenseArray(value) && value.every((item) => typeof item === 'string'));
}

function isJsonValue(value: unknown): boolean {
  const pending: unknown[] = [value];
  let nodes = 0;
  while (pending.length) {
    const current = pending.pop();
    if (++nodes > MAX_JSON_NODES) return false;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) return false;
      continue;
    }
    if (Array.isArray(current)) {
      if (current.length > MAX_JSON_NODES - nodes - pending.length) return false;
      for (let index = current.length - 1; index >= 0; index--) pending.push(current[index]);
      continue;
    }
    if (typeof current !== 'object') return false;
    for (const key in current) {
      if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
      if (pending.length >= MAX_JSON_NODES - nodes) return false;
      pending.push((current as Record<string, unknown>)[key]);
    }
  }
  return true;
}

function isNotebookOutput(value: unknown): value is NotebookOutput {
  if (typeof value !== 'object' || value === null) return false;
  const output = value as Record<string, unknown>;
  if (!['stream', 'error', 'display_data', 'execute_result'].includes(output['output_type'] as string)) return false;
  if (output['text'] !== undefined && !isTextValue(output['text'])) return false;
  if (output['traceback'] !== undefined && !isTextValue(output['traceback'])) return false;
  if (output['ename'] !== undefined && typeof output['ename'] !== 'string') return false;
  if (output['evalue'] !== undefined && typeof output['evalue'] !== 'string') return false;
  if (output['name'] !== undefined && output['name'] !== 'stdout' && output['name'] !== 'stderr') return false;
  const data = output['data'];
  if (data === undefined) return true;
  if (!isNotebookRecord(data)) return false;
  const mimeData = data;
  for (const [mime, payload] of Object.entries(mimeData)) {
    if (mime === 'application/json') {
      if (typeof payload === 'string') {
        try {
          if (!isJsonValue(JSON.parse(payload))) return false;
        } catch {
          return false;
        }
      } else if (!isJsonValue(payload)) return false;
    } else if (!isTextValue(payload) && !isJsonValue(payload)) {
      return false;
    }
  }
  return true;
}

export function isNotebookShape(value: unknown): value is NotebookDoc {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (!Number.isInteger(v['nbformat']) || !Number.isInteger(v['nbformat_minor']) || !Array.isArray(v['cells'])) return false;
  const metadata = v['metadata'];
  if (metadata !== undefined) {
    if (!isNotebookRecord(metadata)) return false;
    for (const [section, field] of [['language_info', 'name'], ['kernelspec', 'language']] as const) {
      const entry = metadata[section];
      if (entry === undefined) continue;
      if (!isNotebookRecord(entry)) return false;
      const language = entry[field];
      if (language !== undefined && typeof language !== 'string') return false;
    }
  }
  const cells = v['cells'];
  let outputCount = 0;
  for (let index = 0; index < cells.length; index++) {
    if (!Object.prototype.hasOwnProperty.call(cells, index)) return false;
    const value = cells[index];
    if (typeof value !== 'object' || value === null) return false;
    const cell = value as Record<string, unknown>;
    if (!['markdown', 'code', 'raw'].includes(cell['cell_type'] as string)) return false;
    if (!isTextValue(cell['source'])) return false;
    if (cell['id'] !== undefined && typeof cell['id'] !== 'string') return false;
    if (cell['execution_count'] !== undefined && cell['execution_count'] !== null &&
        (!Number.isInteger(cell['execution_count']) || (cell['execution_count'] as number) < 0)) return false;
    if (cell['outputs'] === undefined) continue;
    if (!Array.isArray(cell['outputs'])) return false;
    if (!isDenseArray(cell['outputs'])) return false;
    outputCount += cell['outputs'].length;
    if (outputCount > MAX_OUTPUTS || !cell['outputs'].every(isNotebookOutput)) return false;
  }
  return true;
}
