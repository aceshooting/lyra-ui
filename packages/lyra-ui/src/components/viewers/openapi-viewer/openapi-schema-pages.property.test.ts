import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { readFragment, targetFragment } from './openapi-fragment.js';
import { SCHEMA_PART_NODES, schemaPart } from './openapi-schema-pages.js';

interface Node { title?: string; properties?: Record<string, Node>; allOf?: Node[]; items?: Node }

/** Titles by pointer, which also shows that a part keeps the original position of every node. */
function titles(node: Node, path = '', found = new Map<string, string>()): Map<string, string> {
  if (node.title !== undefined) found.set(path, node.title);
  for (const [name, child] of Object.entries(node.properties ?? {})) titles(child, `${path}/p:${name}`, found);
  for (const [index, child] of Object.entries(node.allOf ?? [])) titles(child, `${path}/a:${index}`, found);
  if (node.items) titles(node.items, `${path}/i`, found);
  return found;
}

describe('OpenAPI schema parts and fragments', () => {
  it('covers every node of a schema with parts that each fit one view', async () => {
    await fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 60 }), { minLength: 1, maxLength: 40 }), widths => {
      const schema: Node = { title: 'root', properties: Object.fromEntries(widths.map((width, group) => ['g' + group, {
        title: 'g' + group,
        allOf: Array.from({ length: width }, (_, index) => ({ title: `${group}.${index}`, items: { title: 'item' } })),
      }])) };
      const expected = titles(schema);
      const seen = new Map<string, string>();
      for (let part = 0, more = true; more; part++) {
        const next = schemaPart({}, schema, part);
        const found = titles(next.schema as Node);
        expect(found.size).to.be.at.most(SCHEMA_PART_NODES + 20);
        for (const [path, title] of found) seen.set(path, title);
        more = next.more;
      }
      expect([...seen].sort()).to.deep.equal([...expected].sort());
    }), propertyRuns());
  });

  it('reads back every fragment it writes, in the current and the fully encoded form', async () => {
    const word = fc.string({ minLength: 1 }).filter(value => { try { encodeURIComponent(value); return true; } catch { return false; } });
    await fc.assert(fc.property(word, word, (prefix, name) => {
      const operation = { kind: 'operation', key: 'GET /' + name } as const;
      const tag = { kind: 'tag', group: name } as const;
      expect(readFragment(prefix, '#' + targetFragment(prefix, operation))).to.deep.equal(operation);
      expect(readFragment(prefix, '#' + targetFragment(prefix, tag))).to.deep.equal(tag);
      expect(readFragment(prefix, `#${encodeURIComponent(prefix)}/${encodeURIComponent(operation.key)}`)).to.deep.equal(operation);
    }), propertyRuns());
  });
});
