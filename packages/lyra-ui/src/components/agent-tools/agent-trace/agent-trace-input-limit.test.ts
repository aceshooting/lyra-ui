import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import type { LyraSpan } from '../trace-tree/span.js';
import '../../lr-agent-trace.js';
import type { LyraAgentTrace } from '../../lr-agent-trace.js';

expectDevWarning(collectionTruncationWarningKey('lr-agent-trace', 'spans'));

it('announces once that an assigned span list was shortened', async () => {
  const el = await fixture<LyraAgentTrace>(html`<lr-agent-trace .strings=${{ spanProjectionLimit: 'Spans were shortened' }}></lr-agent-trace>`);
  const span: LyraSpan = { id: 'root', name: 'Root', kind: 'agent', status: 'success', startMs: 0, endMs: 1 };
  const announced = (): number => sinkTexts().filter((text) => text.includes('Spans were shortened')).length;
  el.spans = [span, ...Array.from({ length: 10_000 }, () => ({}) as LyraSpan)];
  await waitUntil(() => announced() === 1, 'the shortened input is announced');
  el.activeSpanId = 'root';
  await el.updateComplete;
  expect(announced()).to.equal(1);
});
