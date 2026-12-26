import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, render } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../lr-rich-text-editor.js';
import '../../lr-button.js';
import '../../lr-mention-popover.js';
import '../../lr-selection-toolbar.js';
import { attachMentionTrigger, type LyraMentionPopover } from '../../lr-mention-popover.js';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';
import type { LyraSelectionToolbar } from '../../conversation/selection-toolbar/selection-toolbar.class.js';
import { __setProseMirrorImporterForTesting, clearProseMirrorCache, loadProseMirror } from '../../../internal/prosemirror-loader.js';

const meta: Meta = {
  title: 'Forms & Inputs/Rich Text Editor',
  component: 'lr-rich-text-editor',
  tags: ['autodocs'],
};

export default meta;

const SAMPLE = '<h2>Release notes</h2><p>The <strong>importer</strong> now keeps <em>links</em> and '
  + '<a href="https://example.com/">references</a>.</p><ul><li><p>Faster sync</p></li><li><p>Fewer retries</p></li></ul>'
  + '<blockquote><p>Ship it.</p></blockquote>';

export const Empty: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Description" hint="Headings, lists and links are kept."
    placeholder="Describe the change…"></lr-rich-text-editor>`,
};

export const Populated: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Release notes" name="notes" .value=${SAMPLE}></lr-rich-text-editor>`,
};

export const AllActions: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Everything" heading-levels="1 2 3"
    actions="heading bold italic underline strikethrough code link quote bulleted-list numbered-list code-block horizontal-rule clear-formatting undo redo"
    .value=${SAMPLE}></lr-rich-text-editor>`,
};

export const ReadOnly: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Published notes" readonly .value=${SAMPLE}></lr-rich-text-editor>`,
};

export const Disabled: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Locked" disabled .value=${SAMPLE}></lr-rich-text-editor>`,
};

export const WithoutInputRules: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Literal Markdown prefixes" without-input-rules
    placeholder="Typing ## or - stays plain text."></lr-rich-text-editor>`,
};

export const Invalid: StoryObj = {
  render: () => html`<form @submit=${(event: Event) => event.preventDefault()}>
    <lr-rich-text-editor label="Summary" name="summary" required minlength="20"
      error-text="Write at least 20 characters."></lr-rich-text-editor>
    <lr-button type="submit">Submit</lr-button>
  </form>`,
};

export const RightToLeft: StoryObj = {
  render: () => html`<div dir="rtl">
    <lr-rich-text-editor label="ملاحظات" .value=${'<p>مرحبا <strong>بالعالم</strong></p><p>Mixed English line</p>'}></lr-rich-text-editor>
  </div>`,
};

export const ToolbarSlots: StoryObj = {
  render: () => html`<lr-rich-text-editor label="Comment" actions="bold italic link bulleted-list">
    <lr-button slot="toolbar-end" size="small" appearance="plain">Insert template</lr-button>
  </lr-rich-text-editor>`,
};

export const WithMentionsAndSelectionToolbar: StoryObj = {
  render: () => {
    const setup = (host: Element | undefined): void => {
      if (!host || host.hasAttribute('data-ready')) return;
      host.setAttribute('data-ready', '');
      const editor = host.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
      const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
      const toolbar = host.querySelector<LyraSelectionToolbar>('lr-selection-toolbar')!;
      // The editor implements the caret protocol, so it is passed directly.
      attachMentionTrigger(editor, popover, {
        trigger: '@',
        items: [{ suggestionId: 'ada', label: 'Ada' }, { suggestionId: 'grace', label: 'Grace' }],
      });
      editor.addEventListener('lr-selection-change', ({ detail }) => {
        toolbar.text = detail.text;
        toolbar.rect = editor.selectionRect();
        toolbar.open = !detail.empty;
      });
      toolbar.addEventListener('click', (event) => {
        const action = (event.target as Element).closest<HTMLElement>('[data-format]')?.dataset.format;
        if (action === 'bold' || action === 'italic') editor.applyFormat(action);
        toolbar.open = false;
      });
    };
    return html`<div ${ref(setup)}>
      <lr-rich-text-editor label="Comment" hint="Type @ to mention someone; select text to format it"></lr-rich-text-editor>
      <lr-mention-popover></lr-mention-popover>
      <lr-selection-toolbar .actions=${[]}>
        <button slot="actions" data-format="bold">Bold</button>
        <button slot="actions" data-format="italic">Italic</button>
      </lr-selection-toolbar>
    </div>`;
  },
};

export const EngineUnavailable: StoryObj = {
  name: 'Editor engine unavailable',
  parameters: {
    docs: {
      description: {
        story: 'When an optional ProseMirror peer cannot load, the field fails closed: the value still submits, '
          + 'it is shown as plain text with a localized notice, and `:state(unavailable)` matches. This story '
          + 'simulates the missing peers for this one editor only.',
      },
    },
  },
  render: () => {
    const mount = async (host: Element | undefined): Promise<void> => {
      if (!host || host.hasAttribute('data-ready')) return;
      host.setAttribute('data-ready', '');
      // Warm the shared engine first, so editors elsewhere on the page keep their working copy.
      await loadProseMirror();
      __setProseMirrorImporterForTesting(() => Promise.reject(new Error('Simulated missing peer')));
      clearProseMirrorCache();
      try {
        render(html`<lr-rich-text-editor label="Release notes" name="notes" .value=${SAMPLE}></lr-rich-text-editor>`, host as HTMLElement);
        await host.querySelector<LyraRichTextEditor>('lr-rich-text-editor')?.editorReady;
      } finally {
        __setProseMirrorImporterForTesting(undefined);
        clearProseMirrorCache();
      }
    };
    return html`<div ${ref((host) => void mount(host))}></div>`;
  },
};
