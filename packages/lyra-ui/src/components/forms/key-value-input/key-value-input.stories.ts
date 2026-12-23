import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-key-value-input.js';
import type { LyraKeyValueEntry } from './key-value-input.class.js';

const meta: Meta = {
  title: 'Forms & Inputs/Key Value Input',
  component: 'lr-key-value-input',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const INITIAL_HEADERS: readonly LyraKeyValueEntry[] = [
  { key: 'Accept', value: 'application/json' },
  { key: 'X-Request-Id', value: 'req_01J9EXAMPLE' },
];

const ENV_ENTRIES: readonly LyraKeyValueEntry[] = [
  { key: 'NODE_ENV', value: 'production', enabled: true, description: 'Runtime execution mode.' },
  { key: 'API_TOKEN', value: 'sk-live-example-9981', enabled: true, secret: true },
  { key: 'DEBUG_SQL', value: '1', enabled: false, description: 'Disabled rows are omitted from submitted value.' },
];

export const Default: Story = {
  render: () => html`
    <lr-key-value-input
      name="headers"
      label="HTTP headers"
      hint="Paste multi-line KEY=VALUE text into an empty key input to bulk import."
      key-placeholder="Header name"
      value-placeholder="Header value"
      .entries=${INITIAL_HEADERS}
    ></lr-key-value-input>
  `,
};

export const EnvironmentSecretsAndToggle: Story = {
  name: 'Secrets, disable toggle, and reorder',
  render: () => html`
    <lr-key-value-input
      name="env"
      label="Environment variables"
      hint="Use Alt+ArrowUp / Alt+ArrowDown or the move buttons to reorder rows."
      value-format="env"
      allow-disable
      allow-secret
      allow-reorder
      .entries=${ENV_ENTRIES}
    ></lr-key-value-input>
  `,
};

export const DuplicateAndPatternValidation: Story = {
  name: 'Duplicate-key and key-pattern validation',
  render: () => html`
    <lr-key-value-input
      label="Environment keys"
      hint="Keys must be uppercase snake_case and unique."
      key-pattern="[A-Z][A-Z0-9_]*"
      .entries=${[
        { key: 'PORT', value: '8080' },
        { key: 'PORT', value: '3000' },
        { key: 'invalid-key', value: 'oops' },
      ]}
    ></lr-key-value-input>
  `,
};

export const ReadonlyAndDisabled: Story = {
  name: 'Readonly and disabled states',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-36rem);">
      <lr-key-value-input
        label="Read-only configuration"
        readonly
        allow-secret
        .entries=${[{ key: 'API_KEY', value: 'secret-value', secret: true }]}
      ></lr-key-value-input>
      <lr-key-value-input
        label="Disabled configuration"
        disabled
        .entries=${[{ key: 'HOST', value: 'localhost' }]}
      ></lr-key-value-input>
    </div>
  `,
};

export const NarrowContainer: Story = {
  name: 'Narrow container (320px)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-key-value-input
        label="MCP server environment"
        allow-disable
        allow-secret
        allow-reorder
        .entries=${ENV_ENTRIES}
      ></lr-key-value-input>
    </div>
  `,
};
