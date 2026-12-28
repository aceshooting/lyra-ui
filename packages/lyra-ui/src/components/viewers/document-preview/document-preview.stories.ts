import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-document-preview.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'DocumentPreview',
  component: 'lr-document-preview',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A format-dispatching document/attachment viewer with a minimal built-in dispatch (`text/*`/`application/json` → plain `<pre>`, `image/*` → contained `<img>`, everything else → a generic "can\'t preview this" download fallback) plus an `unsupported` slot escape hatch for PDF/office-doc/etc. renderers this component intentionally doesn\'t bundle. Image highlight IDs are trimmed, nonempty, and first-wins; activation emits `{ highlightId }`. `status="converting"` visualizes a host-owned, host-polled async server-side conversion — this component never fetches or polls a conversion API itself.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

// Built in, so that the documentation loads nothing from another site.
const VALLEY_PICTURE =
  'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22900%22%20height=%22600%22%20viewBox=%220%200%2090%2060%22%20preserveAspectRatio=%22xMidYMid%20slice%22%3E%3Cpath%20fill=%22%23bfdbfe%22%20d=%22M0%200h90v60H0z%22/%3E%3Cpath%20fill=%22%2364748b%22%20d=%22M0%2034%2022%2010l16%2020L56%208l34%2028v24H0z%22/%3E%3Cpath%20fill=%22%2315803d%22%20d=%22M0%2040q24-10%2044%202%2022-10%2046%200v18H0z%22/%3E%3Cpath%20fill=%22%2338bdf8%22%20d=%22M42%2038q-6%208%204%2012t-6%2010h16q8-7-2-11t-6-11z%22/%3E%3C/svg%3E';

// A same-origin data: URL stands in for a real backend endpoint so these
// stories work with zero server setup; <lr-document-preview> only cares
// that `src` is fetchable, not where it's hosted.
const SAMPLE_TEXT = `{
  "id": "req_8f21",
  "status": "ok",
  "rows": 128
}`;
const textDataUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(SAMPLE_TEXT)}`;
const narrowTextDataUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(
  'A deliberately long document line with InternationalQuarterlyAnalyticalEngineResearchWithoutConvenientBreakpoints and localized surrounding prose.',
)}`;

const PNG_1X1_RED_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const imageDataUrl = `data:image/png;base64,${PNG_1X1_RED_BASE64}`;

export const TextPreview: Story = {
  name: 'text/plain — inline <pre>',
  render: () => html`
    <lr-document-preview
      style="max-width: 28rem;"
      src=${textDataUrl}
      mime-type="application/json"
      filename="response.json"
    ></lr-document-preview>
  `,
};

export const ImagePreview: Story = {
  name: 'image/* — contained <img>',
  render: () => html`
    <lr-document-preview
      style="max-width: 20rem;"
      src=${imageDataUrl}
      mime-type="image/png"
      filename="swatch.png"
      alt="A solid red status swatch"
    ></lr-document-preview>
  `,
};

export const ZoomableImage: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The opt-in `zoomable` property wraps only image previews in `<lr-pan-zoom>` and forwards its controls through the `frame-*` parts.',
      },
    },
  },
  render: () => html`
    <lr-document-preview
      style="max-width: 20rem;"
      src=${VALLEY_PICTURE}
      mime-type="image/svg+xml"
      filename="river-valley.svg"
      alt="A river running through a mountain valley"
      zoomable
    ></lr-document-preview>
  `,
};

export const DecorativeImagePreview: Story = {
  name: 'image/* — decorative image',
  render: () => html`
    <lr-document-preview
      style="max-width: 20rem;"
      src=${imageDataUrl}
      mime-type="image/png"
      filename="decorative-divider.png"
      alt=""
    ></lr-document-preview>
  `,
};

export const GenericDownloadFallback: Story = {
  name: 'Unsupported format — generic download fallback',
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      src="https://example.com/files/quarterly-report.pdf"
      mime-type="application/pdf"
      filename="quarterly-report.pdf"
    ></lr-document-preview>
  `,
};

export const DownloadStateHooks: Story = {
  name: 'Generic download fallback — themed hover and pressed states',
  parameters: {
    docs: {
      description: {
        story:
          'The download link inherits `--lr-document-preview-download-link-hover-bg` and `--lr-document-preview-download-link-active-bg` independently, so a page-level theme can retint pointer states without changing the resting brand fill.',
      },
    },
  },
  render: () => html`
    <lr-document-preview
      style="
        max-width: 24rem;
        --lr-document-preview-download-link-hover-bg: ${storyColor('success')};
        --lr-document-preview-download-link-active-bg: ${storyColor('danger')};
      "
      src="https://example.com/files/quarterly-report.pdf"
      mime-type="application/pdf"
      filename="quarterly-report.pdf"
    ></lr-document-preview>
  `,
};

export const ShellOwnedDownloadAction: Story = {
  name: 'Unsupported format — composing shell owns download',
  parameters: {
    docs: {
      description: {
        story:
          'A composing shell can set the property-only `suppressDownload` control when it already renders the document download action and needs the fallback to avoid duplicating it.',
      },
    },
  },
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      src="https://example.com/files/quarterly-report.pdf"
      mime-type="application/pdf"
      filename="quarterly-report.pdf"
      .suppressDownload=${true}
    ></lr-document-preview>
  `,
};

export const UnsupportedSlotEscapeHatch: Story = {
  name: 'unsupported slot — custom PDF viewer stand-in',
  parameters: {
    docs: {
      description: {
        story:
          'When the `unsupported` slot is populated, it renders instead of the generic download fallback — this is how a host plugs in a real PDF.js viewer, an office-doc renderer, or a `<lr-code-block>` for a format this component doesn\'t natively preview.',
      },
    },
  },
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      src="https://example.com/files/quarterly-report.pdf"
      mime-type="application/pdf"
      filename="quarterly-report.pdf"
    >
      <div
        slot="unsupported"
        style="padding: 2rem; text-align: center; color: var(--lr-color-text-quiet); border: 1px dashed var(--lr-color-border); border-radius: 0.375rem; margin: 0.75rem;"
      >
        (stand-in for a real PDF.js/office-doc renderer)
      </div>
    </lr-document-preview>
  `,
};

export const ConvertingIndeterminate: Story = {
  name: 'status="converting" — indeterminate (no progress yet)',
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      status="converting"
      filename="slides.pptx"
    ></lr-document-preview>
  `,
};

export const ConvertingWithProgress: Story = {
  name: 'status="converting" — determinate progress',
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      status="converting"
      progress="63"
      filename="slides.pptx"
    ></lr-document-preview>
  `,
};

export const ErrorState: Story = {
  name: 'status="error"',
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      status="error"
      error-text="Conversion failed: the source file appears to be corrupted."
      filename="slides.pptx"
    ></lr-document-preview>
  `,
};

export const ConversionLifecycle: Story = {
  name: 'Simulated conversion lifecycle (host-driven polling)',
  parameters: {
    docs: {
      description: {
        story:
          'This component never polls a backend itself — a host does that and updates `status`/`progress`/`src` as the conversion proceeds. This story fakes that host-side loop with a plain `setInterval` purely to demonstrate the visual transitions: converting (indeterminate) → converting (progress) → ready (generic fallback, since the "converted" artifact here is still a PDF).',
      },
    },
  },
  render: () => {
    const el = document.createElement('lr-document-preview');
    el.setAttribute('style', 'max-width: 24rem;');
    el.filename = 'slides.pptx';
    el.status = 'converting';

    let progress = 0;
    const timer = setInterval(() => {
      progress += 20;
      if (progress >= 100) {
        clearInterval(timer);
        el.status = 'ready';
        el.mimeType = 'application/pdf';
        el.src = 'https://example.com/files/slides-converted.pdf';
        el.filename = 'slides.pdf';
        el.progress = undefined;
      } else {
        el.progress = progress;
      }
    }, 900);

    return el;
  },
};

export const NoFilename: Story = {
  name: 'No filename set — header hidden',
  render: () => html`
    <lr-document-preview
      style="max-width: 24rem;"
      src=${textDataUrl}
      mime-type="text/plain"
    ></lr-document-preview>
  `,
};

/** Baseline narrow-allocation coverage with long filename and unbroken document content. */
export const Narrow320: Story = {
  render: () => html`
    <div style="max-inline-size:320px">
      <lr-document-preview
        src=${narrowTextDataUrl}
        mime-type="text/plain"
        filename="international-quarterly-analytical-engine-research-report-with-a-very-long-name.txt"
      ></lr-document-preview>
    </div>
  `,
};

export const Events: Story = {
  render: () => html`
    <div>
      <lr-document-preview
        style="max-width: 24rem;"
        src="https://example.com/files/quarterly-report.pdf"
        mime-type="application/pdf"
        filename="quarterly-report.pdf"
        @lr-download=${(e: CustomEvent<{ src: string; filename: string }>) => {
          const out = document.getElementById('document-preview-log');
          if (out) out.textContent = `lr-download: ${JSON.stringify(e.detail)}`;
        }}
      ></lr-document-preview>
      <p id="document-preview-log" style="font-family: monospace; margin-top: 0.5rem;">No event fired yet.</p>
    </div>
  `,
};

export const ThemedActiveRegion: Story = {
  name: 'Themed active region (cssprop)',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-document-preview-active-border-color` recolors the region matching `active-highlight-id`. Select a region on the image, or narrow the preview until overlapping hit areas move to a separate action list.',
      },
    },
  },
  render: () => html`
    <lr-document-preview
      style="--lr-document-preview-active-border-color: ${storyColor('success')};"
      mime-type="image/png"
      src=${VALLEY_PICTURE}
      filename="river.png"
      .highlights=${[
        { id: 'h1', anchor: { kind: 'region', rect: { x: 10, y: 15, width: 30, height: 30 } }, label: 'Active region' },
        { id: 'h2', anchor: { kind: 'region', rect: { x: 55, y: 50, width: 25, height: 25 } }, label: 'Resting region' },
      ]}
      active-highlight-id="h1"
    ></lr-document-preview>
  `,
};


export const ParameterizedJson: Story = {
  parameters: { docs: { description: { story: 'JSON MIME parameters, case and surrounding whitespace do not change text-preview dispatch. Removing mime-type returns to the absent-format fallback.' } } },
  render: () => html`<lr-document-preview src=${textDataUrl} mime-type=" APPLICATION/JSON ; charset=utf-8 " filename="metadata.json"></lr-document-preview>`,
};

export const CappedTallImage: Story = {
  parameters: { docs: { description: { story: 'The nonzoomable image starts at the reachable scroll origin; scroll to reach its bottom. Images that fit remain centered.' } } },
  render: () => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 1000;
    const context = canvas.getContext('2d')!;
    context.fillRect(0, 0, 200, 1000);
    context.fillStyle = 'white';
    context.font = '24px sans-serif';
    context.fillText('Start', 24, 36);
    context.fillText('End', 24, 972);
    return html`<lr-document-preview style="inline-size:320px" max-height="160px" mime-type="image/png" src=${canvas.toDataURL()} filename="Tall image"></lr-document-preview>`;
  },
};

export const LocalFile: Story = {
  render: () => html`<lr-document-preview
    .data=${new File([SAMPLE_TEXT], 'response.json', { type: 'application/json' })}>
  </lr-document-preview>`,
};
