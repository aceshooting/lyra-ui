import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import {
  registerDocumentRenderer,
  type LazyDocumentRendererDefinition,
  type LyraDocumentFile,
} from '../../../internal/document-renderer-registry.js';

export const DATASET_VIEWER_TAG = tag('dataset-viewer');

const renderer: LazyDocumentRendererDefinition = {
  matches: (file: LyraDocumentFile) => /\.(?:tsv|psv|dat|parquet)$/i.test(file.name),
  capabilities: { anchors: ['cell-range'], search: true, textSelect: false },
  load: () => import('../../lr-dataset-viewer.js').then(() => ({
    render: (file: LyraDocumentFile) => html`<lr-dataset-viewer
      src=${file.src}
      name=${file.name}
      .anchor=${file.anchor ?? null}
      .highlights=${file.highlights ?? []}
    ></lr-dataset-viewer>`,
  })),
};

registerDocumentRenderer('lyra:dataset', renderer);
registerDocumentRenderer('application/vnd.apache.parquet', renderer);
