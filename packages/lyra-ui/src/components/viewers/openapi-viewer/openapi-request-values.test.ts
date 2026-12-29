import { expect } from '@open-wc/testing';
import type { ResolvedMedia, ResolvedOperationDetail, ResolvedParameter } from './openapi-operation.js';
import { bodyFields, bodyMode, bodyPrefill, buildRequest, formFieldValues, parameterField } from './openapi-request.js';

const resolved = (schema: unknown) => ({ source: schema, schema, more: false });
const media = (type: string, schema: unknown, extra: Partial<ResolvedMedia> = {}): ResolvedMedia =>
  ({ type, schema: resolved(schema), examples: [], encoding: {}, ...extra });
const example = (value: unknown) => ({ examples: [{ name: 'first', code: '', value }] });

describe('OpenAPI request starting values', () => {
  it('starts a text body from the example, then the schema example, its examples and its default', () => {
    const json = 'application/json';
    expect(bodyPrefill(media(json, { example: 1 }, example({ a: 1 })), 100)).to.equal('{\n  "a": 1\n}');
    expect(bodyPrefill(media(json, { example: 'plain', default: 2 }), 100)).to.equal('"plain"');
    expect(bodyPrefill(media(json, { examples: [3, 4], default: 2 }), 100)).to.equal('3');
    expect(bodyPrefill(media(json, { default: 2 }), 100)).to.equal('2');
    expect(bodyPrefill(media(json, {}), 100)).to.equal('');
    expect(bodyPrefill(media(json, true), 100)).to.equal('');
    expect(bodyPrefill(undefined, 100)).to.equal('');
  });

  it('keeps a string example of another type as the document and drops one the field cannot hold', () => {
    expect(bodyPrefill(media('application/xml', {}, example('<a/>')), 100)).to.equal('<a/>');
    expect(bodyPrefill(media('application/problem+json', {}, example('<a/>')), 100)).to.equal('"<a/>"');
    expect(bodyPrefill(media('application/xml', {}, example('<a/>')), 3)).to.equal('');
  });

  it('leaves out values of a live document object that have no JSON form', () => {
    expect(bodyPrefill(media('application/json', { default: () => 1 }), 100)).to.equal('');
    const parameter: ResolvedParameter = { name: 'q', location: 'query', ref: '', required: false, description: '',
      schema: resolved({ enum: ['a', () => 1, 2, null] }) };
    expect(parameterField(parameter).choices).to.deep.equal(['a', '2']);
  });

  it('chooses a file body from the schema or the media type and text otherwise', () => {
    expect(bodyMode(media('application/x-custom', { type: 'string', format: 'binary' }))).to.equal('file');
    expect(bodyMode(media('image/png', {}))).to.equal('file');
    expect(bodyMode(media('application/x-custom', { type: 'string' }))).to.equal('text');
  });

  it('treats a schema with properties but no type as JSON, and one with neither as text', () => {
    const fields = bodyFields(media('multipart/form-data', { properties: {
      nested: { properties: { a: { type: 'string' } } }, bare: {}, nullable: { type: ['null', 'array'] },
    } }), 100);
    expect(fields.map(({ name, kind }) => [name, kind])).to.deep.equal([['nested', 'json'], ['bare', 'text'], ['nullable', 'json']]);
  });

  it('sends a blank text value, leaves out a blank JSON value and an unchosen file', () => {
    const body = media('multipart/form-data', { properties: {
      note: { type: 'string' }, data: { type: 'object' }, file: { type: 'string', format: 'binary' }, empty: { type: 'string' },
    } });
    const detail: ResolvedOperationDetail = { description: '', security: undefined, parameters: [], requestBodyRequired: false,
      responses: [], authoredSamples: [], truncations: [], requestBody: {} as ResolvedOperationDetail['requestBody'] };
    const form = new FormData();
    form.append('b0', '  ');
    form.append('b1', '  ');
    form.append('b2', new File([], ''));
    form.append('b2', new File([], 'empty.bin'));
    form.append('b3', '');
    const { data } = buildRequest(form, { method: 'POST', path: '/', operationId: 'x', detail, media: body, maxBodyLength: 100,
      signal: new AbortController().signal }, window);
    const sent = [...(data as FormData).entries()].map(([name, value]) => [name, typeof value === 'string' ? value : value.name]);
    expect(sent).to.deep.equal([['note', '  '], ['file', 'empty.bin']]);
  });

  it('sends one part per array item, and a listed option that is no JSON as plain text', () => {
    const listed = { properties: { colors: { type: 'array', enum: ['red', '["a","b"]'] }, tags: { type: 'array' } } };
    const [colors, tags] = bodyFields(media('multipart/form-data', listed), 100);
    expect(formFieldValues(colors!, '["a","b"]')).to.deep.equal(['a', 'b']);
    expect(formFieldValues(colors!, 'red')).to.deep.equal(['red']);
    expect(formFieldValues(tags!, '[1,{"b":2}]')).to.deep.equal(['1', '{"b":2}']);
    expect(() => formFieldValues(tags!, 'red')).to.throw(SyntaxError);
  });

  it('sends the chosen option as it is, longer than the body limit or blank', () => {
    const choices = ['production-eu-01', 'production-eu-01-test', ',', '\t'];
    const detail: ResolvedOperationDetail = { description: '', security: undefined, parameters: [], requestBodyRequired: false,
      responses: [], authoredSamples: [], truncations: [], requestBody: {} as ResolvedOperationDetail['requestBody'] };
    for (const type of ['multipart/form-data', 'application/x-www-form-urlencoded']) {
      const body = media(type, { properties: { environment: { type: 'string', enum: choices, default: choices[1] }, note: { type: 'string' } } });
      expect(bodyFields(body, 16)[0]!.initial).to.equal(choices[1]);
      for (const choice of choices) {
        const form = new FormData();
        form.append('b0', choice);
        form.append('b1', 'x'.repeat(20));
        const request = buildRequest(form, { method: 'POST', path: '/', operationId: 'x', detail, media: body, maxBodyLength: 16,
          signal: new AbortController().signal }, window);
        const sent = request.data instanceof FormData ? request.data : new URLSearchParams(request.body);
        expect([sent.get('environment'), sent.get('note')], type).to.deep.equal([choice, 'x'.repeat(16)]);
      }
    }
  });
});
