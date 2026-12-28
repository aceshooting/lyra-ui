import type { Meta, StoryObj } from '@storybook/web-components-vite'; import { html } from 'lit'; import '../../lr-token-input.js'; import '../../lr-input.js'; import type { LyraTokenInput } from './token-input.class.js'; import type { LyraSizeStep } from '../../../internal/variants.js';
const meta: Meta = { title: 'Token Input', component: 'lr-token-input', tags: ['autodocs'] }; export default meta; type Story = StoryObj;
export const Default: Story = { render: () => html`<lr-token-input label="Recipients" placeholder="Add a recipient…" style="--lr-token-input-placeholder-color: var(--lr-color-neutral)" .value=${['Ada', 'Grace']}></lr-token-input>` };

export const BatchedPaste: Story = {
  name: 'Batched paste / delimiter commit',
  parameters: {
    docs: {
      description: {
        story:
          'Paste several comma-separated values and press Enter: the control deduplicates and commits once. A comma that you type commits the token before it at once. lr-token-add-request reports the final token plus the complete ordered added batch in detail.values.',
      },
    },
  },
  render: () => html`
    <lr-token-input
      label="Recipients"
      hint="Paste Ada,Grace,Ada,Linus and press Enter."
      @lr-token-add-request=${(event: CustomEvent<{ value: string; values: readonly string[] }>) =>
        console.log('batched lr-token-add-request', event.detail)}
    ></lr-token-input>
  `,
};
/**
 * The `size` property scales the input-wrapper's row height across six tiers, matching `lr-input`'s
 * own height ladder (`2xs`–`xl`), and automatically adjusts padding and text size to stay visually
 * balanced at each tier. The remove button's hit area keeps the shared `--lr-icon-button-size` minimum at every tier.
 */
export const Sizes: Story = {
  render: () => {
    const sizes: LyraSizeStep[] = ['2xs', 'xs', 's', 'm', 'l', 'xl'];
    return html`
      <div style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
        ${sizes.map(
          (size) => html`
            <lr-token-input
              size=${size}
              label=${`Size "${size}"`}
              placeholder="Add a token…"
              .value=${['Token A', 'Token B']}
            ></lr-token-input>
          `,
        )}
      </div>
    `;
  },
};
/**
 * `size` also accepts the Web Awesome / Shoelace spellings — `small`, `medium` and `large` render
 * exactly as `s`, `m` and `l` — and `pill` rounds the row and its token chips to a full pill.
 */
export const AliasSizesAndPill: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
      <lr-token-input size="small" label='size="small"' .value=${['Token A']}></lr-token-input>
      <lr-token-input size="medium" label='size="medium"' .value=${['Token A']}></lr-token-input>
      <lr-token-input size="large" label='size="large"' .value=${['Token A']}></lr-token-input>
      <lr-token-input pill label="pill" .value=${['Token A', 'Token B']}></lr-token-input>
    </div>
  `,
};
/**
 * `editable` turns every token into a roving tab stop that opens an inline editor on click, Enter,
 * or F2 — Enter commits and emits `lr-token-edit-request`, Escape reverts. `.delimiter=${null}` keeps
 * commas (and every other character) inside a token instead of splitting it, which is what a rule
 * like `Bash(git status:*)` needs.
 */
export const Editable: Story = {
  render: () => html`<lr-token-input
    label="Permission rules"
    hint="Click a rule to edit it in place. Enter commits, Escape reverts."
    placeholder="Add a rule…"
    editable
    .delimiter=${null}
    .value=${['Bash(git status:*)', 'Read(src/**)', 'WebFetch(domain:example.com)']}
    @lr-token-edit-request=${(event: CustomEvent<{ value: string; previousValue: string; index: number }>) =>
      console.log('lr-token-edit-request', event.detail)}
  ></lr-token-input>`,
};

/** Removing a focused token never strands DOM focus. The controlled button prevents pointer focus
 * from leaving the token first so the same repair used by an external value shrink is visible. */
export const FocusRepairAfterShrink: Story = {
  name: 'Focused-token removal and controlled shrink',
  parameters: {
    docs: {
      description: {
        story:
          'Focus a token label or remove action. Removing that token, or shrinking the controlled value while it owns focus, moves focus to the nearest surviving token; an empty list falls back to the draft input.',
      },
    },
  },
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-s);max-inline-size:24rem">
      <lr-token-input
        editable
        label="Recipients"
        .value=${['Ada', 'Grace', 'Linus']}
      ></lr-token-input>
      <button
        type="button"
        @pointerdown=${(event: PointerEvent) => event.preventDefault()}
        @click=${(event: Event) => {
          const field = (event.currentTarget as HTMLElement)
            .previousElementSibling as LyraTokenInput;
          field.value = field.value.slice(0, -1);
        }}
      >Shrink controlled value</button>
    </div>
  `,
};

/** The inline editor relays native focus/blur like the draft input. */
export const EditableLifecycleEvents: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The draft input and inline token editor relay native focus and blur events. Composing keyboard events stay with text editing; normal Enter commits an edit and Escape cancels it. Editable token labels center their text within the pointer target.',
      },
    },
  },
  render: () => {
    const report = (event: Event): void => {
      const output = (event.currentTarget as HTMLElement).nextElementSibling as HTMLOutputElement | null;
      if (output) output.textContent = `${event.type} received on lr-token-input`;
    };
    return html`
      <div style="display: grid; gap: var(--lr-space-s); max-inline-size: 24rem">
        <lr-token-input
          editable
          label="Editable recipients"
          hint="Click a recipient, then move focus away to observe the host lifecycle events."
          .value=${['Ada', 'Grace']}
          @focus=${report}
          @blur=${report}
        ></lr-token-input>
        <output aria-live="polite">No lifecycle event received yet.</output>
      </div>
    `;
  },
};

export const DisabledEditableTokens: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Own and fieldset-cascaded disablement remove every editable token label and action from keyboard focus, expose disabled semantics, and suppress hover feedback. Host focus() and click() are synchronous no-ops even in the same task that starts disablement; re-enabling restores one roving token stop.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-l); max-inline-size: 24rem;">
      <lr-token-input
        editable
        disabled
        label="Explicitly disabled rules"
        .value=${['Read(src/**)', 'WebFetch(domain:example.com)']}
      ></lr-token-input>
      <fieldset disabled>
        <legend>Disabled by fieldset</legend>
        <lr-token-input
          editable
          label="Inherited disabled rules"
          .value=${['Bash(git status:*)', 'Read(docs/**)']}
        ></lr-token-input>
      </fieldset>
    </div>
  `,
};

/** `readonly` locks the committed token list: the draft input, tokens and remove buttons stay
 *  focusable and the value still submits with the form, but typing, adding, removing and (with
 *  `editable`) editing a token are all blocked. Unlike `disabled`, it never removes anything from
 *  the tab order or from `FormData`. */
export const ReadonlyTokens: Story = {
  name: 'Readonly tokens',
  parameters: {
    docs: {
      description: {
        story:
          'The tokens, draft input and remove buttons stay focusable and the value still submits with the form, but no affordance can add, remove or edit a token.',
      },
    },
  },
  render: () => html`
    <lr-token-input
      editable
      readonly
      label="Locked rules"
      .value=${['Read(src/**)', 'Bash(git status:*)']}
    ></lr-token-input>
  `,
};

/** Edit and remove actions expose separate hover and pressed hooks while the older aggregate hover
 * hook remains the backwards-compatible fallback. */
export const IndependentPointerStates: Story = {
  name: 'Independent pointer-state themes',
  parameters: {
    docs: {
      description: {
        story:
          'Hover or press the editable token label and remove action: each surface uses its own component-scoped theme hooks.',
      },
    },
  },
  render: () => html`
    <lr-token-input
      editable
      label="Independently themed token actions"
      style="
        --lr-token-input-edit-hover-bg: var(--lr-color-success-quiet);
        --lr-token-input-edit-active-bg: var(--lr-color-success);
        --lr-token-input-remove-hover-bg: var(--lr-color-danger-quiet);
        --lr-token-input-remove-active-bg: var(--lr-color-danger);
      "
      .value=${['Editable token']}
    ></lr-token-input>
  `,
};

/** Editing-assistance attributes reach both the new-token draft and the inline token editor. */
export const EditingAssistance: Story = {
  render: () => html`
    <lr-token-input
      editable
      spellcheck="false"
      autocapitalize="off"
      autocorrect="off"
      autocomplete="off"
      inputmode="text"
      enterkeyhint="done"
      label="Exact identifiers"
      hint="Automatic spelling correction and capitalization are disabled."
      .value=${['case-sensitive-token']}
    ></lr-token-input>
  `,
};

/** The host exposes the draft input's native selection and event-silent range-editing facade. */
export const ProgrammaticDraftEditing: Story = {
  name: 'Programmatic draft editing',
  parameters: {
    docs: {
      description: {
        story:
          'Type a draft, select part of it, then press Replace selection. The public setRangeText() method edits the pending draft without emitting user events; Enter, a delimiter, or blur commits the edited result.',
      },
    },
  },
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-s);max-inline-size:24rem">
      <lr-token-input label="Recipients" placeholder="Type and select part of a draft"></lr-token-input>
      <button
        type="button"
        @pointerdown=${(event: PointerEvent) => event.preventDefault()}
        @click=${(event: Event) => {
          const field = (event.currentTarget as HTMLElement).previousElementSibling as LyraTokenInput;
          field.setRangeText('[selected]');
          field.focus();
        }}
      >Replace selection</button>
    </div>
  `,
};

/** 320px allocation with one adversarial unbroken token and editable state. */
export const Narrow: Story = {
  name: 'Narrow (320px)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-token-input
        editable
        label="Permission rules with long generated identifiers"
        hint="Every token and action remains reachable without widening the containing panel."
        .value=${[
          'Bash(git-status-with-an-intentionally-unbroken-generated-scope-identifier-that-must-stay-contained:*)',
        ]}
      ></lr-token-input>
    </div>
  `,
};

/** An explicit 40px row cap keeps inline overflow clipped and makes wrapped tokens reachable in a
 * deliberate block-axis scrollport. Focus a token and use Home/End to inspect focus scrolling. */
export const ExactHeightScrollableTokens: Story = {
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-token-input
        editable
        label="Pinned-height recipients"
        style="--lr-token-input-control-height: 40px"
        .value=${Array.from({ length: 12 }, (_, index) => `recipient-${index + 1}`)}
      ></lr-token-input>
    </div>
  `,
};

/** The value stays complete while keyboard navigation brings retained tokens into view. */
export const BoundedTokens: Story = {
  render: () => html`<lr-token-input editable label="Recipients" max-tokens-visible="8"
    hint="Use Previous and Next to reach every recipient."
    .value=${Array.from({ length: 1000 }, (_, index) => `recipient-${index}`)}></lr-token-input>`,
};

export const Appearance: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-24rem)">
      <lr-token-input appearance="outlined" label="outlined"></lr-token-input>
      <lr-token-input appearance="filled-outlined" label="filled-outlined"></lr-token-input>
      <lr-token-input appearance="filled" label="filled"></lr-token-input>
      <lr-token-input appearance="plain" label="plain"></lr-token-input>
      <lr-token-input appearance="accent" label="accent"></lr-token-input>
    </div>
  `,
};

/** `label-placement="start"` sets the label in an inline-start column, with the hint under the
 *  field; below `--lr-form-control-label-collapse-inline-size` it returns above the field. */
export const LabelPlacementStart: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem)">
      <lr-token-input label="Recipients" label-placement="start" hint="Press Enter after each name" .value=${['Ada', 'Grace']}></lr-token-input>
    </div>
  `,
};

export const LimitsAndClear: Story = {
  name: 'Limits and clear button',
  parameters: {
    docs: {
      description: {
        story:
          'max-tags blocks further commits (the draft stays, removal still works), min-tags reports rangeUnderflow, and with-clear / clearable adds a clear button.',
      },
    },
  },
  render: () => html`
    <lr-token-input
      label="Up to four labels"
      hint="Type a label and press Enter or comma."
      max-tags="4"
      min-tags="2"
      with-clear
      .value=${['alpha', 'beta']}
    ></lr-token-input>
  `,
};

/** `with-label`/`with-hint` reserve the label and hint rows for server rendering, and the `value`
 *  attribute accepts delimiter-separated text beside the JSON array form. */
export const SsrHintsAndDelimitedValue: Story = {
  name: 'with-label, with-hint and a delimited value attribute',
  render: () => html`
    <lr-token-input with-label with-hint delimiter=";" value="design; research; writing">
      <span slot="label">Skills</span>
      <span slot="hint">Separate entries with a semicolon.</span>
    </lr-token-input>
  `,
};

/** Each character of `delimiter` is a delimiter on its own: here a semicolon, a comma or a
 *  vertical bar commits the draft and splits a pasted list. */
export const DelimiterSet: Story = {
  name: 'Several single-character delimiters',
  render: () => html`
    <lr-token-input label="Tags" delimiter=";,|" hint="Separate entries with ; , or |."></lr-token-input>
  `,
};

/** The shared form-control transition and focus outline: one ancestor declaration eases the border
 *  and halo of the token row and the text field alike, and swaps the focus outline for the halo. */
export const SharedFieldTransition: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-24rem);
      --lr-form-control-transition: border-color 333ms, box-shadow 333ms;
      --lr-form-control-focus-shadow: 0 0 0 3px var(--lr-color-brand-quiet);
      --lr-form-control-focus-outline: 0 solid transparent">
      <lr-token-input label="Recipients" .value=${['Ada', 'Grace']}></lr-token-input>
      <lr-input label="Subject"></lr-input>
    </div>
  `,
};
