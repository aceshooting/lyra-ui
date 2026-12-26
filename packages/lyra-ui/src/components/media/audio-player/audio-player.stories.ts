import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-audio-player.js';
import type { LyraAudioPlayerItem } from '../../lr-audio-player.js';

const SAMPLE_PLAYLIST: readonly LyraAudioPlayerItem[] = [
  {
    id: 'ch-1',
    src: '/audio/chapter-1.mp3',
    title: 'Chapter 1: Opening Signal',
    artist: 'Lyra Audio Press',
    album: 'Foundations of Design',
    duration: 245,
    downloadUrl: '/audio/chapter-1.mp3',
  },
  {
    id: 'ch-2',
    src: '/audio/chapter-2.mp3',
    title: 'Chapter 2: Building Accessible Controls That Scale Across Every Device',
    artist: 'Lyra Audio Press',
    album: 'Foundations of Design',
    duration: 512,
    downloadUrl: '/audio/chapter-2.mp3',
  },
  {
    id: 'ch-3',
    src: '/audio/chapter-3.mp3',
    title: 'Chapter 3: Continuous Playback & Offline Resilience',
    artist: 'Lyra Audio Press',
    album: 'Foundations of Design',
    duration: 389,
  },
];

const meta: Meta = {
  title: 'Media & Files/Audio Player',
  component: 'lr-audio-player',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Peer-free accessible audio player with custom Lyra controls, configurable skip intervals, playback speed selection, playlist navigation with synchronous ended auto-advance, and a compact docked bar mode.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <div style="max-inline-size: 36rem;">
      <lr-audio-player
        src="/audio/episode-42.mp3"
        heading="Episode 42: Designing Quiet Interfaces"
        subtitle="The Systems Podcast"
        with-download
        with-close
      ></lr-audio-player>
    </div>
  `,
};

export const Playlist: Story = {
  render: () => html`
    <div style="max-inline-size: 38rem;">
      <lr-audio-player
        .items=${SAMPLE_PLAYLIST}
        repeat="all"
        with-download
      ></lr-audio-player>
    </div>
  `,
};

export const CompactDockedBar: Story = {
  name: 'Compact docked bar',
  render: () => html`
    <div style="max-inline-size: 44rem;">
      <lr-audio-player
        compact
        .items=${SAMPLE_PLAYLIST}
        with-download
        with-close
      ></lr-audio-player>
    </div>
  `,
};

export const Narrow320px: Story = {
  name: 'Narrow (320px) container',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%; border: var(--lr-border-width-thin) dashed var(--lr-color-border); padding: var(--lr-space-xs);">
      <lr-audio-player
        compact
        .items=${SAMPLE_PLAYLIST}
        with-download
        with-close
      ></lr-audio-player>
    </div>
  `,
};

export const RightToLeft: Story = {
  name: 'RTL layout',
  render: () => html`
    <div dir="rtl" lang="ar" style="max-inline-size: 38rem;">
      <lr-audio-player
        .items=${SAMPLE_PLAYLIST}
        with-download
        with-close
      ></lr-audio-player>
    </div>
  `,
};
