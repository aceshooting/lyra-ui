import { ownDataProperty } from './json-bytes.js';
import { firstMessage, pointerSegment } from './json-admission.js';
import { buildCatalogPrompt, exportCatalogJsonSchema, exportCatalogRootSchema } from './prompts.js';
import type { LyraGenJsonSchemaOptions, LyraGenPromptOptions } from './prompts.js';
import { parseJson } from './schema.js';
import type { JsonObject, JsonValue, LyraGenCatalog, LyraGenNode, LyraGenResult, LyraGenSchema, LyraGenView } from './types.js';

export interface LyraGenProviderToolOptions {
  /** Tool or function name; 1-64 ASCII letters, digits, `_` or `-`. Default `render_view`. */
  readonly name?: string;
  /** Replaces the catalog prompt as the tool description, for hosts that send the prompt elsewhere. */
  readonly description?: string;
  /** Options for the default description built by `buildCatalogPrompt()`. */
  readonly prompt?: LyraGenPromptOptions;
  /** Options for the input schema built by `exportCatalogJsonSchema()`. */
  readonly schema?: LyraGenJsonSchemaOptions;
  /**
   * `'view'` (default): the tool input is the whole generated `LyraGenView`. `'root'`: the host owns
   * the envelope, so the input is `{ root, ...extraProperties }` and the default description asks for
   * that object; wrap the result with `createViewFromRoot()`.
   */
  readonly output?: 'view' | 'root';
  /** With `output: 'root'`: host fields next to `root` (for example a `title`), each a bounded schema; at most 16. */
  readonly extraProperties?: Readonly<Record<string, LyraGenSchema>>;
  /** With `output: 'root'`: the `extraProperties` names the model must supply. */
  readonly extraRequired?: readonly string[];
}

export interface LyraGenOpenAiToolOptions extends LyraGenProviderToolOptions {
  /**
   * Passed through as `function.strict` when set. Strict mode needs every property required and
   * accepts fewer keywords than the catalog schema uses, so leave it unset unless you have checked
   * the schema against your provider.
   */
  readonly strict?: boolean;
}

/** Anthropic Messages API tool definition. */
export interface LyraGenAnthropicTool { readonly name: string; readonly description: string; readonly input_schema: JsonObject }
/** OpenAI Chat Completions function tool. */
export interface LyraGenOpenAiTool {
  readonly type: 'function';
  readonly function: { readonly name: string; readonly description: string; readonly parameters: JsonObject; readonly strict?: boolean };
}
/** A plain `{ description, inputSchema }` tool; wrap `inputSchema` with the AI SDK's `jsonSchema()` helper. */
export interface LyraGenAiSdkTool { readonly description: string; readonly inputSchema: JsonObject }

const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/;

function parts(catalog: LyraGenCatalog, options: LyraGenProviderToolOptions): { name: string; description: string; schema: JsonObject } {
  const name = options.name ?? 'render_view';
  if (!TOOL_NAME.test(name)) throw new RangeError('Tool names use 1 to 64 ASCII letters, digits, underscores or hyphens.');
  if (options.output !== undefined && options.output !== 'view' && options.output !== 'root') throw new RangeError('Tool output is view or root.');
  if (options.output !== 'root') {
    if (options.extraProperties !== undefined || options.extraRequired !== undefined) throw new RangeError('Extra fields need output root.');
    return { name, description: options.description ?? buildCatalogPrompt(catalog, options.prompt), schema: exportCatalogJsonSchema(catalog, options.schema) };
  }
  const schema = exportCatalogRootSchema(catalog, { ...options.schema, ...(options.extraProperties ? { extraProperties: options.extraProperties } : {}), ...(options.extraRequired ? { extraRequired: options.extraRequired } : {}) });
  const fields = Object.keys(options.extraProperties ?? {}).map(field => options.extraRequired?.includes(field) ? field : `${field}?`);
  return { name, description: options.description ?? buildCatalogPrompt(catalog, { output: 'root', ...options.prompt, rootFields: fields }), schema };
}

/** The identity a host wraps around a generated root node. */
export interface LyraGenViewEnvelope {
  readonly surfaceId: string;
  /** Defaults to 0. */
  readonly revision?: number;
}

/**
 * Wrap a root node generated with `output: 'root'` into a `LyraGenView` for the catalog; the result
 * still goes through `validateView()`. Pass `input.root` of the tool call as `root`.
 */
export function createViewFromRoot(catalog: LyraGenCatalog, root: LyraGenNode, envelope: LyraGenViewEnvelope): LyraGenView {
  const revision = envelope.revision ?? 0;
  if (!root || typeof root !== 'object' || Array.isArray(root)) throw new TypeError('A view root is a node object.');
  if (typeof envelope.surfaceId !== 'string' || !envelope.surfaceId || !Number.isSafeInteger(revision) || revision < 0) throw new RangeError('A view needs a surface id and a non-negative integer revision.');
  return { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: envelope.surfaceId, revision, root };
}

/** The catalog prompt and view schema as an Anthropic tool; the tool input is the generated view. */
export function createAnthropicTool(catalog: LyraGenCatalog, options: LyraGenProviderToolOptions = {}): LyraGenAnthropicTool {
  const { name, description, schema } = parts(catalog, options);
  return { name, description, input_schema: schema };
}

/** The catalog prompt and view schema as an OpenAI function tool; the arguments are the generated view. */
export function createOpenAiTool(catalog: LyraGenCatalog, options: LyraGenOpenAiToolOptions = {}): LyraGenOpenAiTool {
  const { name, description, schema } = parts(catalog, options);
  return { type: 'function', function: { name, description, parameters: schema, ...(options.strict === undefined ? {} : { strict: options.strict }) } };
}

/** The catalog prompt and view schema as a dependency-free AI SDK-style tool object. */
export function createAiSdkTool(catalog: LyraGenCatalog, options: Omit<LyraGenProviderToolOptions, 'name'> = {}): LyraGenAiSdkTool {
  const { description, schema } = parts(catalog, options);
  return { description, inputSchema: schema };
}

const TOKEN_PIECE = /( ?[A-Za-z]+)|( ?[0-9]+)|(\s+)|([^\s])/gu;

/**
 * Approximate token count for comparing prompt variants; not a provider tokenizer. Letter runs cost
 * one piece per four letters and per camelCase segment, digit runs one per three digits, every
 * punctuation or non-ASCII code point one, and a whitespace run one unless it is a single space.
 */
export function estimatePromptTokens(text: string): number {
  let total = 0;
  for (const [, letters, digits, space] of text.matchAll(TOKEN_PIECE)) {
    if (letters !== undefined) for (const part of letters.trimStart().split(/(?<=[a-z])(?=[A-Z])/u)) total += Math.ceil(part.length / 4);
    else if (digits !== undefined) total += Math.ceil(digits.trimStart().length / 3);
    else if (space !== undefined) total += space.length === 1 && space !== '\n' ? 0 : 1;
    else total += 1;
  }
  return total;
}

export interface LyraGenToolInputOptions {
  /** Longest accepted JSON string in UTF-16 code units; longer input fails `tool-input.too-large`. Default 262144. */
  readonly maxLength?: number;
  /** When the input is an object, parse its string member of this name (for example `board`) instead of the input itself. */
  readonly member?: string;
}
const STRAY_CLOSERS = 4;

/**
 * Opt-in tolerance for a provider tool call whose object-typed argument arrived as a JSON string,
 * sometimes with a stray trailing bracket. A string (or the named string member) is bounded,
 * trimmed, parsed with `parseJson` (rejecting duplicate or unsafe keys) and returned with a
 * `tool-input.stringified` warning, or with `tool-input.trimmed` when up to four trailing `}`/`]`
 * characters had to be dropped to parse it.
 * The parsed value must be an object. Nothing is evaluated, and any other input is returned
 * unchanged without a diagnostic; pass the result to `validateView()` as usual.
 */
export function parseToolInput(input: unknown, options: LyraGenToolInputOptions = {}): LyraGenResult<JsonValue> {
  const path = options.member === undefined ? '' : `/${pointerSegment(options.member)}`;
  const fail = (code: string, message: string, hint: string): LyraGenResult<JsonValue> => ({ ok: false, diagnostics: [{ code, path, message, hint, severity: 'error' }] });
  let isObject = false;
  try { isObject = input !== null && typeof input === 'object' && !Array.isArray(input); }
  catch {
    return fail('tool-input.invalid', 'The argument could not be read as a JSON object.', options.member === undefined ? 'Send a valid JSON object.' : `Send a valid JSON object for ${options.member}.`);
  }
  const holder = options.member !== undefined && isObject ? input as Record<string, unknown> : undefined;
  let raw: unknown = input;
  if (holder) {
    const member = ownDataProperty(holder, options.member!);
    if (member.accessor) return fail('tool-input.invalid', 'The argument is not a plain JSON object.', `Send a valid JSON object for ${options.member}.`);
    raw = member.value;
  }
  if (typeof raw !== 'string') return { ok: true, value: input as JsonValue, diagnostics: [] };
  const maxLength = Number.isFinite(options.maxLength) ? Math.max(0, Math.floor(options.maxLength!)) : 262_144;
  if (raw.length > maxLength) return fail('tool-input.too-large', `The JSON string is longer than ${maxLength} characters.`, `Send a smaller object (limit ${maxLength} characters).`);
  const parseLimits = maxLength > 262_144 ? { maxBytes: maxLength } : undefined;
  let text = raw.trim();
  for (let dropped = 0; dropped <= STRAY_CLOSERS; dropped++) {
    const parsed = parseJson(text, parseLimits);
    if (parsed.ok) {
      if (parsed.value !== null && typeof parsed.value === 'object' && !Array.isArray(parsed.value)) {
        const warning = { code: dropped ? 'tool-input.trimmed' : 'tool-input.stringified', path, message: dropped ? `The argument was a JSON string with ${dropped} stray trailing bracket${dropped === 1 ? '' : 's'}; it was parsed after dropping them.` : 'The argument was a JSON string; it was parsed as an object.', hint: 'Send the object itself, not a JSON string.', severity: 'warning' as const };
        if (holder) {
          const copy: Record<string, unknown> = {};
          try {
            for (const key of Object.keys(holder)) {
              if (key === options.member!) continue;
              const entry = ownDataProperty(holder, key);
              if (entry.accessor) return fail('tool-input.invalid', 'The argument is not a plain JSON object.', `Send a valid JSON object for ${options.member}.`);
              Object.defineProperty(copy, key, { value: entry.value, writable: true, enumerable: true, configurable: true });
            }
          } catch {
            return fail('tool-input.invalid', 'The argument could not be read as a JSON object.', `Send a valid JSON object for ${options.member}.`);
          }
          Object.defineProperty(copy, options.member!, { value: parsed.value, writable: true, enumerable: true, configurable: true });
          return { ok: true, value: copy as JsonValue, diagnostics: [warning] };
        }
        return { ok: true, value: parsed.value, diagnostics: [warning] };
      }
      break;
    }
    const code = parsed.diagnostics[0]?.code;
    if (code !== 'json.syntax') {
      return fail(code?.startsWith('limit.') ? 'tool-input.too-large' : 'tool-input.invalid', firstMessage(parsed.diagnostics, 'The argument is a string that is not a valid JSON object.'), options.member === undefined ? 'Send a valid JSON object without duplicate or unsafe keys.' : `Send a valid JSON object for ${options.member}.`);
    }
    if (!/[}\]]$/u.test(text)) break;
    text = text.slice(0, -1).trimEnd();
  }
  return fail('tool-input.invalid', 'The argument is a string that is not a JSON object.', options.member === undefined ? 'Send a JSON object, not a string.' : `Send a JSON object for ${options.member}, not a string.`);
}
