import { expect } from '@open-wc/testing';
import type { ResolvedMedia, ResolvedOperationDetail, ResolvedParameter } from './openapi-operation.js';
import { bodyFields, bodyMode, bodyPrefill, buildRequest, isJsonField, parameterField } from './openapi-request.js';

const resolved = (schema: unknown) => ({ source: schema, schema, more: false });
const media = (type: string, schema: unknown, extra: Partial<ResolvedMedia> = {}): ResolvedMedia =>
  ({ type, schema: resolved(schema), examples: [], encoding: {}, ...extra });
const parameter = (schema: unknown): ResolvedParameter =>
  ({ name: 'q', location: 'query', ref: '', required: false, description: '', schema: resolved(schema) });
const cyclic: Record<string, unknown> = {};
cyclic['self'] = cyclic;

const detail: ResolvedOperationDetail = {
  description: '', security: undefined, parameters: [], requestBodyRequired: false, responses: [], authoredSamples: [],
  truncations: [],
  requestBody: {} as ResolvedOperationDetail['requestBody'],
};
const build = (body: ResolvedMedia, fill: (form: FormData) => void) => {
  const form = new FormData();
  fill(form);
  return buildRequest(form, {
    method: 'POST', path: '/files', operationId: 'send', detail, media: body, maxBodyLength: 1000, signal: new AbortController().signal,
  }, window);
};

describe('OpenAPI request bodies', () => {
  it('merges allOf branches with their required names and stops at deeply nested ones', () => {
    const fields = bodyFields(media('multipart/form-data', { allOf: [
      { required: ['title'], properties: { title: { type: 'string' } } },
      { properties: { note: { type: 'string' } } },
    ], required: ['note'] }), 100);
    expect(fields.map(({ name, required }) => [name, required])).to.deep.equal([['title', true], ['note', true]]);

    let nested: object = { properties: { inner: { type: 'string' } } };
    const wrap = (levels: number): object => {
      let schema = nested;
      for (let level = 0; level < levels; level += 1) schema = { allOf: [schema] };
      return schema;
    };
    expect(bodyFields(media('multipart/form-data', wrap(3)), 100).map(({ name }) => name)).to.deep.equal(['inner']);
    nested = { allOf: [nested] };
    expect(bodyMode(media('multipart/form-data', wrap(8)))).to.equal('text');
  });

  it('reads the type of a nullable type list', () => {
    const [upload, tags, name] = bodyFields(media('multipart/form-data', { properties: {
      upload: { type: ['null', 'string'], format: 'binary' },
      tags: { type: ['array', 'null'], items: { type: 'string' } },
      name: { type: ['string', 'null'] },
    } }), 100);
    expect([upload!.kind, tags!.kind, name!.kind]).to.deep.equal(['file', 'json', 'text']);
  });

  it('starts empty from a default that is an object or that cannot be written as JSON', () => {
    expect(parameterField(parameter({ default: { a: 1 } })).initial).to.equal('');
    expect(parameterField(parameter({ default: true })).initial).to.equal('true');
    const form = media('multipart/form-data', { properties: {
      meta: { type: 'object', default: cyclic }, plain: { type: 'string', default: cyclic },
    } });
    expect(bodyFields(form, 100).map(({ initial }) => initial)).to.deep.equal(['', '']);
    expect(bodyPrefill(media('application/json', { example: cyclic }), 100)).to.equal('');
  });

  it('accepts an empty JSON field and rejects a malformed one', () => {
    expect([' ', '{"a":1}', '{a:1}'].map(isJsonField)).to.deep.equal([true, true, false]);
  });

  it('types a form without described fields as text', () => {
    expect(bodyMode(media('application/x-www-form-urlencoded', { type: 'object' }))).to.equal('text');
    expect(bodyMode(undefined)).to.equal('text');
  });

  it('sends file names, not contents, in a URL-encoded form', () => {
    const body = media('application/x-www-form-urlencoded', { properties: { upload: { type: 'string', format: 'binary' }, note: { type: 'string' } } });
    const request = build(body, form => {
      form.append('b0', new File(['abc'], 'a b.txt'));
      form.append('b1', 'hello');
    });
    expect(request.body).to.equal('upload=a+b.txt&note=hello');
    expect('data' in request).to.equal(false);
  });

  it('takes the type of the chosen file for a wildcard media type, and names none without a file', () => {
    const image = build(media('image/*', {}), form => { form.append('body', new File(['x'], 'x.png', { type: 'image/png' })); });
    expect(image.contentType).to.equal('image/png');
    expect(image.data).to.be.instanceOf(File);
    const none = build(media('image/*', {}), () => undefined);
    expect('contentType' in none || 'data' in none).to.equal(false);
  });
});
