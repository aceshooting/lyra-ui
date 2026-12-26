import {
  exampleCodeResult, fields, firstEntries, firstEntriesBounded, resolveReference, stringField, type Fields, type Operation,
} from './openapi-reference.js';
import { schemaPart } from './openapi-schema-pages.js';

/** A schema as shown: its first part, and its source for the parts behind "Show more". */
export interface ResolvedSchema {
  readonly source: unknown;
  readonly schema: unknown;
  readonly more: boolean;
  readonly truncatedLimit?: number;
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

export type OpenapiTruncationKind =
  | 'parameters'
  | 'responses'
  | 'media-types'
  | 'headers'
  | 'examples'
  | 'example-size'
  | 'security-alternatives'
  | 'security-schemes'
  | 'security-scopes'
  | 'samples'
  | 'strings'
  | 'schema';

interface OpenapiOperationTruncation {
  readonly kind: OpenapiTruncationKind;
  readonly limit: number;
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
  readonly truncations: readonly OpenapiOperationTruncation[];
}

const MAX_PARAMETERS = 64;
const MAX_RESPONSES = 32;
const MAX_MEDIA_TYPES = 12;
const MAX_HEADERS = 32;
const MAX_NAMED_EXAMPLES = 4;
const MAX_SECURITY_ALTERNATIVES = 16;
const MAX_SECURITY_SCHEMES = 16;
const MAX_SECURITY_SCOPES = 64;
const MAX_AUTHORED_SAMPLES = 32;

type TruncationRecorder = (kind: OpenapiTruncationKind, limit: number) => void;

function resolveSchema(doc: Fields, source: unknown, recordTruncation: TruncationRecorder): ResolvedSchema {
  const part = schemaPart(doc, source);
  if (part.truncatedLimit !== undefined) recordTruncation('schema', part.truncatedLimit);
  return { source, ...part };
}

function resolveExamples(doc: Fields, media: Fields, recordTruncation: TruncationRecorder): readonly ResolvedExample[] {
  const values: [string, unknown][] = [];
  if (media['example'] !== undefined) values.push(['example', media['example']]);
  const named = firstEntriesBounded(media['examples'], MAX_NAMED_EXAMPLES);
  if (named.truncated) recordTruncation('examples', MAX_NAMED_EXAMPLES);
  for (const [name, raw] of named.entries) {
    const item = resolveReference(doc, raw);
    if (item['value'] !== undefined) values.push([name, item['value']]);
  }
  const resolved: ResolvedExample[] = [];
  for (const [name, value] of values) {
    const formatted = exampleCodeResult(value);
    if (formatted.truncated) recordTruncation('example-size', 8_192);
    if (formatted.code !== undefined) resolved.push({ name, code: formatted.code, value });
  }
  return resolved;
}

/** The schema of a parameter or header, which may sit under its single `content` entry instead. */
function describedSchema(doc: Fields, node: Fields, recordTruncation: TruncationRecorder): ResolvedSchema {
  const source = node['schema'] !== undefined
    ? node['schema']
    : fields(firstEntries(node['content'], 1)[0]?.[1])['schema'];
  return resolveSchema(doc, source, recordTruncation);
}

function resolveContent(doc: Fields, value: unknown, recordTruncation: TruncationRecorder): ResolvedContent {
  const node = resolveReference(doc, value);
  const onStringTruncate = (limit: number): void => { recordTruncation('strings', limit); };
  const mediaEntries = firstEntriesBounded(node['content'], MAX_MEDIA_TYPES);
  if (mediaEntries.truncated) recordTruncation('media-types', MAX_MEDIA_TYPES);
  const headerEntries = firstEntriesBounded(node['headers'], MAX_HEADERS);
  if (headerEntries.truncated) recordTruncation('headers', MAX_HEADERS);
  return {
    description: stringField(node['description'], onStringTruncate),
    ref: stringField(node['$ref'], onStringTruncate),
    media: mediaEntries.entries.map(([type, raw]) => {
      const media = resolveReference(doc, raw);
      return {
        type,
        schema: resolveSchema(doc, media['schema'], recordTruncation),
        examples: resolveExamples(doc, media, recordTruncation),
        encoding: fields(media['encoding']),
      };
    }),
    headers: headerEntries.entries.map(([name, raw]) => {
      const header = resolveReference(doc, raw);
      return {
        name,
        ref: stringField(header['$ref'], onStringTruncate),
        required: header['required'] === true,
        description: stringField(header['description'], onStringTruncate),
        schema: describedSchema(doc, header, recordTruncation),
      };
    }),
  };
}

function schemeType(scheme: Fields, onStringTruncate: (limit: number) => void): string {
  const type = stringField(scheme['type'], onStringTruncate);
  const extra = type === 'http'
    ? [scheme['scheme'], scheme['bearerFormat']]
    : type === 'apiKey' ? [scheme['in'], scheme['name']] : [];
  return [type, ...extra.map(value => stringField(value, onStringTruncate))].filter(Boolean).join(' ');
}

/** An operation's own `security` replaces the document's, an empty array included. */
function resolveSecurity(
  doc: Fields,
  operation: Fields,
  recordTruncation: TruncationRecorder,
): ResolvedOperationDetail['security'] {
  const declared = Array.isArray(operation['security']) ? operation['security'] : doc['security'];
  if (!Array.isArray(declared)) return undefined;
  const onStringTruncate = (limit: number): void => { recordTruncation('strings', limit); };
  if (declared.length > MAX_SECURITY_ALTERNATIVES) {
    recordTruncation('security-alternatives', MAX_SECURITY_ALTERNATIVES);
  }
  const schemes = fields(fields(doc['components'])['securitySchemes']);
  const requirements = declared
    .slice(0, MAX_SECURITY_ALTERNATIVES)
    .filter((entry: unknown) => entry !== null && typeof entry === 'object' && !Array.isArray(entry));
  // Entries that are all unusable say nothing; they must not read as "no authorization".
  if (declared.length > 0 && requirements.length === 0) return undefined;
  return requirements.map(requirement => {
    const schemeEntries = firstEntriesBounded(requirement, MAX_SECURITY_SCHEMES);
    if (schemeEntries.truncated) recordTruncation('security-schemes', MAX_SECURITY_SCHEMES);
    return schemeEntries.entries.map(([name, scopes]) => {
      const scheme = resolveReference(doc, Object.hasOwn(schemes, name) ? schemes[name] : undefined);
      if (Array.isArray(scopes) && scopes.length > MAX_SECURITY_SCOPES) {
        recordTruncation('security-scopes', MAX_SECURITY_SCOPES);
      }
      return {
        name,
        type: schemeType(scheme, onStringTruncate),
        header: schemeHeader(name, scheme),
        scopes: Array.isArray(scopes)
          ? scopes.slice(0, MAX_SECURITY_SCOPES).map(scope => stringField(scope, onStringTruncate)).filter(Boolean)
          : [],
      };
    });
  });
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
  const truncations: OpenapiOperationTruncation[] = [];
  const seenTruncations = new Set<string>();
  const recordTruncation: TruncationRecorder = (kind, limit) => {
    const key = `${kind}:${limit}`;
    if (!seenTruncations.has(key)) {
      seenTruncations.add(key);
      truncations.push({ kind, limit });
    }
  };
  const onStringTruncate = (limit: number): void => { recordTruncation('strings', limit); };

  const own: unknown[] = Array.isArray(operation['parameters']) ? operation['parameters'] : [];
  if (item.parameters.length > MAX_PARAMETERS || own.length > MAX_PARAMETERS) {
    recordTruncation('parameters', MAX_PARAMETERS);
  }
  const parameters = new Map<string, Fields>();
  for (const raw of [...item.parameters.slice(0, MAX_PARAMETERS), ...own.slice(0, MAX_PARAMETERS)]) {
    const p = resolveReference(doc, raw);
    parameters.set(JSON.stringify([p['in'], p['name'], p['$ref']].map(value => stringField(value, onStringTruncate))), p);
  }
  const samples = operation['x-codeSamples'];
  if (Array.isArray(samples) && samples.length > MAX_AUTHORED_SAMPLES) {
    recordTruncation('samples', MAX_AUTHORED_SAMPLES);
  }
  const responseEntries = firstEntriesBounded(operation['responses'], MAX_RESPONSES);
  if (responseEntries.truncated) recordTruncation('responses', MAX_RESPONSES);
  const body = operation['requestBody'];
  return {
    description: stringField(operation['description'], onStringTruncate),
    security: resolveSecurity(doc, operation, recordTruncation),
    parameters: [...parameters.values()].map(field => ({
      name: stringField(field['name'], onStringTruncate),
      location: stringField(field['in'], onStringTruncate),
      ref: stringField(field['$ref'], onStringTruncate),
      required: field['required'] === true,
      description: stringField(field['description'], onStringTruncate),
      schema: describedSchema(doc, field, recordTruncation),
      ...serialization(field),
    })),
    requestBody: body ? resolveContent(doc, body, recordTruncation) : undefined,
    requestBodyRequired: body ? resolveReference(doc, body)['required'] === true : false,
    responses: responseEntries.entries.map(([code, response]) => ({
      code,
      content: resolveContent(doc, response, recordTruncation),
    })),
    authoredSamples: Array.isArray(samples)
      ? samples.slice(0, MAX_AUTHORED_SAMPLES)
          .map(entry => ({
            lang: stringField(fields(entry)['lang'], onStringTruncate),
            source: stringField(fields(entry)['source'], onStringTruncate),
          }))
          .filter(sample => sample.lang && sample.source)
      : [],
    truncations: Object.freeze(truncations),
  };
}

/** A header name or authentication scheme as HTTP allows it. */
export const HTTP_TOKEN = /^[\w!#$%&'*+.^`|~-]+$/;

/** @internal Header that carries a security scheme, with a placeholder for its secret. */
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
