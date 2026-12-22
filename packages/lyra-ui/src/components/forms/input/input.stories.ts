import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { LyraInput } from '../../lr-input.js';
import '../../lr-input.js';
import '../../lr-button.js';

const meta: Meta = {
  title: 'Input',
  component: 'lr-input',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A single-line plain-text input primitive -- the `lr-*` equivalent of a plain `wa-input`.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-input label="Name" placeholder="Ada Lovelace"></lr-input>`,
};

/** The show/hide-password button is opt-in: add `password-toggle` to render it. */
export const Password: Story = {
  render: () => html`<lr-input type="password" password-toggle label="Password"></lr-input>`,
};

export const Email: Story = {
  render: () => html`<lr-input type="email" label="Email" required></lr-input>`,
};

/**
 * `match` (by id) pairs a confirm field with the field it must agree with; `autocomplete=
 * "new-password"` on both is the platform contract for a set/change/reset flow (never a bare
 * `password`, and never `current-password`, which is for signing in with an existing one).
 */
export const NewPasswordConfirmation: Story = {
  name: 'match: new-password confirmation',
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-s); max-inline-size:24rem">
      <lr-input
        type="password"
        id="new-password"
        label="New password"
        password-toggle
        autocomplete="new-password"
        minlength="12"
        required
      ></lr-input>
      <lr-input
        type="password"
        label="Confirm password"
        password-toggle
        autocomplete="new-password"
        match="new-password"
        required
      ></lr-input>
    </div>
  `,
};

/** Remaining mapped native input types keep the browser's editing and validation semantics. */
export const NativeTypes: Story = {
  render: () => html`
    <div style="display:grid; gap:0.75rem; max-inline-size:24rem">
      <lr-input type="date" label="Date"></lr-input>
      <lr-input type="datetime-local" label="Local date and time"></lr-input>
      <lr-input type="tel" label="Telephone"></lr-input>
      <lr-input type="url" label="URL"></lr-input>
    </div>
  `,
};

/** Chromium/WebKit expose the browser-native time-picker indicator as a stylable pseudo-element;
 * its hover and focus-visible affordances use component-local theme hooks and disappear while the
 * native input is disabled. */
export const NativeTimePickerIndicator: Story = {
  name: 'Native time-picker indicator states',
  render: () => html`
    <lr-input
      type="time"
      label="Start time"
      style="
        --lr-input-time-picker-hover-bg: var(--lr-color-success-quiet);
        --lr-input-time-picker-active-bg: var(--lr-color-success);
        --lr-input-time-picker-focus-bg: var(--lr-color-warning-quiet);
        --lr-input-time-picker-focus-ring: var(--lr-color-warning);
      "
    ></lr-input>
  `,
};

/**
 * `autocorrect` always reads as boolean while accepting Web Awesome's boolean writes and
 * Shoelace's `'off'`/`'on'` writes.
 */
export const AutocorrectPropertyWrites: Story = {
  render: () => {
    const write = (event: Event, value: boolean | 'off' | 'on') => {
      const root = (event.currentTarget as HTMLElement).closest('[data-autocorrect-story]')!;
      const input = root.querySelector('lr-input') as LyraInput;
      input.autocorrect = value;
      const output = root.querySelector('output')!;
      output.textContent = `autocorrect reads ${String(input.autocorrect)}`;
    };

    return html`
      <div
        data-autocorrect-story
        style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-20rem);"
      >
        <lr-input label="Editing assistance"></lr-input>
        <div style="display: flex; gap: var(--lr-space-xs); flex-wrap: wrap;">
          <button type="button" @click=${(event: Event) => write(event, false)}>Write false</button>
          <button type="button" @click=${(event: Event) => write(event, 'off')}>Write "off"</button>
          <button type="button" @click=${(event: Event) => write(event, 'on')}>Write "on"</button>
        </div>
        <output aria-live="polite">autocorrect reads true</output>
      </div>
    `;
  },
};

export const NumericType: Story = {
  name: 'type="number"',
  render: () => html`<lr-input type="number" label="Quantity" min="1" max="10" step="1" value="1"></lr-input>`,
};

export const ValidationMessage: Story = {
  render: () => {
    const showError = (event: Event) => {
      const field = event.currentTarget as LyraInput;
      field.errorText = field.validationMessage;
    };
    return html`
      <lr-input type="email" label="Email" required @blur=${showError} @lr-input=${showError}></lr-input>
      <lr-input label="Booking code" pattern="[A-Z]{3}" title="Three capital letters"
        @blur=${showError} @lr-input=${showError}></lr-input>
      <lr-input type="number" label="Quantity" min="2" max="12" step="2"
        @blur=${showError} @lr-input=${showError}></lr-input>
    `;
  },
};

/** Mirrored constructors expose callable validators for tooling that inspects intrinsic validity. */
export const StaticValidators: Story = {
  render: () => {
    const inspect = async (event: Event) => {
      const root = (event.currentTarget as HTMLElement).closest('[data-static-validator-story]')!;
      const input = root.querySelector('lr-input') as LyraInput;
      const output = root.querySelector('output')!;
      await input.updateComplete;
      const result = LyraInput.validators[0]!.checkValidity(input);
      output.textContent = result.isValid
        ? 'The static validator reports valid.'
        : `The static validator reports: ${result.invalidKeys.join(', ')}.`;
    };

    return html`
      <div data-static-validator-story style="display:grid; gap:var(--lr-space-s); max-inline-size:24rem">
        <lr-input required label="Project name"></lr-input>
        <button type="button" @click=${inspect}>Inspect static validator</button>
        <output aria-live="polite">Choose Inspect static validator.</output>
      </div>
    `;
  },
};

export const CompactGridRow: Story = {
  name: 'Compact grid row (aria-label only)',
  render: () => html`<lr-input aria-label="Search" placeholder="Search..."></lr-input>`,
};

export const ClearableWithAdornments: Story = {
  render: () => html`
    <lr-input type="search" clearable value="workflow" aria-label="Search workflows">
      <span slot="start" aria-hidden="true">⌕</span>
      <kbd slot="end">⌘K</kbd>
    </lr-input>
  `,
};

/**
 * `debounce` coalesces rapid keystrokes into one `lr-input-settled` after the pause, while
 * `input`/`lr-input` keep firing on every keystroke. A blur or Enter flushes a pending debounce
 * immediately, and a programmatic `value` write that changes the value cancels it with no stray
 * settle -- a same-value write (the controlled-input pattern) leaves it pending.
 */
export const Debounce: Story = {
  render: () => {
    const onSettled = (event: Event) => {
      const root = (event.currentTarget as HTMLElement).closest('[data-debounce-story]')!;
      root.querySelector('output')!.textContent =
        `lr-input-settled: ${(event as CustomEvent<{ value: string }>).detail.value}`;
    };
    return html`
      <div data-debounce-story style="display:grid; gap:0.5rem; max-inline-size:20rem">
        <lr-input
          type="search"
          clearable
          debounce="300"
          label="Search"
          placeholder="Type to filter…"
          @lr-input-settled=${onSettled}
        ></lr-input>
        <output>lr-input-settled: (none yet)</output>
      </div>
    `;
  },
};

/**
 * `size` walks the library's one form-control ladder. Every tier matches both its canonical step
 * and Web Awesome's/Shoelace's name for it, so migrating markup that says `size="small"` renders
 * exactly what `size="s"` renders. The same ladder backs `<lr-button>`, `<lr-select>` and
 * `<lr-textarea>`, so same-tier controls are the same height in a toolbar row.
 */
export const Sizes: Story = {
  render: () => html`
    <div style="display: grid; gap: 0.75rem; max-inline-size: 24rem">
      ${['2xs', 'xs', 's', 'm', 'l', 'xl'].map(
        (size) => html`<lr-input size=${size} label=${size} placeholder="Name"></lr-input>`,
      )}
    </div>
  `,
};

/** Compact action-bearing rows grow to the shared hit floor; large tiers keep their ladder height. */
export const ActionBearingSizes: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-24rem)">
      ${['2xs', 'xs', 's', 'm', 'l', 'xl'].map(
        (size) => html`<lr-input size=${size} clearable value="content" label=${size}></lr-input>`,
      )}
    </div>
  `,
};

/** The `small`/`medium`/`large` spellings render exactly what `s`/`m`/`l` render. */
export const SizeSpellings: Story = {
  name: 'Both size spellings',
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
      <lr-input size="s" aria-label="s" placeholder='size="s"'></lr-input>
      <lr-input size="small" aria-label="small" placeholder='size="small"'></lr-input>
      <lr-button size="s">size="s"</lr-button>
      <lr-button size="small">size="small"</lr-button>
    </div>
  `,
};

/** `appearance` swaps the control row's fill and border; `pill` rounds it to a full pill. */
export const Appearance: Story = {
  render: () => html`
    <div style="display: grid; gap: 0.75rem; max-inline-size: 20rem">
      <lr-input appearance="outlined" label="outlined (default)"></lr-input>
      <lr-input appearance="filled-outlined" label="filled-outlined"></lr-input>
      <lr-input appearance="filled" label="filled"></lr-input>
      <lr-input appearance="plain" label="plain"></lr-input>
      <lr-input appearance="accent" label="accent"></lr-input>
      <lr-input pill label="pill" placeholder="Rounded ends"></lr-input>
    </div>
  `,
};

/** Shoelace aliases converge on the same state/slots as Lyra's canonical spellings. */
export const ShoelaceAliases: Story = {
  render: () => html`
    <lr-input filled help-text="Rendered through help-text" no-spin-buttons type="number" label="Quantity">
      <span slot="prefix" aria-hidden="true">#</span>
      <span slot="suffix">units</span>
    </lr-input>
  `,
};

/** `without-spin-buttons` suppresses the browser's own increment/decrement controls. */
export const WithoutSpinButtons: Story = {
  name: 'type="number" without-spin-buttons',
  render: () => html`
    <lr-input type="number" without-spin-buttons label="Quantity" min="0" max="10" value="3"></lr-input>
  `,
};

/** Enter submits the ancestor form, exactly as it would in a native `<input>`. */
export const ImplicitSubmission: Story = {
  render: () => html`
    <form @submit=${(event: Event) => event.preventDefault()}>
      <lr-input name="q" label="Search" hint="Press Enter to submit" required></lr-input>
    </form>
  `,
};

export const Disabled: Story = {
  render: () => html`<lr-input label="Name" value="Ada Lovelace" disabled></lr-input>`,
};

/** Ancestor theme values override size, appearance, and pill fallbacks. */
export const AncestorTheme: Story = {
  render: () => html`
    <div
      style="
        --lr-input-control-min-height: var(--lr-size-3rem);
        --lr-input-padding-block: var(--lr-space-s);
        --lr-input-padding-inline: var(--lr-space-l);
        --lr-input-font-size: var(--lr-font-size-lg);
        --lr-input-gap: var(--lr-space-m);
        --lr-input-radius: var(--lr-radius-xs);
        --lr-input-fill: var(--lr-color-brand-quiet);
        --lr-input-border-color: var(--lr-color-brand);
        --lr-input-focus-border-color: var(--lr-color-danger);
        --lr-input-action-color: var(--lr-color-brand);
        --lr-input-action-hover-color: var(--lr-color-danger);
        --lr-input-action-active-bg: var(--lr-color-danger-quiet);
      "
    >
      <lr-input size="xs" appearance="filled" pill clearable autofocus label="Inherited theme" value="Theme wrapper"></lr-input>
    </div>
  `,
};

/** Exact 320px RTL allocation with long label, support text, adornments, and a clear action. */
export const NarrowRightToLeft: Story = {
  name: 'Narrow RTL (320px)',
  render: () => html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%">
      <lr-input
        clearable
        value="content"
        label="InternationalizedUnbrokenFieldLabelThatMustRemainInsideTheAllocation"
        hint="Supporting copy wraps within the same narrow allocation."
      >
        <span slot="start">VeryLongLeadingAdornment</span>
        <span slot="end">VeryLongTrailingAdornment</span>
      </lr-input>
    </div>
  `,
};

export const PendingStepConstraints: StoryObj = {
  parameters: { docs: { description: { story: 'Native stepping uses newly assigned constraints immediately and remains silent for programmatic edits.' } } },
  render: () => html`
    <div>
      <lr-input type="number" label="Quantity" value="6"></lr-input>
      <button type="button" @click=${(event: Event) => {
        const input = (event.currentTarget as HTMLElement).parentElement!.querySelector('lr-input')!;
        input.step = 3;
        input.stepUp();
      }}>Increase by three</button>
    </div>
  `,
};

/** `--lr-input-font-family` restyles only the field text; the label keeps the host font. */
export const FontFamily: Story = {
  render: () => html`<lr-input label="API key" value="sk-0123-abcd"
    style="--lr-input-font-family: var(--lr-font-mono)"></lr-input>`,
};

export const LabelPlacementStart: Story = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem)">
      <lr-input label="Reference" label-placement="start" hint="As printed on the parcel"></lr-input>
      <lr-input label="Weight" type="number" label-placement="start"></lr-input>
    </div>
  `,
};

/** `--lr-form-control-label-inline-size: auto` sizes the start column to each label's text, and one
 *  `--lr-form-control-label-gap` spaces both the column and a label above the field. */
export const LabelColumnAndGap: Story = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem);--lr-form-control-label-gap:var(--lr-space-s)">
      <lr-input label="Reference" label-placement="start" style="--lr-form-control-label-inline-size: auto"></lr-input>
      <lr-input label="Delivery instructions" label-placement="start" style="--lr-form-control-label-inline-size: auto"></lr-input>
      <lr-input label="Above the field"></lr-input>
    </div>
  `,
};

export const ScopedControlTextSize: Story = {
  render: () => html`<section style="--lr-theme-form-control-font-size:1.125rem">
    <lr-input label="Search"></lr-input>
    <lr-button>Find</lr-button>
    <lr-button size="s">Reset</lr-button>
  </section>`,
};

export const VetoCommit: Story = {
  render: () => html`<lr-input type="number" label="Lower bound (at most 10)" value="4"
    @lr-change-request=${(event: CustomEvent<{ value: string }>) => {
      if (event.detail.value === '' || Number(event.detail.value) > 10) event.preventDefault();
    }}></lr-input>`,
};

export const TouchKeypad: Story = {
  render: () => html`<lr-input keypad label="Tax ID" name="tax-id" value="RO" autocapitalize="characters"
    spellcheck="false" maxlength="12"></lr-input>`,
};

export const TouchKeypadStaged: Story = {
  render: () => html`<lr-input keypad keypad-commit="staged" label="Account code" name="account-code" value="RO"
    clearable maxlength="12"></lr-input>`,
};

/** An external description: a host `aria-describedby` IDREF in the same root, or host
 *  `ariaDescribedByElements` (where supported) for guidance an IDREF cannot reach. Either is
 *  announced ahead of the field's own hint. */
export const ExternalDescription: Story = {
  render: () => html`<div>
    <p id="password-policy">Use at least 12 characters, including a number.</p>
    <lr-input type="password" label="New password" hint="Shown to you only." aria-describedby="password-policy"></lr-input>
    <lr-input type="password" label="Repeat password" ${ref((field?: Element) => {
      const policy = field?.parentNode?.querySelector('#password-policy');
      if (field && policy && 'ariaDescribedByElements' in field) (field as Element & { ariaDescribedByElements: Element[] }).ariaDescribedByElements = [policy];
    })}></lr-input>
  </div>`,
};
