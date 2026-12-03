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

export const Topbar: StoryObj = {
  render: () => html`<lr-style-panel layout="launcher"></lr-style-panel>`,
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
