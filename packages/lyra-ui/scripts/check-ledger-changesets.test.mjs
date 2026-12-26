import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changesetUnits, unannouncedLedgerEntries } from './check-ledger-changesets.mjs';

const changeset = (body, name = '@aceshooting/lyra-ui') => `---\n"${name}": major\n---\n\n${body}\n`;
const ledger = {
  profiles: [
    { origin: 'lyra-v1', toMajor: 2, renames: [{ tag: 'lr-a', from: 'old' }] },
    {
      origin: 'lyra-v2',
      toMajor: 3,
      retiredEvents: [{ tag: 'lr-a', event: 'lr-move' }],
      propertyChanges: [{ tag: 'lr-a', property: 'pageSize' }],
      globals: [{ kind: 'module', from: '@x/y/map-loader.js' }],
    },
  ],
};
const check = (body, version = '2.4.0') =>
  unannouncedLedgerEntries({ ledger, version, changesets: [].concat(body) });

test('names every pending entry that no changeset announces', () => {
  assert.deepEqual(check([]), [
    'lyra-v2 retiredEvents: lr-a lr-move',
    'lyra-v2 propertyChanges: lr-a pageSize',
    'lyra-v2 globals: @x/y/map-loader.js',
  ]);
  assert.deepEqual(check(changeset('- `lr-a`: `lr-move` is gone.\n- `lr-a`: `page-size` starts at 1.\n\nmap-loader is closed.')), []);
});

test('needs the exact tag and member in the same bullet of a lyra-ui changeset', () => {
  const rest = '- `lr-a`: `pageSize`; map-loader';
  const missing = ['lyra-v2 retiredEvents: lr-a lr-move'];
  assert.deepEqual(check(changeset(`${rest}\n- \`lr-a\`\n- \`lr-move\``)), missing);
  assert.deepEqual(check(changeset(`${rest}\n- \`lr-a\`: \`lr-move-request\``)), missing);
  assert.deepEqual(check([changeset(rest), changeset('- `lr-a`: `lr-move`', '@aceshooting/lyra-gen')]), missing);
  assert.deepEqual(changesetUnits(changeset('- one\n  wrapped\n- two')).map((unit) => unit.trim()), ['- one\n  wrapped', '- two']);
});

test('passes once the profile is released', () => {
  assert.deepEqual(check([], '3.0.0'), []);
});
