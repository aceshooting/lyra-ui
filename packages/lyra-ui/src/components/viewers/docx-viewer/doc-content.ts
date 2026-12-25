import { BinaryWorkBudget } from '../../../internal/binary-reader.js';
import { pictureDataUrl, shownPicture } from '../../../internal/office-art.js';
import { MAX_TOTAL_PICTURE_BYTES, type DocBlock, type DocParagraph, type DocRun } from './doc-parser.js';

function appendRun(document: Document, parent: Element, run: DocRun, pictureBytes: BinaryWorkBudget): void {
  if (run.picture) {
    const picture = shownPicture(run.picture);
    if (!picture) return;
    pictureBytes.spend(picture.bytes.length);
    const image = document.createElement('img');
    image.alt = '';
    image.src = pictureDataUrl(picture);
    parent.append(image);
    return;
  }
  const { format } = run;
  const wrappers = [
    format.bold && 'strong',
    format.italic && 'em',
    format.underline && 'u',
    format.strike && 's',
    format.position === 1 && 'sup',
    format.position === 2 && 'sub',
  ];
  let target = parent;
  for (const name of wrappers) {
    if (!name) continue;
    const wrapper = document.createElement(name);
    target.append(wrapper);
    target = wrapper;
  }
  run.text.split('\n').forEach((line, index) => {
    if (index > 0) target.append(document.createElement('br'));
    if (line) target.append(document.createTextNode(line));
  });
}

function fill(document: Document, element: Element, paragraph: DocParagraph, pictureBytes: BinaryWorkBudget): Element {
  for (const run of paragraph.runs) appendRun(document, element, run, pictureBytes);
  return element;
}

/** Appends paragraphs, nesting consecutive list paragraphs by their depth (at most nine). */
function appendParagraphs(
  document: Document,
  parent: ParentNode,
  paragraphs: readonly DocParagraph[],
  pictureBytes: BinaryWorkBudget,
): void {
  let lists: Element[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph.listLevel < 0) {
      lists = [];
      parent.append(fill(document, document.createElement(paragraph.heading ? `h${paragraph.heading}` : 'p'), paragraph, pictureBytes));
      continue;
    }
    // A level can only open one step below the previous item, which always exists to hold it.
    const depth = Math.min(paragraph.listLevel, lists.length);
    lists.length = Math.min(lists.length, depth + 1);
    let list = lists[depth];
    if (!list) {
      list = document.createElement('ul');
      (lists[depth - 1]?.lastElementChild ?? parent).append(list);
      lists.push(list);
    }
    list.append(fill(document, document.createElement('li'), paragraph, pictureBytes));
  }
}

/** Builds the document from text nodes and a fixed set of elements; no source text becomes markup. */
export function buildDocContent(document: Document, blocks: readonly DocBlock[]): DocumentFragment {
  const content = document.createDocumentFragment();
  const pictureBytes = new BinaryWorkBudget(MAX_TOTAL_PICTURE_BYTES, 'The Word document pictures are too large.');
  let paragraphs: DocParagraph[] = [];
  const flush = (): void => {
    appendParagraphs(document, content, paragraphs, pictureBytes);
    paragraphs = [];
  };
  for (const block of blocks) {
    if (block.kind === 'paragraph') {
      paragraphs.push(block);
      continue;
    }
    flush();
    const table = document.createElement('table');
    const body = document.createElement('tbody');
    table.append(body);
    for (const cells of block.rows) {
      const row = document.createElement('tr');
      for (const cell of cells) {
        const element = document.createElement('td');
        appendParagraphs(document, element, cell, pictureBytes);
        row.append(element);
      }
      body.append(row);
    }
    content.append(table);
  }
  flush();
  return content;
}
