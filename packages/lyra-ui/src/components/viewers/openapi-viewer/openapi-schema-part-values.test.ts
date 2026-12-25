import { expect } from '@open-wc/testing';
import { SCHEMA_PART_NODES, schemaPart } from './openapi-schema-pages.js';

const objects = (count: number) => Array.from({ length: count }, (_, index) => ({ title: `n${index}` }));

describe('OpenAPI schema part values', () => {
  it('keeps boolean and null entries next to the nodes of a part and drops inherited keys', () => {
    const properties = Object.assign(Object.create({ inherited: { title: 'inherited' } }) as object, { yes: true, none: null, node: { title: 'node' } });
    const schema = Object.assign(Object.create({ description: 'inherited' }) as object, { properties, allOf: [false, ...objects(SCHEMA_PART_NODES + 5)] });
    const { schema: first, more } = schemaPart({}, schema);
    expect(more).to.equal(true);
    const part = first as { properties: Record<string, unknown>; allOf: unknown[] };
    expect(Object.keys(part)).to.deep.equal(['properties', 'allOf']);
    expect(Object.keys(part.properties)).to.deep.equal(['yes', 'none', 'node']);
    expect([part.properties['yes'], part.properties['none']]).to.deep.equal([true, null]);
    expect(part.allOf[0]).to.equal(false);
  });

  it('leaves an absent child of an earlier part out of the next one, keeping positions', () => {
    const schema = { not: { title: 'earlier' }, anyOf: [undefined, ...objects(SCHEMA_PART_NODES + 5)] };
    const { schema: second, more } = schemaPart({}, schema, 1);
    expect(more).to.equal(false);
    const part = second as { not?: unknown; anyOf: unknown[] };
    expect('not' in part).to.equal(false);
    expect(0 in part.anyOf).to.equal(false);
    expect(part.anyOf.filter(Boolean).length).to.equal(7);
    expect((part.anyOf.at(-1) as { title: string }).title).to.equal(`n${SCHEMA_PART_NODES + 4}`);
  });

  it('returns nodes below the visible depth unread', () => {
    let deep: Record<string, unknown> = { title: 'bottom', allOf: objects(3) };
    for (let level = 0; level < 20; level += 1) deep = { items: deep };
    const { schema } = schemaPart({}, { allOf: [deep, ...objects(SCHEMA_PART_NODES + 5)] });
    let node = (schema as { allOf: Record<string, unknown>[] }).allOf[0]!;
    for (let level = 0; level < 20; level += 1) node = node['items'] as Record<string, unknown>;
    expect(node['title']).to.equal('bottom');
    expect((node['allOf'] as unknown[]).length).to.equal(3);
  });
});
