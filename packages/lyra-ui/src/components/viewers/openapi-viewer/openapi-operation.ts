import {
  exampleCode, fields, firstEntries, resolveReference, stringField, type Fields, type Operation,
} from './openapi-reference.js';
import { schemaPart } from './openapi-schema-pages.js';

/** A schema as shown: its first part, and its source for the parts behind "Show more". */
export interface ResolvedSchema {
  readonly source: unknown;
  readonly schema: unknown;
  readonly more: boolean;
}

interface ResolvedExample {
  readonly name: string;
  readonly code: string;
  readonly value: unknown;
}

export interface ResolvedMedia {
  readonly type: string;
  readonly schema: ResolvedSchema;
  readonly examples: readonly ResolvedExample[];
  readonly encoding: Fields;
}

export interface ResolvedHeader {
  readonly name: string;
  readonly ref: string;
  readonly required: boolean;
  readonly description: string;
  readonly schema: ResolvedSchema;
}

export interface ResolvedContent {
  readonly description: string;
  readonly ref: string;
  readonly media: readonly ResolvedMedia[];
  readonly headers: readonly ResolvedHeader[];
}

export interface ResolvedParameter {
  readonly name: string;
  readonly location: string;
  readonly ref: string;
  readonly required: boolean;
  readonly description: string;
  readonly schema: ResolvedSchema;
  /** How the value is written; absent for a parameter described by `content`. */
  readonly style?: string;
  readonly explode?: boolean;
}

interface ResolvedScheme {
  readonly name: string;
  /** Header that carries it in a sample, with a placeholder for the secret. */
  readonly header?: readonly [name: string, value: string] | undefined;
  readonly type: string;
  readonly scopes: readonly string[];
}

export interface ResolvedOperationDetail {
  readonly description: string;
  /** Alternatives, each a list of schemes needed together. An empty list, or an empty alternative,
   *  needs no authorization; undefined means the document says nothing. */
  readonly security: readonly (readonly ResolvedScheme[])[] | undefined;
  readonly parameters: readonly ResolvedParameter[];
  readonly requestBody: ResolvedContent | undefined;
  readonly requestBodyRequired: boolean;
  readonly responses: readonly { readonly code: string; readonly content: ResolvedContent }[];
  readonly authoredSamples: readonly { readonly lang: string; readonly source: string }[];
}

const MAX_PARAMETERS = 64;
const MAX_RESPONSES = 32;
const MAX_MEDIA_TYPES = 12;
const MAX_HEADERS = 32;
const MAX_NAMED_EXAMPLES = 4;
const MAX_SECURITY_ALTERNATIVES = 16;
const MAX_SECURITY_SCHEMES = 16;
const MAX_SECURITY_SCOPES = 64;

function resolveSchema(doc: Fields, source: unknown): ResolvedSchema {
  return { source, ...schemaPart(doc, source) };
}

function resolveExamples(doc: Fields, media: Fields): readonly ResolvedExample[] {
  const values: [string, unknown][] = [];
  if (media['example'] !== undefined) values.push(['example', media['example']]);
  for (const [name, raw] of firstEntries(media['examples'], MAX_NAMED_EXAMPLES)) {
    const item = resolveReference(doc, raw);
    if (item['value'] !== undefined) values.push([name, item['value']]);
  }
  const resolved: ResolvedExample[] = [];
  for (const [name, value] of values) {
    const code = exampleCode(value);
    if (code !== undefined) resolved.push({ name, code, value });
  }
  return resolved;
}

/** The schema of a parameter or header, which may sit under its single `content` entry instead. */
function describedSchema(doc: Fields, node: Fields): ResolvedSchema {
  const source = node['schema'] !== undefined
    ? node['schema']
    : fields(firstEntries(node['content'], 1)[0]?.[1])['schema'];
  return resolveSchema(doc, source);
}

function resolveContent(doc: Fields, value: unknown): ResolvedContent {
  const node = resolveReference(doc, value);
  return {
    description: stringField(node['description']),
    ref: stringField(node['$ref']),
    media: firstEntries(node['content'], MAX_MEDIA_TYPES).map(([type, raw]) => {
      const media = resolveReference(doc, raw);
      return {
        type,
        schema: resolveSchema(doc, media['schema']),
        examples: resolveExamples(doc, media),
        encoding: fields(media['encoding']),
      };
    }),
    headers: firstEntries(node['headers'], MAX_HEADERS).map(([name, raw]) => {
      const header = resolveReference(doc, raw);
      return {
        name,
        ref: stringField(header['$ref']),
        required: header['required'] === true,
        description: stringField(header['description']),
        schema: describedSchema(doc, header),
      };
    }),
  };
}

function schemeType(scheme: Fields): string {
  const type = stringField(scheme['type']);
  const extra = type === 'http'
    ? [scheme['scheme'], scheme['bearerFormat']]
    : type === 'apiKey' ? [scheme['in'], scheme['name']] : [];
  return [type, ...extra.map(stringField)].filter(Boolean).join(' ');
}

/** An operation's own `security` replaces the document's, an empty array included. */
function resolveSecurity(doc: Fields, operation: Fields): ResolvedOperationDetail['security'] {
  const declared = Array.isArray(operation['security']) ? operation['security'] : doc['security'];
  if (!Array.isArray(declared)) return undefined;
  const schemes = fields(fields(doc['components'])['securitySchemes']);
  const requirements = declared
    .slice(0, MAX_SECURITY_ALTERNATIVES)
    .filter((entry: unknown) => entry !== null && typeof entry === 'object' && !Array.isArray(entry));
  // Entries that are all unusable say nothing; they must not read as "no authorization".
  if (declared.length > 0 && requirements.length === 0) return undefined;
  return requirements.map(requirement =>
    firstEntries(requirement, MAX_SECURITY_SCHEMES).map(([name, scopes]) => {
      const scheme = resolveReference(doc, Object.hasOwn(schemes, name) ? schemes[name] : undefined);
      return {
        name,
        type: schemeType(scheme),
        header: schemeHeader(name, scheme),
        scopes: Array.isArray(scopes) ? scopes.slice(0, MAX_SECURITY_SCOPES).map(stringField).filter(Boolean) : [],
      };
    }));
}

/** The documented serialization, completed with the defaults of the specification. */
function serialization(parameter: Fields): Pick<ResolvedParameter, 'style' | 'explode'> {
  if (parameter['schema'] === undefined && parameter['content'] !== undefined) return {};
  const style = stringField(parameter['style']) || (/^(?:query|cookie)$/.test(stringField(parameter['in'])) ? 'form' : 'simple');
  return { style, explode: typeof parameter['explode'] === 'boolean' ? parameter['explode'] : style === 'form' };
}

/** Resolves everything an expanded operation shows. */
export function resolveOperationDetail(doc: Fields, item: Operation): ResolvedOperationDetail {
  const operation = item.operation;
  const own: unknown[] = Array.isArray(operation['parameters']) ? operation['parameters'] : [];
  const parameters = new Map<string, Fields>();
  for (const raw of [...item.parameters.slice(0, MAX_PARAMETERS), ...own.slice(0, MAX_PARAMETERS)]) {
    const p = resolveReference(doc, raw);
    parameters.set(JSON.stringify([p['in'], p['name'], p['$ref']].map(stringField)), p);
  }
  const samples = operation['x-codeSamples'];
  const body = operation['requestBody'];
  return {
    description: stringField(operation['description']),
    security: resolveSecurity(doc, operation),
    parameters: [...parameters.values()].map(field => ({
      name: stringField(field['name']),
      location: stringField(field['in']),
      ref: stringField(field['$ref']),
      required: field['required'] === true,
      description: stringField(field['description']),
      schema: describedSchema(doc, field),
      ...serialization(field),
    })),
    requestBody: body ? resolveContent(doc, body) : undefined,
    requestBodyRequired: body ? resolveReference(doc, body)['required'] === true : false,
    responses: firstEntries(operation['responses'], MAX_RESPONSES).map(([code, response]) => ({
      code,
      content: resolveContent(doc, response),
    })),
    authoredSamples: Array.isArray(samples)
      ? samples.slice(0, 32)
          .map(entry => ({ lang: stringField(fields(entry)['lang']), source: stringField(fields(entry)['source']) }))
          .filter(sample => sample.lang && sample.source)
      : [],
  };
}

/** A header name or authentication scheme as HTTP allows it. */
export const HTTP_TOKEN = /^[\w!#$%&'*+.^`|~-]+$/;

/** Header that carries a security scheme, with a placeholder for its secret. */
export function schemeHeader(name: string, scheme: Fields): readonly [string, string] | undefined {
  const secret = `{${/^[\w.-]+$/.test(name) ? name : 'token'}}`;
  switch (scheme['type']) {
    case 'http': {
      const method = stringField(scheme['scheme']);
      return HTTP_TOKEN.test(method) ? ['Authorization', `${method.charAt(0).toUpperCase()}${method.slice(1)} ${secret}`] : undefined;
    }
    case 'oauth2':
    case 'openIdConnect': return ['Authorization', `Bearer ${secret}`];
    case 'apiKey': return scheme['in'] === 'header' ? [stringField(scheme['name']), secret] : undefined;
    default: return undefined;
  }
}
