import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-style-panel.js';

const meta: Meta = {
  title: 'Utility/Style Panel',
  component: 'lr-style-panel',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Ready-made appearance controls bound to `setLyraStyle()`: colour mode, look, surface, glass opacity, density, accent and reset. Every change is persisted and applied to the whole page, and the panel follows changes made elsewhere.',
      },
    },
  },
};

export default meta;

export const Default: StoryObj = {
  render: () => html`<lr-style-panel style="max-inline-size: 24rem;"></lr-style-panel>`,
};

export const SelectedAxes: StoryObj = {
  name: 'axes="mode accent" without reset',
  parameters: {
    docs: {
      description: {
        story: '`axes` picks which controls render and in what order; `without-reset` drops the reset button.',
      },
    },
  },
  render: () => html`<lr-style-panel axes="mode accent" without-reset style="max-inline-size: 24rem;"></lr-style-panel>`,
};

export const Columns: StoryObj = {
  name: 'Two columns that collapse when narrow',
  parameters: {
    docs: {
      description: {
        story: '`--lr-style-panel-columns: 2` lays the controls out in two columns; the accent row and reset span both. Below twice `--lr-style-panel-column-min-inline-size` (default `12rem`) plus the gap, the panel returns to one column. The second panel sits in a 20rem allocation.',
      },
    },
  },
  render: () => html`
    <lr-style-panel style="--lr-style-panel-columns: 2; max-inline-size: 40rem;"></lr-style-panel>
    <lr-style-panel style="--lr-style-panel-columns: 2; max-inline-size: 20rem; margin-block-start: 2rem;"></lr-style-panel>
  `,
};

export const Topbar: StoryObj = {
  render: () => html`<lr-style-panel layout="launcher"></lr-style-panel>`,
};

export const AccentAndModeLauncher: StoryObj = {
  name: 'Launcher with accent and mode only',
  parameters: {
    docs: {
      description: {
        story: 'With only `accent` and `mode`, the launcher shows the accent popover and the light/dark toggle without a design dialog.',
      },
    },
  },
  render: () => html`<lr-style-panel layout="launcher" axes="accent mode" without-language></lr-style-panel>`,
};

export const LanguageChange: StoryObj = {
  name: 'Apply the picked language to the page',
  parameters: {
    docs: {
      description: {
        story: 'The built-in language picker reports a choice as `lr-locale-change`; its detail carries the writing direction for the document.',
      },
    },
  },
  // An application sets these on its document element; the story scopes them to its own wrapper.
  render: () => html`<div><lr-style-panel layout="launcher" axes="accent mode"
    @lr-locale-change=${(event: CustomEvent<{ value: string; direction: 'ltr' | 'rtl' }>) => {
      const page = (event.currentTarget as HTMLElement).parentElement!;
      page.lang = event.detail.value;
      page.dir = event.detail.direction;
    }}></lr-style-panel></div>`,
};

export const ExtendedAxes: StoryObj = {
  render: () => html`
    <lr-style-panel
      axes="contrast motion shape elevation typography chart-palette accent custom-accent"
      style="max-inline-size: 24rem"
    ></lr-style-panel>
  `,
};

export const ExtendedLauncher: StoryObj = {
  render: () => html`
    <lr-style-panel layout="launcher" axes="mode accent custom-accent typography chart-palette"></lr-style-panel>
  `,
};

export const DesignActions: StoryObj = {
  name: 'Application actions in the design dialog',
  parameters: {
    docs: {
      description: {
        story: '`slot="design-actions"` adds application actions at the end of the design dialog, after the reset button. The dialog builds its controls when it first opens.',
      },
    },
  },
  render: () => html`
    <lr-style-panel layout="launcher" axes="mode accent look surface density">
      <lr-button slot="design-actions" size="small">Export preset</lr-button>
      <lr-button slot="design-actions" size="small">Import preset</lr-button>
    </lr-style-panel>
  `,
};

export const LauncherColumns: StoryObj = {
  name: 'Design dialog in two columns',
  parameters: {
    docs: {
      description: {
        story: 'The column tokens also lay out the launcher\'s design dialog. `--lr-style-panel-dialog-max-inline-size` raises the dialog\'s 20rem default cap so two 12rem columns fit; the reset button and the design actions span both.',
      },
    },
  },
  render: () => html`
    <lr-style-panel layout="launcher" axes="mode accent look surface density"
      style="--lr-style-panel-columns: 2; --lr-style-panel-dialog-max-inline-size: 30rem;">
      <lr-button slot="design-actions" size="small">Export preset</lr-button>
    </lr-style-panel>
  `,
};

export const SingleLanguageLauncher: StoryObj = {
  render: () => html`
    <lr-style-panel layout="launcher" axes="accent mode" without-reset without-language>
      <lr-button slot="end">Account</lr-button>
    </lr-style-panel>
  `,
};

export const GlassOpacityProfile: StoryObj = {
  beforeEach: async () => {
    const { startLyraStyle } = await import('../../../theme/theme.js');
    startLyraStyle({ storageKey: 'example-glass-profile', defaults: { surfaceOpacity: 0.72 } });
    return () => { startLyraStyle(); };
  },
  render: () => html`<lr-style-panel axes="surface surface-opacity"></lr-style-panel>`,
};

export const FailedPickRetry: StoryObj = {
  name: 'Retry or discard a failed stylesheet pick',
  parameters: {
    docs: {
      description: {
        story: 'A host keeps one Retry control per failed axis: it adds one on `lr-style-error` and removes it on `lr-style-error-clear`, which fires when the user picks that axis again (re-picking the current choice included), on reset and on `discardFailed()`. Without an optional-sheet loader every pick applies, so this story shows only the wiring.',
      },
    },
  },
  render: () => {
    type Panel = HTMLElement & { retry(axis?: string): void; discardFailed(axis?: string): void };
    const host = (event: Event) => (event.currentTarget as HTMLElement).parentElement!;
    const add = (event: CustomEvent<{ axis: string }>) => {
      const panel = event.currentTarget as Panel;
      const actions = host(event).querySelector('.failed-picks')!;
      if (actions.querySelector(`[data-axis="${event.detail.axis}"]`)) return;
      const retry = document.createElement('lr-button');
      retry.dataset.axis = event.detail.axis;
      retry.textContent = `Retry ${event.detail.axis}`;
      retry.addEventListener('click', () => panel.retry(event.detail.axis));
      actions.append(retry);
    };
    const remove = (event: CustomEvent<{ axes: readonly string[] }>) => {
      for (const axis of event.detail.axes) host(event).querySelector(`.failed-picks [data-axis="${axis}"]`)?.remove();
    };
    return html`<div>
      <lr-style-panel axes="look surface density accent" style="max-inline-size: 24rem;"
        @lr-style-error=${add} @lr-style-error-clear=${remove}></lr-style-panel>
      <div class="failed-picks" role="group" aria-label="Failed picks"></div>
    </div>`;
  },
};

/** An application button, here in place of an overflow menu trigger, opens the accent popover of a hidden launcher. */
export const AccentPickerAtAnotherTrigger: StoryObj = {
  render: () => html`<div>
    <button
      type="button"
      aria-haspopup="dialog"
      @click=${(event: Event) => {
        const button = event.currentTarget as HTMLElement;
        void (button.nextElementSibling as HTMLElement & { openAccentPicker(anchor?: HTMLElement): Promise<boolean> })
          .openAccentPicker(button);
      }}
    >Accent colour</button>
    <lr-style-panel layout="launcher" axes="accent mode" accent-glow style="display: none"></lr-style-panel>
  </div>`,
};
