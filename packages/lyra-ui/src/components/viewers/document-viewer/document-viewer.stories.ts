/// <reference types="vite/client" />

import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import "../../lr-document-viewer.js";
import { createDocumentRendererRegistry } from "./registry.js";
import type { LyraDocumentRendererPayload } from "./registry.js";
import type { LyraDocumentViewerEventMap } from './document-viewer.class.js';
import "../../lr-pdf-viewer.js";
import "../../lr-av-player.js";
import "../../lr-citation-badge.js";
import type { CitationActivateDetail } from "../../retrieval/citation-badge/citation-badge.class.js";
import type { AnchorResultDetail } from "../../../internal/document-anchors.js";
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: "DocumentViewer",
  component: "lr-document-viewer",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A format-dispatching document viewer with modal and inline presentation. Each instance owns an immutable built-in registry snapshot and may receive an explicit registry; an opt-in readonly discriminated payload carries renderer-specific metadata while the legacy scalar file properties remain the default. Highlight IDs are normalized trimmed, nonempty, and first-wins before renderer adaptation. Other formats fall back to lr-document-preview. A host `aria-label` names the nested dialog by attribute presence, including an explicitly empty value, without suppressing the visible `name` heading.",
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const SAMPLE_TEXT = `{
  "id": "req_8f21",
  "status": "ok"
}`;
const textDataUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(
  SAMPLE_TEXT
)}`;

export const FallbackToDocumentPreview: Story = {
  name: "No renderer registered — falls back to lr-document-preview",
  render: (_args, context) => html`
    <lr-document-viewer
      .open=${context.viewMode !== "docs"}
      name="response.json"
      mime-type="application/json"
      src=${textDataUrl}
    ></lr-document-viewer>
  `,
};

export const DownloadStateHooks: Story = {
  name: 'Themed download hover and pressed states',
  parameters: {
    docs: {
      description: {
        story:
          'The dialog footer download link inherits `--lr-document-viewer-download-link-hover-bg` and `--lr-document-viewer-download-link-active-bg` independently from the viewer or an ancestor.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-document-viewer
      style="
        --lr-document-viewer-download-link-hover-bg: ${storyColor('success')};
        --lr-document-viewer-download-link-active-bg: ${storyColor('danger')};
      "
      .open=${context.viewMode !== 'docs'}
      name="quarterly-report.pdf"
      mime-type="application/pdf"
      src="https://example.com/files/quarterly-report.pdf"
    ></lr-document-viewer>
  `,
};

export const FallbackRenderError: Story = {
  name: 'Fallback render error event',
  parameters: {
    docs: {
      description: {
        story:
          'The fallback preview\'s composed `lr-render-error` is part of the document-viewer contract and reaches the shell unchanged.',
      },
    },
  },
  render: (_args, context) => {
    const onError = (event: Event) => {
      const viewer = event.currentTarget as HTMLElement;
      const output = viewer.nextElementSibling;
      if (output) output.textContent = 'lr-render-error received';
    };
    return html`
      <div>
        <lr-document-viewer
          .open=${context.viewMode !== 'docs'}
          name="unsafe.txt"
          mime-type="text/plain"
          src="javascript:alert(1)"
          @lr-render-error=${onError}
        ></lr-document-viewer>
        <output aria-live="polite"></output>
      </div>
    `;
  },
};

const demoRegistry = createDocumentRendererRegistry([
  [
    "application/x-lr-demo",
    {
      render: (file) =>
        html`<p>
          Custom registered renderer for <strong>${file.name}</strong>
        </p>`,
    },
  ],
]);

export const InlineRenderer: Story = {
  name: 'Inline document',
  render: () => html`
    <lr-document-viewer inline name="Notes" mime-type="application/x-lr-demo"
      .registry=${demoRegistry}></lr-document-viewer>
  `,
};

export const WithoutDownload: Story = {
  name: 'Without the download action',
  parameters: {
    docs: {
      description: {
        story:
          'Set `without-download` where readers may look at a document but the page offers no copy of it. It hides a control and protects nothing: the browser has already received the file. The first viewer shows the action, the second hides it.',
      },
    },
  },
  // A `data:` URL never offers a download, so this story uses a served file.
  render: () => html`${[false, true].map((withoutDownload) => html`
    <lr-document-viewer inline ?without-download=${withoutDownload} name="llms.txt" mime-type="text/plain"
      src="llms.txt"></lr-document-viewer>
  `)}`,
};

export const RegisteredRenderer: Story = {
  name: "An instance registry entry",
  render: (_args, context) => html`
    <lr-document-viewer
      .open=${context.viewMode !== "docs"}
      name="demo.lyra"
      mime-type="application/x-lr-demo"
      src="https://example.com/demo.lyra"
      .registry=${demoRegistry}
    ></lr-document-viewer>
  `,
};

const AV_PAYLOAD: LyraDocumentRendererPayload = {
  kind: "av",
  file: {
    name: "Searchable episode.mp4",
    mimeType: "video/mp4",
    src: "fixtures/sample-video.mp4",
  },
  cues: [
    {
      cueId: "intro",
      start: 0,
      end: 1,
      speaker: "Host",
      text: "Welcome to the searchable transcript.",
    },
    {
      cueId: "topic",
      start: 1,
      end: 2,
      speaker: "Guest",
      text: "Renderer capabilities follow retained cue data.",
    },
  ],
  tracks: [
    {
      src: "data:text/vtt;charset=utf-8,WEBVTT%0A%0A00%3A00.000%20--%3E%2000%3A01.000%0AWelcome",
      kind: "captions",
      srclang: "en",
      label: "English",
      default: true,
    },
  ],
};

function showLoadedMedia(event: LyraDocumentViewerEventMap['lr-load']): void {
  const { detail } = event;
  const output = (event.currentTarget as HTMLElement).nextElementSibling;
  if (!detail || !output) return;
  if ('format' in detail) output.textContent = detail.format;
  if ('kind' in detail) output.textContent = `${detail.kind} (${detail.duration} s)`;
}

export const AudioVideoPayload: Story = {
  name: "Renderer-specific AV payload",
  parameters: {
    docs: {
      description: {
        story:
          "The discriminated payload is authoritative over the legacy scalar file properties. Its bounded cue snapshot enables the AV renderer's search capability; the native caption-track metadata is forwarded with the same immutable assignment semantics.",
      },
    },
  },
  render: (_args, context) => html`
    <lr-document-viewer
      .open=${context.viewMode !== "docs"}
      name="ignored.txt"
      mime-type="text/plain"
      src="/ignored.txt"
      .payload=${AV_PAYLOAD}
      @lr-load=${showLoadedMedia}
    ></lr-document-viewer>
    <output></output>
  `,
};

export const ClosedByDefault: Story = {
  name: "open unset — renders nothing visible",
  render: () =>
    html`<lr-document-viewer
      name="report.pdf"
      mime-type="application/pdf"
    ></lr-document-viewer>`,
};

export const InheritedBodyHeight: Story = {
  name: "Inherited body-height hook",
  parameters: {
    docs: {
      description: {
        story:
          "`--lr-document-viewer-max-height` is set on the wrapper and inherits into the viewer; a direct value on the viewer would take precedence.",
      },
    },
  },
  render: (_args, context) => html`
    <div style="--lr-document-viewer-max-height: var(--lr-size-12rem);">
      <lr-document-viewer
        .open=${context.viewMode !== "docs"}
        name="response.json"
        mime-type="application/json"
        src=${textDataUrl}
      ></lr-document-viewer>
    </div>
  `,
};

export const AssertiveWidthAndMinHeight: Story = {
  name: "Assertive dialog width and body min-height hooks",
  parameters: {
    docs: {
      description: {
        story:
          "`--lr-document-viewer-width` forwards to the nested `<lr-dialog>`'s own `--lr-dialog-width`, and `--lr-document-viewer-min-height` sets the body's minimum block size -- both set directly on the viewer itself, without reaching into the nested dialog's own custom properties.",
      },
    },
  },
  render: (_args, context) => html`
    <lr-document-viewer
      style="--lr-document-viewer-width: 28rem; --lr-document-viewer-min-height: 16rem;"
      .open=${context.viewMode !== "docs"}
      name="response.json"
      mime-type="application/json"
      src=${textDataUrl}
    ></lr-document-viewer>
  `,
};

/** Baseline narrow-allocation coverage for the open shell with long document metadata. */
export const Narrow320: Story = {
  render: (_args, context) => html`
    <div style="max-inline-size:320px">
      <lr-document-viewer
        style="--lr-dialog-width:320px;--lr-dialog-max-width:320px"
        .open=${context.viewMode !== "docs"}
        name="international-quarterly-analytical-engine-research-report-with-a-very-long-name.json"
        mime-type="application/json"
        src=${textDataUrl}
      ></lr-document-viewer>
    </div>
  `,
};

const SAMPLE_PDF_URL = "fixtures/sample.pdf";

export const PdfWithWorker: Story = {
  loaders: [async () => ({
    workerUrl: (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker&url')).default,
  })],
  render: (_args, context) => html`
    <lr-document-viewer
      .open=${context.viewMode !== 'docs'}
      name="sample.pdf"
      mime-type="application/pdf"
      src=${SAMPLE_PDF_URL}
      worker-src=${context.loaded['workerUrl']}
    ></lr-document-viewer>
  `,
};

export const PdfPhonePreview: Story = {
  name: 'Phone-width inline PDF preview',
  loaders: [async () => ({
    workerUrl: (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker&url')).default,
  })],
  parameters: {
    docs: {
      description: {
        story:
          'Forwards `fit="width"`, `toolbar="compact"`, and `fill` to `<lr-pdf-viewer>` so a narrow inline container scales pages to the available width and fills its block size without replacing the PDF renderer.',
      },
    },
  },
  render: (_args, context) => html`
    <div style="max-inline-size: 360px; block-size: 480px;">
      <lr-document-viewer
        inline
        fill
        fit="width"
        toolbar="compact"
        without-download
        name="sample.pdf"
        mime-type="application/pdf"
        src=${SAMPLE_PDF_URL}
        worker-src=${context.loaded['workerUrl']}
      ></lr-document-viewer>
    </div>
  `,
};

interface CitationSource {
  name: string;
  mimeType: string;
  src: string;
  highlight: {
    id: string;
    tone: "accent";
    anchor: { kind: "text-quote"; quote: string; page: number };
  };
}

// The demo quote ("Hello, world!") matches the shipped sample.pdf fixture's real (one-page) text --
// the README recipe shows the same wiring with an illustrative multi-page quote instead, since a
// realistic "revenue grew 12%" narrative needs more than one line of fixture content to demonstrate.
const CITATION_SOURCES: Record<string, CitationSource> = {
  "doc-1": {
    name: "sample.pdf",
    mimeType: "application/pdf",
    src: SAMPLE_PDF_URL,
    highlight: {
      id: "cite-1",
      tone: "accent",
      anchor: { kind: "text-quote", quote: "Hello, world!", page: 1 },
    },
  },
};

export const CitationToDocument: Story = {
  name: "citation-to-document — end-to-end recipe",
  parameters: {
    docs: {
      description: {
        story:
          "Click the citation badge: document-viewer opens the pdf at the cited passage and flashes it.",
      },
    },
  },
  loaders: [async () => ({
    workerUrl: (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker&url')).default,
  })],
  render: (_args, context) => {
    const onActivate = (e: Event) => {
      const detail = (e as CustomEvent<CitationActivateDetail>).detail;
      const source = CITATION_SOURCES[detail.sourceId];
      if (!source) return;
      const dv = document.getElementById("citation-recipe-dv") as
        | (HTMLElement & {
            name: string;
            mimeType: string;
            src: string;
            highlights: unknown[];
            anchor: unknown;
            open: boolean;
            scrollToAnchor: (target: string) => Promise<boolean>;
          })
        | null;
      if (!dv) return;
      if (dv.open && dv.src === source.src && dv.anchor === source.highlight.id) {
        // Re-assigning the identical anchor is a no-op; repeat the jump explicitly.
        void dv.scrollToAnchor(source.highlight.id);
        return;
      }
      dv.name = source.name;
      dv.mimeType = source.mimeType;
      dv.src = source.src;
      dv.highlights = [source.highlight];
      dv.anchor = source.highlight.id;
      dv.open = true;
    };
    const onAnchorResult = (e: Event) => {
      const detail = (e as CustomEvent<AnchorResultDetail>).detail;
      if (!detail.found) console.warn("citation passage not found");
    };
    return html`
      <p>
        This is a demo document<lr-citation-badge
          index="1"
          source-id="doc-1"
          @lr-citation-activate=${onActivate}
        ></lr-citation-badge
        >.
      </p>
      <lr-document-viewer
        id="citation-recipe-dv"
        worker-src=${context.loaded['workerUrl']}
        @lr-anchor-result=${onAnchorResult}
      ></lr-document-viewer>
    `;
  },
};
