import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-rich-text-editor.js';
import '../../lr-button.js';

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
