import { toId } from 'storybook/internal/csf';
import { objectProperty, parseModule, resolveIdentifierInit, restoreLineEndings, unwrapExpression } from 'storybook/internal/csf-tools';

import { groupedStoryTitle } from './story-indexer.js';

const STORY_FILE = /\.stories\.[cm]?[jt]sx?(?:\?.*)?$/;

/** The object literal behind `export default`, including a typed or named one. */
function metaObject(program) {
  const exported = program.body.find(statement => statement.type === 'ExportDefaultDeclaration');
  let node = unwrapExpression(exported?.declaration);
  if (node?.type === 'Identifier') node = unwrapExpression(resolveIdentifierInit(program, node.name));
  return node?.type === 'ObjectExpression' ? node : undefined;
}

/** Keeps runtime metadata aligned with the grouped story index. */
export function transformStoryTitle(source, fileName) {
  if (!STORY_FILE.test(fileName)) return source;
  // The offsets index the parsed code, whose line endings are normalized.
  const { code, program } = parseModule(source, fileName.split('?')[0]);
  const meta = metaObject(program);
  const title = meta && objectProperty(meta, 'title');
  const literal = title && unwrapExpression(title.value);
  if (literal?.type !== 'Literal' || typeof literal.value !== 'string') return source;

  const groupedTitle = groupedStoryTitle(fileName, literal.value);
  if (groupedTitle === literal.value) return source;

  // Grouping only adds a prefix, so the authored literal keeps its own quotes and escapes.
  const prefix = groupedTitle.slice(0, groupedTitle.length - literal.value.length);
  const start = literal.start + 1;
  const indentation = /(?:^|\n)([^\S\n]*)$/.exec(code.slice(0, title.start))?.[1] ?? '';
  const id = objectProperty(meta, 'id') ? '' : `,\n${indentation}id: '${toId(literal.value)}'`;
  return restoreLineEndings(
    `${code.slice(0, start)}${prefix}${code.slice(start, title.end)}${id}${code.slice(title.end)}`,
    source,
  );
}

export function storyTitlePlugin() {
  return {
    name: 'lyra-story-family-titles',
    enforce: 'pre',
    transform(source, fileName) {
      const code = transformStoryTitle(source, fileName);
      return code === source ? undefined : { code, map: null };
    },
  };
}
