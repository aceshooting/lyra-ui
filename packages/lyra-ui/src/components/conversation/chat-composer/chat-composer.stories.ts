import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-chat-composer.js';
import '../../lr-attachment-chip.js';
import '../../lr-button.js';
import '../../lr-chip.js';
import '../../lr-icon.js';
import type { LyraChatComposer } from '../../lr-chat-composer.js';

const meta: Meta = {
  title: 'ChatComposer',
  component: 'lr-chat-composer',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The message input for a chat/agent conversation surface: an auto-resizing textarea plus a send/stop button, form-associated so it participates in native `<form>` submission like any other input.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-chat-composer
      placeholder="Message the assistant…"
      style="max-width: 32rem; display: block;"
      @lr-submit=${(e: CustomEvent<{ value: string }>) => alert(`lr-submit: ${JSON.stringify(e.detail)}`)}
    ></lr-chat-composer>
  `,
};

export const ThemedFocusBorder: Story = {
  render: () => html`<lr-chat-composer style="--lr-chat-composer-focus-border-color: var(--lr-color-success);"></lr-chat-composer>`,
};

export const AutoResize: Story = {
  render: () => html`
    <lr-chat-composer
      placeholder="Type a few lines to watch this grow, up to 6 rows…"
      min-rows="1"
      max-rows="6"
      style="max-width: 32rem; display: block;"
    ></lr-chat-composer>
  `,
};

/** Host naming, native editing attributes, and public selection methods reach the wrapped textarea. */
export const NativeEditingSurface: Story = {
  render: () => html`
    <div style="display: grid; gap: 0.75rem; max-width: 32rem;">
      <lr-chat-composer
        aria-label="Compose an assistant message"
        value="Select or edit this draft"
        autocomplete="off"
        inputmode="text"
        enterkeyhint="send"
        wrap="soft"
      ></lr-chat-composer>
      <button
        type="button"
        style="justify-self: start;"
        @click=${(event: Event) => {
          const composer = (event.currentTarget as HTMLElement).parentElement!.querySelector(
            'lr-chat-composer',
          ) as LyraChatComposer;
          composer.focus();
          composer.select();
        }}
      >Focus and select the draft</button>
    </div>
  `,
};

export const Sending: Story = {
  render: () => html`
    <lr-chat-composer
      status="sending"
      value="Deploying the hotfix now…"
      style="max-width: 32rem; display: block;"
      @lr-stop=${() => alert('lr-stop fired — cancel the in-flight send.')}
    ></lr-chat-composer>
  `,
};

export const Streaming: Story = {
  render: () => html`
    <lr-chat-composer
      status="streaming"
      placeholder="Keep composing your next message while the reply streams in…"
      style="max-width: 32rem; display: block;"
      @lr-stop=${() => alert('lr-stop fired — cancel the in-flight generation.')}
    ></lr-chat-composer>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <lr-chat-composer disabled placeholder="Composer disabled" style="max-width: 32rem; display: block;">
    </lr-chat-composer>
  `,
};

export const SubmitOnEnterDisabled: Story = {
  render: () => html`
    <lr-chat-composer
      without-enter-submit
      placeholder="Enter always inserts a newline here — use the button to send."
      style="max-width: 32rem; display: block;"
      @lr-submit=${(e: CustomEvent<{ value: string }>) => alert(`lr-submit: ${JSON.stringify(e.detail)}`)}
    ></lr-chat-composer>
  `,
};

export const SubmissionValidationGate: Story = {
  render: () => html`
    <lr-chat-composer
      submit-disabled
      value="   "
      placeholder="The consumer keeps Send disabled until this draft is valid."
      style="max-width: 32rem; display: block;"
    ></lr-chat-composer>
  `,
};

export const WithStartAndChips: Story = {
  parameters: {
    docs: { description: { story: 'Use `--lr-chat-composer-chips-gap` to compact the attachment tray independently of the composer rows.' } },
  },
  render: () => html`
    <lr-chat-composer
      placeholder="Message the assistant…"
      style="max-width: 32rem; --lr-chat-composer-chips-gap: var(--lr-space-2xs)"
    >
      <button
        slot="start"
        type="button"
        aria-label="Attach file"
        style="font:inherit;font-size:1.125rem;background:none;border:none;cursor:pointer;padding:0.375rem;line-height:1;"
      >
        📎
      </button>
      <span
        slot="chips"
        style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.75rem;padding:0.25rem 0.5rem;border:1px solid var(--lr-color-border);border-radius:999px;"
      >
        report.pdf
      </span>
      <span
        slot="chips"
        style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.75rem;padding:0.25rem 0.5rem;border:1px solid var(--lr-color-border);border-radius:999px;"
      >
        screenshot.png
      </span>
    </lr-chat-composer>
  `,
};

export const WithToolbar: Story = {
  name: 'toolbar slot (model picker)',
  render: () => html`
    <lr-chat-composer placeholder="Message the assistant…" style="max-width: 32rem; display: block;">
      <select
        slot="toolbar"
        aria-label="Model"
        style="font: inherit; font-size: 0.8125rem; border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); background: var(--lr-color-surface); padding: 0.25rem 0.5rem;"
      >
        <option>gpt-5</option>
        <option>claude</option>
      </select>
    </lr-chat-composer>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'The `toolbar` slot renders inside `[part="base"]`, above the chips tray and input row, so auxiliary controls like a model or provider picker sit inside the composer frame and share its `:focus-within` affordance.',
      },
    },
  },
};

export const StackedActionsLayout: Story = {
  name: 'actions-layout="stacked"',
  render: () => html`
    <lr-chat-composer
      actions-layout="stacked"
      min-rows="3"
      max-rows="8"
      placeholder="Message the assistant… (multi-row textarea beside a stacked action rail)"
      style="max-width: 32rem; display: block;"
    >
      <button
        slot="start"
        type="button"
        aria-label="Attach file"
        style="font:inherit;font-size:1.125rem;background:none;border:none;cursor:pointer;padding:0.375rem;line-height:1;"
      >
        📎
      </button>
    </lr-chat-composer>
  `,
  parameters: {
    docs: {
      description: {
        story:
          '`actions-layout="stacked"` arranges `start` above `end` as a compact one-column rail beside a `textarea` that spans both rows, instead of the default single flex row — useful once `min-rows` grows the textarea tall enough that stretching the action buttons across its full height looks wrong.',
      },
    },
  },
};

export const BelowActionsLayout: Story = {
  name: 'actions-layout="below"',
  render: () => html`
    <div style="inline-size: 360px; max-inline-size: 100%;">
      <lr-chat-composer actions-layout="below" max-rows="6" placeholder="Message the assistant…">
        <span slot="start" style="display: inline-flex; gap: 0.25rem;">
          <button
            type="button"
            aria-label="Attach file"
            style="font:inherit;font-size:1.125rem;background:none;border:none;cursor:pointer;padding:0.375rem;line-height:1;"
          >
            📎
          </button>
          <button
            type="button"
            aria-label="Take photo"
            style="font:inherit;font-size:1.125rem;background:none;border:none;cursor:pointer;padding:0.375rem;line-height:1;"
          >
            📷
          </button>
        </span>
      </lr-chat-composer>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          '`actions-layout="below"` gives the `textarea` its own full-width line and puts `start` (attach buttons) and `end` (the send button) on one row beneath it, `start` at the inline start and `end` at the inline end -- the common phone-width chat input. `min-rows`/`max-rows` growth and inner scrolling behave as in the other layouts, and `reservations.css` reserves this layout\'s taller resting footprint before upgrade.',
      },
    },
  },
};

export const Narrow320: Story = {
  name: 'Narrow (320px, populated long draft)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-chat-composer
        min-rows="1"
        max-rows="4"
        .value=${'Please compare the deployment logs with the last successful release and summarize the rollback risk.'}
      >
        <button
          slot="start"
          type="button"
          aria-label="Attach file"
          style="font: inherit; background: none; border: none; cursor: pointer;"
        >
          Attach
        </button>
        <span
          slot="chips"
          style="display: inline-flex; max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: var(--lr-space-xs); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius-pill);"
        >
          deployment-notes.md
        </span>
      </lr-chat-composer>
    </div>
  `,
};

export const CustomEndSlot: Story = {
  render: () => html`
    <lr-chat-composer placeholder="Send button fully replaced by end slot content…" style="max-width: 32rem; display: block;">
      <button
        slot="end"
        type="button"
        style="font:inherit;font-size:0.8125rem;background:var(--lr-color-brand);color:var(--lr-color-on-brand);border:none;border-radius:0.375rem;padding:0.5rem 0.75rem;cursor:pointer;"
        @click=${(e: Event) => {
          const composer = (e.currentTarget as HTMLElement).closest('lr-chat-composer') as LyraChatComposer;
          alert(`custom end control — current value: ${JSON.stringify(composer.value)}`);
        }}
      >
        Custom Send
      </button>
    </lr-chat-composer>
  `,
};

export const PlainInsidePanel: Story = {
  name: 'frame="plain" (docked in a bordered panel)',
  render: () => html`
    <div
      style="max-width:32rem; border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); background:var(--lr-color-surface); padding:0.75rem; display:flex; flex-direction:column; gap:0.75rem;"
    >
      <div style="font-size:0.8125rem; color:var(--lr-color-text-quiet);">Assistant conversation</div>
      <lr-chat-composer frame="plain" placeholder="Message the assistant…"></lr-chat-composer>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'With `frame="plain"` the composer drops its own border/background so it doesn\'t double the frame of the chat panel, dialog footer or toolbar it is docked in. Focus stays visible: with no border left to recolor, the input row underlines itself instead (click into the textarea to see it).',
      },
    },
  },
};

export const InAForm: Story = {
  render: () => html`
    <form
      style="max-width: 32rem; display: flex; flex-direction: column; gap: 0.75rem;"
      @submit=${(e: SubmitEvent) => {
        e.preventDefault();
        const data = new FormData(e.target as HTMLFormElement);
        alert(`form submit — message: ${JSON.stringify(data.get('message'))}`);
      }}
    >
      <lr-chat-composer name="message" placeholder="Message the assistant…" required></lr-chat-composer>
      <button type="submit" style="align-self: flex-start;">Submit form</button>
    </form>
  `,
};

export const BottomToolbar: Story = {
  name: 'Bottom toolbar with attachments, narrow and RTL',
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-l)">
      ${['ltr', 'rtl'].map(direction => html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%">
          <lr-chat-composer actions-layout="below" toolbar-placement="actions"
            value="A draft with an attached document" placeholder="Message the assistant…">
            <button slot="start" type="button" aria-label="Attach file">+</button>
            <select slot="toolbar" aria-label="Model">
              <option>Research model with extended reasoning</option>
              <option>Fast model</option>
            </select>
            <button slot="toolbar" type="button">Options</button>
            <span slot="chips">notes.txt</span>
          </lr-chat-composer>
        </div>
      `)}
    </div>
  `,
  parameters: {
    docs: { description: { story: 'With actions-layout="below", toolbar-placement="actions" places caller controls between attach and send, below the textarea. Attachments remain above it. The toolbar wraps or scrolls within its allocation; native Tab order follows the visible input and action row.' } },
  },
};

export const EndAlignedToolbar: Story = {
  name: 'End-aligned toolbar and floating card',
  render: () => html`
    <lr-chat-composer
      actions-layout="below"
      toolbar-placement="actions"
      toolbar-align="end"
      placeholder="Message the assistant…"
      style="
        max-inline-size: 32rem;
        --lr-chat-composer-shadow: 0 var(--lr-space-xs) var(--lr-space-l) var(--lr-color-border-subtle);
        --lr-chat-composer-action-bg: var(--lr-color-text);
        --lr-chat-composer-action-color: var(--lr-color-surface);
        --lr-chat-composer-action-radius: 50%;
        --lr-chat-composer-action-size: var(--lr-icon-button-size)"
    >
      <button slot="start" type="button">Tools</button>
      <select slot="toolbar" aria-label="Model">
        <option>Research model</option>
        <option>Fast model</option>
      </select>
    </lr-chat-composer>
  `,
};

/** A round send button with the paper-plane glyph optically centred; the inline nudge mirrors in RTL. */
export const RoundSendButton: Story = {
  render: () => html`
    ${['ltr', 'rtl'].map((dir) => html`<lr-chat-composer
      dir=${dir}
      placeholder="Message the assistant…"
      style="max-width: 32rem; display: block; margin-block-end: 1rem; --lr-chat-composer-action-radius: 50%; --lr-chat-composer-action-size: var(--lr-size-2-5rem); --lr-chat-composer-send-glyph-offset-inline: calc(var(--lr-size-1px) * -1); --lr-chat-composer-send-glyph-offset-block: var(--lr-size-1px);"
    ></lr-chat-composer>`)}
  `,
};

/** Many attachments scroll inside a limited tray, so the draft and the send button stay in place. */
export const LimitedAttachmentTray: Story = {
  render: () => html`
    <lr-chat-composer
      placeholder="Message the assistant…"
      style="max-inline-size: 24rem; --lr-chat-composer-chips-max-block-size: 7rem"
    >
      ${Array.from({ length: 12 }, (_, index) => html`<lr-attachment-chip
        slot="chips"
        name=${`measurements-of-the-north-building-${index + 1}.pdf`}
      ></lr-attachment-chip>`)}
    </lr-chat-composer>
  `,
};

/** One toolbar row at every width: labels go first, then trailing controls move behind the "More" button. */
export const CollapsingToolbar: Story = {
  render: () => html`
    ${['40rem', '24rem', '320px'].map(width => html`<lr-chat-composer
      actions-layout="below"
      toolbar-placement="actions"
      toolbar-overflow="collapse"
      chips-placement="inline"
      placeholder="Message the assistant…"
      style=${`display: block; max-inline-size: ${width}; margin-block-end: 1rem`}
    >
      ${[['search', 'Search the web'], ['monitor', 'Share the screen'], ['sun', 'Change the theme']].map(([icon, label]) =>
        html`<lr-button slot="toolbar" size="s" appearance="plain"><lr-icon slot="start" name=${icon!}></lr-icon>${label}</lr-button>`)}
      <select slot="toolbar" aria-label="Model"><option>Research model</option><option>Fast model</option></select>
      <lr-chip slot="chips">notes.txt</lr-chip>
      <lr-chip slot="chips">plan.pdf</lr-chip>
    </lr-chat-composer>`)}
  `,
};
