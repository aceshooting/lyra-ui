import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { schemeHeader } from './openapi-operation.js';
import { pythonLiteral, schemaExample, serverAddress, shellQuote, stringLiteral } from './openapi-samples.js';

const LANGUAGES = ['curl', 'javascript', 'python'] as const;

async function samples(operation: object, method = 'post', path = '/books', doc: object = {}): Promise<Record<typeof LANGUAGES[number], string>> {
  const spec = { openapi: '3.1.0', servers: [{ url: 'https://api.test/v1/' }], paths: { [path]: { [method]: operation } }, ...doc };
  const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec} .clients=${LANGUAGES}></lr-openapi-viewer>`);
  host.shadowRoot!.querySelector('button')!.click();
  await host.updateComplete;
  const [curl, javascript, python] = [...host.shadowRoot!.querySelectorAll('[part="operation"] > lr-code-block-core')]
    .map(block => (block as HTMLElement & { code: string }).code);
  return { curl: curl!, javascript: javascript!, python: python! };
}

/** Runs a JavaScript sample against a recording `fetch`. */
async function sent(code: string): Promise<{ url: string; init: RequestInit }> {
  let call: { url: string; init: RequestInit } | undefined;
  const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as FunctionConstructor;
  const file = new File(['x'], 'x.bin');
  await new AsyncFunction('fetch', 'fileInput', code)(async (url: string, init: RequestInit) => { call = { url, init }; }, { files: [file] });
  return call!;
}
const body = (type: string, media: object) => ({ requestBody: { content: { [type]: media } } });

describe('OpenAPI generated samples', () => {
  it('writes server, headers and a JSON body with placeholders for what the reader supplies', async () => {
    const operation = {
      security: [{ key: [], login: [] }],
      parameters: [
        { in: 'query', name: 'dry run', required: true }, { in: 'query', name: 'optional' },
        { in: 'header', name: 'X-Tenant', required: true, schema: { default: 'secret-tenant' } },
        { in: 'header', name: 'bad\r\nInjected: 1', required: true },
      ],
      ...body('application/json', { schema: { type: 'object', properties: {
        title: { type: 'string' }, id: { type: 'integer', readOnly: true }, copies: { type: 'integer' }, lent: { type: 'boolean' }, note: { default: null },
      } } }),
      responses: { 404: { content: { 'text/plain': {} } }, 201: { content: { 'application/json': {} } } },
    };
    const doc = { components: { securitySchemes: {
      key: { type: 'apiKey', in: 'header', name: 'X-Key' }, login: { type: 'http', scheme: 'bearer' },
    } } };
    const { curl, javascript, python } = await samples(operation, 'post', '/books/{id}', doc);
    expect(curl).to.equal([
      "curl --request POST --globoff --url 'https://api.test/v1/books/{id}?dry%20run={dry%20run}'",
      "--header 'Accept: application/json'", "--header 'Content-Type: application/json'",
      "--header 'X-Key: {key}'", "--header 'Authorization: Bearer {login}'", "--header 'X-Tenant: {X-Tenant}'",
      `--data-raw '{\n  "title": "string",\n  "copies": 0,\n  "lent": true,\n  "note": null\n}'`,
    ].join(' \\\n  '));
    const { url, init } = await sent(javascript);
    expect(url).to.equal('https://api.test/v1/books/{id}?dry%20run={dry%20run}');
    expect(init).to.deep.equal({ method: 'POST', headers: {
      Accept: 'application/json', 'Content-Type': 'application/json', 'X-Key': '{key}', Authorization: 'Bearer {login}', 'X-Tenant': '{X-Tenant}',
    }, body: '{"title":"string","copies":0,"lent":true,"note":null}' });
    expect(python).to.include('import requests\n\nresponse = requests.request(\n    "POST",\n    "https://api.test/v1/books/{id}')
      .and.include('    json={\n        "title": "string",\n        "copies": 0,\n        "lent": True,\n        "note": None,\n    },\n)');
    expect(curl + javascript + python).to.not.match(/secret-tenant|Injected/);
  });

  it('keeps hostile text of the document inside its literal in every language', async () => {
    const text = `it's $(id) \`id\` "\\ \${x}\n\u2028\u202e\u001b[201~`;
    const json = await samples(body('application/json', { example: { [text]: text, ['__proto__x']: 1 } }));
    expect(JSON.parse((await sent(json.javascript)).init.body as string)).to.deep.equal({ [text]: text, ['__proto__x']: 1 });
    const proto = await samples(body('application/json', { example: JSON.parse('{"__proto__":1}') as object }));
    expect((await sent(proto.javascript)).init.body).to.equal('{\n  "__proto__": 1\n}');
    const xml = await samples(body('application/xml', { example: text }));
    expect((await sent(xml.javascript)).init.body).to.equal(text);
    expect(xml.curl).to.include(`--data-raw $'it\\047s $(id) \`id\` "\\\\ \${x}\n\\342\\200\\250\\342\\200\\256\\033[201~'`);
    expect(xml.python).to.include(String.raw`data="it's $(id) ${'`id`'} \"\\ ${'${x}'}\n\u2028\u202e\u001b[201~".encode()`);
  });

  it('uses repeated parts for the array chosen in a form sample', async () => {
    const schema = { properties: { days: { type: 'array', items: { type: 'string' }, enum: [['Sat', 'Sun']] } } };
    const form = await samples(body('multipart/form-data', { schema }));
    expect(((await sent(form.javascript)).init.body as FormData).getAll('days')).to.deep.equal(['Sat', 'Sun']);
  });

  it('writes form fields and files, and URL-encoded text', async () => {
    const schema = { type: 'object', properties: {
      side: { type: 'string', enum: ['front', 'back'] }, note: { type: 'string' }, 'a=b': { default: '@x' }, tags: { type: 'array' },
      cover: { type: 'string', format: 'binary' },
    } };
    const form = await samples(body('multipart/form-data', { schema }));
    expect(form.curl).to.include(["--form-string 'side=front'", "--form-string 'note={note}'", "--form-string 'tags={}'", "--form 'cover=@file'"].join(' \\\n  '))
      .and.not.include('Content-Type').and.not.include('a=b');
    const { init } = await sent(form.javascript);
    expect([...(init.body as FormData).entries()].map(([name, value]) => [name, typeof value === 'string' ? value : value.name]))
      .to.deep.equal([['side', 'front'], ['note', '{note}'], ['a=b', '@x'], ['tags', '{}'], ['cover', 'x.bin']]);
    expect(form.python).to.include('files=[\n        ("side", (None, "front")),').and.include('("cover", open("file", "rb")),');
    const encoded = await samples(body('application/x-www-form-urlencoded', { schema: { properties: { q: { default: "a&b's" } } } }));
    expect(encoded.curl).to.include("--data-raw 'q=a%26b%27s'");
    const upload = await samples(body('application/x-www-form-urlencoded', { schema: { properties: { scan: { type: 'string', format: 'binary' } } } }));
    expect(upload.curl).to.include("--data-raw 'scan='");
  });

  it('sends a file body from a file and leaves out a body it cannot describe', async () => {
    const file = await samples(body('image/png', {}));
    expect(file.curl).to.include("--data-binary '@file'");
    expect((await sent(file.javascript)).init.body instanceof File).to.equal(true);
    expect(file.python).to.include('data=open("file", "rb")');
    const bare = "curl --request POST --url 'https://api.test/v1/books'";
    expect((await samples(body('text/plain', {}))).curl).to.equal(bare);
    const large = Object.fromEntries(Array.from({ length: 400 }, (_, index) => [`field${index}`, { type: 'string', default: 'x'.repeat(40) }]));
    expect((await samples(body('application/json', { schema: { type: 'object', properties: large } }))).curl).to.not.include('--data-raw');
    expect((await samples(body('bad type\n', { example: 'x' }))).curl).to.equal(bare + " \\\n  --data-raw 'x'");
    expect((await samples(body('application/json', { example: 1 }), 'get')).javascript)
      .to.equal('await fetch("https://api.test/v1/books", { method: "GET" });');
  });

  it('takes the nearest server and never its credentials, query or an unsafe scheme', async () => {
    const own = await samples({ servers: [{ url: 'https://{region}.test/api', variables: { region: { default: 'eu' } } }] });
    expect(own.curl).to.include("--url 'https://eu.test/api/books'");
    const address = (url: unknown, base?: string, extra: object = {}) => serverAddress({ url, ...extra }, base, window).href;
    expect(address('https://user:password@example.com/v1?key=1#x')).to.equal('https://example.com/v1');
    expect(address('/v1', 'https://user:password@example.com/a/openapi.json?token=1')).to.equal('https://example.com/v1');
    expect(address('/v1', 'data:application/json,{}')).to.equal('https://example.invalid/v1');
    for (const url of ['javascript:alert(1)', 'https://{host}/v1', 'https://', undefined]) {
      expect(address(url)).to.equal('https://example.invalid/');
    }
  });

  it('describes examples, literals and scheme headers of unusual documents', () => {
    const loop: { type: string; properties: Record<string, unknown> } = { type: 'object', properties: {} };
    loop.properties['next'] = loop;
    expect(JSON.stringify(schemaExample(loop)).length).to.be.below(200);
    expect(schemaExample({ type: 'array', items: {} })).to.deep.equal([]);
    expect(schemaExample({ type: 'array', items: { enum: ['a'] } })).to.deep.equal(['a']);
    expect(schemaExample({ oneOf: [{ type: 'number' }, { type: 'string' }] })).to.equal(0);
    expect(schemaExample({ examples: [3], type: 'string' })).to.equal(3);
    expect(pythonLiteral({ a: [], b: {}, c: [false, 1.5] })).to.equal('{\n    "a": [],\n    "b": {},\n    "c": [\n        False,\n        1.5,\n    ],\n}');
    expect(stringLiteral('\u007f')).to.equal('"\\u007f"');
    expect(shellQuote('a\0b')).to.equal("'ab'");
    expect(schemeHeader('o', { type: 'oauth2' })).to.deep.equal(['Authorization', 'Bearer {o}']);
    expect(schemeHeader('a b', { type: 'http', scheme: 'basic' })).to.deep.equal(['Authorization', 'Basic {token}']);
    for (const scheme of [{ type: 'http', scheme: 'x\ny' }, { type: 'apiKey', in: 'query', name: 'k' }, {}]) {
      expect(schemeHeader('s', scheme)).to.equal(undefined);
    }
  });
});
