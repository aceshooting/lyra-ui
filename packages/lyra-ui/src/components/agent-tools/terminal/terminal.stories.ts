import { html } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-terminal.js';
import type { LyraTerminal } from './terminal.class.js';

const meta: Meta = {
  title: 'Terminal',
  component: 'lr-terminal',
  parameters: { docs: { description: { component: 'A search with no matches clears earlier rendered match markers. Removing the content attribute clears output, and the property reads an empty string again.' } } },
};
export default meta;
type Story = StoryObj;

const SAMPLE = [
  '\x1b[32m✓\x1b[0m installed dependencies',
  '\x1b[1mBuilding…\x1b[0m',
  '\x1b[31merror\x1b[0m: TS2322 in src/app.ts:42:5',
  '\x1b[2mdim detail line\x1b[0m',
].join('\n');

export const Default: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Streamed ANSI sequences may span writes; incomplete control-sequence carry is bounded and recovers cleanly.',
      },
    },
  },
  render: () =>
    html`<lr-terminal
      style="max-width:40rem"
      .content=${SAMPLE}
      downloadable
    ></lr-terminal>`,
};

export const StreamingProgressBar: Story = {
  render: () => {
    const termRef = createRef<LyraTerminal>();
    setTimeout(() => {
      let pct = 0;
      const id = setInterval(() => {
        pct += 10;
        termRef.value?.write(`\rProgress: ${pct}%`);
        if (pct >= 100) {
          termRef.value?.write('\nDone.\n');
          clearInterval(id);
        }
      }, 200);
    }, 0);
    return html`<lr-terminal style="max-width:40rem" ${ref(termRef)}></lr-terminal>`;
  },
};

export const Narrow320: Story = {
  render: () => html`<div style="max-width:320px"><lr-terminal .content=${SAMPLE}></lr-terminal></div>`,
};

export const CompactInsideExistingChrome: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Nested inside a container that already draws a border: `frame="plain"` drops the terminal\'s own card chrome so the box is not doubled, and `size="s"` tightens the toolbar and line padding for a dense transcript row.',
      },
    },
  },
  render: () => html`
    <div
      style="max-width:40rem;border:1px solid var(--lr-color-border);border-radius:var(--lr-radius);background:var(--lr-color-surface);padding:var(--lr-space-s)"
    >
      <lr-terminal size="s" frame="plain" downloadable .content=${SAMPLE}></lr-terminal>
    </div>
  `,
};

export const SurfaceAndInteractionTokens: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The terminal surface also supplies inverse ANSI text with no explicit background. Hover and press a toolbar button or the highlighted line to inspect the independently inherited interaction hooks. Only a highlighted line without a `tone` uses the line tokens.',
      },
    },
  },
  render: () => html`
    <lr-terminal
      style="max-width:40rem;--lr-terminal-surface-color:var(--lr-color-surface);--lr-terminal-toolbar-button-hover-bg:var(--lr-color-success-quiet);--lr-terminal-toolbar-button-active-bg:var(--lr-color-success);--lr-terminal-line-hover-bg:var(--lr-color-warning-quiet);--lr-terminal-line-active-bg:var(--lr-color-warning)"
      .content=${'\x1b[7mInverse ANSI fallback uses the terminal surface.\x1b[0m\nHover or press this highlighted line.'}
      .highlights=${[{ id: 'interactive', anchor: { kind: 'line-range', start: 2, end: 2 } }]}
      downloadable
    ></lr-terminal>
  `,
};

export const HostDownload: Story = {
  parameters: { docs: { description: { story: 'Prevent lr-download-request to replace the built-in Blob download with host-managed export. The request carries the captured filename.' } } },
  render: () => html`<lr-terminal downloadable .content=${SAMPLE}
    @lr-download-request=${(event: Event) => event.preventDefault()}></lr-terminal>`,
};

export const BoundedOutput: Story = {
  render: () => {
    const terminal = createRef<LyraTerminal>();
    const status = createRef<HTMLOutputElement>();
    return html`<button @click=${() => terminal.value?.write('x'.repeat(20001))}>Write an oversized line</button>
      <output ${ref(status)}></output>
      <lr-terminal ${ref(terminal)} @lr-overflow=${(event: CustomEvent) => {
        if (status.value) status.value.textContent = JSON.stringify(event.detail);
      }}></lr-terminal>`;
  },
};
