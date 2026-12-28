import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-video.js';

const VIDEO_SRC = 'fixtures/sample-video.mp4';
const POSTER =
  'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 960 540%22%3E%3Crect width=%22960%22 height=%22540%22 fill=%22%231a2438%22/%3E%3Ccircle cx=%22480%22 cy=%22270%22 r=%22110%22 fill=%22%235b8def%22/%3E%3Cpath d=%22M450 205v130l105-65z%22 fill=%22white%22/%3E%3C/svg%3E';
const NARROW_CAPTION_TRACK =
  'data:text/vtt,WEBVTT%0A%0A00%3A00.000%20--%3E%2000%3A02.000%0AA%20narrow%20caption%20line%0Awith%20a%20second%20line';

const meta: Meta = {
  title: 'Media/Video',
  component: 'lr-video',
  tags: ['autodocs', 'experimental'],
  parameters: {
    docs: {
      description: {
        component:
          'An unavailable progress control and its visible timeline track retain resting paint on hover and press; enabled controls retain feedback. Experimental inline native video with none, standard, and full custom-control presets. Safe light-DOM sources and tracks are cloned into the private media element; full controls add playback rate and owner-realm capability-gated picture in picture. `getState()` returns a `LyraVideoState` snapshot. Poster and control-bar play actions are mutually exclusive, and all strong-overlay text defaults to the semantic `--lr-color-on-strong-overlay` foreground. The poster play glyph pairs surface text with its surface background unless `--controls-color` is set. Play-control focus transitions relay exactly one native `FocusEvent`.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Standard: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'While the poster is visible, only its play button is exposed; the duplicate control-bar play toggle remains hidden until playback starts.',
      },
    },
  },
  render: () => html`
    <lr-video src=${VIDEO_SRC} poster=${POSTER} title="Lyra video demo"></lr-video>
  `,
};

export const BoundedPlayer: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The player fits between the stage insets and takes its ratio from the clip. The button assigns the source and calls play() in the same task.',
      },
    },
  },
  render: () => html`
    <div>
      <div style="position: relative; block-size: var(--lr-size-12rem);">
        <lr-video style="position: absolute; inset: var(--lr-space-s) 0 var(--lr-space-l);"
          aspect-ratio="auto" fit="contain" controls="full" title="Lyra video demo"></lr-video>
      </div>
      <button type="button" @click=${(event: Event) => {
        const button = event.currentTarget as HTMLButtonElement;
        const player = button.parentElement?.querySelector('lr-video');
        const status = button.parentElement?.querySelector('[role="status"]');
        if (!player || !status) return;
        status.textContent = '';
        player.src = VIDEO_SRC;
        void player.play().catch(() => { status.textContent = 'Playback could not start.'; });
      }}>Load and play clip</button>
      <p role="status"></p>
    </div>
  `,
};

export const FullControls: Story = {
  render: () => html`
    <lr-video controls="full" src=${VIDEO_SRC} poster=${POSTER} title="Full controls">
      <track src=${NARROW_CAPTION_TRACK} kind="captions" srclang="en" label="English" default>
    </lr-video>
  `,
};

export const ControlsNone: Story = {
  render: () => html`
    <lr-video controls="none" src=${VIDEO_SRC} poster=${POSTER} title="No custom controls"></lr-video>
  `,
};

export const DeclarativeSources: Story = {
  render: () => html`
    <lr-video poster=${POSTER} title="Declarative source">
      <source src=${VIDEO_SRC} type="video/mp4">
    </lr-video>
  `,
};

/** A source with no allowlisted URL shows the localized failure notice and fires `error`. */
export const RejectedSource: Story = {
  render: () => html`
    <lr-video src="file:///not-allowed.mp4" title="Rejected source"></lr-video>
  `,
};

export const Narrow320: Story = {
  render: () => html`
    <div style="inline-size: var(--lr-size-20rem)">
      <lr-video
        controls="full"
        src=${VIDEO_SRC}
        poster=${POSTER}
        title="A long video title at a narrow 320 pixel allocation"
      >
        <track src=${NARROW_CAPTION_TRACK} kind="captions" srclang="en" label="English" default>
      </lr-video>
    </div>
  `,
  play: async ({ canvasElement }) => {
    const video = canvasElement.querySelector('lr-video') as HTMLElement & {
      getVideoElement(): HTMLVideoElement | undefined;
      updateComplete: Promise<unknown>;
    };
    await video.updateComplete;
    const native = video.getVideoElement()!;
    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
    };
    Object.assign(track, {
      kind: 'captions',
      label: 'English',
      language: 'en',
      mode: 'showing',
      activeCues: [{ text: 'A narrow caption line\nwith a second line' }],
    });
    Object.defineProperty(native, 'textTracks', {
      configurable: true,
      value: { 0: track, length: 1 },
    });
    native.dispatchEvent(new Event('loadedmetadata'));
    track.dispatchEvent(new Event('cuechange'));
    await video.updateComplete;
  },
};

export const RightToLeft: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The surrounding controls follow RTL, while the elapsed-media axis remains physically left-to-right: ArrowRight advances and ArrowLeft rewinds the native timeline.',
      },
    },
  },
  render: () => html`
    <div dir="rtl">
      <lr-video src=${VIDEO_SRC} poster=${POSTER} title="عرض فيديو"></lr-video>
    </div>
  `,
};

export const CustomControlTheme: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-video-controls-color` wins over the legacy `--controls-color`, which this example sets. Without either, overlay controls, title, captions, and selectors use the theme-wide semantic on-strong-overlay foreground, while the poster button and glyph use surface text in both light and dark themes.',
      },
    },
  },
  render: () => html`
    <lr-video
      controls="full"
      style="--controls-background: color-mix(in oklab, var(--lr-color-brand), transparent 25%); --controls-color: var(--lr-color-on-brand); --poster-play-button-background: var(--lr-color-brand); --lr-video-poster-play-button-hover-bg: var(--lr-color-success); --lr-video-poster-play-button-hover-border-color: var(--lr-color-success);"
      src=${VIDEO_SRC}
      poster=${POSTER}
      title="Custom control hooks"
    >
      <track src=${NARROW_CAPTION_TRACK} kind="captions" srclang="en" label="English" default>
    </lr-video>
  `,
};

export const SafeIconOverrides: Story = {
  name: 'Interactive icon overrides stay decorative',
  parameters: {
    docs: {
      description: {
        story:
          'Icon slots are decorative glyph layers beside the real native controls. Even accidentally interactive assigned markup such as these links is inert, accessibility-hidden, pointer-transparent, and never nested inside the named button; the video control remains the only focus and click target.',
      },
    },
  },
  render: () => html`
    <lr-video src=${VIDEO_SRC} poster=${POSTER} title="Decorative icon slot safety">
      <a slot="poster-icon" href="#unexpected-poster-action" style="color: inherit; text-decoration: none;">▶</a>
      <a slot="play-icon" href="#unexpected-play-action" style="color: inherit; text-decoration: none;">▶</a>
      <a slot="pause-icon" href="#unexpected-pause-action" style="color: inherit; text-decoration: none;">Ⅱ</a>
      <a slot="volume-icon" href="#unexpected-volume-action" style="color: inherit; text-decoration: none;">◖</a>
      <a slot="mute-icon" href="#unexpected-mute-action" style="color: inherit; text-decoration: none;">×</a>
      <a slot="fullscreen-icon" href="#unexpected-fullscreen-action" style="color: inherit; text-decoration: none;">⛶</a>
      <a slot="exit-fullscreen-icon" href="#unexpected-exit-action" style="color: inherit; text-decoration: none;">⊡</a>
    </lr-video>
  `,
};

/** The same native video supplies playback, captions, fullscreen and picture in picture. */
export const Panorama: Story = {
  parameters: { docs: { description: { story: 'Projection demonstration using the existing video fixture. Replace it with a 2:1 equirectangular video for panoramic content. Switching the renderer retains the native player and its playback settings.' } } },
  render: () => html`<lr-video src=${VIDEO_SRC} title="Panorama video demonstration" controls="full" projection="equirectangular" engine="webgl" .hotspots=${[
    { id: 'front', yaw: 0, pitch: 0, label: 'Front' },
    { id: 'back', yaw: Math.PI, pitch: 0, label: 'Back' },
  ]}></lr-video>`,
};

export const CustomAspectRatio: StoryObj = {
  render: () => html`<lr-video style="--aspect-ratio: 4 / 3; max-inline-size: 28rem"></lr-video>`,
};
