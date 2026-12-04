import assert from 'node:assert/strict';
import test from 'node:test';
import { answerRoles, formatDateProperties } from './answers.js';
import { exportLyraTemplate } from '../export.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from '../types.js';

test('format-date shows a date-only value as its calendar day in UTC, like a table date column', () => {
  assert.deepEqual(formatDateProperties({ date: '2026-12-04' }), { date: '2026-12-04', timeZone: 'UTC' });
  assert.deepEqual(formatDateProperties({ date: '2026-12-04T09:00:00Z' }), { date: '2026-12-04T09:00:00Z' });
  assert.deepEqual(formatDateProperties({ date: '2026-12-04T09:00:00Z', timeZone: 'UTC' }), { date: '2026-12-04T09:00:00Z', timeZone: 'UTC' });
  assert.deepEqual(formatDateProperties({ date: '2026-12-04', timeZone: 'local' }), { date: '2026-12-04' });
  // The element formats in the zone it is given, so the calendar day never moves west of UTC.
  const shown = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date('2026-12-04'));
  assert.equal(shown, 'Dec 4, 2026');
  assert.deepEqual(answerRoles['format-date']!.properties['timeZone'], { type: 'string', enum: ['UTC', 'local'] });
});

test('a format-date node still exports statically, with the zone its adapter chose', () => {
  const catalog: LyraGenCatalog = { id: 'dates', version: '1', components: { 'format-date': answerRoles['format-date']! } };
  const node: LyraGenNode = { id: 'due', type: 'format-date', props: { date: '2026-12-04', dateStyle: 'medium' } };
  const view: LyraGenView = { version: '1', catalog: { id: 'dates', version: '1' }, surfaceId: 's', revision: 0, root: node };
  const result = exportLyraTemplate(view, catalog, { components: { 'format-date': { tag: 'lr-format-date', import: '@aceshooting/lyra-ui/components/lr-format-date.js', properties: ['date', 'dateStyle', 'timeZone'] } }, allowProperty: () => true, allowText: () => true });
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (result.ok) assert.match(result.value.code, /\.timeZone=\$\{"UTC"\}/u);
});
