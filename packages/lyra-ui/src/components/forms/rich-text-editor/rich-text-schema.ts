import type { DOMOutputSpec, Mark, Node as PMNode, Schema } from 'prosemirror-model';
import type { ProseMirrorKit } from '../../../internal/prosemirror-loader.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { richTextLinkSchemes, safeRichTextImageSrc, type RichTextImagePolicy } from '../../../internal/rich-text-sanitize.js';
import { safeLinkHrefWithin } from '../../../internal/safe-url.js';
import { parseTableSpan } from './rich-text-extensions.js';

/** Live editor settings the schema's parse and serialize rules read. */
export interface RichTextSchemaSettings {
  headingLevels(): readonly number[];
  images(): RichTextImagePolicy;
  linkSchemes(): string | null;
  linkTarget(): string;
  linkRel(): string;
  taskList?(): boolean;
  table?(): boolean;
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

function parseTableCellAttrs(dom: HTMLElement): { colspan: number; rowspan: number } {
  return {
    colspan: parseTableSpan(dom.getAttribute('colspan')),
    rowspan: parseTableSpan(dom.getAttribute('rowspan')),
  };
}

function tableCellSpanAttrs(node: PMNode): Record<string, string> {
  const attrs: Record<string, string> = {};
  const colspan = parseTableSpan(node.attrs['colspan']);
  const rowspan = parseTableSpan(node.attrs['rowspan']);
  if (colspan > 1) attrs['colspan'] = String(colspan);
  if (rowspan > 1) attrs['rowspan'] = String(rowspan);
  return attrs;
}

function validateSpan(value: unknown): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20) {
    throw new RangeError(`Invalid table span: ${String(value)}`);
  }
}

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
      task_list: {
        group: 'block', content: 'task_item+',
        parseDOM: [{
          tag: 'ul[data-type="task-list"]',
          priority: 60,
          getAttrs: () => (settings.taskList?.() ? null : false),
        }],
        toDOM: (): DOMOutputSpec => ['ul', { 'data-type': 'task-list' }, 0],
      },
      task_item: {
        content: 'paragraph block*', defining: true,
        attrs: {
          checked: { default: false },
        },
        parseDOM: [
          {
            tag: 'li[data-checked]',
            priority: 60,
            getAttrs: (dom) =>
              settings.taskList?.()
                ? { checked: (dom as HTMLElement).getAttribute('data-checked') === 'true' }
                : false,
          },
          {
            tag: 'ul[data-type="task-list"] > li',
            priority: 55,
            getAttrs: (dom) =>
              settings.taskList?.()
                ? { checked: (dom as HTMLElement).getAttribute('data-checked') === 'true' }
                : false,
          },
        ],
        toDOM: (node): DOMOutputSpec => [
          'li',
          { 'data-checked': node.attrs['checked'] ? 'true' : 'false', ...AUTO },
          0,
        ],
      },
      table: {
        group: 'block', content: 'table_row+', isolating: true,
        parseDOM: [{
          tag: 'table',
          getAttrs: () => (settings.table?.() ? null : false),
        }],
        toDOM: (): DOMOutputSpec => ['table', ['tbody', 0]],
      },
      table_row: {
        content: '(table_cell | table_header)+', isolating: true,
        parseDOM: [{
          tag: 'tr',
          getAttrs: () => (settings.table?.() ? null : false),
        }],
        toDOM: (): DOMOutputSpec => ['tr', 0],
      },
      table_header: {
        content: 'block+', isolating: true,
        attrs: {
          colspan: { default: 1, validate: validateSpan },
          rowspan: { default: 1, validate: validateSpan },
        },
        parseDOM: [{
          tag: 'th',
          getAttrs: (dom) => (settings.table?.() ? parseTableCellAttrs(dom as HTMLElement) : false),
        }],
        toDOM: (node): DOMOutputSpec => ['th', { ...tableCellSpanAttrs(node), ...AUTO }, 0],
      },
      table_cell: {
        content: 'block+', isolating: true,
        attrs: {
          colspan: { default: 1, validate: validateSpan },
          rowspan: { default: 1, validate: validateSpan },
        },
        parseDOM: [{
          tag: 'td',
          getAttrs: (dom) => (settings.table?.() ? parseTableCellAttrs(dom as HTMLElement) : false),
        }],
        toDOM: (node): DOMOutputSpec => ['td', { ...tableCellSpanAttrs(node), ...AUTO }, 0],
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
    task_list: () => ['ul', { 'data-type': 'task-list' }, 0],
    task_item: (node) => ['li', { 'data-checked': node.attrs['checked'] ? 'true' : 'false' }, 0],
    table: () => ['table', ['tbody', 0]],
    table_row: () => ['tr', 0],
    table_header: (node) => ['th', tableCellSpanAttrs(node), 0],
    table_cell: (node) => ['td', tableCellSpanAttrs(node), 0],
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

const ESCAPE_TEXT = /[&\u00a0<>]/g;
const ESCAPE_ATTR = /[&\u00a0\x22]/g;

function escapeHtmlText(text: string): string {
  if (!ESCAPE_TEXT.test(text)) return text;
  ESCAPE_TEXT.lastIndex = 0;
  return text.replace(ESCAPE_TEXT, (ch) =>
    ch === '&' ? '&amp;' : ch === '\u00a0' ? '&nbsp;' : ch === '<' ? '&lt;' : '&gt;');
}

function escapeHtmlAttr(value: string): string {
  if (!ESCAPE_ATTR.test(value)) return value;
  ESCAPE_ATTR.lastIndex = 0;
  return value.replace(ESCAPE_ATTR, (ch) =>
    ch === '&' ? '&amp;' : ch === '\u00a0' ? '&nbsp;' : '&quot;');
}

interface ResolvedLinkPolicy {
  readonly target: string;
  readonly rel: string;
}

function openMarkTag(mark: Mark, linkPolicy: ResolvedLinkPolicy): string {
  switch (mark.type.name) {
    case 'strong': return '<strong>';
    case 'em': return '<em>';
    case 'underline': return '<u>';
    case 'strike': return '<s>';
    case 'code': return '<code>';
    case 'link': {
      let tag = `<a href="${escapeHtmlAttr(String(mark.attrs['href'] ?? ''))}"`;
      if (linkPolicy.target) tag += ` target="${escapeHtmlAttr(linkPolicy.target)}"`;
      if (linkPolicy.rel) tag += ` rel="${escapeHtmlAttr(linkPolicy.rel)}"`;
      return `${tag}>`;
    }
    default: return '';
  }
}

function closeMarkTag(mark: Mark): string {
  switch (mark.type.name) {
    case 'strong': return '</strong>';
    case 'em': return '</em>';
    case 'underline': return '</u>';
    case 'strike': return '</s>';
    case 'code': return '</code>';
    case 'link': return '</a>';
    default: return '';
  }
}

function serializeInlineContent(parent: PMNode, linkPolicy: ResolvedLinkPolicy): string {
  const count = parent.childCount;
  if (count === 0) return '';
  // Fast path: single plain text node with no marks (the common case for paragraphs).
  if (count === 1) {
    const only = parent.firstChild!;
    if (only.isText && only.marks.length === 0) return escapeHtmlText(only.text ?? '');
  }
  const active: Mark[] = [];
  let out = '';
  for (let i = 0; i < count; i++) {
    const child = parent.child(i);
    const marks = child.marks;
    let keep = 0;
    while (keep < active.length && keep < marks.length && marks[keep]!.eq(active[keep]!)) keep++;
    while (active.length > keep) out += closeMarkTag(active.pop()!);
    while (active.length < marks.length) {
      const next = marks[active.length]!;
      out += openMarkTag(next, linkPolicy);
      active.push(next);
    }
    if (child.isText) {
      out += escapeHtmlText(child.text ?? '');
    } else if (child.type.name === 'hard_break') {
      out += '<br>';
    } else if (child.type.name === 'image') {
      const src = escapeHtmlAttr(String(child.attrs['src'] ?? ''));
      const alt = escapeHtmlAttr(String(child.attrs['alt'] ?? ''));
      out += `<img src="${src}" alt="${alt}">`;
    }
  }
  while (active.length > 0) out += closeMarkTag(active.pop()!);
  return out;
}

function serializeCellSpanAttrs(node: PMNode): string {
  const colspan = parseTableSpan(node.attrs['colspan']);
  const rowspan = parseTableSpan(node.attrs['rowspan']);
  let attrs = '';
  if (colspan > 1) attrs += ` colspan="${colspan}"`;
  if (rowspan > 1) attrs += ` rowspan="${rowspan}"`;
  return attrs;
}

function serializeBlockNode(node: PMNode, linkPolicy: ResolvedLinkPolicy): string {
  switch (node.type.name) {
    case 'paragraph':
      return `<p>${serializeInlineContent(node, linkPolicy)}</p>`;
    case 'heading': {
      const level = safeHeadingLevel(node.attrs['level']);
      return `<h${level}>${serializeInlineContent(node, linkPolicy)}</h${level}>`;
    }
    case 'blockquote':
      return `<blockquote>${serializeBlockChildren(node, linkPolicy)}</blockquote>`;
    case 'horizontal_rule':
      return '<hr>';
    case 'code_block':
      return `<pre><code>${serializeInlineContent(node, linkPolicy)}</code></pre>`;
    case 'bullet_list':
      return `<ul>${serializeBlockChildren(node, linkPolicy)}</ul>`;
    case 'ordered_list': {
      const start = isValidListStart(node.attrs['start']) ? node.attrs['start'] : 1;
      const open = start === 1 ? '<ol>' : `<ol start="${start}">`;
      return `${open}${serializeBlockChildren(node, linkPolicy)}</ol>`;
    }
    case 'list_item':
      return `<li>${serializeBlockChildren(node, linkPolicy)}</li>`;
    case 'task_list':
      return `<ul data-type="task-list">${serializeBlockChildren(node, linkPolicy)}</ul>`;
    case 'task_item':
      return `<li data-checked="${node.attrs['checked'] ? 'true' : 'false'}">${serializeBlockChildren(node, linkPolicy)}</li>`;
    case 'table':
      return `<table><tbody>${serializeBlockChildren(node, linkPolicy)}</tbody></table>`;
    case 'table_row':
      return `<tr>${serializeBlockChildren(node, linkPolicy)}</tr>`;
    case 'table_header':
      return `<th${serializeCellSpanAttrs(node)}>${serializeBlockChildren(node, linkPolicy)}</th>`;
    case 'table_cell':
      return `<td${serializeCellSpanAttrs(node)}>${serializeBlockChildren(node, linkPolicy)}</td>`;
    default:
      return serializeInlineContent(node, linkPolicy);
  }
}

function serializeBlockChildren(parent: PMNode, linkPolicy: ResolvedLinkPolicy): string {
  const count = parent.childCount;
  if (count === 0) return '';
  if (count === 1) return serializeBlockNode(parent.firstChild!, linkPolicy);
  const parts = new Array<string>(count);
  for (let i = 0; i < count; i++) parts[i] = serializeBlockNode(parent.child(i), linkPolicy);
  return parts.join('');
}

/**
 * Direct HTML string serializer matching {@link createRichTextValueSerializer} + `innerHTML`
 * byte-for-byte without allocating DOM nodes. When `blockCache` is provided, unchanged top-level
 * block nodes reuse their serialized HTML via ProseMirror's structural sharing.
 */
export function serializeRichTextDoc(
  doc: PMNode,
  settings: Pick<RichTextSchemaSettings, 'linkTarget' | 'linkRel'>,
  blockCache?: WeakMap<PMNode, string>,
): string {
  const count = doc.childCount;
  if (count === 1 && doc.firstChild!.type.name === 'paragraph' && doc.firstChild!.content.size === 0) {
    return '';
  }
  const target = settings.linkTarget() === '_blank' ? '_blank' : '';
  const rel = resolveGuardedRel(settings.linkRel(), target) ?? '';
  const linkPolicy: ResolvedLinkPolicy = { target, rel };
  if (count === 1) {
    const child = doc.firstChild!;
    if (blockCache) {
      const hit = blockCache.get(child);
      if (hit !== undefined) return hit;
      const rendered = serializeBlockNode(child, linkPolicy);
      blockCache.set(child, rendered);
      return rendered;
    }
    return serializeBlockNode(child, linkPolicy);
  }
  const parts = new Array<string>(count);
  if (blockCache) {
    for (let i = 0; i < count; i++) {
      const child = doc.child(i);
      let rendered = blockCache.get(child);
      if (rendered === undefined) {
        rendered = serializeBlockNode(child, linkPolicy);
        blockCache.set(child, rendered);
      }
      parts[i] = rendered;
    }
  } else {
    for (let i = 0; i < count; i++) {
      parts[i] = serializeBlockNode(doc.child(i), linkPolicy);
    }
  }
  return parts.join('');
}
