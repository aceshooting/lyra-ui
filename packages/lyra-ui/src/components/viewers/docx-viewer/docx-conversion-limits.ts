import { DOCX_ZIP_LIMITS } from '../../../internal/docx-zip-admission.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';

/** The picture formats that stay in the sanitized document. */
const SHOWN_PICTURE = /^image\/(?:gif|jpeg|png|webp)$/i;

/** A node of Mammoth's document model, as far as it is named here. */
interface DocxNode {
  readonly type?: string;
}
interface DocxDocument extends DocxNode {
  readonly children?: readonly DocxNode[];
  readonly notes?: { resolve(reference: DocxNode): DocxNode | null };
}
interface DocxPicture {
  readonly contentType?: string;
  readAsBase64String(): Promise<string>;
}

export interface MammothOptions {
  includeEmbeddedStyleMap: boolean;
  transformDocument(document: DocxDocument): DocxDocument;
  convertImage?: unknown;
}
export interface MammothImages {
  imgElement(convert: (picture: DocxPicture) => Promise<{ src?: string }>): unknown;
}

/**
 * Converter options that apply the limits of the archive to the converted document too. Mammoth writes
 * a note, a link address, a style name or a picture again for every place that refers to it, while the
 * archive counts it once. `assertWithinLimits` reports what the converter itself only turns into a message.
 */
export function boundedDocxConversion(
  images: MammothImages | undefined,
  limits: { readonly expanded: number; readonly nodes: number } = DOCX_ZIP_LIMITS,
): { options: MammothOptions; assertWithinLimits(): void } {
  const tooLarge = (): LyraResourceLimitError => new LyraResourceLimitError('The converted DOCX document is too large.');

  const transformDocument = (document: DocxDocument): DocxDocument => {
    let nodes = 0;
    let bytes = 0;
    const add = (moreNodes: number, moreBytes: number): void => {
      nodes += moreNodes;
      bytes += moreBytes;
      if (nodes > limits.nodes || bytes > limits.expanded) throw tooLarge();
    };
    // Every text of a node counts, whatever its name: the converter writes most of them out for each use,
    // and those of a style into a message. Child nodes are in lists; a plain object holds a few settings.
    const visit = (roots: readonly DocxNode[], onNote?: (reference: DocxNode) => void): void => {
      const pending = [...roots];
      while (pending.length > 0) {
        const node = pending.pop();
        if (!node) continue;
        add(1, 0);
        for (const value of Object.values(node) as unknown[]) {
          if (typeof value === 'string') add(0, value.length * 2);
          else if (Array.isArray(value)) for (const child of value as DocxNode[]) pending.push(child);
          else if (value && Object.getPrototypeOf(value) === Object.prototype) {
            for (const setting of Object.values(value)) if (typeof setting === 'string') add(0, setting.length * 2);
          }
        }
        if (node.type === 'noteReference') onNote?.(node);
      }
    };
    const sizes = new Map<DocxNode, readonly [nodes: number, bytes: number]>();
    visit(document.children ?? [], (reference) => {
      const note = document.notes?.resolve(reference);
      if (!note) return;
      const size = sizes.get(note);
      if (size) { add(...size); return; }
      const before = [nodes, bytes] as const;
      visit([note]);
      sizes.set(note, [nodes - before[0], bytes - before[1]]);
    });
    return document;
  };

  let pictureBytes = 0;
  let exceeded = false;
  const convertImage = images?.imgElement(async (picture) => {
    if (exceeded || !SHOWN_PICTURE.test(picture.contentType ?? '')) return {};
    const data = await picture.readAsBase64String();
    pictureBytes += data.length * 3 / 4;
    exceeded = pictureBytes > limits.expanded;
    return exceeded ? {} : { src: `data:${picture.contentType};base64,${data}` };
  });

  return {
    // An embedded style map can repeat its own text for every paragraph; Word never writes one.
    options: { includeEmbeddedStyleMap: false, transformDocument, ...(convertImage ? { convertImage } : {}) },
    assertWithinLimits: () => { if (exceeded) throw tooLarge(); },
  };
}
