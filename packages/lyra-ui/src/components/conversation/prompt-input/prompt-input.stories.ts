import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-button.js';
import '../../lr-prompt-input.js';
import type { LyraPromptInput } from './prompt-input.class.js';

const meta: Meta = {
  title: 'Prompt Input',
  component: 'lr-prompt-input',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Attachment chips use unique nonempty attachmentId values; source roots and queued prompts use unique nonblank ids; selected source ids are unique and nonblank. Malformed and later duplicate rows are omitted first-wins before section gating or forwarding. Every array-valued input, including nested source children and queue attachments, is a bounded clone-owned frozen snapshot; reassign a new collection after changes.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const renderPromptInput = () => html`
  <lr-prompt-input
    value="Summarize the attached report for the executive team."
    .attachments=${[
      { attachmentId: 'report', name: 'annual-report.pdf', mimeType: 'application/pdf', bytes: 2_408_448 },
    ]}
    .modelCatalog=${['fast', 'accurate']}
    model="accurate"
    .voiceCatalog=${['calm', 'bright']}
    .sources=${[
      { id: 'report', label: 'Annual report' },
      { id: 'transcript', label: 'Earnings transcript' },
    ]}
    .selectedSourceIds=${['report']}
    .mentionItems=${[
      { suggestionId: 'finance', label: 'Finance team' },
      { suggestionId: 'legal', label: 'Legal team' },
    ]}
    .queue=${[{ id: 'follow-up', value: 'List the three largest risks.' }]}
  ></lr-prompt-input>
`;

export const Default: Story = {
  render: () => html`<div style="max-width: 48rem;">${renderPromptInput()}</div>`,
};

export const Narrow: Story = {
  render: () => html`<div style="max-width: 320px;">${renderPromptInput()}</div>`,
};

export const AdornmentSlots: Story = {
  name: 'Start/end adornment slots',
  parameters: {
    docs: {
      description: {
        story:
          'Supplying `start` replaces the generated attachment trigger. Supplying `end` replaces the built-in send/stop action.',
      },
    },
  },
  render: () => html`
    <div style="max-inline-size: var(--lr-size-32rem);">
      <lr-prompt-input placeholder="Compose a message">
        <button slot="start" type="button">Start</button>
        <button slot="end" type="button">End</button>
      </lr-prompt-input>
    </div>
  `,
};

/** The composed textarea's editing assistance and native selection facade remain available on the prompt host. */
export const NativeTextareaFacade: Story = {
  render: () => {
    const promptFor = (event: Event) =>
      (event.currentTarget as HTMLElement).closest('[data-textarea-demo]')?.querySelector<LyraPromptInput>('lr-prompt-input');
    return html`
      <div data-textarea-demo style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-32rem)">
        <lr-prompt-input
          value="Draft a concise project update."
          spellcheck="false"
          autocapitalize="sentences"
          autocorrect="on"
          wrap="hard"
          autocomplete="off"
          inputmode="text"
          enterkeyhint="send"
        ></lr-prompt-input>
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-xs)">
          <button type="button" @click=${(event: Event) => promptFor(event)?.select()}>Select text</button>
          <button
            type="button"
            @click=${(event: Event) => {
              const prompt = promptFor(event);
              if (!prompt?.input) return;
              prompt.setRangeText('Send an update.', 0, prompt.input.value.length, 'select');
            }}
          >Replace text</button>
        </div>
      </div>
    `;
  },
};

export const InputLimit: StoryObj = {
  parameters: { docs: { description: { story: 'The wrapper reports original catalog loss even when its deep-input budget is reached before the child picker row ceiling.' } } },
  render: () => html`<lr-prompt-input .modelCatalog=${Array.from({ length: 1000 }, (_, index) => ({ id: `model${index}`, label: `Model ${index}`, metadata: Array.from({ length: 100 }, () => 'detail') }))}></lr-prompt-input>`,
};

export const FoldingToolbar: Story = {
  render: () => html`
    <lr-prompt-input toolbar-overflow="collapse" style="inline-size: 220px; max-inline-size: 100%">
      ${['Search the web', 'Add a document', 'Change the style', 'Read aloud'].map((label) => html`<lr-button slot="toolbar">${label}</lr-button>`)}
    </lr-prompt-input>
  `,
  parameters: {
    docs: { description: { story: 'Toolbar controls that do not fit on one row move into a popup behind one button, and back when there is room.' } },
  },
};

export const BottomToolbar: Story = {
  render: () => html`
    <lr-prompt-input actions-layout="below" toolbar-placement="actions" toolbar-align="end"
      .modelCatalog=${[{ id: 'fast', label: 'Fast' }]} model="fast"
      style="inline-size: 320px; max-inline-size: 100%">
      <button slot="start" type="button" aria-label="Attach file">+</button>
      <button slot="toolbar" type="button">Generation options</button>
      <span slot="chips">notes.txt</span>
    </lr-prompt-input>
  `,
  parameters: {
    docs: { description: { story: 'Caller toolbar content sits beside the end actions in the bottom row. The independent model, voice and source controls remain above the composer.' } },
  },
};
