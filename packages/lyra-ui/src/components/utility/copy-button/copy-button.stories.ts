import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-copy-button.js';
import type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../../lr-copy-button.js';

const meta: Meta = {
  title: 'CopyButton',
  component: 'lr-copy-button',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A standalone copy-to-clipboard affordance for a plain text `value` or an element named by `from`, with no positioning opinion of its own. The built-in icon button supports optional shared size tiers, localized feedback labels, three tooltip modes, icon slots, and success/error theme hooks; a default-slot trigger can replace it. A resolved write emits `lr-copy`; source and clipboard failures emit `lr-error` plus the retained detailed `lr-copy-error` alias.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-copy-button value="npm install @aceshooting/lyra-ui"></lr-copy-button>`,
};

export const Sizes: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The optional size ladder scales the built-in trigger and glyph. Unset keeps the established icon-button footprint; small/medium/large alias s/m/l. All tiers retain a 44px hit-area floor on coarse pointers or devices without hover. Custom default-slot triggers keep their own sizing.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-l);">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map((size) => html`
        <div style="display: flex; align-items: center; gap: var(--lr-space-xs);">
          <code>${size}</code>
          <lr-copy-button size=${size} value=${`Copied at size ${size}`}></lr-copy-button>
        </div>
      `)}
    </div>
  `,
};

export const DenseMetadata: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-xs); font-size: var(--lr-font-size-xs);">
      <span>Reference</span>
      <code>REF-2026-0042</code>
      <lr-copy-button size="2xs" value="REF-2026-0042" copy-label="Copy reference"></lr-copy-button>
    </div>
  `,
};

export const CustomAccessibleLabel: Story = {
  render: () => html`
    <lr-copy-button
      aria-label="Copy installation command"
      value="npm install @aceshooting/lyra-ui"
      feedback-duration="3000"
    ></lr-copy-button>
  `,
};

export const EmptyAccessibleLabelFallback: Story = {
  name: 'Empty accessible label fallback',
  parameters: {
    docs: {
      description: {
        story:
          'An empty or whitespace-only host `aria-label` falls back to the localized state label, keeping the built-in icon-only trigger named.',
      },
    },
  },
  render: () => html`
    <lr-copy-button aria-label="" value="npm install @aceshooting/lyra-ui"></lr-copy-button>
  `,
};

export const FromSourceAndTooltip: Story = {
  name: 'From source, labels, and tooltip',
  render: () => html`
    <div style="display: inline-flex; align-items: center; gap: var(--lr-space-xs);">
      <code id="copy-button-source">npm install @aceshooting/lyra-ui</code>
      <lr-copy-button
        from="copy-button-source"
        copy-label="Copy install command"
        success-label="Install command copied"
        error-label="Could not copy install command"
        tooltip-placement="right"
        hoist
        style="--success-color: var(--lr-color-success); --error-color: var(--lr-color-danger);"
      >
        <span slot="copy-icon">⧉</span>
        <span slot="success-icon">✓</span>
        <span slot="error-icon">!</span>
      </lr-copy-button>
    </div>
  `,
};

export const CustomTrigger: Story = {
  render: () => html`
    <lr-copy-button
      value="Text copied by a custom trigger"
      tooltip="copy"
      success-label="Custom value copied"
    >
      <button type="button">Copy with custom trigger</button>
    </lr-copy-button>
  `,
};

export const Disabled: Story = {
  render: () => html`<lr-copy-button disabled value="Unavailable"></lr-copy-button>`,
};

export const InACornerOverlay: Story = {
  name: 'In a corner overlay',
  render: () => html`
    <div
      style="position: relative; inline-size: 20rem; padding: 1rem; border: 1px solid var(--lr-color-border); border-radius: 0.5rem;"
    >
      <pre style="margin: 0; white-space: pre-wrap;">npm install @aceshooting/lyra-ui</pre>
      <div style="position: absolute; top: 0.5rem; inset-inline-end: 0.5rem;">
        <lr-copy-button value="npm install @aceshooting/lyra-ui"></lr-copy-button>
      </div>
    </div>
  `,
};

export const Interactive: Story = {
  render: () => html`
    <lr-copy-button
      value="hello world"
      @lr-copy=${(e: CustomEvent<LyraClipboardWriteSuccess>) => {
        const out = document.getElementById('copy-button-log');
        if (out) out.textContent = `lr-copy: ${e.detail.text}`;
      }}
      @lr-error=${() => {
        const out = document.getElementById('copy-button-log');
        if (out) out.textContent = 'lr-error';
      }}
      @lr-copy-error=${(e: CustomEvent<LyraClipboardWriteFailure>) => {
        const out = document.getElementById('copy-button-log');
        if (out) out.textContent = `lr-copy-error: ${e.detail.reason}`;
      }}
    ></lr-copy-button>
    <p id="copy-button-log" style="font-family: monospace; margin-top: 0.5rem;">(no event yet)</p>
  `,
};

export const CopyFailure: Story = {
  name: 'Clipboard write refused',
  parameters: {
    docs: {
      description: {
        story:
          'A clipboard write can be refused — an insecure origin with no Clipboard API at all (`reason: "unsupported"`), a denied permission or an unfocused document (`reason: "denied"`), or any other platform failure (`reason: "failed"`). The button then shows its failure glyph instead of the checkmark, announces the outcome through the shared light-DOM polite sink, and emits `lr-error` plus the detailed `lr-copy-error` alias. This story swaps in a clipboard that always rejects so the state is reachable in the docs.',
      },
    },
  },
  render: () => html`
    <lr-copy-button
      value="this write will be refused"
      feedback-duration="4000"
      @click=${{ capture: true, handleEvent: () => {
        // Capture runs before the internal button copies, including after a held pointer press.
        // No override is installed for a pointer gesture that ends without a click.
        const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        try {
          Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) },
            configurable: true,
          });
        } finally {
          setTimeout(() => {
            if (original) Object.defineProperty(navigator, 'clipboard', original);
            else Reflect.deleteProperty(navigator, 'clipboard');
          }, 0);
        }
      } }}
      @lr-copy-error=${(e: CustomEvent<LyraClipboardWriteFailure>) => {
        const out = document.getElementById('copy-button-error-log');
        if (out) out.textContent = `lr-copy-error: ${e.detail.reason}`;
      }}
    ></lr-copy-button>
    <p id="copy-button-error-log" style="font-family: monospace; margin-top: 0.5rem;">(no event yet)</p>
  `,
};


export const GeneratedValue: Story = {
  render: () => html`<lr-copy-button
    .valueProvider=${async () => JSON.stringify({ status: 'ready' }, null, 2)}
  ></lr-copy-button>`,
};
