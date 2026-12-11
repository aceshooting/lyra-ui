import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../lr-markdown-editor.js';
import '../../lr-mention-popover.js';
import '../../lr-selection-toolbar.js';
import { attachMentionTrigger, type LyraMentionPopover } from '../../lr-mention-popover.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import type { LyraSelectionToolbar } from '../../conversation/selection-toolbar/selection-toolbar.class.js';

const sample = `## Release notes

Ship the **new editor** with _keyboard shortcuts_ and \`inline code\`.

- Write, preview or split
- [Documentation](https://example.com)

> Preview output is always sanitized.`;

const meta: Meta = {
  title: 'Forms & Inputs/Markdown Editor',
  component: 'lr-markdown-editor',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`<lr-markdown-editor
    label="Description"
    hint="Markdown is supported"
    .value=${sample}
  ></lr-markdown-editor>`,
};

export const Split: StoryObj = {
  render: () => html`<lr-markdown-editor label="Description" mode="split" resize="auto" .value=${sample}></lr-markdown-editor>`,
};

export const Preview: StoryObj = {
  render: () => html`<lr-markdown-editor label="Description" mode="preview" .value=${sample}></lr-markdown-editor>`,
};

export const RequiredInForm: StoryObj = {
  render: () => html`<form @submit=${(event: Event) => event.preventDefault()}>
    <lr-markdown-editor name="body" label="Comment" required minlength="10" placeholder="Leave a comment"></lr-markdown-editor>
    <button type="submit">Submit</button>
    <button type="reset">Reset</button>
  </form>`,
};

export const ReadonlyAndDisabled: StoryObj = {
  render: () => html`<lr-markdown-editor label="Read-only" readonly .value=${sample}></lr-markdown-editor>
    <lr-markdown-editor label="Disabled" disabled .value=${sample}></lr-markdown-editor>`,
};

export const CustomActionsAndModes: StoryObj = {
  render: () => html`<lr-markdown-editor
    label="Short answer"
    actions="bold italic link"
    modes="write preview"
    rows="3"
  ></lr-markdown-editor>`,
};

export const NarrowRtl: StoryObj = {
  render: () => html`<div dir="rtl" lang="ar" style="max-inline-size: 320px">
    <lr-markdown-editor label="الوصف" mode="split" value="**مرحبا** بالعالم"></lr-markdown-editor>
  </div>`,
};

export const WithMentionsAndSelectionToolbar: StoryObj = {
  render: () => {
    const setup = (host: Element | undefined): void => {
      if (!host || host.hasAttribute('data-ready')) return;
      host.setAttribute('data-ready', '');
      const editor = host.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
      const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
      const toolbar = host.querySelector<LyraSelectionToolbar>('lr-selection-toolbar')!;
      attachMentionTrigger(editor, popover, {
        trigger: '@',
        items: [{ suggestionId: 'ada', label: 'Ada' }, { suggestionId: 'grace', label: 'Grace' }],
      });
      editor.addEventListener('lr-selection-change', ({ detail }) => {
        toolbar.text = detail.text;
        toolbar.rect = editor.selectionRect();
        toolbar.open = detail.text !== '';
      });
      toolbar.addEventListener('click', (event) => {
        const action = (event.target as Element).closest<HTMLElement>('[data-format]')?.dataset.format;
        if (action === 'bold' || action === 'italic') editor.applyFormat(action);
        toolbar.open = false;
      });
    };
    return html`<div ${ref(setup)}>
      <lr-markdown-editor label="Comment" hint="Type @ to mention someone; select text to format it"></lr-markdown-editor>
      <lr-mention-popover></lr-mention-popover>
      <lr-selection-toolbar .actions=${[]}>
        <button slot="actions" data-format="bold">Bold</button>
        <button slot="actions" data-format="italic">Italic</button>
      </lr-selection-toolbar>
    </div>`;
  },
};
