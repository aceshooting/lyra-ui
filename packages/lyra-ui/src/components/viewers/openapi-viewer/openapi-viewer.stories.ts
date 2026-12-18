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
