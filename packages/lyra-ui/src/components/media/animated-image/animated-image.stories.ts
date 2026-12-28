import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-animated-image.js';

const meta: Meta = {
  title: 'AnimatedImage',
  component: 'lr-animated-image',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Displays an animated GIF/APNG/WebP with a play/pause control. Defaults to a frozen first frame, both at rest and automatically under `prefers-reduced-motion: reduce` -- set `ignore-reduced-motion` to opt a specific instance back into ignoring that OS-level preference. The control relays one native `FocusEvent` for `focus`/`blur`.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

// Drawn for this page, so that the documentation loads nothing from another site.
const SAMPLE_GIF = 'data:image/gif;base64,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';
const BROKEN_SRC = './does-not-exist-lr-animated-image.gif';

export const Default: Story = {
  render: () => html`
    <lr-animated-image
      src=${SAMPLE_GIF}
      alt="A Newton's cradle swinging"
      style="max-inline-size: 20rem;"
    ></lr-animated-image>
  `,
};

export const AutoPlaying: Story = {
  name: 'play attribute set initially',
  render: () => html`
    <lr-animated-image
      play
      src=${SAMPLE_GIF}
      alt="A Newton's cradle swinging"
      style="max-inline-size: 20rem;"
    ></lr-animated-image>
  `,
};

export const UpstreamSizingHooks: Story = {
  name: 'Upstream control sizing hooks',
  render: () => html`
    <lr-animated-image
      src=${SAMPLE_GIF}
      alt="A Newton's cradle swinging"
      style="max-inline-size:20rem;--control-box-size:var(--lr-size-3rem);--icon-size:var(--lr-font-size-lg)"
    ></lr-animated-image>
  `,
};

export const IgnoreReducedMotionOverride: Story = {
  name: 'ignore-reduced-motion',
  parameters: {
    docs: {
      description: {
        story:
          'By default, an OS-level `prefers-reduced-motion: reduce` preference keeps this component frozen and disables the play button even if `play` is set. Setting `ignore-reduced-motion` is a deliberate, page-author-level override that lets `play` take effect regardless -- it never appears as an end-user-facing control.',
      },
    },
  },
  render: () => html`
    <lr-animated-image
      play
      ignore-reduced-motion
      src=${SAMPLE_GIF}
      alt="A Newton's cradle swinging"
      style="max-inline-size: 20rem;"
    ></lr-animated-image>
  `,
};

export const AccessibleLabelOverride: Story = {
  name: 'Accessible action-name override',
  render: () => html`
    <lr-animated-image
      aria-label="Toggle the hero animation"
      src=${SAMPLE_GIF}
      alt="A Newton's cradle swinging"
      style="max-inline-size: 20rem;"
    ></lr-animated-image>
  `,
};

export const CustomIcons: Story = {
  name: 'Custom play/pause icons via slots',
  parameters: {
    docs: {
      description: {
        story:
          'The icon slots are decorative visual overrides. They render in an inert, pointer-transparent layer over the named play/pause button, so use an SVG or glyph rather than a second interactive control.',
      },
    },
  },
  render: () => html`
    <lr-animated-image src=${SAMPLE_GIF} alt="A Newton's cradle swinging" style="max-inline-size: 20rem;">
      <span slot="play-icon">▶</span>
      <span slot="pause-icon">⏸</span>
    </lr-animated-image>
  `,
};

export const LoadFailure: Story = {
  name: 'lr-error -- broken src',
  render: () => html`<lr-animated-image src=${BROKEN_SRC} alt="A missing animation"></lr-animated-image>`,
};

export const RightToLeft: Story = {
  name: 'Right-to-left',
  parameters: {
    docs: {
      description: {
        story:
          'Under `dir="rtl"`, `[part="control-box"]` uses logical inset properties, so it mirrors to the top-start (visually top-left) corner with zero JS.',
      },
    },
  },
  render: () => html`
    <lr-animated-image
      dir="rtl"
      src=${SAMPLE_GIF}
      alt="صورة متحركة"
      style="max-inline-size: 20rem;"
    ></lr-animated-image>
  `,
};

export const NarrowAllocation: Story = {
  name: 'Narrow allocation (320px)',
  parameters: {
    docs: {
      description: {
        story: 'At a 320px allocation, the media and its overlay control-box stay within bounds with no overflow.',
      },
    },
  },
  render: () => html`
    <lr-animated-image
      src=${SAMPLE_GIF}
      alt="A Newton's cradle swinging"
      style="inline-size: 320px; max-inline-size: 100%;"
    ></lr-animated-image>
  `,
};
