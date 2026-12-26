import { expect } from '@open-wc/testing';
import {
  agentStatusKind,
  agentStatusLabel,
  agentStatusMessage,
  agentStatusVariant,
  isAgentStatusActive,
  isAgentStatusTerminal,
} from './agent-status-presentation.js';
import { isSemanticVariant as isBadgeVariant } from '../../internal/semantic-variant.js';

it('derives lifecycle presentation while honoring explicit caller overrides', () => {
  expect(agentStatusKind('running')).to.equal('running');
  expect(agentStatusKind({ kind: 'collecting' })).to.equal('collecting');
  expect(agentStatusLabel({ kind: 'running', label: '' })).to.equal('');
  expect(agentStatusLabel('running')).to.equal(undefined);
  expect(agentStatusMessage({ kind: 'error', message: 'failed' })).to.equal('failed');
  expect(agentStatusMessage({ kind: 'error' })).to.equal(undefined);
  expect(agentStatusVariant({ kind: 'running', variant: 'brand' }, 'neutral')).to.equal('brand');
  expect(agentStatusVariant({ kind: 'running', variant: 'primary' }, 'neutral')).to.equal('primary');
  expect(agentStatusVariant({ kind: 'running', variant: 'invalid' as 'brand' }, 'warning')).to.equal('warning');
  for (const valid of ['neutral', 'brand', 'primary', 'success', 'warning', 'danger']) {
    expect(isBadgeVariant(valid), valid).to.equal(true);
  }
  for (const invalid of ['', 'invalid', null, undefined, 42]) {
    expect(isBadgeVariant(invalid), String(invalid)).to.equal(false);
  }

  expect(isAgentStatusActive('running')).to.equal(true);
  expect(isAgentStatusActive('collecting')).to.equal(true);
  expect(isAgentStatusActive('done')).to.equal(false);
  expect(isAgentStatusActive({ kind: 'done', active: true })).to.equal(true);
  expect(isAgentStatusActive({ kind: 'running', active: false })).to.equal(false);

  expect(isAgentStatusTerminal('done')).to.equal(true);
  expect(isAgentStatusTerminal('error')).to.equal(true);
  expect(isAgentStatusTerminal('cancelled')).to.equal(true);
  expect(isAgentStatusTerminal('running')).to.equal(false);
  expect(isAgentStatusTerminal({ kind: 'running', terminal: true })).to.equal(true);
  expect(isAgentStatusTerminal({ kind: 'done', terminal: false })).to.equal(false);
});

it('falls back to idle for an unshaped status instead of throwing', () => {
  expect(agentStatusKind(undefined as never)).to.equal('idle');
  expect(agentStatusKind(null as never)).to.equal('idle');
  expect(agentStatusKind({} as never)).to.equal('idle');
  expect(agentStatusKind({ label: 'No kind here' } as never)).to.equal('idle');
});
