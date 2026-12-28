import { html, nothing } from 'lit';
import { renderLimitNotice, type OpenapiViewContext } from './openapi-context.js';
import { fields, firstEntries, stringField, type Operation } from './openapi-reference.js';
import { HTTP_TOKEN, type ResolvedOperationDetail } from './openapi-operation.js';
import {
  bodyFields, bodyMode, bodyPrefill, flattenSchema, formFieldValues, mediaEssence, schemaType, type RequestField,
} from './openapi-request.js';

const NO_SERVER = 'https://example.invalid';
const MAX_SAMPLE_BODY = 8192;
const MAX_EXAMPLE_DEPTH = 6;
const MAX_EXAMPLE_NODES = 200;
const MEDIA_TYPE = /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+(?:\s*;\s*[\w-]+=[\w.:"-]+)*$/;
/** Controls and direction-changing characters: invisible, and able to disguise or end what is pasted. */
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/;
const HIDDEN_ALL = new RegExp(HIDDEN.source, 'g');

/** A POSIX shell word: single quotes, or `$'…'` with octal bytes when it holds hidden characters.
 *  No quote stands inside the latter, so a shell that does not know the form still runs nothing. */
export function shellQuote(text: string): string {
  // A NUL byte cannot be part of an argument.
  const value = text.replaceAll('\0', '');
  if (!HIDDEN.test(value)) return `'${value.replaceAll("'", "'\\''")}'`;
  const escaped = value.replaceAll('\\', '\\\\').replaceAll("'", '\\047').replace(HIDDEN_ALL, character =>
    [...new TextEncoder().encode(character)].map(byte => '\\' + byte.toString(8).padStart(3, '0')).join(''));
  return `$'${escaped}'`;
}

const escapeHidden = (text: string): string => text.replace(HIDDEN_ALL, character =>
  '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'));

/** A double-quoted string, valid in both JavaScript and Python. */
export function stringLiteral(text: string): string {
  return escapeHidden(JSON.stringify(text));
}

/** The Python literal of a JSON value. */
export function pythonLiteral(value: unknown, indent = ''): string {
  if (value === null || value === undefined) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'string') return stringLiteral(value);
  if (typeof value !== 'object') return String(value);
  const inner = indent + '    ';
  const list = Array.isArray(value);
  const items = list
    ? value.map((item: unknown) => pythonLiteral(item, inner))
    : Object.entries(value).map(([key, item]) => `${stringLiteral(key)}: ${pythonLiteral(item, inner)}`);
  const [open, close] = list ? '[]' : '{}';
  return items.length ? `${open}\n${items.map(item => `${inner}${item},\n`).join('')}${indent}${close}` : `${open}${close}`;
}

/** A value of the shape a schema describes, or undefined when it says too little. */
export function schemaExample(source: unknown): unknown {
  let nodes = MAX_EXAMPLE_NODES;
  const visit = (value: unknown, depth: number): unknown => {
    if (depth > MAX_EXAMPLE_DEPTH || --nodes < 0) return undefined;
    const schema = flattenSchema(value);
    for (const key of ['example', 'default', 'const']) if (schema[key] !== undefined) return schema[key];
    for (const key of ['examples', 'enum']) {
      const values = schema[key];
      if (Array.isArray(values) && values.length) return values[0] as unknown;
    }
    switch (schemaType(schema)) {
      case 'object': {
        // Without a prototype, so that a property named `__proto__` is an ordinary one.
        const result = Object.create(null) as Record<string, unknown>;
        for (const [name, property] of firstEntries(schema['properties'], MAX_EXAMPLE_NODES)) {
          if (fields(property)['readOnly'] === true) continue;
          const example = visit(property, depth + 1);
          if (example !== undefined) result[name] = example;
        }
        return result;
      }
      case 'array': {
        const item = visit(schema['items'], depth + 1);
        return item === undefined ? [] : [item];
      }
      case 'string': return 'string';
      case 'integer':
      case 'number': return 0;
      case 'boolean': return true;
      default: {
        const branch = [schema['oneOf'], schema['anyOf']].find(entry => Array.isArray(entry) && entry.length > 0) as unknown[] | undefined;
        return branch ? visit(branch[0], depth + 1) : undefined;
      }
    }
  };
  return visit(source, 0);
}

/** The first server of an operation, with the defaults of its variables, as an address without
 *  user name, password, query or fragment. A relative one is resolved against `base`. */
export function serverAddress(server: unknown, base: string | undefined, view: { readonly URL: typeof URL }): URL {
  const entry = fields(server);
  const variables = fields(entry['variables']);
  const text = stringField(entry['url']).slice(0, 2048).replace(/\{([^{}]+)\}/g, (match, name: string) =>
    (Object.hasOwn(variables, name) && stringField(fields(variables[name])['default'])) || match);
  for (const candidate of base === undefined ? [NO_SERVER] : [base, NO_SERVER]) {
    // An address that still has a variable names no server.
    if (!text || /[{}]/.test(text)) break;
    try {
      const url = new view.URL(text, candidate);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') break;
      url.username = url.password = url.search = url.hash = '';
      return url;
    } catch { /* Not an address: the next base, or the placeholder. */ }
  }
  return new view.URL(NO_SERVER);
}

type SampleBody =
  | { readonly kind: 'json' | 'text'; readonly text: string }
  | { readonly kind: 'form'; readonly fields: readonly { readonly name: string; readonly value: string | undefined }[] }
  | { readonly kind: 'file' };

interface Sample {
  readonly method: string;
  readonly url: string;
  readonly headers: readonly (readonly [name: string, value: string])[];
  readonly body: SampleBody | undefined;
}

const jsonText = (value: unknown): string => JSON.stringify(value, null, 2) ?? '';

/** What a form field starts with, or a placeholder for the reader to fill in. */
function fieldValue(field: RequestField): string | undefined {
  if (field.kind === 'file' || field.kind === 'files') return undefined;
  return field.initial || field.choices[0] || (field.kind === 'json' ? '{}' : `{${field.name}}`);
}

function sampleBody(detail: ResolvedOperationDetail): SampleBody | undefined {
  const media = detail.requestBody?.media[0];
  if (!media) return undefined;
  const mode = bodyMode(media);
  if (mode === 'file') return { kind: 'file' };
  if (mode === 'fields') {
    const entries = bodyFields(media, MAX_SAMPLE_BODY).flatMap(field => {
      const text = fieldValue(field);
      const values = field.arrayField && text !== undefined ? formFieldValues(field, text) : [text];
      return values.map(value => ({ name: field.name, value }));
    });
    return mediaEssence(media.type) === 'multipart/form-data'
      ? { kind: 'form', fields: entries }
      : { kind: 'text', text: new URLSearchParams(entries.map(({ name, value }) => [name, value ?? ''])).toString() };
  }
  const written = bodyPrefill(media, MAX_SAMPLE_BODY);
  if (!/[/+]json$/.test(mediaEssence(media.type))) return written ? { kind: 'text', text: written } : undefined;
  const text = written || jsonText(schemaExample(media.schema.schema));
  return text && text.length <= MAX_SAMPLE_BODY ? { kind: 'json', text } : undefined;
}

/** Headers of a sample. Values the reader has to supply, secrets above all, are `{name}`. */
function sampleHeaders(detail: ResolvedOperationDetail, body: SampleBody | undefined): Sample['headers'] {
  const headers = new Map<string, [string, string]>();
  const add = (name: string, value: string): void => { if (HTTP_TOKEN.test(name)) headers.set(name.toLowerCase(), [name, value]); };
  const accepted = detail.responses.find(({ code }) => code.startsWith('2'))?.content.media[0]?.type ?? '';
  if (MEDIA_TYPE.test(accepted)) add('Accept', accepted);
  const type = detail.requestBody?.media[0]?.type ?? '';
  // The client writes the type of a form itself, with the boundary of its parts.
  if (body && body.kind !== 'form' && MEDIA_TYPE.test(type)) add('Content-Type', type);
  for (const scheme of detail.security?.[0] ?? []) if (scheme.header) add(...scheme.header);
  for (const { name, location, required } of detail.parameters) {
    if (location === 'header' && required && !headers.has(name.toLowerCase())) add(name, `{${name}}`);
  }
  return [...headers.values()];
}

function javascriptSample({ method, url, headers, body }: Sample): string {
  const target = `await fetch(${stringLiteral(url)}, {`;
  if (!headers.length && !body) return `${target} method: ${stringLiteral(method)} });`;
  const lines = [`method: ${stringLiteral(method)}`];
  if (headers.length) lines.push(`headers: {\n${headers.map(([name, value]) => `    ${stringLiteral(name)}: ${stringLiteral(value)}`).join(',\n')}\n  }`);
  let before = '';
  if (body?.kind === 'form') {
    before = `const body = new FormData();\n${body.fields.map(({ name, value }) =>
      `body.append(${stringLiteral(name)}, ${value === undefined ? 'fileInput.files[0]' : stringLiteral(value)});\n`).join('')}`;
    lines.push('body');
  } else if (body?.kind === 'file') lines.push('body: fileInput.files[0]');
  // In an object literal `__proto__` sets the prototype instead of a property.
  else if (body?.kind === 'json' && !body.text.includes('\x22__proto__\x22')) {
    lines.push(`body: JSON.stringify(${escapeHidden(body.text).replaceAll('\n', '\n  ')})`);
  } else if (body) lines.push(`body: ${stringLiteral(body.text)}`);
  return `${before}${target}\n  ${lines.join(',\n  ')}\n});`;
}

const PYTHON_FILE = `open(${stringLiteral('file')}, ${stringLiteral('rb')})`;

function pythonSample({ method, url, headers, body }: Sample): string {
  const lines = [stringLiteral(method), stringLiteral(url)];
  if (headers.length) lines.push(`headers=${pythonLiteral(Object.fromEntries(headers), '    ')}`);
  if (body?.kind === 'form') {
    lines.push(`files=[\n${body.fields.map(({ name, value }) =>
      `        (${stringLiteral(name)}, ${value === undefined ? PYTHON_FILE : `(None, ${stringLiteral(value)})`}),\n`).join('')}    ]`);
  } else if (body?.kind === 'file') lines.push(`data=${PYTHON_FILE}`);
  else if (body?.kind === 'json') lines.push(`json=${pythonLiteral(JSON.parse(body.text), '    ')}`);
  else if (body) lines.push(`data=${stringLiteral(body.text)}.encode()`);
  return `import requests\n\nresponse = requests.request(\n${lines.map(line => `    ${line},\n`).join('')})`;
}

function curlSample({ method, url, headers, body }: Sample): string {
  // curl expands braces itself unless told not to.
  const lines = [`curl --request ${method}${url.includes('{') ? ' --globoff' : ''} --url '${url.replaceAll("'", '%27')}'`];
  for (const [name, value] of headers) lines.push(`--header ${shellQuote(`${name}: ${value}`)}`);
  if (body?.kind === 'form') {
    for (const { name, value } of body.fields) {
      // curl ends the name at the first `=` and has no way to escape one.
      if (name.includes('=')) continue;
      lines.push(value === undefined ? `--form ${shellQuote(`${name}=@file`)}` : `--form-string ${shellQuote(`${name}=${value}`)}`);
    }
  } else if (body?.kind === 'file') lines.push(`--data-binary ${shellQuote('@file')}`);
  else if (body) lines.push(`--data-raw ${shellQuote(body.text)}`);
  return lines.join(' \\\n  ');
}

interface SampleSource {
  readonly item: Operation;
  readonly detail: ResolvedOperationDetail;
  readonly clients: readonly string[] | undefined;
  /** Address of the document, for a relative server. */
  readonly base: string | undefined;
  readonly view: { readonly URL: typeof URL };
}

const GENERATORS: Readonly<Record<string, (sample: Sample) => string>> = {
  javascript: javascriptSample, python: pythonSample, curl: curlSample,
};

/** The URL parser percent-encodes the braces of a path template; the reader fills `{id}` in. */
const readable = (text: string): string => text.replaceAll(/%7B([\w.~-]+)%7D/giu, '{$1}');

function buildSample({ item, detail, base, view }: SampleSource): Sample {
  const url = serverAddress(item.server, base, view);
  url.pathname = url.pathname.replace(/\/+$/, '') + item.path;
  const query = detail.parameters.filter(({ name, location, required }) => location === 'query' && required && name)
    .map(({ name }) => `${encodeURIComponent(name)}={${encodeURIComponent(name)}}`).join('&');
  // Clients refuse or drop a body on these methods.
  const body = item.method === 'GET' || item.method === 'HEAD' ? undefined : sampleBody(detail);
  return {
    method: item.method,
    url: readable(url.href) + (query && '?' + query),
    headers: sampleHeaders(detail, body),
    body,
  };
}

const MAX_DEFAULT_SAMPLES = 8;

/** Authored samples, or generated ones for the languages in `clients`. */
export function renderSamples(context: OpenapiViewContext, source: SampleSource) {
  const { item, clients, view } = source;
  const authored = source.detail.authoredSamples;
  const url = new view.URL(NO_SERVER);
  url.pathname = item.path;
  const http = `${item.method} ${readable(url.pathname)} HTTP/1.1`;
  const block = (language: string, code: string) =>
    html`<lr-code-block-core .language=${language} .code=${code} .strings=${context.strings}></lr-code-block-core>`;
  if (!clients) {
    const shown = authored.length ? authored.slice(0, MAX_DEFAULT_SAMPLES) : [{ lang: 'http', source: http }];
    return html`${shown.map(sample => block(sample.lang, sample.source))}${authored.length > MAX_DEFAULT_SAMPLES
      ? renderLimitNotice(context, MAX_DEFAULT_SAMPLES)
      : nothing}`;
  }
  let sample: Sample | undefined;
  return clients.map(lang => {
    const name = lang.toLowerCase();
    const written = authored.find(entry => entry.lang.toLowerCase() === name)?.source;
    if (written) return block(lang, written);
    if (name === 'http') return block(lang, http);
    const generate = Object.hasOwn(GENERATORS, name) ? GENERATORS[name] : undefined;
    return generate ? block(lang, generate(sample ??= buildSample(source))) : nothing;
  });
}
