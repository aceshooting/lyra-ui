import type { DOMOutputSpec, Mark, Node as PMNode, Schema } from 'prosemirror-model';
import type { ProseMirrorKit } from '../../../internal/prosemirror-loader.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { richTextLinkSchemes, safeRichTextImageSrc, type RichTextImagePolicy } from '../../../internal/rich-text-sanitize.js';
import { safeLinkHrefWithin } from '../../../internal/safe-url.js';

/** Live editor settings the schema's parse and serialize rules read. */
export interface RichTextSchemaSettings {
  headingLevels(): readonly number[];
  images(): RichTextImagePolicy;
  linkSchemes(): string | null;
  linkTarget(): string;
  linkRel(): string;
}

function isValidHeadingLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

function safeHeadingLevel(value: unknown): number {
  return isValidHeadingLevel(value) ? value : 2;
}

function isValidListStart(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Parses an ordered-list `start` attribute or matched digit string; returns `1` unless safe integer >= 0. */
export function parseOrderedListStart(raw: string | null | undefined): number {
  if (typeof raw !== 'string') return 1;
  const trimmed = raw.trim();
  if (trimmed === '') return 1;
  const parsed = Number(trimmed);
  return isValidListStart(parsed) ? parsed : 1;
}

/** Heading levels `1`–`6` named by a space-separated list; `[2, 3]` when none is valid. */
export function parseHeadingLevels(source: unknown): number[] {
  const levels = new Set<number>();
  if (typeof source === 'string') {
    for (const token of source.split(/\s+/)) {
      if (/^[1-6]$/.test(token)) levels.add(Number(token));
    }
  }
  return levels.size > 0 ? [...levels].sort((a, b) => a - b) : [2, 3];
}

/** The allowed level nearest to `level` (ties go to the deeper heading, so `h1` becomes `h2`). */
export function nearestHeadingLevel(level: number, allowed: readonly number[]): number {
  let best = allowed[0] ?? 2;
  for (const candidate of allowed) {
    const distance = Math.abs(candidate - level);
    const bestDistance = Math.abs(best - level);
    if (distance < bestDistance || (distance === bestDistance && candidate > best)) best = candidate;
  }
  return best;
}

const AUTO = { dir: 'auto' } as const;

/** The editor's content model: semantic blocks and marks only; nothing can carry `style`. */
export function createRichTextSchema(kit: ProseMirrorKit, settings: RichTextSchemaSettings): Schema {
  const headingRule = (level: number) => ({
    tag: `h${level}`,
    getAttrs: () => ({ level: nearestHeadingLevel(level, settings.headingLevels()) }),
  });
  return new kit.model.Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: {
        group: 'block', content: 'inline*',
        parseDOM: [{ tag: 'p' }],
        toDOM: (): DOMOutputSpec => ['p', AUTO, 0],
      },
      heading: {
        group: 'block', content: 'inline*', defining: true,
        attrs: {
          level: {
            default: 2,
            validate(value: unknown): void {
              if (!isValidHeadingLevel(value)) {
                throw new RangeError(`Invalid heading level: ${String(value)}`);
              }
            },
          },
        },
        parseDOM: [1, 2, 3, 4, 5, 6].map(headingRule),
        toDOM: (node): DOMOutputSpec => [`h${safeHeadingLevel(node.attrs['level'])}`, AUTO, 0],
      },
      blockquote: {
        group: 'block', content: 'block+', defining: true,
        parseDOM: [{ tag: 'blockquote' }],
        toDOM: (): DOMOutputSpec => ['blockquote', AUTO, 0],
      },
      horizontal_rule: {
        group: 'block',
        parseDOM: [{ tag: 'hr' }],
        toDOM: (): DOMOutputSpec => ['hr'],
      },
      code_block: {
        group: 'block', content: 'text*', marks: '', code: true, defining: true,
        parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }],
        toDOM: (): DOMOutputSpec => ['pre', AUTO, ['code', 0]],
      },
      bullet_list: {
        group: 'block', content: 'list_item+',
        parseDOM: [{ tag: 'ul' }],
        toDOM: (): DOMOutputSpec => ['ul', 0],
      },
      ordered_list: {
        group: 'block', content: 'list_item+',
        attrs: {
          start: {
            default: 1,
            validate(value: unknown): void {
              if (!isValidListStart(value)) {
                throw new RangeError(`Invalid ordered list start: ${String(value)}`);
              }
            },
          },
        },
        parseDOM: [{
          tag: 'ol',
          getAttrs: (dom) => ({ start: parseOrderedListStart((dom as HTMLElement).getAttribute('start')) }),
        }],
        toDOM: (node): DOMOutputSpec => {
          const start = isValidListStart(node.attrs['start']) ? node.attrs['start'] : 1;
          return start === 1 ? ['ol', 0] : ['ol', { start: String(start) }, 0];
        },
      },
      list_item: {
        content: 'paragraph block*', defining: true,
        parseDOM: [{ tag: 'li' }],
        toDOM: (): DOMOutputSpec => ['li', AUTO, 0],
      },
      text: { group: 'inline' },
      hard_break: {
        inline: true, group: 'inline', selectable: false,
        parseDOM: [{ tag: 'br' }],
        toDOM: (): DOMOutputSpec => ['br'],
        leafText: () => '\n',
      },
      image: {
        inline: true, group: 'inline', draggable: true,
        attrs: { src: {}, alt: { default: '' } },
        parseDOM: [{
          tag: 'img[src]',
          getAttrs: (dom) => {
            if (settings.images() !== 'remote') return false;
            const src = safeRichTextImageSrc((dom as HTMLElement).getAttribute('src'));
            return src === null ? false : { src, alt: (dom as HTMLElement).getAttribute('alt') ?? '' };
          },
        }],
        toDOM: (node): DOMOutputSpec => ['img', {
          src: node.attrs['src'] as string,
          alt: node.attrs['alt'] as string,
          referrerpolicy: 'no-referrer',
          loading: 'lazy',
        }],
      },
    },
    marks: {
      link: {
        attrs: { href: {} },
        inclusive: false,
        parseDOM: [{
          tag: 'a[href]',
          getAttrs: (dom) => {
            const href = safeLinkHrefWithin((dom as HTMLElement).getAttribute('href'), richTextLinkSchemes(settings.linkSchemes()));
            return href === null ? false : { href };
          },
        }],
        toDOM: (mark): DOMOutputSpec => ['a', { href: mark.attrs['href'] as string }, 0],
      },
      strong: {
        parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
        toDOM: (): DOMOutputSpec => ['strong', 0],
      },
      em: {
        parseDOM: [{ tag: 'em' }, { tag: 'i' }],
        toDOM: (): DOMOutputSpec => ['em', 0],
      },
      underline: {
        parseDOM: [{ tag: 'u' }],
        toDOM: (): DOMOutputSpec => ['u', 0],
      },
      strike: {
        parseDOM: [{ tag: 's' }, { tag: 'strike' }, { tag: 'del' }],
        toDOM: (): DOMOutputSpec => ['s', 0],
      },
      code: {
        parseDOM: [{ tag: 'code' }],
        toDOM: (): DOMOutputSpec => ['code', 0],
      },
    },
  });
}

type NodeSerializer = (node: PMNode) => DOMOutputSpec;
type MarkSerializer = (mark: Mark, inline: boolean) => DOMOutputSpec;

/**
 * Serializer for the form value: the view's rules without its view-only attributes (`dir`, image
 * loading hints), plus the link policy's `target` and guarded `rel`.
 */
export function createRichTextValueSerializer(kit: ProseMirrorKit, schema: Schema, settings: RichTextSchemaSettings) {
  const nodes: Record<string, NodeSerializer> = {
    ...(kit.model.DOMSerializer.nodesFromSchema(schema) as Record<string, NodeSerializer>),
    paragraph: () => ['p', 0],
    heading: (node) => [`h${safeHeadingLevel(node.attrs['level'])}`, 0],
    blockquote: () => ['blockquote', 0],
    code_block: () => ['pre', ['code', 0]],
    list_item: () => ['li', 0],
    image: (node) => ['img', { src: node.attrs['src'] as string, alt: node.attrs['alt'] as string }],
  };
  const marks: Record<string, MarkSerializer> = {
    ...(kit.model.DOMSerializer.marksFromSchema(schema) as Record<string, MarkSerializer>),
    link: (mark) => {
      const target = settings.linkTarget() === '_blank' ? '_blank' : '';
      const rel = resolveGuardedRel(settings.linkRel(), target);
      return ['a', {
        href: mark.attrs['href'] as string,
        ...(target ? { target } : {}),
        ...(rel ? { rel } : {}),
      }, 0];
    },
  };
  return new kit.model.DOMSerializer(nodes, marks);
}
