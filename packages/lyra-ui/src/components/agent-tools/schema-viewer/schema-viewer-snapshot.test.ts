import { expect } from '@open-wc/testing';
import { droppedKeysOf, snapshotSchema } from './schema-viewer-snapshot.js';

it('names the keys a copy had to leave out, except those without a value', () => {
  const { schema, incomplete } = snapshotSchema({
    type: 'object', absent: undefined, get secret() { return 'hidden'; },
  });
  expect(incomplete).to.equal(true);
  expect(droppedKeysOf(schema!)).to.deep.equal(['secret']);
});

it('reports a schema whose keys become unreadable while it is copied', () => {
  let reads = 0;
  const schema = new Proxy({ type: 'string' }, {
    ownKeys: (target) => {
      reads += 1;
      if (reads > 1) throw new Error('unreadable');
      return Reflect.ownKeys(target);
    },
  });
  const result = snapshotSchema(schema);
  expect(reads).to.be.greaterThan(1);
  expect(result.schema?.type).to.equal('string');
  expect(result.incomplete).to.equal(true);
});

it('reports a schema with more keys than it compares as incomplete', () => {
  const wide: Record<string, unknown> = { type: 'object' };
  for (let index = 0; index < 200_001; index += 1) wide[`x${index}`] = undefined;
  expect(snapshotSchema(wide).incomplete).to.equal(true);
});
