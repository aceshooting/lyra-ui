import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-editable.js';

const meta: Meta = {
  title: 'Forms & Inputs/Editable',
  component: 'lr-editable',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-editable
      label="Project title"
      value="Quarterly roadmap"
      placeholder="Enter a title…"
      hint="Click the title or press Enter to rename inline."
    ></lr-editable>
  `,
};

export const WithControls: Story = {
  name: 'With controls',
  render: () => html`
    <lr-editable
      label="Document heading"
      value="Release readiness checklist"
      placeholder="Untitled document"
      with-controls
    ></lr-editable>
  `,
};

export const Multiline: Story = {
  render: () => html`
    <lr-editable
      label="Release notes"
      multiline
      rows="4"
      with-controls
      value="First highlight line\nSecond detail line"
      hint="Press Enter for a new line, Ctrl/Cmd+Enter to save, or Escape to cancel."
    ></lr-editable>
  `,
};

export const DoubleClickActivation: Story = {
  name: 'Double-click activation',
  render: () => html`
    <lr-editable
      label="Table cell value"
      value="Double-click or press Enter to edit"
      activation-mode="dblclick"
      submit-mode="enter"
      with-controls
    ></lr-editable>
  `,
};

export const FocusActivation: Story = {
  name: 'Focus activation',
  render: () => html`
    <lr-editable
      label="Quick rename"
      value="Tab here to edit immediately"
      activation-mode="focus"
      without-select-on-focus
    ></lr-editable>
  `,
};

export const FormValidation: Story = {
  name: 'Form validation & reset',
  render: () => html`
    <form
      style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-20rem);"
      @submit=${(event: SubmitEvent) => {
        event.preventDefault();
        const form = event.currentTarget as HTMLFormElement;
        const output = form.querySelector('output')!;
        output.textContent = `Submitted: ${String(new FormData(form).get('title') ?? '')}`;
      }}
    >
      <lr-editable
        name="title"
        label="Required title"
        value="Initial title"
        placeholder="Cannot be empty"
        required
        with-controls
      ></lr-editable>
      <div style="display: flex; gap: var(--lr-space-xs);">
        <button type="submit">Submit</button>
        <button type="reset">Reset</button>
      </div>
      <output>Ready</output>
    </form>
  `,
};

export const NarrowRtl: Story = {
  name: 'Narrow long RTL',
  render: () => html`
    <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-editable
        label="عنوان المشروع"
        hint="انقر للتعديل المباشر أو اضغط على Escape للإلغاء."
        error-text="يرجى مراجعة العنوان قبل الحفظ."
        value="هذا عنوان عربي طويل يختبر الالتفاف داخل عرض ٣٢٠ بكسل دون تجاوز أفقي"
        with-controls
        required
      ></lr-editable>
    </div>
  `,
};

export const DisabledAndReadonly: Story = {
  name: 'Disabled and readonly',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-20rem);">
      <lr-editable label="Disabled" value="Locked title" disabled with-controls></lr-editable>
      <lr-editable label="Read-only" value="Published title" readonly with-controls></lr-editable>
    </div>
  `,
};
