import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { SERVER_TEXTAREA_TEXT, withServerTextareaText } from '../../../internal/server-textarea.js';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer, OpenapiOperationRequest } from '../../lr-openapi-viewer.js';

const operation = (value: object, method = 'post') => ({ openapi: '3.1.0', paths: { '/files': { [method]: value } } });

async function open(value: object, fetcher: (request: OpenapiOperationRequest) => Response | Promise<Response> = () => new Response('')) {
  const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${operation(value)} .operationFetcher=${fetcher}></lr-openapi-viewer>`);
  const root = host.shadowRoot!;
  root.querySelector('button')!.click();
  await host.updateComplete;
  return { host, form: root.querySelector('form')! };
}
function choose(input: HTMLInputElement, ...files: File[]): void {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  input.files = transfer.files;
}
/** Opens the operation, submits it after `fill`, and returns the request the host received. */
async function send(value: object, fill: (form: HTMLFormElement, host: LyraOpenapiViewer) => unknown = () => undefined) {
  let request: OpenapiOperationRequest | undefined;
  const { host, form } = await open(value, input => { request = input; return new Response('ok'); });
  await fill(form, host);
  form.requestSubmit();
  await waitUntil(() => form.textContent!.includes('HTTP 200'));
  return request!;
}
const settled = (form: HTMLFormElement) => waitUntil(() => form.querySelector('[data-action="cancel"]') === null && form.querySelector('[part="response"]') !== null);

describe('OpenAPI request form', () => {
  for (const phase of ['submit', 'formdata']) {
    it(`ignores a form retired during ${phase}`, async () => {
      let calls = 0;
      const { host, form } = await open({}, () => { calls++; return new Response(); });
      let replaced = false;
      form.addEventListener(phase, () => {
        replaced = true;
        host.spec = operation({}, 'get');
        host.operationFetcher = () => { calls++; return new Response(); };
      }, { capture: true });
      form.requestSubmit();
      await host.updateComplete;
      expect([replaced, calls]).to.deep.equal([true, 0]);
    });
  }

  it('offers choices for enum and boolean parameters and starts from schema defaults', async () => {
    const parameters = [
      { in: 'query', name: 'sort', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
      { in: 'query', name: 'all', schema: { anyOf: [{ type: 'boolean' }, { type: 'null' }] } },
      { in: 'query', name: 'limit', schema: { type: 'integer', default: 20 } },
      { in: 'query', name: 'plain' },
    ];
    const request = await send({ parameters }, async (form, host) => {
      expect([...form.querySelectorAll('select')].map(select => [...select.options].map(option => option.value)))
        .to.deep.equal([['', 'asc', 'desc'], ['', 'true', 'false']]);
      await expect(host).to.be.accessible();
    });
    expect(request.parameters.map(entry => entry.value)).to.deep.equal(['desc', '', '20', '']);
    expect('data' in request || 'contentType' in request).to.equal(false);
  });

  it('offers only declared Boolean choices for parameters and form fields', async () => {
    const parameters = [{ in: 'query', name: 'accept', required: true, schema: { type: 'boolean', enum: [true] } }];
    const schema = { required: ['dryRun'], properties: {
      dryRun: { type: 'boolean', enum: [false], default: false }, notify: { type: 'boolean' },
    } };
    const request = await send({ parameters, requestBody: { content: { 'application/x-www-form-urlencoded': { schema } } } }, form => {
      const selects = [...form.querySelectorAll('select')];
      expect(selects.map(select => [...select.options].map(option => option.value)))
        .to.deep.equal([['', 'true'], ['', 'false'], ['', 'true', 'false']]);
      selects[0]!.value = 'true';
    });
    expect([request.parameters[0]!.value, request.body]).to.deep.equal(['true', 'dryRun=false']);
  });

  it('repeats a chosen array under one name and keeps an identical string intact', async () => {
    const days = ['Sat', 'Sun'];
    const schema = { properties: {
      days: { type: 'array', items: { type: 'string' }, enum: [['Mon', 'Tue'], days] },
      label: { type: 'string', enum: [JSON.stringify(days)] },
    } };
    for (const type of ['multipart/form-data', 'application/x-www-form-urlencoded']) {
      const request = await send({ requestBody: { content: { [type]: { schema } } } }, form => {
        for (const select of form.querySelectorAll('select')) select.value = JSON.stringify(days);
      });
      const sent = request.data instanceof FormData ? request.data : new URLSearchParams(request.body);
      expect([sent.getAll('days'), sent.getAll('label')], type).to.deep.equal([days, [JSON.stringify(days)]]);
    }
  });

  it('sends multipart fields and files from the request schema', async () => {
    const file = new File(['abc'], 'a.txt', { type: 'text/plain' });
    const request = await send({ requestBody: { content: { 'multipart/form-data': {
      schema: { type: 'object', required: ['title'], properties: {
        id: { type: 'string', readOnly: true }, title: { type: 'string' }, note: { type: 'string' },
        upload: { type: 'string', format: 'binary' }, scans: { type: 'array', items: { type: 'string', contentMediaType: 'image/png' } },
        tags: { type: 'array', items: { type: 'string' } }, meta: { type: 'object' }, mode: { enum: ['a', 'b'] },
      } },
      example: { title: 'First', tags: ['x', 'y'] }, encoding: { meta: { contentType: 'application/json' } },
    } } } }, form => {
      const files = form.querySelectorAll<HTMLInputElement>('input[type="file"]');
      expect([files.length, files[0]!.multiple, files[1]!.multiple]).to.deep.equal([2, false, true]);
      choose(files[0]!, file);
      choose(files[1]!, file, new File(['d'], 'b.png'));
      form.querySelectorAll('textarea')[1]!.value = '{"n":1}';
    });
    const data = request.data as FormData;
    expect(request.contentType).to.equal('multipart/form-data');
    expect(request.body).to.equal('');
    expect([...new Set(data.keys())]).to.deep.equal(['title', 'upload', 'scans', 'tags', 'meta']);
    expect(data.getAll('tags')).to.deep.equal(['x', 'y']);
    expect(await (data.get('upload') as File).text()).to.equal('abc');
    expect(data.getAll('scans').map(entry => (entry as File).name)).to.deep.equal(['a.txt', 'b.png']);
    expect((data.get('meta') as File).type).to.equal('application/json');
  });

  it('switches media type: prefilled text, URL-encoded fields, or one file', async () => {
    const body = { requestBody: { content: {
      'application/json': { schema: { type: 'object' }, example: { a: 1 } },
      'application/x-www-form-urlencoded': { schema: { properties: { a: { type: 'string', default: 'x y' }, b: { type: 'string' } } } },
      'application/octet-stream': {},
    } } };
    const pick = (type: string) => async (form: HTMLFormElement, host: LyraOpenapiViewer) => {
      const select = form.querySelector<HTMLSelectElement>('[data-action="media-type"]')!;
      select.value = type;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await host.updateComplete;
    };
    const json = await send(body);
    expect([json.contentType, json.body, json.data]).to.deep.equal(['application/json', '{\n  "a": 1\n}', undefined]);
    const encoded = await send(body, pick('application/x-www-form-urlencoded'));
    expect([encoded.contentType, encoded.body, encoded.data]).to.deep.equal(['application/x-www-form-urlencoded', 'a=x+y', undefined]);
    const binary = await send(body, async (form, host) => {
      await pick('application/octet-stream')(form, host);
      choose(form.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['raw'], 'raw.bin'));
    });
    expect(binary.contentType).to.equal('application/octet-stream');
    expect(await (binary.data as Blob).text()).to.equal('raw');
  });

  it('refuses a field that is not JSON and accepts it once corrected', async () => {
    let calls = 0;
    const { form } = await open({ requestBody: { content: { 'multipart/form-data': { schema: { properties: { meta: { type: 'object' } } } } } } },
      () => { calls++; return new Response('ok'); });
    const field = form.querySelector('textarea')!;
    field.value = '{';
    form.requestSubmit();
    expect([calls, field.validationMessage]).to.deep.equal([0, 'Invalid JSON.']);
    field.value = '{}';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    form.requestSubmit();
    expect(calls).to.equal(1);
  });

  it('rejects whitespace only in required JSON fields and clears the error on input', async () => {
    let calls = 0;
    const schema = { required: ['meta'], properties: { meta: { type: 'object' }, extra: { type: 'object' } } };
    const { form } = await open({ requestBody: { content: { 'multipart/form-data': { schema } } } },
      () => { calls++; return new Response(); });
    const field = form.querySelector<HTMLTextAreaElement>('textarea[required]')!;
    for (const textarea of form.querySelectorAll('textarea')) textarea.value = ' ';
    form.requestSubmit();
    expect([calls, field.validationMessage]).to.deep.equal([0, 'Invalid JSON.']);
    field.value = '{}';
    field.dispatchEvent(new Event('input'));
    form.requestSubmit();
    expect(calls).to.equal(1);
  });

  it('caps the text body at the default or configured length', async () => {
    const { host, form } = await open({ requestBody: {} });
    const limit = () => form.querySelector('textarea')!.maxLength;
    expect(limit()).to.equal(16384);
    for (const [value, expected] of [['200000', 200000], ['99999999', 1048576], ['', 16384]] as const) {
      host.setAttribute('max-body-length', value);
      await host.updateComplete;
      expect(limit()).to.equal(expected);
    }
  });
});

describe('OpenAPI response', () => {
  async function answered(response: Response, configure: (host: LyraOpenapiViewer) => void = () => undefined) {
    const { host, form } = await open({}, () => response);
    configure(host);
    form.requestSubmit();
    await settled(form);
    return { host, form, code: form.querySelector('lr-code-block-core')?.code, save: form.querySelector<HTMLButtonElement>('[part="response-save"]') };
  }

  it('shows status, headers and markup as text, with nothing to save', async () => {
    const { host, form, code, save } = await answered(new Response('<img src=x onerror=alert(1)>', { status: 404, headers: { 'content-type': 'text/html', 'x-trace': '<b>7' } }));
    expect(code).to.equal('<img src=x onerror=alert(1)>');
    expect(form.querySelector('img, b') === null).to.equal(true);
    expect(form.textContent).to.include('HTTP 404');
    expect(form.querySelector('[part="response-headers"]')!.textContent).to.include('x-trace').and.include('<b>7');
    expect(save === null).to.equal(true);
    await expect(host).to.be.accessible();
  });

  it('cuts text at the configured limit on a whole character and saves all of it', async () => {
    const { form, code, save } = await answered(new Response('ab\u00e9\u00e9', { headers: { 'content-disposition': 'attachment; filename="../.re port.txt"' } }), host => { host.maxResponseBytes = 5; });
    expect(code).to.equal('ab\u00e9');
    expect(form.querySelector('[part="response-note"]') !== null).to.equal(true);
    const { createObjectURL, revokeObjectURL } = URL;
    const { click } = HTMLAnchorElement.prototype;
    const { setTimeout: later } = window;
    const blobs: Blob[] = [];
    const revoked: string[] = [];
    let name = '';
    URL.createObjectURL = blob => { blobs.push(blob as Blob); return 'blob:saved'; };
    URL.revokeObjectURL = url => { revoked.push(url); };
    HTMLAnchorElement.prototype.click = function () { name = this.download; };
    window.setTimeout = ((run: () => void, delay = 0) => later(run, delay === 5000 ? 0 : delay)) as typeof window.setTimeout;
    try {
      expect(blobs.length).to.equal(0);
      save!.click();
      await waitUntil(() => revoked.length === 1);
    } finally {
      Object.assign(URL, { createObjectURL, revokeObjectURL });
      HTMLAnchorElement.prototype.click = click;
      window.setTimeout = later;
    }
    expect([await blobs[0]!.text(), blobs[0]!.type, name]).to.deep.equal(['ab\u00e9\u00e9', 'application/octet-stream', 're port.txt']);
  });

  it('offers a binary answer as a file, whether declared or detected', async () => {
    for (const type of ['image/png', 'application/x-unknown']) {
      const { form, code, save } = await answered(new Response(new Uint8Array([137, 80, 0, 1]), { headers: { 'content-type': type } }));
      expect(code).to.equal(undefined);
      expect(form.textContent).to.include('Binary response (4');
      expect(save !== null).to.equal(true);
    }
  });

  it('shows an event stream as it arrives, keeps it when stopped, and aborts on disconnect', async () => {
    const encoder = new TextEncoder();
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    let cancelled = 0;
    let signal: AbortSignal | undefined;
    const { host, form } = await open({}, request => {
      signal = request.signal;
      return new Response(new ReadableStream({ start(controller) { stream = controller; }, cancel() { cancelled++; } }), { headers: { 'content-type': 'text/event-stream' } });
    });
    const code = () => form.querySelector('lr-code-block-core')?.code;
    form.requestSubmit();
    await waitUntil(() => stream !== undefined);
    stream.enqueue(encoder.encode('data: 1\n\n'));
    await waitUntil(() => code() === 'data: 1\n\n');
    stream.enqueue(encoder.encode('data: 2\n\n'));
    await waitUntil(() => code() === 'data: 1\n\ndata: 2\n\n');
    form.querySelector<HTMLButtonElement>('[data-action="cancel"]')!.click();
    await host.updateComplete;
    expect([signal?.aborted, code()]).to.deep.equal([true, 'data: 1\n\ndata: 2\n\n']);
    await waitUntil(() => cancelled === 1);
    form.requestSubmit();
    await host.updateComplete;
    host.remove();
    await waitUntil(() => signal?.aborted === true && cancelled === 2);
  });

  it('keeps the events that arrived when the stream then breaks', async () => {
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const { form } = await open({}, () => new Response(new ReadableStream({ start(controller) { stream = controller; } }), { headers: { 'content-type': 'text/event-stream' } }));
    form.requestSubmit();
    await waitUntil(() => stream !== undefined);
    stream.enqueue(new TextEncoder().encode('data: 1\n\n'));
    await waitUntil(() => form.querySelector('lr-code-block-core')?.code === 'data: 1\n\n');
    stream.error(new Error('connection lost'));
    await settled(form);
    expect(form.querySelector('lr-code-block-core')?.code).to.equal('data: 1\n\n');
  });

  it('stops immediately when an open event stream fills the last byte', async () => {
    let cancelled = false;
    const chunk = new TextEncoder().encode('data: x\n\n');
    const { form, code } = await answered(new Response(new ReadableStream({
      start(controller) { controller.enqueue(chunk); },
      cancel() { cancelled = true; },
    }), { headers: { 'content-type': 'text/event-stream' } }), host => { host.maxResponseBytes = chunk.length; });
    expect([cancelled, code, form.querySelector('[part="response-note"]') !== null]).to.deep.equal([true, 'data: x\n\n', true]);
  });

  it('stops an event stream at the limit', async () => {
    let cancelled = false;
    const { form, code } = await answered(new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new TextEncoder().encode('data: x\n\n')); },
      cancel() { cancelled = true; },
    }), { headers: { 'content-type': 'text/event-stream' } }), host => { host.maxResponseBytes = 20; });
    expect(code?.length).to.equal(20);
    expect(form.querySelector('[part="response-note"]') !== null).to.equal(true);
    expect(cancelled).to.equal(true);
  });

  it('serializes Try-It initial values via value attributes and textarea text nodes while preserving user edits', async () => {
    const { host, form } = await open({
      parameters: [
        { in: 'query', name: 'limit', schema: { type: 'integer', default: 25 } },
      ],
      requestBody: {
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                meta: { type: 'object', default: { k: 1 } },
              },
            },
          },
          'application/json': {
            schema: { type: 'object' },
            example: { ok: true },
          },
        },
      },
    });
    const input = form.querySelector<HTMLInputElement>('input[name="p0"]')!;
    const jsonField = form.querySelector<HTMLTextAreaElement>('textarea[data-json]')!;
    expect(input.getAttribute('value')).to.equal('25');
    expect(input.defaultValue).to.equal('25');
    expect(jsonField.defaultValue).to.equal('{\n  "k": 1\n}');
    const serverHost = host as unknown as { [SERVER_TEXTAREA_TEXT](): string | readonly string[] };
    const singleFieldText = serverHost[SERVER_TEXTAREA_TEXT]();
    expect(singleFieldText).to.equal('{\n  "k": 1\n}');
    expect(withServerTextareaText('<textarea name="b0"></textarea>', singleFieldText as string)).to.equal(
      '<textarea name="b0">{\n  &quot;k&quot;: 1\n}</textarea>',
    );

    input.value = '99';
    jsonField.value = '{"k":2}';
    host.indentJson = true;
    await host.updateComplete;
    expect(input.value).to.equal('99');
    expect(jsonField.value).to.equal('{"k":2}');

    const mediaSelect = form.querySelector<HTMLSelectElement>('[data-action="media-type"]')!;
    mediaSelect.value = 'application/json';
    mediaSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await host.updateComplete;
    const bodyTextarea = form.querySelector<HTMLTextAreaElement>('textarea[name="body"]')!;
    expect(bodyTextarea.defaultValue).to.equal('{\n  "ok": true\n}');
    const bodyText = serverHost[SERVER_TEXTAREA_TEXT]();
    expect(bodyText).to.equal('{\n  "ok": true\n}');
    expect(withServerTextareaText('<textarea name="body"></textarea>', bodyText as string)).to.equal(
      '<textarea name="body">{\n  &quot;ok&quot;: true\n}</textarea>',
    );

    const multi = await open({
      requestBody: {
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                first: { type: 'object', default: { a: 1 } },
                second: { type: 'object', default: { b: 2 } },
              },
            },
          },
        },
      },
    });
    const multiServerHost = multi.host as unknown as { [SERVER_TEXTAREA_TEXT](): string | readonly string[] };
    expect(multiServerHost[SERVER_TEXTAREA_TEXT]()).to.deep.equal(['{\n  "a": 1\n}', '{\n  "b": 2\n}']);
  });
});
