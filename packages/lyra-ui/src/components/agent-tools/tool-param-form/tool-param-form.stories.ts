import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema } from '../../lr-tool-param-form.js';

const meta: Meta = {
  title: 'ToolParamForm',
  component: 'lr-tool-param-form',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Choosing Boolean Unset keeps an explicit undefined value when a schema default exists; deleting that key or replacing the value with an absent key restores default materialization. Without a schema default, Unset removes the key. Schema and value records are detached, deeply frozen, and synchronously bounded at assignment (100 fields/required keys, 500 enum choices, and finite nested-value budgets). Create and reassign a new record after changes; input and validity events expose detached frozen details.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const weatherSchema: FlatToolParamSchema = {
  type: 'object',
  properties: {
    city: {
      type: 'string',
      title: 'City',
      description: 'Where to look up the forecast.',
      autocomplete: 'address-level2',
      spellcheck: false,
      autocapitalize: 'words',
      autoCorrect: 'off',
      inputMode: 'text',
      enterKeyHint: 'next',
    },
    units: {
      type: 'string',
      title: 'Units',
      enum: ['celsius', 'fahrenheit'],
      default: 'celsius',
    },
    days: {
      type: 'integer',
      title: 'Forecast days',
      description: 'How many days ahead to include.',
      default: 3,
    },
    includeHourly: {
      type: 'boolean',
      title: 'Include hourly breakdown',
    },
  },
  required: ['city'],
};

/**
 * A tool-invocation form for a `get_weather(city, units, days, includeHourly)`
 * call — one control per parameter, in schema order. `city` is required and
 * empty, so its inline error only appears once the field is visited or
 * `reportValidity()` is called (see the "ReportValidity" story below).
 */
export const Default: Story = {
  render: () => html`
    <lr-tool-param-form style="max-width: 24rem" .schema=${weatherSchema}></lr-tool-param-form>
  `,
};

/** A field with no entry in `value` still displays (and gets emitted with) its schema `default`. */
export const PrefilledValue: Story = {
  render: () => html`
    <lr-tool-param-form
      style="max-width: 24rem"
      .schema=${weatherSchema}
      .value=${{ city: 'Lisbon', units: 'fahrenheit', includeHourly: true }}
    ></lr-tool-param-form>
  `,
};

const modelSelectionSchema: FlatToolParamSchema = {
  type: 'object',
  properties: {
    model: {
      type: 'string',
      title: 'Model',
      description: 'Fixed by the calling tool — not editable here.',
      const: 'gpt-4o',
    },
    maxTokens: {
      type: 'integer',
      title: 'Max tokens',
      const: 512,
    },
  },
};

/**
 * A `const` property on a `'string'` (non-enum) or `'number'`/`'integer'` field pre-fills the
 * locked value and renders its control `readonly`: visible, focusable and submitted, but not
 * editable.
 */
export const LockedConstField: Story = {
  render: () => html`
    <lr-tool-param-form style="max-width: 24rem" .schema=${modelSelectionSchema}></lr-tool-param-form>
  `,
};

/**
 * Calling `reportValidity()` (the hook a consumer's own Approve/Run button
 * should call right before acting) reveals inline errors immediately,
 * without requiring the user to first blur the field.
 */
export const ReportValidity: Story = {
  render: () => {
    const onRun = (e: Event) => {
      const form = (e.target as HTMLElement).closest('.demo')!.querySelector('lr-tool-param-form') as LyraToolParamForm;
      const status = (e.target as HTMLElement).closest('.demo')!.querySelector('.status') as HTMLElement;
      const valid = form.reportValidity();
      status.textContent = valid ? `Valid — would call with ${JSON.stringify(form.effectiveValue)}` : 'Invalid — see errors above';
    };
    return html`
      <div class="demo" style="max-width: 24rem; display: flex; flex-direction: column; gap: 1rem">
        <lr-tool-param-form .schema=${weatherSchema}></lr-tool-param-form>
        <button type="button" @click=${onRun}>Run tool</button>
        <p class="status" style="font-size: 0.875rem"></p>
      </div>
    `;
  },
};

export const RetintedInvalidControl: Story = {
  name: 'Retinted invalid control',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-tool-param-form-invalid-border-color` retints only invalid generated text inputs and invalid object and array groups; number fields use the tokens of `<lr-number-input>`. Select "Show validation" to reveal the required City error; entering a city restores its regular border.',
      },
    },
  },
  render: () => {
    const showValidation = (event: Event): void => {
      const form = (event.currentTarget as HTMLElement)
        .closest('.demo')!
        .querySelector('lr-tool-param-form') as LyraToolParamForm;
      form.reportValidity();
    };
    return html`
      <div class="demo" style="max-width: 24rem; display: flex; flex-direction: column; gap: 1rem">
        <lr-tool-param-form
          style="--lr-tool-param-form-invalid-border-color: var(--lr-color-warning)"
          .schema=${weatherSchema}
        ></lr-tool-param-form>
        <button type="button" @click=${showValidation}>Show validation</button>
      </div>
    `;
  },
};

export const NativeFormAndCustomError: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The complete parameter object participates in a native form. Reset restores a fresh clone of the initial Lisbon value while a consumer-set custom error remains until cleared. The controls also exercise `getForm()` and the cancelable `lr-invalid` alias; the handler prevents the native validation UI in favor of the story output.',
      },
    },
  },
  render: () => {
    const controlFor = (event: Event) =>
      (event.currentTarget as HTMLElement)
        .closest('form')
        ?.querySelector('lr-tool-param-form') as LyraToolParamForm | null;
    const outputFor = (event: Event) =>
      (event.currentTarget as HTMLElement).closest('form')?.querySelector('output');
    const reject = (event: Event) => {
      const control = controlFor(event);
      if (!control) return;
      control.customError = 'The tool rejected these arguments.';
      control.reportValidity();
    };
    const clear = (event: Event) => {
      const control = controlFor(event);
      const output = outputFor(event);
      if (!control || !output) return;
      control.customError = null;
      output.textContent = `Owner resolved: ${control.getForm() === control.closest('form')}`;
    };
    const reportInvalid = (event: Event) => {
      event.preventDefault();
      const output = (event.currentTarget as HTMLElement).closest('form')?.querySelector('output');
      if (output) output.textContent = 'lr-invalid: the complete parameter form is invalid.';
    };
    const submit = (event: SubmitEvent) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const output = form.querySelector('output');
      if (output) output.textContent = `Submitted: ${String(new FormData(form).get('arguments'))}`;
    };

    return html`
      <form
        style="max-width:26rem;display:grid;gap:0.75rem"
        @submit=${submit}
      >
        <lr-tool-param-form
          name="arguments"
          .schema=${weatherSchema}
          .value=${{ city: 'Lisbon' }}
          @lr-invalid=${reportInvalid}
        ></lr-tool-param-form>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem">
          <button type="submit">Submit</button>
          <button type="reset">Reset to Lisbon</button>
          <button type="button" @click=${reject}>Set tool error</button>
          <button type="button" @click=${clear}>Clear tool error</button>
        </div>
        <output aria-live="polite"></output>
      </form>
    `;
  },
};

/** Live `lr-input`/`lr-validity-change` events. Validity details are frozen effective snapshots, so
 * custom errors and validation barring are reflected without exposing mutable component state. */
export const LiveEvents: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Edit a field, set a whole-control custom error, or toggle validation barring. The log shows each deduplicated frozen `lr-validity-change` snapshot.',
      },
    },
  },
  render: () => {
    const onEvent = (e: Event) => {
      const log = (e.target as HTMLElement).closest('.demo')!.querySelector('.log') as HTMLElement;
      const detail = (e as CustomEvent).detail;
      log.textContent = `${e.type}: ${JSON.stringify(detail)}`;
    };
    const setCustomError = (e: Event) => {
      const control = (e.currentTarget as HTMLElement)
        .closest('.demo')!
        .querySelector('lr-tool-param-form') as LyraToolParamForm;
      control.setCustomValidity('Rejected by policy.');
    };
    const toggleDisabled = (e: Event) => {
      const control = (e.currentTarget as HTMLElement)
        .closest('.demo')!
        .querySelector('lr-tool-param-form') as LyraToolParamForm;
      control.disabled = !control.disabled;
    };
    return html`
      <div class="demo" style="max-width: 26rem; display: flex; flex-direction: column; gap: 1rem">
        <lr-tool-param-form
          .schema=${weatherSchema}
          @lr-input=${onEvent}
          @lr-validity-change=${onEvent}
        ></lr-tool-param-form>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem">
          <button type="button" @click=${setCustomError}>Set custom error</button>
          <button type="button" @click=${toggleDisabled}>Toggle disabled</button>
        </div>
        <pre class="log" style="font-size: 0.75rem; white-space: pre-wrap; word-break: break-all"></pre>
      </div>
    `;
  },
};

/** A schema with no properties renders an empty (but still valid) form. */
export const EmptySchema: Story = {
  render: () => html`
    <lr-tool-param-form style="max-width: 24rem" .schema=${{ type: 'object', properties: {} }}></lr-tool-param-form>
  `,
};

export const MalformedSchemaFailsClosed: Story = {
  name: 'Malformed provider schema fails closed',
  parameters: {
    docs: {
      description: {
        story:
          'A malformed leaf is reported as a schema-shape error rather than crashing the update or being mislabeled as value serialization.',
      },
    },
  },
  render: () => html`
    <lr-tool-param-form
      style="max-width:24rem"
      .schema=${{
        type: 'object',
        properties: { malformed: null },
      } as unknown as FlatToolParamSchema}
    ></lr-tool-param-form>
  `,
};

export const SchemaFieldLimit: Story = {
  name: 'Bounded provider schema',
  parameters: {
    docs: {
      description: {
        story:
          'A 101-field provider schema mounts only the bounded 100-field prefix and exposes a localized form-wide limit error.',
      },
    },
  },
  render: () => {
    const properties = Object.fromEntries(
      Array.from({ length: 101 }, (_, index) => [`field_${index + 1}`, { type: 'string' as const }]),
    );
    return html`
      <lr-tool-param-form
        style="display:block;max-width:24rem;max-height:24rem;overflow:auto"
        .schema=${{ type: 'object', properties } satisfies FlatToolParamSchema}
      ></lr-tool-param-form>
    `;
  },
};

const enumHeavySchema: FlatToolParamSchema = {
  type: 'object',
  properties: {
    priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
    assignee: { type: 'string', title: 'Assignee', description: 'Team member to notify.' },
    dueInDays: { type: 'number', title: 'Due in (days)' },
    private: { type: 'boolean', title: 'Mark as private' },
  },
  required: ['assignee', 'private'],
};

/** All four supported field kinds together, including a `number` (non-integer) field and a required boolean. */
export const AllFieldKinds: Story = {
  render: () => html`
    <lr-tool-param-form style="max-width: 24rem" .schema=${enumHeavySchema}></lr-tool-param-form>
  `,
};

export const Narrow320: Story = {
  name: 'Narrow (320px, long labels and errors)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-tool-param-form
        .schema=${{
          type: 'object',
          properties: {
            long_customer_support_escalation_identifier: {
              type: 'string',
              title: 'Customer support escalation identifier with a deliberately long label',
              description: 'This long description must wrap without widening the generated form.',
            },
            required_approval_mode: {
              type: 'string',
              title: 'Approval mode for high-risk production changes',
              enum: ['workspace-administrator', 'security-and-compliance-reviewer'],
            },
            acknowledge_risk: {
              type: 'boolean',
              title: 'I acknowledge the production risk and want to continue',
            },
          },
          required: [
            'long_customer_support_escalation_identifier',
            'required_approval_mode',
            'acknowledge_risk',
          ],
        } satisfies FlatToolParamSchema}
      ></lr-tool-param-form>
    </div>
  `,
};

/** Flat form elicitation with validation and titled multiple choices. */
export const Elicitation: Story = {
  render: () => html`<lr-tool-param-form .schema=${{
    type: 'object', properties: {
      email: { type: 'string', title: 'Contact email', format: 'email' },
      seats: { type: 'integer', title: 'Seats', minimum: 1, maximum: 10, default: 2 },
      channels: { type: 'array', title: 'Notification channels', minItems: 1, maxItems: 2,
        items: { anyOf: [{ const: 'email', title: 'Email' }, { const: 'sms', title: 'Text message' }] }, default: ['email'] },
    }, required: ['email', 'channels'],
  }}></lr-tool-param-form>`,
};
