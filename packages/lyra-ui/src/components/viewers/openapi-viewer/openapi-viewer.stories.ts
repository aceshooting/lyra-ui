import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-openapi-viewer.js';

const meta: Meta = { title: 'DocumentViewer/OpenAPI reference', component: 'lr-openapi-viewer', tags: ['autodocs'] };
export default meta;

export const Default: StoryObj = {
  render: () => html`<lr-openapi-viewer .spec=${{
    openapi: '3.1.0',
    paths: {
      '/books': { get: {
        tags: ['Library'], summary: 'List available books',
        responses: { '200': { description: 'Available titles', content: {
          'application/json': { schema: { type: 'array', items: { type: 'string' } }, example: ['The Blue Notebook'] },
        } } },
        'x-codeSamples': [{ lang: 'http', source: 'GET /books HTTP/1.1' }],
      } },
    },
  }}></lr-openapi-viewer>`,
};

export const TryIt: StoryObj = {
  render: () => html`<lr-openapi-viewer
    .spec=${{ openapi: '3.1.0', paths: { '/books': { get: {
      summary: 'List available books', parameters: [{ in: 'query', name: 'author', schema: { type: 'string' } }],
    } } } }}
    .clients=${['http', 'javascript', 'curl']}
    .operationFetcher=${() => new Response(JSON.stringify([{ title: 'The Blue Notebook' }]))}
  ></lr-openapi-viewer>`,
};

export const Navigation: StoryObj = {
  render: () => html`<lr-openapi-viewer with-navigation hash-prefix="reference" .spec=${{
    openapi: '3.1.0',
    security: [{ token: [] }],
    components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
    tags: [{ name: 'Books', description: 'Titles in the **catalogue**.' }, { name: 'Members', description: 'People who borrow.' }],
    paths: Object.fromEntries(['Books', 'Members'].flatMap(tag => Array.from({ length: 12 }, (_, index) => [
      `/${tag.toLowerCase()}/${index}`,
      { get: { tags: [tag], summary: `${tag} report ${index + 1}`, responses: { '200': { description: 'The report', headers: {
        'X-Request-Id': { description: 'Identifies the request', schema: { type: 'string' } },
      } } } } },
    ]))),
  }}></lr-openapi-viewer>`,
};

export const TryItUpload: StoryObj = {
  render: () => html`<lr-openapi-viewer
    .spec=${{ openapi: '3.1.0', paths: { '/covers': { post: {
      summary: 'Upload a cover',
      requestBody: { required: true, content: {
        'multipart/form-data': { schema: { type: 'object', required: ['cover'], properties: {
          cover: { type: 'string', format: 'binary' }, side: { type: 'string', enum: ['front', 'back'], default: 'front' },
        } } },
        'application/json': { example: { url: 'https://example.test/cover.png' } },
      } },
    } } } }}
    .operationFetcher=${({ contentType }: { contentType?: string }) =>
      new Response(`Received ${contentType ?? 'nothing'}`, { status: 201, headers: { 'X-Request-Id': 'demo' } })}
  ></lr-openapi-viewer>`,
};

export const GeneratedSamples: StoryObj = {
  render: () => html`<lr-openapi-viewer hash-prefix="samples" hash-history="push" indent-json
    .spec=${{
      openapi: '3.1.0',
      servers: [{ url: 'https://api.example.test/v1' }],
      security: [{ token: [] }],
      components: {
        securitySchemes: { token: { type: 'http', scheme: 'bearer' } },
        schemas: { Loan: { type: 'object', properties: { book: { type: 'string' }, days: { type: 'integer', default: 14 } } } },
      },
      paths: { '/loans': { post: {
        summary: 'Lend a book', description: 'Fails when the title is reserved.',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Loan' } } } },
        responses: { '201': { description: 'The loan', content: { 'application/json': { schema: { $ref: '#/components/schemas/Loan' } } } } },
      } } },
    }}
    .clients=${['curl', 'javascript', 'python']}
    .operationFetcher=${() => new Response('{"book":"The Blue Notebook","days":14}', { status: 201, headers: { 'content-type': 'application/json' } })}
  ></lr-openapi-viewer>`,
};

export const SourceLimit: StoryObj = {
  render: () => html`<lr-openapi-viewer
    src=${'data:application/json,' + encodeURIComponent(JSON.stringify({ openapi: '3.1.0', paths: {} }))}
    max-bytes="16"
    @lr-error=${(event: CustomEvent<{ reason: string }>) => {
      const viewer = event.currentTarget as HTMLElement;
      const output = viewer.nextElementSibling;
      if (output) output.textContent = event.detail.reason;
    }}
  ></lr-openapi-viewer><output></output>`,
};
