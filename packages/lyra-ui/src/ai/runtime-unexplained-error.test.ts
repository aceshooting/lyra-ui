import { expect } from '@open-wc/testing';
import { createAgentStreamState, reduceAgentStreamEvents, type AgentStreamEvent } from './runtime.js';

it('gives a failed run without a message a default one and keeps an earlier explanation', () => {
  const failed = { type: 'run-status', generation: 1, sequence: 2, eventId: 'e2', status: { kind: 'error' } } as AgentStreamEvent;
  const start: AgentStreamEvent = { type: 'run-start', generation: 1, sequence: 1, eventId: 'e1', runId: 'run' };
  const unexplained = reduceAgentStreamEvents(createAgentStreamState(), [start, failed]);
  expect(unexplained.error?.message).to.equal('Agent run failed');
  const explained = reduceAgentStreamEvents(createAgentStreamState(), [
    start,
    { ...failed, status: { kind: 'error', message: 'Quota exceeded' } } as AgentStreamEvent,
    { ...failed, sequence: 3, eventId: 'e3' } as AgentStreamEvent,
  ]);
  expect(explained.error?.message).to.equal('Quota exceeded');
});
