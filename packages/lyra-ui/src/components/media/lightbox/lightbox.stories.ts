import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-lightbox.js';
import '../../lr-lightbox-item.js';
import type { LyraLightbox } from '../../lr-lightbox.js';

const meta: Meta = {
  title: 'Lightbox',
  component: 'lr-lightbox',
  tags: ['autodocs'],
  // CSS custom properties are documented in the API table, but they are not story args.
  // Keeping them out of the Controls panel avoids Storybook inferring a color control with
  // no runtime value while still leaving the CSS contract visible in the generated docs.
  argTypes: {
    '--lr-lightbox-overlay-color': { control: false },
    '--lr-lightbox-control-bg': { control: false },
    '--lr-lightbox-control-color': { control: false },
    '--backdrop-color': { control: false },
    '--controls-background': { control: false },
    '--controls-color': { control: false },
  },
};
export default meta;
type Story = StoryObj;

const images = [
  {
    src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="640" height="360"%3E%3Crect width="640" height="360" fill="%230969da"/%3E%3C/svg%3E',
    alt: 'Blue illustration',
    caption: 'Blue illustration',
  },
  {
    src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="640" height="360"%3E%3Crect width="640" height="360" fill="%23cf222e"/%3E%3C/svg%3E',
    alt: 'Red illustration',
    caption: 'Red illustration',
  },
];

const longAction = 'Download-the-original-image-with-an-intentionally-unbroken-action-label';

export const Default: Story = {
  render: () => html`
    <button @click=${(event: Event) => {
      const lightbox = (event.currentTarget as HTMLElement).nextElementSibling as LyraLightbox;
      void lightbox.show();
    }}>Open lightbox</button>
    <lr-lightbox .images=${images}></lr-lightbox>
  `,
};

export const DataModeDetails: Story = {
  render: () => {
    const locations = ['North Ridge', 'Lake Trail'];
    return html`
      <button @click=${(event: Event) => {
        const lightbox = (event.currentTarget as HTMLElement).nextElementSibling as LyraLightbox;
        void lightbox.show();
      }}>Open gallery with details</button>
      <lr-lightbox fit="contain" .images=${images} @lr-index-change=${(event: CustomEvent<{ index: number }>) => {
        const lightbox = event.currentTarget as LyraLightbox;
        lightbox.querySelector('[slot="details"] dd')!.textContent = locations[event.detail.index] ?? '';
      }}>
        <section slot="details">
          <h2>Photo information</h2>
          <dl><dt>Location</dt><dd>${locations[0]}</dd></dl>
        </section>
      </lr-lightbox>
    `;
  },
};

export const SlottedMediaWithOverlay: Story = {
  render: () => html`
    <lr-lightbox fit="contain" @lr-item-change=${(event: CustomEvent<{ index: number }>) => {
      const lightbox = event.currentTarget as LyraLightbox;
      lightbox.querySelector('[slot="details"]')!.textContent =
        event.detail.index === 0 ? 'North Ridge illustration' : 'Trail itinerary';
    }}>
      <lr-lightbox-item src=${images[0]!.src} alt="North Ridge illustration">Ridge</lr-lightbox-item>
      <lr-lightbox-item>Itinerary<template><p>Walk from the ridge to the lake.</p></template></lr-lightbox-item>
      <p slot="details">North Ridge illustration</p>
      <span slot="stage-overlay">Field notes</span>
    </lr-lightbox>
  `,
};

/** The promise-based `show()`/`hide()`/`close()` lifecycle matches the shared Lyra overlay
 * phases. Cancel `lr-show` to keep it closed and `lr-close-request` to keep it open; `lr-hide`
 * reports a close that was already accepted. */
export const LifecycleMethods: Story = {
  render: () => html`
    <button @click=${(event: Event) => {
      const lightbox = (event.currentTarget as HTMLElement).nextElementSibling as LyraLightbox;
      void lightbox.show();
    }}>Open through show()</button>
    <lr-lightbox .images=${images}></lr-lightbox>
  `,
};

/** The embedded pan/zoom surface forwards collision-resistant frame-part aliases while its
 * focused viewport keeps Arrow/Home/End scroll ownership instead of changing gallery items. */
export const ForwardedFrameParts: Story = {
  render: (_args, context) => html`
    <style>
      lr-lightbox.forwarded-frame-parts::part(frame-viewport) {
        outline: var(--lr-border-width-thick) dashed var(--lr-color-brand);
        outline-offset: calc(var(--lr-border-width-thick) * -1);
      }
    </style>
    <lr-lightbox
      class="forwarded-frame-parts"
      .images=${images}
      .open=${context.viewMode !== 'docs'}
      style="position: static; inset: auto; display: flex; inline-size: 32rem; block-size: 24rem;"
    ></lr-lightbox>
  `,
};

export const OpenInitially: Story = {
  render: (_args, context) => html`<lr-lightbox .images=${images} .open=${context.viewMode !== 'docs'}></lr-lightbox>`,
};

/** A finite fractional `goTo()` request is truncated toward zero before it selects the destination
 * image. The constrained in-flow layout keeps the trigger usable in Canvas. */
export const FractionalProgrammaticNavigation: Story = {
  render: (_args, context) => html`
    <button @click=${(event: Event) => {
      const lightbox = (event.currentTarget as HTMLElement).nextElementSibling as LyraLightbox;
      lightbox.goTo(1.9);
      lightbox.open = true;
    }}>Go to index 1.9</button>
    <lr-lightbox
      .images=${images}
      .open=${context.viewMode !== 'docs'}
      style="position: static; inset: auto; display: flex; inline-size: 32rem; block-size: 24rem;"
    ></lr-lightbox>
  `,
};

/** Hides only the visible numeric counter. The polite live region remains active so assistive
 * technology still receives the current image position as navigation occurs. */
export const CounterHidden: Story = {
  render: (_args, context) => html`
    <lr-lightbox
      .images=${images}
      .open=${context.viewMode !== 'docs'}
      without-counter
    ></lr-lightbox>
  `,
};

/** Opt-in fit sizing keeps both a wide and a tall image inside the available stage. The policy is
 * recalculated by layout when the stage changes size; zoom remains an explicit user choice. */
export const FitToViewport: Story = {
  render: (_args, context) => html`<lr-lightbox
    fit="contain"
    .images=${images}
    .open=${context.viewMode !== 'docs'}
    style="position: static; inset: auto; display: flex; inline-size: 320px; block-size: 24rem;"
  ></lr-lightbox>`,
};

/** An in-flow 320px allocation exercises the toolbar with a long unbroken slotted action while
 * the built-in close control remains available. */
export const NarrowAllocation: Story = {
  name: 'Narrow long action (320px)',
  parameters: {
    docs: {
      description: {
        story: 'An exact 320px LTR allocation wraps a long unbroken slotted action without hiding or shrinking the close control.',
      },
    },
  },
  render: (_args, context) => html`<lr-lightbox
    .images=${images}
    .open=${context.viewMode !== 'docs'}
    style="position: static; inset: auto; display: flex; inline-size: 320px; block-size: 24rem;"
  >
    <button slot="actions">${longAction}</button>
  </lr-lightbox>`,
};

export const NarrowRtlLongActions: Story = {
  name: 'Narrow RTL long action (320px)',
  parameters: {
    docs: {
      description: {
        story: 'An exact 320px RTL allocation keeps a long unbroken slotted action contained while the close control remains reachable.',
      },
    },
  },
  render: (_args, context) => html`<lr-lightbox
    dir="rtl"
    .images=${images}
    .open=${context.viewMode !== 'docs'}
    style="position: static; inset: auto; display: flex; inline-size: 320px; block-size: 24rem;"
  >
    <button slot="actions">${longAction}</button>
  </lr-lightbox>`,
};

export const NarrowLongCaptions: Story = {
  render: (_args, context) => html`<lr-lightbox
    .images=${images.map((image) => ({ ...image, caption: 'A deliberately long caption that wraps at the narrow 320px allocation.' }))}
    .open=${context.viewMode !== 'docs'}
    style="position: static; inset: auto; display: flex; inline-size: 20rem; block-size: 30rem;"
  ></lr-lightbox>`,
};

export const AboveNativeModal: Story = {
  render: () => html`
    <div>
      <button @click=${(event: Event) => (event.currentTarget as HTMLElement).parentElement!.querySelector('dialog')!.showModal()}>Open native dialog</button>
      <dialog>
        <button @click=${(event: Event) => {
          const overlay = (event.currentTarget as HTMLElement).closest('dialog')!.parentElement!.querySelector('lr-lightbox') as LyraLightbox;
          void overlay.show();
        }}>Open lightbox</button>
        <button @click=${(event: Event) => (event.currentTarget as HTMLElement).closest('dialog')!.close()}>Close native dialog</button>
      </dialog>
      <lr-lightbox .images=${images}></lr-lightbox>
    </div>
  `,
};

/** The host resolves one logical image at a time; no million-item array is created. */
export const MillionImageSource: Story = {
  parameters: { docs: { description: { story: 'Browse one million logical images through a host-owned indexed source. The counter and index cover the complete collection while the lightbox retains at most three descriptors. Replace imageSource, reassign it, or call requestUpdate() after changing the host source; unset it to restore legacy images.' } } },
  render: () => {
    const source: import('../../lr-lightbox.js').LyraLightboxSource = {
      revision: 1,
      images: {
        count: 1_000_000,
        itemAt: index => ({ key: String(index), order: index, value: {
          src: images[index % images.length]!.src,
          alt: `Illustration ${index + 1}`,
          caption: `Logical image ${index + 1} of 1000000`,
        } }),
      },
    };
    return html`
      <button @click=${(event: Event) => {
        const lightbox = (event.currentTarget as HTMLElement).nextElementSibling as LyraLightbox;
        void lightbox.show();
      }}>Open million-image collection</button>
      <lr-lightbox .imageSource=${source} loop fit="contain" style="--lr-lightbox-status-color: var(--lr-color-on-strong-overlay);
        --lr-lightbox-control-hover-bg: var(--lr-color-success-quiet); --lr-lightbox-control-hover-color: var(--lr-color-success);
        --lr-lightbox-control-active-bg: var(--lr-color-brand-quiet); --lr-lightbox-control-active-color: var(--lr-color-brand);">
        <button slot="actions" @click=${(event: Event) => ((event.currentTarget as HTMLElement).parentElement as LyraLightbox).goTo(0)}>First</button>
        <button slot="actions" @click=${(event: Event) => ((event.currentTarget as HTMLElement).parentElement as LyraLightbox).goTo(500_000)}>Middle</button>
        <button slot="actions" @click=${(event: Event) => ((event.currentTarget as HTMLElement).parentElement as LyraLightbox).goTo(999_999)}>Last</button>
      </lr-lightbox>`;
  },
};

/** `with-thumbnails` with a host-owned source: the strip covers the 15 positions around the
 *  current image and reads only their descriptors, using each record's optional `thumbnail`. */
export const SourceThumbnails: Story = {
  render: () => {
    const source: import('../../lr-lightbox.js').LyraLightboxSource = {
      revision: 1,
      images: {
        count: 10_000,
        itemAt: index => ({ key: String(index), order: index, value: {
          src: images[index % images.length]!.src,
          thumbnail: images[index % images.length]!.src,
          alt: `Illustration ${index + 1}`,
        } }),
      },
    };
    return html`
      <button @click=${(event: Event) => {
        const lightbox = (event.currentTarget as HTMLElement).nextElementSibling as LyraLightbox;
        void lightbox.show();
      }}>Open with thumbnails</button>
      <lr-lightbox .imageSource=${source} with-thumbnails fit="contain"></lr-lightbox>`;
  },
};

export const SlottedItems: Story = {
  render: () => html`
    <lr-lightbox label="Illustrations" with-thumbnails loop>
      ${images.map((image, index) => html`
        <lr-lightbox-item src=${image.src} alt=${image.alt} width="640" height="360">
          <img src=${image.src} alt=${image.alt} width="160" height="90" />
          <span slot="caption">${image.caption}</span>
        </lr-lightbox-item>
        ${index === 1 ? html`<lr-lightbox-item type="video" src="data:video/mp4;base64,AAAA" thumbnail=${image.src} alt="Clip"></lr-lightbox-item>` : ''}
      `)}
    </lr-lightbox>`,
};

export const StylingHooks: Story = {
  parameters: { docs: { description: { story: 'The backdrop, controls and spacing properties, the `open`/`zoomed` and item `active`/`empty`/`morphing` custom states, and the `dialog`, `image` and `navigation-button` part aliases.' } } },
  render: () => html`
    <style>
      lr-lightbox.styled-hooks:state(zoomed)::part(toolbar) { opacity: 0.6; }
      lr-lightbox.styled-hooks::part(navigation-button) { border-radius: var(--lr-radius); }
      lr-lightbox.styled-hooks lr-lightbox-item:state(active) { opacity: 0.5; }
    </style>
    <lr-lightbox class="styled-hooks" label="Styled illustrations" style="--backdrop-color: var(--lr-color-overlay); --backdrop-filter: blur(var(--lr-space-s));
      --controls-background: var(--lr-color-brand); --controls-color: var(--lr-color-on-brand); --spacing: var(--lr-space-l);">
      ${images.map((image) => html`
        <lr-lightbox-item src=${image.src} alt=${image.alt} width="640" height="360">
          <img src=${image.src} alt=${image.alt} width="160" height="90" />
        </lr-lightbox-item>
      `)}
    </lr-lightbox>`,
};
