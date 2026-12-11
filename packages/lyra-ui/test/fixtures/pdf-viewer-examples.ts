import { html } from 'lit';

const SAMPLE_ANNOTATIONS = [
  { id: 'story-highlight', kind: 'highlight', page: 1, rects: [[69, 47, 139, 62]], text: 'Sample highlight' },
  { id: 'story-rect', kind: 'rect', page: 1, rect: [25, 105, 105, 145] },
  { id: 'story-note', kind: 'note', page: 1, point: [150, 125], text: 'A note left on the page' },
] as const;

export function annotatedExample(ink = false, directory = 'fixtures/') {
  return html`<lr-pdf-viewer annotate annotation-tool=${ink ? 'ink' : 'select'} src=${directory + 'sample.pdf'} name="sample.pdf" .annotations=${SAMPLE_ANNOTATIONS}></lr-pdf-viewer>`;
}

export function formExample(directory = 'fixtures/') {
  return html`<lr-pdf-viewer forms annotate src=${directory + 'form.pdf'} name="form.pdf"></lr-pdf-viewer>`;
}
