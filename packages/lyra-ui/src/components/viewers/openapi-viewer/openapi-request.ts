import { fields, firstEntries, stringField, type Fields } from './openapi-reference.js';
import type { ResolvedMedia, ResolvedOperationDetail, ResolvedParameter, ResolvedSchema } from './openapi-operation.js';

/** One parameter of a request: the text entered, and how the document says to send it. */
export interface LyraOpenapiOperationParameter {
  readonly name: string;
  readonly location: string;
  /** Text as typed; for an array, whatever form the reader gave it, such as `a,b`. */
  readonly value: string;
  /** Schema from the document with its local references resolved. Absent when it has none. */
  readonly schema?: unknown;
  /** `style` of the document, or the default of the location. Absent for a parameter described by
   *  `content`, which is sent as that media type. */
  readonly style?: string;
  /** `explode` of the document, or the default of the style. Absent together with `style`. */
  readonly explode?: boolean;
}

/** Input to a host-owned OpenAPI request. The host chooses destinations and credentials. */
export interface LyraOpenapiOperationRequest {
  readonly method: string;
  readonly path: string;
  readonly operationId: string;
  readonly parameters: readonly LyraOpenapiOperationParameter[];
  /** Text of the body: JSON, XML or other text as typed, or URL-encoded form fields. Empty when
   *  the body is in `data`. */
  readonly body: string;
  /** Media type chosen for the body. Absent when the document names none, or only a wildcard. */
  readonly contentType?: string;
  /** The body when it is not text: `FormData` for `multipart/form-data`, or the chosen file. Let
   *  the browser set the `Content-Type` header of a `FormData` body, which carries its boundary. */
  readonly data?: FormData | Blob;
  readonly signal: AbortSignal;
}

/** @deprecated Use {@link LyraOpenapiOperationRequest}. */
export type OpenapiOperationRequest = LyraOpenapiOperationRequest;

export type LyraOpenapiOperationFetcher = (request: LyraOpenapiOperationRequest) => Response | Promise<Response>;

/** @deprecated Use {@link LyraOpenapiOperationFetcher}. */
export type OpenapiOperationFetcher = LyraOpenapiOperationFetcher;

/** Longest parameter value sent. */
export const MAX_PARAMETER_LENGTH = 2048;
const MAX_BODY_FIELDS = 64;
const MAX_CHOICES = 200;

/** One control of the request form. `json` holds an object or array as JSON text. */
export interface RequestField {
  readonly name: string;
  readonly required: boolean;
  readonly kind: 'text' | 'choice' | 'json' | 'file' | 'files';
  readonly choices: readonly string[];
  /** A preset for an array field uses the same repeated parts as an array entered as JSON. */
  readonly arrayField?: boolean;
  readonly initial: string;
  /** Media type of the part from the document's `encoding`, or accepted by a file control. */
  readonly mediaType: string;
}

export type RequestBodyMode = 'text' | 'fields' | 'file';

const record = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value);
export const mediaEssence = (type: string): string => type.split(';', 1)[0]!.trim().toLowerCase();

/** Merges `allOf` branches and unwraps a nullable `anyOf`/`oneOf`, which generators emit for fields. */
export function flattenSchema(value: unknown, depth = 0): Fields {
  const schema = fields(value);
  if (depth > 4) return schema;
  const branches = Array.isArray(schema['allOf']) ? schema['allOf'].slice(0, 32) : [];
  for (const key of ['anyOf', 'oneOf'] as const) {
    const options = Array.isArray(schema[key]) ? schema[key].slice(0, 32) : [];
    const real = options.filter((option: unknown) => fields(option)['type'] !== 'null');
    if (real.length === 1) branches.push(real[0]);
  }
  if (!branches.length) return schema;
  const merged: Record<string, unknown> = {};
  let properties: Fields = {};
  const required: unknown[] = [];
  for (const branch of [...branches.map((entry: unknown) => flattenSchema(entry, depth + 1)), schema]) {
    Object.assign(merged, branch);
    properties = { ...properties, ...fields(branch['properties']) };
    if (Array.isArray(branch['required'])) required.push(...(branch['required'] as unknown[]));
  }
  return { ...merged, properties, required };
}

export function schemaType(schema: Fields): string {
  const type = schema['type'];
  if (Array.isArray(type)) return stringField(type.find((entry: unknown) => entry !== 'null'));
  return stringField(type) || (Object.keys(fields(schema['properties'])).length ? 'object' : '');
}

/** Binary content: `format: binary` in 3.0, `contentMediaType` without an encoding in 3.1. */
function isBinarySchema(schema: Fields): boolean {
  const type = schemaType(schema);
  return (type === 'string' && schema['format'] === 'binary')
    || ((type === '' || type === 'string') && typeof schema['contentMediaType'] === 'string' && schema['contentEncoding'] === undefined);
}

/** Text for a control, or an empty string for a value that is absent or not serializable. */
function valueText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  try { return JSON.stringify(value) ?? ''; } catch { return ''; }
}

function choicesOf(schema: Fields): readonly string[] {
  const values = schema['enum'];
  if (!Array.isArray(values)) return schemaType(schema) === 'boolean' ? ['true', 'false'] : [];
  if (values.length > MAX_CHOICES) return [];
  const texts = values.map(valueText).filter(text => text !== '' && text.length <= MAX_PARAMETER_LENGTH);
  return [...new Set(texts)];
}

/** The control for one parameter: a choice for an enum or boolean, otherwise text. */
export function parameterField(parameter: ResolvedParameter): RequestField {
  const schema = flattenSchema(parameter.schema.schema);
  const choices = choicesOf(schema);
  const value = schema['default'];
  const text = typeof value === 'object' ? '' : valueText(value);
  return {
    name: parameter.name,
    required: parameter.required,
    kind: choices.length ? 'choice' : 'text',
    choices,
    initial: text.length <= MAX_PARAMETER_LENGTH && (!choices.length || choices.includes(text)) ? text : '',
    mediaType: '',
  };
}

function bodyField(name: string, value: unknown, required: boolean, example: unknown, encoding: Fields, limit: number): RequestField {
  const schema = flattenSchema(value);
  const items = flattenSchema(schema['items']);
  const choices = choicesOf(schema);
  const type = schemaType(schema);
  const kind = isBinarySchema(schema) ? 'file'
    : type === 'array' && isBinarySchema(items) ? 'files'
      : choices.length ? 'choice'
        : type === 'array' || type === 'object' ? 'json' : 'text';
  const file = kind === 'file' || kind === 'files';
  const source = example !== undefined ? example
    : schema['default'] !== undefined ? schema['default'] : schema['example'];
  const text = file ? '' : kind === 'json' && source !== undefined ? jsonText(source) : valueText(source);
  return {
    name, required, kind, choices, arrayField: type === 'array',
    initial: (kind === 'choice' ? choices.includes(text) : text.length <= limit) ? text : '',
    mediaType: stringField(encoding['contentType'])
      || (file ? stringField((kind === 'files' ? items : schema)['contentMediaType']) : ''),
  };
}

function jsonText(value: unknown): string {
  try { return JSON.stringify(value, null, 2) ?? ''; } catch { return ''; }
}

const FORM_TYPES = new Set(['multipart/form-data', 'application/x-www-form-urlencoded']);
const BINARY_TYPE = /^(?:image|audio|video|font)\/(?!svg\+xml$)|^application\/(?:octet-stream|pdf|zip|gzip|x-[\w.-]*(?:zip|tar|compressed)|vnd\.(?:openxmlformats|ms-|oasis)[\w.-]*)$/;

export const isBinaryMedia = (type: string): boolean => BINARY_TYPE.test(mediaEssence(type));

/** How the body of one media type is entered. A form without described fields is typed as text. */
export function bodyMode(media: ResolvedMedia | undefined): RequestBodyMode {
  if (!media) return 'text';
  const type = mediaEssence(media.type);
  if (FORM_TYPES.has(type)) {
    return Object.keys(fields(flattenSchema(media.schema.schema)['properties'])).length ? 'fields' : 'text';
  }
  if (isBinarySchema(flattenSchema(media.schema.schema))) return 'file';
  return isBinaryMedia(type) ? 'file' : 'text';
}

/** The controls of a form body, in document order, without fields the server alone writes. */
export function bodyFields(media: ResolvedMedia, limit: number): readonly RequestField[] {
  const schema = flattenSchema(media.schema.schema);
  const required = new Set(Array.isArray(schema['required']) ? schema['required'] : []);
  const example = fields(bodyExample(media));
  return firstEntries(schema['properties'], MAX_BODY_FIELDS)
    .filter(([name, value]) => name !== '' && fields(value)['readOnly'] !== true)
    .map(([name, value]) => bodyField(
      name, value, required.has(name), Object.hasOwn(example, name) ? example[name] : undefined,
      Object.hasOwn(media.encoding, name) ? fields(media.encoding[name]) : {}, limit,
    ));
}

function bodyExample(media: ResolvedMedia): unknown {
  if (media.examples.length) return media.examples[0]!.value;
  const schema: ResolvedSchema['schema'] = media.schema.schema;
  if (!record(schema)) return undefined;
  if (schema['example'] !== undefined) return schema['example'];
  return Array.isArray(schema['examples']) ? schema['examples'][0] : schema['default'];
}

/** The text body to start from: the first example, unless it is longer than the field accepts. */
export function bodyPrefill(media: ResolvedMedia | undefined, limit: number): string {
  if (!media) return '';
  const example = bodyExample(media);
  if (example === undefined) return '';
  // A string example of a non-JSON type is the document itself; for JSON it is a JSON string.
  const text = typeof example === 'string' && !/[/+]json$/.test(mediaEssence(media.type)) ? example : jsonText(example);
  return text.length <= limit ? text : '';
}

/** Whether `text` is acceptable for a `json` field; an empty optional field is left out. */
export function isJsonField(text: string): boolean {
  if (!text.trim()) return true;
  try {
    JSON.parse(text);
    return true;
  } catch { return false; }
}

type Realm = Window & typeof globalThis;

/** Each array item gets its own part unless the document specifies a content type for the field. */
export function formFieldValues(field: RequestField, text: string): string[] {
  if (field.kind !== 'json' && !field.arrayField) return [text];
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    // A document can list a non-JSON string even on an array field.
    if (field.kind === 'choice') return [text];
    throw error;
  }
  return Array.isArray(value) && !field.mediaType ? value.map(valueText) : [valueText(value)];
}

function appendField(target: FormData | URLSearchParams, field: RequestField, text: string, view: Realm): void {
  for (const value of formFieldValues(field, text)) {
    // A part of a declared type is a Blob, the only way FormData carries a type for a value.
    if (field.mediaType && target instanceof view.FormData) target.append(field.name, new view.Blob([value], { type: field.mediaType }));
    else target.append(field.name, value);
  }
}

interface RequestSource {
  readonly method: string;
  readonly path: string;
  readonly operationId: string;
  readonly detail: ResolvedOperationDetail;
  readonly media: ResolvedMedia | undefined;
  readonly maxBodyLength: number;
  readonly signal: AbortSignal;
}

/** Parameters that can be sent: those with both a name and a location. */
export function requestParameters(detail: ResolvedOperationDetail): readonly ResolvedParameter[] {
  return detail.parameters.filter(parameter => parameter.name && parameter.location);
}

/** Builds the frozen request from the submitted form. Controls are named `p0`, `body` and `b0`. */
export function buildRequest(form: FormData, source: RequestSource, view: Realm): OpenapiOperationRequest {
  const { media, maxBodyLength } = source;
  const text = (name: string, limit: number): string => {
    const value = form.get(name);
    return typeof value === 'string' ? value.slice(0, limit) : '';
  };
  const files = (name: string): File[] =>
    form.getAll(name).filter((value): value is File => typeof value !== 'string' && (value.name !== '' || value.size > 0));
  const mode = source.detail.requestBody ? bodyMode(media) : 'text';
  let body = '';
  let data: FormData | Blob | undefined;
  if (mode === 'text') body = text('body', maxBodyLength);
  else if (mode === 'file') data = files('body')[0];
  else if (media) {
    const target = mediaEssence(media.type) === 'multipart/form-data' ? new view.FormData() : new view.URLSearchParams();
    bodyFields(media, maxBodyLength).forEach((field, index) => {
      if (field.kind === 'file' || field.kind === 'files') {
        for (const file of files('b' + index)) {
          if (target instanceof view.FormData) target.append(field.name, file, file.name);
          else target.append(field.name, file.name);
        }
        return;
      }
      // The limit is for typed text; a choice cut to it could be another choice.
      const value = text('b' + index, field.kind === 'choice' ? MAX_PARAMETER_LENGTH : maxBodyLength);
      // An empty optional field is left out rather than sent as an empty value. Blanks are empty only as JSON.
      if (field.kind === 'json' ? value.trim() : value) appendField(target, field, value, view);
    });
    if (target instanceof view.FormData) data = target;
    else body = target.toString();
  }
  const chosen = media?.type ?? '';
  const contentType = chosen.includes('*') ? (data instanceof view.Blob ? data.type : '') : chosen;
  return Object.freeze({
    method: source.method,
    path: source.path,
    operationId: source.operationId,
    parameters: Object.freeze(requestParameters(source.detail).map(({ name, location, schema, style, explode }, index) =>
      Object.freeze({
        name, location, value: text('p' + index, MAX_PARAMETER_LENGTH),
        ...(schema.schema === undefined ? {} : { schema: schema.schema }),
        ...(style === undefined ? {} : { style, explode }),
      }))),
    body,
    ...(contentType ? { contentType } : {}),
    ...(data ? { data } : {}),
    signal: source.signal,
  });
}
